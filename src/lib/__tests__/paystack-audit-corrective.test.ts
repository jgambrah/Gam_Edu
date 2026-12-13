/** Independent audit (corrective) tests for PAY-F02, PAY-F03 (open defect, it.fails) and PAY-F04. Synthetic data only. */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  computePaystackChargeBreakdown,
  initiateAccountantMoMoPayment,
  maskPhone,
  maskStudentNamePublic,
  normalizeGhanaMoMoPhone,
  postVerifiedPaystackPayment,
  recoverPendingPaystackRequests,
  signPaymentLinkToken,
  verifyAndPostPaystackReference,
  verifyPaymentLinkToken,
  type PaystackApiAdapter,
} from '../paystack-posting-service';

// Minimal in-memory Firestore stand-in matching Admin SDK semantics
type Data = Record<string, any>;
function resolve(prev: Data | undefined, data: Data, merge: boolean): Data {
  const out: Data = merge && prev ? { ...prev } : {};
  for (const [k, v] of Object.entries(data)) {
    const n = v?.constructor?.name || '';
    if (/ServerTimestamp/i.test(n)) out[k] = new Date();
    else if (/Increment/i.test(n)) out[k] = (Number(out[k]) || 0) + Number((v as any).operand ?? (v as any)._operand);
    else if (/Delete/i.test(n)) delete out[k];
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
      if (!this.db.store.has(r.path)) throw new Error('NOT_FOUND ' + r.path);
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

const SID = 'school_sunnyside_test';
const CALLER = { uid: 'acc_mavis', name: 'Mavis Cashier', role: 'Accountant' };

let db: FakeDb;
async function seedSchool(overrides: Record<string, any> = {}) {
  await db.collection('schools').doc(SID).set({ name: 'Sunnyside Test Academy' });
  await db.collection('schoolSettings').doc(SID).set({
    name: 'Sunnyside Test Academy',
    enablePaystack: true,
    enableAccountantMoMo: true,
    paystackPubKey: 'pk_test_123456',
    paystackFeePolicy: 'school_borne',
    paystackAutoSmsReceipt: true,
    ...overrides,
  });
  await db.collection('schoolSecrets').doc(SID).set({
    schoolId: SID,
    paystackSecKey: 'sk_test_secret_123',
    smsApiKey: 'arkesel_test_key',
  });
  await db.collection('students').doc('stu_1').set({
    uid: 'stu_1', schoolId: SID, firstName: 'Ama', lastName: 'Mensah', parentPhone: '0241234567',
  });
  await db.collection('parents').doc('par_1').set({
    schoolId: SID, firstName: 'Kofi', lastName: 'Mensah', phone: '0241234567', studentIds: ['stu_1'],
  });
  await db.collection('financialRecords').doc('bill_1').set({
    schoolId: SID, studentId: 'stu_1', studentName: 'Ama Mensah', type: 'Tuition Fee', description: 'T2 Tuition',
    academicYear: '2026-2027', term: 'Second Term', termId: '2026-2027__T2',
    billedAmount: 500, amountPaid: 0, waiverAmount: 0, status: 'Unpaid', isArchived: false,
  });
  await db.collection('tills').doc('cash-acc-1').set({
    schoolId: SID, cashierId: 'acc_mavis', status: 'Open', currentBalance: 0,
  });
}

beforeEach(async () => {
  db = new FakeDb();
  await seedSchool();
});

const okAdapter = (): PaystackApiAdapter => ({
  chargeMoMo: async () => ({ status: true, data: { status: 'pay_offline', display_text: 'Approve on your phone' } }),
  initializeTransaction: async () => ({}),
  verifyTransaction: async () => ({}),
});
const ev = (reference: string, recordId: string, amount = 50000, fees = 975) => ({
  reference, status: 'success', amount, fees, currency: 'GHS', channel: 'mobile_money',
  metadata: { type: 'school_fee_payment', schoolId: SID, studentId: 'stu_1', recordId },
});

describe('audit PAY-F04: every online receipt gets its own receipt number', () => {
  it('two MoMo payments created on the same day do not share a receipt number', async () => {
    await db.collection('financialRecords').doc('bill_2').set({
      schoolId: SID, studentId: 'stu_1', studentName: 'Ama Mensah', type: 'Tuition Fee', description: 'T3 Tuition',
      billedAmount: 500, amountPaid: 0, waiverAmount: 0, status: 'Unpaid', isArchived: false,
    });
    const a = await postVerifiedPaystackPayment({ db: db as any, schoolId: SID, source: 'webhook', adapter: okAdapter(), paystackData: ev('GAMMOMO_1797181743248_AB12CD34', 'bill_1') });
    const b = await postVerifiedPaystackPayment({ db: db as any, schoolId: SID, source: 'verify_api', adapter: okAdapter(), paystackData: ev('GAMMOMO_1797190123456_EF56AB78', 'bill_2') });
    expect(a.receiptId).toBeTruthy();
    expect(b.receiptId).toBeTruthy();
    expect(a.receiptId).not.toBe(b.receiptId);
    // the same reference re-delivered keeps its number and posts nothing more
    const again = await postVerifiedPaystackPayment({ db: db as any, schoolId: SID, source: 'background_recovery', adapter: okAdapter(), paystackData: ev('GAMMOMO_1797181743248_AB12CD34', 'bill_1') });
    expect(again.alreadyProcessed).toBe(true);
    expect(again.receiptId).toBe(a.receiptId);
    expect((await db.collection('financialRecords').doc('bill_1').get()).data()?.amountPaid).toBe(500);
  });
});

describe('audit PAY-F02: the "Paystack already charges the customer" setting is honoured at initiation', () => {
  it('parent-borne policy adds no second fee when the Director marked that Paystack already charges the customer', async () => {
    await seedSchool({ paystackFeePolicy: 'parent_borne', paystackFeeRatePercent: 1.95, paystackAlreadyChargesCustomer: true });
    const r = await initiateAccountantMoMoPayment({ db: db as any, caller: CALLER, schoolId: SID, studentId: 'stu_1', recordId: 'bill_1', amountGhs: 500, phone: '0241234567', provider: 'mtn', parentConsented: true, adapter: okAdapter() });
    expect(r.grossChargeAmount).toBe(500);
    expect(r.disclosedParentFee).toBe(0);
    expect(r.studentCreditAmount).toBe(500);
  });
  it('parent-borne policy otherwise discloses the fee and still credits the full principal', async () => {
    await seedSchool({ paystackFeePolicy: 'parent_borne', paystackFeeRatePercent: 1.95 });
    const r = await initiateAccountantMoMoPayment({ db: db as any, caller: CALLER, schoolId: SID, studentId: 'stu_1', recordId: 'bill_1', amountGhs: 500, phone: '0241234567', provider: 'mtn', parentConsented: true, adapter: okAdapter() });
    expect(r.studentCreditAmount).toBe(500);
    expect(r.grossChargeAmount).toBeGreaterThan(500);
  });
});

describe('audit PAY-F03 (OPEN DEFECT, expected failure): parent-borne gross-up so the school nets the full principal', () => {
  it.fails('school net settlement = principal when the provider charges its rate on the amount the parent pays', () => {
    const b = computePaystackChargeBreakdown({ principalPesewas: 50000, feePolicy: 'parent_borne', configuredFeeRatePercent: 1.95 });
    const providerFee = Math.round((b.grossChargePesewas * 1.95) / 100); // provider charges on the gross
    expect(b.grossChargePesewas - providerFee).toBeGreaterThanOrEqual(50000);
  });
});

describe('audit PAY-F07: closed requests leave the recovery query', () => {
  it('an abandoned request becomes expired and not_applicable, so it cannot crowd out live requests', async () => {
    await db.collection('paymentRequests').doc('GAMMOMO_1797_X').set({
      reference: 'GAMMOMO_1797_X', schoolId: SID, studentId: 'stu_1', providerStatus: 'awaiting_authorisation', postingStatus: 'unposted',
    });
    const adapter: PaystackApiAdapter = { ...okAdapter(), verifyTransaction: async () => ({ status: true, data: { status: 'abandoned', gateway_response: 'abandoned' } }) };
    const out = await verifyAndPostPaystackReference({ db: db as any, schoolId: SID, reference: 'GAMMOMO_1797_X', adapter });
    expect(out.providerStatus).toBe('expired');
    const doc = (await db.collection('paymentRequests').doc('GAMMOMO_1797_X').get()).data()!;
    expect(doc.providerStatus).toBe('expired');
    expect(doc.postingStatus).toBe('not_applicable');
    // no money moved
    expect((await db.collection('financialRecords').doc('bill_1').get()).data()?.amountPaid).toBe(0);
  });
});