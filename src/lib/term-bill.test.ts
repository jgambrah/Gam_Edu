import { describe, it, expect } from 'vitest';
import { buildTermBill, studentDailyRates, termBillPlacement } from '@/lib/term-bill';
import { buildTermBillPdf } from '@/lib/term-bill-pdf';
import { makeTermStamp } from '@/lib/term';

const T1 = makeTermStamp('2026-2027', 'First Term')!;
const T2 = makeTermStamp('2026-2027', 'Second Term')!;
const T3 = makeTermStamp('2026-2027', 'Third Term')!;
const d = (iso: string) => new Date(`${iso}T00:00:00Z`);

let n = 0;
const rec = (data: Record<string, any>) => ({
  id: `r${++n}`, studentId: 'stu1', amountPaid: 0, waiverAmount: 0, status: 'Unpaid', isArchived: false,
  createdAt: d('2026-12-14'), dueDate: d('2027-01-12'), ...data,
});

function deepFreeze<T>(o: T): T {
  Object.values(o as any).forEach(v => { if (v && typeof v === 'object' && !Object.isFrozen(v)) deepFreeze(v); });
  return Object.freeze(o);
}

/** Bill for Second Term issued in the vacation, while First Term is still the school's current term. */
function vacationScenario() {
  return [
    rec({ ...T1, type: 'Tuition Fee', description: 'Tuition Fee', billedAmount: 1000, amountPaid: 700, createdAt: d('2026-09-10'), dueDate: d('2026-09-30') }),
    rec({ ...T1, type: 'Canteen Fee (Daily)', description: 'Canteen - 10 Dec', billedAmount: 10, createdAt: d('2026-12-10'), dueDate: d('2026-12-10') }),
    rec({ ...T1, type: 'Canteen Fee (Daily)', description: 'Canteen - 11 Dec', billedAmount: 10, amountPaid: 10, createdAt: d('2026-12-11'), dueDate: d('2026-12-11') }),
    rec({ ...T2, type: 'Tuition Fee', description: 'Tuition Fee', billedAmount: 1200, waiverAmount: 200, amountPaid: 500 }), // scholarship + advance payment
    rec({ ...T2, type: 'Other', description: 'ICT Fee', billedAmount: 100 }),
    rec({ ...T2, type: 'Canteen Fee (Termly)', description: 'Canteen Fee - Termly', billedAmount: 400 }),
    rec({ ...T3, type: 'Examination Fee', description: 'BECE registration', billedAmount: 250 }), // prepared for a later term
    rec({ ...T1, type: 'Tuition Fee', billedAmount: 999, isArchived: true }), // closed-term original: ignored
    rec({ ...T2, type: 'Tuition Fee', billedAmount: 77, status: 'Reversed' }), // completed reversal: ignored like the ledger
  ];
}

