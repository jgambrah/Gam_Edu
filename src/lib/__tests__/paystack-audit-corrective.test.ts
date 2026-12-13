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

describe('audit PAY-F03: parent-borne exact integer-pesewa gross-up so school nets full principal', () => {
  it('school net settlement = principal when the provider charges its rate on the amount the parent pays (GH₵500 @ 1.95%)', () => {
    const b = computePaystackChargeBreakdown({ principalPesewas: 50000, feePolicy: 'parent_borne', configuredFeeRatePercent: 1.95 });
    const providerFee = Math.round((b.grossChargePesewas * 1.95) / 100); // provider charges on the gross
    expect(b.grossChargePesewas).toBe(50994); // GH₵509.94
    expect(b.disclosedParentFeePesewas).toBe(994); // GH₵9.94
    expect(b.estimatedProviderFeePesewas).toBe(994);
    expect(b.expectedSchoolNetPesewas).toBe(50000);
    expect(b.studentCreditPesewas).toBe(50000);
    expect(b.grossChargePesewas - providerFee).toBeGreaterThanOrEqual(50000);
    // Minimality: 1 pesewa less would shortchange the school
    expect((b.grossChargePesewas - 1) - Math.round(((b.grossChargePesewas - 1) * 1.95) / 100)).toBeLessThan(50000);
  });

  it('satisfies net >= principal and minimality across rounding boundaries, small amounts, and large amounts', () => {
    const amounts = [100, 101, 102, 250, 999, 1000, 12345, 50000, 50001, 50050, 123456, 5_000_000];
    for (const P of amounts) {
      const b = computePaystackChargeBreakdown({ principalPesewas: P, feePolicy: 'parent_borne', configuredFeeRatePercent: 1.95 });
      const feeG = Math.round((b.grossChargePesewas * 1.95) / 100);
      expect(b.grossChargePesewas - feeG).toBeGreaterThanOrEqual(P);
      expect(b.studentCreditPesewas).toBe(P);
      const prevG = b.grossChargePesewas - 1;
      expect(prevG - Math.round((prevG * 1.95) / 100)).toBeLessThan(P);
    }
  });

  it('supports optional fixed fee and fee cap cleanly without overcharging', () => {
    const fixedRes = computePaystackChargeBreakdown({
      principalPesewas: 10000,
      feePolicy: 'parent_borne',
      configuredFeeRatePercent: 1.95,
      fixedFeePesewas: 50,
    });
    const fixedProviderFee = Math.round((fixedRes.grossChargePesewas * 1.95) / 100) + 50;
    expect(fixedRes.grossChargePesewas - fixedProviderFee).toBeGreaterThanOrEqual(10000);

    const cappedRes = computePaystackChargeBreakdown({
      principalPesewas: 500000,
      feePolicy: 'parent_borne',
      configuredFeeRatePercent: 1.95,
      feeCapPesewas: 2000, // GH₵20.00 cap
    });
    expect(cappedRes.disclosedParentFeePesewas).toBe(2000);
    expect(cappedRes.grossChargePesewas).toBe(502000);
    expect(cappedRes.expectedSchoolNetPesewas).toBe(500000);
  });

  it('does not double-charge when paystackAlreadyChargesCustomer is true', () => {
    const b = computePaystackChargeBreakdown({
      principalPesewas: 50000,
      feePolicy: 'parent_borne',
      configuredFeeRatePercent: 1.95,
      paystackAlreadyChargesCustomer: true,
    });
    expect(b.disclosedParentFeePesewas).toBe(0);
    expect(b.grossChargePesewas).toBe(50000);
    expect(b.studentCreditPesewas).toBe(50000);
  });
});

