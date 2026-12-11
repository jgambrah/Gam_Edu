/**
 * Is a calendar date a normal school day for this school?
 *
 * Pure and side-effect free: callers pass in the term window from the school profile and the
 * holiday / exceptional-day keys they read from `school_calendar`. All dates are `yyyy-MM-dd` keys in the
 * school's calendar (Ghana, UTC+0 — see `attendance-date.ts`), so the device timezone never matters.
 *
 * This only ADVISES. It does not block attendance or change billing: whether out-of-session days should
 * skip daily levies automatically is an owner decision (today directors use billing pauses for closures).
 */

export type SchoolDayReason =
  | 'no-term-dates'
  | 'before-term-start'
  | 'after-term-end'
  | 'weekend'
  | 'holiday';

export interface SchoolDayInput {
  /** Current term start (profile.termStartDate). */
  termStartDate?: string | null;
  /** Current term end (profile.termEndDate). */
  termEndDate?: string | null;
  /** Holiday / closure dates (yyyy-MM-dd) from `school_calendar` events of type Holiday. */
  holidays?: Iterable<string>;
  /** Approved exceptional school days (e.g. a Saturday make-up day) that override weekend/holiday. */
  exceptionalSchoolDays?: Iterable<string>;
  /** Day numbers treated as weekend (0 = Sunday … 6 = Saturday). Default Saturday + Sunday. */
  weekendDays?: number[];
}

export interface SchoolDayResult {
  isSchoolDay: boolean;
  reasons: SchoolDayReason[];
}

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

function validKey(v: unknown): string | null {
  return typeof v === 'string' && DAY_KEY.test(v) ? v : null;
}

/** Day of the week for a yyyy-MM-dd key, computed in UTC so the device timezone is irrelevant. */
export function weekdayOfKey(dayKey: string): number {
  const [y, m, d] = dayKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function schoolDayEligibility(dayKey: string, input: SchoolDayInput): SchoolDayResult {
  if (!validKey(dayKey)) throw new Error(`Invalid day key: ${dayKey}`);
  const reasons: SchoolDayReason[] = [];
  const start = validKey(input.termStartDate);
  const end = validKey(input.termEndDate);
  if (!start || !end) reasons.push('no-term-dates');
  if (start && dayKey < start) reasons.push('before-term-start');
  if (end && dayKey > end) reasons.push('after-term-end');

  const exceptional = new Set(input.exceptionalSchoolDays ?? []);
  if (!exceptional.has(dayKey)) {
    const weekend = input.weekendDays ?? [0, 6];
    if (weekend.includes(weekdayOfKey(dayKey))) reasons.push('weekend');
    if (new Set(input.holidays ?? []).has(dayKey)) reasons.push('holiday');
  }
  // Missing term dates cannot prove a day is outside the session, so on their own they do not fail the check.
  const blocking = reasons.filter(r => r !== 'no-term-dates');
  return { isSchoolDay: blocking.length === 0, reasons };
}

const REASON_TEXT: Record<SchoolDayReason, string> = {
  'no-term-dates': 'the term start and end dates are not set in School Settings',
  'before-term-start': 'it is before the term starts',
  'after-term-end': 'it is after the term ended',
  weekend: 'it is a weekend',
  holiday: 'it is marked as a holiday on the school calendar',
};

export function describeSchoolDayReasons(reasons: SchoolDayReason[]): string {
  return reasons.map(r => REASON_TEXT[r]).join('; ');
}
