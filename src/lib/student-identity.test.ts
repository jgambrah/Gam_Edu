/**
 * BILL-17 financial identity resolution — synthetic data only.
 *
 * Reconciliation fixture (independent expected values set by the coordinator):
 *   S1 canonical balance GH₵1,292; with the GH₵12 legacy admission-number obligation GH₵1,304.
 *   Six-student total: canonical GH₵10,158; complete GH₵10,170.
 */
import { describe, it, expect } from 'vitest';
import {
  attributeRecords, buildIdentityIndex, recordsOfStudent, resolveRecordOwner, unresolvedRecordsFor,
  verifiedFinancialKeys, lookupKeysOf,
} from '@/lib/student-identity';
import { termBillForStudent, termBillsForStudents, termBillBatchTotals, type TermBillContext } from '@/lib/term-bill-batch';
import { makeTermStamp } from '@/lib/term';
import { FakeFirestore } from './__tests__/fake-admin-firestore';
import { computePlan } from '../../functions/src/financial-rollover';

const S = 's1';
const T = makeTermStamp('2026-2027', 'Second Term')!;
const T1 = makeTermStamp('2026-2027', 'First Term')!;
const stu = (n: number, extra: Record<string, any> = {}) => ({ id: `u${n}`, uid: `u${n}`, schoolId: S, firstName: `S${n}`, lastName: 'Test', classId: 'b4', admissionNumber: `ADM-00${n}`, ...extra });
const STUDENTS = [1, 2, 3, 4, 5, 6].map(n => stu(n));
let seq = 0;
const bill = (studentId: string, billedAmount: number, extra: Record<string, any> = {}) => ({
  id: `r${++seq}`, schoolId: S, studentId, type: 'Tuition Fee', description: 'Fee', billedAmount, amountPaid: 0, waiverAmount: 0,
  status: 'Unpaid', isArchived: false, termId: T.termId, academicYear: T.academicYear, term: T.term, ...extra,
});
const bal = (r: any) => (Number(r.billedAmount) || 0) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0);
const total = (list: any[]) => Math.round(list.reduce((t, r) => t + bal(r), 0) * 100) / 100;

const CANONICAL = [
  bill('u1', 1450, { amountPaid: 300, status: 'Partially Paid' }), bill('u1', 120, { type: 'ICT Fee' }),
  bill('u1', 22, { type: 'Canteen Fee (Daily)' }),                                     // S1 = 1,292
  bill('u2', 1850),                                                                     // 1,850
  bill('u3', 1450), bill('u3', 90, { type: 'Transport Fee (Termly)' }),                 // 1,540
  bill('u4', 1450), bill('u4', 120, { type: 'ICT Fee' }), bill('u4', 456, { type: 'Arrears B/F' }), // 2,026
  bill('u5', 1700),                                                                     // 1,700
  bill('u6', 1900, { waiverAmount: 150 }),                                              // 1,750
];
const LEGACY_S1 = bill('ADM-001', 12, { type: 'Library Fine', description: 'Overdue Library Fine' });
const RECORDS = [...CANONICAL, LEGACY_S1];

describe('financial identity: reconciliation fixture', () => {
  const index = buildIdentityIndex(STUDENTS, S);
  it('S1 canonical 1,292 and complete 1,304; six students 10,158 / 10,170; nothing unattributed', () => {
    const canonicalOnly = attributeRecords(CANONICAL, index);
    const complete = attributeRecords(RECORDS, index);
    expect(total(canonicalOnly.byOwner.get('u1')!)).toBe(1292);
    expect(total(complete.byOwner.get('u1')!)).toBe(1304);
    const sum = (a: ReturnType<typeof attributeRecords>) => Math.round(Array.from(a.byOwner.values()).reduce((t, l) => t + total(l), 0) * 100) / 100;
    expect(sum(canonicalOnly)).toBe(10158);
    expect(sum(complete)).toBe(10170);
    expect(complete.ambiguous).toEqual([]);
    expect(complete.unmatched).toEqual([]);
    expect(complete.legacyMatched).toBe(1);
  });
  it('individual and bulk Term Bills reconcile to the same figures (no double counting)', () => {
    const ctx: TermBillContext = { schoolId: S, term: T, today: '2027-01-20', termStartDate: '2027-01-11', reopeningDate: '2027-01-11', canteen: null, routes: [], arrangements: [], rateDay: '2027-01-20', identity: index };
    const s1 = termBillForStudent(STUDENTS[0], RECORDS, ctx);
    expect(s1.reconciliation.ledgerBalanceOfIncluded).toBe(1304);
    expect(s1.reconciliation.difference).toBe(0);
    expect(s1.summary.netPayable).toBe(1304);
    expect(s1.incomplete).toBeUndefined();
    const rows = termBillsForStudents(STUDENTS, RECORDS, ctx);
    expect(termBillBatchTotals(rows).netPayable).toBe(10170);
    rows.forEach(r => expect(r.bill).toEqual(termBillForStudent(r.student, RECORDS, ctx)));
    // without the legacy record: canonical figures
    expect(termBillBatchTotals(termBillsForStudents(STUDENTS, CANONICAL, ctx)).netPayable).toBe(10158);
    // the same record passed twice is counted once
    expect(termBillForStudent(STUDENTS[0], [...RECORDS, ...RECORDS], ctx).summary.netPayable).toBe(1304);
  });
});

