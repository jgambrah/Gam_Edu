import { describe, it, expect } from 'vitest';
import type { FeeScheduleEntry } from '@/lib/billing-engine';
import {
  buildProformaFeeQuote,
  canGenerateProformaQuote,
  formatProformaWhatsAppText,
  generateProformaQuotePdf,
} from '@/lib/proforma-fee-quote';

const SAMPLE_SCHEDULES: FeeScheduleEntry[] = [
  {
    id: 'sched-tuition-v2',
    schoolId: 'school-1',
    feeType: 'Tuition Fee',
    label: 'Second Term Tuition',
    academicYear: '2026-2027',
    term: 'Second Term',
    termId: '2026-2027__second_term',
    version: 2,
    status: 'Approved',
    compulsory: true,
    defaultAmount: 450,
    classAmounts: { 'cls-kg1': 500, 'cls-kg2': 500 },
  },
  {
    id: 'sched-ict-v1',
    schoolId: 'school-1',
    feeType: 'ICT Fee',
    label: 'ICT & Practical Lab',
    academicYear: '2026-2027',
    term: 'Second Term',
    termId: '2026-2027__second_term',
    version: 1,
    status: 'Approved',
    compulsory: true,
    defaultAmount: 80,
  },
  {
    id: 'sched-draft',
    schoolId: 'school-1',
    feeType: 'PTA Levy',
    label: 'Unapproved Draft PTA',
    academicYear: '2026-2027',
    term: 'Second Term',
    termId: '2026-2027__second_term',
    version: 1,
    status: 'Draft',
    compulsory: true,
    defaultAmount: 120,
  },
  {
    id: 'sched-superseded',
    schoolId: 'school-1',
    feeType: 'Tuition Fee',
    label: 'Old Superseded Tuition',
    academicYear: '2026-2027',
    term: 'Second Term',
    termId: '2026-2027__second_term',
    version: 1,
    status: 'Superseded',
    compulsory: true,
    defaultAmount: 300,
  },
];

describe('Prospective Parent Fee Quotation (Proforma Bill)', () => {
  it('allows Accountant, Director, and Administrator roles and denies non-authorised roles', () => {
    expect(canGenerateProformaQuote('Accountant')).toBe(true);
    expect(canGenerateProformaQuote('Director')).toBe(true);
    expect(canGenerateProformaQuote('Administrator')).toBe(true);
    expect(canGenerateProformaQuote('Admin')).toBe(true);
    expect(canGenerateProformaQuote('Bursar')).toBe(true);

    expect(canGenerateProformaQuote('Teacher')).toBe(false);
    expect(canGenerateProformaQuote('Parent')).toBe(false);
    expect(canGenerateProformaQuote('Student')).toBe(false);
    expect(canGenerateProformaQuote('Secretary')).toBe(false);
    expect(canGenerateProformaQuote('')).toBe(false);
    expect(canGenerateProformaQuote(null)).toBe(false);
  });

  it('resolves class-specific Approved schedule rates (KG 1 = GH₵500, BS 4 = GH₵450) and ignores Draft/Superseded schedules', () => {
    const kg1Quote = buildProformaFeeQuote({
      school: {
        name: 'Sunnyside Academy',
        phone: '0302000000',
        billingContactLabel: 'Accounts Office',
        billingContactPhone: '0244111222',
        billingOfficeHours: 'Mon–Fri, 8:00 AM – 4:00 PM',
      },
      academicYear: '2026-2027',
      term: 'Second Term',
      classId: 'cls-kg1',
      className: 'KG 1',
      schedules: SAMPLE_SCHEDULES,
      extras: [
        { id: 'ex-1', label: 'Admission Form & Registration', amount: 150, category: 'admission' },
        { id: 'ex-2', label: 'School Uniform Set', amount: 220, category: 'admission' },
      ],
      prospectiveParentName: 'Mrs. Akosua Mensah',
      prospectiveStudentName: 'Kofi Mensah',
      issuedDateIso: '2026-12-13',
      validDays: 14,
    });

    expect(kg1Quote.isNonPostingProforma).toBe(true);
    expect(kg1Quote.compulsoryLines).toHaveLength(2); // Draft & Superseded excluded
    expect(kg1Quote.compulsoryLines[0].amount).toBe(500); // KG 1 class-specific rate
    expect(kg1Quote.compulsorySubtotal).toBe(580); // 500 + 80
    expect(kg1Quote.optionalSubtotal).toBe(370); // 150 + 220
    expect(kg1Quote.grandTotal).toBe(950);
    expect(kg1Quote.validUntilIso).toBe('2026-12-27');
    expect(kg1Quote.contactDisplay.label).toBe('Accounts Office');
    expect(kg1Quote.contactDisplay.phone).toBe('0244111222');

    // BS 4 falls back to default rate (GH₵450)
    const bs4Quote = buildProformaFeeQuote({
      school: { name: 'Sunnyside Academy', phone: '0302000000' },
      academicYear: '2026-2027',
      term: 'Second Term',
      classId: 'cls-bs4',
      className: 'BS 4',
      schedules: SAMPLE_SCHEDULES,
      issuedDateIso: '2026-12-13',
    });
    expect(bs4Quote.compulsoryLines[0].amount).toBe(450);
    expect(bs4Quote.grandTotal).toBe(530);
    expect(bs4Quote.contactDisplay.label).toBe('School Office');
    expect(bs4Quote.contactDisplay.phone).toBe('0302000000');
  });

  it('formats clean WhatsApp text and generates a valid branded A4 PDF', () => {
    const quote = buildProformaFeeQuote({
      school: {
        name: 'Andylyn School',
        billingContactLabel: 'Accounts Desk',
        billingContactPhone: '0244999888',
        paymentInstructions: 'Pay at Accounts Office or via Mobile Money prompt.',
      },
      academicYear: '2026-2027',
      term: 'Second Term',
      classId: 'cls-kg1',
      className: 'KG 1',
      schedules: SAMPLE_SCHEDULES,
      issuedDateIso: '2026-12-13',
    });

    const wa = formatProformaWhatsAppText(quote);
    expect(wa).toContain('ANDYLYN SCHOOL');
    expect(wa).toContain('KG 1');
    expect(wa).toContain('GH₵580.00');
    expect(wa).toContain('0244999888');
    expect(wa).toContain('not a posted student bill');

    const pdf = generateProformaQuotePdf(quote);
    const out = pdf.output('datauristring');
    expect(out.startsWith('data:application/pdf')).toBe(true);
    expect(out.length).toBeGreaterThan(1500);
  });
});
