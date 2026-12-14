/**
 * Shared Charge-Frequency & Reusable New Admission Item Catalogue.
 *
 * Strictly additive and backward-compatible:
 *  - Optional `chargeFrequency` attribute stored directly on `schoolSettings/{schoolId}/feeSchedules/{id}`.
 *  - Governs Prospective Parent Fee Quotation classification & presentation in this iteration.
 *  - Does NOT alter normal student billing eligibility or calculation behaviour.
 *  - All 16 catalogue items are inactive/unselected by default with zero default monetary amounts.
 */
import { canonicalFeeFamilySlug } from './billing-engine';

export type ChargeFrequency =
  | 'admission_only'
  | 'every_term'
  | 'once_per_year'
  | 'selected_period'
  | 'daily_usage'
  | 'as_required';

export interface ChargeFrequencyOption {
  value: ChargeFrequency;
  label: string;
  shortLabel: string;
  description: string;
}

export const CHARGE_FREQUENCY_OPTIONS: readonly ChargeFrequencyOption[] = [
  {
    value: 'every_term',
    label: 'Every Term',
    shortLabel: 'Every Term',
    description: 'Recurring academic-term charge',
  },
  {
    value: 'admission_only',
    label: 'Admission Only',
    shortLabel: 'Admission Only',
    description: 'Payable once upon initial admission',
  },
  {
    value: 'once_per_year',
    label: 'Once Per Academic Year',
    shortLabel: 'Annual',
    description: 'Annual charge payable once per academic year',
  },
  {
    value: 'selected_period',
    label: 'Selected Academic Period',
    shortLabel: 'Selected Period',
    description: 'Special charge applicable to a designated period',
  },
  {
    value: 'daily_usage',
    label: 'Daily / Usage-Based',
    shortLabel: 'Daily / Usage',
    description: 'Charge based on actual daily usage',
  },
  {
    value: 'as_required',
    label: 'As Required',
    shortLabel: 'As Required',
    description: 'Materials or services purchased when needed',
  },
] as const;

const VALID_FREQUENCIES = new Set<string>(CHARGE_FREQUENCY_OPTIONS.map((o) => o.value));

export function normalizeChargeFrequency(value: unknown): ChargeFrequency | undefined {
  const s = String(value || '').trim().toLowerCase();
  return VALID_FREQUENCIES.has(s) ? (s as ChargeFrequency) : undefined;
}

export function chargeFrequencyLabel(freq?: ChargeFrequency | null): string {
  const opt = CHARGE_FREQUENCY_OPTIONS.find((o) => o.value === freq);
  return opt ? opt.label : 'Every Term';
}

/**
 * Resolves the effective charge frequency for a fee schedule.
 *
 * Precedence:
 *  1. Explicit approved `chargeFrequency` always wins (never overridden by name-based heuristics).
 *  2. Legacy `frequency === 'one_time'` maps to `'admission_only'`.
 *  3. Legacy compatibility fallback for historical schedules without an explicit frequency:
 *     only canonical admission/registration/enrolment/prospectus/one-time fee names default to `'admission_only'`.
 *     Maintenance Fees, uniforms, books, etc. are NOT assumed to be admission-only unless explicitly configured.
 *  4. Otherwise `'every_term'`.
 */
export function resolveEffectiveChargeFrequency(schedule: {
  chargeFrequency?: ChargeFrequency | string | null;
  frequency?: 'recurring' | 'one_time' | string | null;
  feeType?: string | null;
  label?: string | null;
}): ChargeFrequency {
  const explicit = normalizeChargeFrequency(schedule.chargeFrequency);
  if (explicit) return explicit;
  if (schedule.frequency === 'one_time') return 'admission_only';
  const family = canonicalFeeFamilySlug(schedule.feeType || '');
  if (family === 'admission_fee') return 'admission_only';
  const combined = `${schedule.feeType || ''} ${schedule.label || ''}`.toLowerCase();
  if (/\b(admission|registration|enrolment|enrollment|prospectus|one[- ]?time)\b/.test(combined)) {
    return 'admission_only';
  }
  return 'every_term';
}

export interface AdmissionCatalogueItem {
  key: string;
  feeType: string;
  suggestedLabel: string;
  suggestedFrequency: ChargeFrequency;
  suggestedCompulsory: boolean;
  boardingOnly?: boolean;
  description: string;
}

