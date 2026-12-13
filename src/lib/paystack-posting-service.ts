/**
 * Shared Authoritative Paystack Financial Posting, MoMo Initiation & Recovery Service.
 *
 * Single authoritative recognition path for:
 *  - Existing Parent Portal "Pay Online" (`my-bills`)
 *  - Accountant-initiated "Request MoMo Payment" (MTN / ATMoney direct `pay_offline`, Telecel hosted checkout)
 *  - Signed, expiring transaction-specific Payment Links (`/pay/req/[token]`) & legacy `/pay/[recordId]`
 *  - Paystack Webhooks (`POST /api/webhooks/school-fees`)
 *  - On-demand verification (`POST /api/finance/paystack/verify`) & autonomous background recovery (`PAY-008`)
 *
 * Resolves PAY-001 through PAY-009 while preserving per-school merchant accounts, direct-to-school
 * settlement, the dedicated Online Till (`tills/online-${schoolId}`), and existing receipt/DM flows.
 */
import crypto from 'crypto';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { getSchoolSecrets } from './school-secrets';
import { termStampOfRecord } from './term';
import { computeAuthoritativeBillStatus, isInactiveFinancialRecord } from './financial-lifecycle';
import { applyHeldCreditAfterBillingServer } from './credit-allocation-server';

export type MoMoProviderCode = 'mtn' | 'atl' | 'vod';

export type PaystackFeePolicy = 'school_borne' | 'parent_borne';

export type PaystackProviderStatus =
  | 'initiated'
  | 'awaiting_authorisation'
  | 'processing'
  | 'requires_private_checkout'
  | 'unsupported_auth_requires_checkout'
  | 'uncertain'
  | 'success'
  | 'failed'
  | 'expired'
  | 'cancelled'
  | 'refund_pending'
  | 'refunded';

export type PaystackPostingStatus = 'unposted' | 'posted' | 'posting_failed' | 'reconciliation_exception' | 'not_applicable';
export type PaystackSettlementStatus = 'not_applicable' | 'pending_settlement' | 'settled' | 'exception';

export interface PaystackTransactionPayload {
  reference: string;
  status: string; // 'success' | 'failed' | 'abandoned' | 'ongoing' | 'pending' | 'queued' | ...
  amount: number; // integer pesewas
  currency: string; // must be 'GHS'
  fees?: number; // integer pesewas charged by Paystack
  channel?: string; // 'mobile_money' | 'card' | ...
  paid_at?: string;
  gateway_response?: string;
  metadata?: Record<string, any>;
  customer?: { email?: string; phone?: string };
}

export interface PaystackApiAdapter {
  chargeMoMo(secretKey: string, payload: Record<string, any>): Promise<any>;
  initializeTransaction(secretKey: string, payload: Record<string, any>): Promise<any>;
  verifyTransaction(secretKey: string, reference: string): Promise<any>;
  sendSms?(apiKey: string, params: { senderId: string; to: string; message: string }): Promise<void>;
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const toPesewas = (ghs: number): number => Math.round((Number(ghs) + Number.EPSILON) * 100);
export const fromPesewas = (pesewas: number): number => r2(Number(pesewas || 0) / 100);

export const ACTIVE_UNRESOLVED_PROVIDER_STATUSES: PaystackProviderStatus[] = [
  'initiated',
  'awaiting_authorisation',
  'processing',
  'uncertain',
];

export const DEFINITIVE_FAILURE_PAYSTACK_STATUSES = new Set(['failed', 'abandoned', 'reversed']);

export function normalizeGhanaMoMoPhone(raw: string): string | null {
  const digits = String(raw || '').replace(/\D+/g, '');
  if (digits.length === 10 && digits.startsWith('0')) return digits;
  if (digits.length === 12 && digits.startsWith('233')) return `0${digits.slice(3)}`;
  if (digits.length === 9 && /^[25]\d{8}$/.test(digits)) return `0${digits}`;
  return null;
}

export function maskPhone(phone: string): string {
  const d = String(phone || '').replace(/\D+/g, '');
  if (d.length < 7) return '••••';
  return `${d.slice(0, 3)}***${d.slice(-4)}`;
}

/** Minimize publicly displayed student name on unauthenticated payment links (PAY-009). */
export function maskStudentNamePublic(fullName: string): string {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Student';
  if (parts.length === 1) return `${parts[0][0]}.`;
  const last = parts[parts.length - 1];
  const firstInitial = parts[0][0];
  return `${firstInitial}. ${last}`;
}

export const PAYSTACK_NOT_FOUND_GRACE_MS = 30 * 60 * 1000; // 30 minutes past expiresAt
export const PAYSTACK_NOT_FOUND_FALLBACK_AGE_MS = 60 * 60 * 1000; // 60 minutes past createdAt if expiresAt missing

/**
 * Detect whether a Paystack verify response authoritatively reports that the transaction
 * reference does not exist at Paystack (PAY-F11).
 */
export function isPaystackReferenceNotFound(verified: any): boolean {
  if (!verified || typeof verified !== 'object') return false;
  const pStatus = String(verified?.data?.status || '').trim().toLowerCase();
  if (pStatus) return false; // Paystack returned an actual transaction status
  if (verified.status === false) {
    const code = String(verified?.code || verified?.data?.code || '').trim().toLowerCase();
    const msg = String(verified?.message || verified?.data?.message || '').trim().toLowerCase();
    if (
      code === 'transaction_not_found' ||
      /not\s+found|does\s+not\s+exist|invalid\s+.*reference|no\s+transaction/i.test(msg)
    ) {
      return true;
    }
  }
  return false;
}

function parseTimestampMs(val: any): number | null {
  if (!val) return null;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const ms = Date.parse(val);
    return Number.isFinite(ms) ? ms : null;
  }
  if (val instanceof Date) {
    const ms = val.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof val?.toMillis === 'function') return val.toMillis();
  if (typeof val?.toDate === 'function') return val.toDate().getTime();
  if (typeof val?._seconds === 'number') return val._seconds * 1000;
  if (typeof val?.seconds === 'number') return val.seconds * 1000;
  return null;
}

/**
 * Determine whether a paymentRequest is past its expiry + grace window so an authoritative
 * Paystack "reference not found" response may safely close it as `expired` / `not_applicable`
 * without ever closing a fresh in-flight request (PAY-F11).
 */
export function isPastNotFoundExpiryGrace(
  reqDoc: Record<string, any> | null | undefined,
  nowMs: number = Date.now(),
  graceMs: number = PAYSTACK_NOT_FOUND_GRACE_MS,
): boolean {
  if (!reqDoc) return false;
  const expiresMs = parseTimestampMs(reqDoc.expiresAt);
  if (expiresMs !== null) {
    return nowMs >= expiresMs + graceMs;
  }
  const createdMs = parseTimestampMs(reqDoc.createdAt);
  if (createdMs !== null) {
    return nowMs >= createdMs + Math.max(graceMs, PAYSTACK_NOT_FOUND_FALLBACK_AGE_MS);
  }
  return false;
}

export function providerDisplayName(code: MoMoProviderCode): string {
  if (code === 'mtn') return 'MTN MoMo';
  if (code === 'atl') return 'ATMoney';
  return 'Telecel Cash';
}

/**
 * Compute authoritative integer-pesewa principal, disclosed parent fee, estimated provider fee,
 * expected school net settlement, and gross charge amount under the school's configured fee policy
 * (Section 4 & PAY-F03).
 *
 * When the school selects `parent_borne` (and Paystack is NOT already adding customer fees at checkout),
 * applies exact integer-pesewa gross-up so that when Paystack deducts its percentage (plus optional
 * fixed fee, subject to optional cap) from the GROSS amount paid by the parent, the school's net
 * settlement is at least 100% of the intended school fee principal:
 *
 *   smallest integer G >= P such that G - fee(G) >= P
 *   where fee(G) = min(round(G * r / 100) + fixedFeePesewas, feeCapPesewas)
 *
 * Example: P = 50000 (GH₵500.00), r = 1.95% -> G = 50994 (GH₵509.94),
 *          fee(50994) = round(994.383) = 994 (GH₵9.94), net = 50000 (GH₵500.00).
 *
 * Never hardcodes 1.95% as a permanent fee; respects school-configured rates and prevents
 * double-charging when `paystackAlreadyChargesCustomer === true`.
 */
