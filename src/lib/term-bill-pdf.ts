import { jsPDF } from 'jspdf';
import { hexToRgb, money, safe, imageFormatOf, type RGB } from '@/lib/statement-pdf';
import { DAILY_CHARGING_BASIS, describeDailyService, type TermBill, type TermBillLine, type DailyServiceLine } from '@/lib/term-bill';
import {
  BILLING_ENQUIRIES_HEADING,
  BILLING_ENQUIRIES_NOTE,
  resolveBillingContact,
  summarizePreviousBalance,
  type ResolvedBillingContact,
  type TermBillFormat,
} from '@/lib/term-bill-presentation';

/**
 * The Student Term Bill as a text-based A4 PDF (same approach as the Account Statement PDF: sharp, small,
 * searchable). Draws exactly what buildTermBill computed — no figure is calculated here.
 *
 * Supports two presentation formats (`summary` and `detailed`), both driven by the exact same `TermBill`
 * calculation output and producing identical net amounts payable.
 */
export interface TermBillPdfInput {
  bill: TermBill;
  /** classNote: disclosure from resolveStudentClassDetailForPeriod (fallback, transfer, deleted class). */
  student: { name: string; code?: string; className?: string; classNote?: string };
  school: {
    name?: string;
    motto?: string;
    address?: string;
    contactLine?: string;
    logoDataUrl?: string;
    primaryColor?: string;
    secondaryColor?: string;
    paymentInstructions?: string;
    notes?: string;
    /** Backward-compatible legacy contact string (used only if `billingContact` is not provided). */
    accountsContact?: string;
    /** Structured billing enquiries contact resolved via `resolveBillingContact`. */
    billingContact?: ResolvedBillingContact;
  };
  /** Presentation format: 'summary' (grouped previous balance, compact 1-page target) or 'detailed' (full transaction lines). */
  format?: TermBillFormat;
  compress?: boolean;
  /** Append this bill to an existing document (bulk generation): it starts on a new page and is numbered on its own. */
  appendTo?: jsPDF | null;
}

