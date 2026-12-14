/**
 * Prospective Parent Bill refinement: configured fees resolve by class / category / period, unconfigured items are
 * never quoted as zero, manual items are labelled and de-duplicated, and every output agrees. Synthetic data only.
 */
import { describe, it, expect, vi } from 'vitest';

const pdfText: string[] = [];
vi.mock('jspdf', () => ({
  default: class FakeJsPdf {
    internal = { pageSize: { getWidth: () => 210, getHeight: () => 297 } };
    setFont() {} setFontSize() {} setTextColor() {} setFillColor() {} setDrawColor() {}
    roundedRect() {} rect() {} line() {} addPage() {}
    splitTextToSize(s: string) { return [s]; }
    text(s: any) { pdfText.push(Array.isArray(s) ? s.join(' ') : String(s)); }
  },
}));

import {
  buildProformaFeeQuote,
  deriveTargetTermStartIso,
  formatProformaWhatsAppText,
  generateProformaQuotePdf,
  type ProformaAcademicCalendar,
  type ProformaScheduleEntry,
} from '@/lib/proforma-fee-quote';

const base = { schoolId: 's1', academicYear: '2026-2027', term: 'First Term', termId: '2026-2027__first_term', version: 1, status: 'Approved' as const };
const S = (o: Partial<ProformaScheduleEntry> & { id: string; feeType: string; label: string; defaultAmount: number; compulsory: boolean }): ProformaScheduleEntry => ({ ...base, ...o });

const schedules: ProformaScheduleEntry[] = [
  S({ id: 'tuition', feeType: 'Tuition Fee', label: 'Tuition', defaultAmount: 450, compulsory: true, classAmounts: { kg1: 500, b1: 600 } }),
  S({ id: 'ict', feeType: 'ICT Fee', label: 'ICT', defaultAmount: 100, compulsory: true }),
  S({ id: 'adm', feeType: 'Admission Fee', label: 'Admission Fee', defaultAmount: 120, compulsory: true, frequency: 'one_time' }),
  S({ id: 'board', feeType: 'Boarding Fee', label: 'Boarding', defaultAmount: 0, compulsory: false, categoryAmounts: { Boarding: 800, Day: 0 } }),
  S({ id: 'trip', feeType: 'Excursion', label: 'Excursion', defaultAmount: 50, compulsory: false }),
  S({ id: 'pe', feeType: 'PE Kit', label: 'PE Kit', defaultAmount: 0, compulsory: false }),
  S({ id: 'lib', feeType: 'Library Fee', label: 'Library', defaultAmount: 0, compulsory: true, classAmounts: { b1: 40 } }),
  // second term + other year rates for period-change checks
  S({ id: 'tuition-t2', feeType: 'Tuition Fee', label: 'Tuition', term: 'Second Term', defaultAmount: 520, compulsory: true }),
  S({ id: 'tuition-y2', feeType: 'Tuition Fee', label: 'Tuition', academicYear: '2027-2028', defaultAmount: 700, compulsory: true }),
  S({ id: 'draft', feeType: 'Draft Fee', label: 'Draft', defaultAmount: 999, compulsory: true, status: 'Draft' as any }),
];
const school = { name: 'Test Academy' };
const q = (o: Partial<Parameters<typeof buildProformaFeeQuote>[0]> = {}) =>
  buildProformaFeeQuote({ school, academicYear: '2026-2027', term: 'First Term', classId: 'kg1', className: 'KG 1', schedules, boardingStatus: 'Day', issuedDateIso: '2026-12-14', ...o });
const amountOf = (quote: ReturnType<typeof q>, id: string) =>
  [...quote.recurringCompulsoryLines, ...quote.oneTimeAdmissionLines, ...quote.optionalServiceLines].find((l) => l.id === id)?.amount;

