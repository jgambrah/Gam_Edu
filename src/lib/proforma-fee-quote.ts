/**
 * Prospective Parent Fee Quotation (Proforma Bill) Engine & Branded A4 PDF Generator.
 *
 * Implements PQ-01 through PQ-08:
 *  - PQ-01: Compulsory approved fees are ALWAYS included automatically and cannot be deselected.
 *  - PQ-02: Explicitly separates:
 *      A. Recurring Compulsory Term Fees
 *      B. One-Time Admission Charges
 *      C. Optional Services & Materials
 *      D. Daily / Usage-Based Charges (shown as rates; estimated term total only when days are established)
 *  - PQ-03: Reuses `resolveScheduledFeeAmount` (class, category, section, default) and blocks silent
 *      fallback on pricing conflicts, duplicate approved fee families, or inactive/retired classes.
 *  - PQ-04: Enforces academic year/term matching and optional effectiveFrom/effectiveTo schedule dates;
 *      communicates clearly when no approved schedules exist rather than inventing a fee.
 *  - PQ-05: Branded A4 PDF with dedicated Accounts & Billing contact fallback, quotation validity wording,
 *      and mandatory PROFORMA non-obligation statement.
 *  - PQ-06: Strictly non-posting (pure read-only calculation; zero database writes).
 *  - PQ-07: Single authoritative `ProformaFeeQuote` object drives on-screen preview, PDF, Print, and WhatsApp.
 */
import jsPDF from 'jspdf';
import {
  canonicalFeeFamilySlug,
  INVALID_CLASS_VALUES,
  resolveScheduledFeeAmount,
  type FeeScheduleEntry,
} from './billing-engine';

const ALLOWED_PROFORMA_ROLES = new Set([
  'accountant',
  'accounts officer',
  'finance',
  'finance officer',
  'bursar',
  'director',
  'administrator',
  'admin',
  'principal',
  'headmaster',
  'headmistress',
  'owner',
  'super_admin',
  'super admin',
]);

/** Role guard: only Accountant, Director, and Administrator (and SuperAdmin) may generate proforma fee quotes. */
export function canGenerateProformaQuote(role?: string | null): boolean {
  const norm = String(role || '').trim().toLowerCase();
  return ALLOWED_PROFORMA_ROLES.has(norm);
}

const r2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const toP = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100);
const fromP = (p: number) => r2(p / 100);

export interface ProformaScheduleEntry extends FeeScheduleEntry {
  /** Optional schedule recurrence hint ('recurring' default | 'one_time'). */
  frequency?: 'recurring' | 'one_time';
  /** Optional ISO date (YYYY-MM-DD) when schedule becomes effective. */
  effectiveFrom?: string | null;
  /** Alias used by Fees Settings (`schoolSettings/{schoolId}/feeSchedules`). */
  effectiveDate?: string | null;
  /** Optional ISO date (YYYY-MM-DD) when schedule expires. */
  effectiveTo?: string | null;
  /** Optional school-configured payment due date (informational ONLY; never filters schedule eligibility). */
  dueDate?: string | null;
  paymentDueDate?: string | null;
}

export interface ProformaAcademicCalendar {
  currentAcademicYear: string;
  currentTerm: string;
  termStartDate: string | null;
  termEndDate: string | null;
  nextTermDate: string | null;
  paymentDueDate: string | null;
}

export interface ProformaPeriodStatusCounts {
  draft: number;
  pending: number;
  inactive: number;
  superseded: number;
}

export type ProformaScheduleDiagnostic =
  | 'ok'
  | 'no_schedules_configured'
  | 'awaiting_approval'
  | 'excluded_by_effective_date'
  | 'no_class_rate_configured'
  | 'blocking_conflicts';

const TERM_ORDER = ['First Term', 'Second Term', 'Third Term'] as const;

function nextAcademicYearString(yr: string): string | null {
  const m = String(yr || '').trim().match(/^(\d{4})\s*[-/]\s*(\d{4})$/);
  if (!m) return null;
  return `${Number(m[1]) + 1}-${Number(m[2]) + 1}`;
}

/**
 * Automatically derives the target term's start date from the school's authoritative academic calendar.
 * Never hardcodes January or assumes all schools share the same calendar.
 */
export function deriveTargetTermStartIso(
  calendar: ProformaAcademicCalendar | null | undefined,
  academicYear: string,
  term: string,
): string | null {
  if (!calendar) return null;
  const targetYr = String(academicYear || '').trim();
  const targetTerm = String(term || '').trim();
  const curYr = String(calendar.currentAcademicYear || '').trim();
  const curTerm = String(calendar.currentTerm || '').trim();

  if (targetYr === curYr && targetTerm === curTerm) {
    return calendar.termStartDate && /^\d{4}-\d{2}-\d{2}$/.test(calendar.termStartDate) ? calendar.termStartDate : null;
  }

  const curIdx = TERM_ORDER.indexOf(curTerm as any);
  const targetIdx = TERM_ORDER.indexOf(targetTerm as any);
  if (curIdx >= 0 && targetIdx >= 0 && calendar.nextTermDate && /^\d{4}-\d{2}-\d{2}$/.test(calendar.nextTermDate)) {
    const isNextInSameYear = targetYr === curYr && targetIdx === curIdx + 1;
    const isNextYearFirstTerm = curIdx === 2 && targetIdx === 0 && nextAcademicYearString(curYr) === targetYr;
    if (isNextInSameYear || isNextYearFirstTerm) {
      return calendar.nextTermDate;
    }
  }
  return null;
}

export interface ProformaSchoolInfo {
  name: string;
  address?: string;
  phone?: string;
  email?: string;
  motto?: string;
  billingContactLabel?: string;
  billingContactPhone?: string;
  billingContactEmail?: string;
  billingOfficeHours?: string;
  paymentInstructions?: string;
  /** Optional school-configured quotation validity in days (if omitted, uses approved-schedule-at-admission wording). */
  quotationValidityDays?: number | null;
}

