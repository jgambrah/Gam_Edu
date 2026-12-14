/**
 * Comprehensive verification of New Admission Fee Settings, Charge Frequencies,
 * Sunnyside KG 2 Acceptance Arithmetic (§11), Professional Branded A4 PDF (§10),
 * and Normal Student Billing Backward Compatibility (§14).
 */
import { describe, it, expect } from 'vitest';
import {
  ADMISSION_ITEM_CATALOGUE,
  CHARGE_FREQUENCY_OPTIONS,
  resolveEffectiveChargeFrequency,
} from '@/lib/admission-fee-config';
import {
  buildProformaFeeQuote,
  formatProformaWhatsAppText,
  generateProformaQuotePdf,
  PROFORMA_TITLE,
  type ProformaScheduleEntry,
} from '@/lib/proforma-fee-quote';
import { resolveScheduledFeeAmount } from '@/lib/billing-engine';

const KG2 = 'bxsAgJOKsuc2GXGYttIO';

const makeSched = (
  o: Partial<ProformaScheduleEntry> & { id: string; feeType: string; label: string; defaultAmount: number; compulsory: boolean },
): ProformaScheduleEntry => ({
  schoolId: 'syn-sunnyside',
  academicYear: '2026-2027',
  term: 'Second Term',
  termId: '2026-2027_T2',
  version: 1,
  status: 'Approved',
  effectiveDate: '2027-01-11',
  ...o,
});

describe('Admission item catalogue & charge frequency rules', () => {
  it('provides all 16 reusable admission items, inactive by default with zero default monetary amounts', () => {
    expect(ADMISSION_ITEM_CATALOGUE.length).toBe(16);
    expect(CHARGE_FREQUENCY_OPTIONS.map((o) => o.value)).toEqual([
      'every_term',
      'admission_only',
      'once_per_year',
      'selected_period',
      'daily_usage',
      'as_required',
    ]);
    for (const item of ADMISSION_ITEM_CATALOGUE) {
      expect((item as any).defaultAmount).toBeUndefined();
      expect((item as any).amount).toBeUndefined();
    }
  });

  it('gives explicit approved chargeFrequency precedence over name-based recognition while preserving legacy fallback', () => {
    // Legacy schedule without chargeFrequency: Maintenance stays every_term, Admission falls back to admission_only
    expect(resolveEffectiveChargeFrequency({ feeType: 'Maintenance Fees', label: 'Maintenance Fees' })).toBe('every_term');
    expect(resolveEffectiveChargeFrequency({ feeType: 'Admission Fees', label: 'Admission Fees' })).toBe('admission_only');
    expect(resolveEffectiveChargeFrequency({ feeType: 'School Uniforms', label: 'School Uniforms' })).toBe('every_term');

    // Explicit chargeFrequency overrides everything
    expect(resolveEffectiveChargeFrequency({ feeType: 'Maintenance Fees', chargeFrequency: 'admission_only' })).toBe('admission_only');
    expect(resolveEffectiveChargeFrequency({ feeType: 'Maintenance Fees', chargeFrequency: 'once_per_year' })).toBe('once_per_year');
    expect(resolveEffectiveChargeFrequency({ feeType: 'Admission Fees', chargeFrequency: 'every_term' })).toBe('every_term');
  });
});

