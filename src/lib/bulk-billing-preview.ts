/**
 * Authoritative Server-Side Bulk Billing Preview Engine (Workstream B — Stage B2).
 *
 * Strictly READ-ONLY: creates zero financial records.
 * Computes exact per-student, per-fee lines, totals by fee and class, duplicate conflicts
 * (across both legacy random-ID and new deterministic `billingKey` records), concessions,
 * exclusions, and a tamper-resistant SHA-256 `previewHash` bound to:
 *   (schoolId, callerUid, termId, scheduleVersions, dueDate, proposedLines).
 */
import crypto from 'crypto';
import { makeTermStamp, type TermStamp } from './term';
import {
  buildBillingKey,
  canonicalFeeFamilySlug,
  detectDuplicateBilling,
  normalizeFeeSlug,
  resolveAuthoritativeClassForSchool,
  resolveScheduledFeeAmount,
  validateOccurrenceKey,
  type ExistingBillLite,
  type FeeScheduleEntry,
  type ResolvedFeeLine,
  type StudentConcession,
} from './billing-engine';

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export interface PreviewFeeSelection {
  /** Reference to an Approved schoolSettings/{schoolId}/feeSchedules/{id}, OR omit for custom one-off */
  scheduleId?: string;
  /** Required for custom one-off fees (when scheduleId is omitted) */
  customFeeType?: string;
  customLabel?: string;
  customAmount?: number;
  /** Explicit occurrence identifier for legitimate instalments or distinct one-offs (default 'term') */
  occurrenceKey?: string;
  /** Optional override amount (Director/Admin only; mandatory overrideReason) */
  overrideAmount?: number | null;
  overrideReason?: string;
  /** True when recording a historical Opening Balance / Arrears B/F (never treated as new term revenue) */
  isOpeningBalance?: boolean;
  /** Original historical period label for opening balances (e.g. '2025-2026 Third Term') */
  originalPeriod?: string;
}

export interface BulkPreviewRequest {
  schoolId: string;
  academicYear: string;
  term: string;
  billingDate?: string;
  dueDate: string;
  targetScope: 'school' | 'classes' | 'class' | 'selected';
  classIds?: string[];
  studentIds?: string[];
  excludedStudentIds?: string[];
  filters?: {
    activeOnly?: boolean;
    notYetBilledOnly?: boolean;
    boardingStatus?: string;
    section?: string;
  };
  feeItems: PreviewFeeSelection[];
}

export type PreviewLineStatus =
  | 'eligible'
  | 'duplicate_conflict'
  | 'exempt'
  | 'needs_review'
  | 'excluded';

export interface PreviewChargeLine {
  studentUid: string;
  studentCode: string;
  studentName: string;
  classId: string;
  className: string;
  feeType: string;
  label: string;
  scheduleId?: string;
  scheduleVersion?: number;
  occurrenceKey: string;
  billingKey: string;
  grossAmount: number;
  discountAmount: number;
  netAmount: number;
  /** Resolved pricing tier source & human-readable basis (UAT-03) */
  pricingSource?: ResolvedFeeLine['source'] | 'override' | 'custom';
  pricingBasis?: string;
  isOverride: boolean;
  overrideReason?: string;
  status: PreviewLineStatus;
  reason?: string;
  existingRecordId?: string;
}

export interface BulkPreviewResult {
  readOnly: true;
  schoolId: string;
  term: TermStamp;
  billingDate: string;
  dueDate: string;
  callerUid: string;
  previewHash: string;
  /** Server-signed HMAC token binding previewHash + previewExpiresAt + schoolId + callerUid (unforgeable TTL). */
  previewToken?: string;
  previewGeneratedAt: string;
  previewExpiresAt: string;
  scheduleVersions: Record<string, number>;
  metrics: {
    firestoreQueries: number;
    documentReads: number;
  };
  summary: {
    targetedStudents: number;
    eligibleStudents: number;
    proposedRecords: number;
    duplicateConflicts: number;
    exemptCount: number;
    needsReviewCount: number;
    excludedCount: number;
    totalGross: number;
    totalDiscounts: number;
    totalNetProposed: number;
  };
  totalsByFee: Array<{ feeType: string; label: string; count: number; gross: number; discounts: number; net: number }>;
  totalsByClass: Array<{ classId: string; className: string; studentCount: number; recordCount: number; net: number }>;
  lines: PreviewChargeLine[];
}

