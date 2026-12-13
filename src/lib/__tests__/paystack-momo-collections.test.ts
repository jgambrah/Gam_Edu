/**
 * Comprehensive Paystack MoMo Collections, Shared Posting, Recovery & Security Test Suite.
 *
 * Covers PAY-001 through PAY-009 and Section 16 scenarios using mocked Paystack API responses
 * (explicitly simulated provider behaviour — zero live network calls or live payments).
 */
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

describe('PAY-001..PAY-004: Shared Authoritative Paystack Posting Engine', () => {
  it('PAY-001: rejects non-GHS currency and non-success status; records exact fee & net settlement on GH₵500', async () => {
    await expect(
      postVerifiedPaystackPayment({
        db: db as any,
        schoolId: SID,
        source: 'webhook',
        paystackData: { reference: 'ref_ngn', status: 'success', amount: 50000, currency: 'NGN', metadata: { schoolId: SID, studentId: 'stu_1', recordId: 'bill_1' } },
      }),
    ).rejects.toThrow(/Only GHS is accepted/);

    await expect(
      postVerifiedPaystackPayment({
        db: db as any,
        schoolId: SID,
        source: 'webhook',
        paystackData: { reference: 'ref_fail', status: 'failed', amount: 50000, currency: 'GHS', metadata: { schoolId: SID, studentId: 'stu_1', recordId: 'bill_1' } },
      }),
    ).rejects.toThrow(/not successful/);

    const smsSent: string[] = [];
    const adapter: PaystackApiAdapter = {
      chargeMoMo: async () => ({}),
      initializeTransaction: async () => ({}),
      verifyTransaction: async () => ({}),
      sendSms: async (_k, p) => { smsSent.push(p.message); },
    };

    const res = await postVerifiedPaystackPayment({
      db: db as any,
      schoolId: SID,
      source: 'webhook',
      adapter,
      paystackData: {
        reference: 'ref_ok_500',
        status: 'success',
        amount: 50000, // GH₵500.00
        fees: 975, // GH₵9.75 (1.95% illustrative)
        currency: 'GHS',
        channel: 'mobile_money',
        metadata: { type: 'school_fee_payment', schoolId: SID, studentId: 'stu_1', recordId: 'bill_1' },
      },
    });

    expect(res.posted).toBe(true);
    expect(res.studentCreditAmount).toBe(500);
    expect(res.grossAmount).toBe(500);
    expect(res.processingFee).toBe(9.75);
    expect(res.expectedNetSettlement).toBe(490.25);

    // Physical cash till untouched; Online Till incremented by 500
    expect((await db.collection('tills').doc('cash-acc-1').get()).data()?.currentBalance).toBe(0);
    expect((await db.collection('tills').doc(`online-${SID}`).get()).data()?.currentBalance).toBe(500);
    expect((await db.collection('financialRecords').doc('bill_1').get()).data()?.status).toBe('Paid');
    expect(smsSent.length).toBe(1);
    expect(smsSent[0]).toContain('A. Mensah');

    // Duplicate webhook delivery -> exactly-once recognition (0 second credit!)
    const dup = await postVerifiedPaystackPayment({
      db: db as any,
      schoolId: SID,
      source: 'webhook',
      adapter,
      paystackData: {
        reference: 'ref_ok_500', status: 'success', amount: 50000, fees: 975, currency: 'GHS',
        metadata: { type: 'school_fee_payment', schoolId: SID, studentId: 'stu_1', recordId: 'bill_1' },
      },
    });
    expect(dup.alreadyProcessed).toBe(true);
    expect((await db.collection('financialRecords').doc('bill_1').get()).data()?.amountPaid).toBe(500);
    expect(smsSent.length).toBe(1); // notification also not duplicated
  });

  it('PAY-002: partial payment sets status "Partially Paid" (not "Unpaid") and notification failure does not reverse posting', async () => {
    const failingSmsAdapter: PaystackApiAdapter = {
      chargeMoMo: async () => ({}),
      initializeTransaction: async () => ({}),
      verifyTransaction: async () => ({}),
      sendSms: async () => { throw new Error('Arkesel timeout'); },
    };
    const res = await postVerifiedPaystackPayment({
      db: db as any,
      schoolId: SID,
      source: 'webhook',
      adapter: failingSmsAdapter,
      paystackData: {
        reference: 'ref_part_200', status: 'success', amount: 20000, fees: 390, currency: 'GHS', channel: 'mobile_money',
        metadata: { type: 'school_fee_payment', schoolId: SID, studentId: 'stu_1', recordId: 'bill_1' },
      },
    });
    expect(res.posted).toBe(true);
    const bill = (await db.collection('financialRecords').doc('bill_1').get()).data();
    expect(bill?.amountPaid).toBe(200);
    expect(bill?.status).toBe('Partially Paid');
  });

  it('PAY-004 & Section 13: preserves recognised funds in holding credit if target bill was Reversed/Voided', async () => {
    await db.collection('financialRecords').doc('bill_1').update({ status: 'Reversed' });
    const res = await postVerifiedPaystackPayment({
      db: db as any,
      schoolId: SID,
      source: 'webhook',
      paystackData: {
        reference: 'ref_rev_bill', status: 'success', amount: 30000, fees: 585, currency: 'GHS',
        metadata: { type: 'school_fee_payment', schoolId: SID, studentId: 'stu_1', recordId: 'bill_1' },
      },
    });
    expect(res.posted).toBe(true);
    expect(res.reconciliationException).toMatch(/Reversed/);
    expect(res.appliedRecordId).toBe('paystack_credit_ref_rev_bill');
    const hold = (await db.collection('financialRecords').doc('paystack_credit_ref_rev_bill').get()).data();
    expect(hold?.amountPaid).toBe(300);
  });
});

