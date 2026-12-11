/**
 * Academic calendar: is a date a valid day for routine attendance and for daily service charges?
 *
 * SINGLE SOURCE OF TRUTH shared by the dashboard (re-exported from `src/lib/school-day-eligibility.ts`) and Cloud
 * Functions (`daily-billing.ts`). The Firestore rules (`attendanceDateAllowed`, `dailyLevyDateAllowed` in
 * `firestore.rules`) implement the same decision at the write boundary; keep the three in step.
 *
 * Inputs are plain values so the logic is pure:
 *   - term window from the school profile (`termStartDate`, `termEndDate`, "yyyy-MM-dd");
 *   - the school's teaching weekdays (`schoolWeekDays`, ISO 1 = Monday … 7 = Sunday; default Monday–Friday);
 *   - an optional calendar-day record `schoolCalendarDays/{schoolId}_{yyyy-MM-dd}` written by an administrator
 *     (public holiday, mid-term break, closure → closed; exceptional school day, vacation session → open);
 *   - legacy single-date "Holiday" events from `school_calendar` (client-side transition only).
 * All dates are school-calendar day keys (Ghana, UTC+0), so the device timezone never matters.
 */

export type CalendarDayKind =
  | 'Public Holiday'
  | 'Mid-term Break'
  | 'School Closure'
  | 'Exceptional School Day'
  | 'Vacation Session';

export const CLOSED_DAY_KINDS: CalendarDayKind[] = ['Public Holiday', 'Mid-term Break', 'School Closure'];
export const OPEN_DAY_KINDS: CalendarDayKind[] = ['Exceptional School Day', 'Vacation Session'];

export interface CalendarDayRecord {
  schoolId?: string;
  dateStr?: string;
  kind?: CalendarDayKind | 'Cleared' | string;
  /** open: attendance allowed (exceptional day / vacation session); closed: not allowed; routine: normal rules. */
  attendance?: 'open' | 'closed' | 'routine' | string;
  /** For an open day: only these classes (omit for the whole school). */
  classIds?: string[] | null;
  /** For an open day: which daily services may be charged. Off unless the school says otherwise. */
  services?: { canteen?: boolean; transport?: boolean } | null;
  reason?: string;
  eventId?: string;
}

export const calendarDayDocId = (schoolId: string, dateStr: string) => `${schoolId}_${dateStr}`;

export type AcademicDayStatus =
  | 'school-day'
  | 'weekend'
  | 'public-holiday'
  | 'mid-term-break'
  | 'school-closure'
  | 'exceptional-day'
  | 'vacation-session'
  | 'before-reopening'
  | 'after-closing'
  | 'not-open-for-class';

export interface AcademicDayInput {
  termStartDate?: unknown;
  termEndDate?: unknown;
  /** ISO weekdays the school teaches on (1 = Monday … 7 = Sunday). Default Monday–Friday. */
  schoolWeekDays?: unknown;
  day?: CalendarDayRecord | null;
  /** Legacy `school_calendar` Holiday dates (dashboard only; the rules cannot see them). */
  legacyHolidays?: Iterable<string>;
  /** The class being marked, for open days limited to some classes. */
  classId?: string | null;
}

export interface AcademicDayResult {
  attendanceAllowed: boolean;
  status: AcademicDayStatus;
  /** Daily services that may be charged automatically on this day. */
  services: { canteen: boolean; transport: boolean };
  /** The term dates are not configured, so the term window could not be checked (never invented). */
  termDatesMissing: boolean;
}

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
export const DEFAULT_SCHOOL_WEEK_DAYS = [1, 2, 3, 4, 5];

export function isDayKey(v: unknown): v is string {
  return typeof v === 'string' && DAY_KEY.test(v);
}

/** ISO weekday (1 = Monday … 7 = Sunday) of a yyyy-MM-dd key, computed in UTC. */
export function isoWeekdayOfKey(dayKey: string): number {
  const [y, m, d] = dayKey.split('-').map(Number);
  const js = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return js === 0 ? 7 : js;
}

export function schoolWeekDaysOf(value: unknown): number[] {
  if (Array.isArray(value)) {
    const days = value.map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 7);
    if (days.length > 0) return days;
  }
  return DEFAULT_SCHOOL_WEEK_DAYS;
}

const CLOSED_STATUS: Record<string, AcademicDayStatus> = {
  'Public Holiday': 'public-holiday',
  'Mid-term Break': 'mid-term-break',
  'School Closure': 'school-closure',
};

const NONE = { canteen: false, transport: false };
const ALL = { canteen: true, transport: true };

