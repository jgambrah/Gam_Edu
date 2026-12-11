/**
 * Bills sent out before the school re-opens (next term's fees raised during the vacation).
 *
 * Bug: such a bill was stamped with the closing term (the School Profile still pointed at it), so the
 * end-of-term rollover folded it into "Arrears Brought Forward" — it showed as opening balance, not as the
 * current bill. Fix: (1) the billing forms offer/ default to "Next term" once the term has ended;
 * (2) the rollover treats the term a bill was created for as authoritative and only FLAGS date-ambiguous bills.
 */
import { describe, it, expect } from 'vitest';
import {
  dayKeyOf,
  isBillDueInUpcomingTerm,
  isBillRaisedAfterTermEnd,
  defaultBillingTerm,
  makeTermStamp,
} from '@/lib/term';
import { billingTermChoice, billingFormDefaults } from '@/components/finance/BillForTermPicker';
import { computePlan } from '../../functions/src/financial-rollover';

const ts = (iso: string) => ({ toMillis: () => new Date(iso).getTime() });

const profile = {
  academicYear: '2026-2027',
  term: 'First Term',
  termStartDate: '2026-09-08',
  termEndDate: '2026-12-11',
  nextTermDate: '2027-01-12',
};

describe('dayKeyOf', () => {
  it('reads date strings, Timestamps, {seconds} and Dates', () => {
    expect(dayKeyOf('2027-01-12')).toBe('2027-01-12');
    expect(dayKeyOf(ts('2027-01-12T00:00:00Z'))).toBe('2027-01-12');
    expect(dayKeyOf({ seconds: Date.parse('2027-01-12T00:00:00Z') / 1000 })).toBe('2027-01-12');
    expect(dayKeyOf(new Date('2027-01-12T00:00:00Z'))).toBe('2027-01-12');
  });
  it('keeps the picked day for a date saved at local midnight east of UTC', () => {
    // 12 Jan picked in UTC+1 is stored as 11 Jan 23:00 UTC.
    expect(dayKeyOf(ts('2027-01-11T23:00:00Z'))).toBe('2027-01-12');
  });
  it('returns empty for missing or unreadable values', () => {
    expect(dayKeyOf(null)).toBe('');
    expect(dayKeyOf('')).toBe('');
    expect(dayKeyOf('not a date')).toBe('');
  });
});

describe('isBillDueInUpcomingTerm', () => {
  it('is true for a bill due on or after re-opening', () => {
    expect(isBillDueInUpcomingTerm({ type: 'Tuition Fee', dueDate: ts('2027-01-12T00:00:00Z') }, '2027-01-12')).toBe(true);
    expect(isBillDueInUpcomingTerm({ type: 'Tuition Fee', dueDate: ts('2027-02-01T00:00:00Z') }, '2027-01-12')).toBe(true);
  });
  it('is false for a bill due before re-opening, with no due date, or with no re-opening date', () => {
    expect(isBillDueInUpcomingTerm({ type: 'Tuition Fee', dueDate: ts('2026-12-20T00:00:00Z') }, '2027-01-12')).toBe(false);
    expect(isBillDueInUpcomingTerm({ type: 'Tuition Fee' }, '2027-01-12')).toBe(false);
    expect(isBillDueInUpcomingTerm({ type: 'Tuition Fee', dueDate: ts('2027-01-12T00:00:00Z') }, null)).toBe(false);
  });
  it('never applies to balances carried from earlier terms', () => {
    const due = ts('2027-01-12T00:00:00Z');
    expect(isBillDueInUpcomingTerm({ isCarryForward: true, dueDate: due }, '2027-01-12')).toBe(false);
    expect(isBillDueInUpcomingTerm({ isOpeningBalance: true, dueDate: due }, '2027-01-12')).toBe(false);
    expect(isBillDueInUpcomingTerm({ category: 'Arrears', dueDate: due }, '2027-01-12')).toBe(false);
    expect(isBillDueInUpcomingTerm({ description: 'Arrears Brought Forward', dueDate: due }, '2027-01-12')).toBe(false);
  });
});

describe('isBillRaisedAfterTermEnd', () => {
  it('flags a non-daily bill created after the term ended', () => {
    expect(isBillRaisedAfterTermEnd({ type: 'Tuition Fee', createdAt: ts('2026-12-15T10:00:00Z') }, '2026-12-11')).toBe(true);
    expect(isBillRaisedAfterTermEnd({ type: 'Tuition Fee', createdAt: ts('2026-12-10T10:00:00Z') }, '2026-12-11')).toBe(false);
  });
  it('ignores daily levies and carried balances', () => {
    expect(isBillRaisedAfterTermEnd({ type: 'Canteen Fee (Daily)', createdAt: ts('2026-12-15T10:00:00Z') }, '2026-12-11')).toBe(false);
    expect(isBillRaisedAfterTermEnd({ isOpeningBalance: true, createdAt: ts('2026-12-15T10:00:00Z') }, '2026-12-11')).toBe(false);
  });
});

