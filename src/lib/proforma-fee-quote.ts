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
import {
  chargeFrequencyLabel,
  resolveEffectiveChargeFrequency,
  type ChargeFrequency,
} from './admission-fee-config';
import { hexToRgb, imageFormatOf, money, safe, type RGB } from './statement-pdf';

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
  /** Authoritative configurable charge frequency (takes precedence over legacy name heuristics). */
  chargeFrequency?: ChargeFrequency;
  /** Optional display order within its quotation section. */
  displayOrder?: number;
  /** Optional default quantity (e.g., 2 uniform sets). */
  defaultQuantity?: number;
  /** When true, an explicitly configured GH₵0.00 rate is treated as a legitimate zero charge rather than "Rate Not Configured". */
  explicitZeroAllowed?: boolean;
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
  logoUrl?: string;
  logoDataUrl?: string;
  primaryColor?: string;
  secondaryColor?: string;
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
  chargeFrequency: ChargeFrequency;
  chargeFrequencyLabel: string;
  /** Effective compulsory flag (recurring boarding fees are compulsory for Boarding students). */
  compulsory: boolean;
  bucket: 'recurring_compulsory' | 'one_time_admission' | 'annual_special' | 'optional_service' | 'daily_usage';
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
  chargeFrequency?: ChargeFrequency;
  bucket: 'recurring_compulsory' | 'one_time_admission' | 'annual_special' | 'optional_service';
  compulsory: boolean;
  amount: number;
  pricingBasis: string;
  scheduleVersion?: number;
  /** 'fees_settings' = authoritative configured rate; 'manual' = added by the accountant for this quotation only. */
  source: ProformaLineSource;
  quantity?: number;
  unitAmount?: number;
  displayOrder?: number;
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
  // Sections A, B, C, D, E (omitting empty sections with consecutive lettering in outputs)
  recurringCompulsoryLines: ProformaQuoteLine[];
  oneTimeAdmissionLines: ProformaQuoteLine[];
  annualSpecialLines: ProformaQuoteLine[];
  optionalServiceLines: ProformaQuoteLine[];
  dailyRateLines: ProformaDailyRateLine[];
  // Backward-compatible combined subtotals + explicit recurring vs initial admission totals
  recurringCompulsorySubtotal: number;
  oneTimeAdmissionSubtotal: number;
  annualSpecialSubtotal: number;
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

export const PROFORMA_TITLE = 'ADMISSION FEE QUOTATION';
export const PROFORMA_SUBTITLE = 'Prospective Student — Admission Enquiry';

export const PROFORMA_DISCLAIMER =
  'ADMISSION FEE QUOTATION — PROSPECTIVE STUDENT ENQUIRY. This document is not an invoice, receipt, confirmation of admission, or posted financial obligation. No student account or ledger charge has been created. Indicative recurring term fees reflect current approved rates and are not guaranteed for future terms.';

