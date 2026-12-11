import { describe, expect, it } from 'vitest';
import { describeSchoolDayReasons, schoolDayEligibility, weekdayOfKey } from './school-day-eligibility';

const term = { termStartDate: '2027-01-11', termEndDate: '2027-04-09' };

describe('schoolDayEligibility', () => {
  it('accepts a normal weekday inside the term', () => {
    expect(schoolDayEligibility('2027-01-13', term)).toEqual({ isSchoolDay: true, reasons: [] });
  });

  it('includes the first and last day of term', () => {
    expect(schoolDayEligibility('2027-01-11', term).isSchoolDay).toBe(true);
    expect(schoolDayEligibility('2027-04-09', term).isSchoolDay).toBe(true);
  });

  it('flags days before the term starts and after it ends', () => {
    expect(schoolDayEligibility('2027-01-08', term)).toEqual({ isSchoolDay: false, reasons: ['before-term-start'] });
    expect(schoolDayEligibility('2027-04-12', term)).toEqual({ isSchoolDay: false, reasons: ['after-term-end'] });
  });

  it('flags weekends using the calendar date, not the device timezone', () => {
    expect(weekdayOfKey('2027-01-16')).toBe(6);
    expect(schoolDayEligibility('2027-01-16', term)).toEqual({ isSchoolDay: false, reasons: ['weekend'] });
    expect(schoolDayEligibility('2027-01-17', term).reasons).toEqual(['weekend']);
  });

  it('honours a custom weekend', () => {
    expect(schoolDayEligibility('2027-01-16', { ...term, weekendDays: [0] }).isSchoolDay).toBe(true);
  });

  it('flags calendar holidays', () => {
    const r = schoolDayEligibility('2027-03-08', { ...term, holidays: ['2027-03-08'] });
    expect(r).toEqual({ isSchoolDay: false, reasons: ['holiday'] });
  });

  it('lets an approved exceptional day override weekend and holiday, but not the term window', () => {
    expect(schoolDayEligibility('2027-01-16', { ...term, exceptionalSchoolDays: ['2027-01-16'] }).isSchoolDay).toBe(true);
    expect(schoolDayEligibility('2027-03-08', { ...term, holidays: ['2027-03-08'], exceptionalSchoolDays: ['2027-03-08'] }).isSchoolDay).toBe(true);
    expect(schoolDayEligibility('2027-04-17', { ...term, exceptionalSchoolDays: ['2027-04-17'] }).reasons).toEqual(['after-term-end']);
  });

  it('reports missing term dates without treating the day as outside the session', () => {
    expect(schoolDayEligibility('2027-01-13', {})).toEqual({ isSchoolDay: true, reasons: ['no-term-dates'] });
    expect(schoolDayEligibility('2027-01-16', { termStartDate: 'bad' })).toEqual({ isSchoolDay: false, reasons: ['no-term-dates', 'weekend'] });
  });

  it('rejects malformed day keys', () => {
    expect(() => schoolDayEligibility('13/01/2027', term)).toThrow();
  });

  it('describes reasons in plain words', () => {
    expect(describeSchoolDayReasons(['weekend', 'holiday'])).toBe('it is a weekend; it is marked as a holiday on the school calendar');
  });
});
