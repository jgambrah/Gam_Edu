/**
 * Shared Authoritative Billing Core (Workstream B — Stage B1 Foundation).
 *
 * Designed to be shared by BOTH single-student billing and bulk student billing so identical
 * financial integrity rules apply across every posting pathway:
 *  - Shared billing identity (`billingKey`) supporting legitimate instalments & recurring charges
 *  - Duplicate detection across BOTH random-ID legacy records AND deterministic-ID records
 *  - Authoritative student class & tenant validation (never writes `classId: "all"`)
 *  - Approved fee schedule & concession resolution (never treats sponsorship as automatic waiver;
 *    flags unresolved concessions for review instead of silently overbilling)
 *  - Write-budget-aware chunking (accounts for financialRecords + billingLocks + batch/audit writes)
 */
import { makeTermStamp, type TermStamp } from './term';

export const MAX_FIRESTORE_BATCH_WRITES = 500;
/**
 * Safe default charge records per Firestore WriteBatch when each charge may write up to 2 docs
 * (financialRecord + billingLock) plus 1 batch-progress metadata write: 200 * 2 + 1 = 401 <= 500.
 */
export const SAFE_CHARGES_PER_BATCH = 200;

export const INVALID_CLASS_VALUES = new Set(['', 'all', 'unassigned', 'none', 'null', 'undefined']);

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function normalizeFeeSlug(feeType: string): string {
  return String(feeType || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'other';
}

const FEE_FAMILY_ALIASES: Record<string, string> = {
  tuition: 'tuition_fee',
  tuition_fee: 'tuition_fee',
  tuition_fees: 'tuition_fee',
  school_fee: 'tuition_fee',
  school_fees: 'tuition_fee',
  term_fee: 'tuition_fee',
  term_fees: 'tuition_fee',
  exam: 'examination_fee',
  exam_fee: 'examination_fee',
  exams_fee: 'examination_fee',
  examination: 'examination_fee',
  examination_fee: 'examination_fee',
  examination_fees: 'examination_fee',
  pta: 'pta_levy',
  pta_fee: 'pta_levy',
  pta_levy: 'pta_levy',
  pta_dues: 'pta_levy',
  ict: 'ict_fee',
  ict_fee: 'ict_fee',
  ict_levy: 'ict_fee',
  computer_fee: 'ict_fee',
  computer_lab_fee: 'ict_fee',
  admission: 'admission_fee',
  admission_fee: 'admission_fee',
  registration: 'admission_fee',
  registration_fee: 'admission_fee',
  enrolment_fee: 'admission_fee',
  enrollment_fee: 'admission_fee',
  boarding: 'boarding_fee',
  boarding_fee: 'boarding_fee',
  hostel_fee: 'boarding_fee',
  books: 'books_stationery',
  book_fee: 'books_stationery',
  textbooks: 'books_stationery',
  textbook_fee: 'books_stationery',
  stationery: 'books_stationery',
  stationery_fee: 'books_stationery',
  uniform: 'uniform_fee',
  uniform_fee: 'uniform_fee',
  uniforms: 'uniform_fee',
  arrears_b_f: 'arrears_b_f',
  arrears_bf: 'arrears_b_f',
  opening_balance: 'arrears_b_f',
  brought_forward: 'arrears_b_f',
};

/**
 * Canonical fee-family slug (AUD-FIN-25 / AUD-FIN-03): maps common school fee aliases
 * (e.g., "Tuition", "School Fees", "Tuition Fees" -> "tuition_fee") so custom charges cannot
 * bypass an Approved fee schedule via an alias and legacy random-ID bills block duplicate billing.
 */
export function canonicalFeeFamilySlug(feeType: string): string {
  const slug = normalizeFeeSlug(feeType);
  return FEE_FAMILY_ALIASES[slug] || slug;
}

/**
 * Canonical billing identity for a scheduled or one-off obligation.
 * Legitimate instalments or distinct one-off charges pass a distinct `occurrenceKey`
 * (e.g., 'inst_1', 'inst_2', or '2026-02-10'); standard once-per-term fees use 'term'.
 */
export function buildBillingKey(params: {
  termId: string;
  feeType: string;
  studentUid: string;
  occurrenceKey?: string | null;
}): string {
  const term = String(params.termId || '').trim();
  const fee = normalizeFeeSlug(params.feeType);
  const occ = normalizeFeeSlug(params.occurrenceKey || 'term');
  const stu = String(params.studentUid || '').trim();
  return `${term}__${fee}__${occ}__${stu}`;
}

/** Deterministic, collision-resistant 16-hex-char suffix for long document IDs (browser + Node safe). */
function shortStableHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5 ^ 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + (i & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

/** Validate an occurrence identifier (e.g. 'term', 'instalment_1', 'opening_balance'). */
export function validateOccurrenceKey(occurrenceKey?: string | null): string {
  const raw = String(occurrenceKey ?? 'term').trim();
  const slug = normalizeFeeSlug(raw || 'term');
  if (!slug || slug.length > 40) {
    throw new Error('Occurrence key must be between 1 and 40 alphanumeric/underscore characters.');
  }
  return slug;
}

import {
  INACTIVE_BILL_STATUSES as INACTIVE_OBLIGATION_STATUSES,
  isInactiveObligationStatus,
} from './financial-lifecycle';
export { INACTIVE_OBLIGATION_STATUSES, isInactiveObligationStatus };

/** Deterministic, collision-resistant Firestore document ID for a scheduled/bulk financial record.
 * Always includes a canonical 16-hex-char hash suffix over the full (schoolId, billingKey) pair
 * so distinct obligations never collide regardless of identifier length.
 */
export function deterministicBillDocId(schoolId: string, billingKey: string): string {
  const safeSchool = String(schoolId || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
  const safeKey = String(billingKey || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 96);
  const hash = shortStableHash(`${schoolId}::${billingKey}`);
  return `bill_${safeSchool}_${safeKey}_${hash}`;
}

export interface ExistingBillLite {
  id: string;
  schoolId?: string;
  studentId?: string;
  termId?: string;
  academicYear?: string;
  term?: string;
  type?: string;
  description?: string;
  billedAmount?: number;
  amountPaid?: number;
  status?: string;
  isArchived?: boolean;
  voided?: boolean;
  billingKey?: string;
  occurrenceKey?: string;
  serviceDate?: string;
  batchId?: string;
}

export interface DuplicateMatch {
  isDuplicate: boolean;
  reason?:
    | 'deterministic_billing_key'
    | 'legacy_random_id_match'
    | 'archived_closed_term_obligation'
    | 'full_term_instalment_overlap';
  existingRecordId?: string;
  existingAmount?: number;
}

const IGNORED_STATUSES = INACTIVE_OBLIGATION_STATUSES;

/**
 * Detect whether a proposed charge duplicates an existing active charge for the same student,
 * term, and fee type — covering BOTH deterministic `billingKey` records AND legacy random-ID records.
 *
 * Excludes reversed/voided records and respects explicit `occurrenceKey` for legitimate instalments.
 */
export function detectDuplicateBilling(params: {
  existingRecords: ExistingBillLite[];
  schoolId: string;
  studentKeys: string[];
  term: TermStamp;
  feeType: string;
  occurrenceKey?: string | null;
}): DuplicateMatch {
  const { existingRecords, schoolId, studentKeys, term, feeType, occurrenceKey } = params;
  const keySet = new Set(studentKeys.filter(Boolean));
  const targetFamily = canonicalFeeFamilySlug(feeType);
  const targetOcc = normalizeFeeSlug(occurrenceKey || 'term');
  const targetBillingKey = buildBillingKey({
    termId: term.termId,
    feeType,
    studentUid: studentKeys[0] || '',
    occurrenceKey: targetOcc,
  });

  for (const rec of existingRecords) {
    if (!rec) continue;
    if (rec.schoolId && rec.schoolId !== schoolId) continue;
    if (rec.voided === true || IGNORED_STATUSES.has(String(rec.status || '').trim().toLowerCase())) continue;
    if (!rec.studentId || !keySet.has(rec.studentId)) continue;

    // An archived (closed-term) record is a settled historical obligation, NOT a cancelled obligation.
    const isArchived = rec.isArchived === true;

    // 1. Exact billingKey match (new authoritative / bulk / single bills)
    if (rec.billingKey && rec.billingKey === targetBillingKey) {
      return {
        isDuplicate: true,
        reason: isArchived ? 'archived_closed_term_obligation' : 'deterministic_billing_key',
        existingRecordId: rec.id,
        existingAmount: Number(rec.billedAmount || 0),
      };
    }

    // 2. Legacy random-ID match & full-term / instalment overlap prevention (canonical fee-family alias aware)
    const recTermId = rec.termId || makeTermStamp(rec.academicYear, rec.term)?.termId;
    if (recTermId === term.termId && canonicalFeeFamilySlug(rec.type || '') === targetFamily) {
      const recOcc = normalizeFeeSlug(rec.occurrenceKey || 'term');
      if (targetOcc === 'term' && recOcc === 'term') {
        return {
          isDuplicate: true,
          reason: isArchived ? 'archived_closed_term_obligation' : 'legacy_random_id_match',
          existingRecordId: rec.id,
          existingAmount: Number(rec.billedAmount || 0),
        };
      }
      // Prevent overlapping full-term and instalment obligations for the same student/term/fee
      const isTargetInstalment = targetOcc.startsWith('inst');
      const isRecInstalment = recOcc.startsWith('inst');
      if ((targetOcc === 'term' && isRecInstalment) || (isTargetInstalment && recOcc === 'term')) {
        return {
          isDuplicate: true,
          reason: 'full_term_instalment_overlap',
          existingRecordId: rec.id,
          existingAmount: Number(rec.billedAmount || 0),
        };
      }
    }
  }

  return { isDuplicate: false };
}

/**
 * Authoritatively resolve a student's class against school-scoped classes.
 * Supports exact `classId` match and unambiguous legacy class-name match.
 * Flags ambiguous or unresolved classes so they NEVER silently receive the default rate.
 */
export interface SchoolClassRef {
  id: string;
  name?: string;
  section?: string;
}

export interface ResolvedStudentClass {
  classId: string;
  className: string;
  section?: string;
  valid: boolean;
  status: 'resolved_id' | 'resolved_legacy_name' | 'ambiguous' | 'unresolved';
  warning?: string;
}

const normClassKey = (v: unknown) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');

export function resolveAuthoritativeClassForSchool(
  student: { classId?: unknown; className?: unknown },
  schoolClasses: SchoolClassRef[],
): ResolvedStudentClass {
  const byId = new Map<string, SchoolClassRef>();
  const byNormName = new Map<string, SchoolClassRef[]>();
  for (const c of schoolClasses || []) {
    if (!c || !c.id) continue;
    byId.set(c.id.trim(), c);
    const n = normClassKey(c.name);
    if (n) {
      const list = byNormName.get(n) || [];
      list.push(c);
      byNormName.set(n, list);
    }
  }

  const rawId = typeof student.classId === 'string' ? student.classId.trim() : '';
  const rawName = typeof student.className === 'string' ? student.className.trim() : '';

  if (rawId && INVALID_CLASS_VALUES.has(rawId.toLowerCase())) {
    return { classId: '', className: '', valid: false, status: 'unresolved', warning: `Invalid student classId "${rawId}"` };
  }

  // 1. Exact authoritative classId match
  if (rawId && byId.has(rawId)) {
    const matched = byId.get(rawId)!;
    return {
      classId: matched.id,
      className: matched.name || matched.id,
      section: matched.section,
      valid: true,
      status: 'resolved_id',
    };
  }

  // 2. Unambiguous legacy class-name match (via rawId storing class name, or rawName)
  for (const candidate of [rawId, rawName]) {
    if (!candidate || INVALID_CLASS_VALUES.has(candidate.toLowerCase())) continue;
    const norm = normClassKey(candidate);
    const hits = byNormName.get(norm) || [];
    if (hits.length === 1) {
      const matched = hits[0];
      return {
        classId: matched.id,
        className: matched.name || matched.id,
        section: matched.section,
        valid: true,
        status: 'resolved_legacy_name',
      };
    }
    if (hits.length > 1) {
      return {
        classId: '',
        className: '',
        valid: false,
        status: 'ambiguous',
        warning: `Ambiguous class "${candidate}" matches ${hits.length} classes in this school — manual review required`,
      };
    }
  }

  return {
    classId: rawId,
    className: rawName,
    valid: false,
    status: 'unresolved',
    warning: rawId ? `Class "${rawId}" not found in school classes` : 'Student has no assigned class',
  };
}

/**
 * Authoritatively validate and resolve a student's `classId` for billing.
 * Strictly rejects `"all"` and invalid placeholders.
 */
export function resolveAuthoritativeClassId(studentClassId: unknown, validClassIds?: Set<string>): {
  classId: string;
  valid: boolean;
  warning?: string;
} {
  const raw = typeof studentClassId === 'string' ? studentClassId.trim() : '';
  if (!raw || INVALID_CLASS_VALUES.has(raw.toLowerCase())) {
    return { classId: '', valid: false, warning: 'Student has no assigned classId' };
  }
  if (validClassIds && validClassIds.size > 0 && !validClassIds.has(raw)) {
    return { classId: raw, valid: false, warning: `Class "${raw}" not found in school classes` };
  }
  return { classId: raw, valid: true };
}

export interface FeeScheduleEntry {
  id: string;
  schoolId: string;
  feeType: string;
  label: string;
  academicYear: string;
  term: string;
  termId: string;
  version: number;
  status: 'Draft' | 'Approved' | 'Superseded';
  compulsory: boolean;
  defaultAmount: number;
  /** Optional class-specific amounts keyed by classId */
  classAmounts?: Record<string, number>;
  /** Optional category-specific amounts (e.g. Boarding, Day) */
  categoryAmounts?: Record<string, number>;
  /** Optional section-specific amounts (e.g. Early Years, Primary, JHS) */
  sectionAmounts?: Record<string, number>;
  /** Optional approved occurrence identifiers (e.g. ['instalment_1', 'instalment_2']) */
  allowedOccurrences?: string[];
}

export interface StudentConcession {
  id: string;
  status: 'Approved' | 'Pending' | 'Revoked';
  feeType?: string; // '*' or specific feeType
  kind: 'exempt' | 'percent_discount' | 'fixed_discount' | 'custom_amount';
  value?: number;
}

export interface ResolvedFeeLine {
  grossAmount: number;
  discountAmount: number;
  netAmount: number;
  exempt: boolean;
  needsReview: boolean;
  reviewReason?: string;
  /** No applicable rate is configured (no class/category/section match and no positive default). Never billed as GH₵0. */
  rateNotConfigured?: boolean;
  /** An explicit class/category/section rate of GH₵0: the fee does not apply to this student. */
  notApplicable?: boolean;
  source: 'schedule_class' | 'schedule_category' | 'schedule_section' | 'schedule_default' | 'concession_custom';
  /** Human-readable pricing basis for UI & audit disclosure (e.g. 'Class Rate — KG 1', 'Boarding Rate', 'Default Rate') */
  pricingBasis: string;
}

/**
 * Resolve approved schedule amount + approved concessions for one student and one fee schedule.
 *
 * Documented rate precedence (highest to lowest):
 *   1. Class-specific rate (`classAmounts` matched by canonical `classId`, or unambiguous `className`)
 *   2. Boarding / Category-specific rate (`categoryAmounts` e.g. `Boarder`/`Boarding`, `Day`)
 *   3. Section-specific rate (`sectionAmounts` e.g. `Early Years`, `Primary`, `JHS`)
 *   4. Schedule Default rate (`defaultAmount`)
 *
 * Financial policy invariants:
 *  - Sponsorship (`isSponsored`) is NEVER treated automatically as a fee waiver.
 *  - Conflicting or unresolvable concessions set `needsReview: true` instead of silently overbilling.
 *  - Negative amounts are rejected (net is clamped >= 0 with review flag if concession > gross).
 */
export function resolveScheduledFeeAmount(params: {
  schedule: FeeScheduleEntry;
  student: { classId?: string; className?: string; boardingStatus?: string; section?: string; isSponsored?: boolean };
  concessions?: StudentConcession[];
}): ResolvedFeeLine {
  const res = resolveScheduledFeeAmountCore(params);
  // Bulk-billing activation guard: a rate that resolves to GH₵0 is never silently billed.
  //  - No class/category/section rate matched and no positive default: the rate is NOT CONFIGURED (needs review,
  //    never treated as zero).
  //  - An explicit class/category/section rate of exactly 0: the fee is NOT APPLICABLE to this student (skipped).
  // Exemptions, review states and approved custom concession amounts keep their own meaning.
  if (!res.exempt && !res.needsReview && res.source !== 'concession_custom' && res.grossAmount <= 0) {
    return res.source === 'schedule_default'
      ? { ...res, rateNotConfigured: true }
      : { ...res, notApplicable: true };
  }
  return res;
}

function resolveScheduledFeeAmountCore(params: {
  schedule: FeeScheduleEntry;
  student: { classId?: string; className?: string; boardingStatus?: string; section?: string; isSponsored?: boolean };
  concessions?: StudentConcession[];
}): ResolvedFeeLine {
  const { schedule, student, concessions = [] } = params;
  let gross = Number(schedule.defaultAmount || 0);
  let source: ResolvedFeeLine['source'] = 'schedule_default';
  let pricingBasis = 'Default Rate';

  // 3. Section rate
  let matchedSectionVal: number | undefined;
  let matchedSectionLabel = '';
  if (student.section && schedule.sectionAmounts) {
    const secKey = Object.keys(schedule.sectionAmounts).find(k => normClassKey(k) === normClassKey(student.section));
    if (secKey && typeof schedule.sectionAmounts[secKey] === 'number') {
      matchedSectionVal = schedule.sectionAmounts[secKey];
      matchedSectionLabel = `Section Rate — ${student.section}`;
      gross = matchedSectionVal;
      source = 'schedule_section';
      pricingBasis = matchedSectionLabel;
    }
  }

  // 2. Category / Boarding rate (normalizes 'Boarder' <-> 'Boarding', 'Day' <-> 'Day Student')
  let matchedCategoryVal: number | undefined;
  let matchedCategoryLabel = '';
  if (student.boardingStatus && schedule.categoryAmounts) {
    const normB = normClassKey(student.boardingStatus);
    const catAliases = normB.startsWith('board') ? ['boarder', 'boarding'] : normB.startsWith('day') ? ['day', 'day student'] : [normB];
    const catKey = Object.keys(schedule.categoryAmounts).find(k => catAliases.includes(normClassKey(k)));
    if (catKey && typeof schedule.categoryAmounts[catKey] === 'number') {
      matchedCategoryVal = schedule.categoryAmounts[catKey];
      matchedCategoryLabel = normB.startsWith('board') ? 'Boarding Rate' : normB.startsWith('day') ? 'Day Student Rate' : `Category Rate — ${student.boardingStatus}`;
      gross = matchedCategoryVal;
      source = 'schedule_category';
      pricingBasis = matchedCategoryLabel;
    }
  }

  // 1. Class-specific rate (highest precedence: canonical classId first, then exact normalized className)
  let matchedClassVal: number | undefined;
  if (schedule.classAmounts) {
    const cid = String(student.classId || '').trim();
    const cname = String(student.className || '').trim();
    if (cid && typeof schedule.classAmounts[cid] === 'number') {
      matchedClassVal = schedule.classAmounts[cid];
    } else if (cname) {
      const nameKey = Object.keys(schedule.classAmounts).find(k => normClassKey(k) === normClassKey(cname));
      if (nameKey && typeof schedule.classAmounts[nameKey] === 'number') {
        matchedClassVal = schedule.classAmounts[nameKey];
      }
    }
    if (typeof matchedClassVal === 'number') {
      gross = matchedClassVal;
      source = 'schedule_class';
      pricingBasis = `Class Rate — ${cname || cid}`;
    }
  }
  gross = r2(gross);

  // Section 6 / AUD-FIN-11 / AUD-FIN-42: Flag ambiguous overlapping rates when competing tiers disagree:
  // - class vs category (Boarding/Day) when both match and differ
  // - category (Boarding/Day) vs section when no class rate matched and both match and differ
  // (Class + Section without conflicting category does NOT flag: class is strictly more specific than section.)
  if (
    typeof matchedClassVal === 'number' &&
    typeof matchedCategoryVal === 'number' &&
    Math.abs(r2(matchedClassVal) - r2(matchedCategoryVal)) > 0.009
  ) {
    return {
      grossAmount: gross,
      discountAmount: 0,
      netAmount: gross,
      exempt: false,
      needsReview: true,
      reviewReason: `Overlapping ${pricingBasis} (GH₵${r2(matchedClassVal).toFixed(2)}) and ${matchedCategoryLabel} (GH₵${r2(matchedCategoryVal).toFixed(2)}) — review or Director override required`,
      source,
      pricingBasis,
    };
  }
  if (
    typeof matchedClassVal !== 'number' &&
    typeof matchedCategoryVal === 'number' &&
    typeof matchedSectionVal === 'number' &&
    Math.abs(r2(matchedCategoryVal) - r2(matchedSectionVal)) > 0.009
  ) {
    return {
      grossAmount: gross,
      discountAmount: 0,
      netAmount: gross,
      exempt: false,
      needsReview: true,
      reviewReason: `Overlapping ${matchedCategoryLabel} (GH₵${r2(matchedCategoryVal).toFixed(2)}) and ${matchedSectionLabel} (GH₵${r2(matchedSectionVal).toFixed(2)}) — review or Director override required`,
      source,
      pricingBasis,
    };
  }

  if (gross < 0 || !Number.isFinite(gross)) {
    return { grossAmount: 0, discountAmount: 0, netAmount: 0, exempt: false, needsReview: true, reviewReason: 'Invalid schedule amount', source, pricingBasis };
  }

  const slug = normalizeFeeSlug(schedule.feeType);
  const matching = concessions.filter(c =>
    c.status === 'Approved' && (!c.feeType || c.feeType === '*' || normalizeFeeSlug(c.feeType) === slug),
  );

  if (matching.length > 1) {
    return {
      grossAmount: gross,
      discountAmount: 0,
      netAmount: gross,
      exempt: false,
      needsReview: true,
      reviewReason: 'Multiple overlapping approved concessions — manual review required',
      source,
      pricingBasis,
    };
  }

  if (matching.length === 1) {
    const c = matching[0];
    if (c.kind === 'exempt') {
      return { grossAmount: gross, discountAmount: gross, netAmount: 0, exempt: true, needsReview: false, source, pricingBasis };
    }
    if (c.kind === 'custom_amount') {
      const val = r2(Number(c.value ?? NaN));
      if (!Number.isFinite(val) || val < 0) {
        return { grossAmount: gross, discountAmount: 0, netAmount: gross, exempt: false, needsReview: true, reviewReason: 'Invalid custom concession amount', source, pricingBasis };
      }
      return { grossAmount: val, discountAmount: 0, netAmount: val, exempt: false, needsReview: false, source: 'concession_custom', pricingBasis: 'Approved Custom Concession' };
    }
    if (c.kind === 'percent_discount') {
      const pct = Number(c.value ?? NaN);
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
        return { grossAmount: gross, discountAmount: 0, netAmount: gross, exempt: false, needsReview: true, reviewReason: 'Invalid discount percentage', source, pricingBasis };
      }
      const disc = r2((gross * pct) / 100);
      return { grossAmount: gross, discountAmount: disc, netAmount: r2(gross - disc), exempt: false, needsReview: false, source, pricingBasis };
    }
    if (c.kind === 'fixed_discount') {
      const disc = r2(Number(c.value ?? NaN));
      if (!Number.isFinite(disc) || disc < 0) {
        return { grossAmount: gross, discountAmount: 0, netAmount: gross, exempt: false, needsReview: true, reviewReason: 'Invalid fixed discount amount', source, pricingBasis };
      }
      if (disc > gross) {
        return { grossAmount: gross, discountAmount: gross, netAmount: 0, exempt: false, needsReview: true, reviewReason: 'Fixed discount exceeds gross fee — confirm net zero', source, pricingBasis };
      }
      return { grossAmount: gross, discountAmount: disc, netAmount: r2(gross - disc), exempt: false, needsReview: false, source, pricingBasis };
    }
  }

  return { grossAmount: gross, discountAmount: 0, netAmount: gross, exempt: false, needsReview: false, source, pricingBasis };
}

/**
 * Partition an array of items into Firestore-safe write chunks accounting for total writes per item
 * plus overhead writes (e.g., batch progress + audit log) so no batch ever exceeds 500 writes.
 */
export function planWriteChunks<T>(
  items: T[],
  writesPerItem = 2,
  overheadWritesPerChunk = 2,
  maxWrites = MAX_FIRESTORE_BATCH_WRITES,
): T[][] {
  const perItem = Math.max(1, Math.floor(writesPerItem));
  const capacity = Math.max(1, Math.floor((maxWrites - Math.max(0, overheadWritesPerChunk)) / perItem));
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += capacity) {
    chunks.push(items.slice(i, i + capacity));
  }
  return chunks;
}
