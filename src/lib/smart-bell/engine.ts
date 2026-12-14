import {
  academicDayStatus,
  type AcademicDayInput,
  type AcademicDayResult,
  type CalendarDayRecord,
} from '@/lib/school-calendar';
import {
  BUILT_IN_SOUNDS,
  DEFAULT_BELL_TIMEZONE,
  MAX_DURATION_SECONDS,
} from './templates';
import type {
  BellCalendarOverride,
  BellSchedule,
  BellScheduleConflict,
  BellScheduleEntry,
  SchoolBellConfig,
} from './types';

export interface ZonedDateParts {
  dateStr: string; // yyyy-MM-dd
  timeStr: string; // HH:mm
  hour: number;
  minute: number;
  second: number;
  isoWeekday: number; // 1 = Mon ... 7 = Sun
  minutesSinceMidnight: number;
}

const VALID_TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const VALID_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const BUILT_IN_ID_SET = new Set<string>(BUILT_IN_SOUNDS.map((s) => s.id));

export function isValidTimeHHmm(v: string): boolean {
  return typeof v === 'string' && VALID_TIME_RE.test(v);
}

export function isValidDateKey(v: string): boolean {
  return typeof v === 'string' && VALID_DATE_RE.test(v);
}

export function parseTimeToMinutes(timeStr: string): number {
  const [h, m] = timeStr.split(':').map(Number);
  return h * 60 + m;
}

export function safeTimeZone(tz?: string | null): string {
  const candidate = (tz || '').trim() || DEFAULT_BELL_TIMEZONE;
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return DEFAULT_BELL_TIMEZONE;
  }
}

/**
 * Extracts exact local calendar date, HH:mm, seconds, and ISO weekday in the school's time zone.
 * Deterministic across Windows/Linux/browser hosts regardless of local machine timezone.
 */
export function getZonedDateParts(now: Date, timeZone?: string | null): ZonedDateParts {
  const tz = safeTimeZone(timeZone);
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  });
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  const hour = Number(parts.hour) % 24;
  const minute = Number(parts.minute);
  const second = Number(parts.second);
  const dateStr = `${parts.year}-${parts.month}-${parts.day}`;
  const timeStr = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const wdMap: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
  const isoWeekday = wdMap[parts.weekday] || 1;
  return {
    dateStr,
    timeStr,
    hour,
    minute,
    second,
    isoWeekday,
    minutesSinceMidnight: hour * 60 + minute,
  };
}

export function makeBellEventKey(dateStr: string, scheduleId: string, entryId: string, time: string): string {
  return `${dateStr}|${scheduleId}|${entryId}|${time}`;
}

export function isDateInRange(dateStr: string, startDate?: string, endDate?: string): boolean {
  if (startDate && isValidDateKey(startDate) && dateStr < startDate) return false;
  if (endDate && isValidDateKey(endDate) && dateStr > endDate) return false;
  return true;
}

export interface CalendarContextForDay {
  termStartDate?: string | null;
  termEndDate?: string | null;
  schoolWeekDays?: number[] | null;
  dayRecord?: CalendarDayRecord | null;
  legacyHolidays?: Iterable<string>;
}

export interface ResolvedDaySchedule {
  dateStr: string;
  isoWeekday: number;
  suppressed: boolean;
  suppressionReason: string | null;
  activeSchedule: BellSchedule | null;
  appliedOverride: BellCalendarOverride | null;
  calendarStatus: AcademicDayResult | null;
  calendarIncomplete: boolean;
  entries: Array<BellScheduleEntry & { scheduleId: string; scheduleName: string; eventKey: string }>;
}

/**
 * Resolves which bell schedule (if any) governs a specific school date, honouring:
 *  1. Master enable/disable & pause
 *  2. Temporary date-range overrides (suspend_all or use_schedule)
 *  3. Academic calendar (holidays, mid-term breaks, closures, vacations)
 *  4. Weekend suspension (unless an active weekend schedule or override applies)
 *  5. Highest-priority matching active schedule (e.g. Examination > Friday > Normal)
 */