export function computePaystackChargeBreakdown(params: {
  principalPesewas: number;
  feePolicy?: PaystackFeePolicy;
  configuredFeeRatePercent?: number;
  fixedFeePesewas?: number;
  feeCapPesewas?: number;
  paystackAlreadyChargesCustomer?: boolean;
}): {
  feePolicy: PaystackFeePolicy;
  principalPesewas: number;
  disclosedParentFeePesewas: number;
  estimatedProviderFeePesewas: number;
  expectedSchoolNetPesewas: number;
  grossChargePesewas: number;
  studentCreditPesewas: number;
} {
  const principalPesewas = Math.max(0, Math.round(Number(params.principalPesewas) || 0));
  const feePolicy: PaystackFeePolicy = params.feePolicy === 'parent_borne' ? 'parent_borne' : 'school_borne';
  const rawRate = Number(params.configuredFeeRatePercent || 0);
  const ratePct = Number.isFinite(rawRate) && rawRate > 0 && rawRate < 15 ? rawRate : 0;
  const rawFixed = Math.round(Number(params.fixedFeePesewas || 0));
  const fixedP = Number.isFinite(rawFixed) && rawFixed > 0 ? rawFixed : 0;
  const rawCap = Math.round(Number(params.feeCapPesewas || 0));
  const capP = Number.isFinite(rawCap) && rawCap > 0 ? rawCap : 0;

  const calcProviderFee = (grossP: number): number => {
    if (grossP <= 0) return 0;
    const pctFee = ratePct > 0 ? Math.round((grossP * ratePct) / 100) : 0;
    const combined = pctFee + fixedP;
    return capP > 0 ? Math.min(combined, capP) : combined;
  };

  if (
    principalPesewas > 0 &&
    feePolicy === 'parent_borne' &&
    !params.paystackAlreadyChargesCustomer &&
    (ratePct > 0 || fixedP > 0)
  ) {
    // Exact integer-pesewa gross-up (PAY-F03): smallest G >= P such that G - calcProviderFee(G) >= P
    let grossP =
      ratePct > 0
        ? Math.ceil((principalPesewas + fixedP) / (1 - ratePct / 100))
        : principalPesewas + fixedP;
    if (capP > 0 && grossP > principalPesewas + capP) {
      grossP = principalPesewas + capP;
    }
    if (grossP < principalPesewas) grossP = principalPesewas;

    // Exact deterministic boundary refinement (handles half-up rounding boundaries)
    let guard = 0;
    while (grossP - calcProviderFee(grossP) < principalPesewas && guard < 20) {
      grossP += 1;
      guard += 1;
    }
    guard = 0;
    while (grossP > principalPesewas && grossP - 1 - calcProviderFee(grossP - 1) >= principalPesewas && guard < 20) {
      grossP -= 1;
      guard += 1;
    }

    const estimatedProviderFeePesewas = calcProviderFee(grossP);
    const disclosedParentFeePesewas = grossP - principalPesewas;
    const expectedSchoolNetPesewas = Math.max(0, grossP - estimatedProviderFeePesewas);

    return {
      feePolicy,
      principalPesewas,
      disclosedParentFeePesewas,
      estimatedProviderFeePesewas,
      expectedSchoolNetPesewas,
      grossChargePesewas: grossP,
      studentCreditPesewas: principalPesewas,
    };
  }

  const estimatedProviderFeePesewas =
    feePolicy === 'school_borne' ? calcProviderFee(principalPesewas) : 0;

  return {
    feePolicy,
    principalPesewas,
    disclosedParentFeePesewas: 0,
    estimatedProviderFeePesewas,
    expectedSchoolNetPesewas: Math.max(0, principalPesewas - estimatedProviderFeePesewas),
    grossChargePesewas: principalPesewas,
    studentCreditPesewas: principalPesewas,
  };
}

function linkSigningSecret(): string {
  return (
    process.env.BILLING_PREVIEW_SIGNING_SECRET ||
    process.env.PAYSTACK_LINK_SIGNING_SECRET ||
    process.env.FIREBASE_PRIVATE_KEY ||
    'gam-edu-paystack-link-dev-key'
  );
}

/** Sign a compact, tamper-resistant token for `/pay/req/[token]` (PAY-009). */
export function signPaymentLinkToken(params: {
  reference: string;
  schoolId: string;
  expiresAtIso: string;
}): string {
  const payload = Buffer.from(
    JSON.stringify({ r: params.reference, s: params.schoolId, e: params.expiresAtIso }),
    'utf8',
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', linkSigningSecret()).update(payload, 'utf8').digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyPaymentLinkToken(
  token: string,
  nowMs: number = Date.now(),
): { valid: true; reference: string; schoolId: string; expiresAtIso: string } | { valid: false; reason: string } {
  const dot = String(token || '').lastIndexOf('.');
  if (dot <= 0) return { valid: false, reason: 'malformed' };
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expectedSig = crypto.createHmac('sha256', linkSigningSecret()).update(payload, 'utf8').digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: 'invalid_signature' };
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed?.r || !parsed?.s || !parsed?.e) return { valid: false, reason: 'malformed' };
    const expMs = Date.parse(String(parsed.e));
    if (!Number.isFinite(expMs) || nowMs > expMs) return { valid: false, reason: 'expired' };
    return { valid: true, reference: String(parsed.r), schoolId: String(parsed.s), expiresAtIso: String(parsed.e) };
  } catch {
    return { valid: false, reason: 'malformed' };
  }
}

