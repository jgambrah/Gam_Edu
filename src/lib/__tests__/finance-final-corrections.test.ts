import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ db: null as any, caller: null as any }));
vi.mock('@/lib/finance-guard', () => ({ requireFinanceStaff: async () => h.caller }));
vi.mock('@/lib/firebaseAdmin', () => ({ getAdminDb: () => h.db, getAdminAuth: () => ({}) }));

import { POST as correctBillRoute } from '@/app/api/finance/bills/correct/route';
import { POST as feeSchedulesRoute } from '@/app/api/finance/fee-schedules/route';
import { computeLedgerFigures } from '../finance-summary';
import { termBillPlacement } from '../term-bill';
import { buildStatementLedger, outstandingBreakdown } from '../statement-ledger';
import { orderAllocationTargets } from '../credit-allocation';
import { resolveScheduledFeeAmount, type FeeScheduleEntry } from '../billing-engine';
import { computeAuthoritativeBulkPreview } from '../bulk-billing-preview';
import { evaluateUnbilledStudents, isApprovedFullTuitionExemption } from '../unbilled-students';
import { makeTermStamp } from '../term';
// Compiled Cloud Functions aggregator for true client<->functions parity verification
// eslint-disable-next-line @typescript-eslint/no-var-requires
const fnAgg = require('../../../functions/lib/dashboard-aggregators.js');

// Minimal in-memory Firestore stand-in matching Admin SDK semantics
type Data = Record<string, any>;
function resolve(prev: Data | undefined, data: Data, merge: boolean): Data {
  const out: Data = merge && prev ? { ...prev } : {};
  for (const [k, v] of Object.entries(data)) {
    const n = v?.constructor?.name || '';
    if (/ServerTimestamp/i.test(n)) out[k] = new Date();
    else if (/Increment/i.test(n)) out[k] = (Number(out[k]) || 0) + Number((v as any).operand ?? (v as any)._operand);
    else if (/ArrayUnion/i.test(n)) {
      const existing = Array.isArray(out[k]) ? [...out[k]] : [];
      const elems = (v as any).elements || (v as any)._elements || [];
      out[k] = [...existing, ...elems];
    } else if (/Delete/i.test(n)) delete out[k];
    else out[k] = v;
  }
  return out;
}
class FakeDb {
  store = new Map<string, Data>();
  auto = 0;
  collection(p: string) {
    return new Coll(this, p);
  }
  batch() {
    return new Writer(this);
  }
  async runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    const w = new Writer(this);
    const tx = {
      get: async (r: any) => r.get(),
      getAll: async (...rs: any[]) => Promise.all(rs.map(r => r.get())),
      create: (r: any, d: Data) => { w.create(r, d); return tx; },
      set: (r: any, d: Data, o?: any) => { w.set(r, d, o); return tx; },
      update: (r: any, d: Data) => { w.update(r, d); return tx; },
      delete: (r: any) => { w.delete(r); return tx; },
    };
    const res = await fn(tx);
    await w.commit();
    return res;
  }
}
class Writer {
  ops: Array<() => void> = [];
  constructor(private db: FakeDb) {}
  create(r: Doc, d: Data) {
    this.ops.push(() => {
      if (this.db.store.has(r.path)) throw new Error('ALREADY_EXISTS ' + r.path);
      this.db.store.set(r.path, resolve(undefined, d, false));
    });
    return this;
  }
  set(r: Doc, d: Data, o?: any) {
    this.ops.push(() => this.db.store.set(r.path, resolve(this.db.store.get(r.path), d, !!o?.merge)));
    return this;
  }
  update(r: Doc, d: Data) {
    this.ops.push(() => {
      if (!this.db.store.has(r.path)) throw new Error('NOT_FOUND');
      this.db.store.set(r.path, resolve(this.db.store.get(r.path), d, true));
    });
    return this;
  }
  delete(r: Doc) {
    this.ops.push(() => this.db.store.delete(r.path));
    return this;
  }
  async commit() {
    this.ops.forEach(f => f());
  }
}
const snap = (path: string, d: Data | undefined, ref: Doc) => ({
  id: path.split('/').pop()!,
  exists: d !== undefined,
  ref,
  data: () => (d ? { ...d } : undefined),
});
class Doc {
  constructor(private db: FakeDb, public path: string) {}
  get id() { return this.path.split('/').pop()!; }
  collection(c: string) { return new Coll(this.db, `${this.path}/${c}`); }
  async get() { return snap(this.path, this.db.store.get(this.path), this); }
  async set(d: Data, o?: any) { await new Writer(this.db).set(this, d, o).commit(); }
  async update(d: Data) { await new Writer(this.db).update(this, d).commit(); }
}
class Coll {
  constructor(private db: FakeDb, public path: string, private filters: Array<[string, any]> = []) {}
  doc(id?: string) { return new Doc(this.db, `${this.path}/${id ?? `auto${++this.db.auto}`}`); }
  where(f: string, _op: string, v: any) { return new Coll(this.db, this.path, [...this.filters, [f, v]]); }
  async add(d: Data) { const r = this.doc(); await r.set(d); return r; }
  async get() {
    const docs = [...this.db.store.entries()]
      .filter(([p]) => p.startsWith(this.path + '/') && !p.slice(this.path.length + 1).includes('/'))
      .filter(([, d]) => this.filters.every(([f, v]) => d[f] === v))
      .map(([p, d]) => snap(p, d, new Doc(this.db, p)));
    return { docs, size: docs.length, empty: docs.length === 0, forEach: (cb: any) => docs.forEach(cb) };
  }
}