export function resolveDaySchedule(
  config: SchoolBellConfig,
  dateStr: string,
  isoWeekday: number,
  calendarCtx?: CalendarContextForDay,
  now: Date = new Date()
): ResolvedDaySchedule {
  const calendarInput: AcademicDayInput = {
    termStartDate: calendarCtx?.termStartDate,
    termEndDate: calendarCtx?.termEndDate,
    schoolWeekDays: calendarCtx?.schoolWeekDays,
    day: calendarCtx?.dayRecord,
    legacyHolidays: calendarCtx?.legacyHolidays,
  };
  const cal = academicDayStatus(dateStr, calendarInput);
  const calendarIncomplete = cal.termDatesMissing;

  if (!config.enabled) {
    return {
      dateStr,
      isoWeekday,
      suppressed: true,
      suppressionReason: 'Automatic school bells are disabled.',
      activeSchedule: null,
      appliedOverride: null,
      calendarStatus: cal,
      calendarIncomplete,
      entries: [],
    };
  }

  // Pause check (either indefinite pause or pausedUntil in the future)
  const isPausedNow =
    config.paused &&
    (!config.pausedUntil || new Date(config.pausedUntil).getTime() > now.getTime());
  if (isPausedNow) {
    return {
      dateStr,
      isoWeekday,
      suppressed: true,
      suppressionReason: config.pausedReason || 'Schedule is currently paused.',
      activeSchedule: null,
      appliedOverride: null,
      calendarStatus: cal,
      calendarIncomplete,
      entries: [],
    };
  }

  // 1. Check temporary overrides first (highest precedence)
  const matchingOverride = (config.overrides || []).find((ov) =>
    isDateInRange(dateStr, ov.startDate, ov.endDate)
  );
  if (matchingOverride) {
    if (matchingOverride.mode === 'suspend_all') {
      return {
        dateStr,
        isoWeekday,
        suppressed: true,
        suppressionReason: `Suspended by override: ${matchingOverride.name}${matchingOverride.reason ? ` (${matchingOverride.reason})` : ''}.`,
        activeSchedule: null,
        appliedOverride: matchingOverride,
        calendarStatus: cal,
        calendarIncomplete,
        entries: [],
      };
    }
    if (matchingOverride.mode === 'use_schedule' && matchingOverride.scheduleId) {
      const overrideSched = (config.schedules || []).find((s) => s.id === matchingOverride.scheduleId);
      if (overrideSched) {
        const entries = filterActiveEntriesForDay(overrideSched, dateStr, isoWeekday, true);
        return {
          dateStr,
          isoWeekday,
          suppressed: false,
          suppressionReason: null,
          activeSchedule: overrideSched,
          appliedOverride: matchingOverride,
          calendarStatus: cal,
          calendarIncomplete,
          entries,
        };
      }
    }
  }

  // 2. Academic Calendar suspension check
  if (config.respectAcademicCalendar) {
    const closedStatuses = new Set([
      'public-holiday',
      'mid-term-break',
      'school-closure',
      'before-reopening',
      'after-closing',
    ]);
    if (closedStatuses.has(cal.status)) {
      const labels: Record<string, string> = {
        'public-holiday': 'Public Holiday on Academic Calendar',
        'mid-term-break': 'Mid-term Break on Academic Calendar',
        'school-closure': 'School Closure on Academic Calendar',
        'before-reopening': 'Before Term Reopening Date (Vacation)',
        'after-closing': 'After Term Closing Date (Vacation)',
      };
      return {
        dateStr,
        isoWeekday,
        suppressed: true,
        suppressionReason: labels[cal.status] || `Academic calendar closed (${cal.status}).`,
        activeSchedule: null,
        appliedOverride: null,
        calendarStatus: cal,
        calendarIncomplete,
        entries: [],
      };
    }
  }

  // 3. Find matching active schedules for this date & weekday
  const candidateSchedules = (config.schedules || []).filter((s) => {
    if (!s.active) return false;
    if (!isDateInRange(dateStr, s.startDate, s.endDate)) return false;
    if (Array.isArray(s.daysOfWeek) && s.daysOfWeek.length > 0 && !s.daysOfWeek.includes(isoWeekday)) {
      return false;
    }
    return true;
  });

  // 4. Weekend exclusion (unless an active weekend-specific schedule is configured)
  const isWeekend = isoWeekday === 6 || isoWeekday === 7;
  if (isWeekend && config.suspendOnWeekends) {
    const weekendSpecific = candidateSchedules.filter((s) => s.templateType === 'weekend');
    if (weekendSpecific.length === 0) {
      return {
        dateStr,
        isoWeekday,
        suppressed: true,
        suppressionReason: 'Weekend exclusion active (Saturday/Sunday).',
        activeSchedule: null,
        appliedOverride: null,
        calendarStatus: cal,
        calendarIncomplete,
        entries: [],
      };
    }
  }

  if (candidateSchedules.length === 0) {
    return {
      dateStr,
      isoWeekday,
      suppressed: false,
      suppressionReason: null,
      activeSchedule: null,
      appliedOverride: null,
      calendarStatus: cal,
      calendarIncomplete,
      entries: [],
    };
  }

  // Highest priority wins (e.g., Examination (40) > Friday (20) > Normal (10))
  candidateSchedules.sort((a, b) => (b.priority || 0) - (a.priority || 0));
  const winner = candidateSchedules[0];
  const entries = filterActiveEntriesForDay(winner, dateStr, isoWeekday, false);

  return {
    dateStr,
    isoWeekday,
    suppressed: false,
    suppressionReason: null,
    activeSchedule: winner,
    appliedOverride: null,
    calendarStatus: cal,
    calendarIncomplete,
    entries,
  };
}