/** Default live HTTP adapter to Paystack REST API (overridable in tests with mocks). */
export const defaultPaystackAdapter: PaystackApiAdapter = {
  async chargeMoMo(secretKey, payload) {
    const res = await fetch('https://api.paystack.co/charge', {
      method: 'POST',
      headers: { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await res.json();
  },
  async initializeTransaction(secretKey, payload) {
    const res = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await res.json();
  },
  async verifyTransaction(secretKey, reference) {
    const res = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${secretKey}` },
    });
    return await res.json();
  },
  async sendSms(apiKey, { senderId, to, message }) {
    await fetch('https://sms.arkesel.com/api/v2/sms/send', {
      method: 'POST',
      headers: { 'api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sender: senderId.slice(0, 11), message, recipients: [to] }),
    });
  },
};

export interface PostVerifiedPaystackResult {
  posted: boolean;
  alreadyProcessed: boolean;
  reconciliationException?: string;
  reference: string;
  receiptId?: string;
  appliedRecordId?: string;
  studentCreditAmount?: number;
  grossAmount?: number;
  processingFee?: number;
  expectedNetSettlement?: number;
  remainingStudentBalance?: number;
}

/**
 * Shared Authoritative Paystack Financial Posting Engine (PAY-001..PAY-004, Section 13 & 14).
 *
 * Atomically enforces:
 *  - Strict `status === 'success'` and `currency === 'GHS'` validation (PAY-001)
 *  - School & student match against authorized paymentRequest and financialRecord (PAY-004)
 *  - Exactly-once recognition via `paystackEvents/{reference}` inside Firestore transaction
 *  - Authoritative status via `computeAuthoritativeBillStatus` (PAY-002)
 *  - Dedicated `tills/online-${schoolId}` credit (zero impact on physical cash drawers)
 *  - Controlled allocation / holding credit if target bill was archived, settled, or voided
 *  - Isolated post-commit Parent DM & optional school-configured SMS receipt (zero duplicate posting)
 */
export async function postVerifiedPaystackPayment(params: {
  db: Firestore;
  schoolId: string;
  paystackData: PaystackTransactionPayload;
  source: 'webhook' | 'verify_api' | 'background_recovery';
  adapter?: PaystackApiAdapter;
}): Promise<PostVerifiedPaystackResult> {
  const { db, schoolId, paystackData, source, adapter = defaultPaystackAdapter } = params;
  const reference = String(paystackData?.reference || '').trim();
  if (!reference) throw new Error('Missing Paystack transaction reference.');

  // PAY-001: Validate authoritative provider success & GHS currency
  if (String(paystackData.status || '').toLowerCase() !== 'success') {
    throw new Error(`Paystack transaction ${reference} is not successful (status="${paystackData.status}").`);
  }
  const currency = String(paystackData.currency || '').trim().toUpperCase();
  if (currency !== 'GHS') {
    throw new Error(`Unsupported Paystack currency "${currency || 'missing'}". Only GHS is accepted.`);
  }
  const grossPesewas = Math.round(Number(paystackData.amount || 0));
  if (!Number.isFinite(grossPesewas) || grossPesewas <= 0) {
    throw new Error(`Invalid Paystack amount (${paystackData.amount}) for ${reference}.`);
  }
  const processingFeePesewas = Math.max(0, Math.round(Number(paystackData.fees || 0)));
  const expectedNetSettlementPesewas = Math.max(0, grossPesewas - processingFeePesewas);

  const grossAmount = fromPesewas(grossPesewas);
  const processingFee = fromPesewas(processingFeePesewas);
  const expectedNetSettlement = fromPesewas(expectedNetSettlementPesewas);
  const channel = String(paystackData.channel || 'online').toLowerCase();

  const reqRef = db.collection('paymentRequests').doc(reference);
  const eventRef = db.collection('paystackEvents').doc(reference);
  const onlineTillRef = db.collection('tills').doc(`online-${schoolId}`);
  const safeRef = reference.replace(/[^A-Za-z0-9_-]/g, '');
  // PAY-F04: GAMMOMO_<ms>_<hex> references share their first 12 characters for ~11 days, so the receipt number is taken from the
  // random tail (still deterministic per reference, so recovery and webhook re-delivery produce the same number).
  const receiptId = `ONLINE-${safeRef.slice(-12).toUpperCase()}`;

  const txOutcome = await db.runTransaction(async t => {
    const [eventSnap, reqSnap] = await t.getAll(eventRef, reqRef);
    if (eventSnap.exists) {
      const ev = eventSnap.data() as any;
      return {
        alreadyProcessed: true,
        posted: false,
        receiptId: ev?.receiptId || receiptId,
        appliedRecordId: ev?.appliedToRecordId,
        studentCreditAmount: Number(ev?.studentCreditAmount ?? ev?.amount ?? grossAmount),
        grossAmount: Number(ev?.grossAmount ?? ev?.amount ?? grossAmount),
        processingFee: Number(ev?.processingFee ?? processingFee),
        expectedNetSettlement: Number(ev?.expectedNetSettlement ?? expectedNetSettlement),
      };
    }

    const reqDoc = reqSnap.exists ? (reqSnap.data() as any) : null;
    // Validate against authoritative server paymentRequest if one exists (never rely solely on client metadata)
    const meta = paystackData.metadata || {};
    const authSchoolId = reqDoc ? String(reqDoc.schoolId || '') : String(meta.schoolId || schoolId);
    const authStudentId = reqDoc ? String(reqDoc.studentId || '') : String(meta.studentId || '');
    const requestedRecordId = reqDoc
      ? String(reqDoc.recordId || '')
      : String(meta.recordId || '');

    if (authSchoolId !== schoolId) {
      throw new Error(`School mismatch on Paystack reference ${reference}: expected ${schoolId}, got ${authSchoolId}.`);
    }
    if (!authStudentId) {
      throw new Error(`Missing studentId on Paystack reference ${reference}.`);
    }

    // Student credit principal: if parent-borne fee was explicitly added on paymentRequest,
    // credit the principal (not the processing fee) to the student's account; otherwise credit gross.
    let studentCreditPesewas = grossPesewas;
    let reconciliationException: string | undefined;
    if (reqDoc) {
      const expectedGross = Number(reqDoc.grossChargePesewas || 0);
      const expectedPrincipal = Number(reqDoc.studentCreditPesewas || reqDoc.principalPesewas || 0);
      if (expectedGross > 0 && Math.abs(grossPesewas - expectedGross) > 1) {
        reconciliationException = `Paid gross (${fromPesewas(grossPesewas)}) differs from requested gross (${fromPesewas(expectedGross)}). Credited actual received principal.`;
      } else if (expectedPrincipal > 0 && expectedPrincipal <= grossPesewas) {
        studentCreditPesewas = expectedPrincipal;
      }
    }
    const studentCreditAmount = fromPesewas(studentCreditPesewas);

    // Resolve target financialRecord safely (PAY-004 + Section 13: never lose recognised funds!)
    let targetRef: FirebaseFirestore.DocumentReference | null = null;
    let targetData: any = null;

    if (requestedRecordId) {
      const origRef = db.collection('financialRecords').doc(requestedRecordId);
      const origSnap = await t.get(origRef);
      if (origSnap.exists) {
        const orig = origSnap.data() as any;
        if (orig.schoolId && orig.schoolId !== schoolId) {
          throw new Error(`Target bill ${requestedRecordId} does not belong to school ${schoolId}.`);
        }
        if (orig.studentId && String(orig.studentId) !== authStudentId) {
          reconciliationException = `Bill ${requestedRecordId} belongs to student ${orig.studentId}, not ${authStudentId}. Recorded as unallocated credit for ${authStudentId}.`;
        } else if (orig.isArchived === true && orig.carriedForwardToTermId && orig.studentId) {
          const abfRef = db.collection('financialRecords').doc(`abf_${orig.studentId}_${orig.carriedForwardToTermId}`);
          const cbfRef = db.collection('financialRecords').doc(`cbf_${orig.studentId}_${orig.carriedForwardToTermId}`);
          const [abfSnap, cbfSnap] = await t.getAll(abfRef, cbfRef);
          if (abfSnap.exists) {
            targetRef = abfRef;
            targetData = abfSnap.data();
          } else if (cbfSnap.exists) {
            targetRef = cbfRef;
            targetData = cbfSnap.data();
          } else {
            reconciliationException = `Original bill ${requestedRecordId} was archived without a carried-forward target; credited to holding record.`;
          }
        } else if (isInactiveFinancialRecord(orig)) {
          reconciliationException = `Original bill ${requestedRecordId} is ${orig.status || 'voided'}; credited to unallocated Paystack holding record so funds are preserved.`;
        } else {
          targetRef = origRef;
          targetData = orig;
        }
      } else {
        reconciliationException = `Original bill ${requestedRecordId} no longer exists; credited to unallocated Paystack holding record.`;
      }
    }

    // If no specific recordId (student-level MoMo payment) or target bill was voided/missing,
    // find the student's oldest open unpaid bill, else create a controlled Paystack Credit Holding record.
    if (!targetRef) {
      const openBillsSnap = await db
        .collection('financialRecords')
        .where('schoolId', '==', schoolId)
        .where('studentId', '==', authStudentId)
        .get();
      const openUnpaid = openBillsSnap.docs
        .map(d => ({ ref: d.ref, data: d.data() as any }))
        .filter(({ data }) => {
          if (isInactiveFinancialRecord(data)) return false;
          const bal = r2(Number(data.billedAmount || 0) - Number(data.amountPaid || 0) - Number(data.waiverAmount || 0));
          return bal > 0.009;
        })
        .sort((a, b) => {
          const da = a.data.dueDate?.toMillis?.() || Date.parse(String(a.data.dueDate || '')) || 0;
          const dbMs = b.data.dueDate?.toMillis?.() || Date.parse(String(b.data.dueDate || '')) || 0;
          return da - dbMs;
        });

      if (openUnpaid.length > 0) {
        const freshSnap = await t.get(openUnpaid[0].ref);
        if (freshSnap.exists && !isInactiveFinancialRecord(freshSnap.data())) {
          targetRef = openUnpaid[0].ref;
          targetData = freshSnap.data();
        }
      }
    }

    if (!targetRef) {
      // Preserve recognised funds in an auditable Paystack Advance/Credit holding record (never drop funds!)
      const holdRef = db.collection('financialRecords').doc(`paystack_credit_${safeRef}`);
      const studentName = String(reqDoc?.studentName || meta.studentName || 'Student');
      targetRef = holdRef;
      targetData = {
        schoolId,
        studentId: authStudentId,
        studentName,
        type: 'Other',
        description: `Paystack Advance Credit (Ref: ${reference})`,
        billedAmount: 0,
        amountPaid: 0,
        waiverAmount: 0,
        status: 'Paid',
        isArchived: false,
        isAdvanceCreditHolding: true,
        reconciliationException: reconciliationException || null,
        createdAt: FieldValue.serverTimestamp(),
      };
      t.set(holdRef, targetData);
    }

    const currentPaid = Number(targetData?.amountPaid || 0);
    const billed = Number(targetData?.billedAmount || 0);
    const waiver = Number(targetData?.waiverAmount || 0);
    const newTotalPaid = r2(currentPaid + studentCreditAmount);
    const dueMs = targetData?.dueDate?.toMillis?.() || Date.parse(String(targetData?.dueDate || '')) || null;
    // PAY-002: Authoritative status calculation ('Paid' | 'Partially Paid' | 'Overdue' | 'Unpaid')
    const nextStatus = computeAuthoritativeBillStatus({
      billedAmount: billed,
      amountPaid: newTotalPaid,
      waiverAmount: waiver,
      dueDateMs: Number.isFinite(dueMs as number) ? (dueMs as number) : null,
    });

    t.update(targetRef, {
      amountPaid: newTotalPaid,
      status: nextStatus,
      lastPaymentDate: new Date(),
      lastPaymentId: receiptId,
    });

    const paymentRef = targetRef.collection('payments').doc(`ONLINE-${safeRef}`);
    const initiatedBy = reqDoc?.initiatedByName
      ? `${reqDoc.initiatedByName} (Paystack MoMo)`
      : 'Automated Online Payment';

    t.set(paymentRef, {
      id: receiptId,
      amount: studentCreditAmount,
      grossAmount,
      processingFee,
      expectedNetSettlement,
      currency: 'GHS',
      channel,
      method: channel === 'mobile_money' ? 'Paystack MoMo' : 'Paystack Online',
      paidAt: paystackData.paid_at ? new Date(paystackData.paid_at) : new Date(),
      processedById: reqDoc?.initiatedByUid || 'SYSTEM',
      processedByName: initiatedBy,
      schoolId,
      studentId: authStudentId,
      reference,
      paymentRequestId: reqDoc ? reference : null,
      feePolicy: reqDoc?.feePolicy || 'school_borne',
      notes: reqDoc
        ? `Verified Paystack ${providerDisplayName(reqDoc.provider || 'mtn')} payment (Ref: ${reference}).`
        : 'Processed via secure Paystack gateway.',
      ...(() => {
        const st = termStampOfRecord(targetData);
        return st ? { termId: st.termId, academicYear: st.academicYear } : {};
      })(),
    });

    // Dedicated Online Till (NEVER touches physical cash drawer)
    t.set(
      onlineTillRef,
      {
        schoolId,
        status: 'Open',
        accountantId: 'SYSTEM',
        accountantName: 'System (Online)',
        currentBalance: FieldValue.increment(studentCreditAmount),
        grossPaystackTotal: FieldValue.increment(grossAmount),
        paystackFeesTotal: FieldValue.increment(processingFee),
        expectedNetSettlementTotal: FieldValue.increment(expectedNetSettlement),
        updatedAt: new Date(),
        dateOpened: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );

    t.set(db.collection(`tills/online-${schoolId}/transactions`).doc(`ONLINE-${safeRef}`), {
      amount: studentCreditAmount,
      grossAmount,
      processingFee,
      expectedNetSettlement,
      channel,
      studentId: authStudentId,
      studentName: targetData?.studentName || reqDoc?.studentName || 'Student',
      timestamp: new Date(),
      type: 'Payment',
      description: `Paystack ${channel === 'mobile_money' ? 'MoMo' : 'Online'}: ${targetData?.description || 'School Fees'} (Ref: ${reference})`,
      status: 'Completed',
      schoolId,
      reference,
      initiatedByUid: reqDoc?.initiatedByUid || 'SYSTEM',
      initiatedByName: initiatedBy,
    });

    t.create(eventRef, {
      reference,
      type: 'school_fee_payment',
      source,
      schoolId,
      studentId: authStudentId,
      requestedRecordId: requestedRecordId || null,
      appliedToRecordId: targetRef.id,
      receiptId,
      amount: studentCreditAmount,
      studentCreditAmount,
      grossAmount,
      processingFee,
      expectedNetSettlement,
      currency: 'GHS',
      channel,
      reconciliationException: reconciliationException || null,
      processedAt: new Date(),
    });

    if (reqDoc) {
      const estimatedFeeP =
        typeof reqDoc.estimatedProviderFeePesewas === 'number'
          ? Math.round(reqDoc.estimatedProviderFeePesewas)
          : typeof reqDoc.disclosedParentFeePesewas === 'number' && reqDoc.feePolicy === 'parent_borne'
            ? Math.round(reqDoc.disclosedParentFeePesewas)
            : null;
      const feeEstimateVariancePesewas = estimatedFeeP !== null ? processingFeePesewas - estimatedFeeP : null;

      t.update(reqRef, {
        providerStatus: 'success',
        postingStatus: reconciliationException ? 'reconciliation_exception' : 'posted',
        settlementStatus: 'pending_settlement',
        grossAmount,
        studentCreditAmount,
        processingFee,
        paystackFeePesewas: processingFeePesewas,
        expectedNetSettlement,
        expectedNetSettlementPesewas,
        ...(feeEstimateVariancePesewas !== null ? { feeEstimateVariancePesewas } : {}),
        channel,
        receiptId,
        appliedToRecordId: targetRef.id,
        reconciliationException: reconciliationException || null,
        paidAt: paystackData.paid_at ? new Date(paystackData.paid_at) : new Date(),
        postedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    return {
      alreadyProcessed: false,
      posted: true,
      reconciliationException,
      receiptId,
      appliedRecordId: targetRef.id,
      studentId: authStudentId,
      studentName: targetData?.studentName || reqDoc?.studentName || 'Student',
      description: targetData?.description || 'School Fees',
      studentCreditAmount,
      grossAmount,
      processingFee,
      expectedNetSettlement,
      remainingOnBill: r2(Math.max(0, billed - newTotalPaid - waiver)),
      overpaidOnBill: r2(Math.max(0, newTotalPaid + waiver - billed)),
      parentPhone: reqDoc?.phone || null,
    };
  });

  if (txOutcome.alreadyProcessed) {
    return {
      posted: false,
      alreadyProcessed: true,
      reference,
      receiptId: txOutcome.receiptId,
      appliedRecordId: txOutcome.appliedRecordId,
      studentCreditAmount: txOutcome.studentCreditAmount,
      grossAmount: txOutcome.grossAmount,
      processingFee: txOutcome.processingFee,
      expectedNetSettlement: txOutcome.expectedNetSettlement,
    };
  }

  // Post-commit Step 1: Spread overpayment across student's other unpaid bills (non-blocking)
  if ((txOutcome as any).overpaidOnBill > 0.009) {
    try {
      const st = await db.collection('students').doc(String((txOutcome as any).studentId)).get();
      const sd: any = st.exists ? st.data() : {};
      await applyHeldCreditAfterBillingServer(db, schoolId, {
        ...sd,
        id: st.id,
        uid: sd.uid || (txOutcome as any).studentId,
        hasAccountCredit: true,
      });
    } catch (spreadErr) {
      console.warn('[Paystack] Overpayment allocation warning:', spreadErr);
    }
  }

  // Post-commit Step 2: Isolated Parent DM + optional school-configured Arkesel SMS (never duplicates posting!)
  try {
    await sendPaystackReceiptNotifications({
      db,
      schoolId,
      reference,
      studentId: (txOutcome as any).studentId,
      studentName: (txOutcome as any).studentName,
      description: (txOutcome as any).description,
      amountPaid: txOutcome.studentCreditAmount!,
      receiptId: txOutcome.receiptId!,
      parentPhone: (txOutcome as any).parentPhone,
      adapter,
    });
  } catch (notifyErr) {
    console.warn('[Paystack] Post-commit notification failed (payment remains posted):', notifyErr);
  }

  return {
    posted: true,
    alreadyProcessed: false,
    reconciliationException: (txOutcome as any).reconciliationException,
    reference,
    receiptId: txOutcome.receiptId,
    appliedRecordId: txOutcome.appliedRecordId,
    studentCreditAmount: txOutcome.studentCreditAmount,
    grossAmount: txOutcome.grossAmount,
    processingFee: txOutcome.processingFee,
    expectedNetSettlement: txOutcome.expectedNetSettlement,
  };
}

async function sendPaystackReceiptNotifications(params: {
  db: Firestore;
  schoolId: string;
  reference: string;
  studentId: string;
  studentName: string;
  description: string;
  amountPaid: number;
  receiptId: string;
  parentPhone?: string | null;
  adapter: PaystackApiAdapter;
}) {
  const { db, schoolId, reference, studentId, studentName, description, amountPaid, receiptId, parentPhone, adapter } = params;
  const eventRef = db.collection('paystackEvents').doc(reference);
  const evSnap = await eventRef.get();
  if (evSnap.exists && evSnap.data()?.notificationSentAt) return; // deduplicate notifications

  const [schoolSnap, settingsSnap, parentsSnap] = await Promise.all([
    db.collection('schools').doc(schoolId).get(),
    db.collection('schoolSettings').doc(schoolId).get(),
    db.collection('parents').where('schoolId', '==', schoolId).where('studentIds', 'array-contains', studentId).get(),
  ]);
  const schoolName = schoolSnap.data()?.name || settingsSnap.data()?.name || 'Your School';
  const autoSms = settingsSnap.data()?.paystackAutoSmsReceipt === true;

  // 1. Existing in-app Parent DM notification
  const senderUid = 'SYSTEM';
  const senderName = 'System Automated Online Payment';
  for (const parentDoc of parentsSnap.docs) {
    const parentData = parentDoc.data();
    const parentId = parentDoc.id;
    const parentName = `${parentData.firstName || ''} ${parentData.lastName || ''}`.trim() || 'Parent';
    const chatsSnap = await db
      .collection('direct_messages')
      .where('schoolId', '==', schoolId)
      .where('participants', 'array-contains', parentId)
      .get();
    const existing = chatsSnap.docs.find(d => !d.data().isGroup && d.data().participants?.includes(senderUid));
    let chatId = existing?.id || '';
    if (!chatId) {
      const newChatRef = await db.collection('direct_messages').add({
        participants: [senderUid, parentId],
        participantDetails: {
          [senderUid]: { name: senderName, role: 'System', photoURL: null },
          [parentId]: { name: parentName, role: 'Parent', photoURL: parentData.photoURL || null },
        },
        lastMessage: `Payment acknowledged: GH₵${amountPaid.toFixed(2)}`,
        lastMessageTime: FieldValue.serverTimestamp(),
        unreadCount: { [parentId]: 1, [senderUid]: 0 },
        schoolId,
        isGroup: false,
      });
      chatId = newChatRef.id;
    }
    const msgText =
      `Dear ${parentName},\n\n` +
      `Payment of GH₵${amountPaid.toFixed(2)} for ${description} (${studentName}) has been confirmed.\n` +
      `Receipt Reference: ${receiptId}\n\n` +
      `Thank you.\n${schoolName}`;
    await db.collection(`direct_messages/${chatId}/messages`).add({
      text: msgText,
      senderId: senderUid,
      createdAt: FieldValue.serverTimestamp(),
      type: 'text',
      status: 'sent',
    });
    await db.collection('direct_messages').doc(chatId).update({
      lastMessage: `Payment acknowledged: GH₵${amountPaid.toFixed(2)}`,
      lastMessageTime: FieldValue.serverTimestamp(),
      [`unreadCount.${parentId}`]: FieldValue.increment(1),
    });
  }

  // 2. Optional school-configured Arkesel SMS receipt (subject to smsApiKey & credits; privacy-minimised)
  if (autoSms && adapter.sendSms) {
    const secrets = await getSchoolSecrets(db, schoolId);
    const recipient = normalizeGhanaMoMoPhone(parentPhone || parentsSnap.docs[0]?.data()?.phone || '');
    if (secrets.smsApiKey && recipient) {
      const smsMsg = `${schoolName}: Receipt ${receiptId} — GH₵${amountPaid.toFixed(2)} received for ${maskStudentNamePublic(studentName)}. Thank you.`;
      await adapter.sendSms(secrets.smsApiKey, {
        senderId: String(settingsSnap.data()?.smsSenderId || schoolName).replace(/[^A-Za-z0-9 ]/g, '').slice(0, 11) || 'GAMEDU',
        to: recipient,
        message: smsMsg,
      });
    }
  }

  await eventRef.update({ notificationSentAt: FieldValue.serverTimestamp() });
}

/**
 * PAY-006 Guard + Accountant-Initiated MoMo Payment Request.
 *
 * - For MTN (`mtn`) & ATMoney (`atl`): calls Paystack `POST /charge` -> `pay_offline` (direct handset prompt).
 *   If Paystack unexpectedly returns `send_otp` / unsupported auth -> fails safely to `unsupported_auth_requires_checkout`
 *   and NEVER exposes an OTP box to the accountant.
 * - For Telecel (`vod`): goes directly to `POST /transaction/initialize` (hosted checkout) so zero abandoned
 *   `send_otp` Charge is ever created.
 * - Before creating any new request for a student, authoritatively verifies any unresolved existing request
 *   with Paystack (`GET /transaction/verify/:reference`) to prevent overlapping double charges (PAY-006).
 */
export async function initiateAccountantMoMoPayment(params: {
  db: Firestore;
  caller: { uid: string; name: string; role: string };
  schoolId: string;
  studentId: string;
  recordId?: string;
  amountGhs: number;
  phone: string;
  provider: MoMoProviderCode;
  parentConsented: boolean;
  adapter?: PaystackApiAdapter;
}): Promise<{
  reference: string;
  provider: MoMoProviderCode;
  providerStatus: PaystackProviderStatus;
  displayText: string;
  grossChargeAmount: number;
  studentCreditAmount: number;
  disclosedParentFee: number;
  feePolicy: PaystackFeePolicy;
  privateCheckoutToken?: string;
  authorizationUrl?: string;
  accessCode?: string;
  customerVerificationRequired?: boolean;
  alreadyPaidByExistingRequest?: PostVerifiedPaystackResult;
}> {
  const { db, caller, schoolId, studentId, recordId, amountGhs, phone, provider, parentConsented, adapter = defaultPaystackAdapter } = params;

  if (!parentConsented) {
    const err: any = new Error('Parent consent confirmation is required before sending a MoMo payment prompt.');
    err.statusCode = 400;
    throw err;
  }
  const normalizedPhone = normalizeGhanaMoMoPhone(phone);
  if (!normalizedPhone) {
    const err: any = new Error('Enter a valid 10-digit Ghana Mobile Money number (e.g. 0241234567).');
    err.statusCode = 400;
    throw err;
  }
  if (!['mtn', 'atl', 'vod'].includes(provider)) {
    const err: any = new Error('Select a supported Mobile Money provider (MTN MoMo, ATMoney, or Telecel Cash).');
    err.statusCode = 400;
    throw err;
  }
  const principalPesewas = toPesewas(amountGhs);
  if (!Number.isFinite(principalPesewas) || principalPesewas < 100 || principalPesewas > 50_000_000) {
    const err: any = new Error('Payment amount must be between GH₵1.00 and GH₵500,000.00.');
    err.statusCode = 400;
    throw err;
  }

  const [settingsSnap, studentSnap, secrets] = await Promise.all([
    db.collection('schoolSettings').doc(schoolId).get(),
    db.collection('students').doc(studentId).get(),
    getSchoolSecrets(db, schoolId),
  ]);
  const settings = (settingsSnap.exists ? settingsSnap.data() : {}) as any;
  if (!settings?.enablePaystack || !settings?.paystackPubKey || !secrets.paystackSecKey) {
    const err: any = new Error('Paystack is not fully configured for this school. Check Admin -> School Profile.');
    err.statusCode = 400;
    throw err;
  }
  if (settings?.enableAccountantMoMo !== true) {
    const err: any = new Error('Accountant-initiated MoMo collections are not enabled for this school. Enable it in Admin -> School Profile -> Paystack Settings.');
    err.statusCode = 403;
    throw err;
  }
  if (!studentSnap.exists) {
    const err: any = new Error('Student not found.');
    err.statusCode = 404;
    throw err;
  }
  const student = studentSnap.data() as any;
  if (student.schoolId && student.schoolId !== schoolId) {
    const err: any = new Error('Cross-school payment initiation is forbidden.');
    err.statusCode = 403;
    throw err;
  }
  const studentName = `${student.firstName || ''} ${student.lastName || ''}`.trim() || student.name || studentId;

  // PAY-006: Authoritatively check any existing unresolved paymentRequests for this student BEFORE creating a new one!
  const existingReqsSnap = await db
    .collection('paymentRequests')
    .where('schoolId', '==', schoolId)
    .where('studentId', '==', studentId)
    .get();
  let supersedesRequestId: string | null = null;

  for (const d of existingReqsSnap.docs) {
    const prev = d.data() as any;
    if (prev.postingStatus === 'posted') continue;
    if (!ACTIVE_UNRESOLVED_PROVIDER_STATUSES.includes(prev.providerStatus)) continue;

    // Query Paystack authoritatively before allowing any replacement
    let verified: any = null;
    try {
      verified = await adapter.verifyTransaction(secrets.paystackSecKey, prev.reference);
    } catch {
      const err: any = new Error(
        `Previous payment request (${prev.reference}) has an uncertain status at Paystack. Wait for background verification before starting another prompt.`,
      );
      err.statusCode = 409;
      throw err;
    }

    const pStatus = String(verified?.data?.status || '').toLowerCase();
    if (pStatus === 'success') {
      const posted = await postVerifiedPaystackPayment({
        db,
        schoolId,
        paystackData: verified.data,
        source: 'verify_api',
        adapter,
      });
      return {
        reference: prev.reference,
        provider: prev.provider || provider,
        providerStatus: 'success',
        displayText: `Previous payment (${prev.reference}) was already completed at Paystack and has now been credited automatically.`,
        grossChargeAmount: posted.grossAmount || fromPesewas(principalPesewas),
        studentCreditAmount: posted.studentCreditAmount || fromPesewas(principalPesewas),
        disclosedParentFee: 0,
        feePolicy: prev.feePolicy || 'school_borne',
        alreadyPaidByExistingRequest: posted,
      };
    }

    if (DEFINITIVE_FAILURE_PAYSTACK_STATUSES.has(pStatus)) {
      await d.ref.update({
        providerStatus: pStatus === 'abandoned' ? 'expired' : 'failed',
        postingStatus: 'not_applicable', // PAY-F07: closed requests leave the recovery query
        gatewayResponse: String(verified?.data?.gateway_response || pStatus),
        updatedAt: FieldValue.serverTimestamp(),
      });
      supersedesRequestId = prev.reference;
    } else if (isPaystackReferenceNotFound(verified) && isPastNotFoundExpiryGrace(prev)) {
      // PAY-F11: Request never reached Paystack and is past expiresAt + grace window -> close safely
      // so legitimate future Accountant MoMo prompts are not permanently blocked.
      await d.ref.update({
        providerStatus: 'expired',
        postingStatus: 'not_applicable',
        gatewayResponse: `${String(verified?.message || 'Reference not found at Paystack')} (closed past expiry grace — PAY-F11)`,
        expiredReason: 'provider_reference_not_found_past_grace',
        updatedAt: FieldValue.serverTimestamp(),
      });
      supersedesRequestId = prev.reference;
    } else {
      // Ongoing / pending / queued / fresh not-found / unknown — DO NOT allow overlapping attempt!
      await d.ref.update({
        providerStatus: 'uncertain',
        ...(isPaystackReferenceNotFound(verified)
          ? {
              gatewayResponse: String(verified?.message || 'Reference not yet visible at Paystack (within grace window)'),
              notFoundVerifyCount: FieldValue.increment(1),
            }
          : {}),
        updatedAt: FieldValue.serverTimestamp(),
      });
      const err: any = new Error(
        `An active MoMo payment request (${prev.reference}) is still pending or uncertain at Paystack. Confirm its final outcome before requesting another payment.`,
      );
      err.statusCode = 409;
      throw err;
    }
  }

  const breakdown = computePaystackChargeBreakdown({
    principalPesewas,
    feePolicy: settings.paystackFeePolicy,
    configuredFeeRatePercent: settings.paystackFeeRatePercent,
    fixedFeePesewas: settings.paystackFixedFeePesewas,
    feeCapPesewas: settings.paystackFeeCapPesewas,
    // PAY-F02: the Director policy saves paystackAlreadyChargesCustomer; paystackCustomerBearsFee was never written by any screen.
    paystackAlreadyChargesCustomer: settings.paystackAlreadyChargesCustomer === true || settings.paystackCustomerBearsFee === true,
  });

  const reference = `GAMMOMO_${Date.now()}_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const customerEmail = student.parentEmail || student.email || `parent-${studentId.slice(0, 8)}@gamedu.app`;
  const expiresAtIso = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  const metadata = {
    type: 'school_fee_payment',
    schoolId,
    studentId,
    studentName,
    recordId: recordId || null,
    paymentRequestId: reference,
    initiatedByUid: caller.uid,
    initiatedByName: caller.name,
    feePolicy: breakdown.feePolicy,
    principalPesewas: breakdown.principalPesewas,
  };

  // PAY-F09: Durably persist paymentRequests/{reference} BEFORE calling Paystack so that
  // a network timeout, 5xx, or server interruption after provider dispatch NEVER loses
  // local tracking, PAY-006 duplicate blocking, or PAY-008 background recovery.
  // If this local write fails, Paystack is NEVER called.
  const reqRef = db.collection('paymentRequests').doc(reference);
  await reqRef.set({
    reference,
    schoolId,
    studentId,
    studentName,
    recordId: recordId || null,
    provider,
    sourceChannel: 'accountant_momo',
    phoneMasked: maskPhone(normalizedPhone),
    phone: normalizedPhone,
    feePolicy: breakdown.feePolicy,
    principalPesewas: breakdown.principalPesewas,
    disclosedParentFeePesewas: breakdown.disclosedParentFeePesewas,
    estimatedProviderFeePesewas: breakdown.estimatedProviderFeePesewas,
    grossChargePesewas: breakdown.grossChargePesewas,
    studentCreditPesewas: breakdown.studentCreditPesewas,
    grossAmount: fromPesewas(breakdown.grossChargePesewas),
    studentCreditAmount: fromPesewas(breakdown.studentCreditPesewas),
    currency: 'GHS',
    providerStatus: 'initiated' as PaystackProviderStatus,
    postingStatus: 'unposted' as PaystackPostingStatus,
    settlementStatus: 'not_applicable' as PaystackSettlementStatus,
    displayText: 'Initiating payment request with Paystack...',
    authorizationUrl: null,
    accessCode: null,
    expiresAt: expiresAtIso,
    supersedesRequestId,
    parentConsented: true,
    initiatedByUid: caller.uid,
    initiatedByName: caller.name,
    initiatedByRole: caller.role,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  let providerStatus: PaystackProviderStatus = 'initiated';
  let displayText = '';
  let authorizationUrl: string | undefined;
  let accessCode: string | undefined;
  let privateCheckoutToken: string | undefined;

  if (provider === 'vod') {
    // Telecel Cash requires *110# voucher; route directly to Paystack Hosted Checkout (zero abandoned Charge!)
    let initRes: any;
    try {
      initRes = await adapter.initializeTransaction(secrets.paystackSecKey, {
        email: customerEmail,
        amount: breakdown.grossChargePesewas,
        currency: 'GHS',
        reference,
        channels: ['mobile_money'],
        metadata,
      });
    } catch (providerErr: any) {
      // PAY-F09: Provider transport/5xx/timeout uncertainty -> mark uncertain & keep unposted for recovery + PAY-006
      try {
        await reqRef.update({
          providerStatus: 'uncertain' as PaystackProviderStatus,
          postingStatus: 'unposted' as PaystackPostingStatus,
          gatewayResponse: String(providerErr?.message || 'Paystack connection/timeout error during Telecel initialization'),
          displayText: 'Payment initiation status is uncertain due to a connection error. Verify before retrying.',
          updatedAt: FieldValue.serverTimestamp(),
        });
      } catch {
        // Pre-written doc with providerStatus='initiated', postingStatus='unposted' remains durable for recovery
      }
      const err: any = new Error(
        `Telecel Cash checkout initiation (${reference}) encountered a network or gateway error and is now marked uncertain. Verify its status before retrying.`,
      );
      err.statusCode = 502;
      err.reference = reference;
      throw err;
    }

    if (!initRes?.status || !initRes?.data?.authorization_url) {
      // Definitive provider rejection -> close cleanly (PAY-F07)
      await reqRef.update({
        providerStatus: 'failed' as PaystackProviderStatus,
        postingStatus: 'not_applicable' as PaystackPostingStatus,
        gatewayResponse: String(initRes?.message || 'Could not initialize Telecel Cash hosted checkout.'),
        displayText: String(initRes?.message || 'Could not initialize Telecel Cash hosted checkout.'),
        updatedAt: FieldValue.serverTimestamp(),
      });
      const err: any = new Error(initRes?.message || 'Could not initialize Telecel Cash hosted checkout.');
      err.statusCode = 502;
      throw err;
    }
    providerStatus = 'requires_private_checkout';
    authorizationUrl = String(initRes.data.authorization_url);
    accessCode = String(initRes.data.access_code || '');
    privateCheckoutToken = signPaymentLinkToken({ reference, schoolId, expiresAtIso });
    displayText = 'Telecel Cash requires private voucher entry. Open the isolated Private Checkout screen for the parent or send the Payment Link.';
  } else {
    // MTN MoMo & ATMoney: direct Paystack Charge API (pay_offline handset prompt)
    let chargeRes: any;
    try {
      chargeRes = await adapter.chargeMoMo(secrets.paystackSecKey, {
        email: customerEmail,
        amount: breakdown.grossChargePesewas,
        currency: 'GHS',
        reference,
        mobile_money: { phone: normalizedPhone, provider },
        metadata,
      });
    } catch (providerErr: any) {
      // PAY-F09: Provider transport/5xx/timeout uncertainty -> mark uncertain & keep unposted for recovery + PAY-006
      try {
        await reqRef.update({
          providerStatus: 'uncertain' as PaystackProviderStatus,
          postingStatus: 'unposted' as PaystackPostingStatus,
          gatewayResponse: String(providerErr?.message || `Paystack connection/timeout error during ${providerDisplayName(provider)} charge`),
          displayText: 'MoMo prompt status is uncertain due to a connection error. Do not re-prompt until verified.',
          updatedAt: FieldValue.serverTimestamp(),
        });
      } catch {
        // Pre-written doc with providerStatus='initiated', postingStatus='unposted' remains durable for recovery
      }
      const err: any = new Error(
        `${providerDisplayName(provider)} payment request (${reference}) encountered a network or gateway error and is now marked uncertain. Verify its outcome before sending another prompt.`,
      );
      err.statusCode = 502;
      err.reference = reference;
      throw err;
    }

    const rawStatus = String(chargeRes?.data?.status || '').toLowerCase();
    if (!chargeRes?.status && rawStatus !== 'pay_offline' && rawStatus !== 'send_otp') {
      // Definitive provider rejection -> close cleanly (PAY-F07)
      await reqRef.update({
        providerStatus: 'failed' as PaystackProviderStatus,
        postingStatus: 'not_applicable' as PaystackPostingStatus,
        gatewayResponse: String(chargeRes?.message || `Paystack rejected ${providerDisplayName(provider)} request.`),
        displayText: String(chargeRes?.message || `Paystack rejected ${providerDisplayName(provider)} request.`),
        updatedAt: FieldValue.serverTimestamp(),
      });
      const err: any = new Error(chargeRes?.message || `Paystack rejected ${providerDisplayName(provider)} request.`);
      err.statusCode = 502;
      throw err;
    }
    if (rawStatus === 'pay_offline' || rawStatus === 'pending') {
      providerStatus = 'awaiting_authorisation';
      displayText =
        String(chargeRes?.data?.display_text || '').trim() ||
        `Prompt sent to ${maskPhone(normalizedPhone)}. Ask the parent to approve the ${providerDisplayName(provider)} prompt on their phone.`;
    } else if (rawStatus === 'success') {
      // Rare immediate test-mode success
      providerStatus = 'processing';
      displayText = 'Payment authorised. Finalising verification...';
    } else {
      // Paystack returned send_otp / send_pin / send_birthday on direct Charge API.
      // Never ask the accountant to collect parent OTPs/PINs!
      // Instead, close this uncompleted Charge API attempt cleanly (no PAY-006 lock-out) and
      // seamlessly initialize a fresh Paystack Hosted Checkout session (new GAMCHK_ reference,
      // durably pre-written per PAY-F09) so the parent completes verification privately in
      // Paystack's official checkout window right on the Accounts Office computer.
      const checkoutRef = `GAMCHK_${Date.now()}_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const checkoutReqRef = db.collection('paymentRequests').doc(checkoutRef);
      const checkoutMeta = { ...metadata, paymentRequestId: checkoutRef };

      // Durable pre-write BEFORE calling Paystack initializeTransaction (PAY-F09)
      await checkoutReqRef.set({
        reference: checkoutRef,
        schoolId,
        studentId,
        studentName,
        recordId: recordId || null,
        provider,
        sourceChannel: 'accountant_momo',
        phoneMasked: maskPhone(normalizedPhone),
        phone: normalizedPhone,
        feePolicy: breakdown.feePolicy,
        principalPesewas: breakdown.principalPesewas,
        disclosedParentFeePesewas: breakdown.disclosedParentFeePesewas,
        estimatedProviderFeePesewas: breakdown.estimatedProviderFeePesewas,
        grossChargePesewas: breakdown.grossChargePesewas,
        studentCreditPesewas: breakdown.studentCreditPesewas,
        grossAmount: fromPesewas(breakdown.grossChargePesewas),
        studentCreditAmount: fromPesewas(breakdown.studentCreditPesewas),
        currency: 'GHS',
        providerStatus: 'initiated' as PaystackProviderStatus,
        postingStatus: 'unposted' as PaystackPostingStatus,
        settlementStatus: 'not_applicable' as PaystackSettlementStatus,
        displayText: 'Preparing Paystack customer verification window...',
        authorizationUrl: null,
        accessCode: null,
        expiresAt: expiresAtIso,
        supersedesRequestId: reference,
        parentConsented: true,
        initiatedByUid: caller.uid,
        initiatedByName: caller.name,
        initiatedByRole: caller.role,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      let initRes: any = null;
      try {
        initRes = await adapter.initializeTransaction(secrets.paystackSecKey, {
          email: customerEmail,
          amount: breakdown.grossChargePesewas,
          currency: 'GHS',
          reference: checkoutRef,
          channels: ['mobile_money'],
          metadata: checkoutMeta,
        });
      } catch (initErr: any) {
        // Close the superseded direct-charge attempt and keep checkoutRef uncertain for recovery (PAY-F09)
        await reqRef.update({
          providerStatus: 'failed' as PaystackProviderStatus,
          postingStatus: 'not_applicable' as PaystackPostingStatus,
          gatewayResponse: `Direct charge required ${rawStatus || 'send_otp'}; transitioned to ${checkoutRef}`,
          updatedAt: FieldValue.serverTimestamp(),
        });
        try {
          await checkoutReqRef.update({
            providerStatus: 'uncertain' as PaystackProviderStatus,
            postingStatus: 'unposted' as PaystackPostingStatus,
            gatewayResponse: String(initErr?.message || 'Paystack connection/timeout error during verification checkout initialization'),
            displayText: 'Customer verification window could not be opened due to a connection error. Check status before retrying.',
            updatedAt: FieldValue.serverTimestamp(),
          });
        } catch {
          // Pre-written checkoutReqRef remains durable
        }
        const err: any = new Error(
          `Paystack customer verification initialization (${checkoutRef}) encountered a network error and is marked uncertain. Verify before retrying.`,
        );
        err.statusCode = 502;
        err.reference = checkoutRef;
        throw err;
      }

      if (initRes?.status && initRes?.data?.authorization_url) {
        // Close the initial direct-charge doc cleanly so it never blocks PAY-006 or crowds recovery
        await reqRef.update({
          providerStatus: 'failed' as PaystackProviderStatus,
          postingStatus: 'not_applicable' as PaystackPostingStatus,
          gatewayResponse: `Direct charge required ${rawStatus || 'send_otp'}; seamlessly transitioned to Paystack Hosted Checkout (${checkoutRef})`,
          displayText: 'Transitioned to Paystack customer verification window.',
          updatedAt: FieldValue.serverTimestamp(),
        });

        const checkoutUrl = String(initRes.data.authorization_url);
        const checkoutAccessCode = String(initRes.data.access_code || '');
        const checkoutToken = signPaymentLinkToken({ reference: checkoutRef, schoolId, expiresAtIso });
        const checkoutDisplay =
          `Paystack requires one-time customer verification for ${providerDisplayName(provider)}. ` +
          'Let the parent complete verification privately in the Paystack window — never ask for their SMS code or MoMo PIN.';

        await checkoutReqRef.update({
          providerStatus: 'requires_private_checkout' as PaystackProviderStatus,
          displayText: checkoutDisplay,
          authorizationUrl: checkoutUrl,
          accessCode: checkoutAccessCode || null,
          updatedAt: FieldValue.serverTimestamp(),
        });

        return {
          reference: checkoutRef,
          provider,
          providerStatus: 'requires_private_checkout',
          displayText: checkoutDisplay,
          grossChargeAmount: fromPesewas(breakdown.grossChargePesewas),
          studentCreditAmount: fromPesewas(breakdown.studentCreditPesewas),
          disclosedParentFee: fromPesewas(breakdown.disclosedParentFeePesewas),
          feePolicy: breakdown.feePolicy,
          privateCheckoutToken: checkoutToken,
          authorizationUrl: checkoutUrl,
          accessCode: checkoutAccessCode,
          customerVerificationRequired: true,
        };
      }

      // Hosted checkout fallback unavailable (e.g. non-checkout adapter): close unused checkoutRef and fail safely
      await checkoutReqRef.update({
        providerStatus: 'failed' as PaystackProviderStatus,
        postingStatus: 'not_applicable' as PaystackPostingStatus,
        gatewayResponse: String(initRes?.message || 'Hosted checkout fallback unavailable'),
        updatedAt: FieldValue.serverTimestamp(),
      });
      providerStatus = 'unsupported_auth_requires_checkout';
      displayText =
        'This transaction requires additional private verification by the provider. Do NOT ask the parent for an OTP/PIN; use Private Checkout or a Payment Link instead.';
    }
  }

  await reqRef.update({
    providerStatus,
    displayText,
    authorizationUrl: authorizationUrl || null,
    accessCode: accessCode || null,
    updatedAt: FieldValue.serverTimestamp(),
  });

  return {
    reference,
    provider,
    providerStatus,
    displayText,
    grossChargeAmount: fromPesewas(breakdown.grossChargePesewas),
    studentCreditAmount: fromPesewas(breakdown.studentCreditPesewas),
    disclosedParentFee: fromPesewas(breakdown.disclosedParentFeePesewas),
    feePolicy: breakdown.feePolicy,
    privateCheckoutToken,
    authorizationUrl,
    accessCode,
  };
}

/**
 * Authoritatively verify one Paystack reference & post if successful (PAY-003 / PAY-008).
 */
export async function verifyAndPostPaystackReference(params: {
  db: Firestore;
  schoolId: string;
  reference: string;
  source?: 'verify_api' | 'background_recovery';
  adapter?: PaystackApiAdapter;
}): Promise<{
  reference: string;
  providerStatus: PaystackProviderStatus;
  postingStatus: PaystackPostingStatus;
  postResult?: PostVerifiedPaystackResult;
  gatewayResponse?: string;
}> {
  const { db, schoolId, reference, source = 'verify_api', adapter = defaultPaystackAdapter } = params;
  const secrets = await getSchoolSecrets(db, schoolId);
  if (!secrets.paystackSecKey) {
    throw new Error(`No Paystack secret key configured for school ${schoolId}.`);
  }

  const reqRef = db.collection('paymentRequests').doc(reference);
  const reqSnap = await reqRef.get();
  if (reqSnap.exists && String(reqSnap.data()?.schoolId || '') !== schoolId) {
    const err: any = new Error('Cross-school payment verification is forbidden.');
    err.statusCode = 403;
    throw err;
  }

  const verified = await adapter.verifyTransaction(secrets.paystackSecKey, reference);
  const pStatus = String(verified?.data?.status || '').toLowerCase();
  const gatewayResponse = String(verified?.data?.gateway_response || verified?.message || '');

  if (pStatus === 'success') {
    const postResult = await postVerifiedPaystackPayment({
      db,
      schoolId,
      paystackData: verified.data,
      source,
      adapter,
    });
    return {
      reference,
      providerStatus: 'success',
      postingStatus: postResult.reconciliationException ? 'reconciliation_exception' : 'posted',
      postResult,
      gatewayResponse,
    };
  }

  const reqDoc = reqSnap.exists ? (reqSnap.data() as Record<string, any>) : null;
  let nextProviderStatus: PaystackProviderStatus = 'uncertain';
  let expiredReason: string | undefined;
  if (pStatus === 'failed' || pStatus === 'reversed') {
    nextProviderStatus = 'failed';
  } else if (pStatus === 'abandoned') {
    nextProviderStatus = 'expired';
  } else if (pStatus === 'ongoing' || pStatus === 'pending' || pStatus === 'queued') {
    nextProviderStatus = 'awaiting_authorisation';
  } else if (isPaystackReferenceNotFound(verified) && isPastNotFoundExpiryGrace(reqDoc)) {
    // PAY-F11: Reference never reached Paystack and is past expiresAt + grace window -> close safely
    nextProviderStatus = 'expired';
    expiredReason = 'provider_reference_not_found_past_grace';
  }

  if (reqSnap.exists) {
    await reqRef.update({
      providerStatus: nextProviderStatus,
      ...(nextProviderStatus === 'failed' || nextProviderStatus === 'expired' ? { postingStatus: 'not_applicable' } : {}),
      ...(expiredReason ? { expiredReason } : {}),
      ...(isPaystackReferenceNotFound(verified) && nextProviderStatus === 'uncertain'
        ? { notFoundVerifyCount: FieldValue.increment(1) }
        : {}),
      gatewayResponse: expiredReason
        ? `${gatewayResponse || 'Reference not found at Paystack'} (closed past expiry grace — PAY-F11)`
        : gatewayResponse,
      updatedAt: FieldValue.serverTimestamp(),
    });
  }

  return {
    reference,
    providerStatus: nextProviderStatus,
    postingStatus: nextProviderStatus === 'failed' || nextProviderStatus === 'expired' ? 'not_applicable' : 'unposted',
    gatewayResponse,
  };
}

/**
 * Bounded Autonomous Background Recovery Sweep (PAY-008).
 * Covers pending authorisation, uncertain status, delayed webhooks, and temporary posting failures.
 */
export async function recoverPendingPaystackRequests(params: {
  db: Firestore;
  schoolId?: string;
  maxItems?: number;
  adapter?: PaystackApiAdapter;
}): Promise<{ checked: number; posted: number; resolvedFailed: number; stillPending: number; errors: number }> {
  const { db, schoolId, maxItems = 25, adapter = defaultPaystackAdapter } = params;
  const baseQuery = schoolId
    ? db.collection('paymentRequests').where('schoolId', '==', schoolId)
    : db.collection('paymentRequests');
  const snap = await baseQuery.get();

  const candidates = snap.docs
    .map(d => ({ id: d.id, ...(d.data() as any) }))
    .filter(
      r =>
        r.postingStatus !== 'posted' &&
        ['initiated', 'awaiting_authorisation', 'processing', 'uncertain', 'success'].includes(
          String(r.providerStatus || ''),
        ),
    )
    .slice(0, Math.max(1, Math.min(100, maxItems)));

  let checked = 0;
  let posted = 0;
  let resolvedFailed = 0;
  let stillPending = 0;
  let errors = 0;

  for (const r of candidates) {
    checked++;
    try {
      const outcome = await verifyAndPostPaystackReference({
        db,
        schoolId: r.schoolId,
        reference: r.reference || r.id,
        source: 'background_recovery',
        adapter,
      });
      if (outcome.postingStatus === 'posted' || outcome.postingStatus === 'reconciliation_exception') posted++;
      else if (outcome.providerStatus === 'failed' || outcome.providerStatus === 'expired') resolvedFailed++;
      else stillPending++;
    } catch {
      errors++;
    }
  }

  return { checked, posted, resolvedFailed, stillPending, errors };
}