const SID = 'school_final_13';
const T2 = makeTermStamp('2026-2027', 'Second Term')!;
const ACCOUNTANT = { uid: 'acc_1', name: 'Mavis Cashier', role: 'Accountant', isApprover: false };
const DIRECTOR = { uid: 'dir_1', name: 'School Director', role: 'Director', isApprover: true };
const mkReq = (body: any) =>
  new Request('http://localhost/api', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  h.db = new FakeDb();
  h.caller = ACCOUNTANT;
});

describe('AUD-FIN-40 & AUD-FIN-39: Pending reversal & voided parity across every ledger and compiled functions', () => {
  const students = [{ uid: 'stu_1', id: 'stu_1', enrollmentStatus: 'Active' }];

  it('AUD-FIN-40: 500 billed / 200 paid stays 300.00 while Pending Reversal and Rejected, and becomes 500.00 only on completion', () => {
    const base = {
      id: 'b1', schoolId: SID, studentId: 'stu_1', type: 'Tuition Fee', description: 'T2 Tuition',
      academicYear: '2026-2027', term: 'Second Term', termId: T2.termId,
      billedAmount: 500, amountPaid: 200, waiverAmount: 0,
    };
    const states = [
      { label: 'Active part-paid', rec: { ...base, status: 'Partially Paid' }, expectedOut: 300 },
      { label: 'Pending Reversal', rec: { ...base, status: 'Pending Reversal' }, expectedOut: 300 },
      { label: 'Rejected Reversal', rec: { ...base, status: 'Partially Paid' }, expectedOut: 300 },
      { label: 'Completed Receipt Reversal', rec: { ...base, amountPaid: 0, status: 'Unpaid' }, expectedOut: 500 },
    ];
    for (const s of states) {
      const client = computeLedgerFigures([s.rec], students, '2026-2027', () => '2026-2027');
      const fnContrib = fnAgg.recordContribution(s.rec);
      const fnBal = fnAgg.ledgerBalance(s.rec);
      const tbPlacement = termBillPlacement(s.rec, T2);
      const stmtBreakdown = outstandingBreakdown([s.rec]);
      const allocTargets = orderAllocationTargets([s.rec], { id: 'src', type: 'Tuition Fee' });

      expect(client.gross).toBe(s.expectedOut);
      expect(fnContrib.outstanding).toBe(s.expectedOut);
      expect(fnBal).toBe(s.expectedOut);
      expect(tbPlacement).toBe('current');
      expect(stmtBreakdown.reduce((sum, l) => sum + l.amount, 0)).toBe(s.expectedOut);
      expect(allocTargets.length).toBe(1);
    }

    // Dashboard incremental delta for request & rejection is strictly 0.00; completion is +200.00
    const beforeReq = fnAgg.recordContribution({ ...base, status: 'Partially Paid' });
    const afterReq = fnAgg.recordContribution({ ...base, status: 'Pending Reversal' });
    const afterComplete = fnAgg.recordContribution({ ...base, amountPaid: 0, status: 'Unpaid' });
    expect(afterReq.outstanding - beforeReq.outstanding).toBe(0);
    expect(afterComplete.outstanding - afterReq.outstanding).toBe(200);
  });

  it('AUD-FIN-40: 500 billed / 500 paid stays 0.00 while Pending Reversal and becomes 500.00 on completion', () => {
    const pendingFull = {
      id: 'b2', schoolId: SID, studentId: 'stu_1', type: 'Tuition Fee',
      academicYear: '2026-2027', term: 'Second Term', termId: T2.termId,
      billedAmount: 500, amountPaid: 500, waiverAmount: 0, status: 'Pending Reversal',
    };
    const client = computeLedgerFigures([pendingFull], students, '2026-2027', () => '2026-2027');
    expect(client.gross).toBe(0);
    expect(client.credits).toBe(0);
    expect(fnAgg.recordContribution(pendingFull).outstanding).toBe(0);
    expect(fnAgg.ledgerBalance(pendingFull)).toBe(0);
  });

  it('AUD-FIN-39: a voided:true GH₵500 bill gives 0.00 identically in Term Bill, statement, ledger, allocator, and functions', () => {
    const voidedBill = {
      id: 'b3', schoolId: SID, studentId: 'stu_1', type: 'Tuition Fee',
      academicYear: '2026-2027', term: 'Second Term', termId: T2.termId,
      billedAmount: 500, amountPaid: 0, waiverAmount: 0, status: 'Unpaid', voided: true,
    };
    expect(termBillPlacement(voidedBill, T2)).toBe('ignore');
    expect(buildStatementLedger([voidedBill], []).length).toBe(0);
    expect(outstandingBreakdown([voidedBill]).length).toBe(0);
    expect(computeLedgerFigures([voidedBill], students, '2026-2027', () => '2026-2027').gross).toBe(0);
    expect(orderAllocationTargets([voidedBill], { id: 'src', type: 'Tuition Fee' }).length).toBe(0);
    expect(fnAgg.recordContribution(voidedBill).outstanding).toBe(0);
    expect(fnAgg.ledgerBalance(voidedBill)).toBe(0);
  });
});