export function computePreviewHash(payload: {
  schoolId: string;
  callerUid: string;
  termId: string;
  dueDate: string;
  scheduleVersions: Record<string, number>;
  eligibleLines: Array<{ billingKey: string; studentUid: string; classId: string; feeType: string; netAmount: number }>;
}): string {
  const canonical = JSON.stringify({
    schoolId: payload.schoolId,
    callerUid: payload.callerUid,
    termId: payload.termId,
    dueDate: payload.dueDate,
    scheduleVersions: Object.entries(payload.scheduleVersions).sort(([a], [b]) => a.localeCompare(b)),
    eligibleLines: [...payload.eligibleLines]
      .sort((a, b) => a.billingKey.localeCompare(b.billingKey))
      .map(l => [l.billingKey, l.studentUid, l.classId, l.feeType, l.netAmount.toFixed(2)]),
  });
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

function previewSigningSecret(): string {
  const configured =
    process.env.BILLING_PREVIEW_SIGNING_SECRET ||
    process.env.FIREBASE_SERVICE_ACCOUNT ||
    process.env.FIREBASE_PRIVATE_KEY;
  if (configured) return configured;
  // Fail closed in production: a publicly known constant would make signed preview tokens forgeable.
  // The constant is retained for local development and automated tests only.
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'Billing preview signing is not configured on the server (set BILLING_PREVIEW_SIGNING_SECRET). Billing was not performed.',
    );
  }
  return 'gam-edu-preview-signing-fallback-key';
}

/**
 * Create a tamper-resistant HMAC token binding previewHash, schoolId, callerUid, and previewExpiresAt
 * so preview expiry is authoritatively enforced server-side without requiring any Firestore write.
 */
export function signPreviewToken(params: {
  schoolId: string;
  callerUid: string;
  previewHash: string;
  previewExpiresAt: string;
}): string {
  const msg = `${params.schoolId}|${params.callerUid}|${params.previewHash}|${params.previewExpiresAt}`;
  const sig = crypto.createHmac('sha256', previewSigningSecret()).update(msg, 'utf8').digest('hex');
  return `${params.previewExpiresAt}.${sig}`;
}

export function verifyPreviewToken(params: {
  token: string;
  schoolId: string;
  callerUid: string;
  previewHash: string;
  nowMs?: number;
}): { valid: boolean; reason?: 'malformed' | 'invalid_signature' | 'expired' } {
  const dot = String(params.token || '').lastIndexOf('.');
  if (dot <= 0) return { valid: false, reason: 'malformed' };
  const expiresAt = params.token.slice(0, dot);
  const providedSig = params.token.slice(dot + 1);
  const expected = signPreviewToken({
    schoolId: params.schoolId,
    callerUid: params.callerUid,
    previewHash: params.previewHash,
    previewExpiresAt: expiresAt,
  });
  const expectedSig = expected.slice(expected.lastIndexOf('.') + 1);
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: 'invalid_signature' };
  }
  const expMs = Date.parse(expiresAt);
  if (!Number.isFinite(expMs) || (params.nowMs ?? Date.now()) > expMs) {
    return { valid: false, reason: 'expired' };
  }
  return { valid: true };
}