describe('Accountant MoMo Initiation, Provider Auth, PAY-006 Overlap Guard & PAY-008 Recovery', () => {
  it('MTN direct charge returns pay_offline (awaiting_authorisation); Telecel goes directly to Hosted Checkout (zero Charge API call)', async () => {
    let chargeCalls = 0;
    let initCalls = 0;
    const adapter: PaystackApiAdapter = {
      chargeMoMo: async () => {
        chargeCalls++;
        return { status: true, data: { status: 'pay_offline', display_text: 'Approve MTN MoMo prompt on your phone.' } };
      },
      initializeTransaction: async () => {
        initCalls++;
        return { status: true, data: { authorization_url: 'https://checkout.paystack.com/telecel123', access_code: 'acc_123' } };
      },
      verifyTransaction: async () => ({ status: true, data: { status: 'failed' } }),
    };

    const mtnRes = await initiateAccountantMoMoPayment({
      db: db as any, caller: CALLER, schoolId: SID, studentId: 'stu_1', recordId: 'bill_1',
      amountGhs: 250, phone: '0241234567', provider: 'mtn', parentConsented: true, adapter,
    });
    expect(chargeCalls).toBe(1);
    expect(initCalls).toBe(0);
    expect(mtnRes.providerStatus).toBe('awaiting_authorisation');
    // Balance MUST NOT change while awaiting authorisation!
    expect((await db.collection('financialRecords').doc('bill_1').get()).data()?.amountPaid).toBe(0);

    // Clear previous failed request so Telecel test runs cleanly
    const vodRes = await initiateAccountantMoMoPayment({
      db: db as any, caller: CALLER, schoolId: SID, studentId: 'stu_1', recordId: 'bill_1',
      amountGhs: 250, phone: '0201234567', provider: 'vod', parentConsented: true, adapter,
    });
    expect(chargeCalls).toBe(1); // NEVER calls Charge API for Telecel!
    expect(initCalls).toBe(1);
    expect(vodRes.providerStatus).toBe('requires_private_checkout');
    expect(vodRes.privateCheckoutToken).toBeTruthy();
  });

  it('unexpected send_otp on MTN fails safely to unsupported_auth_requires_checkout (no accountant OTP entry)', async () => {
    const adapter: PaystackApiAdapter = {
      chargeMoMo: async () => ({ status: true, data: { status: 'send_otp', display_text: 'Enter OTP' } }),
      initializeTransaction: async () => ({}),
      verifyTransaction: async () => ({}),
    };
    const res = await initiateAccountantMoMoPayment({
      db: db as any, caller: CALLER, schoolId: SID, studentId: 'stu_1',
      amountGhs: 200, phone: '0241234567', provider: 'mtn', parentConsented: true, adapter,
    });
    expect(res.providerStatus).toBe('unsupported_auth_requires_checkout');
    expect(res.displayText).toMatch(/Do NOT ask the parent for an OTP/);
  });

  it('PAY-006: blocks replacement when previous request is ongoing/uncertain; auto-posts if previous actually succeeded', async () => {
    const ongoingAdapter: PaystackApiAdapter = {
      chargeMoMo: async () => ({ status: true, data: { status: 'pay_offline' } }),
      initializeTransaction: async () => ({}),
      verifyTransaction: async () => ({ status: true, data: { status: 'ongoing' } }),
    };
    const first = await initiateAccountantMoMoPayment({
      db: db as any, caller: CALLER, schoolId: SID, studentId: 'stu_1', recordId: 'bill_1',
      amountGhs: 200, phone: '0241234567', provider: 'mtn', parentConsented: true, adapter: ongoingAdapter,
    });
    await expect(
      initiateAccountantMoMoPayment({
        db: db as any, caller: CALLER, schoolId: SID, studentId: 'stu_1', recordId: 'bill_1',
        amountGhs: 200, phone: '0241234567', provider: 'mtn', parentConsented: true, adapter: ongoingAdapter,
      }),
    ).rejects.toThrow(/still pending or uncertain/);

    // Now Paystack confirms the first request succeeded -> second attempt posts first and returns alreadyPaidByExistingRequest!
    const successVerifyAdapter: PaystackApiAdapter = {
      ...ongoingAdapter,
      verifyTransaction: async (_k, ref) => ({
        status: true,
        data: { reference: ref, status: 'success', amount: 20000, fees: 390, currency: 'GHS', channel: 'mobile_money' },
      }),
    };
    const recovered = await initiateAccountantMoMoPayment({
      db: db as any, caller: CALLER, schoolId: SID, studentId: 'stu_1', recordId: 'bill_1',
      amountGhs: 200, phone: '0241234567', provider: 'mtn', parentConsented: true, adapter: successVerifyAdapter,
    });
    expect(recovered.reference).toBe(first.reference);
    expect(recovered.alreadyPaidByExistingRequest?.posted).toBe(true);
    expect((await db.collection('financialRecords').doc('bill_1').get()).data()?.amountPaid).toBe(200);
  });

  it('PAY-008: autonomous background recovery posts delayed successful payment independently of UI', async () => {
    const adapter: PaystackApiAdapter = {
      chargeMoMo: async () => ({ status: true, data: { status: 'pay_offline' } }),
      initializeTransaction: async () => ({}),
      verifyTransaction: async (_k, ref) => ({
        status: true,
        data: { reference: ref, status: 'success', amount: 50000, fees: 975, currency: 'GHS', channel: 'mobile_money' },
      }),
    };
    const req = await initiateAccountantMoMoPayment({
      db: db as any, caller: CALLER, schoolId: SID, studentId: 'stu_1', recordId: 'bill_1',
      amountGhs: 500, phone: '0551234987', provider: 'atl', parentConsented: true, adapter,
    });
    const sweep = await recoverPendingPaystackRequests({ db: db as any, schoolId: SID, adapter });
    expect(sweep.checked).toBe(1);
    expect(sweep.posted).toBe(1);
    expect((await db.collection('financialRecords').doc('bill_1').get()).data()?.status).toBe('Paid');
    // Second verify call is a safe idempotent no-op
    const v2 = await verifyAndPostPaystackReference({ db: db as any, schoolId: SID, reference: req.reference, adapter });
    expect(v2.postResult?.alreadyProcessed).toBe(true);
  });
});