function isBoardingOnlySchedule(s: ProformaScheduleEntry): boolean {
  if (canonicalFeeFamilySlug(s.feeType) === 'boarding_fee') return true;
  const hasBoarderRate =
    s.categoryAmounts &&
    Object.entries(s.categoryAmounts).some(([k, v]) => /board/i.test(k) && typeof v === 'number' && v > 0);
  const hasDayRate =
    s.categoryAmounts &&
    Object.entries(s.categoryAmounts).some(([k, v]) => /day/i.test(k) && typeof v === 'number' && v > 0);
  const hasClassRates = s.classAmounts && Object.values(s.classAmounts).some((v) => typeof v === 'number' && v > 0);
  const hasSectionRates = s.sectionAmounts && Object.values(s.sectionAmounts).some((v) => typeof v === 'number' && v > 0);
  return Boolean(hasBoarderRate && !hasDayRate && !hasClassRates && !hasSectionRates && Number(s.defaultAmount || 0) <= 0);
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
  return canonicalFeeFamilySlug(s.feeType) === 'boarding_fee' && resolveEffectiveChargeFrequency(s) === 'every_term';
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
  const annualSpecialLines: ProformaQuoteLine[] = [];
  const optionalServiceLines: ProformaQuoteLine[] = [];
  const scheduleDailyInputs: ProformaDailyRateInput[] = [];
  const fixedScheduleText = new Set<string>();

  // Sort eligible schedules deterministically by optional displayOrder, preserving insertion order on ties
  const orderedEligible = [...eligible].sort((a, b) => {
    const oa = typeof a.displayOrder === 'number' ? a.displayOrder : Number.MAX_SAFE_INTEGER;
    const ob = typeof b.displayOrder === 'number' ? b.displayOrder : Number.MAX_SAFE_INTEGER;
    return oa - ob;
  });

  if (!classInactiveError) {
    for (const s of orderedEligible) {
      const effFreq = resolveEffectiveChargeFrequency(s);
      const isBoardingFeeForBoarder = boardingStatus === 'Boarding' && isRecurringBoardingSchedule(s);
      const effectivelyCompulsory = effFreq === 'as_required' ? false : s.compulsory || isBoardingFeeForBoarder;

      const resolved = resolveScheduledFeeAmount({
        schedule: s,
        student: {
          classId: input.classId,
          className: input.className,
          boardingStatus,
          section: input.section,
        },
      });

      // Skip zero-amount Boarding-only schedules (e.g. Boarding Fee, Boarding Starter Kits) for Day students
      if (boardingStatus === 'Day' && isBoardingOnlySchedule(s) && !resolved.needsReview && resolved.netAmount <= 0) {
        continue;
      }

      const explicitZero = s.explicitZeroAllowed === true && !resolved.needsReview && resolved.netAmount === 0;
      const isUnconfigured = !resolved.needsReview && resolved.netAmount <= 0 && !explicitZero;

      const optionBucket: ProformaScheduleOption['bucket'] =
        effFreq === 'daily_usage'
          ? 'daily_usage'
          : !effectivelyCompulsory
            ? 'optional_service'
            : effFreq === 'admission_only'
              ? 'one_time_admission'
              : effFreq === 'once_per_year' || effFreq === 'selected_period'
                ? 'annual_special'
                : 'recurring_compulsory';

      const notConfiguredReason = `No rate is configured for ${input.className || 'this class'} (${boardingStatus}). Set it in Fees Settings, or add the item manually below.`;
      scheduleOptions.push({
        id: s.id,
        label: s.label || s.feeType,
        feeType: s.feeType,
        chargeFrequency: effFreq,
        chargeFrequencyLabel: chargeFrequencyLabel(effFreq),
        compulsory: effectivelyCompulsory,
        bucket: optionBucket,
        status: resolved.needsReview ? 'conflict' : isUnconfigured ? 'not_configured' : 'ok',
        amount: resolved.needsReview || isUnconfigured ? null : r2(resolved.netAmount),
        pricingBasis: resolved.pricingBasis,
        reason: resolved.needsReview ? resolved.reviewReason : isUnconfigured ? notConfiguredReason : undefined,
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

      // A fee item with no usable rate is NEVER quoted as GH₵0.00 unless explicitZeroAllowed is true
      if (isUnconfigured) {
        unconfiguredItems.push({
          scheduleId: s.id,
          label: s.label || s.feeType,
          compulsory: effectivelyCompulsory,
          reason: notConfiguredReason,
        });
        continue;
      }

      if (optionBucket === 'daily_usage') {
        const lowerLbl = `${s.feeType} ${s.label}`.toLowerCase();
        const serviceKey: ProformaDailyRateInput['serviceKey'] = /\bcanteen\b|\bfeeding\b|\bmeal\b/.test(lowerLbl)
          ? 'canteen'
          : /\btransport\b|\bbus\b/.test(lowerLbl)
            ? 'transport'
            : 'other';
        scheduleDailyInputs.push({
          id: s.id,
          label: s.label || s.feeType,
          serviceKey,
          dailyRateGhs: r2(resolved.netAmount),
        });
        continue;
      }

      const qty =
        typeof s.defaultQuantity === 'number' && Number.isFinite(s.defaultQuantity) && s.defaultQuantity > 0
          ? Math.round(s.defaultQuantity * 1000) / 1000
          : null;
      const unitAmt = r2(resolved.netAmount);
      const totalAmt = qty !== null && qty !== 1 ? fromP(Math.round(toP(unitAmt) * qty)) : unitAmt;

      const line: ProformaQuoteLine = {
        id: s.id,
        label: qty !== null && qty !== 1 ? `${s.label || s.feeType} (${qty} × GHS ${unitAmt.toFixed(2)})` : s.label || s.feeType,
        feeType: s.feeType,
        chargeFrequency: effFreq,
        bucket: optionBucket,
        compulsory: effectivelyCompulsory,
        amount: totalAmt,
        pricingBasis: resolved.pricingBasis,
        scheduleVersion: s.version,
        source: 'fees_settings',
        ...(qty !== null ? { quantity: qty, unitAmount: unitAmt } : {}),
        ...(typeof s.displayOrder === 'number' ? { displayOrder: s.displayOrder } : {}),
      };

      fixedScheduleText.add(`${s.feeType} ${s.label}`.toLowerCase());

      if (optionBucket === 'recurring_compulsory') recurringCompulsoryLines.push(line);
      else if (optionBucket === 'one_time_admission') oneTimeAdmissionLines.push(line);
      else if (optionBucket === 'annual_special') annualSpecialLines.push(line);
      else optionalServiceLines.push(line);
    }
  }

  // Manually added items (never override a configured rate; never alter Fees Settings).
  // A duplicate of an item already in the quotation is left out and reported, not silently double counted.
  const includedFamilies = new Set<string>();
  const includedLabels = new Set<string>();
  const labelKey = (v: string) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  for (const l of [...recurringCompulsoryLines, ...oneTimeAdmissionLines, ...annualSpecialLines, ...optionalServiceLines]) {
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
      label: qty !== null && unit !== null && qty !== 1 ? `${label} (${qty} × GHS ${unit.toFixed(2)})` : label,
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

  // PQ-02 Section D/E: Daily / usage-based rates (never double-counted with fixed term charges or duplicate daily keys)
  const fixedJoined = Array.from(fixedScheduleText).join(' ');
  const dailyRateLines: ProformaDailyRateLine[] = [];
  const seenDailyKeys = new Set<string>();
  for (const dr of [...scheduleDailyInputs, ...(input.dailyRates || []), ...manualDailyInputs]) {
    const isManualDaily = manualDailyInputs.includes(dr);
    const rate = r2(Number(dr.dailyRateGhs || 0));
    if (!dr.label?.trim() || rate <= 0) continue;
    // Avoid double counting if fixed termly canteen/transport charge is already included above
    if (dr.serviceKey === 'canteen' && /\bcanteen\b|\bfeeding\b|\bmeal\b/.test(fixedJoined)) continue;
    if (dr.serviceKey === 'transport' && /\btransport\b|\bbus\b/.test(fixedJoined)) continue;
    const dKey = dr.serviceKey !== 'other' ? `svc:${dr.serviceKey}` : `lbl:${labelKey(dr.label)}`;
    if (seenDailyKeys.has(dKey)) continue;
    seenDailyKeys.add(dKey);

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
          ? `Rate: GHS ${rate.toFixed(2)}/day × ${days} school days = Estimated GHS ${estTotal.toFixed(2)} (billed on actual attendance; not guaranteed)`
          : `Rate: GHS ${rate.toFixed(2)}/day (billed per school day used; not included in fixed total)`,
    });
  }

  const recurringP = recurringCompulsoryLines.reduce((acc, l) => acc + toP(l.amount), 0);
  const oneTimeP = oneTimeAdmissionLines.reduce((acc, l) => acc + toP(l.amount), 0);
  const annualSpecialP = annualSpecialLines.reduce((acc, l) => acc + toP(l.amount), 0);
  const optionalP = optionalServiceLines.reduce((acc, l) => acc + toP(l.amount), 0);
  const totalInitialP = recurringP + oneTimeP + annualSpecialP + optionalP;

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
  const hasConfiguredTermFees = [
    ...recurringCompulsoryLines,
    ...oneTimeAdmissionLines,
    ...annualSpecialLines,
    ...optionalServiceLines,
  ].some((l) => l.source === 'fees_settings');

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
    annualSpecialLines,
    optionalServiceLines,
    dailyRateLines,
    recurringCompulsorySubtotal: fromP(recurringP),
    oneTimeAdmissionSubtotal: fromP(oneTimeP),
    annualSpecialSubtotal: fromP(annualSpecialP),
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

/** PQ-07: Clean, parent-friendly WhatsApp / SMS summary generated directly from the authoritative `ProformaFeeQuote`. */
export function formatProformaWhatsAppText(q: ProformaFeeQuote): string {
  const lines: string[] = [
    `*${q.school.name.toUpperCase()}*`,
    `*${PROFORMA_TITLE}*`,
    `_${PROFORMA_SUBTITLE}_`,
    `Academic Period: ${q.term}, ${q.academicYear}`,
    `Prospective Class: *${q.className}* (${q.boardingStatus}${q.section ? ` — ${q.section}` : ''})`,
  ];
  if (q.prospectiveParentName) lines.push(`Prepared For: ${q.prospectiveParentName}`);
  if (q.prospectiveStudentName) lines.push(`Prospective Student: ${q.prospectiveStudentName}`);
  lines.push('');

  const sectionLetters = ['A', 'B', 'C', 'D', 'E'];
  let secIdx = 0;
  const nextLetter = () => sectionLetters[secIdx++] || String(secIdx);

  if (q.recurringCompulsoryLines.length > 0) {
    lines.push(`*${nextLetter()}. Recurring Term Fees:*`);
    for (const l of q.recurringCompulsoryLines) {
      lines.push(`• ${l.label}: ${ghs(l.amount)}`);
    }
    lines.push(`_Recurring Term Subtotal: ${ghs(q.recurringCompulsorySubtotal)}_`);
    lines.push('');
  }

  if (q.oneTimeAdmissionLines.length > 0) {
    lines.push(`*${nextLetter()}. One-Time Admission Charges:*`);
    for (const l of q.oneTimeAdmissionLines) {
      lines.push(`• ${l.label}: ${ghs(l.amount)}`);
    }
    lines.push(`_One-Time Admission Subtotal: ${ghs(q.oneTimeAdmissionSubtotal)}_`);
    lines.push('');
  }

  if (q.annualSpecialLines.length > 0) {
    lines.push(`*${nextLetter()}. Annual / Special Charges:*`);
    for (const l of q.annualSpecialLines) {
      lines.push(`• ${l.label}: ${ghs(l.amount)}`);
    }
    lines.push(`_Annual / Special Subtotal: ${ghs(q.annualSpecialSubtotal)}_`);
    lines.push('');
  }

  if (q.optionalServiceLines.length > 0) {
    lines.push(`*${nextLetter()}. Optional Materials & Services:*`);
    for (const l of q.optionalServiceLines) {
      lines.push(`• ${l.label}: ${ghs(l.amount)}`);
    }
    lines.push(`_Optional Items Subtotal: ${ghs(q.optionalServiceSubtotal)}_`);
    lines.push('');
  }

  if (q.dailyRateLines.length > 0) {
    lines.push(`*${nextLetter()}. Daily / Usage-Based Charges (Not in Fixed Total):*`);
    for (const d of q.dailyRateLines) {
      lines.push(`• ${d.label}: ${d.note}`);
    }
    lines.push('');
  }

  lines.push(`*TOTAL FIXED INITIAL ADMISSION COST: ${ghs(q.fixedInitialAdmissionCost)}*`);
  if (q.recurringTermSubtotal > 0) {
    lines.push(`Indicative Recurring Term Fees (at current approved rates): ${ghs(q.recurringTermSubtotal)}`);
  }
  if (q.annualSpecialSubtotal > 0) {
    lines.push(`Annual / Special Charges: ${ghs(q.annualSpecialSubtotal)}`);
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

/**
 * PQ-05 & PQ-07: Professional School-Branded A4 PDF matching GAM EDU's Term Bill design language.
 * - Uses school's configured primary/secondary colours & logo (graceful fallback when absent).
 * - Uses `money()` / `safe()` (consistent `GHS X.XX` notation; eliminates broken cedi glyphs in Helvetica).
 * - Parent-friendly presentation: omits internal pricing-resolution labels; consecutive section lettering;
 *   repeated table headers on continuation pages; clean pagination & page numbers.
 */
export function generateProformaQuotePdf(q: ProformaFeeQuote, opts?: { compress?: boolean }): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: opts?.compress !== false });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentW = pageW - margin * 2;
  const bottomLimit = pageH - 22;

  const primary: RGB = hexToRgb(q.school.primaryColor, [30, 41, 59]);
  const secondary: RGB = hexToRgb(q.school.secondaryColor || q.school.primaryColor, primary);
  const slate900: RGB = [15, 23, 42];
  const slate700: RGB = [51, 65, 85];
  const slate500: RGB = [100, 116, 139];
  const borderGray: RGB = [226, 232, 240];
  const setText = (c: RGB) => doc.setTextColor(c[0], c[1], c[2]);
  const setFill = (c: RGB) => doc.setFillColor(c[0], c[1], c[2]);
  const setDraw = (c: RGB) => doc.setDrawColor(c[0], c[1], c[2]);

  // ---------- Page 1 School-Branded Letterhead Banner ----------
  const headerH = 34;
  setFill(primary);
  doc.rect(0, 0, pageW, headerH, 'F');
  setFill(secondary);
  doc.rect(0, headerH, pageW, 1.8, 'F');

  let textLeft = margin;
  if (q.school.logoDataUrl) {
    const fmt = imageFormatOf(q.school.logoDataUrl);
    if (fmt) {
      try {
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(margin, 7, 20, 20, 3, 3, 'F');
        // Fit logo cleanly inside 16x16 box while preserving natural aspect ratio when getImageProperties is available
        let imgW = 16;
        let imgH = 16;
        try {
          const props = (doc as any).getImageProperties?.(q.school.logoDataUrl);
          if (props && props.width > 0 && props.height > 0) {
            const ratio = props.width / props.height;
            if (ratio > 1) {
              imgW = 16;
              imgH = 16 / ratio;
            } else {
              imgH = 16;
              imgW = 16 * ratio;
            }
          }
        } catch {
          /* keep 16x16 fallback */
        }
        const offsetX = margin + 2 + (16 - imgW) / 2;
        const offsetY = 9 + (16 - imgH) / 2;
        doc.addImage(q.school.logoDataUrl, fmt, offsetX, offsetY, imgW, imgH, undefined, 'FAST');
        textLeft = margin + 24;
      } catch {
        textLeft = margin;
      }
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  const maxSchoolW = pageW - textLeft - 70;
  const schoolNameLines = doc.splitTextToSize(safe(q.school.name || 'School').toUpperCase(), maxSchoolW);
  doc.text(schoolNameLines.slice(0, 2), textLeft, 12.5);
  let hy = 12.5 + (Math.min(schoolNameLines.length, 2) - 1) * 5.2 + 4.2;

  if (q.school.motto) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.text(doc.splitTextToSize(safe(`"${q.school.motto}"`), maxSchoolW).slice(0, 1), textLeft, hy);
    hy += 3.6;
  }
  const addrContact = [q.school.address, q.school.phone, q.school.email].filter(Boolean).join('  |  ');
  if (addrContact) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    const wrappedContact = doc.splitTextToSize(safe(addrContact), maxSchoolW).slice(0, 2);
    doc.text(wrappedContact, textLeft, hy);
  }

  // Right-aligned Document Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(PROFORMA_TITLE, pageW - margin, 13, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text(safe(PROFORMA_SUBTITLE), pageW - margin, 18.5, { align: 'right' });
  doc.setFontSize(7);
  doc.text(safe(`Ref: ${q.quoteReference}`), pageW - margin, 24, { align: 'right' });
  doc.text(safe(`${q.term}, ${q.academicYear}`), pageW - margin, 28.5, { align: 'right' });

  let y = headerH + 7;

  const startContinuationPage = (repeatSectionTitle?: string) => {
    doc.addPage();
    setFill(primary);
    doc.rect(0, 0, pageW, 12, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(safe(`${q.school.name.toUpperCase()} — ${PROFORMA_TITLE}`), margin, 7.8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(safe(`Ref: ${q.quoteReference}`), pageW - margin, 7.8, { align: 'right' });
    y = 18;
    if (repeatSectionTitle) {
      drawTableHeader(`${repeatSectionTitle} (continued)`);
    }
  };

  const ensureSpace = (neededMm: number, repeatSectionTitle?: string) => {
    if (y + neededMm > bottomLimit) {
      startContinuationPage(repeatSectionTitle);
    }
  };

  // ---------- Quotation Metadata Box ----------
  const hasNames = Boolean(q.prospectiveStudentName || q.prospectiveParentName);
  const metaH = hasNames ? 23 : 16;
  doc.setFillColor(248, 250, 252);
  setDraw(borderGray);
  doc.roundedRect(margin, y, contentW, metaH, 2.5, 2.5, 'FD');

  const metaCell = (lbl: string, val: string, x: number, rowY: number, align: 'left' | 'right' = 'left') => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    setText(slate500);
    doc.text(lbl, x, rowY, { align });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    setText(slate900);
    doc.text(doc.splitTextToSize(safe(val), 62).slice(0, 1), x, rowY + 4.4, { align });
  };

  metaCell('PROSPECTIVE CLASS', `${q.className} (${q.boardingStatus}${q.section ? ` - ${q.section}` : ''})`, margin + 4, y + 5);
  metaCell('ACADEMIC PERIOD', `${q.term}, ${q.academicYear}`, margin + 84, y + 5);
  metaCell('QUOTATION DATE', q.issuedDateIso, pageW - margin - 4, y + 5, 'right');

  if (hasNames) {
    metaCell('PROSPECTIVE STUDENT', q.prospectiveStudentName || '—', margin + 4, y + 14);
    metaCell('PROSPECTIVE PARENT', q.prospectiveParentName || '—', margin + 84, y + 14);
    metaCell(
      q.validUntilIso ? 'VALID UNTIL' : 'PREPARED BY',
      q.validUntilIso || q.preparedByName || 'Accounts Office',
      pageW - margin - 4,
      y + 14,
      'right',
    );
  }
  y += metaH + 6;

  // ---------- Consecutive Section Rendering ----------
  const sectionLetters = ['A', 'B', 'C', 'D', 'E'];
  let secIdx = 0;
  const nextLetter = () => sectionLetters[secIdx++] || String(secIdx);

  const drawTableHeader = (title: string) => {
    doc.setFillColor(241, 245, 249);
    setDraw(borderGray);
    doc.rect(margin, y, contentW, 7.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    setText(slate900);
    doc.text(safe(title), margin + 2.5, y + 5.1);
    doc.text('Amount (GHS)', pageW - margin - 2.5, y + 5.1, { align: 'right' });
    y += 9.5;
  };

  const drawSection = (baseTitle: string, lines: ProformaQuoteLine[], subtotalLabel: string, subtotalValue: number) => {
    if (lines.length === 0) return;
    const fullTitle = `${nextLetter()}. ${baseTitle}`;
    ensureSpace(22);
    drawTableHeader(fullTitle);

    for (const l of lines) {
      const wrappedDesc = doc.splitTextToSize(safe(l.label), contentW - 42);
      const rowH = Math.max(6.2, wrappedDesc.length * 4.2 + 2.2);
      ensureSpace(rowH + 3, fullTitle);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      setText(slate900);
      doc.text(wrappedDesc, margin + 2.5, y);
      doc.setFont('helvetica', 'bold');
      doc.text(money(l.amount), pageW - margin - 2.5, y, { align: 'right' });

      y += rowH - 1.4;
      setDraw(borderGray);
      doc.line(margin, y, pageW - margin, y);
      y += 3.2;
    }

    ensureSpace(9, fullTitle);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    setText(primary);
    doc.text(safe(subtotalLabel), margin + 2.5, y + 1);
    doc.text(money(subtotalValue), pageW - margin - 2.5, y + 1, { align: 'right' });
    y += 8;
  };

  drawSection('Recurring Term Fees', q.recurringCompulsoryLines, 'Recurring Term Subtotal', q.recurringCompulsorySubtotal);
  drawSection('One-Time Admission Charges', q.oneTimeAdmissionLines, 'One-Time Admission Subtotal', q.oneTimeAdmissionSubtotal);
  drawSection('Annual / Special Charges', q.annualSpecialLines, 'Annual / Special Subtotal', q.annualSpecialSubtotal);
  drawSection('Optional Materials & Services', q.optionalServiceLines, 'Optional Materials & Services Subtotal', q.optionalServiceSubtotal);

  // Daily / Usage-Based Charges section
  if (q.dailyRateLines.length > 0) {
    const dailyTitle = `${nextLetter()}. Daily / Usage-Based Charges (Indicative — Excluded from Fixed Total)`;
    ensureSpace(18);
    doc.setFillColor(254, 249, 195);
    doc.setDrawColor(253, 224, 71);
    doc.rect(margin, y, contentW, 7.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.6);
    doc.setTextColor(113, 63, 18);
    doc.text(safe(dailyTitle), margin + 2.5, y + 5.1);
    y += 9.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.4);
    setText(slate700);
    for (const d of q.dailyRateLines) {
      const wrapped = doc.splitTextToSize(safe(`- ${d.label}: ${d.note}`), contentW - 5);
      ensureSpace(wrapped.length * 4.1 + 3, dailyTitle);
      doc.text(wrapped, margin + 2.5, y);
      y += wrapped.length * 4.1 + 2;
    }
    y += 3;
  }

  // ---------- Totals Summary Box ----------
  const hasCombined = q.combinedEstimatedExpenditure !== null;
  const hasExcluded = q.excludedUsageOnlyLabels.length > 0;
  const hasAnnual = q.annualSpecialSubtotal > 0;
  const boxH =
    13 +
    (q.recurringTermSubtotal > 0 ? 6.5 : 0) +
    (hasAnnual ? 6 : 0) +
    (hasCombined ? 12.5 : 0) +
    (hasExcluded ? 5.5 : 0);
  ensureSpace(boxH + 10);

  doc.setFillColor(240, 253, 244);
  setDraw(primary);
  doc.roundedRect(margin, y, contentW, boxH, 2.5, 2.5, 'FD');

  let by = y + 7.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  setText(primary);
  doc.text('TOTAL FIXED INITIAL ADMISSION COST', margin + 4, by);
  doc.text(money(q.fixedInitialAdmissionCost), pageW - margin - 4, by, { align: 'right' });

  if (q.recurringTermSubtotal > 0) {
    by += 6.2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.4);
    setText(slate700);
    doc.text('Indicative Recurring Term Fees (at current approved rates; not guaranteed):', margin + 4, by);
    doc.setFont('helvetica', 'bold');
    setText(slate900);
    doc.text(money(q.recurringTermSubtotal), pageW - margin - 4, by, { align: 'right' });
  }

  if (hasAnnual) {
    by += 5.8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.4);
    setText(slate700);
    doc.text('Annual / Special Charges:', margin + 4, by);
    doc.setFont('helvetica', 'bold');
    setText(slate900);
    doc.text(money(q.annualSpecialSubtotal), pageW - margin - 4, by, { align: 'right' });
  }

  if (hasCombined && q.combinedEstimatedExpenditure !== null) {
    by += 5.8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.3);
    doc.setTextColor(113, 63, 18);
    doc.text(safe(`Estimated Daily Charges (${q.includedEstimatedDailyLabels.join(', ')}):`), margin + 4, by);
    doc.setFont('helvetica', 'bold');
    doc.text(money(q.estimatedDailyChargesSubtotal), pageW - margin - 4, by, { align: 'right' });

    by += 5.8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    setText(primary);
    doc.text('COMBINED ESTIMATED EXPENDITURE (Indicative Only)', margin + 4, by);
    doc.text(money(q.combinedEstimatedExpenditure), pageW - margin - 4, by, { align: 'right' });
  }

  if (hasExcluded) {
    by += 5.2;
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.6);
    setText(slate500);
    doc.text(
      safe(`Usage-based charges excluded from fixed total: ${q.excludedUsageOnlyLabels.join(', ')}.`),
      margin + 4,
      by,
    );
  }
  y += boxH + 7;

  // ---------- Validity, Informational Due Date & Billing Contact ----------
  ensureSpace(26);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  setText(slate900);
  doc.text('Quotation Validity:', margin, y);
  doc.setFont('helvetica', 'normal');
  setText(slate700);
  const valWrapped = doc.splitTextToSize(safe(q.validityStatement), contentW - 34);
  doc.text(valWrapped, margin + 32, y);
  y += valWrapped.length * 4.1 + 2.5;

  if (q.paymentDueDateIso) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.4);
    setText(slate700);
    doc.text(safe(`School fees payment due date: ${q.paymentDueDateIso}.`), margin, y);
    y += 4.5;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  setText(slate900);
  doc.text(safe(`Billing & Admission Enquiries (${q.contactDisplay.label}):`), margin, y);
  y += 4.2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.3);
  setText(slate700);
  const enq = [q.contactDisplay.phone, q.contactDisplay.email, q.contactDisplay.officeHours].filter(Boolean).join('  |  ');
  if (enq) {
    doc.text(safe(enq), margin, y);
    y += 4.6;
  }
  if (q.school.paymentInstructions) {
    const wrappedPay = doc.splitTextToSize(safe(`Payment Information: ${q.school.paymentInstructions}`), contentW);
    ensureSpace(wrappedPay.length * 4.1 + 4);
    doc.text(wrappedPay, margin, y);
    y += wrappedPay.length * 4.1 + 3;
  }

  // ---------- Footer Disclaimer & Page Numbers on Every Page ----------
  const totalPages = typeof (doc as any).getNumberOfPages === 'function' ? (doc as any).getNumberOfPages() : 1;
  for (let p = 1; p <= totalPages; p++) {
    if (typeof (doc as any).setPage === 'function') (doc as any).setPage(p);
    const footerY = pageH - 18;
    setDraw(borderGray);
    doc.line(margin, footerY, pageW - margin, footerY);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.1);
    setText(slate500);
    const discLines = doc.splitTextToSize(safe(q.disclaimer), contentW - 22);
    doc.text(discLines, margin, footerY + 3.8);
    doc.setFont('helvetica', 'normal');
    doc.text(`Page ${p} of ${totalPages}`, pageW - margin, footerY + 3.8, { align: 'right' });
  }

  return doc;
}
