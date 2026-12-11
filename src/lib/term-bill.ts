/**
 * Student Term Bill — the parent-facing bill for ONE academic term.
 *
 * Distinct from the chronological Account Statement (statement-ledger.ts) and the Payment Receipt. Pure:
 * it only reads records the caller already loaded and never creates, changes or deletes a charge.
 *
 * Sections (owner-approved structure):
 *  A. Previous account balance — open balances from earlier terms (incl. Arrears/Credit Brought Forward and
 *     rollover adjustments), split into fees, unpaid daily levies and credits. Never includes later terms.
 *  B. Current term fees — the selected term's fixed charges (tuition, ICT, exams, termly canteen/transport…),
 *     with discounts/scholarships (waivers) shown as deductions.
 *  C. Payment summary — previous net balance + current charges − discounts − payments on this term's bills
 *     + daily levies already charged this term and unpaid = net amount payable (or credit).
 *     Every payment/credit is counted exactly once: payments on earlier bills are already inside A's
 *     balances; payments on this term's bills appear once in C.
 *  D. Daily levies — the daily rates that apply to the student (not added to the total), plus, for bills
 *     issued after the term started, the daily charges already incurred this term.
 *
 * Reconciliation: the bill's net amount equals the sum of balances (billed − paid − waived) over exactly the
 * records it includes. Records for LATER terms (prepared in advance) are excluded and counted separately.
 */
import { compareTermIds, termStampOfRecord, isCarriedBalanceRecord, dayKeyOf, type TermStamp } from '@/lib/term';
import { resolveServiceCharge, type ServiceArrangement, type ServiceChargeDecision } from '@/lib/service-charging';

export interface TermBillLine {
  recordId: string;
  label: string;
  amount: number;
}

export interface DailyRateLine {
  service: 'Canteen' | 'Transport';
  rate: number;
  /** e.g. the class or route the rate comes from. */
  basis: string;
}

export interface TermBill {
  reference: string;
  term: TermStamp;
  issueDate: string; // yyyy-MM-dd
  reopeningDate: string | null;
  paymentDueDate: string | null;
  previous: {
    fees: TermBillLine[];
    dailyLevies: TermBillLine[];
    credits: TermBillLine[];
    total: number;
  };
  current: {
    charges: TermBillLine[];
    discounts: TermBillLine[];
    grossCharges: number;
    totalDiscounts: number;
    netCharges: number;
    paymentsOnTermBills: number;
  };
  daily: {
    rates: DailyRateLine[];
    combinedRate: number;
    incurred: { count: number; billed: number; paid: number; unpaid: number };
  };
  summary: {
    previousBalance: number;
    currentCharges: number;
    discounts: number;
    payments: number;
    dailyLeviesUnpaid: number;
    netPayable: number; // negative = credit in the student's favour
  };
  reconciliation: {
    includedRecordIds: string[];
    ledgerBalanceOfIncluded: number;
    difference: number;
    excludedLaterTermBills: { count: number; balance: number };
  };
}

export interface TermBillInput {
  studentKey: string;
  term: TermStamp;
  /** The student's records (any term). Archived (closed-term) records are ignored: their balance is already
   *  on the Brought Forward record. */
  records: any[];
  /** Term start of the selected term (yyyy-MM-dd); legacy records with no term stamp dated before it count as previous. */
  termStartDate?: string | null;
  reopeningDate?: string | null;
  dailyRates?: DailyRateLine[];
  today: string; // yyyy-MM-dd
}

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const billed = (r: any) => Number(r?.billedAmount) || 0;
const paid = (r: any) => Number(r?.amountPaid) || 0;
const waived = (r: any) => Number(r?.waiverAmount) || 0;
const balanceOf = (r: any) => r2(billed(r) - paid(r) - waived(r));

export const isDailyLevy = (r: any) => /\(daily\)/i.test(String(r?.type || ''));

