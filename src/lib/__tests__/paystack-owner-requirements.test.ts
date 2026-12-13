import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  computePaystackChargeBreakdown,
  toPesewas,
  fromPesewas,
} from '@/lib/paystack-posting-service';
import {
  computeExpectedSettlementDate,
  computeDailyCollectionSummary,
  computeExpectedSettlementForecast,
  computeMorningSettlementSummary,
  buildCollectionReportRows,
  evaluateSettlementReconciliation,
  exportPaystackReportCsv,
  normalizeCollectionFinancials,
  type PaystackCollectionRecord,
  type PaystackSettlementBatchDoc,
} from '@/lib/paystack-settlement-service';

// In-memory Firestore mock for testing policy governance & settlement confirmation routes
function createMockAdminDb(initial: Record<string, Record<string, any>> = {}) {
  const store = new Map<string, Record<string, any>>();
  for (const [k, v] of Object.entries(initial)) store.set(k, { ...v });

  const makeDocRef = (col: string, id: string) => ({
    id,
    path: `${col}/${id}`,
    get: async () => {
      const d = store.get(`${col}/${id}`);
      return { exists: !!d, id, data: () => (d ? { ...d } : undefined) };
    },
    set: async (data: Record<string, any>, opts?: { merge?: boolean }) => {
      const prev = opts?.merge ? store.get(`${col}/${id}`) || {} : {};
      const next = { ...prev };
      for (const [k, v] of Object.entries(data)) {
        if (v && typeof v === 'object' && (typeof (v as any).operand === 'number' || typeof (v as any)._operand === 'number')) {
          const op = typeof (v as any).operand === 'number' ? (v as any).operand : (v as any)._operand;
          next[k] = Number(next[k] || 0) + op;
        } else {
          next[k] = v;
        }
      }
      store.set(`${col}/${id}`, next);
    },
  });

  let autoId = 1;
  const db: any = {
    _store: store,
    collection: (col: string) => ({
      doc: (id?: string) => makeDocRef(col, id || `auto_${autoId++}`),
    }),
    batch: () => {
      const ops: Array<() => Promise<void>> = [];
      return {
        set: (ref: any, data: any, opts?: any) => ops.push(() => ref.set(data, opts)),
        commit: async () => {
          for (const op of ops) await op();
        },
      };
    },
    runTransaction: async (fn: (tx: any) => Promise<any>) => {
      const tx = {
        get: (ref: any) => ref.get(),
        set: (ref: any, data: any, opts?: any) => {
          void ref.set(data, opts);
        },
      };
      return fn(tx);
    },
  };
  return db;
}

const mockCallerState: { caller: any } = {
  caller: { uid: 'dir-1', name: 'Director Mensah', role: 'Director', isApprover: true },
};
let mockDbInstance: any = createMockAdminDb();

vi.mock('@/lib/firebaseAdmin', () => ({
  getAdminDb: () => mockDbInstance,
}));

vi.mock('@/lib/finance-guard', () => ({
  requireFinanceStaff: async (_req: Request, schoolId: string) => {
    if (!schoolId) throw new Error('Missing schoolId');
    return mockCallerState.caller;
  },
}));

