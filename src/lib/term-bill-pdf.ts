import { jsPDF } from 'jspdf';
import { hexToRgb, money, safe, imageFormatOf, type RGB } from '@/lib/statement-pdf';
import { DAILY_CHARGING_BASIS, describeDailyService, type TermBill, type TermBillLine, type DailyServiceLine } from '@/lib/term-bill';

/**
 * The Student Term Bill as a text-based A4 PDF (same approach as the Account Statement PDF: sharp, small,
 * searchable). Draws exactly what buildTermBill computed — no figure is calculated here.
 */
export interface TermBillPdfInput {
  bill: TermBill;
  student: { name: string; code?: string; className?: string };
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
    accountsContact?: string;
  };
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
  const bottom = H - 16;
  const setText = (c: RGB) => pdf.setTextColor(c[0], c[1], c[2]);
  const setFill = (c: RGB) => pdf.setFillColor(c[0], c[1], c[2]);
  const setDraw = (c: RGB) => pdf.setDrawColor(c[0], c[1], c[2]);

  // ---------- Header ----------
  const headerH = 36;
  setFill(primary);
  pdf.rect(0, 0, W, headerH, 'F');
  let textLeft = M;
  if (school.logoDataUrl) {
    const fmt = imageFormatOf(school.logoDataUrl);
    if (fmt) {
      try {
        pdf.setFillColor(255, 255, 255);
        pdf.roundedRect(M, 8, 20, 20, 3, 3, 'F');
        pdf.addImage(school.logoDataUrl, fmt, M + 2, 10, 16, 16, undefined, 'FAST');
        textLeft = M + 25;
      } catch { textLeft = M; }
    }
  }
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(15);
  const nameLines = pdf.splitTextToSize(safe(school.name || 'School').toUpperCase(), W - textLeft - 62);
  pdf.text(nameLines.slice(0, 2), textLeft, 14);
  let hy = 14 + (Math.min(nameLines.length, 2) - 1) * 6 + 5;
  pdf.setFontSize(7.5);
  if (school.motto) { pdf.setFont('helvetica', 'italic'); pdf.text(`"${safe(school.motto)}"`, textLeft, hy); hy += 4; }
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(6.5);
  if (school.address) { pdf.text(pdf.splitTextToSize(safe(school.address).toUpperCase(), W - textLeft - 62).slice(0, 1), textLeft, hy); hy += 3.5; }
  if (school.contactLine) pdf.text(pdf.splitTextToSize(safe(school.contactLine), W - textLeft - 62).slice(0, 1), textLeft, hy);
  pdf.setFontSize(18);
  pdf.text('TERM BILL', W - M, 15, { align: 'right' });
  pdf.setFontSize(8);
  pdf.setFont('helvetica', 'normal');
  pdf.text(safe(`${bill.term.term} ${bill.term.academicYear}`), W - M, 21, { align: 'right' });
  pdf.setFontSize(6.5);
  pdf.text(safe(`Ref ${bill.reference}`), W - M, 26, { align: 'right' });

  let y = headerH + 7;

  // ---------- Student / dates box ----------
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(M, y, W - 2 * M, 24, 3, 3, 'FD');
  const cell = (label: string, value: string, x: number, align: 'left' | 'right' = 'left') => {
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(6); setText(slate400);
    pdf.text(label, x, y + 6, { align });
    pdf.setFontSize(9); setText(slate800);
    pdf.text(pdf.splitTextToSize(safe(value), 60).slice(0, 1), x, y + 11, { align });
  };
  cell('STUDENT', student.name.toUpperCase(), M + 5);
  cell('CLASS', student.className || '—', M + 82);
  cell('ISSUE DATE', fmtDate(bill.issueDate), W - M - 5, 'right');
  y += 12;
  cell('STUDENT ID', student.code || '—', M + 5);
  cell('RE-OPENING DATE', fmtDate(bill.reopeningDate), M + 82);
  cell('PAYMENT DUE', fmtDate(bill.paymentDueDate), W - M - 5, 'right');
  y += 18;

  // ---------- Amount payable (prominent) ----------
  {
    const credit = bill.summary.netPayable < 0;
    const c = credit ? emerald : primary;
    setFill(c); pdf.roundedRect(M, y - 2, W - 2 * M, 15, 3, 3, 'F');
    pdf.setTextColor(255, 255, 255);
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9);
    pdf.text(credit ? 'CREDIT IN YOUR FAVOUR' : 'NET AMOUNT PAYABLE', M + 5, y + 4);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7);
    pdf.text(safe(`Balance as at ${fmtDate(bill.issueDate)}${!credit && bill.paymentDueDate ? ` - due by ${fmtDate(bill.paymentDueDate)}` : ''}`), M + 5, y + 9);
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(15);
    pdf.text(money(Math.abs(bill.summary.netPayable)), W - M - 5, y + 7.5, { align: 'right' });
    y += 19;
  }
  if (bill.incomplete) {
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.5); setText(amber);
    const t = pdf.splitTextToSize(safe('This balance may be incomplete: some earlier records could not be matched to this student with certainty and are being confirmed by the accounts office.'), W - 2 * M);
    pdf.text(t, M, y); y += t.length * 3.6 + 2;
  }

  const ensure = (h: number) => { if (y + h > bottom) { pdf.addPage(); y = 18; } };

  const sectionTitle = (t: string) => {
    ensure(14);
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8.5); setText(primary);
    pdf.text(t, M, y);
    setDraw(secondary); pdf.setLineWidth(0.4); pdf.line(M, y + 1.5, W - M, y + 1.5);
    y += 6;
  };
  const row = (label: string, amount: number | null, opts: { bold?: boolean; color?: RGB; indent?: number; note?: string } = {}) => {
    ensure(6);
    pdf.setFont('helvetica', opts.bold ? 'bold' : 'normal'); pdf.setFontSize(8.5); setText(opts.color || slate800);
    const lines = pdf.splitTextToSize(safe(label), 130 - (opts.indent || 0));
    pdf.text(lines.slice(0, 2), M + 2 + (opts.indent || 0), y);
    if (amount !== null) pdf.text(money(amount), W - M - 2, y, { align: 'right' });
    if (opts.note) { pdf.setFontSize(6.5); setText(slate500); pdf.text(safe(opts.note), M + 2 + (opts.indent || 0), y + 3.5); y += 3; }
    y += 5 + (Math.min(lines.length, 2) - 1) * 4;
  };
  const totalRow = (label: string, amount: number, color: RGB = slate800) => {
    ensure(8);
    pdf.setFillColor(241, 245, 249); pdf.rect(M, y - 4, W - 2 * M, 7, 'F');
    row(label, amount, { bold: true, color });
    y += 1;
  };
  const lines = (xs: TermBillLine[], empty: string, sign = 1) => {
    if (!xs.length) { row(empty, null, { color: slate500 }); return; }
    xs.forEach(x => row(x.label, sign * x.amount, { indent: 2 }));
  };

  // ---------- A. Previous balance ----------
  sectionTitle('A.  PREVIOUS ACCOUNT BALANCE');
  const p = bill.previous;
  if (!p.fees.length && !p.dailyLevies.length && !p.credits.length) row('No balance brought forward from earlier terms', null, { color: slate500 });
  if (p.fees.length) { row('Outstanding fees from earlier terms', null, { bold: true }); lines(p.fees, ''); }
  if (p.dailyLevies.length) { row('Unpaid daily levies (earlier)', null, { bold: true }); lines(p.dailyLevies, ''); }
  if (p.credits.length) { row('Credits and adjustments', null, { bold: true }); lines(p.credits, ''); }
  totalRow(p.total < 0 ? 'Net credit brought forward' : 'Net balance brought forward', p.total, p.total < 0 ? emerald : slate800);
  y += 3;

  // ---------- B. Current term fees ----------
  sectionTitle(`B.  ${safe(bill.term.term.toUpperCase())} FEES (${bill.term.academicYear})`);
  lines(bill.current.charges, 'No fees billed for this term yet');
  if (bill.current.discounts.length) lines(bill.current.discounts, '', -1);
  totalRow('Total term fees', bill.current.netCharges);
  y += 3;

  // ---------- C. Payment summary ----------
  sectionTitle(`C.  PAYMENT SUMMARY (BALANCES AS AT ${safe(fmtDate(bill.issueDate).toUpperCase())})`);
  const s = bill.summary;
  row('Previous net balance (A)', s.previousBalance);
  row('Current term charges (B, before discounts)', s.currentCharges);
  if (s.discounts) row('Less discounts and scholarships', -s.discounts);
  if (s.payments) row('Less payments received on this term\'s fees', -s.payments);
  if (Math.abs(s.dailyLeviesUnpaid) > 0.009) row('Daily levies already charged this term and not yet paid', s.dailyLeviesUnpaid);
  totalRow(`${s.netPayable < 0 ? 'CREDIT IN YOUR FAVOUR' : 'NET AMOUNT PAYABLE'} AS AT ${safe(fmtDate(bill.issueDate).toUpperCase())}`, s.netPayable, s.netPayable < 0 ? emerald : primary);
  y += 3;

  // ---------- D. Daily levies ----------
  // Legacy bills (no per-service status) show their daily rates as before.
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
    ensure(12);
    pdf.setFont('helvetica', 'italic'); pdf.setFontSize(7); setText(amber);
    const note = pdf.splitTextToSize(DAILY_CHARGING_BASIS, W - 2 * M - 4);
    pdf.text(note, M + 2, y); y += note.length * 3.5 + 3;
  }

  // ---------- Footer ----------
  ensure(26);
  setDraw(slate400); pdf.setLineWidth(0.2); pdf.line(M, y, W - M, y); y += 5;
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.5); setText(slate800);
  pdf.text('HOW TO PAY', M, y); y += 4;
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7.5); setText(slate500);
  const how = pdf.splitTextToSize(safe(school.paymentInstructions || `Pay at the school accounts office and quote the bill reference ${bill.reference}. Keep your receipt.`), W - 2 * M);
  pdf.text(how, M, y); y += how.length * 3.6 + 2;
  if (school.notes) { const n = pdf.splitTextToSize(safe(school.notes), W - 2 * M); ensure(n.length * 3.6 + 2); pdf.text(n, M, y); y += n.length * 3.6 + 2; }
  if (school.accountsContact) { pdf.text(safe(`Accounts office: ${school.accountsContact}`), M, y); y += 4; }

  const pages = pdf.getNumberOfPages();
  for (let i = firstPage; i <= pages; i++) {
    pdf.setPage(i);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(6.5); setText(slate400);
    pdf.text(safe(`${school.name || ''} - Term Bill ${bill.reference}`), M, H - 8);
    pdf.text(`Page ${i - firstPage + 1} of ${pages - firstPage + 1}`, W - M, H - 8, { align: 'right' });
  }
  pdf.setPage(pages);
  return pdf;
}
