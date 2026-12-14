/**
 * Paystack Collections, Expected Settlement Forecasting & Reconciliation Engine.
 *
 * Reuses existing `paymentRequests`, `tills/online-${schoolId}`, and school-level
 * Paystack merchant settings without introducing a parallel general ledger.
 *
 * Key financial invariants enforced in integer pesewas:
 *  - Student account ALWAYS receives 100% of the authorised school fee principal.
 *  - Pending/failed/cancelled/expired requests are NEVER included in successful totals.
 *  - Successful-at-Paystack but internally unposted transactions are isolated as
 *    operational exceptions (`unpostedExceptions`).
 *  - Expected settlement is NEVER presented as confirmed bank receipt.
 *  - Provider-reported settlement (`provider_reported_settled`) is strictly distinct
 *    from bank-confirmed receipt (`bank_confirmed` / `reconciled`).
 *  - Confirming or reconciling a settlement NEVER credits a student account a second time
 *    and NEVER modifies student balances when a settlement variance exists.
 */

import type { PaystackFeePolicy } from './paystack-posting-service';

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const toPesewas = (ghs: number): number => Math.round((Number(ghs) + Number.EPSILON) * 100);
export const fromPesewas = (pesewas: number): number => r2(Number(pesewas || 0) / 100);
function maskPhone(phone: string): string {
  const d = String(phone || '').replace(/\D+/g, '');
  if (d.length < 7) return '••••';
  return `${d.slice(0, 3)}***${d.slice(-4)}`;
}

export type ExtendedSettlementStatus =
  | 'not_applicable'
  | 'pending_settlement'
  | 'provider_reported_settled'
  | 'bank_confirmed'
  | 'reconciled'
  | 'reconciliation_exception'
  | 'historical_unverified'
  | 'historical_reversed'
  | 'exception';

export interface SchoolSettlementConfig {
  /** Number of working days after payment date for expected settlement (default: 1 = T+1). */
  settlementDelayWorkingDays?: number;
  /** Minimum net settlement payout threshold in GHS before Paystack disburses (default: 0). */
  payoutThresholdGhs?: number;
  /** Additional school/country holiday ISO dates (YYYY-MM-DD) beyond statutory Ghana holidays. */
  additionalHolidays?: string[];
  /** Cutoff hour (0-23, UTC/GMT for Ghana) after which collections roll into next working day's batch (default: 24 = none). */
  dailyCutoffHourUtc?: number;
}

export interface PaystackCollectionRecord {
  reference: string;
  schoolId: string;
  studentId: string;
  studentName?: string;
  studentAdmissionNumber?: string;
  recordId?: string | null;
  receiptId?: string | null;
  channel?: string; // 'momo' | 'parent_portal' | 'payment_link' | 'mobile_money' | 'card' | ...
  sourceChannel?: string; // 'accountant_momo' | 'parent_portal' | 'payment_link' | 'legacy_webhook'
  provider?: string; // 'mtn' | 'atl' | 'vod' | 'card' | 'bank' | ...
  initiatedByUid?: string | null;
  initiatedByName?: string | null;
  parentPhone?: string | null;
  parentPhoneMasked?: string | null;
  feePolicy?: PaystackFeePolicy;
  principalPesewas?: number;
  principalAmountGhs?: number;
  grossChargePesewas?: number;
  grossPaidGhs?: number;
  disclosedParentFeePesewas?: number;
  paystackFeePesewas?: number;
  paystackFeeGhs?: number;
  studentCreditPesewas?: number;
  studentCreditGhs?: number;
  expectedNetSettlementPesewas?: number;
  expectedNetSettlementGhs?: number;
  refundAdjustmentPesewas?: number;
  providerStatus: string;
  postingStatus: string;
  settlementStatus?: ExtendedSettlementStatus | string;
  settlementBatchId?: string | null;
  expectedSettlementDate?: string | null;
  actualSettlementDate?: string | null;
  paidAt?: string | null;
  createdAt?: string | null;
  /** PAY-V05: True when read-only merged from legacy financialRecords/{id}/payments without a paymentRequests doc. */
  isHistoricalLegacy?: boolean;
  /** PAY-V05: Explicitly false when historical payment has no recorded Paystack processing fee. */
  feeDataAvailable?: boolean;
  /** PAY-F13: True when a historical receipt was reversed in school accounting (distinct from provider refund). */
  isAccountingReversed?: boolean;
}

export interface PaystackSettlementBatchDoc {
  id: string;
  schoolId: string;
  paystackSettlementId?: string | null;
  settlementDate: string; // YYYY-MM-DD
  status: 'provider_reported_settled' | 'bank_confirmed' | 'reconciled' | 'reconciliation_exception';
  expectedGrossPesewas: number;
  expectedFeesPesewas: number;
  expectedNetPesewas: number;
  providerReportedNetPesewas?: number | null;
  actualConfirmedReceiptPesewas?: number | null;
  reconciliationDifferencePesewas?: number | null;
  transactionReferences: string[];
  bankStatementReference?: string | null;
  actualBankReceiptDate?: string | null;
  confirmedByUid?: string | null;
  confirmedByName?: string | null;
  confirmedAt?: string | null;
  notes?: string | null;
}

export type TransactionOutcomeFilter =
  | 'all'
  | 'successful'
  | 'successful_posted'
  | 'successful_unposted'
  | 'pending'
  | 'failed'
  | 'expired';

export interface CollectionReportFilters {
  collectionDateFrom?: string; // YYYY-MM-DD
  collectionDateTo?: string; // YYYY-MM-DD
  expectedSettlementDateFrom?: string;
  expectedSettlementDateTo?: string;
  actualSettlementDateFrom?: string;
  actualSettlementDateTo?: string;
  network?: string; // 'all' | 'mtn' | 'atl' | 'vod' | 'card' | 'bank'
  channel?: string; // 'all' | 'accountant_momo' | 'parent_portal' | 'payment_link' | 'other'
  mobileMoneyOnly?: boolean;
  feePolicy?: string; // 'all' | 'school_borne' | 'parent_borne'
  settlementStatus?: string; // 'all' | ExtendedSettlementStatus
  transactionStatus?: TransactionOutcomeFilter | string;
  initiatedBy?: string; // 'all' | uid/name substring
}

export function classifyTransactionOutcome(rec: {
  providerStatus?: string;
  postingStatus?: string;
  isAccountingReversed?: boolean;
}): 'successful_posted' | 'successful_unposted' | 'pending' | 'failed' | 'expired' {
  const ps = String(rec.providerStatus || '').toLowerCase();
  const post = String(rec.postingStatus || '').toLowerCase();
  if (ps === 'success') {
    if (post === 'posted' || post === 'reversed' || rec.isAccountingReversed === true) {
      return 'successful_posted';
    }
    return 'successful_unposted';
  }
  if (ps === 'expired') return 'expired';
  if (ps === 'failed' || ps === 'abandoned' || ps === 'reversed') return 'failed';
  return 'pending';
}