export function computeAuthoritativeBulkPreview(params: {
  request: BulkPreviewRequest;
  caller: { uid: string; isApprover: boolean };
  students: any[];
  classes: Array<{ id: string; name?: string; section?: string }>;
  schedules: FeeScheduleEntry[];
  existingRecords: ExistingBillLite[];
  concessionsByStudent: Map<string, StudentConcession[]>;
  /** Term IDs that have been closed/rolled over — new scheduled billing into closed terms is blocked. */
  closedTermIds?: Set<string>;
  firestoreQueries?: number;
  documentReads?: number;
  now?: Date;
}): BulkPreviewResult {
  const { request, caller, students, classes, schedules, existingRecords, concessionsByStudent, closedTermIds } = params;
  const now = params.now || new Date();
  const stamp = makeTermStamp(request.academicYear, request.term);
  if (!stamp) throw new Error('Invalid academicYear or term.');
  if (closedTermIds && closedTermIds.has(stamp.termId)) {
    throw new Error(`Academic term "${stamp.term} ${stamp.academicYear}" is closed and cannot receive new scheduled bills.`);
  }
  if (!Array.isArray(request.feeItems) || request.feeItems.length === 0) {
    throw new Error('Select at least one fee item to preview.');
  }

  const classMap = new Map<string, { name: string; section?: string }>();
  for (const c of classes) classMap.set(c.id, { name: c.name || c.id, section: c.section });
  const validClassIds = new Set(classes.map(c => c.id));
  const scheduleMap = new Map<string, FeeScheduleEntry>();
  for (const s of schedules) scheduleMap.set(s.id, s);

  // Validate selected fee items & enforce override authorisation
  const resolvedFees: Array<{
    schedule?: FeeScheduleEntry;
    feeType: string;
    label: string;
    occurrenceKey: string;
    overrideAmount: number | null;
    overrideReason?: string;
    customAmount?: number;
  }> = [];
  const scheduleVersions: Record<string, number> = {};

  for (const item of request.feeItems) {
    const hasOverride = item.overrideAmount !== undefined && item.overrideAmount !== null;
    if (hasOverride) {
      if (!caller.isApprover) {
        throw new Error('Only a Director or school Administrator may authorise fee amount overrides.');
      }
      if (!String(item.overrideReason || '').trim()) {
        throw new Error('A mandatory reason is required for any fee amount override.');
      }
      if (!Number.isFinite(Number(item.overrideAmount)) || Number(item.overrideAmount) < 0) {
        throw new Error('Override amount must be a non-negative number.');
      }
    }

    if (item.scheduleId) {
      const sch = scheduleMap.get(item.scheduleId);
      if (!sch || sch.schoolId !== request.schoolId) {
        throw new Error(`Fee schedule "${item.scheduleId}" not found for this school.`);
      }
      if (sch.status !== 'Approved') {
        throw new Error(`Fee schedule "${sch.label || sch.feeType}" is ${sch.status} and must be Approved before billing.`);
      }
      // Section 5E: Verify schedule belongs to the requested academic year & term
      const schStamp = sch.termId
        ? sch.termId
        : makeTermStamp(sch.academicYear, sch.term)?.termId;
      if (schStamp && schStamp.replace(/__/g, '_') !== stamp.termId.replace(/__/g, '_')) {
        throw new Error(
          `Fee schedule "${sch.label || sch.feeType}" is approved for ${sch.term} ${sch.academicYear}, not ${stamp.term} ${stamp.academicYear}.`,
        );
      }
      // Section 5D: Enforce schedule-approved occurrence identifiers when configured
      const occ = validateOccurrenceKey(item.occurrenceKey);
      if (Array.isArray(sch.allowedOccurrences) && sch.allowedOccurrences.length > 0) {
        const allowed = new Set(sch.allowedOccurrences.map(o => validateOccurrenceKey(o)));
        if (!allowed.has(occ)) {
          throw new Error(
            `Occurrence "${occ}" is not in the approved occurrence list (${Array.from(allowed).join(', ')}) for fee schedule "${sch.label || sch.feeType}".`,
          );
        }
      }
      scheduleVersions[sch.id] = Number(sch.version || 1);
      resolvedFees.push({
        schedule: sch,
        feeType: sch.feeType,
        label: sch.label || sch.feeType,
        occurrenceKey: occ,
        overrideAmount: hasOverride ? r2(Number(item.overrideAmount)) : null,
        overrideReason: hasOverride ? String(item.overrideReason).trim() : undefined,
      });
    } else {
      const isOpening = Boolean(item.isOpeningBalance);
      const customFeeType = isOpening ? 'Arrears B/F' : String(item.customFeeType || '').trim();
      const customAmount = r2(Number(item.customAmount ?? NaN));
      if (!customFeeType || !Number.isFinite(customAmount) || customAmount < 0) {
        throw new Error('Custom one-off charges require a valid fee type and non-negative amount.');
      }
      if (!String(item.overrideReason || '').trim()) {
        throw new Error(
          isOpening
            ? 'Provide a supporting reference / original period justification for an Opening Balance.'
            : 'Provide a supporting justification or reference for custom one-off charges.',
        );
      }
      // Section 3.3 (UAT-02) & AUD-FIN-25: Prevent One-Off Custom Charge from bypassing an active
      // Approved recurring fee schedule for the same (schoolId, termId, canonical fee family),
      // and require Director/Administrator authorisation for exceptional custom charges.
      if (!isOpening) {
        if (!caller.isApprover) {
          throw new Error(
            'Only a Director or school Administrator may authorise one-off custom charges. Accountants must bill from Approved Fee Schedules.',
          );
        }
        const targetFamily = canonicalFeeFamilySlug(customFeeType);
        const matchingApproved = schedules.find(s => {
          if (s.schoolId !== request.schoolId || s.status !== 'Approved') return false;
          const sStamp = s.termId ? s.termId : makeTermStamp(s.academicYear, s.term)?.termId;
          const samePeriod = !sStamp || sStamp.replace(/__/g, '_') === stamp.termId.replace(/__/g, '_');
          return samePeriod && canonicalFeeFamilySlug(s.feeType) === targetFamily;
        });
        if (matchingApproved) {
          throw new Error(
            `An Approved fee schedule ("${matchingApproved.label || matchingApproved.feeType}" v${matchingApproved.version || 1}) already exists for "${customFeeType}" (canonical family "${targetFamily}") in ${stamp.term} ${stamp.academicYear}. Select the Approved Fee Schedule instead of creating a custom charge.`,
          );
        }
      } else {
        // AUD-FIN-33: Opening balances must reference a prior historical period (not the current or future billing term).
        const origRaw = String(item.originalPeriod || '').trim();
        if (!origRaw) {
          throw new Error('Opening balance requires an original historical period (e.g., "2025-2026 Third Term").');
        }
        const yearMatch = origRaw.match(/(\d{4}\s*[-–/]\s*\d{4})/);
        const termMatch = origRaw.match(/(first\s*term|second\s*term|third\s*term|term\s*[123])/i);
        if (yearMatch) {
          const parsedYear = yearMatch[1].replace(/\s+/g, '').replace(/[–/]/g, '-');
          const parsedStamp = termMatch ? makeTermStamp(parsedYear, termMatch[1]) : null;
          const currentStartYear = Number(stamp.academicYear.split('-')[0] || 0);
          const origStartYear = Number(parsedYear.split('-')[0] || 0);
          const termOrder = (t: string) => {
            const l = t.toLowerCase();
            if (l.includes('first') || l.includes('1')) return 1;
            if (l.includes('second') || l.includes('2')) return 2;
            if (l.includes('third') || l.includes('3')) return 3;
            return 0;
          };
          if (origStartYear > currentStartYear) {
            throw new Error(
              `Opening balance originalPeriod "${origRaw}" cannot be in a future academic year relative to ${stamp.academicYear}.`,
            );
          }
          if (parsedStamp) {
            if (
              origStartYear === currentStartYear &&
              termOrder(parsedStamp.term) >= termOrder(stamp.term)
            ) {
              throw new Error(
                `Opening balance originalPeriod "${origRaw}" must be a prior historical term before ${stamp.term} ${stamp.academicYear}. Current-term charges must be billed from Approved Fee Schedules.`,
              );
            }
          }
        }
      }
      const occ = isOpening ? 'opening_balance' : validateOccurrenceKey(item.occurrenceKey);
      const labelBase = String(item.customLabel || customFeeType).trim();
      const label = isOpening && item.originalPeriod ? `${labelBase} (${String(item.originalPeriod).trim()})` : labelBase;
      resolvedFees.push({
        feeType: customFeeType,
        label,
        occurrenceKey: occ,
        overrideAmount: hasOverride ? r2(Number(item.overrideAmount)) : null,
        overrideReason: String(item.overrideReason || '').trim() || undefined,
        customAmount,
      });
    }
  }

  // Filter target students (strictly scoped to request.schoolId; canonical doc-id dedup + legacy uid/id match)
  const excludedSet = new Set((request.excludedStudentIds || []).filter(Boolean));
  const selectedClasses = new Set((request.classIds || []).filter(Boolean));
  const selectedStudents = new Set((request.studentIds || []).filter(Boolean));
  const activeOnly = request.filters?.activeOnly !== false;
  const boardingFilter = String(request.filters?.boardingStatus || '').trim().toLowerCase();
  const sectionFilter = String(request.filters?.section || '').trim().toLowerCase();

  // Detect ambiguous selected-student identifiers (e.g. two distinct docs matching one selected ID)
  const schoolStudents = students.filter(s => s && (!s.schoolId || s.schoolId === request.schoolId));
  const ambiguousSelectedDocIds = new Set<string>();
  if (request.targetScope === 'selected') {
    for (const selId of selectedStudents) {
      const hits = schoolStudents.filter(s => String(s.id || '') === selId || String(s.uid || '') === selId);
      const uniqueDocs = Array.from(new Set(hits.map(h => String(h.id || h.uid || ''))));
      if (uniqueDocs.length > 1) {
        uniqueDocs.forEach(id => ambiguousSelectedDocIds.add(id));
      }
    }
  }

  const seenCanonicalDocs = new Set<string>();
  const targeted = schoolStudents.filter(s => {
    const docKey = String(s.id || s.uid || '');
    const uid = String(s.uid || s.id || '');
    if (!docKey || seenCanonicalDocs.has(docKey)) return false;
    if (activeOnly && s.enrollmentStatus && s.enrollmentStatus !== 'Active') return false;
    if (request.targetScope === 'class' || request.targetScope === 'classes') {
      const cRes = resolveAuthoritativeClassForSchool(s, classes);
      if (!selectedClasses.has(cRes.classId) && !selectedClasses.has(String(s.classId || ''))) return false;
    } else if (request.targetScope === 'selected') {
      if (!selectedStudents.has(uid) && !selectedStudents.has(docKey)) return false;
    }
    if (boardingFilter && String(s.boardingStatus || '').toLowerCase() !== boardingFilter) return false;
    if (sectionFilter) {
      const cRes = resolveAuthoritativeClassForSchool(s, classes);
      const stuSec = String(s.section || cRes.section || '').toLowerCase();
      if (stuSec !== sectionFilter) return false;
    }
    seenCanonicalDocs.add(docKey);
    return true;
  });

  const lines: PreviewChargeLine[] = [];
  const eligibleStudentSet = new Set<string>();
  const byFeeMap = new Map<string, { feeType: string; label: string; count: number; gross: number; discounts: number; net: number }>();
  const byClassMap = new Map<string, { classId: string; className: string; students: Set<string>; recordCount: number; net: number }>();

  let proposedRecords = 0;
  let duplicateConflicts = 0;
  let exemptCount = 0;
  let needsReviewCount = 0;
  let excludedCount = 0;
  let totalGross = 0;
  let totalDiscounts = 0;
  let totalNetProposed = 0;

  for (const stu of targeted) {
    const docKey = String(stu.id || stu.uid);
    const uid = String(stu.uid || stu.id);
    const studentName = `${stu.firstName || ''} ${stu.lastName || ''}`.trim() || stu.name || uid;
    const studentCode = String(stu.studentId || stu.admissionNumber || uid);
    const classCheck = resolveAuthoritativeClassForSchool(stu, classes);
    const className = classCheck.className || (classCheck.classId ? classCheck.classId : 'Unassigned');
    const stuKeys = Array.from(new Set([uid, stu.id, stu.studentId, stu.admissionNumber].filter(Boolean).map(String)));
    const concessions = concessionsByStudent.get(uid) || concessionsByStudent.get(docKey) || [];

    for (const fee of resolvedFees) {
      const billingKey = buildBillingKey({
        termId: stamp.termId,
        feeType: fee.feeType,
        studentUid: uid,
        occurrenceKey: fee.occurrenceKey,
      });

      if (excludedSet.has(uid) || excludedSet.has(docKey)) {
        excludedCount++;
        lines.push({
          studentUid: uid, studentCode, studentName, classId: classCheck.classId, className,
          feeType: fee.feeType, label: fee.label, scheduleId: fee.schedule?.id, scheduleVersion: fee.schedule?.version,
          occurrenceKey: fee.occurrenceKey, billingKey, grossAmount: 0, discountAmount: 0, netAmount: 0,
          isOverride: false, status: 'excluded', reason: 'Manually excluded from batch',
        });
        continue;
      }

      if (ambiguousSelectedDocIds.has(docKey)) {
        needsReviewCount++;
        lines.push({
          studentUid: uid, studentCode, studentName, classId: classCheck.classId, className,
          feeType: fee.feeType, label: fee.label, scheduleId: fee.schedule?.id, scheduleVersion: fee.schedule?.version,
          occurrenceKey: fee.occurrenceKey, billingKey, grossAmount: 0, discountAmount: 0, netAmount: 0,
          isOverride: false, status: 'needs_review', reason: 'Ambiguous student identifier matches multiple student records — manual review required',
        });
        continue;
      }

      if (!classCheck.valid) {
        needsReviewCount++;
        lines.push({
          studentUid: uid, studentCode, studentName, classId: '', className: 'Unassigned',
          feeType: fee.feeType, label: fee.label, scheduleId: fee.schedule?.id, scheduleVersion: fee.schedule?.version,
          occurrenceKey: fee.occurrenceKey, billingKey, grossAmount: 0, discountAmount: 0, netAmount: 0,
          isOverride: false, status: 'needs_review', reason: classCheck.warning || 'Unresolved student class — manual review required',
        });
        continue;
      }

      // 1. Duplicate detection (legacy random-ID + deterministic billingKey)
      const dup = detectDuplicateBilling({
        existingRecords,
        schoolId: request.schoolId,
        studentKeys: stuKeys,
        term: stamp,
        feeType: fee.feeType,
        occurrenceKey: fee.occurrenceKey,
      });
      if (dup.isDuplicate) {
        if (request.filters?.notYetBilledOnly) {
          excludedCount++;
          continue;
        }
        duplicateConflicts++;
        lines.push({
          studentUid: uid, studentCode, studentName, classId: classCheck.classId, className,
          feeType: fee.feeType, label: fee.label, scheduleId: fee.schedule?.id, scheduleVersion: fee.schedule?.version,
          occurrenceKey: fee.occurrenceKey, billingKey, grossAmount: 0, discountAmount: 0, netAmount: 0,
          isOverride: false, status: 'duplicate_conflict',
          reason:
            dup.reason === 'archived_closed_term_obligation'
              ? 'Closed-term archived obligation (cannot rebill)'
              : dup.reason === 'full_term_instalment_overlap'
                ? 'Conflicting full-term and instalment obligation for this fee/term'
                : dup.reason === 'legacy_random_id_match'
                  ? 'Already billed (existing legacy record)'
                  : 'Already billed for this term/occurrence',
          existingRecordId: dup.existingRecordId,
        });
        continue;
      }

      // 2. Fee amount & concession resolution
      let gross = 0;
      let discount = 0;
      let net = 0;
      let exempt = false;
      let needsReview = false;
      let reviewReason: string | undefined;
      let rateNotConfigured = false;
      let notApplicable = false;
      let pricingSource: PreviewChargeLine['pricingSource'] = 'custom';
      let pricingBasis = 'Custom Charge';
      const isOverride = fee.overrideAmount !== null;

      if (isOverride) {
        // Retain schedule grossAmount when overriding an Approved schedule so audit records show both
        if (fee.schedule) {
          const baseRes = resolveScheduledFeeAmount({
            schedule: fee.schedule,
            student: {
              classId: classCheck.classId,
              className,
              boardingStatus: stu.boardingStatus,
              section: stu.section || classCheck.section,
              isSponsored: Boolean(stu.isSponsored),
            },
            concessions,
          });
          gross = baseRes.grossAmount;
          discount = r2(Math.max(0, gross - fee.overrideAmount!));
          net = fee.overrideAmount!;
          pricingSource = 'override';
          pricingBasis = `Director/Admin Override (Base: ${baseRes.pricingBasis})`;
        } else {
          gross = fee.overrideAmount!;
          net = fee.overrideAmount!;
          pricingSource = 'override';
          pricingBasis = 'Director/Admin Override';
        }
      } else if (fee.schedule) {
        const res = resolveScheduledFeeAmount({
          schedule: fee.schedule,
          student: {
            classId: classCheck.classId,
            className,
            boardingStatus: stu.boardingStatus,
            section: stu.section || classCheck.section,
            isSponsored: Boolean(stu.isSponsored),
          },
          concessions,
        });
        gross = res.grossAmount;
        discount = res.discountAmount;
        net = res.netAmount;
        exempt = res.exempt;
        needsReview = res.needsReview;
        reviewReason = res.reviewReason;
        rateNotConfigured = Boolean(res.rateNotConfigured);
        notApplicable = Boolean(res.notApplicable);
        pricingSource = res.source;
        pricingBasis = res.pricingBasis;
      } else {
        gross = fee.customAmount || 0;
        net = gross;
        pricingSource = 'custom';
        pricingBasis = fee.occurrenceKey === 'opening_balance' ? 'Opening Balance / Historical Arrears' : 'One-Off Custom Charge';
      }

      if (exempt) {
        exemptCount++;
        lines.push({
          studentUid: uid, studentCode, studentName, classId: classCheck.classId, className,
          feeType: fee.feeType, label: fee.label, scheduleId: fee.schedule?.id, scheduleVersion: fee.schedule?.version,
          occurrenceKey: fee.occurrenceKey, billingKey, grossAmount: gross, discountAmount: discount, netAmount: 0,
          isOverride: false, status: 'exempt', reason: 'Approved fee exemption',
        });
        continue;
      }

      if (!isOverride && fee.schedule) {
        if (rateNotConfigured) {
          needsReviewCount++;
          lines.push({
            studentUid: uid, studentCode, studentName, classId: classCheck.classId, className,
            feeType: fee.feeType, label: fee.label, scheduleId: fee.schedule?.id, scheduleVersion: fee.schedule?.version,
            occurrenceKey: fee.occurrenceKey, billingKey, grossAmount: 0, discountAmount: 0, netAmount: 0,
            isOverride: false, status: 'needs_review',
            reason: `Rate Not Configured: no class, category, section or positive default rate applies to ${className} in "${fee.label}". Configure the rate in Fees Settings; it is never billed as GH₵0.`,
          });
          continue;
        }
        if (notApplicable) {
          excludedCount++;
          lines.push({
            studentUid: uid, studentCode, studentName, classId: classCheck.classId, className,
            feeType: fee.feeType, label: fee.label, scheduleId: fee.schedule?.id, scheduleVersion: fee.schedule?.version,
            occurrenceKey: fee.occurrenceKey, billingKey, grossAmount: 0, discountAmount: 0, netAmount: 0,
            isOverride: false, status: 'excluded', reason: `Not applicable: the configured rate is GH₵0 (${pricingBasis})`,
          });
          continue;
        }
      }

      if (needsReview) {
        needsReviewCount++;
        lines.push({
          studentUid: uid, studentCode, studentName, classId: classCheck.classId, className,
          feeType: fee.feeType, label: fee.label, scheduleId: fee.schedule?.id, scheduleVersion: fee.schedule?.version,
          occurrenceKey: fee.occurrenceKey, billingKey, grossAmount: gross, discountAmount: discount, netAmount: net,
          isOverride, overrideReason: fee.overrideReason, status: 'needs_review', reason: reviewReason,
        });
        continue;
      }

      // Eligible charge line
      proposedRecords++;
      eligibleStudentSet.add(uid);
      totalGross = r2(totalGross + gross);
      totalDiscounts = r2(totalDiscounts + discount);
      totalNetProposed = r2(totalNetProposed + net);

      const feeKey = `${fee.feeType}__${fee.label}`;
      const fAgg = byFeeMap.get(feeKey) || { feeType: fee.feeType, label: fee.label, count: 0, gross: 0, discounts: 0, net: 0 };
      fAgg.count += 1;
      fAgg.gross = r2(fAgg.gross + gross);
      fAgg.discounts = r2(fAgg.discounts + discount);
      fAgg.net = r2(fAgg.net + net);
      byFeeMap.set(feeKey, fAgg);

      const cAgg = byClassMap.get(classCheck.classId) || { classId: classCheck.classId, className, students: new Set<string>(), recordCount: 0, net: 0 };
      cAgg.students.add(uid);
      cAgg.recordCount += 1;
      cAgg.net = r2(cAgg.net + net);
      byClassMap.set(classCheck.classId, cAgg);

      lines.push({
        studentUid: uid, studentCode, studentName, classId: classCheck.classId, className,
        feeType: fee.feeType, label: fee.label, scheduleId: fee.schedule?.id, scheduleVersion: fee.schedule?.version,
        occurrenceKey: fee.occurrenceKey, billingKey, grossAmount: gross, discountAmount: discount, netAmount: net,
        pricingSource, pricingBasis, isOverride, overrideReason: fee.overrideReason, status: 'eligible',
      });
    }
  }

  const eligibleLines = lines.filter(l => l.status === 'eligible');
  const previewHash = computePreviewHash({
    schoolId: request.schoolId,
    callerUid: caller.uid,
    termId: stamp.termId,
    dueDate: request.dueDate,
    scheduleVersions,
    eligibleLines,
  });

  const expires = new Date(now.getTime() + 15 * 60 * 1000);
  const previewExpiresAt = expires.toISOString();
  const previewToken = signPreviewToken({
    schoolId: request.schoolId,
    callerUid: caller.uid,
    previewHash,
    previewExpiresAt,
  });

  return {
    readOnly: true,
    schoolId: request.schoolId,
    term: stamp,
    billingDate: request.billingDate || now.toISOString().slice(0, 10),
    dueDate: request.dueDate,
    callerUid: caller.uid,
    previewHash,
    previewToken,
    previewGeneratedAt: now.toISOString(),
    previewExpiresAt,
    scheduleVersions,
    metrics: {
      firestoreQueries: params.firestoreQueries ?? 0,
      documentReads: params.documentReads ?? 0,
    },
    summary: {
      targetedStudents: targeted.length,
      eligibleStudents: eligibleStudentSet.size,
      proposedRecords,
      duplicateConflicts,
      exemptCount,
      needsReviewCount,
      excludedCount,
      totalGross,
      totalDiscounts,
      totalNetProposed,
    },
    totalsByFee: Array.from(byFeeMap.values()),
    totalsByClass: Array.from(byClassMap.values()).map(c => ({
      classId: c.classId,
      className: c.className,
      studentCount: c.students.size,
      recordCount: c.recordCount,
      net: c.net,
    })),
    lines,
  };
}
