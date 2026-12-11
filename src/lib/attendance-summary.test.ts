import { describe, expect, it } from 'vitest';
import { schoolDayChecker, summariseAttendance, attendanceReportFields } from './attendance-summary';

// Term 11 Jan – 9 Apr 2027; 8 Mar a holiday; 16 Jan (Saturday) an exceptional day for b4 only.
const facts = {
  termStartDate: '2027-01-11', termEndDate: '2027-04-09', legacyHolidays: ['2027-03-08'],
  dayRecords: { '2027-01-16': { kind: 'Exceptional School Day', attendance: 'open', classIds: ['b4'] } as any },
};
const isSchoolDay = schoolDayChecker(facts, 'b4');
const rec = (dateStr: string, studentId: string, status: string) => ({ dateStr, studentId, status });

describe('attendance reporting policy', () => {
  it('weekdays of the term plus the exceptional day; holidays, weekends, outside the term excluded', () => {
    expect(isSchoolDay('2027-01-11')).toBe(true);
    expect(isSchoolDay('2027-01-16')).toBe(true);
    expect(schoolDayChecker(facts, 'b5')('2027-01-16')).toBe(false);
    expect(isSchoolDay('2027-01-17')).toBe(false);
    expect(isSchoolDay('2027-03-08')).toBe(false);
    expect(isSchoolDay('2027-01-08')).toBe(false);
  });

  const week = { fromDate: '2027-01-11', toDate: '2027-04-09', today: '2027-01-15', isSchoolDay }; // 5 school days so far
  it('present and late are presence; absent and excused separate; unrecorded is not absence', () => {
    const m = summariseAttendance({ ...week, studentKeys: 'a', records: [
      rec('2027-01-11', 'a', 'Present'), rec('2027-01-12', 'a', 'Late'), rec('2027-01-13', 'a', 'Absent'), rec('2027-01-14', 'a', 'Excused'),
    ] });
    expect(m).toMatchObject({ expectedDays: 5, recordedDays: 4, present: 1, late: 1, absent: 1, excused: 1, unrecorded: 1, recordedAttendanceRate: 0.5, completeness: 0.8, provisional: true });
  });

  it('a complete record is not provisional', () => {
    const m = summariseAttendance({ ...week, studentKeys: ['a', 'adm-1'], records: ['11', '12', '13', '14', '15'].map(d => rec(`2027-01-${d}`, d === '15' ? 'adm-1' : 'a', 'Present')) });
    expect(m).toMatchObject({ recordedDays: 5, recordedAttendanceRate: 1, completeness: 1, provisional: false });
  });

  it('records on non-school or future days are excluded; other students ignored', () => {
    const m = summariseAttendance({ ...week, studentKeys: 'a', records: [
      rec('2027-01-17', 'a', 'Present'), rec('2027-01-20', 'a', 'Present'), rec('2027-01-11', 'b', 'Absent'),
    ] });
    expect(m).toMatchObject({ recordedDays: 0, recordedAttendanceRate: null, unrecorded: 5 });
  });

  it('an enrolment date, when recorded, limits the expected days; none is guessed', () => {
    const m = summariseAttendance({ ...week, studentKeys: 'a', enrolledFrom: '2027-01-14', records: [rec('2027-01-14', 'a', 'Present')] });
    expect(m.expectedDays).toBe(2);
  });

  it('nothing expected before the term starts', () => {
    const m = summariseAttendance({ ...week, today: '2027-01-05', studentKeys: 'a', records: [] });
    expect(m).toMatchObject({ expectedDays: 0, completeness: null, provisional: false });
  });

  it('report-card fields', () => {
    const f = attendanceReportFields(summariseAttendance({ ...week, studentKeys: 'a', records: [rec('2027-01-11', 'a', 'Late')] }));
    expect(f).toMatchObject({ studentPresentDays: 1, totalClassDays: 1, attendanceExpectedDays: 5, attendanceProvisional: true, attendancePolicy: 'recorded-v1' });
  });
});