export interface ProformaDailyRateInput {
  id: string;
  label: string;
  /** Fee family slug (e.g. 'canteen', 'transport') used to prevent double counting against fixed term schedules. */
  serviceKey: 'canteen' | 'transport' | 'other';
  dailyRateGhs: number;
  /** Only set when the number of school days for the term is officially established. */
  establishedTermDays?: number | null;
}

export interface ProformaDailyRateLine {
  id: string;
  label: string;
  /** Where this figure came from: school Fees Settings / daily-rate settings, or added by the accountant. */
  source: ProformaLineSource;
  serviceKey: 'canteen' | 'transport' | 'other';
  dailyRateGhs: number;
  establishedTermDays: number | null;
  estimatedTermTotalGhs: number | null;
  note: string;
}

export type ProformaLineSource = 'fees_settings' | 'manual';

/**
 * An item the accountant adds because it is not configured in Fees Settings.
 *  - 'admission'  -> B. One-time admission charge
 *  - 'optional'   -> C. Optional service / material
 *  - 'recurring'  -> A. Recurring term fee not yet configured
 *  - 'daily'      -> D. Daily / usage-based rate (unitAmount = rate per day, quantity = estimated school days, optional)
 * When both `unitAmount` and `quantity` are given the line total is unit x quantity (exact, in pesewas);
 * otherwise `amount` is used as the line total.
 */
export interface ProformaExtraItem {
  id: string;
  label: string;
  amount: number;
  category: 'admission' | 'optional' | 'recurring' | 'daily';
  quantity?: number;
  unitAmount?: number;
}

/** One approved fee item as it applies to the selected class / student category (drives the dialog list). */
export interface ProformaScheduleOption {
  id: string;
  label: string;
  feeType: string;
  /** Effective compulsory flag (recurring boarding fees are compulsory for Boarding students). */
  compulsory: boolean;
  bucket: 'recurring_compulsory' | 'one_time_admission' | 'optional_service';
  status: 'ok' | 'not_configured' | 'conflict';
  /** Resolved rate for the selected class / category; null when not configured or in conflict. */
  amount: number | null;
  pricingBasis: string;
  reason?: string;
  version?: number;
  source: 'fees_settings';
}

/** A fee item that applies to this quotation but has no usable rate: never silently treated as GH₵0. */
export interface ProformaUnconfiguredItem {
  scheduleId: string;
  label: string;
  compulsory: boolean;
  reason: string;
}

/** A manually added item that was left out because the same item is already in the quotation. */
export interface ProformaSkippedDuplicate {
  label: string;
  reason: string;
}

export interface ProformaQuoteLine {
  id: string;
  label: string;
  feeType: string;
  bucket: 'recurring_compulsory' | 'one_time_admission' | 'optional_service';
  compulsory: boolean;
  amount: number;
  pricingBasis: string;
  scheduleVersion?: number;
  /** 'fees_settings' = authoritative configured rate; 'manual' = added by the accountant for this quotation only. */
  source: ProformaLineSource;
  quantity?: number;
  unitAmount?: number;
}

export interface ProformaPricingConflict {
  scheduleId: string;
  label: string;
  reason: string;
}

export interface ProformaFeeQuote {
  quoteReference: string;
  isNonPostingProforma: true;
  issuedDateIso: string;
  validUntilIso: string | null;
  validityStatement: string;
  /** Optional informational school fees payment due date (never required; never affects fee retrieval). */
  paymentDueDateIso: string | null;
  school: ProformaSchoolInfo;
  academicYear: string;
  term: string;
  classId: string;
  className: string;
  section?: string;
  boardingStatus: 'Day' | 'Boarding';
  prospectiveStudentName?: string;
  prospectiveParentName?: string;
  preparedByName?: string;
  // Section A, B, C, D (PQ-02)
  recurringCompulsoryLines: ProformaQuoteLine[];
  oneTimeAdmissionLines: ProformaQuoteLine[];
  optionalServiceLines: ProformaQuoteLine[];
  dailyRateLines: ProformaDailyRateLine[];
  // Backward-compatible combined subtotals + explicit recurring vs initial admission totals
  recurringCompulsorySubtotal: number;
  oneTimeAdmissionSubtotal: number;
  optionalServiceSubtotal: number;
  /** Recurring term fee subtotal (Section A — all recurring compulsory term fees including boarding for Boarding students). */
  recurringTermSubtotal: number;
  /** Fixed initial admission cost (Section A + Section B + Section C; excludes daily usage-based charges). */
  fixedInitialAdmissionCost: number;
  /** Total estimated initial admission cost (alias for fixedInitialAdmissionCost). */
  totalInitialAdmissionCost: number;
  /** Alias for fixedInitialAdmissionCost for consistent downstream rendering. */
  grandTotal: number;
  /** Sum of daily/usage-based charges that have an established school-day count (0 if none). */
  estimatedDailyChargesSubtotal: number;
  /** Fixed Initial Admission Cost + Estimated Daily Charges (null when no daily charge has an established day count). */
  combinedEstimatedExpenditure: number | null;
  /** Labels of daily/usage items included in `combinedEstimatedExpenditure`. */
  includedEstimatedDailyLabels: string[];
  /** Labels of usage-based daily items excluded from `combinedEstimatedExpenditure` (rate-only). */
  excludedUsageOnlyLabels: string[];
  // PQ-03 & PQ-04 diagnostic flags
  conflicts: ProformaPricingConflict[];
  /** Every approved fee item for this period, resolved for the selected class and category (selection UI). */
  scheduleOptions: ProformaScheduleOption[];
  /** Applicable fee items with no configured rate (not included in totals; accountant must add manually or configure). */
  unconfiguredItems: ProformaUnconfiguredItem[];
  duplicateExtrasSkipped: ProformaSkippedDuplicate[];
  hasBlockingConflicts: boolean;
  noApprovedSchedulesForPeriod: boolean;
  /** True when at least one authoritative Fees Settings item is included in this quotation. */
  hasConfiguredTermFees: boolean;
  /** Specific diagnostic state so UI messages never conflate empty config, pending approval, date window, or missing class rate. */
  scheduleDiagnostic: ProformaScheduleDiagnostic;
  scheduleDiagnosticMessage: string | null;
  classInactiveError: string | null;
  contactDisplay: {
    label: string;
    phone?: string;
    email?: string;
    officeHours?: string;
  };
  disclaimer: string;
}