describe('AUD-FIN-41: Authoritative POST /api/finance/bills/correct decision matrix', () => {
  async function seedBill(id: string, overrides: Record<string, any> = {}) {
    await h.db.collection('financialRecords').doc(id).set({
      schoolId: SID,
      studentId: 'stu_1',
      studentName: 'Ama Mensah',
      type: 'Tuition Fee',
      description: 'Second Term Tuition',
      academicYear: '2026-2027',
      term: 'Second Term',
      termId: T2.termId,
      billedAmount: 450,
      amountPaid: 0,
      waiverAmount: 0,
      status: 'Unpaid',
      isArchived: false,
      ...overrides,
    });
  }

  it('manual unpaid bill: Accountant edits amount -> 200, auditLogs + financeReviews created, originalBilledAmount preserved', async () => {
    await seedBill('manual_1');
    const res = await correctBillRoute(
      mkReq({ schoolId: SID, recordId: 'manual_1', changes: { billedAmount: 500 }, reason: 'Correcting KG 1 tuition to approved GH₵500' }),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.result.before.balance).toBe(450);
    expect(body.result.after.balance).toBe(500);
    expect(body.result.reviewCreated).toBe(true);

    const updated = (await h.db.collection('financialRecords').doc('manual_1').get()).data();
    expect(updated.billedAmount).toBe(500);
    expect(updated.originalBilledAmount).toBe(450);
    expect((await h.db.collection('financeReviews').where('schoolId', '==', SID).get()).size).toBe(1);
    expect((await h.db.collection('auditLogs').where('schoolId', '==', SID).get()).size).toBe(1);
  });

  it('schedule-generated unpaid bill: Accountant denied amount change (403) but allowed description (200); Director override allowed (200)', async () => {
    await seedBill('sched_1', { scheduleId: 'sch_1', scheduleVersion: 1, billingKey: 'k1' });
    const rAccAmt = await correctBillRoute(
      mkReq({ schoolId: SID, recordId: 'sched_1', changes: { billedAmount: 400 }, reason: 'Trying to discount scheduled bill' }),
    );
    expect(rAccAmt.status).toBe(403);

    const rAccDesc = await correctBillRoute(
      mkReq({ schoolId: SID, recordId: 'sched_1', changes: { description: 'T2 Tuition (Updated Note)' }, reason: 'Clarifying description text for parent' }),
    );
    expect(rAccDesc.status).toBe(200);

    h.caller = DIRECTOR;
    const rDirAmt = await correctBillRoute(
      mkReq({ schoolId: SID, recordId: 'sched_1', changes: { billedAmount: 400 }, reason: 'Director approved hardship override' }),
    );
    expect(rDirAmt.status).toBe(200);
    const updated = (await h.db.collection('financialRecords').doc('sched_1').get()).data();
    expect(updated.pricingSource).toBe('override');
    expect(updated.scheduleId).toBe('sch_1');
  });

  it('partially paid, fully paid, opening balance, pending reversal, closed period, reversed, cross-school, and forbidden fields enforced', async () => {
    await seedBill('part_1', { billedAmount: 500, amountPaid: 200, status: 'Partially Paid' });
    await seedBill('paid_1', { billedAmount: 500, amountPaid: 500, status: 'Paid' });
    await seedBill('ob_1', { type: 'Arrears B/F', isOpeningBalance: true, isCarryForward: true, billedAmount: 300 });
    await seedBill('pend_1', { billedAmount: 500, amountPaid: 200, status: 'Pending Reversal' });
    await seedBill('rev_1', { billedAmount: 500, status: 'Reversed' });
    await seedBill('other_1', { schoolId: 'other_school' });
    await h.db.collection('schoolSettings').doc(SID).set({ closedTermIds: ['2025-2026__T3'] });
    await seedBill('closed_1', { academicYear: '2025-2026', term: 'Third Term', termId: '2025-2026__T3' });

    // Partially paid: Accountant denied amount change (403); Director below paid without confirmCreateCredit -> 400, with confirm -> 200
    expect((await correctBillRoute(mkReq({ schoolId: SID, recordId: 'part_1', changes: { billedAmount: 450 }, reason: 'Accountant attempt' }))).status).toBe(403);
    h.caller = DIRECTOR;
    expect((await correctBillRoute(mkReq({ schoolId: SID, recordId: 'part_1', changes: { billedAmount: 150 }, reason: 'Reducing below amount paid' }))).status).toBe(400);
    expect((await correctBillRoute(mkReq({ schoolId: SID, recordId: 'part_1', changes: { billedAmount: 150 }, reason: 'Reducing below amount paid with credit', confirmCreateCredit: true }))).status).toBe(200);

    // Fully paid: Accountant 403
    h.caller = ACCOUNTANT;
    expect((await correctBillRoute(mkReq({ schoolId: SID, recordId: 'paid_1', changes: { description: 'Edit paid' }, reason: 'Accountant attempt on paid bill' }))).status).toBe(403);

    // Opening balance: Accountant 403; Director without evidenceRef 400; Director with evidenceRef 200
    expect((await correctBillRoute(mkReq({ schoolId: SID, recordId: 'ob_1', changes: { billedAmount: 280 }, reason: 'Accountant opening edit' }))).status).toBe(403);
    h.caller = DIRECTOR;
    expect((await correctBillRoute(mkReq({ schoolId: SID, recordId: 'ob_1', changes: { billedAmount: 280 }, reason: 'Director opening edit without ref' }))).status).toBe(400);
    expect((await correctBillRoute(mkReq({ schoolId: SID, recordId: 'ob_1', changes: { billedAmount: 280 }, reason: 'Director opening edit with ledger ref', evidenceRef: 'LEDGER-2025-19' }))).status).toBe(200);

    // Always refused states & validation
    expect((await correctBillRoute(mkReq({ schoolId: SID, recordId: 'pend_1', changes: { description: 'x' }, reason: 'Editing while pending reversal' }))).status).toBe(409);
    expect((await correctBillRoute(mkReq({ schoolId: SID, recordId: 'closed_1', changes: { description: 'x' }, reason: 'Editing closed term bill' }))).status).toBe(409);
    expect((await correctBillRoute(mkReq({ schoolId: SID, recordId: 'rev_1', changes: { description: 'x' }, reason: 'Editing reversed bill' }))).status).toBe(409);
    expect((await correctBillRoute(mkReq({ schoolId: SID, recordId: 'other_1', changes: { description: 'x' }, reason: 'Cross school attempt' }))).status).toBe(403);
    expect((await correctBillRoute(mkReq({ schoolId: SID, recordId: 'part_1', changes: { description: 'x' }, reason: 'short' }))).status).toBe(400);
    expect((await correctBillRoute(mkReq({ schoolId: SID, recordId: 'part_1', changes: { type: 'Other' }, reason: 'Attempting forbidden type change' }))).status).toBe(400);
  });
});