const fmtDate = (iso: string | null | undefined) => {
  if (!iso) return '—';
  const d = new Date(`${iso}T00:00:00`);
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

export function buildTermBillPdf(input: TermBillPdfInput): jsPDF {
  const { bill, student, school } = input;
  const formatMode: TermBillFormat = input.format === 'summary' ? 'summary' : 'detailed';
  const isSummary = formatMode === 'summary';

  const primary = hexToRgb(school.primaryColor, [30, 41, 59]);
  const secondary = hexToRgb(school.secondaryColor || school.primaryColor, primary);
  const slate800: RGB = [30, 41, 59];
  const slate500: RGB = [100, 116, 139];
  const slate400: RGB = [148, 163, 184];
  const emerald: RGB = [5, 150, 105];
  const amber: RGB = [180, 83, 9];

  const pdf = input.appendTo || new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4', compress: input.compress !== false });
  if (input.appendTo) pdf.addPage();
  const firstPage = pdf.getNumberOfPages();
  const W = pdf.internal.pageSize.getWidth();
  const H = pdf.internal.pageSize.getHeight();
  const M = 14;
  const bottom = H - 15;
  const setText = (c: RGB) => pdf.setTextColor(c[0], c[1], c[2]);
  const setFill = (c: RGB) => pdf.setFillColor(c[0], c[1], c[2]);
  const setDraw = (c: RGB) => pdf.setDrawColor(c[0], c[1], c[2]);

  const resolvedContact: ResolvedBillingContact =
    school.billingContact
    || resolveBillingContact(school.accountsContact ? { accountsContact: school.accountsContact } : null);

  // ---------- Header (Page 1) ----------
  const headerH = isSummary ? 32 : 36;
  setFill(primary);
  pdf.rect(0, 0, W, headerH, 'F');
  let textLeft = M;
  if (school.logoDataUrl) {
    const fmt = imageFormatOf(school.logoDataUrl);
    if (fmt) {
      try {
        pdf.setFillColor(255, 255, 255);
        pdf.roundedRect(M, 6, 20, 20, 3, 3, 'F');
        pdf.addImage(school.logoDataUrl, fmt, M + 2, 8, 16, 16, undefined, 'FAST');
        textLeft = M + 25;
      } catch { textLeft = M; }
    }
  }
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(isSummary ? 14 : 15);
  const nameLines = pdf.splitTextToSize(safe(school.name || 'School').toUpperCase(), W - textLeft - 62);
  pdf.text(nameLines.slice(0, 2), textLeft, 12.5);
  let hy = 12.5 + (Math.min(nameLines.length, 2) - 1) * 5.5 + 4.5;
  pdf.setFontSize(7.2);
  if (school.motto) { pdf.setFont('helvetica', 'italic'); pdf.text(`"${safe(school.motto)}"`, textLeft, hy); hy += 3.6; }
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(6.5);
  if (school.address) { pdf.text(pdf.splitTextToSize(safe(school.address).toUpperCase(), W - textLeft - 62).slice(0, 1), textLeft, hy); hy += 3.3; }
  if (school.contactLine) pdf.text(pdf.splitTextToSize(safe(school.contactLine), W - textLeft - 62).slice(0, 1), textLeft, hy);
  pdf.setFontSize(isSummary ? 16 : 18);
  pdf.text('TERM BILL', W - M, 14, { align: 'right' });
  pdf.setFontSize(8);
  pdf.setFont('helvetica', 'normal');
  pdf.text(safe(`${bill.term.term} ${bill.term.academicYear}`), W - M, 19.5, { align: 'right' });
  pdf.setFontSize(6.5);
  pdf.text(safe(`${isSummary ? 'Summary' : 'Detailed'} · Ref ${bill.reference}`), W - M, 24.5, { align: 'right' });

  let y = headerH + (isSummary ? 5 : 6.5);

  // ---------- Student / dates box ----------
  const infoH = isSummary ? 21 : 24;
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(M, y, W - 2 * M, infoH, 3, 3, 'FD');
  const cell = (label: string, value: string, x: number, align: 'left' | 'right' = 'left') => {
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(6); setText(slate400);
    pdf.text(label, x, y + 5.2, { align });
    pdf.setFontSize(8.8); setText(slate800);
    pdf.text(pdf.splitTextToSize(safe(value), 60).slice(0, 1), x, y + 9.8, { align });
  };
  cell('STUDENT', student.name.toUpperCase(), M + 5);
  cell('CLASS', student.className || '—', M + 82);
  cell('ISSUE DATE', fmtDate(bill.issueDate), W - M - 5, 'right');
  y += isSummary ? 10.5 : 12;
  cell('STUDENT ID', student.code || '—', M + 5);
  cell('RE-OPENING DATE', fmtDate(bill.reopeningDate), M + 82);
  cell('PAYMENT DUE', fmtDate(bill.paymentDueDate), W - M - 5, 'right');
  y += isSummary ? 14 : 16.5;
  if (student.classNote) {
    // Never let a fallback or ambiguous class read as an established historical fact (AUD-FIN-06).
    pdf.setFont('helvetica', 'italic'); pdf.setFontSize(6.8); setText(amber);
    pdf.text(pdf.splitTextToSize(safe(`Class: ${student.classNote}`), W - 2 * M).slice(0, 1), M + 2, y - 1.5);
    y += 3.5;
  }

  // ---------- Amount payable (prominent) ----------
  {
    const credit = bill.summary.netPayable < 0;
    const c = credit ? emerald : primary;
    const bannerH = isSummary ? 13 : 14.5;
    setFill(c); pdf.roundedRect(M, y - 2, W - 2 * M, bannerH, 3, 3, 'F');
    pdf.setTextColor(255, 255, 255);
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9);
    pdf.text(credit ? 'CREDIT IN YOUR FAVOUR' : 'NET AMOUNT PAYABLE', M + 5, y + 3.5);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7);
    pdf.text(safe(`Balance as at ${fmtDate(bill.issueDate)}${!credit && bill.paymentDueDate ? ` - due by ${fmtDate(bill.paymentDueDate)}` : ''}`), M + 5, y + 8);
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(14.5);
    pdf.text(money(Math.abs(bill.summary.netPayable)), W - M - 5, y + 6.8, { align: 'right' });
    y += bannerH + 2.5;
  }

  // ---------- Compact Page-1 Financial Summary Strip (Detailed format) ----------
  if (!isSummary) {
    const s = bill.summary;
    const boxW = (W - 2 * M) / 4;
    pdf.setFillColor(248, 250, 252);
    pdf.setDrawColor(226, 232, 240);
    pdf.roundedRect(M, y - 1, W - 2 * M, 11.5, 2, 2, 'FD');
    const items: Array<[string, string]> = [
      ['PREVIOUS BALANCE (A)', money(s.previousBalance)],
      ['TERM FEES (B)', money(bill.current.netCharges)],
      ['PAID THIS TERM', money(s.payments ? -s.payments : 0)],
      [s.netPayable < 0 ? 'NET CREDIT' : 'NET PAYABLE', money(s.netPayable)],
    ];
    items.forEach(([lbl, val], idx) => {
      const cx = M + idx * boxW + 3;
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(5.5); setText(slate400);
      pdf.text(lbl, cx, y + 3.2);
      pdf.setFontSize(8.2); setText(idx === 3 ? (s.netPayable < 0 ? emerald : primary) : slate800);
      pdf.text(val, cx, y + 8);
    });
    y += 14.5;
  }

  if (bill.incomplete) {
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.2); setText(amber);
    const t = pdf.splitTextToSize(safe('This balance may be incomplete: some earlier records could not be matched to this student with certainty and are being confirmed by the accounts office.'), W - 2 * M);
    pdf.text(t, M, y); y += t.length * 3.4 + 2;
  }

  // ---------- Continuation Header for Page 2+ ----------
  const drawContinuationHeader = () => {
    pdf.setFillColor(248, 250, 252);
    pdf.setDrawColor(203, 213, 225);
    pdf.rect(M, 8, W - 2 * M, 11, 'FD');
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.5); setText(primary);
    const leftLabel = safe(`${student.name.toUpperCase()}${student.code ? ` (${student.code})` : ''}${student.className ? ` · ${student.className}` : ''}`);
    pdf.text(pdf.splitTextToSize(leftLabel, 110).slice(0, 1), M + 3, 13);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7); setText(slate500);
    pdf.text(safe(`${school.name || 'School'} — Term Bill (Continued)`), M + 3, 17);
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.5); setText(slate800);
    pdf.text(safe(`${bill.term.term} ${bill.term.academicYear}`), W - M - 3, 13, { align: 'right' });
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(6.8); setText(slate500);
    pdf.text(safe(`Ref ${bill.reference}`), W - M - 3, 17, { align: 'right' });
    y = 24;
  };

  const ensure = (h: number) => {
    if (y + h > bottom) {
      pdf.addPage();
      drawContinuationHeader();
    }
  };

  const rowGap = isSummary ? 4.3 : 4.9;
  const sectionGap = isSummary ? 2.2 : 3;

  const sectionTitle = (t: string) => {
    ensure(12);
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(isSummary ? 8.2 : 8.5); setText(primary);
    pdf.text(t, M, y);
    setDraw(secondary); pdf.setLineWidth(0.35); pdf.line(M, y + 1.4, W - M, y + 1.4);
    y += isSummary ? 5.2 : 5.8;
  };
  const row = (label: string, amount: number | null, opts: { bold?: boolean; color?: RGB; indent?: number; note?: string } = {}) => {
    ensure(6);
    pdf.setFont('helvetica', opts.bold ? 'bold' : 'normal'); pdf.setFontSize(isSummary ? 8.1 : 8.4); setText(opts.color || slate800);
    const lines = pdf.splitTextToSize(safe(label), 130 - (opts.indent || 0));
    pdf.text(lines.slice(0, 2), M + 2 + (opts.indent || 0), y);
    if (amount !== null) pdf.text(money(amount), W - M - 2, y, { align: 'right' });
    if (opts.note) { pdf.setFontSize(6.4); setText(slate500); pdf.text(safe(opts.note), M + 2 + (opts.indent || 0), y + 3.2); y += 2.8; }
    y += rowGap + (Math.min(lines.length, 2) - 1) * 3.8;
  };
  const totalRow = (label: string, amount: number, color: RGB = slate800) => {
    ensure(7.5);
    pdf.setFillColor(241, 245, 249); pdf.rect(M, y - 3.7, W - 2 * M, 6.4, 'F');
    row(label, amount, { bold: true, color });
    y += 0.8;
  };
  const lines = (xs: TermBillLine[], empty: string, sign = 1) => {
    if (!xs.length) { row(empty, null, { color: slate500 }); return; }
    xs.forEach(x => row(x.label, sign * x.amount, { indent: 2 }));
  };

  // ---------- A. Previous balance ----------
  sectionTitle(isSummary ? 'A.  PREVIOUS ACCOUNT BALANCE (SUMMARY)' : 'A.  PREVIOUS ACCOUNT BALANCE');
  const p = bill.previous;
  if (!p.fees.length && !p.dailyLevies.length && !p.credits.length) {
    row('No balance brought forward from earlier terms', null, { color: slate500 });
  } else if (isSummary) {
    const grouped = summarizePreviousBalance(p);
    grouped.forEach(g => {
      const countLabel = g.count > 1 ? ` (${g.count} items)` : '';
      row(`${g.label}${countLabel}`, g.amount, { indent: 2 });
    });
  } else {
    if (p.fees.length) { row('Outstanding fees from earlier terms', null, { bold: true }); lines(p.fees, ''); }
    if (p.dailyLevies.length) { row('Unpaid daily levies (earlier)', null, { bold: true }); lines(p.dailyLevies, ''); }
    if (p.credits.length) { row('Credits and adjustments', null, { bold: true }); lines(p.credits, ''); }
  }
  totalRow(p.total < 0 ? 'Net credit brought forward' : 'Net balance brought forward', p.total, p.total < 0 ? emerald : slate800);
  y += sectionGap;

  // ---------- B. Current term fees ----------
  sectionTitle(`B.  ${safe(bill.term.term.toUpperCase())} FEES (${bill.term.academicYear})`);
  lines(bill.current.charges, 'No fees billed for this term yet');
  if (bill.current.discounts.length) lines(bill.current.discounts, '', -1);
  totalRow('Total term fees', bill.current.netCharges);
  y += sectionGap;

  // ---------- C. Payment summary ----------
  sectionTitle(`C.  PAYMENT SUMMARY (BALANCES AS AT ${safe(fmtDate(bill.issueDate).toUpperCase())})`);
  const s = bill.summary;
  row('Previous net balance (A)', s.previousBalance);
  row('Current term charges (B, before discounts)', s.currentCharges);
  if (s.discounts) row('Less discounts and scholarships', -s.discounts);
  if (s.payments) row('Less payments received on this term\'s fees', -s.payments);
  if (Math.abs(s.dailyLeviesUnpaid) > 0.009) row('Daily levies already charged this term and not yet paid', s.dailyLeviesUnpaid);
  totalRow(`${s.netPayable < 0 ? 'CREDIT IN YOUR FAVOUR' : 'NET AMOUNT PAYABLE'} AS AT ${safe(fmtDate(bill.issueDate).toUpperCase())}`, s.netPayable, s.netPayable < 0 ? emerald : primary);
  y += sectionGap;

  // ---------- D. Daily levies ----------
  const services: DailyServiceLine[] = bill.daily.services
    || bill.daily.rates.map(r => ({ service: r.service, status: 'daily' as const, rate: r.rate, basis: r.basis }));
  if (services.length || bill.daily.incurred.count) {
    sectionTitle('D.  DAILY LEVIES');
    if (bill.daily.incurred.count) {
      row('Already charged this term (included in C above)', null, { bold: true });
      row(`${bill.daily.incurred.count} daily charge(s): ${money(bill.daily.incurred.billed)} charged, ${money(bill.daily.incurred.paid)} paid; unpaid`, bill.daily.incurred.unpaid, { indent: 2 });
    }
    if (services.length) {
      row('Daily rates from now on (NOT included in the amount payable)', null, { bold: true });
      services.forEach(l => { const d = describeDailyService(l); row(d.label, d.amount, { indent: 2, note: d.note }); });
      if (bill.daily.rates.length > 1) row('Combined daily rate', bill.daily.combinedRate, { bold: true, indent: 2 });
    }
    ensure(10);
    pdf.setFont('helvetica', 'italic'); pdf.setFontSize(6.8); setText(amber);
    const note = pdf.splitTextToSize(DAILY_CHARGING_BASIS, W - 2 * M - 4);
    pdf.text(note, M + 2, y); y += note.length * 3.2 + 2.5;
  }

  // ---------- Payment Instructions (distinct from Billing Enquiries) ----------
  ensure(22);
  setDraw(slate400); pdf.setLineWidth(0.2); pdf.line(M, y, W - M, y); y += 4.2;
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.5); setText(slate800);
  pdf.text('HOW TO PAY', M, y); y += 3.6;
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7.3); setText(slate500);
  const how = pdf.splitTextToSize(safe(school.paymentInstructions || `Pay at the school accounts office and quote the bill reference ${bill.reference}. Keep your receipt.`), W - 2 * M);
  pdf.text(how, M, y); y += how.length * 3.4 + 1.8;
  if (school.notes) {
    const n = pdf.splitTextToSize(safe(school.notes), W - 2 * M);
    ensure(n.length * 3.4 + 2);
    pdf.text(n, M, y); y += n.length * 3.4 + 1.8;
  }

  // ---------- Billing Enquiries and Clarifications (distinct box) ----------
  {
    const noteLines = pdf.splitTextToSize(safe(BILLING_ENQUIRIES_NOTE), W - 2 * M - 6);
    const contactParts: string[] = [];
    if (resolvedContact.available) {
      if (resolvedContact.phone) contactParts.push(`Tel: ${resolvedContact.phone}`);
      if (resolvedContact.email) contactParts.push(`Email: ${resolvedContact.email}`);
      if (resolvedContact.officeHours) contactParts.push(`Hours: ${resolvedContact.officeHours}`);
    }
    const contactLineStr = resolvedContact.available
      ? `${resolvedContact.designation}: ${contactParts.join(' | ')}`
      : '';
    const contactLines = contactLineStr ? pdf.splitTextToSize(safe(contactLineStr), W - 2 * M - 6) : [];
    const appLines = resolvedContact.appreciationMessage
      ? pdf.splitTextToSize(safe(resolvedContact.appreciationMessage), W - 2 * M - 6)
      : [];
    const boxH = 6.5 + noteLines.length * 3.2 + (contactLines.length ? contactLines.length * 3.4 + 1.2 : 0) + (appLines.length ? appLines.length * 3.2 + 1.2 : 0);

    ensure(boxH + 3);
    pdf.setFillColor(248, 250, 252);
    pdf.setDrawColor(203, 213, 225);
    pdf.roundedRect(M, y, W - 2 * M, boxH, 2, 2, 'FD');
    let ey = y + 4.4;
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.2); setText(primary);
    pdf.text(BILLING_ENQUIRIES_HEADING, M + 3, ey); ey += 3.4;
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7); setText(slate500);
    pdf.text(noteLines, M + 3, ey); ey += noteLines.length * 3.2 + 0.8;
    if (contactLines.length) {
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.2); setText(slate800);
      pdf.text(contactLines, M + 3, ey); ey += contactLines.length * 3.4 + 0.8;
    }
    if (appLines.length) {
      pdf.setFont('helvetica', 'italic'); pdf.setFontSize(6.9); setText(slate500);
      pdf.text(appLines, M + 3, ey);
    }
    y += boxH + 2;
  }

  // ---------- Page footers (per-student numbering) ----------
  const pages = pdf.getNumberOfPages();
  for (let i = firstPage; i <= pages; i++) {
    pdf.setPage(i);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(6.5); setText(slate400);
    pdf.text(safe(`${school.name || ''} - Term Bill ${bill.reference}`), M, H - 7.5);
    pdf.text(`Page ${i - firstPage + 1} of ${pages - firstPage + 1}`, W - M, H - 7.5, { align: 'right' });
  }
  pdf.setPage(pages);
  return pdf;
}
