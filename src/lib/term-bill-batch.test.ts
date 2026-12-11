import { describe, expect, it } from 'vitest';
import { termBillForStudent, termBillsForStudents, termBillBatchTotals, type TermBillContext } from '@/lib/term-bill-batch';
import { buildTermBillPdf } from '@/lib/term-bill-pdf';

const term = { academicYear: '2026/2027', term: 'Second Term', termId: '2026-2027_T2' } as any;
const ctx: TermBillContext = {
  schoolId: 's1', term, termStartDate: '2027-01-11', reopeningDate: '2027-01-11', today: '2027-01-05',
  canteen: { pricingModel: 'Flat', dailyRate: 10 },
  routes: [{ id: 'r1', name: 'East', dailyRate: 8, stops: [{ assignedStudentIds: ['u2'] }] }],
  arrangements: [
    { id: 'a1', schoolId: 's1', studentId: 'u3', service: 'canteen', method: 'Daily', rate: 6, effectiveFrom: '2026-09-01', status: 'Approved' },
    { id: 'a2', schoolId: 's1', studentId: 'u4', service: 'canteen', method: 'Exempt', effectiveFrom: '2026-09-01', status: 'Approved' },
    { id: 'a3', schoolId: 's1', studentId: 'u1', service: 'canteen', method: 'Daily', rate: 1, effectiveFrom: '2026-09-01', status: 'Pending' },
  ],
  rateDay: '2027-01-11',
  classNames: { b4: 'Basic 4' },
};
const stamp = { academicYear: '2026/2027', term: 'Second Term', termId: '2026-2027_T2' };
const bill = (id: string, studentId: string, billedAmount: number, extra: any = {}) => ({ id, schoolId: 's1', studentId, billedAmount, amountPaid: 0, type: 'Tuition Fee', ...stamp, ...extra });

const students = [
  { uid: 'u1', id: 'u1', firstName: 'Ama', classId: 'b4' },                                                    // daily canteen
  { uid: 'u2', id: 'u2', firstName: 'Kofi', classId: 'b4', usesBusService: true, transportBillingModel: 'Daily' }, // canteen + bus
  { uid: 'u3', id: 'u3', firstName: 'Esi', classId: 'b4' },                                                    // individual rate
  { uid: 'u4', id: 'doc-u4', admissionNo: 'ADM4', firstName: 'Yaw', classId: 'b4' },                           // exempt; bills under several ids
];
const records = [
  bill('t1', 'u1', 900), bill('t2', 'u2', 900, { amountPaid: 300 }), bill('t3', 'u3', 900),
  bill('t4', 'ADM4', 900), bill('b4', 'doc-u4', 50, { type: 'Arrears Brought Forward', isCarryForward: true, academicYear: '2026/2027', term: 'Second Term' }),
  bill('x1', 'u1', 5000, { schoolId: 'other-school' }),       // another school: never shown
  bill('x2', 'u9', 700),                                     // another student
];

describe('bulk Term Bills', () => {
  it('each bulk bill equals the individual bill for that student', () => {
    const rows = termBillsForStudents(students, records, ctx);
    rows.forEach(r => expect(r.bill).toEqual(termBillForStudent(r.student, records, ctx)));
    // and equals an individual bill computed from only that student's own records
    const own = records.filter(r => r.studentId === 'u2');
    expect(rows[1].bill).toEqual(termBillForStudent(students[1], own, ctx));
  });

  it('never includes another student or another school', () => {
    const rows = termBillsForStudents(students, records, ctx);
    const ids = rows.flatMap(r => r.bill.reconciliation.includedRecordIds);
    expect(ids).not.toContain('x1');
    expect(ids).not.toContain('x2');
    expect(rows[0].bill.reconciliation.includedRecordIds).toEqual(['t1']);
    expect(new Set(ids).size).toBe(ids.length); // no record on two bills
  });

  it('a student billed under several identifiers gets all their bills', () => {
    const r = termBillForStudent(students[3], records, ctx);
    expect(r.reconciliation.includedRecordIds.sort()).toEqual(['b4', 't4']);
  });

  it('daily rates: school rate, route rate, approved individual rate, exemption; pending ignored', () => {
    const rows = termBillsForStudents(students, records, ctx);
    expect(rows[0].bill.daily.rates).toEqual([{ service: 'Canteen', rate: 10, basis: 'School rate' }]);
    expect(rows[1].bill.daily.rates.map(r => [r.service, r.rate])).toEqual([['Canteen', 10], ['Transport', 8]]);
    expect(rows[2].bill.daily.rates).toEqual([{ service: 'Canteen', rate: 6, basis: 'Individual rate' }]);
    expect(rows[3].bill.daily.rates).toEqual([]);
  });

  it('totals and a combined PDF with every bill numbered on its own', () => {
    const rows = termBillsForStudents(students, records, ctx);
    expect(termBillBatchTotals(rows)).toMatchObject({ students: 4, netPayable: rows.reduce((s, r) => s + r.bill.summary.netPayable, 0) });
    const single = rows.map(r => buildTermBillPdf({ bill: r.bill, student: { name: 'x' }, school: {} }).getNumberOfPages());
    let combined: any = null;
    rows.forEach(r => { combined = buildTermBillPdf({ bill: r.bill, student: { name: 'x' }, school: {}, appendTo: combined }); });
    expect(combined.getNumberOfPages()).toBe(single.reduce((a, b) => a + b, 0));
  });

  it('is read-only: the inputs are not changed', () => {
    const before = JSON.stringify(records);
    termBillsForStudents(students, records, ctx);
    expect(JSON.stringify(records)).toBe(before);
  });
});

import { describeDailyService } from '@/lib/term-bill';

describe('Term Bill section D statuses', () => {
  const st = { uid: 'u7', id: 'u7', classId: 'b4', canteenBillingMode: 'Termly', usesBusService: false };
  it('exempt, not used, fixed term and daily are distinct', () => {
    const rows = termBillsForStudents([students[3], st, students[2]], records, ctx);
    expect(rows[0].bill.daily.services?.map(s => s.status)).toEqual(['exempt', 'not-used']);
    expect(rows[1].bill.daily.services?.map(s => s.status)).toEqual(['term', 'not-used']);
    expect(rows[2].bill.daily.services?.[0]).toMatchObject({ status: 'daily', rate: 6, basis: 'Individual rate' });
    expect(describeDailyService({ service: 'Canteen', status: 'exempt' }).label).toBe('Canteen: exempt');
    expect(describeDailyService({ service: 'Canteen', status: 'not-used' }).label).toBe('Canteen: not used');
  });
  it('when arrangements cannot be read, no rate is shown (never the standard rate)', () => {
    const b = termBillForStudent(students[0], records, { ...ctx, arrangementsUnavailable: true });
    expect(b.daily.rates).toEqual([]);
    expect(b.daily.ratesConfirmed).toBe(false);
    expect(b.daily.services?.every(s => s.status === 'unknown' && s.rate === undefined)).toBe(true);
    // amounts payable and accrued charges are unchanged
    expect(b.summary).toEqual(termBillForStudent(students[0], records, ctx).summary);
  });
  it('future daily rates never change the amount payable', () => {
    const withRates = termBillForStudent(students[1], records, ctx);
    const noRates = termBillForStudent(students[1], records, { ...ctx, canteen: null, routes: [] });
    expect(withRates.daily.rates.length).toBe(2);
    expect(noRates.daily.rates.length).toBe(0);
    expect(withRates.summary.netPayable).toBe(noRates.summary.netPayable);
  });
});
