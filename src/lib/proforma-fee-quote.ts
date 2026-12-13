/**
 * Prospective Parent Fee Quotation (Proforma Bill) Engine & Branded A4 PDF Generator.
 *
 * Strictly NON-POSTING:
 *  - Creates ZERO `financialRecords`, ZERO student accounts, and ZERO receivables.
 *  - Pulls rates exclusively from `status === 'Approved'` Fee Schedules via the shared
 *    `resolveScheduledFeeAmount` resolver so quoted class-specific rates match actual billing 100%.
 *  - Restricted to Accountant, Director, and Administrator roles.
 */
import jsPDF from 'jspdf';
import { resolveScheduledFeeAmount, type FeeScheduleEntry } from './billing-engine';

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
}

export interface ProformaExtraItem {
  id: string;
  label: string;
  amount: number;
  category: 'admission' | 'optional';
}

export interface ProformaQuoteLine {
  id: string;
  label: string;
  feeType: string;
  category: 'compulsory' | 'optional' | 'admission';
  amount: number;
  pricingBasis: string;
  scheduleVersion?: number;
}

export interface ProformaFeeQuote {
  quoteReference: string;
  isNonPostingProforma: true;
  issuedDateIso: string;
  validUntilIso: string;
  school: ProformaSchoolInfo;
  academicYear: string;
  term: string;
  classId: string;
  className: string;
  boardingStatus: 'Day' | 'Boarding';
  prospectiveStudentName?: string;
  prospectiveParentName?: string;
  preparedByName?: string;
  compulsoryLines: ProformaQuoteLine[];
  optionalLines: ProformaQuoteLine[];
  compulsorySubtotal: number;
  optionalSubtotal: number;
  grandTotal: number;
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
  boardingStatus?: 'Day' | 'Boarding';
  schedules: FeeScheduleEntry[];
  /** Optional subset of schedule IDs to include; if omitted, all compulsory Approved schedules for the term are included. */
  selectedScheduleIds?: string[];
  extras?: ProformaExtraItem[];
  prospectiveStudentName?: string;
  prospectiveParentName?: string;
  preparedByName?: string;
  issuedDateIso?: string;
  validDays?: number;
}

export const PROFORMA_DISCLAIMER =
  'PROFORMA FEE QUOTATION — FOR ADMISSION ENQUIRY ONLY. This quotation does not create a student account, ledger obligation, or payment receipt. Final fees apply upon confirmed enrolment.';

/**
 * Pure deterministic builder for a Prospective Parent Proforma Fee Quotation.
 * Strictly ignores Draft / Superseded schedules and calculates totals in integer pesewas.
 */