/**
 * Ghana statutory public holidays (YYYY-MM-DD) for 2025–2027.
 * Includes fixed statutory holidays and observable Christian/Islamic dates;
 * schools may also supply `additionalHolidays` for newly gazetted dates.
 */
export const GHANA_PUBLIC_HOLIDAYS = new Set<string>([
  // 2025
  '2025-01-01', // New Year's Day
  '2025-01-07', // Constitution Day
  '2025-03-06', // Independence Day
  '2025-03-31', // Eid al-Fitr (observed)
  '2025-04-18', // Good Friday
  '2025-04-21', // Easter Monday
  '2025-05-01', // May Day
  '2025-06-07', // Eid al-Adha
  '2025-08-04', // Founders' Day
  '2025-09-21', // Kwame Nkrumah Memorial Day
  '2025-09-22', // Kwame Nkrumah Memorial Day (observed)
  '2025-12-05', // Farmers' Day (1st Friday of December)
  '2025-12-25', // Christmas Day
  '2025-12-26', // Boxing Day
  // 2026
  '2026-01-01', // New Year's Day
  '2026-01-07', // Constitution Day
  '2026-03-06', // Independence Day
  '2026-03-20', // Eid al-Fitr
  '2026-04-03', // Good Friday
  '2026-04-06', // Easter Monday
  '2026-05-01', // May Day
  '2026-05-27', // Eid al-Adha
  '2026-08-04', // Founders' Day
  '2026-09-21', // Kwame Nkrumah Memorial Day
  '2026-12-04', // Farmers' Day (1st Friday of December)
  '2026-12-25', // Christmas Day
  '2026-12-26', // Boxing Day
  '2026-12-28', // Boxing Day (observed Monday)
  // 2027
  '2027-01-01', // New Year's Day
  '2027-01-07', // Constitution Day
  '2027-03-06', // Independence Day
  '2027-03-08', // Independence Day (observed)
  '2027-03-10', // Eid al-Fitr
  '2027-03-26', // Good Friday
  '2027-03-29', // Easter Monday
  '2027-05-01', // May Day
  '2027-05-03', // May Day (observed)
  '2027-05-17', // Eid al-Adha
  '2027-08-04', // Founders' Day
  '2027-09-21', // Kwame Nkrumah Memorial Day
  '2027-12-03', // Farmers' Day
  '2027-12-25', // Christmas Day
  '2027-12-26', // Boxing Day
  '2027-12-27', // Christmas/Boxing Day (observed)
]);