export interface BuildProformaQuoteInput {
  school: ProformaSchoolInfo;
  academicYear: string;
  term: string;
  classId: string;
  className: string;
  /** Optional class status (e.g. 'Active' | 'Inactive' | 'Archived' | 'Retired'). */
  classStatus?: string | null;
  /** Optional school section (e.g. 'Early Years', 'Primary', 'JHS'). */
  section?: string;
  boardingStatus?: 'Day' | 'Boarding';
  schedules: ProformaScheduleEntry[];
  /**
   * Optional IDs of OPTIONAL (`!compulsory`) approved schedules chosen by the officer.
   * Compulsory approved schedules are ALWAYS included automatically (PQ-01) and cannot be deselected.
   */
  selectedOptionalScheduleIds?: string[];
  extras?: ProformaExtraItem[];
  dailyRates?: ProformaDailyRateInput[];
  prospectiveStudentName?: string;
  prospectiveParentName?: string;
  preparedByName?: string;
  issuedDateIso?: string;
  /** Optional ISO date (YYYY-MM-DD) when the target academic term starts (supports quoting in Dec for Jan term). */
  targetTermStartIso?: string | null;
  /** Optional non-approved schedule counts for `(academicYear, term)` used strictly for accurate diagnostic messages. */
  periodStatusCounts?: ProformaPeriodStatusCounts | null;
  /** Optional informational payment due date (YYYY-MM-DD); never affects schedule eligibility or fee amounts. */
  paymentDueDateIso?: string | null;
  /** Override validity days if configured on school settings. */
  validDays?: number | null;
}

export const PROFORMA_TITLE = 'PROFORMA FEE QUOTATION — ADMISSION ENQUIRY';

export const PROFORMA_DISCLAIMER =
  'PROFORMA FEE QUOTATION — ADMISSION ENQUIRY. This document is not an invoice, receipt, confirmation of admission, or posted financial obligation. No student account or ledger charge has been created. Estimated future or usage-based fees are indicative only.';

function isOneTimeAdmissionSchedule(s: ProformaScheduleEntry): boolean {
  if (s.frequency === 'one_time') return true;
  const family = canonicalFeeFamilySlug(s.feeType);
  if (family === 'admission_fee') return true;
  const lbl = `${s.feeType || ''} ${s.label || ''}`.toLowerCase();
  return /\b(admission|registration|enrolment|enrollment|prospectus|one[- ]?time)\b/.test(lbl);
}

/**
 * Determine whether an Approved schedule matching the target `(academicYear, term)` is effective.
 * Supports quoting in advance (e.g., December quote for an upcoming January term whose `effectiveFrom` /
 * `effectiveDate` starts in January) while strictly excluding expired schedules whose `effectiveTo` has already passed.
 * Payment due dates are NEVER used to filter schedule eligibility.
 */
function isScheduleEffectiveForTargetPeriod(
  s: ProformaScheduleEntry,
  issuedDateIso: string,
  targetTermStartIso?: string | null,
): boolean {
  const refDate = targetTermStartIso && /^\d{4}-\d{2}-\d{2}$/.test(targetTermStartIso) ? targetTermStartIso : issuedDateIso;
  if (s.effectiveTo && /^\d{4}-\d{2}-\d{2}$/.test(s.effectiveTo) && refDate > s.effectiveTo) {
    return false;
  }
  const effFrom = s.effectiveFrom || s.effectiveDate || null;
  if (
    targetTermStartIso &&
    /^\d{4}-\d{2}-\d{2}$/.test(targetTermStartIso) &&
    effFrom &&
    /^\d{4}-\d{2}-\d{2}$/.test(effFrom) &&
    targetTermStartIso < effFrom
  ) {
    return true;
  }
  return true;
}

function isRecurringBoardingSchedule(s: ProformaScheduleEntry): boolean {
  return canonicalFeeFamilySlug(s.feeType) === 'boarding_fee' && !isOneTimeAdmissionSchedule(s);
}

/**
 * Pure deterministic builder for a Prospective Parent Proforma Fee Quotation (PQ-01..PQ-07).
 */