describe('defaultBillingTerm / billingTermChoice', () => {
  it('defaults to the current term while it is running', () => {
    const d = defaultBillingTerm(profile, '2026-11-02');
    expect(d?.isNextTerm).toBe(false);
    expect(d?.stamp.termId).toBe('2026-2027_T1');
  });
  it('defaults to the next term once the term end date has passed, due on re-opening', () => {
    const d = defaultBillingTerm(profile, '2026-12-14');
    expect(d?.isNextTerm).toBe(true);
    expect(d?.stamp.termId).toBe('2026-2027_T2');
    expect(d?.dueDate).toBe('2027-01-12');
  });
  it('moves from Third Term to First Term of the next academic year', () => {
    const d = defaultBillingTerm({ ...profile, term: 'Third Term', termEndDate: '2027-07-23', nextTermDate: '2027-09-07' }, '2027-08-01');
    expect(d?.stamp.termId).toBe('2027-2028_T1');
  });
  it('is null when the school has no current term', () => {
    expect(defaultBillingTerm({}, '2026-12-14')).toBeNull();
    expect(billingTermChoice({}, '2026-12-14')).toBeNull();
  });
  it('form defaults stamp the bill with the next term after the term has ended', () => {
    const choice = billingTermChoice(profile, '2026-12-14');
    const v = billingFormDefaults(choice, '2026-2027', 'First Term');
    expect(makeTermStamp(v.academicYear, v.term)?.termId).toBe('2026-2027_T2');
    expect(v.dueDate.getFullYear()).toBe(2027);
    expect(v.dueDate.getMonth()).toBe(0);
    expect(v.dueDate.getDate()).toBe(12);
  });
  it('form defaults keep the current term during the term', () => {
    const choice = billingTermChoice(profile, '2026-11-02');
    const v = billingFormDefaults(choice, '2026-2027', 'First Term');
    expect(makeTermStamp(v.academicYear, v.term)?.termId).toBe('2026-2027_T1');
  });
});

// ── Rollover plan against an in-memory financialRecords collection ──────────────────────────────────
function fakeDb(records: Record<string, any>) {
  return {
    collection: () => ({
      where: () => ({
        get: async () => ({
          docs: Object.entries(records).map(([id, data]) => ({ id, data: () => data })),
        }),
      }),
    }),
  } as any;
}

describe('end-of-term rollover plan (explicit term is authoritative; dates are review evidence only)', () => {
  const from = makeTermStamp('2026-2027', 'First Term')!;
  const to = makeTermStamp('2026-2027', 'Second Term')!;
  const base = { schoolId: 's1', studentId: 'stu1', studentName: 'Ama Mensah', amountPaid: 0, waiverAmount: 0 };

  it('keeps a bill created for next term out of the arrears, whatever its due date', async () => {
    const db = fakeDb({
      oldTuition: { ...base, ...from, type: 'Tuition Fee', billedAmount: 500, amountPaid: 300, dueDate: ts('2026-09-08T00:00:00Z'), createdAt: ts('2026-09-01T09:00:00Z') },
      nextTermBill: { ...base, ...to, type: 'Tuition Fee', billedAmount: 900, dueDate: ts('2026-12-20T00:00:00Z'), createdAt: ts('2026-12-15T09:00:00Z') },
    });
    const plan = await computePlan(db, 's1', from, to, profile);
    expect(plan.recordIds).toEqual(['oldTuition']);
    expect(plan.totals.arrearsCarried).toBe(200); // only the unpaid part of the old bill, not the 900
    expect(plan.upcomingTermBills).toEqual({ count: 1, amount: 900 });
    expect(plan.reviewItems).toEqual([]);
  });

  it('does NOT move a closing-term bill just because it is due after re-opening; flags it when raised in the vacation', async () => {
    const db = fakeDb({
      vacationBill: { ...base, ...from, type: 'Tuition Fee', billedAmount: 900, dueDate: ts('2027-01-12T00:00:00Z'), createdAt: ts('2026-12-15T09:00:00Z') },
    });
    const plan = await computePlan(db, 's1', from, to, profile);
    expect(plan.recordIds).toEqual(['vacationBill']);
    expect(plan.totals.arrearsCarried).toBe(900);
    expect(plan.reviewItems.map(b => b.recordId)).toEqual(['vacationBill']);
  });

  it('still carries an opening balance forward even if its due date is after re-opening', async () => {
    const db = fakeDb({
      opening: { ...base, ...from, type: 'Other', isOpeningBalance: true, description: 'Opening Balance', billedAmount: 150, dueDate: ts('2027-01-20T00:00:00Z') },
    });
    const plan = await computePlan(db, 's1', from, to, profile);
    expect(plan.reviewItems).toEqual([]);
    expect(plan.totals.arrearsCarried).toBe(150);
  });

  it('keeps explicit next-term bills out of the arrears even with no re-opening date', async () => {
    const db = fakeDb({
      nextTermBill: { ...base, ...to, type: 'Tuition Fee', billedAmount: 900, dueDate: ts('2027-01-12T00:00:00Z') },
    });
    const plan = await computePlan(db, 's1', from, to, { ...profile, nextTermDate: null });
    expect(plan.recordIds).toEqual([]);
    expect(plan.totals.arrearsCarried).toBe(0);
  });

  it('does not count this rollover\'s own brought-forward documents as upcoming bills', async () => {
    const db = fakeDb({
      abf: { ...base, ...to, type: 'Arrears Brought Forward', category: 'Arrears', rolloverId: 'x', billedAmount: 200 },
    });
    const plan = await computePlan(db, 's1', from, to, profile);
    expect(plan.recordIds).toEqual([]);
    expect(plan.upcomingTermBills.count).toBe(0);
  });
});
