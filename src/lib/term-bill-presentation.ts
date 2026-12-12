/**
 * Presentation helpers for Student Term Bills (Summary vs Detailed format, Billing Enquiries contact
 * resolution, and category grouping of previous balances).
 *
 * Pure and read-only: NEVER recalculates or alters the net amount payable computed by `buildTermBill`.
 * Both Summary and Detailed formats consume the exact same `TermBill` and produce identical totals.
 */
import type { TermBill, TermBillLine } from './term-bill';
import { termStampOfRecord } from './term';

/**
 * Billing fields printed on Term Bills. Their ONLY source is `schoolSettings/{schoolId}` (written by the
 * server billing-contact API, which records an audit entry); clients may not write them (firestore.rules).
 * The `schools/{schoolId}` document may still hold older copies from the former School Profile form, which
 * must never reach a bill (audit AUD-FIN-05).
 */
export const BILLING_SETTINGS_FIELDS = [
  'billingContactPhone',
  'billingContactEmail',
  'billingContactDesignation',
  'billingContactHours',
  'accountsContact',
  'billPaymentInstructions',
  'billNotes',
  'showBillingAppreciation',
  'billingAppreciationMessage',
] as const;

/**
 * The school profile used by Term Bills (individual and bulk alike): general details as before, billing fields
 * taken from `schoolSettings` only.
 */
export function termBillProfile(settingsDoc: Record<string, any> | null | undefined, schoolDoc?: Record<string, any> | null): Record<string, any> {
  const merged: Record<string, any> = { ...(settingsDoc || {}), ...(schoolDoc || {}) };
  for (const f of BILLING_SETTINGS_FIELDS) {
    if (settingsDoc && settingsDoc[f] !== undefined) merged[f] = settingsDoc[f];
    else delete merged[f];
  }
  return merged;
}

export type TermBillFormat = 'summary' | 'detailed';

export const BILLING_CONTACT_DESIGNATIONS = [
  'Accounts Office',
  'Accountant',
  'Finance Office',
  'Administrator',
  'Director',
  'School Office',
] as const;

export const BILLING_ENQUIRIES_HEADING = 'BILLING ENQUIRIES AND CLARIFICATIONS';

export const BILLING_ENQUIRIES_NOTE =
  'Parents and guardians who have concerns, questions or require clarification regarding any amount on this bill are kindly requested to contact the designated school billing representative for assistance.';

export const DEFAULT_BILLING_APPRECIATION =
  'Thank you for your continued support and cooperation.';

export interface ResolvedBillingContact {
  /** Whether any school-authorised contact detail is available to display. */
  available: boolean;
  /** True when dedicated billing contact details were configured; false when using general school fallback. */
  isDedicated: boolean;
  /** Accurate role/office label (never labels a general school fallback as "Accounts Office"). */
  designation: string;
  phone?: string;
  email?: string;
  officeHours?: string;
  appreciationMessage?: string;
}

export interface BillingContactProfileInput {
  // Dedicated billing contact fields (schoolSettings/{schoolId})
  billingContactPhone?: string | null;
  billingContactEmail?: string | null;
  billingContactDesignation?: string | null;
  billingContactHours?: string | null;
  billingAppreciationMessage?: string | null;
  showBillingAppreciation?: boolean | null;
  // Backward-compatible legacy field on schoolSettings/{schoolId}
  accountsContact?: string | null;
  // General school letterhead contact (fallback only — never auto-pulls personal staff profiles)
  phone?: string | null;
  email?: string | null;
}

const clean = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/**
 * Resolve the billing enquiries contact for a school from its `schoolSettings/{schoolId}` document.
 *
 * Precedence:
 * 1. Dedicated billing contact (`billingContactPhone` or legacy `accountsContact`, and/or `billingContactEmail`),
 *    labelled with `billingContactDesignation` (defaulting to `'Accounts Office'`).
 * 2. Fallback to the school's general `phone` / `email`, explicitly labelled `'School Office'`
 *    (never mislabelled as `'Accounts Office'`).
 * 3. Unavailable (`available: false`) if neither is configured.
 */