describe('audit PAY-F09: durable pre-provider paymentRequests persistence', () => {
  it('writes paymentRequests/{reference} BEFORE calling Paystack chargeMoMo', async () => {
    await seedSchool();
    let seenBeforeProvider: any = null;
    const adapter: PaystackApiAdapter = {
      ...okAdapter(),
      chargeMoMo: async (_sk, body) => {
        const snap = await db.collection('paymentRequests').doc(body.reference).get();
        seenBeforeProvider = snap.exists ? snap.data() : null;
        return { status: true, data: { status: 'pay_offline', display_text: 'Approve on phone' } };
      },
    };
    const r = await initiateAccountantMoMoPayment({
      db: db as any, caller: CALLER, schoolId: SID, studentId: 'stu_1', recordId: 'bill_1',
      amountGhs: 500, phone: '0241234567', provider: 'mtn', parentConsented: true, adapter,
    });
    expect(seenBeforeProvider).not.toBeNull();
    expect(seenBeforeProvider.providerStatus).toBe('initiated');
    expect(seenBeforeProvider.postingStatus).toBe('unposted');
    const after = (await db.collection('paymentRequests').doc(r.reference).get()).data()!;
    expect(after.providerStatus).toBe('awaiting_authorisation');
  });

  it('never calls Paystack when the local Firestore pre-write fails', async () => {
    await seedSchool();
    let providerCalled = false;
    const failingDb = {
      collection: (name: string) => {
        const col = db.collection(name);
        if (name !== 'paymentRequests') return col;
        return {
          ...col,
          where: (...a: any[]) => (col as any).where(...a),
          doc: (id: string) => ({
            ...col.doc(id),
            set: async () => { throw new Error('Simulated Firestore write failure'); },
          }),
        };
      },
    };
    const adapter: PaystackApiAdapter = {
      ...okAdapter(),
      chargeMoMo: async () => { providerCalled = true; return { status: true, data: { status: 'pay_offline' } }; },
    };
    await expect(
      initiateAccountantMoMoPayment({
        db: failingDb as any, caller: CALLER, schoolId: SID, studentId: 'stu_1', recordId: 'bill_1',
        amountGhs: 500, phone: '0241234567', provider: 'mtn', parentConsented: true, adapter,
      }),
    ).rejects.toThrow(/Simulated Firestore write failure/);
    expect(providerCalled).toBe(false);
  });

  it('marks request uncertain + unposted on provider network error, blocks duplicate prompts, and recovers automatically when paid', async () => {
    await seedSchool();
    let capturedRef = '';
    const failingAdapter: PaystackApiAdapter = {
      ...okAdapter(),
      chargeMoMo: async (_sk, body) => {
        capturedRef = body.reference;
        throw new Error('ETIMEDOUT: socket hang up');
      },
    };

    await expect(
      initiateAccountantMoMoPayment({
        db: db as any, caller: CALLER, schoolId: SID, studentId: 'stu_1', recordId: 'bill_1',
        amountGhs: 500, phone: '0241234567', provider: 'mtn', parentConsented: true, adapter: failingAdapter,
      }),
    ).rejects.toThrow(/uncertain/i);

    const doc = (await db.collection('paymentRequests').doc(capturedRef).get()).data()!;
    expect(doc.providerStatus).toBe('uncertain');
    expect(doc.postingStatus).toBe('unposted');

    // PAY-006 blocks overlapping prompt while still pending at Paystack
    const pendingVerifyAdapter: PaystackApiAdapter = {
      ...okAdapter(),
      verifyTransaction: async () => ({ status: true, data: { status: 'pending' } }),
    };
    await expect(
      initiateAccountantMoMoPayment({
        db: db as any, caller: CALLER, schoolId: SID, studentId: 'stu_1', recordId: 'bill_1',
        amountGhs: 500, phone: '0241234567', provider: 'mtn', parentConsented: true, adapter: pendingVerifyAdapter,
      }),
    ).rejects.toThrow(/pending or uncertain/i);

    // Recovery verifies & posts automatically once Paystack reports success
    const paidAdapter: PaystackApiAdapter = {
      ...okAdapter(),
      verifyTransaction: async (_sk, ref) => ({
        status: true,
        data: {
          reference: ref,
          status: 'success',
          amount: 50000,
          fees: 975,
          currency: 'GHS',
          channel: 'mobile_money',
          paid_at: '2026-12-13T12:00:00.000Z',
          metadata: { schoolId: SID, studentId: 'stu_1', recordId: 'bill_1' },
        },
      }),
    };
    const verified = await verifyAndPostPaystackReference({
      db: db as any, schoolId: SID, reference: capturedRef, source: 'background_recovery', adapter: paidAdapter,
    });
    expect(verified.providerStatus).toBe('success');
    expect(verified.postingStatus).toBe('posted');
    expect((await db.collection('financialRecords').doc('bill_1').get()).data()?.amountPaid).toBe(500);
  });

  it('marks definitive provider rejection as failed + not_applicable (preserving PAY-F07)', async () => {
    await seedSchool();
    let capturedRef = '';
    const rejectAdapter: PaystackApiAdapter = {
      ...okAdapter(),
      chargeMoMo: async (_sk, body) => {
        capturedRef = body.reference;
        return { status: false, message: 'Invalid phone number' };
      },
    };
    await expect(
      initiateAccountantMoMoPayment({
        db: db as any, caller: CALLER, schoolId: SID, studentId: 'stu_1', recordId: 'bill_1',
        amountGhs: 500, phone: '0241234567', provider: 'mtn', parentConsented: true, adapter: rejectAdapter,
      }),
    ).rejects.toThrow(/Invalid phone number/);
    const doc = (await db.collection('paymentRequests').doc(capturedRef).get()).data()!;
    expect(doc.providerStatus).toBe('failed');
    expect(doc.postingStatus).toBe('not_applicable');
  });
});

