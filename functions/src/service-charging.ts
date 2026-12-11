/**
 * Canteen and transport charging: which method applies to a student on a date, and at what rate.
 *
 * SINGLE SOURCE OF TRUTH shared by the dashboard (re-exported from `src/lib/service-charging.ts`) and Cloud
 * Functions (`daily-billing.ts`). Pure: callers load the data.
 *
 * Rate hierarchy (deterministic):
 *   1. an APPROVED student arrangement effective on the date (`serviceArrangements`): exemption, individual
 *      rate, or a percentage discount on the class / route / school rate;
 *   2. the class canteen rate (Class-Based pricing) or the student's transport route rate;
 *   3. the school default canteen rate (Flat pricing).
 * No valid rate → no charge, with a reason (never a guessed amount). Two approved arrangements that overlap on
 * the same date are a conflict → no automatic charge until an administrator resolves it.
 *
 * The amount is fixed when a bill is created (`billedAmount`, with `rateSource` / `arrangementId` for audit);
 * later rate, class or route changes never reprice existing bills.
 */

export type ServiceKind = 'canteen' | 'transport';
export type ArrangementMethod = 'Daily' | 'Term' | 'Exempt';
export type ArrangementStatus = 'Pending' | 'Approved' | 'Rejected' | 'Revoked';

export interface ServiceArrangement {
  id: string;
  schoolId?: string;
  studentId: string;
  service: ServiceKind;
  method: ArrangementMethod;
  /** Individual amount: per day for Daily, per term for Term. Takes precedence over discountPercent. */
  rate?: number | null;
  /** 0 < p ≤ 100: discount on the class / route / school rate. */
  discountPercent?: number | null;
  effectiveFrom: string;
  effectiveTo?: string | null;
  status: ArrangementStatus;
  reason?: string;
  approvedBy?: string;
}

export type ServiceMethod = 'Daily' | 'Term' | 'None';
export type RateSource = 'student' | 'class' | 'route' | 'school';
export type NoChargeReason =
  | 'not-subscribed'
  | 'exempt'
  | 'no-rate'
  | 'conflicting-arrangements'
  | 'covered-by-fixed-term'
  | 'billed-by-fixed-term'
  | 'not-a-service-day'
  | 'paused';

export interface RateConfig {
  canteen?: {
    pricingModel?: string;
    dailyRate?: unknown;
    classRates?: Record<string, unknown>;
    termlyRate?: unknown;
    classTermlyRates?: Record<string, unknown>;
  } | null;
  /** The student's route rates (from `routes`), if the student is on a route. */
  route?: { id?: string; dailyRate?: unknown; termlyRate?: unknown } | null;
}