describe('configured fee retrieval by class / category / period', () => {
  it('1+2: two classes get their own tuition; the class rate beats the general default (illustrative figures)', () => {
    expect(amountOf(q({ classId: 'kg1', className: 'KG 1' }), 'tuition')).toBe(500);
    expect(amountOf(q({ classId: 'b1', className: 'Basic 1' }), 'tuition')).toBe(600);
    expect(amountOf(q({ classId: 'n1', className: 'Nursery 1' }), 'tuition')).toBe(450);
  });
  it('3: compulsory fees are included automatically, with the right buckets and exact subtotals', () => {
    const r = q();
    expect(r.recurringCompulsoryLines.map((l) => l.id).sort()).toEqual(['ict', 'tuition']);
    expect(r.oneTimeAdmissionLines.map((l) => l.id)).toEqual(['adm']);
    expect(r.recurringCompulsorySubtotal).toBe(600);
    expect(r.oneTimeAdmissionSubtotal).toBe(120);
    expect(r.fixedInitialAdmissionCost).toBe(720);
    expect(r.recurringCompulsoryLines.every((l) => l.source === 'fees_settings')).toBe(true);
  });
  it('4: optional configured fees are selectable and priced from Fees Settings', () => {
    expect(amountOf(q(), 'trip')).toBeUndefined();
    const r = q({ selectedOptionalScheduleIds: ['trip'] });
    expect(amountOf(r, 'trip')).toBe(50);
    expect(r.fixedInitialAdmissionCost).toBe(770);
  });
  it('5+6: Day excludes Boarding fee; Boarding gets the Boarding rate', () => {
    const day = q({ selectedOptionalScheduleIds: ['board'] });
    expect(amountOf(day, 'board')).toBeUndefined();
    expect(day.scheduleOptions.find((o) => o.id === 'board')).toBeUndefined();
    const boarder = q({ boardingStatus: 'Boarding' });
    expect(amountOf(boarder, 'board')).toBe(800);
    expect(boarder.recurringCompulsoryLines.find((l) => l.id === 'board')?.compulsory).toBe(true);
    expect(boarder.recurringCompulsorySubtotal).toBe(1400);
  });
  it('8: a fee item with no rate for this class is "Rate Not Configured" - never quoted as GH₵0.00', () => {
    const r = q(); // Library compulsory with a rate only for Basic 1
    expect(amountOf(r, 'lib')).toBeUndefined();
    expect(r.unconfiguredItems.map((u) => u.scheduleId)).toEqual(['lib']);
    expect(r.scheduleOptions.find((o) => o.id === 'lib')?.status).toBe('not_configured');
    expect(r.scheduleOptions.find((o) => o.id === 'lib')?.amount).toBeNull();
    expect(q({ classId: 'b1', className: 'Basic 1' }).unconfiguredItems).toEqual([]);
    const opt = q({ selectedOptionalScheduleIds: ['pe'] });
    expect(opt.unconfiguredItems.map((u) => u.scheduleId)).toContain('pe');
    expect(opt.optionalServiceLines.find((l) => l.id === 'pe')).toBeUndefined();
  });
  it('9: changing class refreshes every configured figure (no stale figures)', () => {
    const kg = q({ classId: 'kg1', className: 'KG 1' });
    const b1 = q({ classId: 'b1', className: 'Basic 1' });
    expect(kg.recurringCompulsorySubtotal).toBe(600);
    expect(b1.recurringCompulsorySubtotal).toBe(740); // 600 tuition + 100 ICT + 40 library
  });
  it('10: changing term or year refreshes applicable rates and ignores Draft schedules', () => {
    expect(amountOf(q({ term: 'Second Term' }), 'tuition-t2')).toBe(520);
    expect(amountOf(q({ term: 'Second Term' }), 'tuition')).toBeUndefined();
    expect(amountOf(q({ academicYear: '2027-2028' }), 'tuition-y2')).toBe(700);
    expect(q().scheduleOptions.find((o) => o.id === 'draft')).toBeUndefined();
  });
  it('12: conflicting configured rates are reported explicitly and block output, not silently picked', () => {
    const conflicting = [S({ id: 'c', feeType: 'Tuition Fee', label: 'Tuition', defaultAmount: 0, compulsory: true, classAmounts: { kg1: 500 }, categoryAmounts: { Boarding: 700 } })];
    const r = q({ schedules: conflicting, boardingStatus: 'Boarding' });
    expect(r.hasBlockingConflicts).toBe(true);
    expect(r.conflicts[0].reason).toMatch(/Overlapping/);
    expect(r.scheduleOptions[0].status).toBe('conflict');
    expect(r.recurringCompulsoryLines).toHaveLength(0);
  });
  it('12b: duplicate approved schedules for the same fee family are a blocking conflict', () => {
    const dup = [...schedules, S({ id: 'tuition2', feeType: 'Tuition Fee', label: 'Tuition v2', defaultAmount: 460, compulsory: true, version: 2 })];
    expect(q({ schedules: dup }).hasBlockingConflicts).toBe(true);
  });
});