export function buildProformaFeeQuote(input: BuildProformaQuoteInput): ProformaFeeQuote {
  const boardingStatus: 'Day' | 'Boarding' = input.boardingStatus === 'Boarding' ? 'Boarding' : 'Day';
  const issuedDateIso = input.issuedDateIso || new Date().toISOString().slice(0, 10);

  // PQ-05: Validity wording
  const configuredValidDays =
    typeof input.validDays === 'number' && input.validDays > 0
      ? Math.min(90, Math.round(input.validDays))
      : typeof input.school.quotationValidityDays === 'number' && input.school.quotationValidityDays > 0
        ? Math.min(90, Math.round(input.school.quotationValidityDays))
        : null;

  let validUntilIso: string | null = null;
  let validityStatement = 'Subject to the school’s approved fee schedule applicable at the time of admission.';
  if (configuredValidDays !== null) {
    const validDt = new Date(`${issuedDateIso}T00:00:00.000Z`);
    validDt.setUTCDate(validDt.getUTCDate() + configuredValidDays);
    validUntilIso = validDt.toISOString().slice(0, 10);
    validityStatement = `Valid until ${validUntilIso} (${configuredValidDays} days from issue), subject to the approved fee schedule applicable at admission.`;
  }

  // PQ-03: Guard against inactive / retired / invalid classes
  const normClassId = String(input.classId || '').trim().toLowerCase();
  const normClassStatus = String(input.classStatus || 'active').trim().toLowerCase();
  let classInactiveError: string | null = null;
  if (INVALID_CLASS_VALUES.has(normClassId)) {
    classInactiveError = 'Select a valid active class before generating a fee quotation.';
  } else if (['inactive', 'archived', 'retired', 'disabled'].includes(normClassStatus)) {
    classInactiveError = `Class "${input.className}" is ${input.classStatus}. Select an active class for admission quotations.`;
  }

  // PQ-04: Filter strictly to Approved schedules matching Academic Year, Term, and Effective Date window
  const targetYear = String(input.academicYear || '').trim();
  const targetTerm = String(input.term || '').trim();
  const periodApproved = (input.schedules || []).filter(
    (s) =>
      s.status === 'Approved' &&
      String(s.academicYear || '').trim() === targetYear &&
      String(s.term || '').trim() === targetTerm,
  );
  const eligible = periodApproved.filter((s) =>
    isScheduleEffectiveForTargetPeriod(s, issuedDateIso, input.targetTermStartIso),
  );
  const excludedByEffectiveDateCount = periodApproved.length - eligible.length;

  const noApprovedSchedulesForPeriod = eligible.length === 0;
  const conflicts: ProformaPricingConflict[] = [];

  // PQ-03: Detect duplicate Approved schedules for the same fee family in the same period
  const seenFamily = new Map<string, ProformaScheduleEntry>();
  for (const s of eligible) {
    const fam = canonicalFeeFamilySlug(s.feeType);
    const prev = seenFamily.get(fam);
    if (prev && prev.id !== s.id) {
      conflicts.push({
        scheduleId: s.id,
        label: s.label || s.feeType,
        reason: `Multiple Approved schedules exist for "${s.feeType}" (${prev.label} v${prev.version} and ${s.label} v${s.version}). Resolve the duplicate schedule in Finance Settings before issuing this quotation.`,
      });
    } else {
      seenFamily.set(fam, s);
    }
  }

  const optionalSelectedSet = new Set(input.selectedOptionalScheduleIds || []);
  const scheduleOptions: ProformaScheduleOption[] = [];
  const unconfiguredItems: ProformaUnconfiguredItem[] = [];
  const duplicateExtrasSkipped: ProformaSkippedDuplicate[] = [];
  const recurringCompulsoryLines: ProformaQuoteLine[] = [];
  const oneTimeAdmissionLines: ProformaQuoteLine[] = [];
  const optionalServiceLines: ProformaQuoteLine[] = [];
  const fixedScheduleText = new Set<string>();

  if (!classInactiveError) {
    for (const s of eligible) {
      const isBoardingFeeForBoarder = boardingStatus === 'Boarding' && isRecurringBoardingSchedule(s);
      const effectivelyCompulsory = s.compulsory || isBoardingFeeForBoarder;

      const resolved = resolveScheduledFeeAmount({
        schedule: s,
        student: {
          classId: input.classId,
          className: input.className,
          boardingStatus,
          section: input.section,
        },
      });

      // Skip zero-amount category-specific boarding schedules for Day students (not applicable, not "unconfigured")
      if (isRecurringBoardingSchedule(s) && !resolved.needsReview && resolved.netAmount <= 0) continue;

      const isOneTime = isOneTimeAdmissionSchedule(s);
      const optionBucket: ProformaQuoteLine['bucket'] = !effectivelyCompulsory
        ? 'optional_service'
        : isOneTime
          ? 'one_time_admission'
          : 'recurring_compulsory';
      const notConfiguredReason = `No rate is configured for ${input.className || 'this class'} (${boardingStatus}). Set it in Fees Settings, or add the item manually below.`;
      scheduleOptions.push({
        id: s.id,
        label: s.label || s.feeType,
        feeType: s.feeType,
        compulsory: effectivelyCompulsory,
        bucket: optionBucket,
        status: resolved.needsReview ? 'conflict' : resolved.netAmount <= 0 ? 'not_configured' : 'ok',
        amount: resolved.needsReview || resolved.netAmount <= 0 ? null : r2(resolved.netAmount),
        pricingBasis: resolved.pricingBasis,
        reason: resolved.needsReview ? resolved.reviewReason : resolved.netAmount <= 0 ? notConfiguredReason : undefined,
        version: s.version,
        source: 'fees_settings',
      });

      // PQ-01: Compulsory schedules (including recurring boarding fees for Boarding students) are ALWAYS included
      if (!effectivelyCompulsory && !optionalSelectedSet.has(s.id)) continue;

      if (resolved.needsReview) {
        conflicts.push({
          scheduleId: s.id,
          label: s.label || s.feeType,
          reason:
            resolved.reviewReason ||
            `Unresolved pricing conflict on "${s.label || s.feeType}". Resolve the Approved Fee Schedule in Finance Settings before issuing this quotation.`,
        });
        continue;
      }

      // A fee item with no usable rate is NEVER quoted as GH₵0.00: it is listed as "Rate Not Configured".
      if (resolved.netAmount <= 0) {
        unconfiguredItems.push({
          scheduleId: s.id,
          label: s.label || s.feeType,
          compulsory: effectivelyCompulsory,
          reason: notConfiguredReason,
        });
        continue;
      }

      const bucket = optionBucket;

      const line: ProformaQuoteLine = {
        id: s.id,
        label: s.label || s.feeType,
        feeType: s.feeType,
        bucket,
        compulsory: effectivelyCompulsory,
        amount: r2(resolved.netAmount),
        pricingBasis: resolved.pricingBasis,
        scheduleVersion: s.version,
        source: 'fees_settings',
      };

      fixedScheduleText.add(`${s.feeType} ${s.label}`.toLowerCase());

      if (bucket === 'recurring_compulsory') recurringCompulsoryLines.push(line);
      else if (bucket === 'one_time_admission') oneTimeAdmissionLines.push(line);
      else optionalServiceLines.push(line);
    }
  }

  // Manually added items (never override a configured rate; never alter Fees Settings).
  // A duplicate of an item already in the quotation is left out and reported, not silently double counted.
  const includedFamilies = new Set<string>();
  const includedLabels = new Set<string>();
  const labelKey = (v: string) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  for (const l of [...recurringCompulsoryLines, ...oneTimeAdmissionLines, ...optionalServiceLines]) {
    includedFamilies.add(canonicalFeeFamilySlug(l.feeType));
    includedFamilies.add(canonicalFeeFamilySlug(l.label));
    includedLabels.add(labelKey(l.label));
  }
  const manualDailyInputs: ProformaDailyRateInput[] = [];
  for (const extra of input.extras || []) {
    const label = String(extra.label || '').trim();
    if (!label) continue;
    const qtyRaw = Number(extra.quantity);
    const qty = Number.isFinite(qtyRaw) && qtyRaw > 0 ? Math.round(qtyRaw * 1000) / 1000 : null;
    const unitRaw = Number(extra.unitAmount);
    const unit = Number.isFinite(unitRaw) && unitRaw > 0 ? r2(unitRaw) : null;
    const category = extra.category;

    const dupKey = labelKey(label);
    const fam = canonicalFeeFamilySlug(label);
    if (includedLabels.has(dupKey) || includedFamilies.has(fam)) {
      duplicateExtrasSkipped.push({
        label,
        reason: `"${label}" is already in this quotation (configured fee or another added item), so it was not added again.`,
      });
      continue;
    }

    if (category === 'daily') {
      const rate = unit ?? r2(Number(extra.amount || 0));
      if (rate <= 0) continue;
      includedLabels.add(dupKey);
      includedFamilies.add(fam);
      manualDailyInputs.push({
        id: extra.id,
        label,
        serviceKey: 'other',
        dailyRateGhs: rate,
        establishedTermDays: qty !== null ? Math.round(qty) : null,
      });
      continue;
    }

    const amt = unit !== null && qty !== null ? fromP(Math.round(toP(unit) * qty)) : r2(Number(extra.amount || 0));
    if (amt <= 0) continue;
    const bucket: ProformaQuoteLine['bucket'] =
      category === 'admission' ? 'one_time_admission' : category === 'recurring' ? 'recurring_compulsory' : 'optional_service';
    const line: ProformaQuoteLine = {
      id: extra.id,
      label: qty !== null && unit !== null && qty !== 1 ? `${label} (${qty} × GH₵${unit.toFixed(2)})` : label,
      feeType:
        category === 'admission' ? 'One-Time Admission Charge' : category === 'recurring' ? 'Recurring Term Fee (added)' : 'Optional Service / Material',
      bucket,
      compulsory: category === 'recurring',
      amount: amt,
      pricingBasis: category === 'admission' ? 'One-Time Admission' : category === 'recurring' ? 'Recurring Item' : 'Optional Item',
      source: 'manual',
      ...(qty !== null ? { quantity: qty } : {}),
      ...(unit !== null ? { unitAmount: unit } : {}),
    };
    includedLabels.add(dupKey);
    includedFamilies.add(fam);
    fixedScheduleText.add(label.toLowerCase());
    if (bucket === 'one_time_admission') oneTimeAdmissionLines.push(line);
    else if (bucket === 'recurring_compulsory') recurringCompulsoryLines.push(line);
    else optionalServiceLines.push(line);
  }

  // PQ-02 Section D & Section 7: Daily / usage-based rates (never double-counted with fixed term charges)
  const fixedJoined = Array.from(fixedScheduleText).join(' ');
  const dailyRateLines: ProformaDailyRateLine[] = [];
  for (const dr of [...(input.dailyRates || []), ...manualDailyInputs]) {
    const isManualDaily = manualDailyInputs.includes(dr);
    const rate = r2(Number(dr.dailyRateGhs || 0));
    if (!dr.label?.trim() || rate <= 0) continue;
    // Avoid double counting if fixed termly canteen/transport charge is already included above
    if (dr.serviceKey === 'canteen' && /\bcanteen\b|\bfeeding\b|\bmeal\b/.test(fixedJoined)) continue;
    if (dr.serviceKey === 'transport' && /\btransport\b|\bbus\b/.test(fixedJoined)) continue;

    const days =
      typeof dr.establishedTermDays === 'number' && Number.isFinite(dr.establishedTermDays) && dr.establishedTermDays > 0
        ? Math.round(dr.establishedTermDays)
        : null;
    const estTotal = days !== null ? fromP(toP(rate) * days) : null;
    dailyRateLines.push({
      id: dr.id,
      source: isManualDaily ? 'manual' : 'fees_settings',
      label: dr.label.trim(),
      serviceKey: dr.serviceKey,
      dailyRateGhs: rate,
      establishedTermDays: days,
      estimatedTermTotalGhs: estTotal,
      note:
        estTotal !== null
          ? `Rate: GH₵${rate.toFixed(2)}/day × ${days} school days = Estimated GH₵${estTotal.toFixed(2)} (billed on actual attendance; not guaranteed)`
          : `Rate: GH₵${rate.toFixed(2)}/day (billed per school day used; not included in fixed total)`,
    });
  }

  const recurringP = recurringCompulsoryLines.reduce((acc, l) => acc + toP(l.amount), 0);
  const oneTimeP = oneTimeAdmissionLines.reduce((acc, l) => acc + toP(l.amount), 0);
  const optionalP = optionalServiceLines.reduce((acc, l) => acc + toP(l.amount), 0);
  const totalInitialP = recurringP + oneTimeP + optionalP;

  const includedEstimatedDailyLabels: string[] = [];
  const excludedUsageOnlyLabels: string[] = [];
  let estDailyP = 0;
  for (const d of dailyRateLines) {
    if (d.estimatedTermTotalGhs !== null && d.establishedTermDays !== null) {
      estDailyP += toP(d.estimatedTermTotalGhs);
      includedEstimatedDailyLabels.push(`${d.label} (${d.establishedTermDays} school days)`);
    } else {
      excludedUsageOnlyLabels.push(d.label);
    }
  }
  const combinedEstimatedExpenditure = estDailyP > 0 ? fromP(totalInitialP + estDailyP) : null;

  const hasDedicatedBilling = Boolean(input.school.billingContactPhone?.trim() || input.school.billingContactEmail?.trim());
  const contactDisplay = hasDedicatedBilling
    ? {
        label: input.school.billingContactLabel?.trim() || 'Accounts Office',
        phone: input.school.billingContactPhone?.trim() || undefined,
        email: input.school.billingContactEmail?.trim() || undefined,
        officeHours: input.school.billingOfficeHours?.trim() || undefined,
      }
    : {
        label: 'School Office',
        phone: input.school.phone?.trim() || undefined,
        email: input.school.email?.trim() || undefined,
      };

  const compactDate = issuedDateIso.replace(/-/g, '');
  const classSlug = String(input.className || 'CLASS').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8);
  const quoteReference = `QUOTE-${compactDate}-${classSlug || 'GEN'}`;
  const hasBlockingConflicts = conflicts.length > 0 || Boolean(classInactiveError);
  const hasConfiguredTermFees = [...recurringCompulsoryLines, ...oneTimeAdmissionLines, ...optionalServiceLines].some(
    (l) => l.source === 'fees_settings',
  );

  // Informational payment due date (optional; never required, never invented, never affects fee amounts)
  const explicitDue = input.paymentDueDateIso && /^\d{4}-\d{2}-\d{2}$/.test(input.paymentDueDateIso) ? input.paymentDueDateIso : null;
  const scheduleDue =
    eligible
      .map((s) => s.paymentDueDate || s.dueDate || null)
      .find((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) || null;
  const paymentDueDateIso = explicitDue || scheduleDue || null;

  // Accurate diagnostic state (never conflate empty config, pending approval, date window, or missing class rate)
  const statusCounts = input.periodStatusCounts || null;
  const awaitingApprovalCount = Number(statusCounts?.draft || 0) + Number(statusCounts?.pending || 0);
  const inactiveOrSupersededCount = Number(statusCounts?.inactive || 0) + Number(statusCounts?.superseded || 0);

  let scheduleDiagnostic: ProformaScheduleDiagnostic = 'ok';
  let scheduleDiagnosticMessage: string | null = null;
  if (hasBlockingConflicts) {
    scheduleDiagnostic = 'blocking_conflicts';
    scheduleDiagnosticMessage =
      classInactiveError || 'Conflicting approved fee schedules require resolution in Finance Settings before issuing this quotation.';
  } else if (noApprovedSchedulesForPeriod && excludedByEffectiveDateCount > 0) {
    scheduleDiagnostic = 'excluded_by_effective_date';
    scheduleDiagnosticMessage = `Approved fee schedules exist for ${targetTerm}, ${targetYear}, but are outside their effective date window for the selected admission period. Review effective dates in Finance Settings.`;
  } else if (noApprovedSchedulesForPeriod && awaitingApprovalCount > 0) {
    scheduleDiagnostic = 'awaiting_approval';
    scheduleDiagnosticMessage = `${awaitingApprovalCount} fee schedule(s) exist for ${targetTerm}, ${targetYear} but are awaiting approval in Finance Settings. Approve them before quoting configured term fees (you may still enter manual items below).`;
  } else if (noApprovedSchedulesForPeriod) {
    scheduleDiagnostic = 'no_schedules_configured';
    scheduleDiagnosticMessage =
      inactiveOrSupersededCount > 0
        ? `No active Approved fee schedules exist for ${targetTerm}, ${targetYear} (${inactiveOrSupersededCount} inactive or superseded schedule(s) were excluded). Approve active schedules in Finance Settings before quoting term fees.`
        : `No fee schedules are configured yet for ${targetTerm}, ${targetYear}. Configure and approve schedules in Finance Settings before quoting term fees (you may still enter manual items below).`;
  } else if (!hasConfiguredTermFees && unconfiguredItems.length > 0) {
    scheduleDiagnostic = 'no_class_rate_configured';
    scheduleDiagnosticMessage = `Approved schedules exist for ${targetTerm}, ${targetYear}, but no applicable rate is configured for ${input.className} (${boardingStatus}). Configure class rates in Fees Settings or add items manually below.`;
  }

  return {
    quoteReference,
    isNonPostingProforma: true,
    issuedDateIso,
    validUntilIso,
    validityStatement,
    paymentDueDateIso,
    school: input.school,
    academicYear: input.academicYear,
    term: input.term,
    classId: input.classId,
    className: input.className,
    section: input.section,
    boardingStatus,
    prospectiveStudentName: input.prospectiveStudentName?.trim() || undefined,
    prospectiveParentName: input.prospectiveParentName?.trim() || undefined,
    preparedByName: input.preparedByName?.trim() || undefined,
    recurringCompulsoryLines,
    oneTimeAdmissionLines,
    optionalServiceLines,
    dailyRateLines,
    recurringCompulsorySubtotal: fromP(recurringP),
    oneTimeAdmissionSubtotal: fromP(oneTimeP),
    optionalServiceSubtotal: fromP(optionalP),
    recurringTermSubtotal: fromP(recurringP),
    fixedInitialAdmissionCost: fromP(totalInitialP),
    totalInitialAdmissionCost: fromP(totalInitialP),
    grandTotal: fromP(totalInitialP),
    estimatedDailyChargesSubtotal: fromP(estDailyP),
    combinedEstimatedExpenditure,
    includedEstimatedDailyLabels,
    excludedUsageOnlyLabels,
    conflicts,
    scheduleOptions,
    unconfiguredItems,
    duplicateExtrasSkipped,
    hasBlockingConflicts,
    noApprovedSchedulesForPeriod,
    hasConfiguredTermFees,
    scheduleDiagnostic,
    scheduleDiagnosticMessage,
    classInactiveError,
    contactDisplay,
    disclaimer: PROFORMA_DISCLAIMER,
  };
}