const labelOf = (r: any) => {
  const type = String(r?.type || '').replace(/\s*\((Daily|Termly)\)\s*$/i, '').trim();
  const desc = String(r?.description || r?.title || '').trim();
  if (!desc || desc === type) return type || 'Charge';
  if (!type || /^other$/i.test(type)) return desc;
  return type && !desc.toLowerCase().includes(type.toLowerCase().split(' ')[0]) ? `${type} — ${desc}` : desc;
};

/** Where a record belongs relative to the selected term. */
export function termBillPlacement(r: any, term: TermStamp, termStartDate?: string | null): 'previous' | 'current' | 'later' | 'ignore' {
  if (!r || r.isArchived === true || r.status === 'Pending Reversal') return 'ignore';
  const stamp = termStampOfRecord(r);
  // Balances carried INTO the selected term (Arrears/Credit Brought Forward, rollover adjustments) are previous balance.
  if (isCarriedBalanceRecord(r) || r.adjustsRolloverId) {
    if (stamp && compareTermIds(stamp.termId, term.termId) > 0) return 'later';
    return 'previous';
  }
  if (stamp) {
    const c = compareTermIds(stamp.termId, term.termId);
    return c < 0 ? 'previous' : c === 0 ? 'current' : 'later';
  }
  // Legacy record without a term: place it by date when the term start is known; otherwise treat it as previous.
  const start = termStartDate ? dayKeyOf(termStartDate) : '';
  const when = dayKeyOf(r.dueDate) || dayKeyOf(r.createdAt);
  if (start && when && when >= start) return 'current';
  return 'previous';
}

export function buildTermBill(input: TermBillInput): TermBill {
  const { term, termStartDate } = input;
  const prevFees: TermBillLine[] = [];
  const prevDaily: TermBillLine[] = [];
  const prevCredits: TermBillLine[] = [];
  const charges: TermBillLine[] = [];
  const discounts: TermBillLine[] = [];
  const included: any[] = [];
  let paymentsOnTermBills = 0;
  const incurred = { count: 0, billed: 0, paid: 0, unpaid: 0 };
  const later = { count: 0, balance: 0 };
  const dueDates: string[] = [];

  for (const r of input.records || []) {
    const place = termBillPlacement(r, term, termStartDate);
    if (place === 'ignore') continue;
    if (place === 'later') {
      later.count++;
      later.balance = r2(later.balance + balanceOf(r));
      continue;
    }
    const id = String(r.id || '');
    if (place === 'previous') {
      const b = balanceOf(r);
      if (Math.abs(b) <= 0.009) continue; // settled: nothing to show
      included.push(r);
      const line = { recordId: id, label: labelOf(r), amount: b };
      if (b < 0) prevCredits.push(line);
      else if (isDailyLevy(r)) prevDaily.push(line);
      else prevFees.push(line);
      continue;
    }
    // Current term.
    if (r.voided === true && billed(r) === 0 && paid(r) === 0) continue; // cancelled daily bill
    included.push(r);
    if (isDailyLevy(r)) {
      incurred.count++;
      incurred.billed = r2(incurred.billed + billed(r));
      incurred.paid = r2(incurred.paid + paid(r) + waived(r));
      continue;
    }
    if (billed(r) > 0) charges.push({ recordId: id, label: labelOf(r), amount: r2(billed(r)) });
    if (waived(r) > 0) discounts.push({ recordId: id, label: `Discount / scholarship — ${labelOf(r)}`, amount: r2(waived(r)) });
    paymentsOnTermBills = r2(paymentsOnTermBills + paid(r));
    const due = dayKeyOf(r.dueDate);
    if (due) dueDates.push(due);
  }
  incurred.unpaid = r2(incurred.billed - incurred.paid);

  // This term's daily levies already charged are shown in D and counted once in the summary.
  const sum = (xs: TermBillLine[]) => r2(xs.reduce((s, x) => s + x.amount, 0));
  const previousTotal = r2(sum(prevFees) + sum(prevDaily) + sum(prevCredits));
  const grossCharges = sum(charges);
  const totalDiscounts = sum(discounts);
  const netPayable = r2(previousTotal + grossCharges - totalDiscounts - paymentsOnTermBills + incurred.unpaid);
  const ledger = r2(included.reduce((s, r) => s + balanceOf(r), 0));

  const rates = (input.dailyRates || []).filter(x => x.rate > 0);
  return {
    reference: `TB-${term.termId}-${String(input.studentKey).slice(-8).toUpperCase()}`,
    term,
    issueDate: input.today,
    reopeningDate: input.reopeningDate || null,
    paymentDueDate: dueDates.sort()[0] || input.reopeningDate || null,
    previous: { fees: prevFees, dailyLevies: prevDaily, credits: prevCredits, total: previousTotal },
    current: {
      charges, discounts, grossCharges, totalDiscounts,
      netCharges: r2(grossCharges - totalDiscounts),
      paymentsOnTermBills,
    },
    daily: { rates, combinedRate: r2(rates.reduce((s, x) => s + x.rate, 0)), incurred },
    summary: {
      previousBalance: previousTotal,
      currentCharges: grossCharges,
      discounts: totalDiscounts,
      payments: paymentsOnTermBills,
      dailyLeviesUnpaid: incurred.unpaid,
      netPayable,
    },
    reconciliation: {
      includedRecordIds: included.map(r => String(r.id || '')),
      ledgerBalanceOfIncluded: ledger,
      difference: r2(netPayable - ledger),
      excludedLaterTermBills: later,
    },
  };
}