function toIsoDateUtc(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function extractIsoDate(isoOrDate?: string | null): string | null {
  if (!isoOrDate) return null;
  const s = String(isoOrDate).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return toIsoDateUtc(d);
}

export function isGhanaWorkingDay(isoDate: string, additionalHolidays?: string[]): boolean {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return false;
  const dow = d.getUTCDay();
  if (dow === 0 || dow === 6) return false; // Sunday or Saturday
  if (GHANA_PUBLIC_HOLIDAYS.has(isoDate)) return false;
  if (additionalHolidays && additionalHolidays.includes(isoDate)) return false;
  return true;
}

export function addGhanaWorkingDays(
  startIsoDate: string,
  workingDays: number,
  additionalHolidays?: string[],
): string {
  const d = new Date(`${startIsoDate}T00:00:00.000Z`);
  let remaining = Math.max(0, Math.round(workingDays));
  while (remaining > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const iso = toIsoDateUtc(d);
    if (isGhanaWorkingDay(iso, additionalHolidays)) {
      remaining -= 1;
    }
  }
  // If workingDays === 0 and start itself is not a working day, advance to next working day
  while (!isGhanaWorkingDay(toIsoDateUtc(d), additionalHolidays)) {
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return toIsoDateUtc(d);
}

/**
 * Compute anticipated Paystack settlement date (YYYY-MM-DD) for a paid transaction,
 * respecting T+N working days, weekends, Ghanaian public holidays, and optional cutoff hour.
 */
export function computeExpectedSettlementDate(
  paidAtIso: string | null | undefined,
  config: SchoolSettlementConfig = {},
): string | null {
  if (!paidAtIso) return null;
  const dt = new Date(paidAtIso);
  if (Number.isNaN(dt.getTime())) return null;
  let baseIso = toIsoDateUtc(dt);
  const cutoff = Number(config.dailyCutoffHourUtc ?? 24);
  if (Number.isFinite(cutoff) && cutoff < 24 && dt.getUTCHours() >= cutoff) {
    // Collections after merchant cutoff roll to the next calendar day before counting T+N
    const next = new Date(`${baseIso}T00:00:00.000Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    baseIso = toIsoDateUtc(next);
  }
  const delayDays = Math.max(1, Math.round(Number(config.settlementDelayWorkingDays ?? 1)));
  return addGhanaWorkingDays(baseIso, delayDays, config.additionalHolidays);
}

/**
 * Normalize exact integer-pesewa financial figures for a single Paystack collection record.
 * Enforces the Owner's Mandatory Student Account Credit Invariant:
 *  - `studentCreditPesewas` === `principalPesewas`
 *  - `expectedNetSettlementPesewas` === `grossPaidPesewas - actualFeePesewas - refundAdjustmentPesewas`
 *  - School-borne charge === `actualFeePesewas` when policy is `school_borne` (else 0)
 *  - Parent-borne charge === `actualFeePesewas` when policy is `parent_borne` (else 0)
 */
export function normalizeCollectionFinancials(rec: PaystackCollectionRecord) {
  const feePolicy: PaystackFeePolicy = rec.feePolicy === 'parent_borne' ? 'parent_borne' : 'school_borne';

  const principalPesewas =
    typeof rec.principalPesewas === 'number'
      ? Math.round(rec.principalPesewas)
      : toPesewas(rec.principalAmountGhs ?? rec.studentCreditGhs ?? 0);

  const grossPaidPesewas =
    typeof rec.grossChargePesewas === 'number'
      ? Math.round(rec.grossChargePesewas)
      : toPesewas(rec.grossPaidGhs ?? fromPesewas(principalPesewas));

  const actualFeePesewas =
    typeof rec.paystackFeePesewas === 'number'
      ? Math.max(0, Math.round(rec.paystackFeePesewas))
      : typeof rec.paystackFeeGhs === 'number'
        ? Math.max(0, toPesewas(rec.paystackFeeGhs))
        : typeof rec.disclosedParentFeePesewas === 'number' && feePolicy === 'parent_borne'
          ? Math.max(0, Math.round(rec.disclosedParentFeePesewas))
          : 0;

  // Student account ALWAYS receives exact authorised school fee principal
  const studentCreditPesewas =
    typeof rec.studentCreditPesewas === 'number'
      ? Math.round(rec.studentCreditPesewas)
      : principalPesewas;

  const refundAdjustmentPesewas = Math.max(0, Math.round(Number(rec.refundAdjustmentPesewas || 0)));

  const computedExpectedNet = Math.max(0, grossPaidPesewas - actualFeePesewas - refundAdjustmentPesewas);
  const expectedNetSettlementPesewas =
    typeof rec.expectedNetSettlementPesewas === 'number'
      ? Math.max(0, Math.round(rec.expectedNetSettlementPesewas) - refundAdjustmentPesewas)
      : computedExpectedNet;

  // Attribute processing charge accurately by policy:
  // If parent_borne, parent funded (gross - principal); any residual shortfall/excess vs actualFee is still tracked transparently.
  const parentFundedChargePesewas =
    feePolicy === 'parent_borne' ? Math.max(0, Math.min(actualFeePesewas, grossPaidPesewas - principalPesewas)) : 0;
  const schoolBorneChargePesewas = Math.max(0, actualFeePesewas - parentFundedChargePesewas);

  return {
    feePolicy,
    principalPesewas,
    grossPaidPesewas,
    actualFeePesewas,
    parentFundedChargePesewas,
    schoolBorneChargePesewas,
    studentCreditPesewas,
    refundAdjustmentPesewas,
    expectedNetSettlementPesewas,
  };
}

export function normalizeChannelCategory(
  rec: PaystackCollectionRecord,
): 'accountant_momo' | 'parent_portal' | 'payment_link' | 'historical_legacy' | 'other' {
  if (rec.isHistoricalLegacy === true) return 'historical_legacy';
  const src = String(rec.sourceChannel || '').toLowerCase();
  if (src === 'legacy_webhook' || src === 'historical_legacy') return 'historical_legacy';
  const ref = String(rec.reference || '').toUpperCase();
  if (src === 'accountant_momo' || ref.startsWith('GAMMOMO_') || ref.startsWith('GAMCHK_')) return 'accountant_momo';
  if (src === 'parent_portal' || ref.startsWith('GAMPAR_')) return 'parent_portal';
  if (src === 'payment_link' || ref.startsWith('GAMLNK_') || ref.startsWith('GAMLINK_')) return 'payment_link';
  return 'other';
}

const MANUAL_PAYMENT_METHODS = new Set([
  'cash',
  'cheque',
  'check',
  'bank deposit',
  'bank',
  'manual',
  'pos',
  'momo manual',
  'mobile money (manual)',
  'cash/cheque',
]);

const EXPLICIT_PAYSTACK_METHODS = new Set([
  'paystack',
  'paystack momo',
  'paystack online',
  'paystack card',
  'online',
  'online payment',
  'paystack gateway',
]);

/**
 * PAY-F14: Reliable transaction provenance check for historical Paystack receipts.
 * Never relies on free-text `notes` (so a manual receipt mentioning "Paystack" in its note is NEVER misclassified).
 * Preserves genuinely identifiable legacy Paystack receipts:
 *   1. Document ID / `id` prefixed with `ONLINE-` (legacy webhook & posting engine convention), OR
 *   2. Explicit Paystack/Online gateway `method` (excluding manual cash/cheque/bank methods), OR
 *   3. Gateway `reference` / `paystackReference` / `paymentRequestId` with no physical cashier `tillId`.
 */
function isLegacyPaystackPaymentDoc(docId: string, data: Record<string, any>): boolean {
  if (!data || data.isReversal === true || data.voided === true || data.isVoid === true) return false;

  const method = String(data.method || '').trim().toLowerCase();
  if (MANUAL_PAYMENT_METHODS.has(method)) return false;

  const idUpper = String(docId || data.id || '').trim().toUpperCase();
  if (idUpper.startsWith('ONLINE-')) return true;

  if (EXPLICIT_PAYSTACK_METHODS.has(method) || method.startsWith('paystack')) return true;

  const gatewayRef = String(data.reference || data.paystackReference || data.paymentRequestId || '').trim();
  const tillId = String(data.tillId || '').trim().toLowerCase();
  const hasPhysicalTill = Boolean(tillId) && !tillId.startsWith('online-');
  const channel = String(data.channel || '').trim().toLowerCase();

  if (gatewayRef && !hasPhysicalTill) {
    if (
      channel === 'mobile_money' ||
      channel === 'card' ||
      channel === 'paystack' ||
      channel === 'online' ||
      Boolean(data.paystackReference || data.paymentRequestId)
    ) {
      return true;
    }
  }

  return false;
}

function rawTimestampToIso(val: any): string | null {
  if (!val) return null;
  if (typeof val === 'string') return val;
  if (val instanceof Date) return val.toISOString();
  if (typeof val?.toDate === 'function') return val.toDate().toISOString();
  if (typeof val?._seconds === 'number') return new Date(val._seconds * 1000).toISOString();
  if (typeof val?.seconds === 'number') return new Date(val.seconds * 1000).toISOString();
  return null;
}

/**
 * PAY-V05: Read-only merge of historical Paystack payment receipts (`financialRecords/{id}/payments`)
 * into the Director's Paystack Collections & Settlements view without mutating or backfilling data.
 *
 * Safeguards:
 * - Strictly enforces `schoolId` isolation.
 * - Deduplicates against existing `paymentRequests` by both `reference` and `receiptId`.
 * - Explicitly marks missing fee / net-settlement fields (`feeDataAvailable: false`) so historical
 *   receipts never fabricate GH₵0.00 fees or distort T+1 settlement forecasts.
 */
export function mergeHistoricalPaystackPayments(
  requests: PaystackCollectionRecord[],
  rawLegacyPayments: Array<{ id: string; recordId?: string | null; data: Record<string, any> }>,
  schoolId: string,
): PaystackCollectionRecord[] {
  const existingRefs = new Set<string>();
  const existingReceipts = new Set<string>();

  for (const r of requests) {
    if (r.reference) {
      const refNorm = String(r.reference).trim().toUpperCase();
      existingRefs.add(refNorm);
      existingRefs.add(`ONLINE-${refNorm}`);
    }
    if (r.receiptId) {
      existingReceipts.add(String(r.receiptId).trim().toUpperCase());
    }
  }

  const merged: PaystackCollectionRecord[] = [...requests];
  const seenHistoricalRefs = new Set<string>();

  for (const item of rawLegacyPayments) {
    const data = item.data || {};
    if (String(data.schoolId || '').trim() !== schoolId) continue;
    if (!isLegacyPaystackPaymentDoc(item.id, data)) continue;

    const rawRef = String(
      data.reference ||
      data.paymentRequestId ||
      (String(item.id || '').toUpperCase().startsWith('ONLINE-') ? String(item.id).slice(7) : item.id),
    ).trim();
    if (!rawRef) continue;

    const refUpper = rawRef.toUpperCase();
    const receiptId = String(data.id || item.id || '').trim();
    const receiptUpper = receiptId.toUpperCase();

    if (
      existingRefs.has(refUpper) ||
      existingRefs.has(`ONLINE-${refUpper}`) ||
      (receiptUpper && existingReceipts.has(receiptUpper)) ||
      seenHistoricalRefs.has(refUpper)
    ) {
      continue;
    }
    seenHistoricalRefs.add(refUpper);

    const amountGhs = Math.max(0, Number(data.amount || 0));
    const grossGhs = typeof data.grossAmount === 'number' && data.grossAmount > 0 ? data.grossAmount : amountGhs;
    const hasFee =
      typeof data.paystackFeePesewas === 'number' ||
      (typeof data.processingFee === 'number' && Number.isFinite(data.processingFee));
    const paystackFeePesewas =
      typeof data.paystackFeePesewas === 'number'
        ? Math.max(0, Math.round(data.paystackFeePesewas))
        : typeof data.processingFee === 'number' && Number.isFinite(data.processingFee)
          ? Math.max(0, toPesewas(data.processingFee))
          : undefined;
    const expectedNetPesewas =
      typeof data.expectedNetSettlement === 'number' && Number.isFinite(data.expectedNetSettlement)
        ? Math.max(0, toPesewas(data.expectedNetSettlement))
        : hasFee && paystackFeePesewas !== undefined
          ? Math.max(0, toPesewas(grossGhs) - paystackFeePesewas)
          : undefined;

    const paidAtIso = rawTimestampToIso(data.paidAt || data.createdAt || data.timestamp);
    // PAY-F13: Distinguish historical receipts later reversed in accounting (never misclassified as provider refund)
    const isAccountingReversed =
      String(data.status || '').trim().toLowerCase() === 'reversed' || Boolean(data.reversedAt);

    merged.push({
      reference: rawRef,
      schoolId,
      studentId: String(data.studentId || ''),
      studentName: String(data.studentName || data.studentId || 'Student'),
      recordId: item.recordId || (data.recordId ? String(data.recordId) : null),
      receiptId: receiptId || null,
      channel: String(data.channel || 'online'),
      sourceChannel: 'legacy_webhook',
      provider: String(data.provider || data.channel || 'online'),
      initiatedByUid: data.processedById ? String(data.processedById) : null,
      initiatedByName: String(data.processedByName || 'Historical Paystack (Legacy)'),
      feePolicy: data.feePolicy === 'parent_borne' ? 'parent_borne' : 'school_borne',
      principalPesewas: toPesewas(amountGhs),
      principalAmountGhs: amountGhs,
      grossChargePesewas: toPesewas(grossGhs),
      grossPaidGhs: grossGhs,
      paystackFeePesewas,
      studentCreditPesewas: toPesewas(amountGhs),
      studentCreditGhs: amountGhs,
      expectedNetSettlementPesewas: expectedNetPesewas,
      providerStatus: 'success',
      postingStatus: isAccountingReversed ? 'reversed' : 'posted',
      settlementStatus: isAccountingReversed ? 'historical_reversed' : 'historical_unverified',
      expectedSettlementDate: null,
      actualSettlementDate: null,
      paidAt: paidAtIso,
      createdAt: paidAtIso,
      isHistoricalLegacy: true,
      feeDataAvailable: hasFee,
      isAccountingReversed,
    });
  }

  return merged;
}

export function normalizeNetwork(rec: PaystackCollectionRecord): string {
  const p = String(rec.provider || '').toLowerCase();
  if (p === 'mtn' || p === 'atl' || p === 'vod') return p;
  const ch = String(rec.channel || '').toLowerCase();
  if (ch === 'mobile_money' || ch === 'momo') return 'momo';
  if (ch === 'card') return 'card';
  if (ch === 'bank' || ch === 'bank_transfer') return 'bank';
  return p || ch || 'other';
}

export function isMobileMoneyRecord(rec: PaystackCollectionRecord): boolean {
  const net = normalizeNetwork(rec);
  return net === 'mtn' || net === 'atl' || net === 'vod' || net === 'momo';
}

export interface CollectionReportRow {
  reference: string;
  paidAt: string | null;
  collectionDate: string | null;
  studentId: string;
  studentName: string;
  studentAdmissionNumber: string;
  receiptNumber: string;
  channelCategory: 'accountant_momo' | 'parent_portal' | 'payment_link' | 'historical_legacy' | 'other';
  channelLabel: string;
  initiatedByUid: string;
  initiatedByName: string;
  network: string;
  networkLabel: string;
  isMobileMoney: boolean;
  maskedPhone: string;
  /** Requested school-fee principal (always shown for audit context, even on failed/expired attempts). */
  principalGhs: number;
  requestedPrincipalGhs: number;
  requestedGrossGhs: number;
  /** Actual provider-confirmed gross paid (0 for failed/expired/pending attempts). */
  grossPaidGhs: number;
  actualGrossPaidGhs: number | null;
  grossPaidDisplay: string;
  actualProcessingChargeGhs: number;
  actualProcessingChargeDisplay: string;
  feePolicy: PaystackFeePolicy;
  /** Actual posted student credit (0 for failed/expired/pending/unposted attempts). */
  studentCreditGhs: number;
  actualStudentCreditGhs: number | null;
  studentCreditDisplay: string;
  expectedNetSettlementGhs: number;
  expectedNetSettlementDisplay: string;
  refundAdjustmentGhs: number;
  outcomeCategory: 'successful_posted' | 'successful_unposted' | 'pending' | 'failed' | 'expired';
  providerStatus: string;
  postingStatus: string;
  settlementStatus: string;
  settlementBatchId: string;
  expectedSettlementDate: string | null;
  actualSettlementDate: string | null;
  isHistoricalLegacy: boolean;
  feeDataAvailable: boolean;
  isAccountingReversed: boolean;
}

const CHANNEL_LABELS: Record<string, string> = {
  accountant_momo: 'Accountant MoMo',
  parent_portal: 'Parent Portal Pay Now',
  payment_link: 'Secure Payment Link',
  historical_legacy: 'Historical Paystack (Legacy)',
  other: 'Paystack Other',
};

const NETWORK_LABELS: Record<string, string> = {
  mtn: 'MTN MoMo',
  atl: 'ATMoney',
  vod: 'Telecel Cash',
  momo: 'Mobile Money',
  card: 'Card',
  bank: 'Bank Transfer',
  other: 'Other',
};

export function buildCollectionReportRows(
  requests: PaystackCollectionRecord[],
  filters: CollectionReportFilters = {},
  config: SchoolSettlementConfig = {},
): CollectionReportRow[] {
  const rows: CollectionReportRow[] = [];

  for (const rec of requests) {
    const fin = normalizeCollectionFinancials(rec);
    const channelCategory = normalizeChannelCategory(rec);
    const network = normalizeNetwork(rec);
    const isMoMo = isMobileMoneyRecord(rec);
    const isHistoricalLegacy = rec.isHistoricalLegacy === true;
    const isAccountingReversed = rec.isAccountingReversed === true || rec.postingStatus === 'reversed';
    const outcomeCategory = classifyTransactionOutcome({
      providerStatus: rec.providerStatus,
      postingStatus: rec.postingStatus,
      isAccountingReversed,
    });
    const isProviderSuccess = outcomeCategory === 'successful_posted' || outcomeCategory === 'successful_unposted';
    const isPostedCredit = outcomeCategory === 'successful_posted' && !isAccountingReversed;
    const hasExplicitProviderFee =
      typeof rec.paystackFeePesewas === 'number' || typeof rec.paystackFeeGhs === 'number';
    const feeDataAvailable = isHistoricalLegacy
      ? rec.feeDataAvailable === true
      : isProviderSuccess && hasExplicitProviderFee;
    const collectionDate = extractIsoDate(rec.paidAt || rec.createdAt);
    const expectedSettlementDate = isHistoricalLegacy
      ? null
      : rec.expectedSettlementDate ||
      (isProviderSuccess ? computeExpectedSettlementDate(rec.paidAt || rec.createdAt, config) : null);
    const actualSettlementDate = extractIsoDate(rec.actualSettlementDate);
    const settlementStatus = String(
      rec.settlementStatus ||
      (isAccountingReversed
        ? 'historical_reversed'
        : isHistoricalLegacy
          ? 'historical_unverified'
          : isProviderSuccess
            ? 'pending_settlement'
            : 'not_applicable'),
    );

    // Apply filters
    const txFilter = String(filters.transactionStatus || 'all').toLowerCase();
    if (txFilter === 'successful' && !isProviderSuccess) continue;
    if (txFilter === 'successful_posted' && outcomeCategory !== 'successful_posted') continue;
    if (txFilter === 'successful_unposted' && outcomeCategory !== 'successful_unposted') continue;
    if (txFilter === 'pending' && outcomeCategory !== 'pending') continue;
    if (txFilter === 'failed' && outcomeCategory !== 'failed') continue;
    if (txFilter === 'expired' && outcomeCategory !== 'expired') continue;
    if (filters.collectionDateFrom && (!collectionDate || collectionDate < filters.collectionDateFrom)) continue;
    if (filters.collectionDateTo && (!collectionDate || collectionDate > filters.collectionDateTo)) continue;
    if (filters.expectedSettlementDateFrom && (!expectedSettlementDate || expectedSettlementDate < filters.expectedSettlementDateFrom)) continue;
    if (filters.expectedSettlementDateTo && (!expectedSettlementDate || expectedSettlementDate > filters.expectedSettlementDateTo)) continue;
    if (filters.actualSettlementDateFrom && (!actualSettlementDate || actualSettlementDate < filters.actualSettlementDateFrom)) continue;
    if (filters.actualSettlementDateTo && (!actualSettlementDate || actualSettlementDate > filters.actualSettlementDateTo)) continue;
    if (filters.mobileMoneyOnly && !isMoMo) continue;
    if (filters.network && filters.network !== 'all' && network !== filters.network) continue;
    if (filters.channel && filters.channel !== 'all' && channelCategory !== filters.channel) continue;
    if (filters.feePolicy && filters.feePolicy !== 'all' && fin.feePolicy !== filters.feePolicy) continue;
    if (filters.settlementStatus && filters.settlementStatus !== 'all' && settlementStatus !== filters.settlementStatus) continue;
    if (filters.initiatedBy && filters.initiatedBy !== 'all') {
      const q = filters.initiatedBy.toLowerCase();
      const uid = String(rec.initiatedByUid || '').toLowerCase();
      const name = String(rec.initiatedByName || '').toLowerCase();
      if (uid !== q && !name.includes(q)) continue;
    }

    const requestedPrincipalGhs = fromPesewas(fin.principalPesewas);
    const requestedGrossGhs = fromPesewas(fin.grossPaidPesewas);

    // Verified actuals: never display requested amounts as actual gross paid, student credit, or expected settlement
    const actualGrossPaidGhs: number | null = isProviderSuccess
      ? fromPesewas(fin.grossPaidPesewas)
      : outcomeCategory === 'pending'
        ? null
        : 0;
    const grossPaidDisplay = isProviderSuccess
      ? fromPesewas(fin.grossPaidPesewas).toFixed(2)
      : outcomeCategory === 'pending'
        ? 'Pending'
        : '0.00';

    const actualProcessingChargeGhs = isProviderSuccess && feeDataAvailable ? fromPesewas(fin.actualFeePesewas) : 0;
    const actualProcessingChargeDisplay = !isProviderSuccess
      ? outcomeCategory === 'pending'
        ? 'Pending'
        : 'Not Applicable'
      : isHistoricalLegacy && !feeDataAvailable
        ? 'Unavailable (Historical)'
        : !feeDataAvailable
          ? 'Unknown'
          : fromPesewas(fin.actualFeePesewas).toFixed(2);

    const actualStudentCreditGhs: number | null = isPostedCredit
      ? fromPesewas(fin.studentCreditPesewas)
      : outcomeCategory === 'pending'
        ? null
        : 0;
    const studentCreditDisplay = isAccountingReversed
      ? '0.00 (Reversed)'
      : isPostedCredit
        ? fromPesewas(fin.studentCreditPesewas).toFixed(2)
        : outcomeCategory === 'successful_unposted'
          ? '0.00 (Unposted)'
          : outcomeCategory === 'pending'
            ? 'Pending'
            : '0.00';

    const hasExpectedNet =
      isProviderSuccess &&
      !isAccountingReversed &&
      (feeDataAvailable || typeof rec.expectedNetSettlementPesewas === 'number');
    const expectedNetSettlementGhs = hasExpectedNet ? fromPesewas(fin.expectedNetSettlementPesewas) : 0;
    const expectedNetSettlementDisplay =
      !isProviderSuccess || isAccountingReversed
        ? 'Not Applicable'
        : isHistoricalLegacy && !feeDataAvailable
          ? 'Unverified (Historical)'
          : !hasExpectedNet
            ? 'Unknown'
            : fromPesewas(fin.expectedNetSettlementPesewas).toFixed(2);

    rows.push({
      reference: rec.reference,
      paidAt: rec.paidAt || rec.createdAt || null,
      collectionDate,
      studentId: rec.studentId || '',
      studentName: rec.studentName || 'Student',
      studentAdmissionNumber: rec.studentAdmissionNumber || '',
      receiptNumber: rec.receiptId || '',
      channelCategory,
      channelLabel: CHANNEL_LABELS[channelCategory] || 'Paystack',
      initiatedByUid: rec.initiatedByUid || '',
      initiatedByName: rec.initiatedByName || (channelCategory === 'parent_portal' ? 'Parent (Self-Service)' : '—'),
      network,
      networkLabel: NETWORK_LABELS[network] || network.toUpperCase(),
      isMobileMoney: isMoMo,
      maskedPhone: rec.parentPhoneMasked || (rec.parentPhone ? maskPhone(rec.parentPhone) : '—'),
      principalGhs: requestedPrincipalGhs,
      requestedPrincipalGhs,
      requestedGrossGhs,
      grossPaidGhs: actualGrossPaidGhs ?? 0,
      actualGrossPaidGhs,
      grossPaidDisplay,
      actualProcessingChargeGhs,
      actualProcessingChargeDisplay,
      feePolicy: fin.feePolicy,
      studentCreditGhs: actualStudentCreditGhs ?? 0,
      actualStudentCreditGhs,
      studentCreditDisplay,
      expectedNetSettlementGhs,
      expectedNetSettlementDisplay,
      refundAdjustmentGhs: isProviderSuccess ? fromPesewas(fin.refundAdjustmentPesewas) : 0,
      outcomeCategory,
      providerStatus: rec.providerStatus,
      postingStatus: rec.postingStatus,
      settlementStatus,
      settlementBatchId: rec.settlementBatchId || '',
      expectedSettlementDate,
      actualSettlementDate,
      isHistoricalLegacy,
      feeDataAvailable,
      isAccountingReversed,
    });
  }

  return rows.sort((a, b) => String(b.paidAt || '').localeCompare(String(a.paidAt || '')));
}

export interface DailyCollectionSummary {
  successfulCount: number;
  unpostedExceptionCount: number;
  historicalLegacyCount: number;
  historicalLegacyPrincipalGhs: number;
  historicalLegacyMissingFeeCount: number;
  /** PAY-F13: Reversed historical receipts tracked separately (accounting reversal, NOT provider refund). */
  historicalReversedCount: number;
  historicalReversedPrincipalGhs: number;
  totalPrincipalGhs: number;
  totalGrossPaidGhs: number;
  totalProcessingChargesGhs: number;
  chargesBorneBySchoolGhs: number;
  chargesBorneByParentsGhs: number;
  expectedNetSettlementGhs: number;
  confirmedActualSettlementGhs: number;
  outstandingSettlementsGhs: number;
  reconciliationDifferenceGhs: number;
  unpostedExceptionGrossGhs: number;
}

/**
 * Compute Section 5 Daily Collection Summary in integer pesewas.
 * Pending/failed requests are strictly excluded.
 * Successful-at-Paystack but internally unposted transactions are separated as operational exceptions.
 */
export function computeDailyCollectionSummary(
  requests: PaystackCollectionRecord[],
  settlementBatches: PaystackSettlementBatchDoc[] = [],
): DailyCollectionSummary {
  let successfulCount = 0;
  let unpostedExceptionCount = 0;
  let historicalLegacyCount = 0;
  let historicalLegacyPrincipalP = 0;
  let historicalLegacyMissingFeeCount = 0;
  let historicalReversedCount = 0;
  let historicalReversedPrincipalP = 0;
  let totalPrincipalP = 0;
  let totalGrossP = 0;
  let totalChargesP = 0;
  let schoolChargesP = 0;
  let parentChargesP = 0;
  let expectedNetP = 0;
  let unpostedGrossP = 0;

  const includedRefs = new Set<string>();

  for (const rec of requests) {
    if (rec.providerStatus !== 'success') continue;
    const fin = normalizeCollectionFinancials(rec);

    // PAY-F13: Historical receipts marked Reversed in school accounting are excluded from net active
    // collections and tracked separately (distinct from Paystack provider refunds and unposted exceptions).
    if (rec.isAccountingReversed === true || rec.postingStatus === 'reversed') {
      historicalReversedCount += 1;
      historicalReversedPrincipalP += fin.principalPesewas;
      continue;
    }

    if (rec.postingStatus !== 'posted') {
      unpostedExceptionCount += 1;
      unpostedGrossP += fin.grossPaidPesewas;
      continue;
    }

    successfulCount += 1;
    includedRefs.add(rec.reference);
    totalPrincipalP += fin.principalPesewas;
    totalGrossP += fin.grossPaidPesewas;

    if (rec.isHistoricalLegacy === true) {
      historicalLegacyCount += 1;
      historicalLegacyPrincipalP += fin.principalPesewas;
      if (rec.feeDataAvailable !== true) {
        historicalLegacyMissingFeeCount += 1;
        // PAY-V05: Never fabricate missing historical fees or inflate active expected settlement totals
        continue;
      }
      totalChargesP += fin.actualFeePesewas;
      schoolChargesP += fin.schoolBorneChargePesewas;
      parentChargesP += fin.parentFundedChargePesewas;
      continue;
    }

    totalChargesP += fin.actualFeePesewas;
    schoolChargesP += fin.schoolBorneChargePesewas;
    parentChargesP += fin.parentFundedChargePesewas;
    expectedNetP += fin.expectedNetSettlementPesewas;
  }

  // Confirmed actual settlements come ONLY from bank-confirmed / reconciled / exception batches
  // (NEVER from provider_reported_settled alone!)
  let confirmedActualP = 0;
  let expectedForConfirmedBatchesP = 0;
  for (const batch of settlementBatches) {
    if (
      batch.status !== 'bank_confirmed' &&
      batch.status !== 'reconciled' &&
      batch.status !== 'reconciliation_exception'
    ) {
      continue;
    }
    // Only include batches whose references overlap the filtered successful requests (or all if no filter)
    const batchRefs = batch.transactionReferences || [];
    const overlaps = batchRefs.length === 0 || batchRefs.some((r) => includedRefs.has(r));
    if (!overlaps && includedRefs.size > 0) continue;

    if (typeof batch.actualConfirmedReceiptPesewas === 'number') {
      confirmedActualP += Math.round(batch.actualConfirmedReceiptPesewas);
      expectedForConfirmedBatchesP += Math.round(batch.expectedNetPesewas || 0);
    }
  }

  const outstandingP = Math.max(0, expectedNetP - expectedForConfirmedBatchesP);
  const reconciliationDiffP = confirmedActualP - expectedForConfirmedBatchesP;

  return {
    successfulCount,
    unpostedExceptionCount,
    historicalLegacyCount,
    historicalLegacyPrincipalGhs: fromPesewas(historicalLegacyPrincipalP),
    historicalLegacyMissingFeeCount,
    historicalReversedCount,
    historicalReversedPrincipalGhs: fromPesewas(historicalReversedPrincipalP),
    totalPrincipalGhs: fromPesewas(totalPrincipalP),
    totalGrossPaidGhs: fromPesewas(totalGrossP),
    totalProcessingChargesGhs: fromPesewas(totalChargesP),
    chargesBorneBySchoolGhs: fromPesewas(schoolChargesP),
    chargesBorneByParentsGhs: fromPesewas(parentChargesP),
    expectedNetSettlementGhs: fromPesewas(expectedNetP),
    confirmedActualSettlementGhs: fromPesewas(confirmedActualP),
    outstandingSettlementsGhs: fromPesewas(outstandingP),
    reconciliationDifferenceGhs: fromPesewas(reconciliationDiffP),
    unpostedExceptionGrossGhs: fromPesewas(unpostedGrossP),
  };
}

export interface SettlementForecastBucket {
  expectedSettlementDate: string;
  isOverdue: boolean;
  isEstimatedOnly: true;
  deferredBelowThreshold: boolean;
  transactionCount: number;
  collectionDateFrom: string | null;
  collectionDateTo: string | null;
  grossCollectionsGhs: number;
  processingChargesGhs: number;
  refundAdjustmentsGhs: number;
  expectedNetProceedsGhs: number;
  references: string[];
}

/**
 * Compute Section 7 Expected Settlement Forecast grouped by anticipated working-day settlement date.
 * Accounts for weekends, Ghana public holidays, payout thresholds, delayed/overdue settlements, and refunds.
 */
export function computeExpectedSettlementForecast(
  requests: PaystackCollectionRecord[],
  todayIso: string,
  config: SchoolSettlementConfig = {},
): SettlementForecastBucket[] {
  const thresholdP = Math.max(0, toPesewas(config.payoutThresholdGhs ?? 0));

  type RawBucket = {
    date: string;
    refs: string[];
    colDates: string[];
    grossP: number;
    feesP: number;
    refundsP: number;
    netP: number;
  };

  const byDate = new Map<string, RawBucket>();

  for (const rec of requests) {
    if (rec.providerStatus !== 'success' || rec.postingStatus !== 'posted') continue;
    if (rec.isHistoricalLegacy === true) continue;
    const st = String(rec.settlementStatus || 'pending_settlement');
    if (st === 'bank_confirmed' || st === 'reconciled' || st === 'historical_unverified') continue;

    const expDate = rec.expectedSettlementDate || computeExpectedSettlementDate(rec.paidAt || rec.createdAt, config);
    if (!expDate) continue;
    const fin = normalizeCollectionFinancials(rec);
    const colDate = extractIsoDate(rec.paidAt || rec.createdAt);

    const existing = byDate.get(expDate) || {
      date: expDate,
      refs: [],
      colDates: [],
      grossP: 0,
      feesP: 0,
      refundsP: 0,
      netP: 0,
    };
    existing.refs.push(rec.reference);
    if (colDate) existing.colDates.push(colDate);
    existing.grossP += fin.grossPaidPesewas;
    existing.feesP += fin.actualFeePesewas;
    existing.refundsP += fin.refundAdjustmentPesewas;
    existing.netP += fin.expectedNetSettlementPesewas;
    byDate.set(expDate, existing);
  }

  const sortedDates = Array.from(byDate.keys()).sort();
  const buckets: SettlementForecastBucket[] = [];

  // Apply payout threshold carry-forward for future/today buckets if configured
  let carry: RawBucket | null = null;

  for (const date of sortedDates) {
    const b = byDate.get(date)!;
    if (carry) {
      b.refs = [...carry.refs, ...b.refs];
      b.colDates = [...carry.colDates, ...b.colDates];
      b.grossP += carry.grossP;
      b.feesP += carry.feesP;
      b.refundsP += carry.refundsP;
      b.netP += carry.netP;
      carry = null;
    }

    if (thresholdP > 0 && b.netP < thresholdP) {
      carry = b;
      continue;
    }

    const sortedCol = b.colDates.slice().sort();
    buckets.push({
      expectedSettlementDate: b.date,
      isOverdue: b.date < todayIso,
      isEstimatedOnly: true,
      deferredBelowThreshold: false,
      transactionCount: b.refs.length,
      collectionDateFrom: sortedCol[0] || null,
      collectionDateTo: sortedCol[sortedCol.length - 1] || null,
      grossCollectionsGhs: fromPesewas(b.grossP),
      processingChargesGhs: fromPesewas(b.feesP),
      refundAdjustmentsGhs: fromPesewas(b.refundsP),
      expectedNetProceedsGhs: fromPesewas(b.netP),
      references: b.refs,
    });
  }

  // If a tail bucket remained below threshold, surface it on the next working day flagged as deferredBelowThreshold
  if (carry) {
    const nextDate = addGhanaWorkingDays(carry.date, 1, config.additionalHolidays);
    const sortedCol = carry.colDates.slice().sort();
    buckets.push({
      expectedSettlementDate: nextDate,
      isOverdue: false,
      isEstimatedOnly: true,
      deferredBelowThreshold: true,
      transactionCount: carry.refs.length,
      collectionDateFrom: sortedCol[0] || null,
      collectionDateTo: sortedCol[sortedCol.length - 1] || null,
      grossCollectionsGhs: fromPesewas(carry.grossP),
      processingChargesGhs: fromPesewas(carry.feesP),
      refundAdjustmentsGhs: fromPesewas(carry.refundsP),
      expectedNetProceedsGhs: fromPesewas(carry.netP),
      references: carry.refs,
    });
  }

  return buckets;
}

export interface MorningSettlementSummary {
  todayIso: string;
  expectedTodayNetGhs: number;
  expectedTodayGrossGhs: number;
  expectedTodayChargesGhs: number;
  expectedTodayTxCount: number;
  collectionPeriodFrom: string | null;
  collectionPeriodTo: string | null;
  previouslyOverdueNetGhs: number;
  previouslyOverdueCount: number;
  confirmedSettlementsGhs: number;
  unresolvedReconciliationExceptionsCount: number;
  unresolvedReconciliationVarianceGhs: number;
  unpostedSuccessfulPaymentsCount: number;
}

/**
 * Compute Section 8 Morning Settlement Summary for the Director's Finance Dashboard.
 */
export function computeMorningSettlementSummary(
  requests: PaystackCollectionRecord[],
  settlementBatches: PaystackSettlementBatchDoc[],
  todayIso: string,
  config: SchoolSettlementConfig = {},
): MorningSettlementSummary {
  const forecast = computeExpectedSettlementForecast(requests, todayIso, config);
  const todayBucket = forecast.find((b) => b.expectedSettlementDate === todayIso && !b.deferredBelowThreshold);
  const overdueBuckets = forecast.filter((b) => b.isOverdue);

  const overdueNetP = overdueBuckets.reduce((acc, b) => acc + toPesewas(b.expectedNetProceedsGhs), 0);
  const overdueCount = overdueBuckets.reduce((acc, b) => acc + b.transactionCount, 0);

  let confirmedP = 0;
  let exceptionCount = 0;
  let exceptionVarianceP = 0;
  for (const batch of settlementBatches) {
    if (
      (batch.status === 'bank_confirmed' || batch.status === 'reconciled' || batch.status === 'reconciliation_exception') &&
      typeof batch.actualConfirmedReceiptPesewas === 'number'
    ) {
      confirmedP += Math.round(batch.actualConfirmedReceiptPesewas);
    }
    if (batch.status === 'reconciliation_exception') {
      exceptionCount += 1;
      exceptionVarianceP += Math.round(batch.reconciliationDifferencePesewas || 0);
    }
  }

  const unpostedSuccessfulPaymentsCount = requests.filter(
    (r) =>
      r.providerStatus === 'success' &&
      r.postingStatus !== 'posted' &&
      r.postingStatus !== 'reversed' &&
      r.isAccountingReversed !== true,
  ).length;

  return {
    todayIso,
    expectedTodayNetGhs: todayBucket ? todayBucket.expectedNetProceedsGhs : 0,
    expectedTodayGrossGhs: todayBucket ? todayBucket.grossCollectionsGhs : 0,
    expectedTodayChargesGhs: todayBucket ? todayBucket.processingChargesGhs : 0,
    expectedTodayTxCount: todayBucket ? todayBucket.transactionCount : 0,
    collectionPeriodFrom: todayBucket ? todayBucket.collectionDateFrom : null,
    collectionPeriodTo: todayBucket ? todayBucket.collectionDateTo : null,
    previouslyOverdueNetGhs: fromPesewas(overdueNetP),
    previouslyOverdueCount: overdueCount,
    confirmedSettlementsGhs: fromPesewas(confirmedP),
    unresolvedReconciliationExceptionsCount: exceptionCount,
    unresolvedReconciliationVarianceGhs: fromPesewas(exceptionVarianceP),
    unpostedSuccessfulPaymentsCount,
  };
}

/**
 * Pure reconciliation calculator for Section 10 (Expected Net vs Actual Bank Receipt).
 * Never mutates student balances.
 */
export function evaluateSettlementReconciliation(params: {
  expectedGrossPesewas: number;
  expectedFeesPesewas: number;
  actualConfirmedReceiptPesewas: number;
  refundAdjustmentsPesewas?: number;
}): {
  expectedNetPesewas: number;
  actualConfirmedReceiptPesewas: number;
  reconciliationDifferencePesewas: number;
  expectedNetGhs: number;
  actualConfirmedReceiptGhs: number;
  reconciliationDifferenceGhs: number;
  status: 'reconciled' | 'reconciliation_exception';
} {
  const refunds = Math.max(0, Math.round(params.refundAdjustmentsPesewas || 0));
  const expectedNetPesewas = Math.max(
    0,
    Math.round(params.expectedGrossPesewas) - Math.round(params.expectedFeesPesewas) - refunds,
  );
  const actualConfirmedReceiptPesewas = Math.max(0, Math.round(params.actualConfirmedReceiptPesewas));
  const reconciliationDifferencePesewas = actualConfirmedReceiptPesewas - expectedNetPesewas;

  return {
    expectedNetPesewas,
    actualConfirmedReceiptPesewas,
    reconciliationDifferencePesewas,
    expectedNetGhs: fromPesewas(expectedNetPesewas),
    actualConfirmedReceiptGhs: fromPesewas(actualConfirmedReceiptPesewas),
    reconciliationDifferenceGhs: fromPesewas(reconciliationDifferencePesewas),
    status: reconciliationDifferencePesewas === 0 ? 'reconciled' : 'reconciliation_exception',
  };
}

/**
 * Export detailed Paystack collection report rows as UTF-8 BOM CSV for Excel compatibility (Section 11).
 */
export function exportPaystackReportCsv(rows: CollectionReportRow[]): string {
  const headers = [
    'Date & Time',
    'Student Name',
    'Student ID',
    'Payment Reference',
    'Receipt Number',
    'Initiation Channel',
    'Initiating Accountant',
    'Network / Method',
    'Parent Phone (Masked)',
    'Requested Principal (GHS)',
    'Requested Gross (GHS)',
    'Actual Gross Paid (GHS)',
    'Processing Charge (GHS)',
    'Charge Policy',
    'Actual Student Credit (GHS)',
    'Expected Net Settlement (GHS)',
    'Provider Status',
    'Posting Status',
    'Settlement Status',
    'Settlement Batch Ref',
    'Expected Settlement Date',
    'Actual Settlement Date',
  ];

  const esc = (v: unknown) => {
    const s = String(v ?? '');
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };

  const lines = [headers.map(esc).join(',')];
  for (const r of rows) {
    lines.push(
      [
        r.paidAt || '',
        r.studentName,
        r.studentAdmissionNumber || r.studentId,
        r.reference,
        r.receiptNumber,
        r.channelLabel,
        r.initiatedByName,
        r.networkLabel,
        r.maskedPhone,
        r.requestedPrincipalGhs.toFixed(2),
        r.requestedGrossGhs.toFixed(2),
        r.grossPaidDisplay,
        r.actualProcessingChargeDisplay,
        r.feePolicy === 'parent_borne' ? 'Parent Bears Charges' : 'School Bears Charges',
        r.studentCreditDisplay,
        r.expectedNetSettlementDisplay,
        r.providerStatus,
        r.postingStatus,
        r.settlementStatus,
        r.settlementBatchId,
        r.expectedSettlementDate || '',
        r.actualSettlementDate || '',
      ]
        .map(esc)
        .join(','),
    );
  }
  return `\uFEFF${lines.join('\r\n')}`;
}
