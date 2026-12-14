import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { AuthError } from '@/lib/admin-guard';
import { requireFinanceStaff } from '@/lib/finance-guard';
import {
  buildCollectionReportRows,
  computeDailyCollectionSummary,
  computeExpectedSettlementForecast,
  computeMorningSettlementSummary,
  mergeHistoricalPaystackPayments,
  type CollectionReportFilters,
  type PaystackCollectionRecord,
  type PaystackSettlementBatchDoc,
  type SchoolSettlementConfig,
} from '@/lib/paystack-settlement-service';

function tsToIso(val: any): string | null {
  if (!val) return null;
  if (typeof val === 'string') return val;
  if (typeof val?.toDate === 'function') return val.toDate().toISOString();
  if (typeof val?._seconds === 'number') return new Date(val._seconds * 1000).toISOString();
  return null;
}

/**
 * Director's Paystack Collections & Settlements Oversight API (Sections 4–8 & 11).
 *
 * Strictly school-scoped (`schoolId`) and restricted to authorised finance/admin personnel.
 * Reuses existing `paymentRequests`, `paystackSettlements`, `tills/online-{schoolId}`, and `schoolSettings`.
 */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const schoolId = String(url.searchParams.get('schoolId') || '').trim();
    const caller = await requireFinanceStaff(req, schoolId);
    const db = getAdminDb();

    let historicalUnavailable = false;
    let historicalWarning: string | null = null;
    let historicalDiagnosticCode: string | null = null;

    const legacyPaymentsPromise =
      typeof (db as any).collectionGroup === 'function'
        ? db
            .collectionGroup('payments')
            .where('schoolId', '==', schoolId)
            .get()
            .catch((histErr: any) => {
              // PAY-F12: Never silently present incomplete historical collections when the query fails.
              historicalUnavailable = true;
              const rawCode = String(histErr?.code || histErr?.name || 'query-error').toLowerCase();
              historicalDiagnosticCode = rawCode.replace(/[^a-z0-9_-]/g, '').slice(0, 48) || 'query-error';
              historicalWarning =
                rawCode.includes('failed-precondition') || String(histErr?.message || '').toLowerCase().includes('index')
                  ? 'Historical legacy Paystack receipts could not be loaded because the required Firestore COLLECTION_GROUP index on payments.schoolId is missing or still building. Figures below reflect active paymentRequests only.'
                  : 'Historical legacy Paystack receipts could not be loaded due to a Firestore query error. Figures below are incomplete and reflect active paymentRequests only.';
              return { docs: [] as any[] };
            })
        : Promise.resolve({ docs: [] as any[] });

    const [settingsSnap, tillSnap, reqSnap, batchSnap, legacyPaySnap] = await Promise.all([
      db.collection('schoolSettings').doc(schoolId).get(),
      db.collection('tills').doc(`online-${schoolId}`).get(),
      db.collection('paymentRequests').where('schoolId', '==', schoolId).get(),
      db.collection('paystackSettlements').where('schoolId', '==', schoolId).get(),
      legacyPaymentsPromise,
    ]);

    const settings = settingsSnap.exists ? (settingsSnap.data() as Record<string, any>) : {};
    const config: SchoolSettlementConfig = {
      settlementDelayWorkingDays: Math.max(1, Math.round(Number(settings.paystackSettlementDelayDays ?? 1))),
      payoutThresholdGhs: Math.max(0, Number(settings.paystackPayoutThresholdGhs ?? 0)),
      additionalHolidays: Array.isArray(settings.paystackAdditionalHolidays)
        ? settings.paystackAdditionalHolidays.map(String)
        : [],
    };

    const requests: PaystackCollectionRecord[] = reqSnap.docs.map((d) => {
      const data = d.data() as Record<string, any>;
      return {
        reference: String(data.reference || d.id),
        schoolId: String(data.schoolId || schoolId),
        studentId: String(data.studentId || ''),
        studentName: String(data.studentName || 'Student'),
        studentAdmissionNumber: String(data.studentAdmissionNumber || ''),
        recordId: data.recordId ?? null,
        receiptId: data.receiptId ?? null,
        channel: data.channel || 'mobile_money',
        sourceChannel: data.sourceChannel || undefined,
        provider: data.provider || undefined,
        initiatedByUid: data.initiatedByUid ?? null,
        initiatedByName: data.initiatedByName ?? null,
        parentPhone: data.parentPhone ?? null,
        parentPhoneMasked: data.parentPhoneMasked ?? null,
        feePolicy: data.feePolicy === 'parent_borne' ? 'parent_borne' : 'school_borne',
        principalPesewas: typeof data.principalPesewas === 'number' ? data.principalPesewas : undefined,
        principalAmountGhs: typeof data.principalAmountGhs === 'number' ? data.principalAmountGhs : undefined,
        grossChargePesewas: typeof data.grossChargePesewas === 'number' ? data.grossChargePesewas : undefined,
        disclosedParentFeePesewas:
          typeof data.disclosedParentFeePesewas === 'number' ? data.disclosedParentFeePesewas : undefined,
        paystackFeePesewas: typeof data.paystackFeePesewas === 'number' ? data.paystackFeePesewas : undefined,
        studentCreditPesewas: typeof data.studentCreditPesewas === 'number' ? data.studentCreditPesewas : undefined,
        expectedNetSettlementPesewas:
          typeof data.expectedNetSettlementPesewas === 'number' ? data.expectedNetSettlementPesewas : undefined,
        refundAdjustmentPesewas:
          typeof data.refundAdjustmentPesewas === 'number' ? data.refundAdjustmentPesewas : undefined,
        providerStatus: String(data.providerStatus || 'initiated'),
        postingStatus: String(data.postingStatus || 'unposted'),
        settlementStatus: String(data.settlementStatus || 'not_applicable'),
        settlementBatchId: data.settlementBatchId ?? null,
        expectedSettlementDate: data.expectedSettlementDate ?? null,
        actualSettlementDate: data.actualSettlementDate ?? null,
        paidAt: tsToIso(data.paidAt),
        createdAt: tsToIso(data.createdAt),
      };
    });

    const settlementBatches: PaystackSettlementBatchDoc[] = batchSnap.docs.map((d) => {
      const data = d.data() as Record<string, any>;
      return {
        id: d.id,
        schoolId: String(data.schoolId || schoolId),
        paystackSettlementId: data.paystackSettlementId ?? null,
        settlementDate: String(data.settlementDate || ''),
        status: data.status || 'provider_reported_settled',
        expectedGrossPesewas: Number(data.expectedGrossPesewas || 0),
        expectedFeesPesewas: Number(data.expectedFeesPesewas || 0),
        expectedNetPesewas: Number(data.expectedNetPesewas || 0),
        providerReportedNetPesewas:
          typeof data.providerReportedNetPesewas === 'number' ? data.providerReportedNetPesewas : null,
        actualConfirmedReceiptPesewas:
          typeof data.actualConfirmedReceiptPesewas === 'number' ? data.actualConfirmedReceiptPesewas : null,
        reconciliationDifferencePesewas:
          typeof data.reconciliationDifferencePesewas === 'number' ? data.reconciliationDifferencePesewas : null,
        transactionReferences: Array.isArray(data.transactionReferences) ? data.transactionReferences.map(String) : [],
        bankStatementReference: data.bankStatementReference ?? null,
        actualBankReceiptDate: data.actualBankReceiptDate ?? null,
        confirmedByUid: data.confirmedByUid ?? null,
        confirmedByName: data.confirmedByName ?? null,
        confirmedAt: tsToIso(data.confirmedAt),
        notes: data.notes ?? null,
      };
    });

    const filters: CollectionReportFilters = {
      collectionDateFrom: url.searchParams.get('collectionDateFrom') || undefined,
      collectionDateTo: url.searchParams.get('collectionDateTo') || undefined,
      expectedSettlementDateFrom: url.searchParams.get('expectedSettlementDateFrom') || undefined,
      expectedSettlementDateTo: url.searchParams.get('expectedSettlementDateTo') || undefined,
      actualSettlementDateFrom: url.searchParams.get('actualSettlementDateFrom') || undefined,
      actualSettlementDateTo: url.searchParams.get('actualSettlementDateTo') || undefined,
      network: url.searchParams.get('network') || 'all',
      channel: url.searchParams.get('channel') || 'all',
      mobileMoneyOnly: url.searchParams.get('mobileMoneyOnly') === 'true',
      feePolicy: url.searchParams.get('feePolicy') || 'all',
      settlementStatus: url.searchParams.get('settlementStatus') || 'all',
      transactionStatus: url.searchParams.get('transactionStatus') || 'all',
      initiatedBy: url.searchParams.get('initiatedBy') || 'all',
    };

    const rawLegacyPayments = (legacyPaySnap?.docs || []).map((d: any) => ({
      id: d.id,
      recordId: d.ref?.parent?.parent?.id ?? null,
      data: (d.data ? d.data() : {}) as Record<string, any>,
    }));
    const allRecords = mergeHistoricalPaystackPayments(requests, rawLegacyPayments, schoolId);

    const todayIso = new Date().toISOString().slice(0, 10);
    const rows = buildCollectionReportRows(allRecords, filters, config);
    const matchingRefSet = new Set(rows.map((r) => r.reference));
    const filteredRequests = allRecords.filter((r) => matchingRefSet.has(r.reference));

    const dailySummary = computeDailyCollectionSummary(filteredRequests, settlementBatches);
    const morningSummary = computeMorningSettlementSummary(allRecords, settlementBatches, todayIso, config);
    const forecast = computeExpectedSettlementForecast(allRecords, todayIso, config);
    const unpostedExceptions = rows.filter(
      (r) => r.providerStatus === 'success' && r.postingStatus !== 'posted' && r.postingStatus !== 'reversed' && !r.isAccountingReversed,
    );

    const till = tillSnap.exists ? (tillSnap.data() as Record<string, any>) : null;

    return NextResponse.json({
      schoolId,
      canConfirmSettlements: caller.isApprover,
      canModifyPolicy: caller.isApprover,
      todayIso,
      historicalUnavailable,
      historicalStatus: {
        available: !historicalUnavailable,
        unavailable: historicalUnavailable,
        warning: historicalWarning,
        diagnosticCode: historicalDiagnosticCode,
      },
      morningSummary,
      dailySummary,
      forecast,
      rows,
      unpostedExceptions,
      settlementBatches: settlementBatches.sort((a, b) => b.settlementDate.localeCompare(a.settlementDate)),
      onlineTill: till
        ? {
          id: `online-${schoolId}`,
          name: till.name || 'Online Payments Till (Paystack)',
          expectedNetSettlementTotal: Number(till.expectedNetSettlementTotal || 0),
          confirmedSettlementTotal: Number(till.confirmedSettlementTotal || 0),
          totalCollectedGross: Number(till.totalCollectedGross || 0),
        }
        : null,
      schoolPolicyConfig: {
        paystackFeePolicy: settings.paystackFeePolicy === 'parent_borne' ? 'parent_borne' : 'school_borne',
        paystackFeeRatePercent: Number(settings.paystackFeeRatePercent ?? 1.95),
        paystackAlreadyChargesCustomer: settings.paystackAlreadyChargesCustomer === true,
        settlementDelayWorkingDays: config.settlementDelayWorkingDays,
        payoutThresholdGhs: config.payoutThresholdGhs,
      },
    });
  } catch (err: any) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: err?.message || 'Could not load Paystack collections.' }, { status: 400 });
  }
}