export function academicDayStatus(dayKey: string, input: AcademicDayInput): AcademicDayResult {
  if (!isDayKey(dayKey)) throw new Error(`Invalid day key: ${dayKey}`);
  const start = isDayKey(input.termStartDate) ? input.termStartDate : null;
  const end = isDayKey(input.termEndDate) ? input.termEndDate : null;
  const termDatesMissing = !start || !end;
  const day = input.day && typeof input.day === 'object' ? input.day : null;
  const result = (attendanceAllowed: boolean, status: AcademicDayStatus, services = attendanceAllowed ? ALL : NONE) =>
    ({ attendanceAllowed, status, services: { ...services }, termDatesMissing });

  // 1. An administrator's calendar-day record decides first.
  if (day?.attendance === 'open') {
    const classes = Array.isArray(day.classIds) && day.classIds.length > 0 ? day.classIds : null;
    if (classes && !(input.classId && classes.includes(input.classId))) return result(false, 'not-open-for-class');
    return result(true, day.kind === 'Vacation Session' ? 'vacation-session' : 'exceptional-day', {
      canteen: day.services?.canteen === true,
      transport: day.services?.transport === true,
    });
  }
  if (day?.attendance === 'closed') return result(false, CLOSED_STATUS[String(day.kind)] || 'school-closure');

  // 2. Routine rules: term window, teaching weekdays, legacy holidays.
  if (start && dayKey < start) return result(false, 'before-reopening');
  if (end && dayKey > end) return result(false, 'after-closing');
  if (!schoolWeekDaysOf(input.schoolWeekDays).includes(isoWeekdayOfKey(dayKey))) return result(false, 'weekend');
  if (input.legacyHolidays && new Set(input.legacyHolidays).has(dayKey)) return result(false, 'public-holiday');
  return result(true, 'school-day');
}

const STATUS_TEXT: Record<AcademicDayStatus, string> = {
  'school-day': 'a normal school day',
  weekend: 'not a teaching day (weekend)',
  'public-holiday': 'a public holiday',
  'mid-term-break': 'in the mid-term break',
  'school-closure': 'a day the school is closed',
  'exceptional-day': 'an authorised exceptional school day',
  'vacation-session': 'an authorised vacation session',
  'before-reopening': 'before the term re-opens',
  'after-closing': 'after the term closed',
  'not-open-for-class': 'an exceptional session for other classes only',
};

export function describeAcademicDayStatus(status: AcademicDayStatus): string {
  return STATUS_TEXT[status];
}

// ── Calendar events → per-day records ───────────────────────────────────────────────────────────────

/** School-calendar event types that decide attendance and daily charges, and the day kind they create. */
export const CALENDAR_EVENT_DAY_KIND: Record<string, CalendarDayKind> = {
  Holiday: 'Public Holiday',
  'Public Holiday': 'Public Holiday',
  'Mid-term Break': 'Mid-term Break',
  'School Closure': 'School Closure',
  'Exceptional School Day': 'Exceptional School Day',
  'Vacation Session': 'Vacation Session',
};

export const MAX_CALENDAR_RANGE_DAYS = 120;

export function addDaysToKey(dayKey: string, n: number): string {
  const [y, m, d] = dayKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/**
 * The per-day records (`schoolCalendarDays`) an event creates, one per date from `fromDate` to `toDate`
 * (inclusive). Empty for ordinary events (meetings, sports…). Throws on a reversed or over-long range.
 */
export function calendarDayRecordsForEvent(e: {
  schoolId: string;
  eventId: string;
  type: string;
  fromDate: string;
  toDate?: string | null;
  classIds?: string[] | null;
  services?: { canteen?: boolean; transport?: boolean } | null;
  reason?: string;
  updatedBy: string;
}): Array<CalendarDayRecord & { schoolId: string; dateStr: string; eventId: string; updatedBy: string }> {
  const kind = CALENDAR_EVENT_DAY_KIND[e.type];
  if (!kind) return [];
  const to = e.toDate || e.fromDate;
  if (!isDayKey(e.fromDate) || !isDayKey(to)) throw new Error('Dates must be yyyy-MM-dd.');
  if (to < e.fromDate) throw new Error('The last day is before the first day.');
  const open = OPEN_DAY_KINDS.includes(kind);
  const out: Array<CalendarDayRecord & { schoolId: string; dateStr: string; eventId: string; updatedBy: string }> = [];
  for (let day = e.fromDate; day <= to; day = addDaysToKey(day, 1)) {
    if (out.length >= MAX_CALENDAR_RANGE_DAYS) throw new Error(`A calendar period can cover at most ${MAX_CALENDAR_RANGE_DAYS} days.`);
    out.push({
      schoolId: e.schoolId,
      dateStr: day,
      kind,
      attendance: open ? 'open' : 'closed',
      ...(open ? {
        classIds: e.classIds && e.classIds.length ? [...e.classIds] : null,
        services: { canteen: e.services?.canteen === true, transport: e.services?.transport === true },
      } : {}),
      reason: e.reason || '',
      eventId: e.eventId,
      updatedBy: e.updatedBy,
    });
  }
  return out;
}