describe('financial identity: edge cases', () => {
  it('a number shared by two students of the school is attributed to neither, and both bills say "not final"', () => {
    const students = [stu(5, { admissionNumber: 'ADM-DUP' }), stu(6, { admissionNumber: 'ADM-DUP' })];
    const index = buildIdentityIndex(students, S);
    const shared = bill('ADM-DUP', 80);
    expect(resolveRecordOwner(shared, index)).toEqual({ status: 'ambiguous', key: 'ADM-DUP' });
    const a = attributeRecords([shared, bill('u5', 1700)], index);
    expect(a.ambiguous).toHaveLength(1);
    expect(total(a.byOwner.get('u5')!)).toBe(1700);
    expect(a.byOwner.get('u6')).toBeUndefined();
    expect(unresolvedRecordsFor(students[0], [shared], index)).toHaveLength(1);
    expect(lookupKeysOf(students[0], index)).not.toContain('ADM-DUP');
    const ctx: TermBillContext = { schoolId: S, term: T, today: '2027-01-20', canteen: null, routes: [], arrangements: [], rateDay: '2027-01-20', identity: index };
    expect(termBillForStudent(students[0], [shared, bill('u5', 1700)], ctx).incomplete).toEqual({ count: 1, amount: 80 });
  });
  it('the same number in another school is never used, and another school\'s record is never attributed', () => {
    const index = buildIdentityIndex([...STUDENTS, { id: 'x1', uid: 'x1', schoolId: 's2', admissionNumber: 'ADM-001' }], S);
    expect(resolveRecordOwner(bill('ADM-001', 12), index)).toMatchObject({ status: 'resolved', owner: 'u1' });
    expect(resolveRecordOwner({ ...bill('ADM-001', 12), schoolId: 's2' }, index)).toEqual({ status: 'other-school' });
  });
  it('canonical identifiers take precedence over legacy ones; two canonical owners on one record is a conflict', () => {
    const index = buildIdentityIndex([...STUDENTS.slice(0, 2), stu(3, { studentId: 'u4' }), stu(4)], S);
    expect(resolveRecordOwner(bill('ADM-002', 5, { studentUid: 'u1' }), index)).toMatchObject({ status: 'resolved', owner: 'u1', via: 'canonical' });
    expect(resolveRecordOwner(bill('u2', 5, { studentUid: 'u1' }), index)).toMatchObject({ status: 'ambiguous' });
    // S3's school number equals S4's uid: the record is S4's (canonical), never S3's
    expect(resolveRecordOwner(bill('u4', 5), index)).toMatchObject({ status: 'resolved', owner: 'u4', via: 'canonical' });
  });
  it('unmatched identifiers are listed, not attributed', () => {
    const index = buildIdentityIndex(STUDENTS, S);
    const a = attributeRecords([bill('GHOST-9', 40)], index);
    expect(a.unmatched).toHaveLength(1);
    expect(a.byOwner.size).toBe(0);
    expect(recordsOfStudent(STUDENTS[0], [bill('GHOST-9', 40)], index)).toEqual([]);
  });
  it('payment allocation keys: a shared number is excluded, a unique one verified', async () => {
    const owners: Record<string, string[]> = { 'ADM-001': ['u1'], 'ADM-DUP': ['u1', 'u9'] };
    const finder = async (field: string, key: string) => (field === 'admissionNumber' ? owners[key] || [] : []);
    expect(await verifiedFinancialKeys(stu(1), finder as any)).toEqual(['u1', 'ADM-001']);
    expect(await verifiedFinancialKeys(stu(1, { admissionNumber: 'ADM-DUP' }), finder as any)).toEqual(['u1']);
  });
});

describe('financial identity: rollover consistency', () => {
  it('a uniquely matched legacy balance carries under the student; a shared number keeps its own line and is listed', async () => {
    const db = new FakeFirestore();
    const profile = { academicYear: '2026-2027', term: 'First Term', termStartDate: '2026-09-08', termEndDate: '2026-12-11', nextTermDate: '2027-01-12' };
    db.seed(`schools/${S}`, profile); db.seed(`schoolSettings/${S}`, profile);
    [stu(1), stu(5, { admissionNumber: 'ADM-DUP' }), stu(6, { admissionNumber: 'ADM-DUP' })].forEach(s => db.seed(`students/${s.id}`, s));
    const t1 = (studentId: string, amt: number, id: string) => db.seed(`financialRecords/${id}`, { ...bill(studentId, amt), id: undefined, termId: T1.termId, academicYear: T1.academicYear, term: T1.term });
    t1('u1', 1292, 'a'); t1('ADM-001', 12, 'b'); t1('ADM-DUP', 80, 'c');
    const plan = await computePlan(db as any, S, T1, T, profile);
    const s1 = plan.students.find(l => l.studentId === 'u1')!;
    expect(s1.net).toBe(1304);
    expect(plan.students.find(l => l.studentId === 'ADM-001')).toBeUndefined();
    expect(plan.students.find(l => l.studentId === 'ADM-DUP')?.net).toBe(80);
    expect(plan.identity).toMatchObject({ legacyMatched: 1, ambiguous: 1, unmatched: 0 });
    expect(plan.totals.arrearsCarried).toBe(1384); // every balance carried exactly once
  });
});
