import type { DateRange } from 'react-day-picker';

export interface StatementLedgerEntry {
  id: string;
  date: Date;
  description: string;
  debit: number;
  credit: number;
  type: 'Charge' | 'Payment' | 'Reversal' | 'Waiver';
  originalRecord?: any;
}

/**
 * Compiles a student's bills (debits), waivers and payments (credits) into one chronological ledger.
 * Shared by the on-screen statement preview and the downloadable PDF so both always show the same lines.
 */
export function buildStatementLedger(
  records: any[] | undefined,
  payments: any[] | undefined,
  dateRange?: DateRange,
): StatementLedgerEntry[] {
  const entries: StatementLedgerEntry[] = [];

  // 1. Charges (debits) and waivers (credits)
  (records || []).forEach(rec => {
    const recDate = rec.createdAt?.toDate ? rec.createdAt.toDate() : new Date();
    entries.push({
      id: `charge-${rec.id}`,
      date: recDate,
      description: rec.description || 'Service Charge',
      debit: rec.billedAmount || 0,
      credit: 0,
      type: 'Charge',
      originalRecord: rec,
    });

    if (rec.waiverAmount && rec.waiverAmount > 0) {
      entries.push({
        id: `waiver-${rec.id}`,
        date: recDate,
        description: `Waiver Applied for ${rec.description || 'Charge'}`,
        debit: 0,
        credit: rec.waiverAmount,
        type: 'Waiver',
        originalRecord: rec,
      });
    }
  });

  // 2. Payments (credits) and reversals (negative credits)
  (payments || []).forEach(pay => {
    const payDate = pay.paidAt?.toDate
      ? pay.paidAt.toDate()
      : (pay.paidAt?.seconds ? new Date(pay.paidAt.seconds * 1000) : new Date());

    if (dateRange?.from || dateRange?.to) {
      if (dateRange.from && payDate < dateRange.from) return;
      if (dateRange.to && payDate > dateRange.to) return;
    }

    if (pay.amount > 0) {
      entries.push({
        id: pay.id,
        date: payDate,
        description: `${pay.description || 'Payment Received'} (Receipt #${pay.id})` + (pay.status === 'Reversed' ? ' - [REVERSED]' : ''),
        debit: 0,
        credit: pay.amount,
        type: 'Payment',
        originalRecord: pay,
      });
    } else if (pay.amount < 0) {
      entries.push({
        id: pay.id,
        date: payDate,
        description: `${pay.notes || pay.description || 'Reversal of Payment'} (${pay.processedByName ? `by ${pay.processedByName}` : ''})`,
        debit: 0,
        credit: pay.amount,
        type: 'Reversal',
        originalRecord: pay,
      });
    }
  });

  // Oldest first
  return entries.sort((a, b) => a.date.getTime() - b.date.getTime());
}

/** Period totals and the opening balance brought forward, given the student's overall closing balance. */
export function statementPeriodTotals(entries: StatementLedgerEntry[], closingBalance: number) {
  const totalBilled = entries.reduce((acc, r) => acc + r.debit, 0);
  const totalPaid = entries.reduce((acc, r) => acc + r.credit, 0);
  const balanceBroughtForward = closingBalance - (totalBilled - totalPaid);
  return { totalBilled, totalPaid, balanceBroughtForward };
}

export interface OutstandingBreakdownLine {
  label: string;
  amount: number;
}

/**
 * What the outstanding balance is made of, by fee category (Tuition, Canteen, Transport, PTA Levy, Other).
 * Computed from the bills the statement already loaded, so it costs no extra database reads.
 * Only bills that still carry an unpaid balance count; categories at zero are left out.
 */
export function outstandingBreakdown(records: any[] | undefined, closingBalance?: number): OutstandingBreakdownLine[] {
  const order = ['Tuition', 'Canteen', 'Transport', 'PTA Levy', 'Other', 'Arrears (earlier terms)'];
  const owed: Record<string, number> = {};
  (records || []).forEach(r => {
    const st = String(r?.status || '').trim().toLowerCase();
    if (r?.isArchived === true || st === 'pending reversal' || st === 'reversed' || st === 'void' || st === 'voided' || st === 'cancelled' || st === 'canceled') return;
    const bal = (Number(r.billedAmount) || 0) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0);
    if (bal <= 0.009) return;
    const t = `${r.type || ''} ${r.title || ''} ${r.description || ''}`.toLowerCase();
    const isOpening = r.isOpeningBalance === true || r.isCarryForward === true
      || /opening balance|brought forward|arrears/.test(t);
    const cat = isOpening ? 'Arrears (earlier terms)'
      : t.includes('tuition') || t.includes('school fee') ? 'Tuition'
      : t.includes('canteen') || t.includes('feeding') ? 'Canteen'
      : t.includes('transport') || t.includes('bus') ? 'Transport'
      : t.includes('pta') ? 'PTA Levy' : 'Other';
    owed[cat] = (owed[cat] || 0) + bal;
  });
  const lines = order
    .filter(k => (owed[k] || 0) > 0.009)
    .map(k => ({ label: k, amount: Math.round(owed[k] * 100) / 100 }));
  // Part of the balance may not come from the bills shown (earlier terms, carried-forward arrears): list it
  // so the lines always add up to the balance printed above them.
  if (typeof closingBalance === 'number') {
    const rest = Math.round((closingBalance - lines.reduce((s, l) => s + l.amount, 0)) * 100) / 100;
    if (rest > 0.009) lines.push({ label: 'Brought forward / other', amount: rest });
  }
  return lines;
}