export function buildProformaFeeQuote(input: BuildProformaQuoteInput): ProformaFeeQuote {
  const boardingStatus: 'Day' | 'Boarding' = input.boardingStatus === 'Boarding' ? 'Boarding' : 'Day';
  const issuedDateIso = input.issuedDateIso || new Date().toISOString().slice(0, 10);
  const validDays = Math.max(1, Math.min(90, Math.round(Number(input.validDays ?? 14))));
  const validDt = new Date(`${issuedDateIso}T00:00:00.000Z`);
  validDt.setUTCDate(validDt.getUTCDate() + validDays);
  const validUntilIso = validDt.toISOString().slice(0, 10);

  const selectedSet = Array.isArray(input.selectedScheduleIds) ? new Set(input.selectedScheduleIds) : null;

  // Strictly Approved schedules matching target Academic Year + Term
  const eligible = (input.schedules || []).filter(
    (s) =>
      s.status === 'Approved' &&
      String(s.academicYear || '').trim() === String(input.academicYear || '').trim() &&
      String(s.term || '').trim() === String(input.term || '').trim(),
  );

  const compulsoryLines: ProformaQuoteLine[] = [];
  const optionalLines: ProformaQuoteLine[] = [];

  for (const s of eligible) {
    if (selectedSet ? !selectedSet.has(s.id) : !s.compulsory) continue;
    const resolved = resolveScheduledFeeAmount({
      schedule: s,
      student: {
        classId: input.classId,
        className: input.className,
        boardingStatus,
      },
    });
    const line: ProformaQuoteLine = {
      id: s.id,
      label: s.label || s.feeType,
      feeType: s.feeType,
      category: s.compulsory ? 'compulsory' : 'optional',
      amount: r2(resolved.netAmount),
      pricingBasis: resolved.pricingBasis,
      scheduleVersion: s.version,
    };
    if (s.compulsory) compulsoryLines.push(line);
    else optionalLines.push(line);
  }

  // Optional one-off admission / service items (e.g., Registration, Uniform, Canteen, Bus)
  for (const extra of input.extras || []) {
    const amt = r2(Number(extra.amount || 0));
    if (!extra.label?.trim() || amt <= 0) continue;
    optionalLines.push({
      id: extra.id,
      label: extra.label.trim(),
      feeType: extra.category === 'admission' ? 'Admission / New Enrolment' : 'Optional Service',
      category: extra.category === 'admission' ? 'admission' : 'optional',
      amount: amt,
      pricingBasis: extra.category === 'admission' ? 'New Admission Item' : 'Optional Item',
    });
  }

  const compulsoryP = compulsoryLines.reduce((acc, l) => acc + toP(l.amount), 0);
  const optionalP = optionalLines.reduce((acc, l) => acc + toP(l.amount), 0);
  const grandTotalP = compulsoryP + optionalP;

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

  return {
    quoteReference,
    isNonPostingProforma: true,
    issuedDateIso,
    validUntilIso,
    school: input.school,
    academicYear: input.academicYear,
    term: input.term,
    classId: input.classId,
    className: input.className,
    boardingStatus,
    prospectiveStudentName: input.prospectiveStudentName?.trim() || undefined,
    prospectiveParentName: input.prospectiveParentName?.trim() || undefined,
    preparedByName: input.preparedByName?.trim() || undefined,
    compulsoryLines,
    optionalLines,
    compulsorySubtotal: fromP(compulsoryP),
    optionalSubtotal: fromP(optionalP),
    grandTotal: fromP(grandTotalP),
    contactDisplay,
    disclaimer: PROFORMA_DISCLAIMER,
  };
}

