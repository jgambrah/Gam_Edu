/**
 * Neat, paginated Debtors List PDF (A4 portrait) built with jsPDF.
 * Pure client-side; table header repeats on every page, rows never split, page numbers in the footer.
 * Uses "GHS" instead of the cedi sign because jsPDF's built-in fonts cannot render it.
 */
import { jsPDF } from 'jspdf';

export interface DebtorPdfRow {
  studentId: string;
  name: string;
  /** Fee breakdown when the ledger is loaded; null when only the balance index is available. */
  breakdown: { tuition: number; canteen: number; transport: number; other: number } | null;
  className: string;
  oldestOverdueDays: number | null;
  balance: number;
}

export interface DebtorPdfSection {
  className: string;
  rows: DebtorPdfRow[];
}

export interface DebtorsPdfOptions {
  schoolName: string;
  sections: DebtorPdfSection[];
  hasBreakdown: boolean;
  /** true: each class starts on a new page with signatures. false: continuous whole-school list. */
  pagePerClass: boolean;
  generatedAt?: Date;
}

const money = (n: number) => (Number(n) || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function buildDebtorsPdf(opts: DebtorsPdfOptions): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const W = 210, H = 297, M = 12, bottom = H - 16;
  const gen = opts.generatedAt || new Date();
  const dateStr = gen.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

  const cols = opts.hasBreakdown
    ? [
        { h: 'Student ID', w: 24, a: 'left' }, { h: 'Name', w: 52, a: 'left' },
        { h: 'Tuition', w: 22, a: 'right' }, { h: 'Canteen', w: 20, a: 'right' },
        { h: 'Transport', w: 20, a: 'right' }, { h: 'Other', w: 18, a: 'right' },
        { h: 'Total Balance', w: 30, a: 'right' },
      ]
    : [
        { h: 'Student ID', w: 28, a: 'left' }, { h: 'Name', w: 66, a: 'left' },
        { h: 'Class', w: 32, a: 'left' }, { h: 'Overdue', w: 24, a: 'right' },
        { h: 'Total Balance', w: 36, a: 'right' },
      ];
  const tableW = cols.reduce((s, c) => s + c.w, 0); // 186 = W - 2M
  const rowH = 7;

  let y = M;
  const clip = (t: string, w: number) => {
    let s = String(t ?? '');
    if (doc.getTextWidth(s) <= w - 3) return s;
    while (s.length > 1 && doc.getTextWidth(s + '…') > w - 3) s = s.slice(0, -1);
    return s + '…';
  };
  const cell = (t: string, x: number, w: number, a: string, yy: number) => {
    const s = clip(t, w);
    if (a === 'right') doc.text(s, x + w - 1.8, yy, { align: 'right' });
    else doc.text(s, x + 1.8, yy);
  };

  const tableHeader = () => {
    doc.setFillColor(203, 213, 225);
    doc.setDrawColor(30, 41, 59);
    doc.rect(M, y, tableW, rowH, 'FD');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(15, 23, 42);
    let x = M;
    cols.forEach(c => { cell(c.h, x, c.w, c.a, y + 4.8); x += c.w; });
    y += rowH;
  };

  const banner = (title: string, subtitle?: string) => {
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(16);
    doc.text(opts.schoolName.toUpperCase(), W / 2, y + 5, { align: 'center', maxWidth: W - 2 * M });
    doc.setFontSize(11); doc.setTextColor(51, 65, 85);
    doc.text(title, W / 2, y + 11.5, { align: 'center' });
    let ny = y + 11.5;
    if (subtitle) {
      doc.setFontSize(11); doc.setTextColor(190, 18, 60);
      ny += 6; doc.text(subtitle, W / 2, ny, { align: 'center' });
    }
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(100, 116, 139);
    ny += 5; doc.text(`Printed: ${dateStr}`, W / 2, ny, { align: 'center' });
    ny += 3;
    doc.setDrawColor(15, 23, 42); doc.setLineWidth(0.8); doc.line(M, ny, W - M, ny); doc.setLineWidth(0.2);
    y = ny + 5;
  };

  const newPage = () => { doc.addPage(); y = M; };
  const ensure = (need: number, repeatHeader: boolean) => {
    if (y + need > bottom) { newPage(); if (repeatHeader) tableHeader(); }
  };

  const signatures = (l1: string, l2: string) => {
    ensure(28, false);
    y += 14;
    doc.setDrawColor(148, 163, 184);
    doc.line(M + 8, y, M + 78, y); doc.line(W - M - 78, y, W - M - 8, y);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(100, 116, 139);
    doc.text(l1.toUpperCase(), M + 43, y + 4.5, { align: 'center' });
    doc.text(l2.toUpperCase(), W - M - 43, y + 4.5, { align: 'center' });
    y += 8;
  };

  const classTable = (rows: DebtorPdfRow[]) => {
    tableHeader();
    rows.forEach((r, i) => {
      ensure(rowH, true);
      if (i % 2 === 1) { doc.setFillColor(248, 250, 252); doc.rect(M, y, tableW, rowH, 'F'); }
      doc.setDrawColor(203, 213, 225); doc.rect(M, y, tableW, rowH, 'S');
      let x = M;
      const vals = opts.hasBreakdown && r.breakdown
        ? [r.studentId || '-', r.name, money(r.breakdown.tuition), money(r.breakdown.canteen), money(r.breakdown.transport), money(r.breakdown.other), money(r.balance)]
        : [r.studentId || '-', r.name, r.className || '-', r.oldestOverdueDays ? `${r.oldestOverdueDays} days` : '-', money(r.balance)];
      vals.forEach((v, ci) => {
        const last = ci === vals.length - 1;
        doc.setFont('helvetica', last || ci === 1 ? 'bold' : 'normal'); doc.setFontSize(9);
        doc.setTextColor(last ? 190 : 15, last ? 18 : 23, last ? 60 : 42);
        cell(v, x, cols[ci].w, cols[ci].a, y + 4.8);
        x += cols[ci].w;
      });
      y += rowH;
    });
    // total row
    ensure(rowH, true);
    const total = rows.reduce((s, r) => s + r.balance, 0);
    doc.setFillColor(255, 241, 242); doc.setDrawColor(30, 41, 59);
    doc.rect(M, y, tableW, rowH, 'FD');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(15, 23, 42);
    doc.text(`TOTAL (${rows.length} debtor${rows.length === 1 ? '' : 's'})`, M + 1.8, y + 4.8);
    doc.setTextColor(190, 18, 60);
    doc.text(`GHS ${money(total)}`, M + tableW - 1.8, y + 4.8, { align: 'right' });
    y += rowH;
  };

  const sections = opts.sections.filter(s => s.rows.length > 0);
  const grand = sections.reduce((s, x) => s + x.rows.reduce((a, r) => a + r.balance, 0), 0);
  const count = sections.reduce((s, x) => s + x.rows.length, 0);

  if (opts.pagePerClass) {
    sections.forEach((s, i) => {
      if (i > 0) newPage();
      const total = s.rows.reduce((a, r) => a + r.balance, 0);
      banner('CLASS DEBTORS COLLECTION SHEET', `Class: ${s.className}`);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(51, 65, 85);
      doc.text(`Debtors: ${s.rows.length}`, M, y);
      doc.setTextColor(190, 18, 60);
      doc.text(`Total owed: GHS ${money(total)}`, W - M, y, { align: 'right' });
      y += 4;
      classTable(s.rows);
      ensure(10, false);
      doc.setFont('helvetica', 'italic'); doc.setFontSize(7.5); doc.setTextColor(120, 130, 145);
      y += 5;
      doc.text('Note: please check receipts or the online portal for payments recorded after the printed date before sending reminders.', M, y, { maxWidth: W - 2 * M });
      y += 3;
      signatures('Class Teacher Signature', 'Authorized Finance Auditor');
    });
  } else {
    banner('WHOLE SCHOOL DEBTORS LIST REPORT');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(51, 65, 85);
    doc.text(`Total debtors: ${count}`, M, y);
    doc.setTextColor(190, 18, 60);
    doc.text(`Total outstanding: GHS ${money(grand)}`, W - M, y, { align: 'right' });
    y += 7;
    sections.forEach(s => {
      ensure(rowH * 3 + 8, false); // keep class title with at least two rows
      doc.setFillColor(241, 245, 249); doc.setDrawColor(203, 213, 225);
      doc.rect(M, y, tableW, 7, 'FD');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(15, 23, 42);
      doc.text(s.className.toUpperCase(), M + 2, y + 4.9);
      doc.setFontSize(8.5); doc.setTextColor(71, 85, 105);
      doc.text(`${s.rows.length} debtors | GHS ${money(s.rows.reduce((a, r) => a + r.balance, 0))}`, M + tableW - 2, y + 4.9, { align: 'right' });
      y += 8;
      classTable(s.rows);
      y += 7;
    });
    signatures('Accounts Officer Signature', 'Headmaster / Director Approval');
  }

  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(130, 140, 155);
    doc.text(opts.schoolName, M, H - 8);
    doc.text(`Page ${p} of ${pages}`, W - M, H - 8, { align: 'right' });
  }
  return doc;
}