describe('Student Term Bill', () => {
  it('builds the four sections for a bill issued before re-opening, reconciled to the ledger', () => {
    const records = deepFreeze(vacationScenario());
    const bill = buildTermBill({ studentKey: 'stu1', term: T2, records, reopeningDate: '2027-01-12', today: '2026-12-15',
      dailyRates: [{ service: 'Transport', rate: 8, basis: 'Route: Kasoa' }] });

    // A: 300 tuition + 10 unpaid canteen from First Term (the paid canteen day is not shown).
    expect(bill.previous.fees.map(l => l.amount)).toEqual([300]);
    expect(bill.previous.dailyLevies.map(l => l.amount)).toEqual([10]);
    expect(bill.previous.total).toBe(310);
    // B: only Second Term's charges; the termly canteen charge is a fixed fee here.
    expect(bill.current.charges.map(l => [l.label, l.amount])).toEqual([['Tuition Fee', 1200], ['ICT Fee', 100], ['Canteen Fee - Termly', 400]]);
    expect(bill.current.totalDiscounts).toBe(200);
    expect(bill.current.netCharges).toBe(1500);
    // C: 310 + 1700 − 200 − 500 advance payment = 1310.
    expect(bill.summary).toEqual({ previousBalance: 310, currentCharges: 1700, discounts: 200, payments: 500, dailyLeviesUnpaid: 0, netPayable: 1310 });
    // Reconciliation: equals the ledger balance of exactly the records included.
    expect(bill.reconciliation.difference).toBe(0);
    expect(bill.reconciliation.ledgerBalanceOfIncluded).toBe(1310);
    // The Third Term bill is excluded and reported.
    expect(bill.reconciliation.excludedLaterTermBills).toEqual({ count: 1, balance: 250 });
    // D: daily rate disclosed, not in the total.
    expect(bill.daily.combinedRate).toBe(8);
    expect(bill.paymentDueDate).toBe('2027-01-12');
    expect(bill.reference).toBe('TB-2026-2027_T2-STU1');
  });

  it('after the rollover: Arrears/Credit Brought Forward and rollover adjustments are previous balance', () => {
    const records = [
      rec({ ...T2, type: 'Arrears Brought Forward', category: 'Arrears', isCarryForward: false, description: 'Arrears brought forward from First Term', billedAmount: 310 }),
      rec({ ...T2, type: 'Credit Adjustment', category: 'Credit', adjustsRolloverId: 'x', billedAmount: 0, amountPaid: 100, status: 'Paid' }),
      rec({ ...T2, type: 'Tuition Fee', billedAmount: 1200 }),
    ];
    const bill = buildTermBill({ studentKey: 'stu1', term: T2, records, today: '2027-01-20' });
    expect(bill.previous.fees.map(l => l.amount)).toEqual([310]);
    expect(bill.previous.credits.map(l => l.amount)).toEqual([-100]);
    expect(bill.previous.total).toBe(210);
    expect(bill.summary.netPayable).toBe(1410);
    expect(bill.reconciliation.difference).toBe(0);
  });

  it('presents a credit balance as a credit (negative net)', () => {
    const records = [
      rec({ ...T2, type: 'Credit Brought Forward', category: 'Credit', isCarryForward: true, billedAmount: 0, amountPaid: 600, status: 'Paid' }),
      rec({ ...T2, type: 'Tuition Fee', billedAmount: 500 }),
    ];
    const bill = buildTermBill({ studentKey: 'stu1', term: T2, records, today: '2027-01-20' });
    expect(bill.summary.netPayable).toBe(-100);
    expect(bill.reconciliation.difference).toBe(0);
  });

  it('mid-term bill: separates daily levies already incurred (counted once) from future daily rates', () => {
    const records = [
      rec({ ...T2, type: 'Tuition Fee', billedAmount: 1200, amountPaid: 1200, status: 'Paid' }),
      ...[1, 2, 3, 4, 5].map(i => rec({ ...T2, type: 'Canteen Fee (Daily)', billedAmount: 10, amountPaid: i <= 2 ? 10 : 0, dueDate: d(`2027-01-1${i}`) })),
      rec({ ...T2, type: 'Transport Fee (Daily)', billedAmount: 0, voided: true, status: 'Void' }), // cancelled day
    ];
    const bill = buildTermBill({ studentKey: 'stu1', term: T2, records, today: '2027-01-20',
      dailyRates: [{ service: 'Canteen', rate: 10, basis: 'School rate' }, { service: 'Transport', rate: 8, basis: 'Route: Kasoa' }] });
    expect(bill.daily.incurred).toEqual({ count: 5, billed: 50, paid: 20, unpaid: 30 });
    expect(bill.daily.combinedRate).toBe(18);
    expect(bill.summary.netPayable).toBe(30);
    expect(bill.reconciliation.difference).toBe(0);
  });

  it('legacy records without a term are placed by date against the term start', () => {
    expect(termBillPlacement({ type: 'Tuition Fee', dueDate: d('2026-10-01') }, T2, '2027-01-12')).toBe('previous');
    expect(termBillPlacement({ type: 'Tuition Fee', dueDate: d('2027-01-15') }, T2, '2027-01-12')).toBe('current');
    expect(termBillPlacement({ type: 'Tuition Fee', dueDate: d('2027-01-15') }, T2, null)).toBe('previous');
  });

  it('generating a bill never changes the records (no financial mutation)', () => {
    const records = deepFreeze(vacationScenario());
    const before = JSON.stringify(records);
    expect(() => buildTermBill({ studentKey: 'stu1', term: T2, records, today: '2026-12-15' })).not.toThrow();
    expect(JSON.stringify(records)).toBe(before);
  });

  it('PDF shows exactly the computed figures', () => {
    const bill = buildTermBill({ studentKey: 'stu1', term: T2, records: vacationScenario(), reopeningDate: '2027-01-12', today: '2026-12-15',
      dailyRates: [{ service: 'Canteen', rate: 10, basis: 'B4 rate' }, { service: 'Transport', rate: 8, basis: 'Route: Kasoa' }] });
    const pdf = buildTermBillPdf({ bill, student: { name: 'Ama Mensah', code: 'SS-2026-0001', className: 'Basic 4' }, school: { name: 'Test School' }, compress: false });
    const text = pdf.output();
    for (const s of ['TERM BILL', 'TB-2026-2027_T2-STU1', 'GHS 1,310.00', 'GHS 310.00', 'GHS 1,500.00', 'NET AMOUNT PAYABLE', 'GHS 18.00', 'NOT included in the amount payable', 'BALANCES AS AT']) {
      expect(text).toContain(s);
    }
  });
});