export function resolveBillingContact(profile: BillingContactProfileInput | null | undefined): ResolvedBillingContact {
  const dedicatedPhone = clean(profile?.billingContactPhone) || clean(profile?.accountsContact);
  const dedicatedEmail = clean(profile?.billingContactEmail);
  const configuredDesignation = clean(profile?.billingContactDesignation);
  const officeHours = clean(profile?.billingContactHours) || undefined;

  const appreciationEnabled = profile?.showBillingAppreciation !== false;
  const customAppreciation = clean(profile?.billingAppreciationMessage);
  const appreciationMessage = appreciationEnabled
    ? (customAppreciation || DEFAULT_BILLING_APPRECIATION)
    : undefined;

  if (dedicatedPhone || dedicatedEmail) {
    return {
      available: true,
      isDedicated: true,
      designation: configuredDesignation || 'Accounts Office',
      phone: dedicatedPhone || undefined,
      email: dedicatedEmail || undefined,
      officeHours,
      appreciationMessage,
    };
  }

  const generalPhone = clean(profile?.phone);
  const generalEmail = clean(profile?.email);
  if (generalPhone || generalEmail) {
    // Explicit fallback: never label the general school contact as "Accounts Office" unless the school
    // explicitly set a dedicated billing contact.
    const fallbackLabel =
      configuredDesignation && configuredDesignation.toLowerCase() !== 'accounts office' && configuredDesignation.toLowerCase() !== 'finance office' && configuredDesignation.toLowerCase() !== 'accountant'
        ? configuredDesignation
        : 'School Office';
    return {
      available: true,
      isDedicated: false,
      designation: fallbackLabel,
      phone: generalPhone || undefined,
      email: generalEmail || undefined,
      officeHours,
      appreciationMessage,
    };
  }

  return {
    available: false,
    isDedicated: false,
    designation: 'School Office',
    appreciationMessage,
  };
}

export interface SummaryCategoryLine {
  key: string;
  label: string;
  count: number;
  amount: number;
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

function feeCategoryOf(line: TermBillLine): { key: string; label: string } {
  const s = `${line.label || ''}`.toLowerCase();
  if (s.includes('arrears') || s.includes('brought forward') || s.includes('balance forward')) {
    return { key: 'arrears', label: 'Arrears brought forward' };
  }
  if (s.includes('tuition')) {
    return { key: 'tuition', label: 'Tuition fees (earlier terms)' };
  }
  if (s.includes('exam') || s.includes('assessment')) {
    return { key: 'exams', label: 'Examination & assessment fees (earlier)' };
  }
  if (s.includes('book') || s.includes('uniform') || s.includes('stationery')) {
    return { key: 'supplies', label: 'Books, uniforms & supplies (earlier)' };
  }
  if (s.includes('canteen') || s.includes('feeding') || s.includes('lunch')) {
    return { key: 'canteen_term', label: 'Canteen fees (earlier terms)' };
  }
  if (s.includes('transport') || s.includes('bus')) {
    return { key: 'transport_term', label: 'Transport fees (earlier terms)' };
  }
  return { key: 'other_fees', label: 'Other earlier term fees' };
}

function dailyCategoryOf(line: TermBillLine): { key: string; label: string } {
  const s = `${line.label || ''}`.toLowerCase();
  if (s.includes('canteen') || s.includes('feeding') || s.includes('lunch')) {
    return { key: 'daily_canteen', label: 'Unpaid daily canteen levies (earlier)' };
  }
  if (s.includes('transport') || s.includes('bus')) {
    return { key: 'daily_transport', label: 'Unpaid daily transport levies (earlier)' };
  }
  return { key: 'daily_other', label: 'Unpaid daily levies (earlier)' };
}

/**
 * Group `bill.previous` transactions into meaningful categories for the Summary Term Bill format.
 * Preserves exact mathematical equivalence: sum(categories) === bill.previous.total.
 */
export function summarizePreviousBalance(previous: TermBill['previous']): SummaryCategoryLine[] {
  const map = new Map<string, SummaryCategoryLine>();
  const add = (key: string, label: string, amount: number) => {
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
      existing.amount = r2(existing.amount + amount);
    } else {
      map.set(key, { key, label, count: 1, amount: r2(amount) });
    }
  };

  for (const f of previous.fees) {
    const cat = feeCategoryOf(f);
    add(cat.key, cat.label, f.amount);
  }
  for (const d of previous.dailyLevies) {
    const cat = dailyCategoryOf(d);
    add(cat.key, cat.label, d.amount);
  }
  for (const c of previous.credits) {
    add('credits', 'Credits and adjustments (earlier)', c.amount);
  }

  return Array.from(map.values());
}

const INVALID_CLASS_IDS = new Set(['', 'all', 'unassigned', 'none', 'null', 'undefined']);

const isValidClassId = (v: unknown): v is string =>
  typeof v === 'string' && !INVALID_CLASS_IDS.has(v.trim().toLowerCase());