function filterActiveEntriesForDay(
  schedule: BellSchedule,
  dateStr: string,
  isoWeekday: number,
  ignoreEntryWeekdayFilter: boolean
) {
  return (schedule.entries || [])
    .filter((e) => {
      if (!e.active) return false;
      if (!isValidTimeHHmm(e.time)) return false;
      if (!isDateInRange(dateStr, e.startDate, e.endDate)) return false;
      if (!ignoreEntryWeekdayFilter && Array.isArray(e.daysOfWeek) && e.daysOfWeek.length > 0) {
        if (!e.daysOfWeek.includes(isoWeekday)) return false;
      }
      return true;
    })
    .sort((a, b) => parseTimeToMinutes(a.time) - parseTimeToMinutes(b.time))
    .map((e) => ({
      ...e,
      scheduleId: schedule.id,
      scheduleName: schedule.name,
      eventKey: makeBellEventKey(dateStr, schedule.id, e.id, e.time),
    }));
}

export interface NextBellInfo {
  entry: BellScheduleEntry & { scheduleId: string; scheduleName: string; eventKey: string };
  secondsUntil: number;
  skipped: boolean;
}

/**
 * Finds the next scheduled bell remaining today in the school's time zone.
 */
export function getNextBellToday(
  config: SchoolBellConfig,
  now: Date,
  calendarCtx?: CalendarContextForDay
): {
  zoned: ZonedDateParts;
  resolved: ResolvedDaySchedule;
  nextBell: NextBellInfo | null;
  muted: boolean;
} {
  const zoned = getZonedDateParts(now, config.timeZone);
  const resolved = resolveDaySchedule(config, zoned.dateStr, zoned.isoWeekday, calendarCtx, now);
  const muted = Boolean(config.mutedUntil && new Date(config.mutedUntil).getTime() > now.getTime());

  if (resolved.suppressed || resolved.entries.length === 0) {
    return { zoned, resolved, nextBell: null, muted };
  }

  const nowTotalSeconds = zoned.hour * 3600 + zoned.minute * 60 + zoned.second;
  for (const entry of resolved.entries) {
    const entrySeconds = parseTimeToMinutes(entry.time) * 60;
    if (entrySeconds >= nowTotalSeconds) {
      const skipped = config.skippedEventKey === entry.eventKey;
      return {
        zoned,
        resolved,
        nextBell: {
          entry,
          secondsUntil: entrySeconds - nowTotalSeconds,
          skipped,
        },
        muted,
      };
    }
  }

  return { zoned, resolved, nextBell: null, muted };
}

