/**
 * Attendance reporting policy (billing completion, item B) — one definition for report cards and summaries.
 *
 *  - Present and Late count as presence.
 *  - Absent counts as absence; Excused is counted separately (it is neither presence nor unexcused absence).
 *  - A school day on which the student has no record is UNRECORDED — never an absence.
 *  - Non-school days (weekends, holidays, breaks, closures, outside the term) and future days are excluded,
 *    using the same academic-calendar decision as the attendance register and the Firestore rules.
 *
 * Two measures:
 *  - recorded attendance rate = presence ÷ recorded days (recorded days = present + late + absent + excused);
 *  - recording completeness   = recorded days ÷ expected school days so far.
 * A report whose completeness is below 100% is PROVISIONAL.
 */
import { academicDayStatus, addDaysToKey, type CalendarDayRecord } from '@/lib/school-calendar';

export interface AttendanceMeasures {
  expectedDays: number;
  recordedDays: number;
  present: number;
  late: number;
  absent: number;
  excused: number;
  unrecorded: number;
  /** presence ÷ recorded days, 0–1; null when nothing is recorded. */
  recordedAttendanceRate: number | null;
  /** recorded ÷ expected, 0–1; null when no school day has passed yet. */
  completeness: number | null;
  provisional: boolean;
}

export interface SchoolCalendarFacts {
  termStartDate?: string | null;
  termEndDate?: string | null;
  schoolWeekDays?: unknown;
  legacyHolidays?: string[];
  /** schoolCalendarDays records keyed by yyyy-MM-dd. */
  dayRecords?: Map<string, CalendarDayRecord | null> | Record<string, CalendarDayRecord | null>;
}

const KEY = /^\d{4}-\d{2}-\d{2}$/;

/** Is this a school day for the class (attendance expected)? Same decision as the register and the rules. */
export function schoolDayChecker(facts: SchoolCalendarFacts, classId?: string | null) {
  const recs = facts.dayRecords instanceof Map ? facts.dayRecords : new Map(Object.entries(facts.dayRecords || {}));
  return (dayKey: string): boolean => {
    try {
      return academicDayStatus(dayKey, {
        termStartDate: facts.termStartDate || null,
        termEndDate: facts.termEndDate || null,
        schoolWeekDays: facts.schoolWeekDays,
        legacyHolidays: facts.legacyHolidays || [],
        day: recs.get(dayKey) || null,
        classId: classId || undefined,
      } as any).attendanceAllowed;
    } catch { return false; }
  };
}

/** The school day of an attendance record: `dateStr`, else the stored `date` (+12h so a local-midnight stamp east of UTC keeps its day). */
export function attendanceDayKey(r: any): string {
  if (typeof r?.dateStr === 'string' && KEY.test(r.dateStr)) return r.dateStr;
  const v = r?.date;
  const ms = typeof v?.toMillis === 'function' ? v.toMillis() : typeof v?.seconds === 'number' ? v.seconds * 1000 : v ? new Date(v).getTime() : NaN;
  return Number.isFinite(ms) ? new Date(ms + 12 * 3600 * 1000).toISOString().slice(0, 10) : '';
}

export function summariseAttendance(params: {
  records: any[];
  studentKeys: string | string[];
  fromDate: string;
  toDate: string;
  today: string;
  isSchoolDay: (dayKey: string) => boolean;
  /** Optional enrolment window of the student (only when the school records it; never guessed). */
  enrolledFrom?: string | null;
  enrolledTo?: string | null;
}): AttendanceMeasures {
  const keys = new Set((Array.isArray(params.studentKeys) ? params.studentKeys : [params.studentKeys]).filter(Boolean));
  const start = [params.fromDate, params.enrolledFrom].filter((d): d is string => !!d && KEY.test(d)).sort().pop()!;
  const end = [params.toDate, params.today, params.enrolledTo].filter((d): d is string => !!d && KEY.test(d)).sort()[0];
  const expected = new Set<string>();
  if (start && end) {
    for (let d = start, n = 0; d <= end && n < 400; d = addDaysToKey(d, 1), n++) if (params.isSchoolDay(d)) expected.add(d);
  }
  const byDay = new Map<string, string>();
  for (const r of params.records || []) {
    if (!r?.studentId || !keys.has(r.studentId) || typeof r.status !== 'string') continue;
    const day = attendanceDayKey(r);
    if (expected.has(day)) byDay.set(day, r.status);
  }
  const m = { present: 0, late: 0, absent: 0, excused: 0 };
  byDay.forEach(s => {
    if (s === 'Present') m.present++;
    else if (s === 'Late') m.late++;
    else if (s === 'Absent') m.absent++;
    else if (s === 'Excused') m.excused++;
  });
  const recordedDays = m.present + m.late + m.absent + m.excused;
  const expectedDays = expected.size;
  const r4 = (x: number) => Math.round(x * 10000) / 10000;
  return {
    expectedDays,
    recordedDays,
    ...m,
    unrecorded: Math.max(0, expectedDays - recordedDays),
    recordedAttendanceRate: recordedDays ? r4((m.present + m.late) / recordedDays) : null,
    completeness: expectedDays ? r4(recordedDays / expectedDays) : null,
    provisional: expectedDays > 0 && recordedDays < expectedDays,
  };
}

/** Report-card fields for the measures (new cards only; issued cards are never recomputed). */
export function attendanceReportFields(m: AttendanceMeasures) {
  return {
    studentPresentDays: m.present + m.late,
    totalClassDays: m.recordedDays,
    attendanceExpectedDays: m.expectedDays,
    attendanceAbsentDays: m.absent,
    attendanceExcusedDays: m.excused,
    attendanceUnrecordedDays: m.unrecorded,
    attendanceRate: m.recordedAttendanceRate,
    attendanceCompleteness: m.completeness,
    attendanceProvisional: m.provisional,
    attendancePolicy: 'recorded-v1',
  };
}