const ghs = (n: number) =>
  `GH₵${Number(n || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** PQ-07: Clean WhatsApp / SMS summary generated directly from the authoritative `ProformaFeeQuote`. */
export function formatProformaWhatsAppText(q: ProformaFeeQuote): string {
  const lines: string[] = [
    `*${q.school.name.toUpperCase()}*`,
    `*${PROFORMA_TITLE}*`,
    `Academic Period: ${q.term}, ${q.academicYear}`,
    `Target Class: *${q.className}* (${q.boardingStatus}${q.section ? ` — ${q.section}` : ''})`,
  ];
  if (q.prospectiveParentName) lines.push(`Prepared For: ${q.prospectiveParentName}`);
  if (q.prospectiveStudentName) lines.push(`Prospective Child: ${q.prospectiveStudentName}`);
  lines.push('');

  if (q.recurringCompulsoryLines.length > 0) {
    lines.push('*A. Recurring Compulsory Term Fees:*');
    for (const l of q.recurringCompulsoryLines) {
      lines.push(`• ${l.label}: ${ghs(l.amount)} (${l.pricingBasis})`);
    }
    lines.push(`_Recurring Term Subtotal: ${ghs(q.recurringCompulsorySubtotal)}_`);
    lines.push('');
  }

  if (q.oneTimeAdmissionLines.length > 0) {
    lines.push('*B. One-Time Admission Charges (Non-Recurring):*');
    for (const l of q.oneTimeAdmissionLines) {
      lines.push(`• ${l.label}: ${ghs(l.amount)}`);
    }
    lines.push(`_One-Time Admission Subtotal: ${ghs(q.oneTimeAdmissionSubtotal)}_`);
    lines.push('');
  }

  if (q.optionalServiceLines.length > 0) {
    lines.push('*C. Optional Services & Materials:*');
    for (const l of q.optionalServiceLines) {
      lines.push(`• ${l.label}: ${ghs(l.amount)}`);
    }
    lines.push(`_Optional Items Subtotal: ${ghs(q.optionalServiceSubtotal)}_`);
    lines.push('');
  }

  if (q.dailyRateLines.length > 0) {
    lines.push('*D. Daily / Usage-Based Rates (Not in Fixed Total):*');
    for (const d of q.dailyRateLines) {
      lines.push(`• ${d.label}: ${d.note}`);
    }
    lines.push('');
  }

  lines.push(`*FIXED INITIAL ADMISSION COST: ${ghs(q.fixedInitialAdmissionCost)}*`);
  if (q.recurringTermSubtotal > 0) {
    lines.push(`Recurring Compulsory Term Fees (subsequent terms): ${ghs(q.recurringTermSubtotal)}`);
  }
  if (q.combinedEstimatedExpenditure !== null) {
    lines.push(
      `Estimated Daily Charges (${q.includedEstimatedDailyLabels.join(', ')}): ${ghs(q.estimatedDailyChargesSubtotal)}`,
    );
    lines.push(
      `*COMBINED ESTIMATED EXPENDITURE (Indicative — includes ${q.includedEstimatedDailyLabels.join(', ')}): ${ghs(q.combinedEstimatedExpenditure)}*`,
    );
  }
  if (q.excludedUsageOnlyLabels.length > 0) {
    lines.push(`Excluded (Usage-Based / Additional): ${q.excludedUsageOnlyLabels.join(', ')}`);
  }
  lines.push(`Validity: ${q.validityStatement}`);
  if (q.paymentDueDateIso) {
    lines.push(`School fees payment due date: ${q.paymentDueDateIso}.`);
  }
  lines.push('');
  lines.push(
    `Enquiries (${q.contactDisplay.label}): ${[q.contactDisplay.phone, q.contactDisplay.email].filter(Boolean).join(' | ') || 'Contact School Office'}`,
  );
  if (q.contactDisplay.officeHours) lines.push(`Office Hours: ${q.contactDisplay.officeHours}`);
  lines.push('');
  lines.push('_Not an invoice, receipt, confirmation of admission, or posted financial obligation._');
  return lines.join('\n');
}

/** PQ-05 & PQ-07: Branded A4 PDF with text wrapping, multi-page support, and exact monetary parity. */
export function generateProformaQuotePdf(q: ProformaFeeQuote): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 15;
  const contentW = pageW - margin * 2;
  let y = 16;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageH - 22) {
      doc.addPage();
      y = 18;
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(`${q.school.name} — ${PROFORMA_TITLE} (${q.quoteReference})`, margin, 11);
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, 13, pageW - margin, 13);
    }
  };

  // School Letterhead
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(q.school.name.toUpperCase(), pageW / 2, y, { align: 'center' });
  y += 5.5;

  if (q.school.motto) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`"${q.school.motto}"`, pageW / 2, y, { align: 'center' });
    y += 4.5;
  }

  if (q.school.address || q.school.phone || q.school.email) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    const contactLine = [q.school.address, q.school.phone, q.school.email].filter(Boolean).join('  •  ');
    const wrappedContact = doc.splitTextToSize(contactLine, contentW);
    doc.text(wrappedContact, pageW / 2, y, { align: 'center' });
    y += wrappedContact.length * 4 + 2;
  }

  // Prominent Proforma Banner
  doc.setFillColor(238, 242, 255);
  doc.setDrawColor(165, 180, 252);
  doc.roundedRect(margin, y, contentW, 11, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(49, 46, 129);
  doc.text(PROFORMA_TITLE, pageW / 2, y + 7, { align: 'center' });
  y += 16;

  // Meta grid
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  const leftMeta = [
    `Target Class: ${q.className} (${q.boardingStatus}${q.section ? ` — ${q.section}` : ''})`,
    `Academic Period: ${q.term}, ${q.academicYear}`,
    q.prospectiveStudentName ? `Prospective Child: ${q.prospectiveStudentName}` : null,
    q.prospectiveParentName ? `Prospective Parent: ${q.prospectiveParentName}` : null,
  ].filter(Boolean) as string[];

  const rightMeta = [
    `Quote Ref: ${q.quoteReference}`,
    `Quotation Date: ${q.issuedDateIso}`,
    q.validUntilIso ? `Valid Until: ${q.validUntilIso}` : 'Validity: Subject to approved fees at admission',
    q.preparedByName ? `Prepared By: ${q.preparedByName}` : null,
  ].filter(Boolean) as string[];

  const metaRows = Math.max(leftMeta.length, rightMeta.length);
  for (let i = 0; i < metaRows; i++) {
    doc.setFont('helvetica', i === 0 ? 'bold' : 'normal');
    if (leftMeta[i]) doc.text(leftMeta[i], margin, y);
    if (rightMeta[i]) doc.text(rightMeta[i], pageW - margin, y, { align: 'right' });
    y += 5;
  }
  y += 4;

  const drawSection = (title: string, lines: ProformaQuoteLine[], subtotalLabel: string, subtotalValue: number) => {
    if (lines.length === 0) return;
    ensureSpace(20);
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, contentW, 7.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(title, margin + 2, y + 5);
    doc.text('Pricing Basis', margin + 98, y + 5);
    doc.text('Amount (GHS)', pageW - margin - 2, y + 5, { align: 'right' });
    y += 9;

    for (const l of lines) {
      const wrappedDesc = doc.splitTextToSize(l.label, 92);
      const wrappedBasis = doc.splitTextToSize(l.pricingBasis, 44);
      const rowLines = Math.max(wrappedDesc.length, wrappedBasis.length);
      const rowH = Math.max(6.5, rowLines * 4.2 + 2.5);
      ensureSpace(rowH + 4);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(15, 23, 42);
      doc.text(wrappedDesc, margin + 2, y);
      doc.setTextColor(100, 116, 139);
      doc.text(wrappedBasis, margin + 98, y);
      doc.setTextColor(15, 23, 42);
      doc.text(l.amount.toFixed(2), pageW - margin - 2, y, { align: 'right' });

      y += rowH - 1.5;
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y, pageW - margin, y);
      y += 3;
    }

    ensureSpace(8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    doc.text(subtotalLabel, margin + 98, y + 1);
    doc.text(`GHS ${subtotalValue.toFixed(2)}`, pageW - margin - 2, y + 1, { align: 'right' });
    y += 8;
  };

  drawSection('A. Recurring Compulsory Term Fees', q.recurringCompulsoryLines, 'Recurring Term Subtotal', q.recurringCompulsorySubtotal);
  drawSection('B. One-Time Admission Charges (Non-Recurring)', q.oneTimeAdmissionLines, 'One-Time Admission Subtotal', q.oneTimeAdmissionSubtotal);
  drawSection('C. Optional Services & Materials', q.optionalServiceLines, 'Optional Items Subtotal', q.optionalServiceSubtotal);

  // Section D: Daily / Usage-Based Charges
  if (q.dailyRateLines.length > 0) {
    ensureSpace(18);
    doc.setFillColor(254, 249, 195);
    doc.rect(margin, y, contentW, 7.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(113, 63, 18);
    doc.text('D. Daily / Usage-Based Charges (Indicative Rates — Not Included in Fixed Total)', margin + 2, y + 5);
    y += 9;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    for (const d of q.dailyRateLines) {
      const wrapped = doc.splitTextToSize(`• ${d.label}: ${d.note}`, contentW - 4);
      ensureSpace(wrapped.length * 4.2 + 3);
      doc.text(wrapped, margin + 2, y);
      y += wrapped.length * 4.2 + 2;
    }
    y += 3;
  }

  // Grand Totals & Combined Estimated Expenditure Summary Box (Section 5)
  const hasCombined = q.combinedEstimatedExpenditure !== null;
  const hasExcluded = q.excludedUsageOnlyLabels.length > 0;
  const boxH = 12 + (q.recurringTermSubtotal > 0 ? 6 : 0) + (hasCombined ? 13 : 0) + (hasExcluded ? 6 : 0);
  ensureSpace(boxH + 8);
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(16, 185, 129);
  doc.roundedRect(margin, y, contentW, boxH, 2, 2, 'FD');

  let by = y + 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(6, 78, 59);
  doc.text('FIXED INITIAL ADMISSION COST (Sections A + B + C)', margin + 4, by);
  doc.text(`GHS ${q.fixedInitialAdmissionCost.toFixed(2)}`, pageW - margin - 4, by, { align: 'right' });

  if (q.recurringTermSubtotal > 0) {
    by += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(6, 95, 70);
    doc.text('Recurring Compulsory Term Fees (subsequent terms):', margin + 4, by);
    doc.setFont('helvetica', 'bold');
    doc.text(`GHS ${q.recurringTermSubtotal.toFixed(2)}`, pageW - margin - 4, by, { align: 'right' });
  }

  if (hasCombined && q.combinedEstimatedExpenditure !== null) {
    by += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(113, 63, 18);
    doc.text(`Estimated Daily Charges (${q.includedEstimatedDailyLabels.join(', ')}):`, margin + 4, by);
    doc.setFont('helvetica', 'bold');
    doc.text(`GHS ${q.estimatedDailyChargesSubtotal.toFixed(2)}`, pageW - margin - 4, by, { align: 'right' });

    by += 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 58, 138);
    doc.text('COMBINED ESTIMATED EXPENDITURE (Indicative Only)', margin + 4, by);
    doc.text(`GHS ${q.combinedEstimatedExpenditure.toFixed(2)}`, pageW - margin - 4, by, { align: 'right' });
  }

  if (hasExcluded) {
    by += 5.5;
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.8);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Additional usage-based charges NOT included above: ${q.excludedUsageOnlyLabels.join(', ')}.`,
      margin + 4,
      by,
    );
  }
  y += boxH + 7;

  // Validity & Billing Contact
  ensureSpace(24);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  doc.text('Quotation Validity:', margin, y);
  doc.setFont('helvetica', 'normal');
  const valWrapped = doc.splitTextToSize(q.validityStatement, contentW - 34);
  doc.text(valWrapped, margin + 32, y);
  y += valWrapped.length * 4.2 + 3;

  if (q.paymentDueDateIso) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text(`School fees payment due date: ${q.paymentDueDateIso}.`, margin, y);
    y += 4.5;
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(8.8);
  }

  doc.setFont('helvetica', 'bold');
  doc.text(`Billing & Admission Enquiries (${q.contactDisplay.label}):`, margin, y);
  y += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  const enq = [q.contactDisplay.phone, q.contactDisplay.email, q.contactDisplay.officeHours].filter(Boolean).join('  •  ');
  if (enq) {
    doc.text(enq, margin, y);
    y += 5;
  }
  if (q.school.paymentInstructions) {
    const wrappedPay = doc.splitTextToSize(`Payment Information: ${q.school.paymentInstructions}`, contentW);
    ensureSpace(wrappedPay.length * 4.2 + 4);
    doc.text(wrappedPay, margin, y);
    y += wrappedPay.length * 4.2 + 3;
  }

  // Non-posting disclaimer footer
  ensureSpace(16);
  const footerY = Math.max(y + 4, pageH - 22);
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, footerY, pageW - margin, footerY);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  const discLines = doc.splitTextToSize(q.disclaimer, contentW);
  doc.text(discLines, margin, footerY + 4.5);

  return doc;
}
