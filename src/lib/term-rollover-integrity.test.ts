/**
 * End-of-term rollover: academic-period classification and financial integrity, run end-to-end against an
 * in-memory Firestore (synthetic data only).
 *
 * Rule under test: the academic year + term a bill was created for is authoritative. Due dates never move a
 * bill between terms; they only flag ambiguous records for an authorised review.
 *
 * Core invariant checked after every close: for each student, the sum of balances over OPEN (non-archived)
 * records is unchanged by the close (old bills are archived, one Arrears/Credit Brought Forward replaces
 * them), except for money genuinely received during the close.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { FakeFirestore } from './__tests__/fake-admin-firestore';
import { computePlan, executeTermFinancialRollover, planTermRollover, reconcileCorrectedTerm } from '../../functions/src/financial-rollover';
import { classifyRecordForRollover, makeTermStamp } from '@/lib/term';

const SCHOOL = 's1';
const T1 = makeTermStamp('2026-2027', 'First Term')!;
const T2 = makeTermStamp('2026-2027', 'Second Term')!;
const T3 = makeTermStamp('2026-2027', 'Third Term')!;
const NEXT_YEAR_T1 = makeTermStamp('2027-2028', 'First Term')!;
const NEXT_YEAR_T2 = makeTermStamp('2027-2028', 'Second Term')!;

const PROFILE = {
  academicYear: '2026-2027',
  term: 'First Term',
  termStartDate: '2026-09-08',
  termEndDate: '2026-12-11',
  nextTermDate: '2027-01-12',
};

const d = (iso: string) => new Date(`${iso}T00:00:00Z`);
const round2 = (n: number) => Math.round(n * 100) / 100;

let db: FakeFirestore;

function setProfile(p: Record<string, any>) {
  db.seed(`schools/${SCHOOL}`, { ...p });
  db.seed(`schoolSettings/${SCHOOL}`, { ...p });
}

function bill(id: string, data: Record<string, any>) {
  db.seed(`financialRecords/${id}`, {
    schoolId: SCHOOL,
    studentId: 'stu1',
    studentName: 'Ama Mensah',
    classId: 'b4',
    type: 'Tuition Fee',
    description: id,
    billedAmount: 0,
    amountPaid: 0,
    waiverAmount: 0,
    status: 'Unpaid',
    isArchived: false,
    createdAt: d('2026-09-10'),
    dueDate: d('2026-09-30'),
    ...data,
  });
}

const bal = (r: any) => round2((Number(r.billedAmount) || 0) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0));
const rec = (id: string) => db.read(`financialRecords/${id}`)!;

/** Sum of balances over a student's OPEN records (what the student owes; negative = credit). */
function openBalance(studentId: string) {
  return round2(db.docsIn('financialRecords')
    .filter(x => x.data.studentId === studentId && x.data.isArchived !== true && x.data.status !== 'Pending Reversal')
    .reduce((s, x) => s + bal(x.data), 0));
}

beforeEach(() => {
  db = new FakeFirestore();
  setProfile(PROFILE);
});