describe('audit PAY-V05: historical Paystack receipts in Director oversight', () => {
  it('merges legacy Paystack receipts read-only, deduplicates, enforces school isolation, and never fabricates missing fees or pollutes T+1 forecast', async () => {
    const {
      mergeHistoricalPaystackPayments,
      buildCollectionReportRows,
      computeDailyCollectionSummary,
      computeExpectedSettlementForecast,
      exportPaystackReportCsv,
    } = await import('../paystack-settlement-service');

    const activeRequests = [
      {
        reference: 'GAMMOMO_NEW_1',
        schoolId: SID,
        studentId: 'stu_1',
        studentName: 'Ama Mensah',
        receiptId: 'ONLINE-GAMMOMO_NEW_1',
        channel: 'mobile_money',
        sourceChannel: 'accountant_momo',
        provider: 'mtn',
        feePolicy: 'school_borne' as const,
        principalPesewas: 50000,
        grossChargePesewas: 50000,
        paystackFeePesewas: 975,
        studentCreditPesewas: 50000,
        expectedNetSettlementPesewas: 49025,
        providerStatus: 'success',
        postingStatus: 'posted',
        settlementStatus: 'pending_settlement',
        paidAt: '2026-12-13T10:00:00.000Z',
      },
    ];

    const rawLegacyPayments = [
      // Duplicate of active request (must be deduplicated!)
      {
        id: 'ONLINE-GAMMOMO_NEW_1',
        recordId: 'bill_1',
        data: {
          id: 'ONLINE-GAMMOMO_NEW_1',
          schoolId: SID,
          studentId: 'stu_1',
          amount: 500,
          method: 'Paystack MoMo',
          reference: 'GAMMOMO_NEW_1',
          paidAt: '2026-12-13T10:00:00.000Z',
        },
      },
      // Genuine historical Paystack receipt WITHOUT fee metadata
      {
        id: 'ONLINE-LEGACY_2025_001',
        recordId: 'bill_old_1',
        data: {
          id: 'ONLINE-LEGACY_2025_001',
          schoolId: SID,
          studentId: 'stu_2',
          studentName: 'Kofi Owusu',
          amount: 350,
          method: 'Paystack Online',
          reference: 'LEGACY_2025_001',
          paidAt: '2026-10-15T09:30:00.000Z',
        },
      },
      // Manual Cash payment (must be excluded!)
      {
        id: 'CASH-100',
        recordId: 'bill_cash',
        data: { id: 'CASH-100', schoolId: SID, studentId: 'stu_3', amount: 200, method: 'Cash', paidAt: '2026-12-13T11:00:00.000Z' },
      },
      // Cross-school Paystack receipt (must be excluded!)
      {
        id: 'ONLINE-OTHER_SCH',
        recordId: 'bill_other',
        data: { id: 'ONLINE-OTHER_SCH', schoolId: 'other-school', studentId: 'stu_9', amount: 900, method: 'Paystack Online', paidAt: '2026-11-01T08:00:00.000Z' },
      },
    ];

    const merged = mergeHistoricalPaystackPayments(activeRequests, rawLegacyPayments, SID);
    expect(merged).toHaveLength(2);
    const legacy = merged.find((r) => r.reference === 'LEGACY_2025_001')!;
    expect(legacy.isHistoricalLegacy).toBe(true);
    expect(legacy.feeDataAvailable).toBe(false);
    expect(legacy.settlementStatus).toBe('historical_unverified');

    const rows = buildCollectionReportRows(merged, {}, {});
    expect(rows).toHaveLength(2);
    const legacyRow = rows.find((r) => r.reference === 'LEGACY_2025_001')!;
    expect(legacyRow.channelLabel).toBe('Historical Paystack (Legacy)');
    expect(legacyRow.actualProcessingChargeDisplay).toBe('Unavailable (Historical)');
    expect(legacyRow.expectedNetSettlementDisplay).toBe('Unverified (Historical)');

    // Date filter works on historical receipts
    const octOnly = buildCollectionReportRows(merged, { collectionDateFrom: '2026-10-01', collectionDateTo: '2026-10-31' }, {});
    expect(octOnly).toHaveLength(1);
    expect(octOnly[0].reference).toBe('LEGACY_2025_001');

    // Summary includes historical principal without fabricating fees or inflating active expected settlement
    const summary = computeDailyCollectionSummary(merged, []);
    expect(summary.successfulCount).toBe(2);
    expect(summary.historicalLegacyCount).toBe(1);
    expect(summary.historicalLegacyPrincipalGhs).toBe(350);
    expect(summary.historicalLegacyMissingFeeCount).toBe(1);
    expect(summary.totalPrincipalGhs).toBe(850);
    expect(summary.expectedNetSettlementGhs).toBe(490.25); // ONLY active request!

    // T+1 forecast excludes historical receipts (zero overdue pollution!)
    const forecast = computeExpectedSettlementForecast(merged, '2026-12-13', {});
    expect(forecast).toHaveLength(1);
    expect(forecast[0].references).toEqual(['GAMMOMO_NEW_1']);

    // CSV explicitly marks missing historical fee/net instead of fabricating 0.00
    const csv = exportPaystackReportCsv(rows);
    expect(csv).toContain('Unavailable (Historical)');
    expect(csv).toContain('Unverified (Historical)');
  });
});