export interface TickEvaluation {
  dueEvents: Array<BellScheduleEntry & { scheduleId: string; scheduleName: string; eventKey: string }>;
  missedEvents: Array<BellScheduleEntry & { scheduleId: string; scheduleName: string; eventKey: string }>;
  suppressedReason: string | null;
  muted: boolean;
}

/**
 * Pure controller tick evaluation.
 * - Fires an event ONCE when now matches its HH:mm within [0, graceSeconds].
 * - Never replays accumulated missed bells after restart/sleep; reports them in `missedEvents` instead.
 * - Prevents duplicate firing via `firedEventKeys`.
 */
export function evaluateBellTick(params: {
  config: SchoolBellConfig;
  now: Date;
  previousCheckAt?: Date | null;
  firedEventKeys: Set<string>;
  calendarCtx?: CalendarContextForDay;
  graceSeconds?: number;
}): TickEvaluation {
  const { config, now, previousCheckAt, firedEventKeys, calendarCtx, graceSeconds = 20 } = params;
  const zoned = getZonedDateParts(now, config.timeZone);
  const resolved = resolveDaySchedule(config, zoned.dateStr, zoned.isoWeekday, calendarCtx, now);
  const muted = Boolean(config.mutedUntil && new Date(config.mutedUntil).getTime() > now.getTime());

  if (resolved.suppressed) {
    return { dueEvents: [], missedEvents: [], suppressedReason: resolved.suppressionReason, muted };
  }

  const dueEvents: TickEvaluation['dueEvents'] = [];
  const missedEvents: TickEvaluation['missedEvents'] = [];
  const nowSec = zoned.hour * 3600 + zoned.minute * 60 + zoned.second;

  let prevSecOnSameDay: number | null = null;
  if (previousCheckAt) {
    const prevZoned = getZonedDateParts(previousCheckAt, config.timeZone);
    if (prevZoned.dateStr === zoned.dateStr) {
      prevSecOnSameDay = prevZoned.hour * 3600 + prevZoned.minute * 60 + prevZoned.second;
    }
  }

  for (const entry of resolved.entries) {
    if (firedEventKeys.has(entry.eventKey)) continue;
    if (config.skippedEventKey === entry.eventKey) continue;

    const targetSec = parseTimeToMinutes(entry.time) * 60;
    const delta = nowSec - targetSec;

    if (delta >= 0 && delta <= graceSeconds) {
      if (!muted) {
        dueEvents.push(entry);
      }
    } else if (delta > graceSeconds) {
      // Missed event (e.g. controller was offline/restarting/asleep past the scheduled minute).
      // Only flag as missed if it occurred after previousCheckAt (or on startup for today's earlier window)
      // and NEVER replay it automatically!
      if (prevSecOnSameDay !== null && targetSec > prevSecOnSameDay) {
        missedEvents.push(entry);
      }
    }
  }

  return { dueEvents, missedEvents, suppressedReason: null, muted };
}

/**
 * Detects overlapping or conflicting bell entries within active schedules.
 */
