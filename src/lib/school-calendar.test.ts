import { describe, expect, it } from 'vitest';
import { academicDayStatus, calendarDayDocId, isoWeekdayOfKey, schoolWeekDaysOf } from './school-calendar';

const term = { termStartDate: '2027-01-11', termEndDate: '2027-04-09' };
const st = (day: string, extra: any = {}) => academicDayStatus(day, { ...term, ...extra });

describe('academicDayStatus', () => {
  it('normal school day: attendance and both services allowed', () => {
    expect(st('2027-01-13')).toEqual({ attendanceAllowed: true, status: 'school-day', services: { canteen: true, transport: true }, termDatesMissing: false });
  });

  it('first and last day of term are school days; before re-opening and after closing are not', () => {
    expect(st('2027-01-11').attendanceAllowed).toBe(true);
    expect(st('2027-04-09').attendanceAllowed).toBe(true);
    expect(st('2027-01-08')).toMatchObject({ attendanceAllowed: false, status: 'before-reopening', services: { canteen: false, transport: false } });
    expect(st('2027-04-12')).toMatchObject({ attendanceAllowed: false, status: 'after-closing' });
  });

  it('weekends (ISO weekdays), and a school that teaches on Saturdays', () => {
    expect(isoWeekdayOfKey('2027-01-16')).toBe(6);
    expect(isoWeekdayOfKey('2027-01-17')).toBe(7);
    expect(st('2027-01-16').status).toBe('weekend');
    expect(st('2027-01-17').status).toBe('weekend');
    expect(st('2027-01-16', { schoolWeekDays: [1, 2, 3, 4, 5, 6] }).attendanceAllowed).toBe(true);
    expect(schoolWeekDaysOf([0, 8, 'x'])).toEqual([1, 2, 3, 4, 5]);
  });

  it('public holiday, mid-term break and closure records close the day', () => {
    expect(st('2027-03-08', { day: { kind: 'Public Holiday', attendance: 'closed' } }).status).toBe('public-holiday');
    expect(st('2027-02-17', { day: { kind: 'Mid-term Break', attendance: 'closed' } }).status).toBe('mid-term-break');
    expect(st('2027-02-03', { day: { kind: 'School Closure', attendance: 'closed' } })).toMatchObject({ attendanceAllowed: false, status: 'school-closure' });
  });

  it('legacy single-date Holiday events still close the day (dashboard transition)', () => {
    expect(st('2027-03-08', { legacyHolidays: ['2027-03-08'] }).status).toBe('public-holiday');
  });

  it('an authorised exceptional day opens a weekend or holiday; services only as the school allows', () => {
    const sat = st('2027-01-16', { day: { kind: 'Exceptional School Day', attendance: 'open', services: { canteen: true } } });
    expect(sat).toMatchObject({ attendanceAllowed: true, status: 'exceptional-day', services: { canteen: true, transport: false } });
    expect(st('2027-03-08', { legacyHolidays: ['2027-03-08'], day: { kind: 'Exceptional School Day', attendance: 'open' } }))
      .toMatchObject({ attendanceAllowed: true, services: { canteen: false, transport: false } });
  });

  it('a vacation session opens a day outside the term, optionally for some classes only', () => {
    const day = { kind: 'Vacation Session', attendance: 'open', classIds: ['jhs3'] } as const;
    expect(st('2027-04-20', { day: { ...day }, classId: 'jhs3' })).toMatchObject({ attendanceAllowed: true, status: 'vacation-session' });
    expect(st('2027-04-20', { day: { ...day }, classId: 'b4' })).toMatchObject({ attendanceAllowed: false, status: 'not-open-for-class' });
  });

  it('a cleared record falls back to the routine rules', () => {
    expect(st('2027-01-13', { day: { kind: 'Cleared', attendance: 'routine' } }).status).toBe('school-day');
    expect(st('2027-01-16', { day: { kind: 'Cleared', attendance: 'routine' } }).status).toBe('weekend');
  });

  it('incomplete calendars: missing term dates are reported, never invented', () => {
    expect(academicDayStatus('2027-01-13', {})).toMatchObject({ attendanceAllowed: true, termDatesMissing: true });
    expect(academicDayStatus('2027-01-16', { termStartDate: '2027-01-11' })).toMatchObject({ attendanceAllowed: false, status: 'weekend', termDatesMissing: true });
    expect(academicDayStatus('2027-01-05', { termStartDate: '2027-01-11' }).status).toBe('before-reopening');
  });

  it('rejects malformed keys; day record ids are school + date', () => {
    expect(() => academicDayStatus('13/01/2027', term)).toThrow();
    expect(calendarDayDocId('s1', '2027-01-16')).toBe('s1_2027-01-16');
  });
});

import { addDaysToKey, calendarDayRecordsForEvent } from './school-calendar';

describe('calendarDayRecordsForEvent', () => {
  const base = { schoolId: 's1', eventId: 'e1', updatedBy: 'admin-1' };
  it('a mid-term break range becomes one closed record per day, across a month end', () => {
    const r = calendarDayRecordsForEvent({ ...base, type: 'Mid-term Break', fromDate: '2027-02-26', toDate: '2027-03-02' });
    expect(r.map(x => x.dateStr)).toEqual(['2027-02-26', '2027-02-27', '2027-02-28', '2027-03-01', '2027-03-02']);
    expect(r.every(x => x.attendance === 'closed' && x.kind === 'Mid-term Break' && x.eventId === 'e1')).toBe(true);
    expect(addDaysToKey('2028-02-28', 1)).toBe('2028-02-29');
  });
  it('a legacy Holiday is a public holiday; ordinary events create nothing', () => {
    expect(calendarDayRecordsForEvent({ ...base, type: 'Holiday', fromDate: '2027-03-08' })).toMatchObject([{ kind: 'Public Holiday', attendance: 'closed', dateStr: '2027-03-08' }]);
    expect(calendarDayRecordsForEvent({ ...base, type: 'Meeting', fromDate: '2027-03-08' })).toEqual([]);
  });
  it('open sessions carry classes and services (off unless enabled)', () => {
    const [v] = calendarDayRecordsForEvent({ ...base, type: 'Vacation Session', fromDate: '2027-04-20', classIds: ['jhs3'], services: { canteen: true } });
    expect(v).toMatchObject({ attendance: 'open', classIds: ['jhs3'], services: { canteen: true, transport: false } });
  });
  it('refuses reversed or over-long ranges', () => {
    expect(() => calendarDayRecordsForEvent({ ...base, type: 'School Closure', fromDate: '2027-03-08', toDate: '2027-03-01' })).toThrow();
    expect(() => calendarDayRecordsForEvent({ ...base, type: 'School Closure', fromDate: '2027-01-01', toDate: '2027-12-31' })).toThrow();
  });
});