/**
 * The daily rates that apply to a student — the SAME decision the daily billing paths make
 * (resolveServiceCharge in functions/src/service-charging.ts): an approved individual arrangement first
 * (own rate, discount, exemption or a switch between daily and termly), then the class or route rate, then
 * the school rate. Class-Based canteen pricing never falls back to the school rate. A rate of 0 / missing or
 * an exemption is left out (nothing is shown or charged). Termly services are not daily.
 */
export function studentDailyRates(
  student: any,
  canteenSettings: any,
  routes: Array<{ id: string; name?: string; dailyRate?: number; termlyRate?: number; stops?: Array<{ assignedStudentIds?: string[] }> }>,
  className?: string,
  opts: { arrangements?: Iterable<Partial<ServiceArrangement>> | null; dayKey?: string } = {},
): DailyRateLine[] {
  const out: DailyRateLine[] = [];
  if (!student) return out;
  const keys = [student.uid, student.id].filter(Boolean) as string[];
  const route = (routes || []).find(rt => (rt.stops || []).some(s => (s.assignedStudentIds || []).some(id => keys.includes(id))))
    || (routes || []).find(rt => rt.id === (student.busRouteId || student.routeId));
  const standardBasis = (source: ServiceChargeDecision['source']): string =>
    source === 'class' ? (className ? `${className} rate` : 'Class rate')
      : source === 'route' ? (route?.name ? `Route: ${route.name}` : 'Route rate')
      : 'School rate';
  const basisOf = (d: ServiceChargeDecision, service: 'canteen' | 'transport'): string => {
    if (d.discountPercent) {
      // A discount on the standard rate: name that rate (the individual rate is the discounted one).
      const std = resolveServiceCharge({ service, period: 'Daily', student: { ...student, uid: student.uid || student.id }, studentKeys: keys, dayKey: opts.dayKey || '', arrangements: null, rates: { canteen: canteenSettings || null, route: route || null } });
      const base = d.source === 'student' && d.baseAmount !== null && std.amount !== d.baseAmount ? 'Individual rate' : standardBasis(std.source);
      return `${base} less ${d.discountPercent}% discount`;
    }
    return d.source === 'student' ? 'Individual rate' : standardBasis(d.source);
  };
  for (const service of ['canteen', 'transport'] as const) {
    const d = resolveServiceCharge({
      service, period: 'Daily', student: { ...student, uid: student.uid || student.id }, studentKeys: keys,
      dayKey: opts.dayKey || '', arrangements: opts.arrangements || null,
      rates: { canteen: canteenSettings || null, route: route || null },
    });
    if (d.method !== 'Daily' || d.amount === null || !(d.amount > 0)) continue;
    out.push({ service: service === 'canteen' ? 'Canteen' : 'Transport', rate: r2(d.amount), basis: basisOf(d, service) });
  }
  return out;
}