// ── Academic-period classification ──────────────────────────────────────────────────────────────────
describe('classification: the term a bill was created for decides, not its due date', () => {
  it('keeps upcoming-term bills whether due before, on or after re-opening', () => {
    for (const due of ['2027-01-05', '2027-01-12', '2027-02-20']) {
      const c = classifyRecordForRollover({ ...T2, type: 'Tuition Fee', dueDate: d(due) }, T1, PROFILE);
      expect(c.action).toBe('keep');
      expect(c.reviewReasons).toEqual([]);
    }
  });

  it('carries an outgoing-term bill whose due date was extended past re-opening, without flagging it', () => {
    const c = classifyRecordForRollover({ ...T1, type: 'Tuition Fee', createdAt: d('2026-09-10'), dueDate: d('2027-02-01') }, T1, PROFILE);
    expect(c.action).toBe('carry');
    expect(c.reviewReasons).toEqual([]);
  });

  it('keeps an explicit future-term bill even when no re-opening date is configured', () => {
    const c = classifyRecordForRollover({ ...T2, type: 'Tuition Fee', dueDate: d('2026-12-20') }, T1, { termEndDate: '2026-12-11', nextTermDate: null });
    expect(c.action).toBe('keep');
  });

  it('handles the move to a new academic year (Third Term → next year First Term, and beyond)', () => {
    expect(classifyRecordForRollover({ ...NEXT_YEAR_T1 }, T3, null).action).toBe('keep');
    expect(classifyRecordForRollover({ ...NEXT_YEAR_T2 }, T3, null).action).toBe('keep');
    expect(classifyRecordForRollover({ ...T3 }, T3, null).action).toBe('carry');
    expect(classifyRecordForRollover({ ...T2 }, T3, null).action).toBe('carry'); // an earlier term's open bill
  });

  it('legacy unstamped bills: carried; flagged for review only when their dates point to the coming term', () => {
    const inTerm = classifyRecordForRollover({ type: 'Tuition Fee', createdAt: d('2026-10-01'), dueDate: d('2026-10-15') }, T1, PROFILE);
    expect(inTerm).toMatchObject({ action: 'carry', reviewReasons: [] });
    const vacation = classifyRecordForRollover({ type: 'Tuition Fee', createdAt: d('2026-12-15'), dueDate: d('2027-01-12') }, T1, PROFILE);
    expect(vacation.action).toBe('carry');
    expect(vacation.reviewReasons).toEqual(['no-term-stamp', 'raised-after-term-end', 'due-on-or-after-reopening']);
  });

  it('flags a closing-term bill raised during the vacation (the original defect pattern), never moves it', () => {
    const c = classifyRecordForRollover({ ...T1, type: 'Tuition Fee', createdAt: d('2026-12-15'), dueDate: d('2027-01-12') }, T1, PROFILE);
    expect(c.action).toBe('carry');
    expect(c.reviewReasons).toEqual(['raised-after-term-end', 'due-on-or-after-reopening']);
  });

  it('never flags carried balances or daily levies', () => {
    expect(classifyRecordForRollover({ ...T1, isCarryForward: true, createdAt: d('2026-12-15') }, T1, PROFILE).reviewReasons).toEqual([]);
    expect(classifyRecordForRollover({ ...T1, type: 'Canteen Fee (Daily)', createdAt: d('2026-12-15') }, T1, PROFILE).reviewReasons).toEqual([]);
  });
});

describe('dry run plan', () => {
  it('matrix: upcoming bills kept, outgoing bills carried, exact arrears', async () => {
    bill('t2_before', { ...T2, billedAmount: 900, dueDate: d('2027-01-05'), createdAt: d('2026-12-01') });
    bill('t2_on', { ...T2, billedAmount: 100, dueDate: d('2027-01-12'), createdAt: d('2026-12-01') });
    bill('t2_after', { ...T2, billedAmount: 50, dueDate: d('2027-02-01'), createdAt: d('2026-12-01') });
    bill('t1_extended', { ...T1, billedAmount: 300, dueDate: d('2027-02-01') });
    bill('t1_partial', { ...T1, billedAmount: 500, amountPaid: 200 });
    const plan = await computePlan(db as any, SCHOOL, T1, T2, PROFILE);
    expect(plan.recordIds.sort()).toEqual(['t1_extended', 't1_partial']);
    expect(plan.totals.arrearsCarried).toBe(600);
    expect(plan.upcomingTermBills).toEqual({ count: 3, amount: 1050 });
    expect(plan.reviewItems).toEqual([]);
  });

  it('with no re-opening date, explicit next-term bills are still kept out of the arrears', async () => {
    setProfile({ ...PROFILE, nextTermDate: null });
    bill('t2', { ...T2, billedAmount: 900, dueDate: d('2026-12-20') });
    const plan = await planTermRollover(SCHOOL, db as any);
    expect(plan.recordIds).toEqual([]);
    expect(plan.upcomingTermBills.count).toBe(1);
    expect(plan.newTermStartDate).toBeNull();
  });

  it('lists review items with reasons', async () => {
    bill('vac', { ...T1, billedAmount: 900, createdAt: d('2026-12-15'), dueDate: d('2027-01-12') });
    const plan = await planTermRollover(SCHOOL, db as any);
    expect(plan.reviewItems).toEqual([
      expect.objectContaining({ recordId: 'vac', amount: 900, termId: T1.termId, reasons: ['raised-after-term-end', 'due-on-or-after-reopening'] }),
    ]);
  });
});