export interface StudentServiceFields {
  uid: string;
  classId?: string;
  usesCanteen?: unknown;
  canteenBillingMode?: unknown;
  usesBusService?: unknown;
  transportBillingModel?: unknown;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** A positive, finite amount, or null. */
function amountOf(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? round2(n) : null;
}

export function isArrangementWellFormed(a: Partial<ServiceArrangement> | null | undefined): a is ServiceArrangement {
  if (!a || typeof a !== 'object') return false;
  if (a.service !== 'canteen' && a.service !== 'transport') return false;
  if (a.method !== 'Daily' && a.method !== 'Term' && a.method !== 'Exempt') return false;
  if (typeof a.studentId !== 'string' || !a.studentId) return false;
  if (typeof a.effectiveFrom !== 'string' || !DAY_KEY.test(a.effectiveFrom)) return false;
  if (a.effectiveTo != null && (typeof a.effectiveTo !== 'string' || !DAY_KEY.test(a.effectiveTo) || a.effectiveTo < a.effectiveFrom)) return false;
  if (a.rate != null && !(typeof a.rate === 'number' && Number.isFinite(a.rate) && a.rate >= 0)) return false;
  if (a.discountPercent != null && !(typeof a.discountPercent === 'number' && a.discountPercent > 0 && a.discountPercent <= 100)) return false;
  return true;
}

/**
 * The approved arrangement in force for a student, service and date.
 * `conflict` when two or more approved arrangements cover the same date.
 */
export function arrangementOn(
  arrangements: Iterable<Partial<ServiceArrangement>> | null | undefined,
  studentKeys: string[] | string,
  service: ServiceKind,
  dayKey: string,
): { arrangement: ServiceArrangement | null; conflict: boolean } {
  const keys = new Set((Array.isArray(studentKeys) ? studentKeys : [studentKeys]).filter(Boolean));
  const hits: ServiceArrangement[] = [];
  for (const a of arrangements || []) {
    if (!isArrangementWellFormed(a)) continue;
    if (a.status !== 'Approved' || a.service !== service || !keys.has(a.studentId)) continue;
    if (dayKey < a.effectiveFrom) continue;
    if (a.effectiveTo && dayKey > a.effectiveTo) continue;
    hits.push(a);
  }
  if (hits.length > 1) return { arrangement: null, conflict: true };
  return { arrangement: hits[0] || null, conflict: false };
}

/** Charging method from the student's own settings (what the school did before arrangements existed). */
export function defaultServiceMethod(student: StudentServiceFields, service: ServiceKind): ServiceMethod {
  if (service === 'canteen') {
    if (student.usesCanteen === false) return 'None';
    const mode = student.canteenBillingMode;
    if (mode === 'None') return 'None';
    if (mode === 'Termly') return 'Term';
    return mode === 'Daily' || !mode ? 'Daily' : 'None';
  }
  if (student.usesBusService !== true) return 'None';
  if (student.transportBillingModel === 'Daily') return 'Daily';
  if (student.transportBillingModel === 'Termly') return 'Term';
  return 'None';
}

export interface ServiceChargeDecision {
  service: ServiceKind;
  method: ServiceMethod;
  /** Amount to charge (per day for Daily, per term for Term), or null when nothing may be charged. */
  amount: number | null;
  source: RateSource | null;
  /** The rate before an arrangement discount. */
  baseAmount: number | null;
  discountPercent: number | null;
  arrangementId: string | null;
  reason: NoChargeReason | null;
}

function baseRate(service: ServiceKind, period: 'Daily' | 'Term', student: StudentServiceFields, cfg: RateConfig): { amount: number | null; source: RateSource | null } {
  if (service === 'canteen') {
    const c = cfg.canteen;
    if (!c) return { amount: null, source: null };
    const flat = (c.pricingModel || 'Flat') === 'Flat';
    if (flat) return { amount: amountOf(period === 'Daily' ? c.dailyRate : c.termlyRate), source: 'school' };
    const table = period === 'Daily' ? c.classRates : c.classTermlyRates;
    return { amount: amountOf(table?.[student.classId || '']), source: 'class' };
  }
  const r = cfg.route;
  if (!r) return { amount: null, source: null };
  return { amount: amountOf(period === 'Daily' ? r.dailyRate : r.termlyRate), source: 'route' };
}

/**
 * Decide the method and amount for one student, service and date.
 * `period` asks for a specific charge type (the termly forms ask for 'Term', daily billing for 'Daily');
 * when the student's method differs, the result says so and charges nothing.
 */
export function resolveServiceCharge(params: {
  service: ServiceKind;
  period: 'Daily' | 'Term';
  student: StudentServiceFields;
  studentKeys?: string[];
  dayKey: string;
  arrangements?: Iterable<Partial<ServiceArrangement>> | null;
  rates: RateConfig;
}): ServiceChargeDecision {
  const { service, period, student, dayKey, rates } = params;
  const keys = params.studentKeys && params.studentKeys.length ? params.studentKeys : [student.uid];
  const none = (method: ServiceMethod, reason: NoChargeReason, extra: Partial<ServiceChargeDecision> = {}): ServiceChargeDecision =>
    ({ service, method, amount: null, source: null, baseAmount: null, discountPercent: null, arrangementId: null, reason, ...extra });

  const { arrangement, conflict } = arrangementOn(params.arrangements, keys, service, dayKey);
  if (conflict) return none('None', 'conflicting-arrangements');

  if (arrangement) {
    if (arrangement.method === 'Exempt') return none('None', 'exempt', { arrangementId: arrangement.id });
    const method: ServiceMethod = arrangement.method;
    if (method !== period) return none(method, method === 'Term' ? 'billed-by-fixed-term' : 'not-subscribed', { arrangementId: arrangement.id });
    const individual = typeof arrangement.rate === 'number' ? round2(arrangement.rate) : null;
    if (individual != null) {
      return individual > 0
        ? { service, method, amount: individual, source: 'student', baseAmount: individual, discountPercent: null, arrangementId: arrangement.id, reason: null }
        : none(method, 'exempt', { arrangementId: arrangement.id });
    }
    const base = baseRate(service, period, student, rates);
    if (base.amount == null) return none(method, 'no-rate', { arrangementId: arrangement.id });
    const pct = arrangement.discountPercent ?? null;
    const amount = pct ? round2(base.amount * (1 - pct / 100)) : base.amount;
    if (amount <= 0) return none(method, 'exempt', { arrangementId: arrangement.id, baseAmount: base.amount, discountPercent: pct });
    return { service, method, amount, source: pct ? 'student' : base.source, baseAmount: base.amount, discountPercent: pct, arrangementId: arrangement.id, reason: null };
  }

  const method = defaultServiceMethod(student, service);
  if (method === 'None') return none('None', 'not-subscribed');
  if (method !== period) return none(method, method === 'Term' ? 'billed-by-fixed-term' : 'not-subscribed');
  const base = baseRate(service, period, student, rates);
  if (base.amount == null) return none(method, 'no-rate');
  return { service, method, amount: base.amount, source: base.source, baseAmount: base.amount, discountPercent: null, arrangementId: null, reason: null };
}

// ── Bill identities ─────────────────────────────────────────────────────────────────────────────────

export const dailyServiceBillId = (service: ServiceKind, studentUid: string, dateStr: string) => `${service}-${studentUid}-${dateStr}`;

/** Canonical id of a fixed-term service bill: one per student, service and academic term. */
export const termlyServiceBillId = (service: ServiceKind, studentUid: string, termId: string) => `${service}-termly-${studentUid}-${termId}`;

/**
 * Ids the termly forms used before the canonical id (raw year/term text with "/" and spaces replaced),
 * for the spellings a term is commonly written in. Checked so a re-run never bills a term twice.
 */
export function legacyTermlyServiceBillIds(service: ServiceKind, studentUid: string, academicYear: string, termNumber: 1 | 2 | 3): string[] {
  const years = new Set([academicYear, academicYear.replace('-', '/')]);
  const terms = [`Term ${termNumber}`, ['First', 'Second', 'Third'][termNumber - 1] + ' Term', `Term-${termNumber}`];
  const out = new Set<string>();
  years.forEach(y => terms.forEach(t => out.add(`${service}-termly-${studentUid}-${y.replace(/[\/\s]/g, '-')}-${t.replace(/[\/\s]/g, '-')}`)));
  return Array.from(out);
}

/** A non-voided fixed-term bill for the service and term means the term is covered: no daily charges. */
export function isFixedTermCovered(
  existing: Map<string, { voided?: unknown; billedAmount?: unknown } | null | undefined>,
  candidateIds: string[],
): boolean {
  return candidateIds.some(id => {
    const b = existing.get(id);
    return !!b && b.voided !== true && (Number(b.billedAmount) || 0) > 0;
  });
}

// ── Fixed-term (termly) planning, used by the Termly Canteen / Transport forms ──────────────────────

export interface TermlyPlanItem {
  studentUid: string;
  billId: string;
  amount: number;
  source: RateSource;
  baseAmount: number;
  discountPercent: number | null;
  arrangementId: string | null;
}

export interface TermlyPlan {
  create: TermlyPlanItem[];
  skipped: Array<{ studentUid: string; reason: NoChargeReason | 'already-billed' }>;
}

/**
 * Plans fixed-term service bills. Never re-bills a student who already has this term's bill (canonical or
 * legacy id), never bills an exempt or daily-arrangement student, and never charges without a valid rate.
 * `overrideAmount` is the form's "flat amount for everyone" (treated as the school default; individual
 * arrangements still take precedence).
 */
export function planTermlyServiceBills(params: {
  service: ServiceKind;
  students: Array<StudentServiceFields & { id?: string; studentId?: string }>;
  termId: string;
  academicYear: string;
  termNumber: 1 | 2 | 3;
  /** Day the term's arrangements are read on (normally the term start date). */
  effectiveDay: string;
  arrangements?: Iterable<Partial<ServiceArrangement>> | null;
  ratesFor: (student: StudentServiceFields) => RateConfig;
  existingIds: Set<string>;
  overrideAmount?: number | null;
}): TermlyPlan {
  const plan: TermlyPlan = { create: [], skipped: [] };
  const arrangements = params.arrangements ? Array.from(params.arrangements) : [];
  for (const student of params.students) {
    if (!student?.uid) continue;
    const ids = [termlyServiceBillId(params.service, student.uid, params.termId),
      ...legacyTermlyServiceBillIds(params.service, student.uid, params.academicYear, params.termNumber)];
    if (ids.some(id => params.existingIds.has(id))) {
      plan.skipped.push({ studentUid: student.uid, reason: 'already-billed' });
      continue;
    }
    const keys = [student.uid, student.id, student.studentId].filter(Boolean) as string[];
    const override = amountOf(params.overrideAmount);
    const rates = override != null
      ? (params.service === 'canteen'
          ? { canteen: { pricingModel: 'Flat', termlyRate: override } }
          : { route: { termlyRate: override } })
      : params.ratesFor(student);
    const d = resolveServiceCharge({ service: params.service, period: 'Term', student, studentKeys: keys, dayKey: params.effectiveDay, arrangements, rates });
    if (d.amount == null || !d.source) {
      plan.skipped.push({ studentUid: student.uid, reason: d.reason || 'no-rate' });
      continue;
    }
    plan.create.push({
      studentUid: student.uid,
      billId: ids[0],
      amount: d.amount,
      source: override != null && d.source !== 'student' ? 'school' : d.source,
      baseAmount: d.baseAmount ?? d.amount,
      discountPercent: d.discountPercent,
      arrangementId: d.arrangementId,
    });
  }
  return plan;
}

// ── Daily charging decision, used by every daily billing path ───────────────────────────────────────

export interface DailyChargeContext {
  dayKey: string;
  arrangements?: Iterable<Partial<ServiceArrangement>> | null;
  rates: RateConfig;
  /** Services the academic calendar allows on this day (`academicDayStatus(...).services`). */
  dayServices: { canteen: boolean; transport: boolean };
  paused?: { canteen?: boolean; transport?: boolean };
  /** A fixed-term bill for this service already covers the term the day falls in. */
  fixedTermCovered?: { canteen?: boolean; transport?: boolean };
}

/**
 * The daily canteen and transport charges for one student on one day. A service is charged only when the
 * student uses it daily (own settings or an approved arrangement), the calendar allows it that day, it is
 * not paused, no fixed-term bill covers it, and a valid rate exists.
 */
export function decideDailyServiceCharges(
  student: StudentServiceFields & { id?: string; studentId?: string },
  ctx: DailyChargeContext,
): Record<ServiceKind, ServiceChargeDecision> {
  const keys = [student.uid, student.id, student.studentId].filter(Boolean) as string[];
  const arrangements = ctx.arrangements ? Array.from(ctx.arrangements) : [];
  const decide = (service: ServiceKind): ServiceChargeDecision => {
    const d = resolveServiceCharge({ service, period: 'Daily', student, studentKeys: keys, dayKey: ctx.dayKey, arrangements, rates: ctx.rates });
    if (d.amount == null) return d;
    const stop = (reason: NoChargeReason): ServiceChargeDecision => ({ ...d, amount: null, reason });
    if (ctx.paused?.[service]) return stop('paused');
    if (!ctx.dayServices[service]) return stop('not-a-service-day');
    if (ctx.fixedTermCovered?.[service]) return stop('covered-by-fixed-term');
    return d;
  };
  return { canteen: decide('canteen'), transport: decide('transport') };
}

/** Audit fields stored on a bill so its amount can be traced to the rate that applied when it was incurred. */
export function rateAuditFields(d: ServiceChargeDecision): Record<string, unknown> {
  return {
    rateSource: d.source,
    rateApplied: d.amount,
    ...(d.baseAmount != null && d.baseAmount !== d.amount ? { baseRate: d.baseAmount } : {}),
    ...(d.discountPercent ? { discountPercent: d.discountPercent } : {}),
    ...(d.arrangementId ? { arrangementId: d.arrangementId } : {}),
  };
}

// ── Approval checks ─────────────────────────────────────────────────────────────────────────────────

/** Approved arrangements of the same student and service whose dates overlap the candidate's. */
export function overlappingArrangements(
  arrangements: Iterable<Partial<ServiceArrangement>>,
  candidate: Pick<ServiceArrangement, 'id' | 'studentId' | 'service' | 'effectiveFrom' | 'effectiveTo'>,
): ServiceArrangement[] {
  const end = (a: { effectiveTo?: string | null }) => a.effectiveTo || '9999-12-31';
  const out: ServiceArrangement[] = [];
  for (const a of arrangements) {
    if (!isArrangementWellFormed(a) || a.status !== 'Approved' || a.id === candidate.id) continue;
    if (a.studentId !== candidate.studentId || a.service !== candidate.service) continue;
    if (a.effectiveFrom <= end(candidate) && candidate.effectiveFrom <= end(a)) out.push(a);
  }
  return out;
}

/** Plain-language problems with a draft arrangement; empty when it may be submitted. */
export function arrangementDraftProblems(d: Partial<ServiceArrangement>): string[] {
  const p: string[] = [];
  if (d.service !== 'canteen' && d.service !== 'transport') p.push('Choose canteen or transport.');
  if (d.method !== 'Daily' && d.method !== 'Term' && d.method !== 'Exempt') p.push('Choose daily, termly or exempt.');
  if (!d.effectiveFrom || !DAY_KEY.test(d.effectiveFrom)) p.push('Enter the date it starts.');
  if (d.effectiveTo && (!DAY_KEY.test(d.effectiveTo) || (d.effectiveFrom && d.effectiveTo < d.effectiveFrom))) p.push('The end date must be on or after the start date.');
  if (d.method !== 'Exempt') {
    const hasRate = d.rate != null;
    const hasPct = d.discountPercent != null;
    if (hasRate && hasPct) p.push('Give either an individual rate or a discount, not both.');
    if (hasRate && !(typeof d.rate === 'number' && Number.isFinite(d.rate) && d.rate >= 0)) p.push('The rate must be zero or more.');
    if (hasPct && !(typeof d.discountPercent === 'number' && d.discountPercent > 0 && d.discountPercent <= 100)) p.push('The discount must be between 1 and 100%.');
  }
  if (!d.reason || String(d.reason).trim().length < 5) p.push('Give a reason (at least 5 characters).');
  return p;
}