describe('daily rates that apply to a student (existing configuration)', () => {
  const routes = [
    { id: 'kasoa', name: 'Kasoa', dailyRate: 8, stops: [{ assignedStudentIds: ['u1'] }] },
    { id: 'tema', name: 'Tema', dailyRate: 12, stops: [{ assignedStudentIds: ['u2'] }] },
  ];
  it('daily canteen + daily transport, by class and by route', () => {
    const canteen = { pricingModel: 'Class-Based', classRates: { b4: 10, b6: 12 } };
    expect(studentDailyRates({ uid: 'u1', classId: 'b4', usesBusService: true, transportBillingModel: 'Daily' }, canteen, routes, 'Basic 4'))
      .toEqual([{ service: 'Canteen', rate: 10, basis: 'Basic 4 rate' }, { service: 'Transport', rate: 8, basis: 'Route: Kasoa' }]);
    expect(studentDailyRates({ uid: 'u2', classId: 'b6', usesBusService: true, transportBillingModel: 'Daily' }, canteen, routes).map(r => r.rate)).toEqual([12, 12]);
  });
  it('fixed (termly) services are not shown as daily levies', () => {
    const canteen = { pricingModel: 'Flat', dailyRate: 10 };
    expect(studentDailyRates({ uid: 'u1', canteenBillingMode: 'Termly', usesBusService: true, transportBillingModel: 'Daily' }, canteen, routes).map(r => r.service)).toEqual(['Transport']);
    expect(studentDailyRates({ uid: 'u1', canteenBillingMode: 'Daily', usesBusService: true, transportBillingModel: 'Termly' }, canteen, routes).map(r => r.service)).toEqual(['Canteen']);
    expect(studentDailyRates({ uid: 'u1', canteenBillingMode: 'Termly', usesBusService: true, transportBillingModel: 'Termly' }, canteen, routes)).toEqual([]);
  });
  it('services that do not apply, or have no valid rate, are not shown', () => {
    expect(studentDailyRates({ uid: 'u1', usesCanteen: false, usesBusService: false }, { pricingModel: 'Flat', dailyRate: 10 }, routes)).toEqual([]);
    expect(studentDailyRates({ uid: 'u9', classId: 'b9', usesBusService: true, transportBillingModel: 'Daily' }, { pricingModel: 'Class-Based', classRates: {} }, routes)).toEqual([]);
  });
});