// ── Execution: financial integrity ──────────────────────────────────────────────────────────────────
function seedMixedSchool() {
  // stu1: partial payment + scholarship on tuition, an unpaid daily levy, and an ADVANCE payment on next term's bill.
  bill('s1_tuition', { ...T1, billedAmount: 1000, amountPaid: 400, waiverAmount: 100 });
  bill('s1_canteen', { ...T1, type: 'Canteen Fee (Daily)', billedAmount: 30, description: 'Canteen - 10 Dec' });
  bill('s1_next', { ...T2, billedAmount: 1200, amountPaid: 500, status: 'Partially Paid', dueDate: d('2027-01-12'), createdAt: d('2026-12-14') });
  // stu2: overpaid (credit 150).
  bill('s2_tuition', { ...T1, studentId: 'stu2', studentName: 'Kofi Boateng', billedAmount: 300, amountPaid: 450, status: 'Paid' });
  // stu3: a payment that was reversed (amountPaid back to 0) and a cancelled (voided) daily bill.
  bill('s3_tuition', { ...T1, studentId: 'stu3', studentName: 'Esi Owusu', billedAmount: 200, amountPaid: 0, reversedAmount: 200 });
  bill('s3_void', { ...T1, studentId: 'stu3', studentName: 'Esi Owusu', type: 'Transport Fee (Daily)', billedAmount: 0, voided: true, status: 'Void' });
  // stu4: an older term's unpaid bill (earlier period) plus an existing Credit Brought Forward... netted.
  bill('s4_old', { ...makeTermStamp('2025-2026', 'Third Term')!, studentId: 'stu4', studentName: 'Yaw Darko', billedAmount: 250 });
  bill('s4_cbf', { ...T1, studentId: 'stu4', studentName: 'Yaw Darko', type: 'Credit Brought Forward', category: 'Credit', isCarryForward: true, billedAmount: 0, amountPaid: 40, status: 'Paid' });
}