describe('AUD-FIN-42: Complete pricing conflict table-driven matrix & single/bulk parity', () => {
  const baseSchedule: FeeScheduleEntry = {
    id: 'sch_p', schoolId: SID, feeType: 'Tuition Fee', label: 'T2 Tuition',
    academicYear: '2026-2027', term: 'Second Term', termId: T2.termId,
    version: 1, status: 'Approved', compulsory: true, defaultAmount: 450,
    classAmounts: { c_kg1: 500, c_eq: 900 },
    categoryAmounts: { Boarding: 900 },
    sectionAmounts: { Primary: 500, JHS: 900 },
  };

  it.each([
    ['none -> default eligible', { classId: 'c_other', section: 'SHS', boardingStatus: 'Day' }, 450, false],
    ['one tier (class) -> eligible', { classId: 'c_kg1', section: 'KG', boardingStatus: 'Day' }, 500, false],
    ['class + section -> class wins, eligible', { classId: 'c_kg1', section: 'JHS', boardingStatus: 'Day' }, 500, false],
    ['class + category equal -> eligible', { classId: 'c_eq', section: 'SHS', boardingStatus: 'Boarding' }, 900, false],
    ['class + category different -> needs review', { classId: 'c_kg1', section: 'KG', boardingStatus: 'Boarding' }, 500, true],
    ['category + section different -> needs review (NEW)', { classId: 'c_other', section: 'Primary', boardingStatus: 'Boarding' }, 900, true],
    ['category + section equal -> eligible', { classId: 'c_other', section: 'JHS', boardingStatus: 'Boarding' }, 900, false],
    ['class + category + section (class != category) -> needs review', { classId: 'c_kg1', section: 'JHS', boardingStatus: 'Boarding' }, 500, true],
    ['class + category + section (class == category) -> eligible', { classId: 'c_eq', section: 'Primary', boardingStatus: 'Boarding' }, 900, false],
  ])('%s', (_label, student, expectedGross, expectedReview) => {
    const res = resolveScheduledFeeAmount({ schedule: baseSchedule, student });
    expect(res.grossAmount).toBe(expectedGross);
    expect(res.needsReview).toBe(expectedReview);
  });

  it('single and bulk preview produce identical lines for category+section conflict', () => {
    const classes = [{ id: 'c_other', name: 'Primary 3', section: 'Primary' }];
    const students = [{ uid: 's1', id: 's1', schoolId: SID, firstName: 'K', lastName: 'B', classId: 'c_other', boardingStatus: 'Boarding', enrollmentStatus: 'Active' }];
    const baseReq = { schoolId: SID, academicYear: '2026-2027', term: 'Second Term', dueDate: '2099-02-20', feeItems: [{ scheduleId: 'sch_p' }] };
    const bulk = computeAuthoritativeBulkPreview({ request: { ...baseReq, targetScope: 'school' }, caller: { uid: 'dir_1', isApprover: true }, students, classes, schedules: [baseSchedule], existingRecords: [], concessionsByStudent: new Map() });
    const single = computeAuthoritativeBulkPreview({ request: { ...baseReq, targetScope: 'selected', studentIds: ['s1'] }, caller: { uid: 'dir_1', isApprover: true }, students, classes, schedules: [baseSchedule], existingRecords: [], concessionsByStudent: new Map() });
    expect(single.lines[0].status).toBe('needs_review');
    expect(single.lines[0].status).toBe(bulk.lines[0].status);
    expect(single.lines[0].grossAmount).toBe(bulk.lines[0].grossAmount);
  });
});

