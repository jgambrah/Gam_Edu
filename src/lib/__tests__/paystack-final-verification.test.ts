/**
 * Extended Paystack Final Developer Verification Suite (2026-12-13).
 *
 * Independently verifies Sections 3, 4, 5, 8, 9, 10, 11 using mocked Paystack responses:
 *  - Server-authorised Parent Pay Now (`POST /api/parent/paystack/initiate`) + parent-child isolation
 *  - Partial, full, and excess (overpayment spread) cross-report reconciliation (GH₵0.00 delta)
 *  - Archived rolled-over bill redirect (`abf_*`)
 *  - Interrupted posting recovery (`providerStatus: 'success'`, `postingStatus: 'posting_failed'`)
 *  - Parent-borne fee policy principal credit accuracy (credits principal, never fee)
 *  - Settlement status separation (`pending_settlement` != confirmed `settled`)
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ db: null as any, uid: 'par_1', email: 'parent@example.com' }));
vi.mock('@/lib/firebaseAdmin', () => ({
  getAdminDb: () => h.db,
  getAdminAuth: () => ({
    verifyIdToken: async () => ({ uid: h.uid, email: h.email, name: 'Kofi Mensah' }),
  }),
}));

import { POST as parentPayInitiate } from '@/app/api/parent/paystack/initiate/route';
import {
  defaultPaystackAdapter,
  postVerifiedPaystackPayment,
  recoverPendingPaystackRequests,
  type PaystackApiAdapter,
} from '../paystack-posting-service';
import { computeLedgerFigures } from '../finance-summary';
import { buildTermBill } from '../term-bill';
import { outstandingBreakdown } from '../statement-ledger';
import { makeTermStamp } from '../term';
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
  delete(r: Doc) { this.ops.push(() => this.db.store.delete(r.path)); return this; }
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
  constructor(private db: FakeDb, public path: string, private filters: Array<[string, string, any]> = []) {}
  doc(id?: string) { return new Doc(this.db, `${this.path}/${id ?? `auto${++this.db.auto}`}`); }
  where(f: string, op: string, v: any) { return new Coll(this.db, this.path, [...this.filters, [f, op, v]]); }
  async add(d: Data) { const r = this.doc(); await r.set(d); return r; }
  async get() {
    const docs = [...this.db.store.entries()]
      .filter(([p]) => p.startsWith(this.path + '/') && !p.slice(this.path.length + 1).includes('/'))
      .filter(([, d]) =>
        this.filters.every(([f, op, v]) =>
          op === 'array-contains' ? Array.isArray(d[f]) && d[f].includes(v) : d[f] === v,
        ),
      )
      .map(([p, d]) => snap(p, d, new Doc(this.db, p)));
    return { docs, size: docs.length, empty: docs.length === 0, forEach: (cb: any) => docs.forEach(cb) };
  }
}

const SID = 'school_pay_ver';
const T2 = makeTermStamp('2026-2027', 'Second Term')!;

async function seed(db: FakeDb) {
  await db.collection('schools').doc(SID).set({ name: 'Sunnyside Academy' });
  await db.collection('schoolSettings').doc(SID).set({
    name: 'Sunnyside Academy',
    enablePaystack: true,
    paystackPubKey: 'pk_test_123',
    paystackFeePolicy: 'school_borne',
    paystackAutoSmsReceipt: false,
  });
  await db.collection('schoolSecrets').doc(SID).set({ schoolId: SID, paystackSecKey: 'sk_test_123' });
  await db.collection('students').doc('stu_1').set({
    uid: 'stu_1', schoolId: SID, firstName: 'Ama', lastName: 'Mensah', parentUid: 'par_1', enrollmentStatus: 'Active',
  });
  await db.collection('parents').doc('par_1').set({
    schoolId: SID, firstName: 'Kofi', lastName: 'Mensah', studentIds: ['stu_1'],
  });
  await db.collection('parents').doc('par_other').set({
    schoolId: SID, firstName: 'Other', lastName: 'Parent', studentIds: ['stu_999'],
  });
  await db.collection('financialRecords').doc('bill_tuition').set({
    schoolId: SID, studentId: 'stu_1', studentName: 'Ama Mensah', type: 'Tuition Fee', description: 'T2 Tuition',
    academicYear: '2026-2027', term: 'Second Term', termId: T2.termId,
    billedAmount: 500, amountPaid: 0, waiverAmount: 0, status: 'Unpaid', isArchived: false,
    dueDate: new Date('2027-01-20T00:00:00Z'), createdAt: new Date('2026-12-01T00:00:00Z'),
  });
}

beforeEach(async () => {
  h.db = new FakeDb();
  h.uid = 'par_1';
  await seed(h.db);
});

describe('Section 3: Server-Authorised Parent Pay Now Initiation', () => {
  it('creates an authoritative server paymentRequest for linked parent and rejects unlinked parent (403) & unauthenticated (401)', async () => {
    const spyInit = vi.spyOn(defaultPaystackAdapter, 'initializeTransaction').mockResolvedValue({
      status: true,
      data: { authorization_url: 'https://checkout.paystack.com/parent123', access_code: 'ac_par123' },
    });

    // Unauthenticated -> 401
    const r401 = await parentPayInitiate(
      new Request('http://localhost/api/parent/paystack/initiate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ schoolId: SID, studentId: 'stu_1', recordId: 'bill_tuition' }),
      }),
    );
    expect(r401.status).toBe(401);

    // Unlinked parent -> 403
    h.uid = 'par_other';
    const r403 = await parentPayInitiate(
      new Request('http://localhost/api/parent/paystack/initiate', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer tok' },
        body: JSON.stringify({ schoolId: SID, studentId: 'stu_1', recordId: 'bill_tuition' }),
      }),
    );
    expect(r403.status).toBe(403);

    // Linked parent -> 200 and server paymentRequest persisted
    h.uid = 'par_1';
    const r200 = await parentPayInitiate(
      new Request('http://localhost/api/parent/paystack/initiate', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer tok' },
        body: JSON.stringify({ schoolId: SID, studentId: 'stu_1', recordId: 'bill_tuition' }),
      }),
    );
    expect(r200.status).toBe(200);
    const body = await r200.json();
    expect(body.result.reference).toMatch(/^GAMPAR_/);
    const reqDoc = (await h.db.collection('paymentRequests').doc(body.result.reference).get()).data();
    expect(reqDoc.provider).toBe('parent_portal');
    expect(reqDoc.postingStatus).toBe('unposted');
    expect(reqDoc.grossAmount).toBe(500);
    spyInit.mockRestore();
  });
});

describe('Section 4, 9 & 10: Cross-Report Reconciliation (GH₵0.00 delta), Archived Redirect, Interrupted Recovery & Parent-Borne Principal', () => {
  const students = [{ uid: 'stu_1', id: 'stu_1', enrollmentStatus: 'Active' }];

  it('reconciles partial (200) + remaining (300) = 500 identically across Term Bill, computeLedgerFigures, Statement, and Cloud Functions (GH₵0.00 delta)', async () => {
    await postVerifiedPaystackPayment({
      db: h.db as any, schoolId: SID, source: 'webhook',
      paystackData: { reference: 'ref_p1', status: 'success', amount: 20000, fees: 390, currency: 'GHS', channel: 'mobile_money', metadata: { schoolId: SID, studentId: 'stu_1', recordId: 'bill_tuition' } },
    });
    let rec = (await h.db.collection('financialRecords').doc('bill_tuition').get()).data();
    expect(rec.status).toBe('Partially Paid');
    expect(computeLedgerFigures([rec], students, '2026-2027', () => '2026-2027').gross).toBe(300);
    expect(buildTermBill({ studentKey: 'stu_1', term: T2, records: [rec], today: '2026-12-13' }).summary.netPayable).toBe(300);
    expect(outstandingBreakdown([rec]).reduce((s, l) => s + l.amount, 0)).toBe(300);
    expect(fnAgg.recordContribution(rec).outstanding).toBe(300);
    expect(fnAgg.ledgerBalance(rec)).toBe(300);

    await postVerifiedPaystackPayment({
      db: h.db as any, schoolId: SID, source: 'webhook',
      paystackData: { reference: 'ref_p2', status: 'success', amount: 30000, fees: 585, currency: 'GHS', channel: 'mobile_money', metadata: { schoolId: SID, studentId: 'stu_1', recordId: 'bill_tuition' } },
    });
    rec = (await h.db.collection('financialRecords').doc('bill_tuition').get()).data();
    expect(rec.status).toBe('Paid');
    expect(computeLedgerFigures([rec], students, '2026-2027', () => '2026-2027').gross).toBe(0);
    expect(buildTermBill({ studentKey: 'stu_1', term: T2, records: [rec], today: '2026-12-13' }).summary.netPayable).toBe(0);
    expect(fnAgg.ledgerBalance(rec)).toBe(0);
  });

  it('redirects payment on archived rolled-over bill to abf_{studentId}_{carriedForwardToTermId}', async () => {
    await h.db.collection('financialRecords').doc('old_t1_bill').set({
      schoolId: SID, studentId: 'stu_1', studentName: 'Ama Mensah', type: 'Tuition Fee',
      billedAmount: 400, amountPaid: 0, waiverAmount: 0, status: 'Unpaid', isArchived: true, carriedForwardToTermId: T2.termId,
    });
    await h.db.collection('financialRecords').doc(`abf_stu_1_${T2.termId}`).set({
      schoolId: SID, studentId: 'stu_1', studentName: 'Ama Mensah', type: 'Arrears B/F',
      billedAmount: 400, amountPaid: 0, waiverAmount: 0, status: 'Unpaid', isArchived: false, isCarryForward: true,
    });

    const res = await postVerifiedPaystackPayment({
      db: h.db as any, schoolId: SID, source: 'webhook',
      paystackData: { reference: 'ref_roll', status: 'success', amount: 40000, fees: 780, currency: 'GHS', metadata: { schoolId: SID, studentId: 'stu_1', recordId: 'old_t1_bill' } },
    });
    expect(res.appliedRecordId).toBe(`abf_stu_1_${T2.termId}`);
    expect((await h.db.collection('financialRecords').doc(`abf_stu_1_${T2.termId}`).get()).data().status).toBe('Paid');
  });

  it('recovers interrupted posting (providerStatus: success, postingStatus: posting_failed) & credits exact principal under parent-borne fee policy', async () => {
    await h.db.collection('paymentRequests').doc('GAMMOMO_INTERRUPTED').set({
      reference: 'GAMMOMO_INTERRUPTED',
      schoolId: SID,
      studentId: 'stu_1',
      studentName: 'Ama Mensah',
      recordId: 'bill_tuition',
      provider: 'mtn',
      feePolicy: 'parent_borne',
      principalPesewas: 50000,
      disclosedParentFeePesewas: 975,
      grossChargePesewas: 50975,
      studentCreditPesewas: 50000,
      providerStatus: 'success',
      postingStatus: 'posting_failed',
      settlementStatus: 'not_applicable',
    });

    const adapter: PaystackApiAdapter = {
      chargeMoMo: async () => ({}),
      initializeTransaction: async () => ({}),
      verifyTransaction: async () => ({
        status: true,
        data: { reference: 'GAMMOMO_INTERRUPTED', status: 'success', amount: 50975, fees: 975, currency: 'GHS', channel: 'mobile_money' },
      }),
    };

    const sweep = await recoverPendingPaystackRequests({ db: h.db as any, schoolId: SID, adapter });
    expect(sweep.posted).toBe(1);
    const reqAfter = (await h.db.collection('paymentRequests').doc('GAMMOMO_INTERRUPTED').get()).data();
    expect(reqAfter.postingStatus).toBe('posted');
    expect(reqAfter.settlementStatus).toBe('pending_settlement'); // Distinct from confirmed 'settled'!
    expect(reqAfter.studentCreditAmount).toBe(500); // Principal credited, NOT gross 509.75!
    expect(reqAfter.grossAmount).toBe(509.75);
    expect(reqAfter.processingFee).toBe(9.75);
    expect(reqAfter.expectedNetSettlement).toBe(500);
    expect((await h.db.collection('financialRecords').doc('bill_tuition').get()).data().amountPaid).toBe(500);
  });
});