describe('GAM EDU Owner Requirements — Paystack Charges, Collections & Settlement Oversight (17 Scenarios)', () => {
  beforeEach(() => {
    mockDbInstance = createMockAdminDb();
    mockCallerState.caller = { uid: 'dir-1', name: 'Director Mensah', role: 'Director', isApprover: true };
  });

  it('Scenario 1 & 2: School-borne vs Parent-borne mandatory student account credit invariant (GH₵500 principal / GH₵10 charge)', () => {
    // Scenario A — School bears GH₵10 (2% illustrative merchant pricing)
    const schoolBorne = computePaystackChargeBreakdown({
      principalPesewas: toPesewas(500),
      feePolicy: 'school_borne',
      configuredFeeRatePercent: 2.0,
    });
    expect(fromPesewas(schoolBorne.grossChargePesewas)).toBe(500);
    expect(fromPesewas(schoolBorne.studentCreditPesewas)).toBe(500);
    expect(fromPesewas(schoolBorne.disclosedParentFeePesewas)).toBe(0);

    const normSchool = normalizeCollectionFinancials({
      reference: 'GAMMOMO_SCH_1',
      schoolId: 'school-A',
      studentId: 'stu-1',
      feePolicy: 'school_borne',
      principalPesewas: toPesewas(500),
      grossChargePesewas: toPesewas(500),
      paystackFeePesewas: toPesewas(10),
      providerStatus: 'success',
      postingStatus: 'posted',
    });
    expect(fromPesewas(normSchool.studentCreditPesewas)).toBe(500);
    expect(fromPesewas(normSchool.expectedNetSettlementPesewas)).toBe(490);
    expect(fromPesewas(normSchool.schoolBorneChargePesewas)).toBe(10);
    expect(fromPesewas(normSchool.parentFundedChargePesewas)).toBe(0);

    // Scenario B — Parent bears Paystack 2.0% fee (PAY-F03 exact gross-up: 510.20 - 2% = 500.00 net)
    const parentBorne = computePaystackChargeBreakdown({
      principalPesewas: toPesewas(500),
      feePolicy: 'parent_borne',
      configuredFeeRatePercent: 2.0,
    });
    expect(fromPesewas(parentBorne.grossChargePesewas)).toBe(510.2);
    expect(fromPesewas(parentBorne.studentCreditPesewas)).toBe(500);
    expect(fromPesewas(parentBorne.disclosedParentFeePesewas)).toBe(10.2);
    expect(fromPesewas(parentBorne.expectedSchoolNetPesewas)).toBe(500);

    const normParent = normalizeCollectionFinancials({
      reference: 'GAMMOMO_PAR_1',
      schoolId: 'school-A',
      studentId: 'stu-1',
      feePolicy: 'parent_borne',
      principalPesewas: toPesewas(500),
      grossChargePesewas: toPesewas(510),
      paystackFeePesewas: toPesewas(10),
      providerStatus: 'success',
      postingStatus: 'posted',
    });
    expect(fromPesewas(normParent.studentCreditPesewas)).toBe(500);
    expect(fromPesewas(normParent.expectedNetSettlementPesewas)).toBe(500);
    expect(fromPesewas(normParent.schoolBorneChargePesewas)).toBe(0);
    expect(fromPesewas(normParent.parentFundedChargePesewas)).toBe(10);
  });

  it('Scenario 3 & 7: Prevents duplicate fee charging when Paystack already charges customer & respects merchant-specific pricing', () => {
    const noDoubleCharge = computePaystackChargeBreakdown({
      principalPesewas: toPesewas(500),
      feePolicy: 'parent_borne',
      configuredFeeRatePercent: 1.95,
      paystackAlreadyChargesCustomer: true,
    });
    expect(fromPesewas(noDoubleCharge.disclosedParentFeePesewas)).toBe(0);
    expect(fromPesewas(noDoubleCharge.grossChargePesewas)).toBe(500);
    expect(fromPesewas(noDoubleCharge.studentCreditPesewas)).toBe(500);

    // Custom merchant-specific rate (1.50%) — exact gross-up: 1015.23 - round(1015.23 * 1.5%) = 1000.00 net
    const customMerchant = computePaystackChargeBreakdown({
      principalPesewas: toPesewas(1000),
      feePolicy: 'parent_borne',
      configuredFeeRatePercent: 1.5,
    });
    expect(fromPesewas(customMerchant.disclosedParentFeePesewas)).toBe(15.23);
    expect(fromPesewas(customMerchant.grossChargePesewas)).toBe(1015.23);
    expect(fromPesewas(customMerchant.studentCreditPesewas)).toBe(1000);
    expect(fromPesewas(customMerchant.expectedSchoolNetPesewas)).toBe(1000);
  });

  it('Scenario 8 & 9: Policy changes are Director/Admin-only, logged in auditLogs, and preserve historical transactions', async () => {
    const { POST: updatePolicy } = await import('@/app/api/finance/paystack/policy/route');

    // Accountant MUST be rejected (403)
    mockCallerState.caller = { uid: 'acc-1', name: 'Mavis Cashier', role: 'Accountant', isApprover: false };
    const accRes = await updatePolicy(
      new Request('http://localhost/api/finance/paystack/policy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ schoolId: 'school-A', paystackFeePolicy: 'parent_borne', paystackFeeRatePercent: 1.95 }),
      }),
    );
    expect(accRes.status).toBe(403);

    // Director succeeds (200) and writes immutable auditLogs entry
    mockCallerState.caller = { uid: 'dir-1', name: 'Director Mensah', role: 'Director', isApprover: true };
    const dirRes = await updatePolicy(
      new Request('http://localhost/api/finance/paystack/policy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ schoolId: 'school-A', paystackFeePolicy: 'parent_borne', paystackFeeRatePercent: 1.95 }),
      }),
    );
    expect(dirRes.status).toBe(200);
    const body = await dirRes.json();
    expect(body.ok).toBe(true);
    expect(body.auditLogId).toBeTruthy();

    const auditEntry = mockDbInstance._store.get(`auditLogs/${body.auditLogId}`);
    expect(auditEntry?.action).toBe('PAYSTACK_CHARGE_POLICY_UPDATED');
    expect(auditEntry?.previous?.paystackFeePolicy).toBe('school_borne');
    expect(auditEntry?.next?.paystackFeePolicy).toBe('parent_borne');

    // Historical transaction retains its original `school_borne` policy alongside a new `parent_borne` transaction
    const historicalTx: PaystackCollectionRecord = {
      reference: 'GAMMOMO_HIST_1',
      schoolId: 'school-A',
      studentId: 'stu-1',
      feePolicy: 'school_borne',
      principalPesewas: toPesewas(500),
      grossChargePesewas: toPesewas(500),
      paystackFeePesewas: toPesewas(9.75),
      providerStatus: 'success',
      postingStatus: 'posted',
    };
    const newTx: PaystackCollectionRecord = {
      reference: 'GAMMOMO_NEW_2',
      schoolId: 'school-A',
      studentId: 'stu-2',
      feePolicy: 'parent_borne',
      principalPesewas: toPesewas(500),
      grossChargePesewas: toPesewas(509.75),
      paystackFeePesewas: toPesewas(9.75),
      providerStatus: 'success',
      postingStatus: 'posted',
    };
    const summary = computeDailyCollectionSummary([historicalTx, newTx]);
    expect(summary.totalPrincipalGhs).toBe(1000);
    expect(summary.chargesBorneBySchoolGhs).toBe(9.75);
    expect(summary.chargesBorneByParentsGhs).toBe(9.75);
    expect(summary.expectedNetSettlementGhs).toBe(990.25);
  });

  it('Scenario 4, 5, 6, 11 & 12: Excludes pending/failed, isolates unposted exceptions, supports multi-channel & MoMo filtering + CSV export', () => {
    const records: PaystackCollectionRecord[] = [
      {
        reference: 'GAMMOMO_PARTIAL_1',
        schoolId: 'school-A',
        studentId: 'stu-1',
        studentName: 'Ama Boateng',
        sourceChannel: 'accountant_momo',
        provider: 'mtn',
        initiatedByUid: 'acc-1',
        initiatedByName: 'Mavis',
        parentPhone: '0241234567',
        feePolicy: 'school_borne',
        principalPesewas: toPesewas(200),
        grossChargePesewas: toPesewas(200),
        paystackFeePesewas: toPesewas(3.9),
        providerStatus: 'success',
        postingStatus: 'posted',
        settlementStatus: 'pending_settlement',
        paidAt: '2026-12-10T09:00:00.000Z',
      },
      {
        reference: 'GAMPAR_FULL_2',
        schoolId: 'school-A',
        studentId: 'stu-1',
        studentName: 'Ama Boateng',
        sourceChannel: 'parent_portal',
        provider: 'card',
        channel: 'card',
        feePolicy: 'parent_borne',
        principalPesewas: toPesewas(300),
        grossChargePesewas: toPesewas(305.85),
        paystackFeePesewas: toPesewas(5.85),
        providerStatus: 'success',
        postingStatus: 'posted',
        settlementStatus: 'pending_settlement',
        paidAt: '2026-12-10T10:30:00.000Z',
      },
      {
        reference: 'GAMLNK_OVERPAY_3',
        schoolId: 'school-A',
        studentId: 'stu-2',
        studentName: 'Kwame Nkrumah Jr',
        sourceChannel: 'payment_link',
        provider: 'vod',
        feePolicy: 'school_borne',
        principalPesewas: toPesewas(600),
        grossChargePesewas: toPesewas(600),
        paystackFeePesewas: toPesewas(11.7),
        providerStatus: 'success',
        postingStatus: 'posted',
        settlementStatus: 'pending_settlement',
        paidAt: '2026-12-10T11:00:00.000Z',
      },
      // Operational exception: succeeded at Paystack, internally unposted
      {
        reference: 'GAMMOMO_UNPOSTED_4',
        schoolId: 'school-A',
        studentId: 'stu-3',
        sourceChannel: 'accountant_momo',
        provider: 'atl',
        principalPesewas: toPesewas(400),
        grossChargePesewas: toPesewas(400),
        paystackFeePesewas: toPesewas(7.8),
        providerStatus: 'success',
        postingStatus: 'posting_failed',
        paidAt: '2026-12-10T12:00:00.000Z',
      },
      // Pending and failed requests — MUST NOT enter successful totals
      {
        reference: 'GAMMOMO_PENDING_5',
        schoolId: 'school-A',
        studentId: 'stu-4',
        principalPesewas: toPesewas(500),
        grossChargePesewas: toPesewas(500),
        providerStatus: 'awaiting_authorisation',
        postingStatus: 'unposted',
        createdAt: '2026-12-10T12:15:00.000Z',
      },
      {
        reference: 'GAMMOMO_FAILED_6',
        schoolId: 'school-A',
        studentId: 'stu-5',
        principalPesewas: toPesewas(500),
        grossChargePesewas: toPesewas(500),
        providerStatus: 'failed',
        postingStatus: 'unposted',
        createdAt: '2026-12-10T12:20:00.000Z',
      },
    ];

    const summary = computeDailyCollectionSummary(records);
    expect(summary.successfulCount).toBe(3);
    expect(summary.unpostedExceptionCount).toBe(1);
    expect(summary.unpostedExceptionGrossGhs).toBe(400);
    expect(summary.totalPrincipalGhs).toBe(1100);
    expect(summary.totalGrossPaidGhs).toBe(1105.85);
    expect(summary.totalProcessingChargesGhs).toBe(21.45);
    expect(summary.chargesBorneBySchoolGhs).toBe(15.6);
    expect(summary.chargesBorneByParentsGhs).toBe(5.85);
    expect(summary.expectedNetSettlementGhs).toBe(1084.4);

    // Mobile Money filter excludes Card payment
    const momoRows = buildCollectionReportRows(records, { mobileMoneyOnly: true });
    expect(momoRows.some((r) => r.reference === 'GAMPAR_FULL_2')).toBe(false);
    expect(momoRows.some((r) => r.reference === 'GAMMOMO_PARTIAL_1')).toBe(true);
    expect(momoRows.some((r) => r.reference === 'GAMLNK_OVERPAY_3')).toBe(true);

    // Masked phone check & CSV export
    const mtnRow = momoRows.find((r) => r.reference === 'GAMMOMO_PARTIAL_1')!;
    expect(mtnRow.maskedPhone).toBe('024***4567');
    const csv = exportPaystackReportCsv(momoRows);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('024***4567');
    expect(csv).not.toContain('0241234567');
  });

  it('Scenario 14 & 15: Weekend, Ghana Public Holidays, Overdue Settlements & Payout Threshold Deferral', () => {
    // Friday 2026-12-11 -> Monday 2026-12-14 (skips Sat/Sun)
    expect(computeExpectedSettlementDate('2026-12-11T10:00:00.000Z')).toBe('2026-12-14');

    // Thursday 2026-04-02 before Good Friday (Apr 3) & Easter Monday (Apr 6) -> Tuesday 2026-04-07
    expect(computeExpectedSettlementDate('2026-04-02T14:00:00.000Z')).toBe('2026-04-07');

    // Thursday 2026-03-05 before Independence Day (Fri Mar 6) -> Monday 2026-03-09
    expect(computeExpectedSettlementDate('2026-03-05T11:00:00.000Z')).toBe('2026-03-09');

    // Payout threshold deferral (threshold GH₵100): Day 1 net GH₵40 rolls into Day 2 net GH₵80 -> GH₵120
    const records: PaystackCollectionRecord[] = [
      {
        reference: 'REF_OVERDUE',
        schoolId: 'school-A',
        studentId: 'stu-1',
        principalPesewas: toPesewas(200),
        grossChargePesewas: toPesewas(200),
        paystackFeePesewas: toPesewas(4),
        providerStatus: 'success',
        postingStatus: 'posted',
        settlementStatus: 'pending_settlement',
        paidAt: '2026-12-08T09:00:00.000Z', // Expected 2026-12-09 (overdue on 2026-12-14)
      },
      {
        reference: 'REF_SMALL_DAY1',
        schoolId: 'school-A',
        studentId: 'stu-2',
        principalPesewas: toPesewas(40),
        grossChargePesewas: toPesewas(40),
        paystackFeePesewas: toPesewas(0),
        providerStatus: 'success',
        postingStatus: 'posted',
        settlementStatus: 'pending_settlement',
        paidAt: '2026-12-10T09:00:00.000Z', // Expected 2026-12-11 (below GH₵100 threshold)
      },
      {
        reference: 'REF_DAY2',
        schoolId: 'school-A',
        studentId: 'stu-3',
        principalPesewas: toPesewas(80),
        grossChargePesewas: toPesewas(80),
        paystackFeePesewas: toPesewas(0),
        providerStatus: 'success',
        postingStatus: 'posted',
        settlementStatus: 'pending_settlement',
        paidAt: '2026-12-11T09:00:00.000Z', // Expected 2026-12-14 (combined 40+80 = 120 >= 100)
      },
    ];

    const forecast = computeExpectedSettlementForecast(records, '2026-12-14', { payoutThresholdGhs: 100 });
    expect(forecast).toHaveLength(2);
    expect(forecast[0].expectedSettlementDate).toBe('2026-12-09');
    expect(forecast[0].isOverdue).toBe(true);
    expect(forecast[0].isEstimatedOnly).toBe(true);

    expect(forecast[1].expectedSettlementDate).toBe('2026-12-14');
    expect(forecast[1].expectedNetProceedsGhs).toBe(120);
    expect(forecast[1].transactionCount).toBe(2);

    const morning = computeMorningSettlementSummary(records, [], '2026-12-14', { payoutThresholdGhs: 100 });
    expect(morning.expectedTodayNetGhs).toBe(120);
    expect(morning.previouslyOverdueNetGhs).toBe(196);
    expect(morning.previouslyOverdueCount).toBe(1);
  });

  it('Scenario 13 & 16: Owner Section 10 Reconciliation (GH₵15,000 / GH₵292.50 -> GH₵14,707.50, GH₵0.00 diff), Variance Exception, Idempotency & Zero Student Mutation', async () => {
    // Exact Owner Section 10 example
    const exactMatch = evaluateSettlementReconciliation({
      expectedGrossPesewas: toPesewas(15000),
      expectedFeesPesewas: toPesewas(292.5),
      actualConfirmedReceiptPesewas: toPesewas(14707.5),
    });
    expect(exactMatch.expectedNetGhs).toBe(14707.5);
    expect(exactMatch.actualConfirmedReceiptGhs).toBe(14707.5);
    expect(exactMatch.reconciliationDifferenceGhs).toBe(0);
    expect(exactMatch.status).toBe('reconciled');

    // Variance example — retained as exception
    const varianceCase = evaluateSettlementReconciliation({
      expectedGrossPesewas: toPesewas(15000),
      expectedFeesPesewas: toPesewas(292.5),
      actualConfirmedReceiptPesewas: toPesewas(14650),
    });
    expect(varianceCase.reconciliationDifferenceGhs).toBe(-57.5);
    expect(varianceCase.status).toBe('reconciliation_exception');

    // Provider-reported settlement alone MUST NOT count as confirmed actual bank receipt
    const providerReportedOnly: PaystackSettlementBatchDoc[] = [
      {
        id: 'school-A_ps_999',
        schoolId: 'school-A',
        settlementDate: '2026-12-14',
        status: 'provider_reported_settled',
        expectedGrossPesewas: toPesewas(15000),
        expectedFeesPesewas: toPesewas(292.5),
        expectedNetPesewas: toPesewas(14707.5),
        providerReportedNetPesewas: toPesewas(14707.5),
        transactionReferences: ['REF_A'],
      },
    ];
    const summaryBeforeBank = computeDailyCollectionSummary(
      [
        {
          reference: 'REF_A',
          schoolId: 'school-A',
          studentId: 'stu-1',
          principalPesewas: toPesewas(15000),
          grossChargePesewas: toPesewas(15000),
          paystackFeePesewas: toPesewas(292.5),
          providerStatus: 'success',
          postingStatus: 'posted',
          settlementStatus: 'provider_reported_settled',
        },
      ],
      providerReportedOnly,
    );
    expect(summaryBeforeBank.confirmedActualSettlementGhs).toBe(0);
    expect(summaryBeforeBank.outstandingSettlementsGhs).toBe(14707.5);

    // Confirm settlement via API route — verify idempotency and ZERO financialRecords mutation
    mockDbInstance = createMockAdminDb({
      'financialRecords/bill-1': { schoolId: 'school-A', studentId: 'stu-1', amountPaid: 15000, balance: 0 },
      'paymentRequests/REF_A': { schoolId: 'school-A', reference: 'REF_A', settlementStatus: 'pending_settlement' },
      'tills/online-school-A': { schoolId: 'school-A', expectedNetSettlementTotal: 14707.5, confirmedSettlementTotal: 0 },
    });

    const { POST: confirmSettlement } = await import('@/app/api/finance/paystack/settlements/confirm/route');
    const payload = {
      schoolId: 'school-A',
      batchId: 'school-A_batch_1',
      settlementDate: '2026-12-14',
      actualBankReceiptDate: '2026-12-14',
      expectedGrossGhs: 15000,
      expectedFeesGhs: 292.5,
      actualConfirmedReceiptGhs: 14707.5,
      bankStatementReference: 'GCB-20261214-001',
      transactionReferences: ['REF_A'],
    };

    const res1 = await confirmSettlement(
      new Request('http://localhost/api/finance/paystack/settlements/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }),
    );
    expect(res1.status).toBe(200);
    const j1 = await res1.json();
    expect(j1.result.status).toBe('reconciled');
    expect(j1.result.reconciliationDifferenceGhs).toBe(0);

    // Replay same confirmation — MUST be idempotent (Online Till confirmedSettlementTotal remains 14707.5, NOT 29415)
    const res2 = await confirmSettlement(
      new Request('http://localhost/api/finance/paystack/settlements/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }),
    );
    expect(res2.status).toBe(200);
    expect(mockDbInstance._store.get('tills/online-school-A')?.confirmedSettlementTotal).toBe(14707.5);
    // Student financial record untouched (zero second credit)
    expect(mockDbInstance._store.get('financialRecords/bill-1')?.amountPaid).toBe(15000);
  });

  it('Scenario 17: School-specific financial isolation blocks cross-school settlement confirmation', async () => {
    mockDbInstance = createMockAdminDb({
      'paystackSettlements/school-B_batch_1': {
        schoolId: 'school-B',
        settlementDate: '2026-12-14',
        status: 'provider_reported_settled',
        expectedGrossPesewas: toPesewas(500),
        expectedFeesPesewas: toPesewas(10),
        expectedNetPesewas: toPesewas(490),
      },
    });
    const { POST: confirmSettlement } = await import('@/app/api/finance/paystack/settlements/confirm/route');
    const res = await confirmSettlement(
      new Request('http://localhost/api/finance/paystack/settlements/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schoolId: 'school-A',
          batchId: 'school-B_batch_1',
          settlementDate: '2026-12-14',
          actualConfirmedReceiptGhs: 490,
          bankStatementReference: 'CROSS-SCHOOL-ATTEMPT',
        }),
      }),
    );
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain('another school');
  });
});
