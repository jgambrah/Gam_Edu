import { describe, expect, it } from 'vitest';
import { calendarReadiness } from './calendar-readiness';

const r = (school: any, settings: any = null, today = '2027-02-01', unapplied = 0) => calendarReadiness({ school, settings, today, unappliedLegacyHolidays: unapplied });

describe('calendarReadiness', () => {
  it('current term with both dates is ready', () => {
    expect(r({ termStartDate: '2027-01-11', termEndDate: '2027-04-09' })).toMatchObject({ status: 'ready', rulesTermStart: '2027-01-11', rulesTermEnd: '2027-04-09' });
  });
  it('an expired term is blocking (registers will be refused)', () => {
    const x = r({ termStartDate: '2026-09-08', termEndDate: '2026-12-18' });
    expect(x.status).toBe('blocking');
    expect(x.issues.map(i => i.code)).toContain('term-ended');
  });
  it('dates the wrong way round are blocking', () => {
    expect(r({ termStartDate: '2027-04-09', termEndDate: '2027-01-11' }).issues.map(i => i.code)).toContain('end-before-start');
  });
  it('missing start, non-string dates and an open-ended term after rollover', () => {
    expect(r({}).issues.map(i => i.code)).toEqual(expect.arrayContaining(['start-missing', 'end-missing']));
    expect(r({ termStartDate: { seconds: 1 }, termEndDate: '2027-04-09' }).issues.map(i => i.code)).toContain('start-format');
    expect(r({ termStartDate: '2027-01-11', termEndDate: null })).toMatchObject({ status: 'ready' }); // end missing is info only
  });
  it('the rules use schools/{id}; dates only in schoolSettings are flagged', () => {
    const x = r({ name: 'A' }, { termStartDate: '2027-01-11', termEndDate: '2027-04-09' });
    expect(x.rulesTermStart).toBeNull();
    expect(x.issues.map(i => i.code)).toContain('profiles-differ');
    expect(r(null, { termStartDate: '2027-01-11', termEndDate: '2027-04-09' })).toMatchObject({ status: 'ready', rulesTermStart: '2027-01-11' });
  });
  it('unapplied holidays need attention', () => {
    expect(r({ termStartDate: '2027-01-11', termEndDate: '2027-04-09' }, null, '2027-02-01', 2)).toMatchObject({ status: 'attention' });
  });
});