describe('manually added items', () => {
  it('7: an admission item, with quantity x unit, is labelled Manually Added and totals exactly', () => {
    const r = q({ extras: [{ id: 'e1', label: 'Uniform', category: 'admission', amount: 0, unitAmount: 85.5, quantity: 2 }] });
    const line = r.oneTimeAdmissionLines.find((l) => l.id === 'e1')!;
    expect(line.source).toBe('manual');
    expect(line.amount).toBe(171);
    expect(r.oneTimeAdmissionSubtotal).toBe(291);
    expect(r.fixedInitialAdmissionCost).toBe(891);
  });
  it('manual recurring and optional items land in the right sections; configured rates are not overridden', () => {
    const r = q({
      extras: [
        { id: 'r1', label: 'Robotics Club', category: 'recurring', amount: 75 },
        { id: 'o1', label: 'School Bag', category: 'optional', amount: 60 },
      ],
    });
    expect(r.recurringCompulsoryLines.find((l) => l.id === 'r1')?.amount).toBe(75);
    expect(r.optionalServiceLines.find((l) => l.id === 'o1')?.source).toBe('manual');
    expect(amountOf(r, 'tuition')).toBe(500);
    expect(r.fixedInitialAdmissionCost).toBe(855);
  });
  it('11: a manual item that duplicates an included fee (or another manual item) is left out and reported', () => {
    const r = q({
      extras: [
        { id: 'd1', label: 'Tuition', category: 'optional', amount: 10 },
        { id: 'd2', label: 'school fees', category: 'optional', amount: 10 },
        { id: 'k1', label: 'Textbooks', category: 'optional', amount: 90 },
        { id: 'k2', label: 'textbooks', category: 'optional', amount: 90 },
      ],
    });
    expect(r.duplicateExtrasSkipped.map((d) => d.label).sort()).toEqual(['Tuition', 'school fees', 'textbooks'].sort());
    expect(r.optionalServiceLines.map((l) => l.label)).toEqual(['Textbooks']);
    expect(r.fixedInitialAdmissionCost).toBe(810);
  });
  it('an unconfigured fee can be added manually without being treated as a duplicate of the missing rate', () => {
    const r = q({ extras: [{ id: 'm1', label: 'PE Kit', category: 'optional', amount: 45 }] });
    expect(r.optionalServiceLines.map((l) => l.label)).toContain('PE Kit');
  });
});