export function detectScheduleConflicts(schedules: BellSchedule[]): BellScheduleConflict[] {
  const conflicts: BellScheduleConflict[] = [];
  const activeSchedules = (schedules || []).filter((s) => s.active);

  // Check within each active schedule for duplicate/overlapping times on the same day
  for (const sched of activeSchedules) {
    const activeEntries = (sched.entries || []).filter((e) => e.active && isValidTimeHHmm(e.time));
    for (let day = 1; day <= 7; day++) {
      const dayEntries = activeEntries
        .filter((e) => !e.daysOfWeek?.length || e.daysOfWeek.includes(day))
        .sort((a, b) => parseTimeToMinutes(a.time) - parseTimeToMinutes(b.time));

      for (let i = 0; i < dayEntries.length - 1; i++) {
        const a = dayEntries[i];
        const b = dayEntries[i + 1];
        const gapSeconds = (parseTimeToMinutes(b.time) - parseTimeToMinutes(a.time)) * 60;
        if (gapSeconds < Math.max(a.durationSeconds || 4, 1)) {
          conflicts.push({
            dayOfWeek: day,
            entryAId: a.id,
            entryAName: a.activityName,
            entryATime: a.time,
            entryBId: b.id,
            entryBName: b.activityName,
            entryBTime: b.time,
            scheduleAName: sched.name,
            scheduleBName: sched.name,
            reason:
              gapSeconds === 0
                ? `Two bells scheduled at the exact same time (${a.time}).`
                : `Bells overlap within playback duration (${a.time} and ${b.time}).`,
          });
        }
      }
    }
  }

  // Check across active schedules with EQUAL priority on overlapping days
  for (let i = 0; i < activeSchedules.length; i++) {
    for (let j = i + 1; j < activeSchedules.length; j++) {
      const sA = activeSchedules[i];
      const sB = activeSchedules[j];
      if ((sA.priority || 0) !== (sB.priority || 0)) continue;
      const daysA = sA.daysOfWeek?.length ? sA.daysOfWeek : [1, 2, 3, 4, 5, 6, 7];
      const daysB = sB.daysOfWeek?.length ? sB.daysOfWeek : [1, 2, 3, 4, 5, 6, 7];
      const overlapDays = daysA.filter((d) => daysB.includes(d));
      if (overlapDays.length > 0) {
        conflicts.push({
          dayOfWeek: overlapDays[0],
          entryAId: sA.id,
          entryAName: sA.name,
          entryATime: 'All day',
          entryBId: sB.id,
          entryBName: sB.name,
          entryBTime: 'All day',
          scheduleAName: sA.name,
          scheduleBName: sB.name,
          reason: `Two active schedules ("${sA.name}" and "${sB.name}") share the same priority (${sA.priority}) on overlapping days. Adjust priority or deactivate one.`,
        });
      }
    }
  }

  return conflicts;
}

/**
 * Validates and sanitises a SchoolBellConfig payload before persisting.
 */
export function validateSchoolBellConfig(config: SchoolBellConfig): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!config.schoolId || typeof config.schoolId !== 'string') {
    errors.push('schoolId is required.');
  }
  if (!Array.isArray(config.schedules)) {
    errors.push('schedules must be an array.');
  } else {
    if (config.schedules.length > 25) {
      errors.push('A school may have at most 25 schedules.');
    }
    const customIds = new Set((config.customAudio || []).map((a) => `custom:${a.id}`));
    for (const s of config.schedules) {
      if (!s.id || !s.name?.trim()) errors.push(`Schedule is missing an id or name.`);
      if (s.startDate && !isValidDateKey(s.startDate)) errors.push(`Invalid startDate on "${s.name}".`);
      if (s.endDate && !isValidDateKey(s.endDate)) errors.push(`Invalid endDate on "${s.name}".`);
      if (s.startDate && s.endDate && s.startDate > s.endDate) {
        errors.push(`Start date is after end date on "${s.name}".`);
      }
      if ((s.entries || []).length > 60) {
        errors.push(`Schedule "${s.name}" exceeds 60 entries.`);
      }
      for (const e of s.entries || []) {
        if (!e.activityName?.trim()) errors.push(`Entry in "${s.name}" is missing an activity name.`);
        if (!isValidTimeHHmm(e.time)) errors.push(`Invalid time "${e.time}" on "${e.activityName}".`);
        if (typeof e.durationSeconds !== 'number' || e.durationSeconds < 1 || e.durationSeconds > MAX_DURATION_SECONDS) {
          errors.push(`Duration on "${e.activityName}" must be between 1 and ${MAX_DURATION_SECONDS} seconds.`);
        }
        if (typeof e.volume !== 'number' || e.volume < 0 || e.volume > 100) {
          errors.push(`Volume on "${e.activityName}" must be between 0 and 100.`);
        }
        if (!BUILT_IN_ID_SET.has(e.soundId) && !customIds.has(e.soundId)) {
          errors.push(`Unknown sound "${e.soundId}" on "${e.activityName}".`);
        }
      }
    }
  }

  for (const ov of config.overrides || []) {
    if (!isValidDateKey(ov.startDate) || !isValidDateKey(ov.endDate) || ov.startDate > ov.endDate) {
      errors.push(`Invalid date range on override "${ov.name}".`);
    }
  }

  return { valid: errors.length === 0, errors };
}