/**
 * Reusable 16-item catalogue of common admission requirements.
 * Convenience template only — every item is inactive by default and carries NO default monetary amount.
 */
export const ADMISSION_ITEM_CATALOGUE: readonly AdmissionCatalogueItem[] = [
  {
    key: 'admission_fees',
    feeType: 'Admission Fees',
    suggestedLabel: 'Admission Fees',
    suggestedFrequency: 'admission_only',
    suggestedCompulsory: true,
    description: 'Standard one-time enrolment / admission charge',
  },
  {
    key: 'application_form_fees',
    feeType: 'Application Form Fees',
    suggestedLabel: 'Application Form Fees',
    suggestedFrequency: 'admission_only',
    suggestedCompulsory: true,
    description: 'Admission application form or enquiry pack',
  },
  {
    key: 'registration_fees',
    feeType: 'Registration Fees',
    suggestedLabel: 'Registration Fees',
    suggestedFrequency: 'admission_only',
    suggestedCompulsory: true,
    description: 'One-time student registration fee',
  },
  {
    key: 'maintenance_fees',
    feeType: 'Maintenance Fees',
    suggestedLabel: 'Maintenance Fees',
    suggestedFrequency: 'admission_only',
    suggestedCompulsory: true,
    description: 'Facility or furniture maintenance levy (configurable as Admission Only, Every Term, or Annual)',
  },
  {
    key: 'development_levy',
    feeType: 'Development Levy',
    suggestedLabel: 'Development Levy',
    suggestedFrequency: 'admission_only',
    suggestedCompulsory: true,
    description: 'Capital or campus development contribution',
  },
  {
    key: 'school_uniforms',
    feeType: 'School Uniforms',
    suggestedLabel: 'School Uniforms',
    suggestedFrequency: 'admission_only',
    suggestedCompulsory: false,
    description: 'School uniform sets (supports class/section-specific pricing)',
  },
  {
    key: 'pe_kits',
    feeType: 'PE Kits',
    suggestedLabel: 'PE Kits',
    suggestedFrequency: 'admission_only',
    suggestedCompulsory: false,
    description: 'Physical education and sports attire',
  },
  {
    key: 'exercise_books',
    feeType: 'Exercise Books',
    suggestedLabel: 'Exercise Books',
    suggestedFrequency: 'admission_only',
    suggestedCompulsory: false,
    description: 'Branded exercise books pack',
  },
  {
    key: 'textbooks',
    feeType: 'Textbooks',
    suggestedLabel: 'Textbooks',
    suggestedFrequency: 'as_required',
    suggestedCompulsory: false,
    description: 'Class textbooks bundle',
  },
  {
    key: 'stationery',
    feeType: 'Stationery',
    suggestedLabel: 'Stationery',
    suggestedFrequency: 'as_required',
    suggestedCompulsory: false,
    description: 'Writing and classroom stationery supplies',
  },
  {
    key: 'school_bags',
    feeType: 'School Bags',
    suggestedLabel: 'School Bags',
    suggestedFrequency: 'as_required',
    suggestedCompulsory: false,
    description: 'School backpack or book bag',
  },
  {
    key: 'identification_cards',
    feeType: 'Identification Cards',
    suggestedLabel: 'Identification Cards',
    suggestedFrequency: 'admission_only',
    suggestedCompulsory: true,
    description: 'Student ID card and lanyard',
  },
  {
    key: 'assessment_fees',
    feeType: 'Assessment Fees',
    suggestedLabel: 'Assessment Fees',
    suggestedFrequency: 'admission_only',
    suggestedCompulsory: true,
    description: 'Entrance / placement assessment fee',
  },
  {
    key: 'medical_screening',
    feeType: 'Medical Screening',
    suggestedLabel: 'Medical Screening',
    suggestedFrequency: 'admission_only',
    suggestedCompulsory: false,
    description: 'Admission health / medical check',
  },
  {
    key: 'boarding_starter_kits',
    feeType: 'Boarding Starter Kits',
    suggestedLabel: 'Boarding Starter Kits',
    suggestedFrequency: 'admission_only',
    suggestedCompulsory: false,
    boardingOnly: true,
    description: 'Hostel / boarding starter items for Boarding students',
  },
  {
    key: 'other_admission_materials',
    feeType: 'Other Admission Materials',
    suggestedLabel: 'Other Admission Materials',
    suggestedFrequency: 'as_required',
    suggestedCompulsory: false,
    description: 'Any other school-specific admission materials',
  },
] as const;