describe('daily charges and output agreement', () => {
  const dailyRates = [{ id: 'daily-canteen', label: 'Daily Canteen / Feeding', serviceKey: 'canteen' as const, dailyRateGhs: 10 }];
  it('14: daily rates are never fixed liabilities; an estimate appears only when days are entered', () => {
    const none = q({ dailyRates });
    expect(none.fixedInitialAdmissionCost).toBe(720);
    expect(none.estimatedDailyChargesSubtotal).toBe(0);
    expect(none.combinedEstimatedExpenditure).toBeNull();
    const withDays = q({ dailyRates: [{ ...dailyRates[0], establishedTermDays: 60 }] });
    expect(withDays.estimatedDailyChargesSubtotal).toBe(600);
    expect(withDays.combinedEstimatedExpenditure).toBe(1320);
    expect(withDays.fixedInitialAdmissionCost).toBe(720);
  });
  it('a manual daily item is a rate (no days) or an estimate (days), and stays out of the fixed total', () => {
    const rate = q({ extras: [{ id: 'bus', label: 'Bus Ride', category: 'daily', amount: 0, unitAmount: 8 }] });
    expect(rate.dailyRateLines[0]).toMatchObject({ label: 'Bus Ride', source: 'manual', estimatedTermTotalGhs: null });
    expect(rate.fixedInitialAdmissionCost).toBe(720);
    const est = q({ extras: [{ id: 'bus', label: 'Bus Ride', category: 'daily', amount: 0, unitAmount: 8, quantity: 50 }] });
    expect(est.dailyRateLines[0].estimatedTermTotalGhs).toBe(400);
    expect(est.combinedEstimatedExpenditure).toBe(1120);
  });
  it('15: preview data, PDF and WhatsApp carry exactly the same lines and totals', () => {
    pdfText.length = 0;
    const r = q({
      selectedOptionalScheduleIds: ['trip'],
      extras: [{ id: 'e1', label: 'Uniform', category: 'admission', amount: 0, unitAmount: 85.5, quantity: 2 }],
      dailyRates: [{ ...dailyRates[0], establishedTermDays: 60 }],
    });
    const wa = formatProformaWhatsAppText(r);
    generateProformaQuotePdf(r);
    const pdf = pdfText.join('\n');
    const cedi = (n: number) => `GH₵${n.toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    for (const l of [...r.recurringCompulsoryLines, ...r.oneTimeAdmissionLines, ...r.optionalServiceLines]) {
      expect(wa).toContain(l.label);
      expect(wa).toContain(cedi(l.amount));
      expect(pdf).toContain(l.label);
      expect(pdf).toContain(l.amount.toFixed(2));
    }
    expect(wa).toContain(cedi(r.fixedInitialAdmissionCost));
    expect(pdf).toContain(r.fixedInitialAdmissionCost.toFixed(2));
    expect(wa).toContain(cedi(r.combinedEstimatedExpenditure!));
    expect(pdf).toContain(r.combinedEstimatedExpenditure!.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    const sumP = [...r.recurringCompulsoryLines, ...r.oneTimeAdmissionLines, ...r.optionalServiceLines].reduce((a, l) => a + Math.round(l.amount * 100), 0);
    expect(sumP).toBe(Math.round(r.fixedInitialAdmissionCost * 100));
    // the unconfigured Library item must not appear (it is not part of any total)
    expect(wa).not.toContain('Library');
    expect(pdf).not.toContain('Library');
  });
  it('16: the builder is pure: no database or network access', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch' as any).mockImplementation((() => { throw new Error('network'); }) as any);
    expect(() => q({ extras: [{ id: 'x', label: 'Bag', category: 'optional', amount: 5 }] })).not.toThrow();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});

describe('Sunnyside Academy sanitized configuration & Scenarios A-J + multi-school compatibility', () => {
  const KG1 = 'HoPWXL6GmvsC7NeLPYQw';
  const N1 = 'nursery-1';
  const BS1 = 'nrSUXJy5s6TGOX51LuJ9';
  const BS7 = 'bs-7';

  const sunnysideCalendar: ProformaAcademicCalendar = {
    currentAcademicYear: '2026-2027',
    currentTerm: 'First Term',
    termStartDate: '2026-09-07',
    termEndDate: '2026-12-18',
    nextTermDate: '2027-01-11',
    paymentDueDate: null,
  };

  // Exact sanitized reproduction of Sunnyside's schoolSettings/{schoolId}/feeSchedules
  const sunnysideSchedules: ProformaScheduleEntry[] = [
    {
      id: 't1-tuition', schoolId: 'syn-ss', feeType: 'Tuition Fee', label: 'Tuition Fees',
      academicYear: '2026-2027', term: 'First Term', termId: '2026-2027_T1', version: 1,
      compulsory: true, effectiveDate: '2027-01-11', defaultAmount: 450,
      classAmounts: { [KG1]: 500, [N1]: 500 }, status: 'Approved',
    },
    {
      id: 't2-tuition', schoolId: 'syn-ss', feeType: 'Tuition Fee', label: 'Tuition Fees',
      academicYear: '2026-2027', term: 'Second Term', termId: '2026-2027_T2', version: 1,
      compulsory: true, effectiveDate: '2027-01-11', defaultAmount: 450,
      classAmounts: { [KG1]: 500, [N1]: 500 }, status: 'Approved',
    },
    {
      id: 't2-exam', schoolId: 'syn-ss', feeType: 'Examination Fees', label: 'Examination Fees',
      academicYear: '2026-2027', term: 'Second Term', termId: '2026-2027_T2', version: 2,
      compulsory: true, effectiveDate: '2027-01-11', defaultAmount: 40,
      classAmounts: { [KG1]: 30, [N1]: 30, [BS7]: 50 }, status: 'Approved',
    },
    {
      id: 't2-ict', schoolId: 'syn-ss', feeType: 'ICT Lab', label: 'ICT Lab Fees',
      academicYear: '2026-2027', term: 'Second Term', termId: '2026-2027_T2', version: 1,
      compulsory: true, effectiveDate: '2027-01-11', defaultAmount: 70,
      classAmounts: { [KG1]: 50, [N1]: 50 }, status: 'Approved',
    },
    {
      id: 't2-maint', schoolId: 'syn-ss', feeType: 'Maintenance Fees', label: 'Maintenance Fees',
      academicYear: '2026-2027', term: 'Second Term', termId: '2026-2027_T2', version: 1,
      compulsory: true, effectiveDate: '2027-01-11', defaultAmount: 50,
      classAmounts: {}, status: 'Approved',
    },
    {
      id: 't2-adm', schoolId: 'syn-ss', feeType: 'Admission Fees', label: 'Admission Fees',
      academicYear: '2026-2027', term: 'Second Term', termId: '2026-2027_T2', version: 1,
      compulsory: true, effectiveDate: '2027-01-11', defaultAmount: 50,
      classAmounts: {}, status: 'Approved',
    },
    // Inactive schedules (must be excluded)
    {
      id: 't2-exam-old', schoolId: 'syn-ss', feeType: 'Examination fees', label: 'Old Exam',
      academicYear: '2026-2027', term: 'Second Term', termId: '2026-2027_T2', version: 1,
      compulsory: true, effectiveDate: '2027-01-11', defaultAmount: 40, status: 'Inactive' as any,
    },
  ];

  it('Scenario A & B: KG 1 Day Second Term 2026-2027 quoted on 14 Dec 2026 retrieves all 5 approved schedules (GH₵680.00) + daily rates', () => {
    const targetTermStartIso = deriveTargetTermStartIso(sunnysideCalendar, '2026-2027', 'Second Term');
    expect(targetTermStartIso).toBe('2027-01-11');

    const r = buildProformaFeeQuote({
      school: { name: 'Sunny Side Academy' },
      academicYear: '2026-2027',
      term: 'Second Term',
      classId: KG1,
      className: 'KG 1',
      boardingStatus: 'Day',
      schedules: sunnysideSchedules,
      dailyRates: [
        { id: 'daily-canteen', label: 'Daily Canteen / Feeding', serviceKey: 'canteen', dailyRateGhs: 7 },
        { id: 'daily-transport', label: 'Daily School Bus / Transport', serviceKey: 'transport', dailyRateGhs: 7 },
      ],
      issuedDateIso: '2026-12-14',
      targetTermStartIso,
    });

    expect(r.noApprovedSchedulesForPeriod).toBe(false);
    expect(r.scheduleDiagnostic).toBe('ok');
    expect(r.hasConfiguredTermFees).toBe(true);
    expect(r.recurringCompulsoryLines.map((l) => [l.label, l.amount])).toEqual([
      ['Tuition Fees', 500],
      ['Examination Fees', 30],
      ['ICT Lab Fees', 50],
      ['Maintenance Fees', 50],
    ]);
    expect(r.oneTimeAdmissionLines.map((l) => [l.label, l.amount])).toEqual([['Admission Fees', 50]]);
    expect(r.recurringCompulsorySubtotal).toBe(630);
    expect(r.oneTimeAdmissionSubtotal).toBe(50);
    expect(r.fixedInitialAdmissionCost).toBe(680);
    expect(r.dailyRateLines.map((d) => [d.label, d.dailyRateGhs])).toEqual([
      ['Daily Canteen / Feeding', 7],
      ['Daily School Bus / Transport', 7],
    ]);
  });

  it('Scenario C: payment due date independence — future, missing, or different due dates yield identical fee totals', () => {
    const runWithDue = (dueDateIso: string | null) =>
      buildProformaFeeQuote({
        school: { name: 'Sunny Side Academy' },
        academicYear: '2026-2027',
        term: 'Second Term',
        classId: KG1,
        className: 'KG 1',
        boardingStatus: 'Day',
        schedules: sunnysideSchedules.map((s) => ({ ...s, dueDate: dueDateIso })),
        issuedDateIso: '2026-12-14',
        targetTermStartIso: '2027-01-11',
        paymentDueDateIso: dueDateIso,
      });

    const qFuture = runWithDue('2027-02-15');
    const qNone = runWithDue(null);
    const qOther = runWithDue('2027-01-25');

    expect(qFuture.fixedInitialAdmissionCost).toBe(680);
    expect(qNone.fixedInitialAdmissionCost).toBe(680);
    expect(qOther.fixedInitialAdmissionCost).toBe(680);
    expect(qFuture.paymentDueDateIso).toBe('2027-02-15');
    expect(qNone.paymentDueDateIso).toBeNull();
    expect(formatProformaWhatsAppText(qFuture)).toContain('School fees payment due date: 2027-02-15.');
    expect(formatProformaWhatsAppText(qNone)).not.toContain('School fees payment due date');
  });

  it('Scenario D: Nursery 1, KG 1, BS 1, and BS 7 each receive their exact class-specific or default rates', () => {
    const forClass = (classId: string, className: string) =>
      buildProformaFeeQuote({
        school: { name: 'Sunny Side Academy' },
        academicYear: '2026-2027',
        term: 'Second Term',
        classId,
        className,
        boardingStatus: 'Day',
        schedules: sunnysideSchedules,
        issuedDateIso: '2026-12-14',
        targetTermStartIso: '2027-01-11',
      }).fixedInitialAdmissionCost;

    expect(forClass(N1, 'Nursery 1')).toBe(680);  // 500 + 30 + 50 + 50 + 50
    expect(forClass(KG1, 'KG 1')).toBe(680);      // 500 + 30 + 50 + 50 + 50
    expect(forClass(BS1, 'BS 1')).toBe(660);      // 450 + 40 + 70 + 50 + 50
    expect(forClass(BS7, 'BS 7')).toBe(670);      // 450 + 50 + 70 + 50 + 50
  });

  it('Scenario F & G & diagnostics: distinguishes awaiting approval, expired effectiveTo, no schedules, and term switch', () => {
    // Switching to First Term retrieves only First Term Tuition (GH₵500), zero Second Term leakage
    const t1 = buildProformaFeeQuote({
      school: { name: 'Sunny Side Academy' },
      academicYear: '2026-2027',
      term: 'First Term',
      classId: KG1,
      className: 'KG 1',
      schedules: sunnysideSchedules,
      issuedDateIso: '2026-12-14',
      targetTermStartIso: deriveTargetTermStartIso(sunnysideCalendar, '2026-2027', 'First Term'),
    });
    expect(t1.fixedInitialAdmissionCost).toBe(500);
    expect(t1.recurringCompulsoryLines.map((l) => l.id)).toEqual(['t1-tuition']);

    // Third Term with 2 Draft schedules -> awaiting_approval
    const t3Draft = buildProformaFeeQuote({
      school: { name: 'Sunny Side Academy' },
      academicYear: '2026-2027',
      term: 'Third Term',
      classId: KG1,
      className: 'KG 1',
      schedules: sunnysideSchedules,
      periodStatusCounts: { draft: 2, pending: 0, inactive: 0, superseded: 0 },
      issuedDateIso: '2026-12-14',
    });
    expect(t3Draft.scheduleDiagnostic).toBe('awaiting_approval');
    expect(t3Draft.scheduleDiagnosticMessage).toMatch(/awaiting approval/i);

    // Approved schedule whose effectiveTo already passed -> excluded_by_effective_date
    const expired = buildProformaFeeQuote({
      school: { name: 'Other School' },
      academicYear: '2026-2027',
      term: 'Second Term',
      classId: KG1,
      className: 'KG 1',
      schedules: [{ ...sunnysideSchedules[1], effectiveTo: '2026-11-30' }],
      issuedDateIso: '2026-12-14',
      targetTermStartIso: '2027-01-11',
    });
    expect(expired.scheduleDiagnostic).toBe('excluded_by_effective_date');
    expect(expired.scheduleDiagnosticMessage).toMatch(/effective date window/i);
  });
});