const ghs = (n: number) =>
  `GH₵${Number(n || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Clean WhatsApp / SMS copyable fee quotation summary for prospective parents. */
export function formatProformaWhatsAppText(q: ProformaFeeQuote): string {
  const lines: string[] = [
    `*${q.school.name.toUpperCase()}*`,
    `*PROFORMA FEE QUOTATION (${q.term} — ${q.academicYear})*`,
    `Target Class: *${q.className}* (${q.boardingStatus})`,
  ];
  if (q.prospectiveParentName) lines.push(`Prepared For: ${q.prospectiveParentName}`);
  if (q.prospectiveStudentName) lines.push(`Prospective Student: ${q.prospectiveStudentName}`);
  lines.push('');

  if (q.compulsoryLines.length > 0) {
    lines.push('*Compulsory School Fees:*');
    for (const l of q.compulsoryLines) {
      lines.push(`• ${l.label}: ${ghs(l.amount)}`);
    }
    lines.push(`_Compulsory Subtotal: ${ghs(q.compulsorySubtotal)}_`);
    lines.push('');
  }

  if (q.optionalLines.length > 0) {
    lines.push('*Admission / Optional Items:*');
    for (const l of q.optionalLines) {
      lines.push(`• ${l.label}: ${ghs(l.amount)}`);
    }
    lines.push(`_Optional Subtotal: ${ghs(q.optionalSubtotal)}_`);
    lines.push('');
  }

  lines.push(`*TOTAL QUOTED FEES: ${ghs(q.grandTotal)}*`);
  lines.push(`Quote Valid Until: ${q.validUntilIso}`);
  lines.push('');
  lines.push(`Enquiries (${q.contactDisplay.label}): ${[q.contactDisplay.phone, q.contactDisplay.email].filter(Boolean).join(' | ') || 'Contact School Office'}`);
  if (q.contactDisplay.officeHours) lines.push(`Office Hours: ${q.contactDisplay.officeHours}`);
  lines.push('');
  lines.push('_Note: Proforma quotation for admission enquiry only — not a posted student bill._');
  return lines.join('\n');
}

/** Generate a clean, branded A4 PDF for a Prospective Parent Proforma Fee Quotation. */
export function generateProformaQuotePdf(q: ProformaFeeQuote): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 15;
  let y = 16;

  // School Letterhead
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(q.school.name.toUpperCase(), pageW / 2, y, { align: 'center' });
  y += 5.5;

  if (q.school.address || q.school.phone || q.school.email) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    const contactLine = [q.school.address, q.school.phone, q.school.email].filter(Boolean).join('  •  ');
    doc.text(contactLine, pageW / 2, y, { align: 'center' });
    y += 5;
  }

  // Prominent Proforma Banner
  doc.setFillColor(238, 242, 255);
  doc.setDrawColor(165, 180, 252);
  doc.roundedRect(margin, y, pageW - margin * 2, 11, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(49, 46, 129);
  doc.text('PROFORMA FEE QUOTATION — ADMISSION ENQUIRY', pageW / 2, y + 7, { align: 'center' });
  y += 16;

  // Meta grid
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  const leftMeta = [
    `Target Class: ${q.className} (${q.boardingStatus})`,
    `Academic Period: ${q.term}, ${q.academicYear}`,
    q.prospectiveStudentName ? `Prospective Student: ${q.prospectiveStudentName}` : null,
    q.prospectiveParentName ? `Prospective Parent: ${q.prospectiveParentName}` : null,
  ].filter(Boolean) as string[];

  const rightMeta = [
    `Quote Ref: ${q.quoteReference}`,
    `Issued Date: ${q.issuedDateIso}`,
    `Valid Until: ${q.validUntilIso}`,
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

  const drawTableHeader = (title: string) => {
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, pageW - margin * 2, 7.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(title, margin + 2, y + 5);
    doc.text('Pricing Basis', margin + 102, y + 5);
    doc.text('Amount (GHS)', pageW - margin - 2, y + 5, { align: 'right' });
    y += 9;
  };

  const drawLines = (lines: ProformaQuoteLine[]) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    for (const l of lines) {
      if (y > 255) {
        doc.addPage();
        y = 18;
      }
      doc.text(l.label, margin + 2, y);
      doc.setTextColor(100, 116, 139);
      doc.text(l.pricingBasis, margin + 102, y);
      doc.setTextColor(15, 23, 42);
      doc.text(l.amount.toFixed(2), pageW - margin - 2, y, { align: 'right' });
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + 2, pageW - margin, y + 2);
      y += 6.5;
    }
  };

  if (q.compulsoryLines.length > 0) {
    drawTableHeader('A. Compulsory Term Fees');
    drawLines(q.compulsoryLines);
    doc.setFont('helvetica', 'bold');
    doc.text('Compulsory Subtotal', margin + 102, y + 1);
    doc.text(`GHS ${q.compulsorySubtotal.toFixed(2)}`, pageW - margin - 2, y + 1, { align: 'right' });
    y += 8;
  }

  if (q.optionalLines.length > 0) {
    drawTableHeader('B. New Admission & Optional Items');
    drawLines(q.optionalLines);
    doc.setFont('helvetica', 'bold');
    doc.text('Optional / Admission Subtotal', margin + 102, y + 1);
    doc.text(`GHS ${q.optionalSubtotal.toFixed(2)}`, pageW - margin - 2, y + 1, { align: 'right' });
    y += 8;
  }

  // Grand Total Box
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(16, 185, 129);
  doc.roundedRect(margin, y, pageW - margin * 2, 12, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(6, 78, 59);
  doc.text('TOTAL QUOTED AMOUNT', margin + 4, y + 7.5);
  doc.text(`GHS ${q.grandTotal.toFixed(2)}`, pageW - margin - 4, y + 7.5, { align: 'right' });
  y += 18;

  // Payment & Billing Enquiries Contact
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(`Billing & Admission Enquiries (${q.contactDisplay.label})`, margin, y);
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
    const wrapped = doc.splitTextToSize(`Payment Information: ${q.school.paymentInstructions}`, pageW - margin * 2);
    doc.text(wrapped, margin, y);
    y += wrapped.length * 4 + 3;
  }

  // Non-posting disclaimer footer
  y = Math.max(y + 4, 268);
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, y, pageW - margin, y);
  y += 4.5;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  const discLines = doc.splitTextToSize(q.disclaimer, pageW - margin * 2);
  doc.text(discLines, margin, y);

  return doc;
}