describe('audit PAY-F11: bounded resolution of never-dispatched / reference-not-found requests', () => {
  const notFoundAdapter = (): PaystackApiAdapter => ({
    ...okAdapter(),
    verifyTransaction: async () => ({ status: false, code: 'transaction_not_found', message: 'Transaction reference not found.' }),
  });

  it('keeps a FRESH not-found request uncertain and still blocks duplicate prompts (never closes on a single early not-found)', async () => {
    await seedSchool();
    const futureExpiry = new Date(Date.now() + 25 * 60 * 1000).toISOString();
    await db.collection('paymentRequests').doc('GAMMOMO_FRESH_NF').set({
      reference: 'GAMMOMO_FRESH_NF',
      schoolId: SID,
      studentId: 'stu_1',
      providerStatus: 'initiated',
      postingStatus: 'unposted',
      expiresAt: futureExpiry,
      createdAt: new Date().toISOString(),
    });

    await expect(
      initiateAccountantMoMoPayment({
        db: db as any, caller: CALLER, schoolId: SID, studentId: 'stu_1', recordId: 'bill_1',
        amountGhs: 500, phone: '0241234567', provider: 'mtn', parentConsented: true, adapter: notFoundAdapter(),
      }),
    ).rejects.toThrow(/pending or uncertain/i);

    const freshDoc = (await db.collection('paymentRequests').doc('GAMMOMO_FRESH_NF').get()).data()!;
    expect(freshDoc.providerStatus).toBe('uncertain');
    expect(freshDoc.postingStatus).toBe('unposted');
  });

  it('closes a 6-hour-old expired not-found request as expired/not_applicable and unblocks legitimate new Accountant MoMo initiation', async () => {
    await seedSchool();
    const sixHoursAgo = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString();
    const expiredFiveHoursAgo = new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString();
    await db.collection('paymentRequests').doc('GAMMOMO_STALE_NF').set({
      reference: 'GAMMOMO_STALE_NF',
      schoolId: SID,
      studentId: 'stu_1',
      providerStatus: 'initiated',
      postingStatus: 'unposted',
      expiresAt: expiredFiveHoursAgo,
      createdAt: sixHoursAgo,
    });

    const next = await initiateAccountantMoMoPayment({
      db: db as any, caller: CALLER, schoolId: SID, studentId: 'stu_1', recordId: 'bill_1',
      amountGhs: 500, phone: '0241234567', provider: 'mtn', parentConsented: true, adapter: notFoundAdapter(),
    });
    expect(next.providerStatus).toBe('awaiting_authorisation');
    expect(next.reference).not.toBe('GAMMOMO_STALE_NF');

    const staleAfter = (await db.collection('paymentRequests').doc('GAMMOMO_STALE_NF').get()).data()!;
    expect(staleAfter.providerStatus).toBe('expired');
    expect(staleAfter.postingStatus).toBe('not_applicable');
    expect(staleAfter.expiredReason).toBe('provider_reference_not_found_past_grace');

    const newDoc = (await db.collection('paymentRequests').doc(next.reference).get()).data()!;
    expect(newDoc.supersedesRequestId).toBe('GAMMOMO_STALE_NF');
  });

  it('recovery verify closes expired not-found requests while still posting if Paystack reports success', async () => {
    await seedSchool();
    const expiredAgo = new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString();
    await db.collection('paymentRequests').doc('GAMMOMO_SWEEP_NF').set({
      reference: 'GAMMOMO_SWEEP_NF',
      schoolId: SID,
      studentId: 'stu_1',
      providerStatus: 'uncertain',
      postingStatus: 'unposted',
      expiresAt: expiredAgo,
    });

    const out = await verifyAndPostPaystackReference({
      db: db as any, schoolId: SID, reference: 'GAMMOMO_SWEEP_NF', source: 'background_recovery', adapter: notFoundAdapter(),
    });
    expect(out.providerStatus).toBe('expired');
    expect(out.postingStatus).toBe('not_applicable');
  });
});