describe('execute: integrity', () => {
  it('closes the term with exact brought-forward figures and preserves upcoming-term bills and advance payments', async () => {
    seedMixedSchool();
    const before = { stu1: openBalance('stu1'), stu2: openBalance('stu2'), stu3: openBalance('stu3'), stu4: openBalance('stu4') };
    expect(before).toEqual({ stu1: 1230, stu2: -150, stu3: 200, stu4: 210 });

    const res = await executeTermFinancialRollover(SCHOOL, { expectedFromTermId: T1.termId, performedBy: 'Test', db: db as any });
    expect(res).toMatchObject({ success: true, fromTermId: T1.termId, toTermId: T2.termId, totalArrearsCarried: 940, totalCreditCarried: 150 }); // 530 + 200 + 210

    // Per-student open balance unchanged by the close.
    for (const s of ['stu1', 'stu2', 'stu3', 'stu4'] as const) expect(openBalance(s)).toBe(before[s]);

    // stu1: arrears = 500 tuition (1000 − 400 − 100 scholarship) + 30 canteen, itemised and traceable.
    const abf = rec(`abf_stu1_${T2.termId}`);
    expect(abf).toMatchObject({ billedAmount: 530, amountPaid: 0, termId: T2.termId, category: 'Arrears', broughtForwardFromTermId: T1.termId });
    expect(abf.itemizedArrears).toMatchObject({ tuitionArrears: 500, canteenArrears: 30, totalArrears: 530 });
    expect(abf.sourceRecords.map((x: any) => x.id).sort()).toEqual(['s1_canteen', 's1_tuition']);
    // Originals keep their identity, amounts and payments; they are archived, not deleted.
    expect(rec('s1_tuition')).toMatchObject({ billedAmount: 1000, amountPaid: 400, waiverAmount: 100, isArchived: true, closedInTermId: T1.termId, status: 'Carried Forward', carriedForwardAmount: 500, statusBeforeRollover: 'Unpaid' });
    // Next term's bill and its advance payment are untouched.
    expect(rec('s1_next')).toMatchObject({ billedAmount: 1200, amountPaid: 500, termId: T2.termId, isArchived: false, status: 'Partially Paid' });
    expect(rec('s1_next').closedInTermId).toBeUndefined();

    // stu2: credit carried as a non-cash carry-forward payment.
    expect(rec(`cbf_stu2_${T2.termId}`)).toMatchObject({ amountPaid: 150, billedAmount: 0, category: 'Credit' });
    expect(db.read(`financialRecords/cbf_stu2_${T2.termId}/payments/CBF-${T1.termId}`)).toMatchObject({ amount: 150, isCarryForward: true, method: 'Credit B/F' });
    expect(rec('s2_tuition')).toMatchObject({ creditCarriedForward: 150, isArchived: true });

    // stu4: an earlier term's debt is netted against the old credit (250 − 40).
    expect(rec(`abf_stu4_${T2.termId}`).billedAmount).toBe(210);

    // The school moves to the next term; the closing term's dates are kept.
    expect(db.read(`schools/${SCHOOL}`)).toMatchObject({ term: 'Second Term', currentTermId: T2.termId, termStartDate: '2027-01-12', termEndDate: null });
    expect(db.read(`schoolSettings/${SCHOOL}/terms/${T1.termId}`)).toMatchObject({ startDate: '2026-09-08', endDate: '2026-12-11' });
    expect(db.read(`termRollovers/${SCHOOL}__${T1.termId}__${T2.termId}`)).toMatchObject({ status: 'completed', driftAdjustments: 0 });
  });

  it('a repeated close of the same term is refused and changes nothing', async () => {
    seedMixedSchool();
    await executeTermFinancialRollover(SCHOOL, { expectedFromTermId: T1.termId, db: db as any });
    const snapshot = JSON.stringify(Array.from(db.store.entries()));
    await expect(executeTermFinancialRollover(SCHOOL, { expectedFromTermId: T1.termId, db: db as any }))
      .rejects.toThrow(/current term is now/);
    expect(JSON.stringify(Array.from(db.store.entries()))).toBe(snapshot);
  });

  it('an interrupted close resumes with the same frozen figures and never duplicates brought-forward balances', async () => {
    seedMixedSchool();
    const before = openBalance('stu1');
    let fail = true;
    db.hooks.beforeCommit = writes => {
      if (fail && writes.some(w => w.path.includes('financialRecords/abf_'))) { fail = false; throw new Error('network lost'); }
    };
    await expect(executeTermFinancialRollover(SCHOOL, { expectedFromTermId: T1.termId, db: db as any })).rejects.toThrow('network lost');
    // The pointer already moved; the run is recorded as unfinished.
    expect(db.read(`schools/${SCHOOL}`)!.currentTermId).toBe(T2.termId);
    expect(db.read(`termRollovers/${SCHOOL}__${T1.termId}__${T2.termId}`)).toMatchObject({ planStored: true, status: 'running', lastError: 'network lost' });
    // The dry run shows the frozen plan; confirming finishes exactly that run.
    const resumePlan = await planTermRollover(SCHOOL, db as any);
    expect(resumePlan.resumePending).toBe(true);
    const res = await executeTermFinancialRollover(SCHOOL, { expectedFromTermId: T1.termId, db: db as any });
    expect(res.resumed).toBe(true);
    expect(db.docsIn('financialRecords').filter(x => x.id.startsWith('abf_stu1_')).length).toBe(1);
    expect(openBalance('stu1')).toBe(before);
    expect(db.read(`termRollovers/${SCHOOL}__${T1.termId}__${T2.termId}`)).toMatchObject({ status: 'completed' });
  });

  it('a payment recorded while the close runs is not lost: the difference is posted as an adjustment', async () => {
    seedMixedSchool();
    const before = openBalance('stu1');
    let paid = false;
    db.hooks.beforeGetAll = paths => {
      // The cashier receipts GH₵100 on the tuition bill after the plan was frozen, before it is archived.
      if (!paid && paths.includes('financialRecords/s1_tuition')) {
        paid = true;
        const r = db.read('financialRecords/s1_tuition')!;
        db.seed('financialRecords/s1_tuition', { ...r, amountPaid: r.amountPaid + 100, lastPaymentId: 'RCPT-9' });
      }
    };
    await executeTermFinancialRollover(SCHOOL, { expectedFromTermId: T1.termId, db: db as any });
    expect(paid).toBe(true);
    // The brought-forward bill keeps the frozen figure; an adjustment credits the 100 — counted exactly once.
    expect(rec(`abf_stu1_${T2.termId}`).billedAmount).toBe(530);
    const adj = db.docsIn('financialRecords').filter(x => x.data.adjustsRolloverId && x.data.studentId === 'stu1');
    expect(adj).toHaveLength(1);
    expect(adj[0].data).toMatchObject({ type: 'Credit Adjustment', amountPaid: 100, adjustmentAmount: -100, termId: T2.termId });
    expect(openBalance('stu1')).toBe(round2(before - 100));
    expect(db.read(`termRollovers/${SCHOOL}__${T1.termId}__${T2.termId}`)).toMatchObject({ driftAdjustments: 1, driftNetChange: -100 });
  });

  it('historical correction: moving a misclassified bill out of a closed term credits the carried arrears exactly once', async () => {
    // The original defect: a Second Term bill prepared before re-opening but stamped First Term, and the
    // student's only First Term record. The close carried it as arrears.
    bill('s9_pre', { studentId: 'stu9', studentName: 'Kofi Boateng', billedAmount: 800, ...T1, createdAt: d('2026-12-20'), dueDate: d('2027-01-12') });
    await executeTermFinancialRollover(SCHOOL, { expectedFromTermId: T1.termId, reviewAcknowledged: true, db: db as any });
    expect(rec(`abf_stu9_${T2.termId}`).billedAmount).toBe(800);
    expect(openBalance('stu9')).toBe(800);

    // Proposed correction (admin, after owner approval): restore the bill to the term it was created for…
    const r = rec('s9_pre');
    db.seed('financialRecords/s9_pre', { ...r, ...T2, isArchived: false, status: 'Unpaid', closedInTermId: null, correctedFromTermId: T1.termId });
    // …then reconcile the closed term, which offsets the arrears instead of editing the brought-forward bill.
    const res = await reconcileCorrectedTerm(SCHOOL, T1.termId, 'Owner-approved correction', db as any);
    expect(res).toEqual({ adjustments: 1, netChange: -800 });
    const adj = db.docsIn('financialRecords').filter(x => x.data.adjustsRolloverId && x.data.studentId === 'stu9');
    expect(adj).toHaveLength(1);
    expect(adj[0].data).toMatchObject({ type: 'Credit Adjustment', amountPaid: 800, adjustmentAmount: -800, termId: T2.termId, studentName: 'Kofi Boateng' });
    // The family owes the same 800, now shown as the Second Term bill it always was; arrears net to zero.
    expect(openBalance('stu9')).toBe(800);
    // Running it again changes nothing.
    expect(await reconcileCorrectedTerm(SCHOOL, T1.termId, 'again', db as any)).toEqual({ adjustments: 0, netChange: 0 });
    expect(openBalance('stu9')).toBe(800);
  });

  it('refuses to close while records need review, then closes once they are acknowledged', async () => {
    bill('vac', { ...T1, billedAmount: 900, createdAt: d('2026-12-15'), dueDate: d('2027-01-12') });
    await expect(executeTermFinancialRollover(SCHOOL, { expectedFromTermId: T1.termId, db: db as any })).rejects.toThrow(/may belong to the coming term/);
    expect(db.read(`schools/${SCHOOL}`)!.currentTermId).toBeUndefined(); // nothing moved
    expect(rec('vac').isArchived).toBe(false);
    const res = await executeTermFinancialRollover(SCHOOL, { expectedFromTermId: T1.termId, reviewAcknowledged: true, db: db as any });
    expect(res.totalArrearsCarried).toBe(900);
  });

  it('is blocked while a reversal awaits approval', async () => {
    bill('pend', { ...T1, billedAmount: 100, status: 'Pending Reversal' });
    await expect(executeTermFinancialRollover(SCHOOL, { expectedFromTermId: T1.termId, db: db as any })).rejects.toThrow(/reversal awaiting approval/);
  });

  it('closes Third Term into First Term of the next academic year, keeping bills prepared for that year', async () => {
    setProfile({ ...PROFILE, term: 'Third Term', termEndDate: '2027-07-23', nextTermDate: '2027-09-07' });
    bill('t3', { ...T3, billedAmount: 400, amountPaid: 100 });
    bill('ny', { ...NEXT_YEAR_T1, billedAmount: 1500, dueDate: d('2027-09-07'), createdAt: d('2027-07-30') });
    const res = await executeTermFinancialRollover(SCHOOL, { expectedFromTermId: T3.termId, db: db as any });
    expect(res.toTermId).toBe(NEXT_YEAR_T1.termId);
    expect(rec(`abf_stu1_${NEXT_YEAR_T1.termId}`).billedAmount).toBe(300);
    expect(rec('ny')).toMatchObject({ isArchived: false, termId: NEXT_YEAR_T1.termId, billedAmount: 1500 });
    expect(db.read(`schools/${SCHOOL}`)).toMatchObject({ academicYear: '2027-2028', term: 'First Term' });
  });
});
