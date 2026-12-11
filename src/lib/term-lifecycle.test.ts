/** BILL-30: the read-only term lifecycle summary shown in Finance Settings. */
import { describe, it, expect } from 'vitest';
import { summariseTermLifecycle } from '@/lib/term-lifecycle';

// The profile exactly as executeTermFinancialRollover leaves it after closing T2 (functions/src/financial-rollover.ts).
const afterRollover = {
  academicYear: '2026-2027', term: 'Third Term', currentTermId: '2026-2027_T3', termStatus: 'Active',
  termStartDate: '2027-04-27', termEndDate: null, nextTermDate: null,
  lastRolledOverTermId: '2026-2027_T2', rolledOverTermIds: ['2026-2027_T1', '2026-2027_T2'], lastTermRolloverAt: '2027-04-12',
};
const terms = [
  { id: '2026-2027_T2', data: { startDate: '2027-01-11', endDate: '2027-04-09', financialClosedAt: '2027-04-12', rolloverId: 'r2' } },
  { id: '2026-2027_T1', data: { startDate: '2026-09-08', endDate: '2026-12-18', financialClosedAt: '2026-12-21', rolloverId: 'r1', isUnlockedForCorrection: true, unlockExpiresAt: '2027-04-14' } },
];

describe('summariseTermLifecycle', () => {
  it('after rollover the incoming term is shown active, activated by the rollover itself', () => {
    const s = summariseTermLifecycle(afterRollover, terms, '2027-04-28');
    expect(s.active?.termId).toBe('2026-2027_T3');
    expect(s.activatedByRollover).toEqual({ fromTermId: '2026-2027_T2', fromLabel: 'Second Term 2026-2027', at: '2027-04-12' });
    expect(s.closedTerms.map(t => [t.termId, t.correction])).toEqual([['2026-2027_T2', 'none'], ['2026-2027_T1', 'window-open']]);
    expect(s.closedTerms[1].correctionUntil).toBe('2027-04-14');
    // The rollover clears the closing date: the school is told to set the new term's dates.
    expect(s.warnings.some(w => w.includes('no closing date'))).toBe(true);
  });

  it('a term past its end date and not closed is flagged; a closed term still current is flagged', () => {
    const open = { academicYear: '2026-2027', term: 'Second Term', termStartDate: '2027-01-11', termEndDate: '2027-04-09', nextTermDate: '2027-04-27', rolledOverTermIds: ['2026-2027_T1'] };
    expect(summariseTermLifecycle(open, [], '2027-04-15').warnings.some(w => w.includes('has not been closed'))).toBe(true);
    expect(summariseTermLifecycle(open, [], '2027-03-01').warnings).toEqual([]);
    expect(summariseTermLifecycle(open, [], '2027-03-01').activatedByRollover).toBeNull();
    const stuck = { ...open, rolledOverTermIds: ['2026-2027_T2'] };
    expect(summariseTermLifecycle(stuck, [], '2027-04-15').warnings.some(w => w.includes('recorded as closed'))).toBe(true);
  });

  it('closed terms recorded only on the profile are still listed; no current term is a warning', () => {
    const s = summariseTermLifecycle({ rolledOverTermIds: ['2025-2026_T3'] }, [], '2027-01-01');
    expect(s.active).toBeNull();
    expect(s.closedTerms.map(t => t.termId)).toEqual(['2025-2026_T3']);
    expect(s.warnings[0]).toContain('No current term');
  });
});