/**
 * Authoritatively resolve a student's class name for a specific Term Bill period.
 *
 * Precedence:
 * 1. Period-specific `classId` recorded on the student's `financialRecords` for `termId`
 *    (preserves historical class on past-term bills after promotions/transfers; ignores
 *    corrupted values like `"all"`). Resolved through `classNames` so renamed classes display
 *    their authoritative current name.
 * 2. Explicit `explicitClassName` override (if supplied by caller and no period-specific class exists).
 * 3. Current `student.classId` resolved through `classNames`.
 * 4. `student.className` (only if non-empty and not an invalid placeholder).
 * 5. `undefined` (renders `—`; never invents a class for unassigned students).
 */
export interface ResolvedStudentClassDetail {
  className?: string;
  source: 'historical_period' | 'ambiguous_transfer' | 'current_fallback' | 'none';
  note?: string;
}

/**
 * Detailed authoritative class resolution for a Term Bill period.
 * Explicitly discloses mid-term transfers (multiple classIds in one term), deleted classes,
 * and historical-term fallback to current class so current class is never silently presented
 * as an established historical class.
 */
export function resolveStudentClassDetailForPeriod(params: {
  student?: { classId?: string | null; className?: string | null; enrollmentStatus?: string | null } | null;
  records?: Array<{ termId?: string | null; classId?: string | null; className?: string | null; isArchived?: boolean }> | null;
  termId?: string | null;
  isHistoricalTerm?: boolean;
  classNames?: Record<string, string> | null;
  explicitClassName?: string | null;
}): ResolvedStudentClassDetail {
  const { student, records, termId, isHistoricalTerm = false, classNames, explicitClassName } = params;
  const lookup = (cid: unknown): string | undefined => {
    if (!isValidClassId(cid)) return undefined;
    const mapped = classNames?.[cid.trim()];
    return mapped && mapped.trim() ? mapped.trim() : undefined;
  };

  if (termId && Array.isArray(records) && records.length > 0) {
    // Legacy records carry only academicYear/term: use the same term stamp as the bill itself (AUD-FIN-06).
    const recTermId = (r: any): string | undefined => r?.termId || termStampOfRecord(r)?.termId;
    const termRecords = records.filter(r => r && recTermId(r) === termId && isValidClassId(r.classId));
    if (termRecords.length > 0) {
      const distinctIds = Array.from(new Set(termRecords.map(r => r.classId!.trim())));
      const resolvedNames = Array.from(
        new Set(
          distinctIds.map(id => {
            const fromMap = lookup(id);
            if (fromMap) return fromMap;
            const recName = termRecords.find(r => r.classId?.trim() === id && typeof r.className === 'string' && r.className.trim())?.className?.trim();
            return recName || undefined;
          }).filter((v): v is string => Boolean(v)),
        ),
      );

      if (distinctIds.length > 1) {
        return {
          className: resolvedNames.length ? resolvedNames.join(' / ') : undefined,
          source: 'ambiguous_transfer',
          note: resolvedNames.length
            ? `Multiple classes recorded in this term (${resolvedNames.join(' / ')})`
            : 'Multiple class references recorded in this term (deleted/unmapped)',
        };
      }

      if (resolvedNames.length === 1) {
        return { className: resolvedNames[0], source: 'historical_period' };
      }

      return { className: undefined, source: 'none', note: 'Historical class record no longer exists' };
    }
  }

  const currentMapped = lookup(student?.classId);
  if (currentMapped) {
    return isHistoricalTerm
      ? { className: currentMapped, source: 'current_fallback', note: 'Current class shown (historical class not recorded for this term)' }
      : { className: currentMapped, source: 'current_fallback' };
  }

  if (typeof explicitClassName === 'string' && explicitClassName.trim() && !INVALID_CLASS_IDS.has(explicitClassName.trim().toLowerCase())) {
    return isHistoricalTerm
      ? { className: explicitClassName.trim(), source: 'current_fallback', note: 'Current class shown (historical class not recorded for this term)' }
      : { className: explicitClassName.trim(), source: 'current_fallback' };
  }

  if (typeof student?.className === 'string' && student.className.trim() && !INVALID_CLASS_IDS.has(student.className.trim().toLowerCase())) {
    return isHistoricalTerm
      ? { className: student.className.trim(), source: 'current_fallback', note: 'Current class shown (historical class not recorded for this term)' }
      : { className: student.className.trim(), source: 'current_fallback' };
  }

  return { className: undefined, source: 'none' };
}

export function resolveStudentClassForPeriod(params: {
  student?: { classId?: string | null; className?: string | null } | null;
  records?: Array<{ termId?: string | null; classId?: string | null; className?: string | null; isArchived?: boolean }> | null;
  termId?: string | null;
  classNames?: Record<string, string> | null;
  explicitClassName?: string | null;
}): string | undefined {
  return resolveStudentClassDetailForPeriod(params).className;
}
