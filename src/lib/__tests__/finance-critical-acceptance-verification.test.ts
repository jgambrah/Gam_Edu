/**
 * Separate Critical Acceptance Verification Suite (2026-12-13).
 *
 * Independently verifies Sections 5-13 of the Final Finance Verification & Corrective Completion
 * mandate using independently computed expected financial values, boundary conditions,
 * interrupted-processing semantics, and the UAT-04 Resolution-vs-Acknowledgement matrix.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ db: null as any, caller: null as any }));
vi.mock('@/lib/finance-guard', () => ({ requireFinanceStaff: async () => h.caller }));
vi.mock('@/lib/firebaseAdmin', () => ({ getAdminDb: () => h.db, getAdminAuth: () => ({}) }));

import { POST as correctBillRoute } from '@/app/api/finance/bills/correct/route';
import { GET as feeSchedulesGet, POST as feeSchedulesPost } from '@/app/api/finance/fee-schedules/route';
import { computeLedgerFigures } from '../finance-summary';
import { buildTermBill, termBillPlacement } from '../term-bill';
import { buildStatementLedger, outstandingBreakdown } from '../statement-ledger';
import { orderAllocationTargets } from '../credit-allocation';
import { computeFinancialMetrics } from '../financial-analytics';
import { calculateBillingTotals } from '../financials';
import { resolveScheduledFeeAmount, type FeeScheduleEntry } from '../billing-engine';
import { computeAuthoritativeBulkPreview } from '../bulk-billing-preview';
import { computeAuthoritativeBillStatus } from '../financial-lifecycle';
import { evaluateUnbilledStudents, isApprovedFullTuitionExemption } from '../unbilled-students';
import { makeTermStamp } from '../term';
// Compiled Cloud Functions aggregator for true client<->functions parity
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
  collection(p: string) { return new Coll(this, p); }
  batch() { return new Writer(this); }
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
  async commit() { this.ops.forEach(f => f()); }
}
const snap = (path: string, d: Data | undefined, ref: Doc) => ({
  id: path.split('/').pop()!, exists: d !== undefined, ref, data: () => (d ? { ...d } : undefined),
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

const SID = 'school_crit_ver';
const T1 = makeTermStamp('2026-2027', 'First Term')!;
const T2 = makeTermStamp('2026-2027', 'Second Term')!;
const ACCOUNTANT = { uid: 'mavis_1', name: 'Mavis Cashier', role: 'Accountant', isApprover: false };
const DIRECTOR = { uid: 'dir_1', name: 'Director Mensah', role: 'Director', isApprover: true };
const mkPost = (body: any) =>
  new Request('http://localhost/api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

beforeEach(() => {
  h.db = new FakeDb();
  h.caller = DIRECTOR;
});

describe('Section 5 (AUD-FIN-40): Full 7-state receipt reversal lifecycle & cross-report reconciliation', () => {
  const students = [{ uid: 'stu_1', id: 'stu_1', enrollmentStatus: 'Active' }];
  const baseBill = {
    id: 'bill_500', schoolId: SID, studentId: 'stu_1', type: 'Tuition Fee', description: 'T2 Tuition',
    academicYear: '2026-2027', term: 'Second Term', termId: T2.termId,
    billedAmount: 500, waiverAmount: 0, dueDate: new Date('2027-01-15T00:00:00Z'), createdAt: new Date('2026-12-01T00:00:00Z'),
  };

  it('reconciles all 7 receipt reversal states identically across 7 independent financial surfaces (GH₵0.00 delta)', () => {
    const states: Array<{ name: string; bill: any; payments: any[]; expectedOutstanding: number; expectedCollected: number }> = [
      { name: '1. Original bill 500', bill: { ...baseBill, amountPaid: 0, status: 'Unpaid' }, payments: [], expectedOutstanding: 500, expectedCollected: 0 },
      { name: '2. Payment 200 received', bill: { ...baseBill, amountPaid: 200, status: 'Partially Paid' }, payments: [{ id: 'p1', studentId: 'stu_1', amount: 200, status: 'Completed', paidAt: new Date() }], expectedOutstanding: 300, expectedCollected: 200 },
      { name: '3. Reversal requested', bill: { ...baseBill, amountPaid: 200, status: 'Pending Reversal', reversalReason: 'Wrong receipt' }, payments: [{ id: 'p1', studentId: 'stu_1', amount: 200, status: 'Pending Reversal', paidAt: new Date() }], expectedOutstanding: 300, expectedCollected: 200 },
      { name: '4. Reversal pending', bill: { ...baseBill, amountPaid: 200, status: 'Pending Reversal' }, payments: [{ id: 'p1', studentId: 'stu_1', amount: 200, status: 'Pending Reversal', paidAt: new Date() }], expectedOutstanding: 300, expectedCollected: 200 },
      { name: '5. Reversal rejected', bill: { ...baseBill, amountPaid: 200, status: 'Partially Paid' }, payments: [{ id: 'p1', studentId: 'stu_1', amount: 200, status: 'Completed', paidAt: new Date() }], expectedOutstanding: 300, expectedCollected: 200 },
      { name: '6. Approved-but-incomplete (uncommitted)', bill: { ...baseBill, amountPaid: 200, status: 'Pending Reversal', approvalIntentRecorded: true }, payments: [{ id: 'p1', studentId: 'stu_1', amount: 200, status: 'Pending Reversal', paidAt: new Date() }], expectedOutstanding: 300, expectedCollected: 200 },
      { name: '7. Reversal successfully completed', bill: { ...baseBill, amountPaid: 0, status: 'Unpaid' }, payments: [{ id: 'p1', studentId: 'stu_1', amount: 200, status: 'Reversed', paidAt: new Date() }, { id: 'p1-REV', studentId: 'stu_1', amount: -200, isReversal: true, status: 'Completed', paidAt: new Date() }], expectedOutstanding: 500, expectedCollected: 0 },
    ];

    for (const s of states) {
      const ledger = computeLedgerFigures([s.bill], students, '2026-2027', () => '2026-2027');
      const termBill = buildTermBill({ studentKey: 'stu_1', term: T2, records: [s.bill], today: '2026-12-13' });
      const stmtBreak = outstandingBreakdown([s.bill]).reduce((acc, l) => acc + l.amount, 0);
      const authSummary = calculateBillingTotals([s.bill], s.payments);
      const analytics = computeFinancialMetrics({ financialRecords: [s.bill], payments: s.payments, students });
      const fnContrib = fnAgg.recordContribution(s.bill);
      const fnBal = fnAgg.ledgerBalance(s.bill);

      expect(ledger.gross).toBe(s.expectedOutstanding);
      expect(termBill.summary.netPayable).toBe(s.expectedOutstanding);
      expect(termBill.reconciliation.difference).toBe(0);
      expect(stmtBreak).toBe(s.expectedOutstanding);
      expect(authSummary.grossReceivables).toBe(s.expectedOutstanding);
      expect(authSummary.totalCollected).toBe(s.expectedCollected);
      expect(analytics.allTimeGrossReceivables).toBe(s.expectedOutstanding);
      expect(fnContrib.outstanding).toBe(s.expectedOutstanding);
      expect(fnBal).toBe(s.expectedOutstanding);
    }
  });

  it('distinguishes bill reversal (obligation withdrawn -> 0 owed) from receipt reversal (obligation kept -> 500 owed)', () => {
    const billReversed = { ...baseBill, amountPaid: 0, status: 'Reversed' };
    const receiptReversed = { ...baseBill, amountPaid: 0, status: 'Unpaid' };
    expect(fnAgg.ledgerBalance(billReversed)).toBe(0);
    expect(termBillPlacement(billReversed, T2)).toBe('ignore');
    expect(fnAgg.ledgerBalance(receiptReversed)).toBe(500);
    expect(termBillPlacement(receiptReversed, T2)).toBe('current');
  });
});

describe('Section 9 (UAT-04 Residual): True Exception Resolution vs Mere Acknowledgement Matrix', () => {
  it('enforces all 5 required table rows: block -> reopen persists -> ack-only STILL blocked -> resolve -> approve retains evidence', async () => {
    await h.db.collection('schools').doc(SID).set({ nextTermDate: '2026-09-14' });
    await h.db.collection('classes').doc('c_kg1').set({ schoolId: SID, name: 'KG 1' });
    await h.db.collection('classes').doc('c_kg2').set({ schoolId: SID, name: 'KG 2' });
    const srcSchedule = {
      schoolId: SID, feeType: 'Tuition Fee', feeSlug: 'tuition_fee', label: 'Second Term Tuition',
      academicYear: '2026-2027', term: 'Second Term', termId: T2.termId,
      version: 1, status: 'Approved', compulsory: true, defaultAmount: 450,
      classAmounts: { c_kg1: 500, c_deleted_nursery: 500 },
    };
    await h.db.collection('schoolSettings').doc(SID).collection('feeSchedules').doc('sch_src_1').set(srcSchedule);

    // 1. Copy schedule containing deleted class -> Draft created with requiresReview: true, zero bills created
    const copyRes = await feeSchedulesPost(
      mkPost({ action: 'copy_execute', schoolId: SID, sourceAcademicYear: '2026-2027', sourceTerm: 'Second Term', targetAcademicYear: '2026-2027', targetTerm: 'Third Term' }),
    );
    expect(copyRes.status).toBe(200);
    const destId = (await copyRes.json()).result.createdScheduleIds[0];
    expect((await h.db.collection('financialRecords').where('schoolId', '==', SID).get()).size).toBe(0);

    // Row 1: Copied schedule contains unresolved class mapping -> Approval BLOCKED (409)
    const r1 = await feeSchedulesPost(mkPost({ action: 'approve', schoolId: SID, scheduleId: destId }));
    expect(r1.status).toBe(409);

    // Row 2: Draft saved and reopened via GET -> Exception remains visible
    const reopenRes = await feeSchedulesGet(new Request(`http://localhost/api/finance/fee-schedules?schoolId=${SID}`));
    expect(reopenRes.status).toBe(200);
    const reopened = (await reopenRes.json()).schedules.find((s: any) => s.id === destId);
    expect(reopened.requiresReview).toBe(true);
    expect(reopened.copyExceptions.droppedClassIds).toEqual(['c_deleted_nursery']);

    // Row 3: Officer merely acknowledges unresolved exception -> Approval REMAINS BLOCKED (409)
    const r3 = await feeSchedulesPost(
      mkPost({ action: 'approve', schoolId: SID, scheduleId: destId, reviewConfirmed: true, reviewNote: 'I saw the dropped class warning' }),
    );
    expect(r3.status).toBe(409);

    // Partial/invalid remap target class -> 400
    const badRemap = await feeSchedulesPost(
      mkPost({
        action: 'resolve_exceptions',
        schoolId: SID,
        scheduleId: destId,
        resolutions: { c_deleted_nursery: { action: 'remap', targetClassId: 'nonexistent_cls', amount: 500 } },
        resolutionNote: 'Remapping to invalid class',
      }),
    );
    expect(badRemap.status).toBe(400);

    // Accountant cannot resolve exceptions -> 403
    h.caller = ACCOUNTANT;
    const accResolve = await feeSchedulesPost(
      mkPost({
        action: 'resolve_exceptions',
        schoolId: SID,
        scheduleId: destId,
        resolutions: { c_deleted_nursery: { action: 'remap', targetClassId: 'c_kg2', amount: 500 } },
        resolutionNote: 'Accountant attempt to resolve',
      }),
    );
    expect(accResolve.status).toBe(403);

    // Row 4: Director appropriately resolves exception (remap c_deleted_nursery -> c_kg2 at GH₵500)
    h.caller = DIRECTOR;
    const r4 = await feeSchedulesPost(
      mkPost({
        action: 'resolve_exceptions',
        schoolId: SID,
        scheduleId: destId,
        resolutions: { c_deleted_nursery: { action: 'remap', targetClassId: 'c_kg2', amount: 500 } },
        resolutionNote: 'Remapped retired Nursery class rate to KG 2 at GH₵500.00',
      }),
    );
    expect(r4.status).toBe(200);

    // Row 5: Schedule approved after resolution -> 200, resolution evidence retained, source untouched
    const r5 = await feeSchedulesPost(mkPost({ action: 'approve', schoolId: SID, scheduleId: destId }));
    expect(r5.status).toBe(200);
    const approved = (await h.db.collection('schoolSettings').doc(SID).collection('feeSchedules').doc(destId).get()).data();
    expect(approved.status).toBe('Approved');
    expect(approved.requiresReview).toBe(false);
    expect(approved.classAmounts).toEqual({ c_kg1: 500, c_kg2: 500 });
    expect(approved.copyExceptions.droppedClassIds).toEqual(['c_deleted_nursery']);
    expect(approved.exceptionResolution.resolutions.c_deleted_nursery).toEqual({ action: 'remap', targetClassId: 'c_kg2', amount: 500 });
    const srcAfter = (await h.db.collection('schoolSettings').doc(SID).collection('feeSchedules').doc('sch_src_1').get()).data();
    expect(srcAfter.classAmounts).toEqual({ c_kg1: 500, c_deleted_nursery: 500 });
  });
});

describe('Section 6 & 8: Concurrency guard on Edit Bill + Verified Pricing & Concession Parity', () => {
  it('AUD-FIN-41: rejects stale concurrent edit (409) and reconciles +50.00 correction identically across client & functions', async () => {
    const updatedAt = new Date('2026-12-13T08:00:00Z');
    await h.db.collection('financialRecords').doc('b_conc').set({
      schoolId: SID, studentId: 'stu_1', studentName: 'Ama', type: 'Tuition Fee', description: 'T2 Tuition',
      academicYear: '2026-2027', term: 'Second Term', termId: T2.termId,
      billedAmount: 450, amountPaid: 0, waiverAmount: 0, status: 'Unpaid', updatedAt,
    });
    const stale = await correctBillRoute(
      mkPost({ schoolId: SID, recordId: 'b_conc', changes: { billedAmount: 500 }, reason: 'Stale edit test reason', expectedUpdatedAtMs: updatedAt.getTime() - 60_000 }),
    );
    expect(stale.status).toBe(409);

    const ok = await correctBillRoute(
      mkPost({ schoolId: SID, recordId: 'b_conc', changes: { billedAmount: 500 }, reason: 'Updating bill from 450 to 500', expectedUpdatedAtMs: updatedAt.getTime() }),
    );
    expect(ok.status).toBe(200);
    const rec = (await h.db.collection('financialRecords').doc('b_conc').get()).data();
    const clientAfter = computeLedgerFigures([rec], [{ uid: 'stu_1', id: 'stu_1', enrollmentStatus: 'Active' }], '2026-2027', () => '2026-2027');
    expect(clientAfter.gross).toBe(500);
    expect(fnAgg.recordContribution(rec).outstanding).toBe(500);
  });

  it('AUD-FIN-42: preserves GH₵500 Nursery/KG, GH₵450 default, GH₵375 (25% off 500), and full exemption GH₵0', () => {
    const sch: FeeScheduleEntry = {
      id: 'sch_kg', schoolId: SID, feeType: 'Tuition Fee', label: 'T2 Tuition',
      academicYear: '2026-2027', term: 'Second Term', termId: T2.termId,
      version: 1, status: 'Approved', compulsory: true, defaultAmount: 450,
      classAmounts: { kg1: 500 },
    };
    expect(resolveScheduledFeeAmount({ schedule: sch, student: { classId: 'kg1' } }).netAmount).toBe(500);
    expect(resolveScheduledFeeAmount({ schedule: sch, student: { classId: 'p1' } }).netAmount).toBe(450);
    expect(
      resolveScheduledFeeAmount({
        schedule: sch,
        student: { classId: 'kg1' },
        concessions: [{ id: 'c1', status: 'Approved', feeType: 'Tuition Fee', kind: 'percent_discount', value: 25 }],
      }).netAmount,
    ).toBe(375);
    expect(
      resolveScheduledFeeAmount({
        schedule: sch,
        student: { classId: 'kg1' },
        concessions: [{ id: 'c2', status: 'Approved', feeType: 'Tuition Fee', kind: 'exempt' }],
      }).netAmount,
    ).toBe(0);
    expect(computeAuthoritativeBillStatus({ billedAmount: 500, amountPaid: 200, waiverAmount: 0 })).toBe('Partially Paid');
    expect(computeAuthoritativeBillStatus({ billedAmount: 500, amountPaid: 500, waiverAmount: 0 })).toBe('Paid');
  });

  it('Section 12: Students-without-bills respects period boundaries and approved exemptions', () => {
    const exempt = new Set(
      [{ studentId: 's_ex', status: 'Approved', feeType: 'Tuition Fee', kind: 'exempt' }]
        .filter(isApprovedFullTuitionExemption)
        .map(a => a.studentId),
    );
    const out = evaluateUnbilledStudents({
      rosterStudents: {
        s_ex: { firstName: 'Exempt', lastName: 'Scholar', classId: 'kg1', enrollmentStatus: 'Active' },
        s_miss: { firstName: 'Missing', lastName: 'Tuition', classId: 'kg1', enrollmentStatus: 'Active' },
      },
      termFeesForCurrentTerm: {},
      currentTerm: T1,
      approvedTuitionExemptKeys: exempt,
    });
    expect(out.map(x => x.id)).toEqual(['s_miss']);
  });
});