describe('Sunnyside KG 2 Day Student acceptance scenario (§11) & multi-school policies', () => {
  const sunnysideKg2Schedules: ProformaScheduleEntry[] = [
    makeSched({ id: 'tuition', feeType: 'Tuition Fee', label: 'Tuition Fees', defaultAmount: 450, classAmounts: { [KG2]: 500 }, compulsory: true, chargeFrequency: 'every_term', displayOrder: 1 }),
    makeSched({ id: 'exam', feeType: 'Examination Fees', label: 'Examination Fees', defaultAmount: 40, classAmounts: { [KG2]: 30 }, compulsory: true, chargeFrequency: 'every_term', displayOrder: 2 }),
    makeSched({ id: 'ict', feeType: 'ICT Lab', label: 'ICT Lab Fees', defaultAmount: 70, classAmounts: { [KG2]: 50 }, compulsory: true, chargeFrequency: 'every_term', displayOrder: 3 }),
    makeSched({ id: 'adm', feeType: 'Admission Fees', label: 'Admission Fees', defaultAmount: 50, compulsory: true, chargeFrequency: 'admission_only', displayOrder: 1 }),
    makeSched({ id: 'maint', feeType: 'Maintenance Fees', label: 'Maintenance Fees', defaultAmount: 50, compulsory: true, chargeFrequency: 'admission_only', displayOrder: 2 }),
  ];

  it('Sunnyside KG 2: GHS 580 recurring, GHS 100 admission-only, GHS 680 initial fixed, daily rates excluded, zero duplicates', () => {
    const q = buildProformaFeeQuote({
      school: {
        name: 'Sunny Side Academy',
        motto: 'Excellence in Learning',
        address: 'Kasoa, Central Region',
        phone: '0248568988',
        primaryColor: '#1e3a8a',
        secondaryColor: '#f59e0b',
      },
      academicYear: '2026-2027',
      term: 'Second Term',
      classId: KG2,
      className: 'KG 2',
      boardingStatus: 'Day',
      schedules: sunnysideKg2Schedules,
      dailyRates: [
        { id: 'daily-canteen', label: 'Daily Canteen / Feeding', serviceKey: 'canteen', dailyRateGhs: 7 },
        { id: 'daily-transport', label: 'Daily School Bus / Transport', serviceKey: 'transport', dailyRateGhs: 7 },
      ],
      issuedDateIso: '2026-12-14',
      targetTermStartIso: '2027-01-11',
    });

    expect(q.recurringCompulsoryLines.map((l) => [l.label, l.amount])).toEqual([
      ['Tuition Fees', 500],
      ['Examination Fees', 30],
      ['ICT Lab Fees', 50],
    ]);
    expect(q.oneTimeAdmissionLines.map((l) => [l.label, l.amount])).toEqual([
      ['Admission Fees', 50],
      ['Maintenance Fees', 50],
    ]);
    // Maintenance appears ONCE under One-Time, NEVER under Recurring
    expect(q.recurringCompulsoryLines.some((l) => /maintenance/i.test(l.label))).toBe(false);
    expect(q.recurringCompulsorySubtotal).toBe(580);
    expect(q.recurringTermSubtotal).toBe(580);
    expect(q.oneTimeAdmissionSubtotal).toBe(100);
    expect(q.fixedInitialAdmissionCost).toBe(680);
    expect(q.grandTotal).toBe(680);
    expect(q.dailyRateLines.map((d) => [d.label, d.dailyRateGhs])).toEqual([
      ['Daily Canteen / Feeding', 7],
      ['Daily School Bus / Transport', 7],
    ]);
    expect(q.combinedEstimatedExpenditure).toBeNull();

    // Parent-friendly WhatsApp output omits internal pricing basis labels & uses consecutive A, B, C lettering
    const wa = formatProformaWhatsAppText(q);
    expect(wa).toContain(PROFORMA_TITLE);
    expect(wa).toContain('*A. Recurring Term Fees:*');
    expect(wa).toContain('*B. One-Time Admission Charges:*');
    expect(wa).toContain('*C. Daily / Usage-Based Charges (Not in Fixed Total):*');
    expect(wa).toContain('GH₵580.00');
    expect(wa).toContain('GH₵100.00');
    expect(wa).toContain('GH₵680.00');
    expect(wa).not.toContain('Default Rate');
    expect(wa).not.toContain('Class Rate — KG 2');

    // Real uncompressed PDF inspection: clean GHS notation (no broken cedi glyph), no internal labels
    const pdf = generateProformaQuotePdf(q, { compress: false });
    const rawPdf = pdf.output('datauristring');
    const decoded = Buffer.from(rawPdf.split(',')[1], 'base64').toString('latin1');
    expect(decoded).toContain('ADMISSION FEE QUOTATION');
    expect(decoded).toContain('GHS 580.00');
    expect(decoded).toContain('GHS 100.00');
    expect(decoded).toContain('GHS 680.00');
    expect(decoded).toContain('A. Recurring Term Fees');
    expect(decoded).toContain('B. One-Time Admission Charges');
    expect(decoded).toContain('C. Daily / Usage-Based Charges');
    expect(decoded).not.toContain('Default Rate');
    expect(decoded).not.toContain('Class Rate');
    expect(decoded).not.toContain('₵');
  });

  it('Another school can classify Maintenance as Every Term (GHS 630 recurring) and an Annual Levy separately', () => {
    const otherSchoolSchedules: ProformaScheduleEntry[] = [
      ...sunnysideKg2Schedules.map((s) => (s.id === 'maint' ? { ...s, chargeFrequency: 'every_term' as const } : s)),
      makeSched({ id: 'annual-dev', feeType: 'Development Levy', label: 'Annual Development Levy', defaultAmount: 150, compulsory: true, chargeFrequency: 'once_per_year' }),
    ];
    const q = buildProformaFeeQuote({
      school: { name: 'Other Academy' },
      academicYear: '2026-2027',
      term: 'Second Term',
      classId: KG2,
      className: 'KG 2',
      schedules: otherSchoolSchedules,
      issuedDateIso: '2026-12-14',
    });
    expect(q.recurringCompulsorySubtotal).toBe(630);
    expect(q.oneTimeAdmissionSubtotal).toBe(50);
    expect(q.annualSpecialSubtotal).toBe(150);
    expect(q.fixedInitialAdmissionCost).toBe(830);
    expect(q.recurringTermSubtotal).toBe(630); // excludes admission-only AND annual
  });

  it('supports section-specific uniform rates, Boarding-only starter kits, and explicit zero vs missing rates', () => {
    const schedules: ProformaScheduleEntry[] = [
      makeSched({ id: 'tuition', feeType: 'Tuition Fee', label: 'Tuition', defaultAmount: 400, compulsory: true }),
      makeSched({
        id: 'uniform', feeType: 'School Uniforms', label: 'School Uniforms', defaultAmount: 0,
        sectionAmounts: { 'Early Years': 120, Primary: 150, JHS: 180 }, compulsory: true, chargeFrequency: 'admission_only',
      }),
      makeSched({
        id: 'bkit', feeType: 'Boarding Starter Kits', label: 'Boarding Starter Kits', defaultAmount: 0,
        categoryAmounts: { Boarding: 250 }, compulsory: true, chargeFrequency: 'admission_only',
      }),
      makeSched({
        id: 'free-id', feeType: 'Identification Cards', label: 'Student ID Card (Free)', defaultAmount: 0,
        compulsory: true, chargeFrequency: 'admission_only', explicitZeroAllowed: true,
      }),
      makeSched({
        id: 'unconf', feeType: 'Medical Screening', label: 'Medical Screening', defaultAmount: 0,
        compulsory: true, chargeFrequency: 'admission_only',
      }),
    ];

    const dayQ = buildProformaFeeQuote({
      school: { name: 'Section School' },
      academicYear: '2026-2027',
      term: 'Second Term',
      classId: 'p1',
      className: 'Primary 1',
      section: 'Primary',
      boardingStatus: 'Day',
      schedules,
      issuedDateIso: '2026-12-14',
    });
    // Day excludes Boarding Starter Kits cleanly; includes Primary uniform (150) & explicit zero ID card (0); flags Medical Screening
    expect(dayQ.oneTimeAdmissionLines.map((l) => [l.label, l.amount])).toEqual([
      ['School Uniforms', 150],
      ['Student ID Card (Free)', 0],
    ]);
    expect(dayQ.unconfiguredItems.map((u) => u.scheduleId)).toEqual(['unconf']);
    expect(dayQ.scheduleOptions.find((o) => o.id === 'bkit')).toBeUndefined();

    const boarderQ = buildProformaFeeQuote({
      school: { name: 'Section School' },
      academicYear: '2026-2027',
      term: 'Second Term',
      classId: 'jhs1',
      className: 'JHS 1',
      section: 'JHS',
      boardingStatus: 'Boarding',
      schedules,
      issuedDateIso: '2026-12-14',
    });
    expect(boarderQ.oneTimeAdmissionLines.map((l) => [l.label, l.amount])).toEqual([
      ['School Uniforms', 180],
      ['Boarding Starter Kits', 250],
      ['Student ID Card (Free)', 0],
    ]);
  });

  it('generates clean multi-page PDF with page numbers for long quotations', () => {
    const manySchedules: ProformaScheduleEntry[] = Array.from({ length: 28 }, (_, i) =>
      makeSched({
        id: `s-${i}`,
        feeType: `Custom Fee ${i + 1}`,
        label: `Custom Admission Item ${i + 1} with Extended Description`,
        defaultAmount: 25 + i,
        compulsory: true,
        chargeFrequency: i < 14 ? 'every_term' : 'admission_only',
      }),
    );
    const q = buildProformaFeeQuote({
      school: { name: 'Multi-Page Academy' }, // no branding -> graceful fallback
      academicYear: '2026-2027',
      term: 'Second Term',
      classId: KG2,
      className: 'KG 2',
      schedules: manySchedules,
      issuedDateIso: '2026-12-14',
    });
    const pdf = generateProformaQuotePdf(q, { compress: false });
    const pages = pdf.getNumberOfPages();
    expect(pages).toBeGreaterThan(1);
    const decoded = Buffer.from(pdf.output('datauristring').split(',')[1], 'base64').toString('latin1');
    expect(decoded).toContain(`Page 1 of ${pages}`);
    expect(decoded).toContain(`Page ${pages} of ${pages}`);
    expect(decoded).toContain('continued');
  });

  it('Backward compatibility (§14): normal student billing resolution is 100% unchanged by chargeFrequency', () => {
    const legacy = makeSched({ id: 'm1', feeType: 'Maintenance Fees', label: 'Maintenance Fees', defaultAmount: 50, compulsory: true });
    const withFreq = { ...legacy, chargeFrequency: 'admission_only' as const };
    const r1 = resolveScheduledFeeAmount({ schedule: legacy, student: { classId: KG2, className: 'KG 2', boardingStatus: 'Day' } });
    const r2 = resolveScheduledFeeAmount({ schedule: withFreq, student: { classId: KG2, className: 'KG 2', boardingStatus: 'Day' } });
    expect(r2).toEqual(r1);
  });
});