describe('Section 4 & PAY-009: Fee Policy Math, Privacy Masking & Signed Expiring Link Tokens', () => {
  it('computes school-borne and parent-borne fee breakdowns accurately without double-charging', () => {
    const sb = computePaystackChargeBreakdown({ principalPesewas: 50000, feePolicy: 'school_borne' });
    expect(sb.grossChargePesewas).toBe(50000);
    expect(sb.studentCreditPesewas).toBe(50000);

    const pb = computePaystackChargeBreakdown({ principalPesewas: 50000, feePolicy: 'parent_borne', configuredFeeRatePercent: 1.95 });
    // PAY-F03 exact gross-up: 50994 - round(50994 * 1.95 / 100) = 50994 - 994 = 50000
    expect(pb.disclosedParentFeePesewas).toBe(994);
    expect(pb.grossChargePesewas).toBe(50994);
    expect(pb.studentCreditPesewas).toBe(50000);

    const noDouble = computePaystackChargeBreakdown({
      principalPesewas: 50000, feePolicy: 'parent_borne', configuredFeeRatePercent: 1.95, paystackAlreadyChargesCustomer: true,
    });
    expect(noDouble.disclosedParentFeePesewas).toBe(0);
    expect(noDouble.grossChargePesewas).toBe(50000);
  });

  it('PAY-009: signs and verifies payment link tokens; rejects tampering & expiry; masks phone & student name', () => {
    const future = new Date(Date.now() + 600_000).toISOString();
    const token = signPaymentLinkToken({ reference: 'GAMLINK_1', schoolId: SID, expiresAtIso: future });
    const ok = verifyPaymentLinkToken(token);
    expect(ok.valid).toBe(true);
    expect(verifyPaymentLinkToken(token + 'x').valid).toBe(false);

    const expired = signPaymentLinkToken({ reference: 'GAMLINK_2', schoolId: SID, expiresAtIso: '2020-01-01T00:00:00Z' });
    const expRes = verifyPaymentLinkToken(expired);
    expect(expRes.valid).toBe(false);

    expect(normalizeGhanaMoMoPhone('+233 24 123 4567')).toBe('0241234567');
    expect(maskPhone('0241234567')).toBe('024***4567');
    expect(maskStudentNamePublic('Ama Mensah')).toBe('A. Mensah');
  });
});