describe('UAT-04 Residual: Persistent copyExceptions, School Profile effectiveDate, and 409 approval gate', () => {
  it('copy with deleted class persists requiresReview + copyExceptions, gates approve with 409, and approves with reviewConfirmed + reviewNote', async () => {
    h.caller = DIRECTOR;
    await h.db.collection('schools').doc(SID).set({ nextTermDate: '2026-09-14' });
    await h.db.collection('classes').doc('c_valid').set({ schoolId: SID, name: 'KG 1' });
    await h.db.collection('schoolSettings').doc(SID).collection('feeSchedules').doc('sch_t2').set({
      schoolId: SID, feeType: 'Tuition Fee', feeSlug: 'tuition_fee', label: 'Second Term Tuition',
      academicYear: '2026-2027', term: 'Second Term', termId: T2.termId,
      version: 1, status: 'Approved', compulsory: true, defaultAmount: 450,
      classAmounts: { c_valid: 500, c_deleted_old: 600 },
    });

    const copyRes = await feeSchedulesRoute(
      mkReq({
        action: 'copy_execute',
        schoolId: SID,
        sourceAcademicYear: '2026-2027',
        sourceTerm: 'Second Term',
        targetAcademicYear: '2026-2027',
        targetTerm: 'Third Term',
      }),
    );
    expect(copyRes.status).toBe(200);
    const copyBody = await copyRes.json();
    const destId = copyBody.result.createdScheduleIds[0];
    const destDoc = (await h.db.collection('schoolSettings').doc(SID).collection('feeSchedules').doc(destId).get()).data();
    expect(destDoc.status).toBe('Draft');
    expect(destDoc.requiresReview).toBe(true);
    expect(destDoc.copyExceptions.droppedClassIds).toEqual(['c_deleted_old']);
    expect(destDoc.effectiveDate).toBe('2026-09-14');

    // Ordinary approve without resolution -> 409
    const blockedApprove = await feeSchedulesRoute(mkReq({ action: 'approve', schoolId: SID, scheduleId: destId }));
    expect(blockedApprove.status).toBe(409);

    // Mere acknowledgement (reviewConfirmed + reviewNote) WITHOUT resolving exception -> STILL 409!
    const ackOnlyApprove = await feeSchedulesRoute(
      mkReq({ action: 'approve', schoolId: SID, scheduleId: destId, reviewConfirmed: true, reviewNote: 'Acknowledging without resolving' }),
    );
    expect(ackOnlyApprove.status).toBe(409);

    // Explicit resolution via resolve_exceptions -> clears requiresReview & persists exceptionResolution
    const resolveRes = await feeSchedulesRoute(
      mkReq({
        action: 'resolve_exceptions',
        schoolId: SID,
        scheduleId: destId,
        resolutions: { c_deleted_old: { action: 'confirm_retired' } },
        resolutionNote: 'Verified deleted class c_deleted_old is permanently retired',
      }),
    );
    expect(resolveRes.status).toBe(200);

    // Approve AFTER resolution -> 200 and retains both copyExceptions and exceptionResolution
    const okApprove = await feeSchedulesRoute(
      mkReq({ action: 'approve', schoolId: SID, scheduleId: destId }),
    );
    expect(okApprove.status).toBe(200);
    const approvedDoc = (await h.db.collection('schoolSettings').doc(SID).collection('feeSchedules').doc(destId).get()).data();
    expect(approvedDoc.status).toBe('Approved');
    expect(approvedDoc.requiresReview).toBe(false);
    expect(approvedDoc.exceptionResolution.resolvedBy).toBe('dir_1');
    expect(approvedDoc.exceptionResolution.resolutionNote).toMatch(/c_deleted_old/);
    expect(approvedDoc.copyExceptions.droppedClassIds).toEqual(['c_deleted_old']);
  });
});