describe('audit PAY-F13 & PAY-F14: reversed historical receipts and reliable Paystack provenance', () => {
  it('PAY-F13: excludes reversed historical receipts from net active collections and tracks them as accounting reversals (not provider refunds)', async () => {
    const {
      mergeHistoricalPaystackPayments,
      buildCollectionReportRows,
      computeDailyCollectionSummary,
      computeExpectedSettlementForecast,
    } = await import('../paystack-settlement-service');

    const rawLegacy = [
      {
        id: 'ONLINE-HIST_OK',
        recordId: 'bill_1',
        data: { id: 'ONLINE-HIST_OK', schoolId: SID, studentId: 'stu_1', amount: 400, method: 'Paystack Online', status: 'Completed', paidAt: '2026-10-10T10:00:00.000Z' },
      },
      {
        id: 'ONLINE-HIST_REV',
        recordId: 'bill_2',
        data: { id: 'ONLINE-HIST_REV', schoolId: SID, studentId: 'stu_2', amount: 250, method: 'Paystack Online', status: 'Reversed', reversedAt: '2026-10-11T09:00:00.000Z', paidAt: '2026-10-10T11:00:00.000Z' },
      },
      {
        id: 'ONLINE-HIST_REV-REV',
        recordId: 'bill_2',
        data: { id: 'ONLINE-HIST_REV-REV', schoolId: SID, studentId: 'stu_2', amount: -250, isReversal: true, reversedReceiptId: 'ONLINE-HIST_REV', paidAt: '2026-10-11T09:00:00.000Z' },
      },
    ];

    const merged = mergeHistoricalPaystackPayments([], rawLegacy, SID);
    const summary = computeDailyCollectionSummary(merged, []);
    expect(summary.successfulCount).toBe(1);
    expect(summary.totalPrincipalGhs).toBe(400);
    expect(summary.historicalLegacyCount).toBe(1);
    expect(summary.historicalLegacyPrincipalGhs).toBe(400);
    expect(summary.historicalReversedCount).toBe(1);
    expect(summary.historicalReversedPrincipalGhs).toBe(250);
    expect(summary.unpostedExceptionCount).toBe(0);

    const rows = buildCollectionReportRows(merged, {}, {});
    const revRow = rows.find((r) => r.reference === 'HIST_REV')!;
    expect(revRow.isAccountingReversed).toBe(true);
    expect(revRow.postingStatus).toBe('reversed');
    expect(revRow.settlementStatus).toBe('historical_reversed');
    expect(revRow.refundAdjustmentGhs).toBe(0); // Accounting reversal, NOT provider refund!

    expect(computeExpectedSettlementForecast(merged, '2026-12-13', {})).toHaveLength(0);
  });

  it('PAY-F14: does NOT classify a manual Cash/Cheque receipt as Paystack merely because its note mentions Paystack', async () => {
    const { mergeHistoricalPaystackPayments } = await import('../paystack-settlement-service');

    const rawLegacy = [
      {
        id: 'RCPT-MANUAL-1',
        recordId: 'bill_m1',
        data: {
          id: 'RCPT-MANUAL-1',
          schoolId: SID,
          studentId: 'stu_1',
          amount: 500,
          method: 'Cash',
          tillId: 'till-cash-1',
          notes: 'Parent paid cash at desk because Paystack network failed',
          paidAt: '2026-11-05T09:00:00.000Z',
        },
      },
      {
        id: 'RCPT-MANUAL-2',
        recordId: 'bill_m2',
        data: {
          id: 'RCPT-MANUAL-2',
          schoolId: SID,
          studentId: 'stu_2',
          amount: 300,
          method: 'Bank Transfer',
          notes: 'Direct transfer, not Paystack',
          paidAt: '2026-11-05T10:00:00.000Z',
        },
      },
      {
        id: 'ONLINE-GENUINE-1',
        recordId: 'bill_g1',
        data: {
          id: 'ONLINE-GENUINE-1',
          schoolId: SID,
          studentId: 'stu_3',
          amount: 450,
          method: 'Paystack Online',
          paidAt: '2026-11-05T11:00:00.000Z',
        },
      },
    ];

    const merged = mergeHistoricalPaystackPayments([], rawLegacy, SID);
    expect(merged).toHaveLength(1);
    expect(merged[0].reference).toBe('GENUINE-1');
  });
});

describe('Seamless Paystack Customer Verification Window (MTN/AT OTP, direct handset, Telecel, cancellation & posting)', () => {
  it('MTN MoMo returning send_otp seamlessly closes initial charge doc, pre-writes GAMCHK_ checkout, returns Paystack authorizationUrl/accessCode, and posts once on verification', async () => {
    await seedSchool();
    let seenCheckoutBeforeInit: any = null;
    const otpAdapter: PaystackApiAdapter = {
      ...okAdapter(),
      chargeMoMo: async () => ({ status: true, data: { status: 'send_otp', display_text: 'Please send OTP' } }),
      initializeTransaction: async (_sk, body) => {
        const snap = await db.collection('paymentRequests').doc(body.reference).get();
        seenCheckoutBeforeInit = snap.exists ? snap.data() : null;
        return {
          status: true,
          data: {
            authorization_url: `https://checkout.paystack.com/${body.reference}`,
            access_code: `AC_${body.reference}`,
          },
        };
      },
      verifyTransaction: async (_sk, ref) => ({
        status: true,
        data: {
          reference: ref,
          status: 'success',
          amount: 50000,
          fees: 975,
          currency: 'GHS',
          channel: 'mobile_money',
          paid_at: '2026-12-13T21:00:00.000Z',
          metadata: { schoolId: SID, studentId: 'stu_1', recordId: 'bill_1' },
        },
      }),
    };

    const r = await initiateAccountantMoMoPayment({
      db: db as any, caller: CALLER, schoolId: SID, studentId: 'stu_1', recordId: 'bill_1',
      amountGhs: 500, phone: '0241234567', provider: 'mtn', parentConsented: true, adapter: otpAdapter,
    });

    expect(r.reference).toMatch(/^GAMCHK_/);
    expect(r.providerStatus).toBe('requires_private_checkout');
    expect(r.customerVerificationRequired).toBe(true);
    expect(r.authorizationUrl).toBe(`https://checkout.paystack.com/${r.reference}`);
    expect(r.accessCode).toBe(`AC_${r.reference}`);
    // Durable pre-write verified BEFORE initializeTransaction was called (PAY-F09)
    expect(seenCheckoutBeforeInit).not.toBeNull();
    expect(seenCheckoutBeforeInit.providerStatus).toBe('initiated');
    expect(seenCheckoutBeforeInit.postingStatus).toBe('unposted');

    // Initial GAMMOMO_ doc was closed cleanly so it never blocks PAY-006 or crowds recovery
    const allReqs = (await db.collection('paymentRequests').get()).docs.map((d: any) => d.data());
    const initialDoc = allReqs.find((d: any) => String(d.reference).startsWith('GAMMOMO_'));
    expect(initialDoc.providerStatus).toBe('failed');
    expect(initialDoc.postingStatus).toBe('not_applicable');

    // Verify & post after customer completes Paystack window
    const verified = await verifyAndPostPaystackReference({
      db: db as any, schoolId: SID, reference: r.reference, source: 'verify_api', adapter: otpAdapter,
    });
    expect(verified.providerStatus).toBe('success');
    expect(verified.postingStatus).toBe('posted');
    expect(verified.postResult?.studentCreditAmount).toBe(500);
    expect((await db.collection('financialRecords').doc('bill_1').get()).data()?.amountPaid).toBe(500);

    // Second verify is idempotent (exactly-once posting)
    const second = await verifyAndPostPaystackReference({
      db: db as any, schoolId: SID, reference: r.reference, source: 'verify_api', adapter: otpAdapter,
    });
    expect(second.postResult?.alreadyProcessed).toBe(true);
    expect((await db.collection('financialRecords').doc('bill_1').get()).data()?.amountPaid).toBe(500);

    // Director Collections still categorizes GAMCHK_ as accountant_momo
    const { normalizeChannelCategory } = await import('../paystack-settlement-service');
    expect(normalizeChannelCategory({ reference: r.reference, schoolId: SID, studentId: 'stu_1', providerStatus: 'success', postingStatus: 'posted' })).toBe('accountant_momo');
  });

  it('AT Money direct handset approval (pay_offline) stays on direct awaiting_authorisation without hosted checkout', async () => {
    await seedSchool();
    let initCalled = false;
    const directAdapter: PaystackApiAdapter = {
      ...okAdapter(),
      chargeMoMo: async () => ({ status: true, data: { status: 'pay_offline', display_text: 'Approve on ATMoney phone' } }),
      initializeTransaction: async () => { initCalled = true; return { status: true, data: {} }; },
    };

    const r = await initiateAccountantMoMoPayment({
      db: db as any, caller: CALLER, schoolId: SID, studentId: 'stu_1', recordId: 'bill_1',
      amountGhs: 300, phone: '0271234567', provider: 'atl', parentConsented: true, adapter: directAdapter,
    });
    expect(r.providerStatus).toBe('awaiting_authorisation');
    expect(r.reference).toMatch(/^GAMMOMO_/);
    expect(initCalled).toBe(false);
  });

  it('Telecel Cash routes straight to Paystack Hosted Checkout with authorizationUrl and accessCode (zero Charge API call)', async () => {
    await seedSchool();
    let chargeCalled = false;
    const vodAdapter: PaystackApiAdapter = {
      ...okAdapter(),
      chargeMoMo: async () => { chargeCalled = true; return {}; },
      initializeTransaction: async (_sk, body) => ({
        status: true,
        data: { authorization_url: `https://checkout.paystack.com/${body.reference}`, access_code: 'AC_VOD_1' },
      }),
    };

    const r = await initiateAccountantMoMoPayment({
      db: db as any, caller: CALLER, schoolId: SID, studentId: 'stu_1', recordId: 'bill_1',
      amountGhs: 250, phone: '0201234567', provider: 'vod', parentConsented: true, adapter: vodAdapter,
    });
    expect(chargeCalled).toBe(false);
    expect(r.providerStatus).toBe('requires_private_checkout');
    expect(r.authorizationUrl).toContain('checkout.paystack.com');
    expect(r.accessCode).toBe('AC_VOD_1');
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