describe('Section 10 / 18.3: Students-without-bills revenue protection control', () => {
  it('handles all 8 representative student states accurately without flagging approved full exemptions', () => {
    const roster = {
      s_unbilled: { firstName: 'Unbilled', lastName: 'Active', classId: 'c1', enrollmentStatus: 'Active' },
      s_billed: { firstName: 'Billed', lastName: 'Student', classId: 'c1', enrollmentStatus: 'Active' },
      s_partial_conc: { firstName: 'Partial', lastName: 'Concession', classId: 'c1', enrollmentStatus: 'Active' },
      s_full_exempt: { firstName: 'Full', lastName: 'Exempt', classId: 'c1', enrollmentStatus: 'Active' },
      s_new_admit: { firstName: 'New', lastName: 'Admit', classId: 'c1', enrollmentStatus: 'Active', admissionDate: '2026-09-05' },
      s_withdrawn: { firstName: 'Withdrawn', lastName: 'Student', classId: 'c1', enrollmentStatus: 'Withdrawn' },
      s_reversed_only: { firstName: 'Reversed', lastName: 'Only', classId: 'c1', enrollmentStatus: 'Active' },
      s_hist_only: { firstName: 'Historical', lastName: 'Only', classId: 'c1', enrollmentStatus: 'Active' },
    };
    const exemptKeys = new Set(
      [{ studentId: 's_full_exempt', status: 'Approved', feeType: 'Tuition Fee', kind: 'exempt' }]
        .filter(isApprovedFullTuitionExemption)
        .map(a => a.studentId),
    );
    const flagged = evaluateUnbilledStudents({
      rosterStudents: roster,
      termFeesForCurrentTerm: {
        s_billed: { t: 1 },
        s_partial_conc: { t: 1 }, // still billed (> 0)
        // s_reversed_only has 0 because termBillingKey excludes Reversed bills
        // s_hist_only has 0 for currentTerm
      },
      currentTerm: T2,
      termStartDate: '2026-09-01',
      approvedTuitionExemptKeys: exemptKeys,
    });
    const ids = flagged.map(f => f.id);
    expect(ids).toContain('s_unbilled');
    expect(ids).toContain('s_new_admit');
    expect(ids).toContain('s_reversed_only');
    expect(ids).toContain('s_hist_only');
    expect(ids).not.toContain('s_billed');
    expect(ids).not.toContain('s_partial_conc');
    expect(ids).not.toContain('s_full_exempt');
    expect(ids).not.toContain('s_withdrawn');
    expect(flagged.find(f => f.id === 's_new_admit')?.noAdmission).toBe(true);
  });
});
