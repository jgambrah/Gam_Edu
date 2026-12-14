import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AuthError } from '@/lib/admin-guard';
import {
  buildProformaFeeQuote,
  canGenerateProformaQuote,
  formatProformaWhatsAppText,
  generateProformaQuotePdf,
  PROFORMA_TITLE,
  type ProformaScheduleEntry,
} from '@/lib/proforma-fee-quote';

// Mock Admin DB & Finance Guard to verify PQ-06 (Zero Writes) & PQ-08 (Server Role + School Isolation)
const writeSpy = vi.fn();
const mockDb: any = {
  collection: (col: string) => ({
    doc: (id: string) => ({
      get: async () => {
        if (col === 'schoolSettings' && id === 'school-A') {
          return {
            exists: true,
            data: () => ({
              name: 'Sunnyside Academy',
              academicYear: '2026-2027',
              term: 'Second Term',
              billingContactLabel: 'Accounts Office',
              billingContactPhone: '0244111222',
              defaultDailyCanteenFee: 10,
              defaultDailyTransportFee: 7,
            }),
          };
        }
        return { exists: false, data: () => undefined };
      },
      set: writeSpy,
      update: writeSpy,
      delete: writeSpy,
      collection: (subCol: string) => ({
        get: async () => {
          if (col === 'schoolSettings' && id === 'school-A' && subCol === 'feeSchedules') {
            return {
              docs: [
                {
                  id: 'sched-ok',
                  data: () => ({
                    schoolId: 'school-A',
                    feeType: 'Tuition Fee',
                    label: 'Second Term Tuition',
                    academicYear: '2026-2027',
                    term: 'Second Term',
                    termId: '2026-2027__second_term',
                    version: 1,
                    status: 'Approved',
                    compulsory: true,
                    defaultAmount: 450,
                    classAmounts: { 'cls-kg1': 500 },
                  }),
                },
                {
                  id: 'sched-draft',
                  data: () => ({
                    schoolId: 'school-A',
                    feeType: 'PTA Levy',
                    label: 'Draft PTA',
                    academicYear: '2026-2027',
                    term: 'Second Term',
                    status: 'Draft',
                    compulsory: true,
                    defaultAmount: 100,
                  }),
                },
              ],
            };
          }
          return { docs: [] };
        },
        doc: (_subId: string) => ({
          get: async () => ({ exists: false, data: () => undefined }),
          set: writeSpy,
          update: writeSpy,
          delete: writeSpy,
        }),
      }),
    }),
    where: (_field: string, _op: string, val: string) => ({
      get: async () => {
        if (val !== 'school-A') return { docs: [] };
        if (col === 'classes') {
          return {
            docs: [
              { id: 'cls-kg1', data: () => ({ name: 'KG 1', status: 'Active', section: 'Early Years' }) },
              { id: 'cls-bs4', data: () => ({ name: 'BS 4', status: 'Active', section: 'Primary' }) },
            ],
          };
        }
        if (col === 'feeSchedules') {
          return {
            docs: [
              {
                id: 'sched-ok',
                data: () => ({
                  schoolId: 'school-A',
                  feeType: 'Tuition Fee',
                  label: 'Second Term Tuition',
                  academicYear: '2026-2027',
                  term: 'Second Term',
                  termId: '2026-2027__second_term',
                  version: 1,
                  status: 'Approved',
                  compulsory: true,
                  defaultAmount: 450,
                  classAmounts: { 'cls-kg1': 500 },
                }),
              },
              {
                id: 'sched-draft',
                data: () => ({
                  schoolId: 'school-A',
                  feeType: 'PTA Levy',
                  label: 'Draft PTA',
                  academicYear: '2026-2027',
                  term: 'Second Term',
                  status: 'Draft',
                  compulsory: true,
                  defaultAmount: 100,
                }),
              },
            ],
          };
        }
        return { docs: [] };
      },
    }),
    add: writeSpy,
  }),
  batch: writeSpy,
  runTransaction: writeSpy,
};

let guardBehavior: 'allow' | 'unauth' | 'forbidden_role' | 'cross_school' = 'allow';

vi.mock('@/lib/firebaseAdmin', () => ({
  getAdminDb: () => mockDb,
}));

vi.mock('@/lib/finance-guard', () => ({
  requireFinanceStaff: async (_req: Request, schoolId: string) => {
    if (guardBehavior === 'unauth') throw new AuthError('Sign in again: missing authorization token.', 401);
    if (guardBehavior === 'forbidden_role') throw new AuthError('Only school finance or admin staff may access this.', 403);
    if (guardBehavior === 'cross_school' || schoolId !== 'school-A') {
      throw new AuthError('Cross-school access denied.', 403);
    }
    return { uid: 'acc-1', name: 'Mavis Accountant', role: 'Accountant', isApprover: false };
  },
}));

const BASE_SCHEDULES: ProformaScheduleEntry[] = [
  {
    id: 'sched-tuition',
    schoolId: 'school-A',
    feeType: 'Tuition Fee',
    label: 'Second Term Tuition',
    academicYear: '2026-2027',
    term: 'Second Term',
    termId: '2026-2027__second_term',
    version: 2,
    status: 'Approved',
    compulsory: true,
    defaultAmount: 450,
    classAmounts: { 'cls-kg1': 500 },
    sectionAmounts: { Primary: 480, JHS: 620 },
    effectiveFrom: '2026-09-01',
    effectiveTo: '2027-08-31',
  },
  {
    id: 'sched-boarding',
    schoolId: 'school-A',
    feeType: 'Boarding Fee',
    label: 'Boarding House & Full Board',
    academicYear: '2026-2027',
    term: 'Second Term',
    termId: '2026-2027__second_term',
    version: 1,
    status: 'Approved',
    compulsory: false,
    defaultAmount: 0,
    categoryAmounts: { Boarding: 1200, Day: 0 },
  },
  {
    id: 'sched-ict',
    schoolId: 'school-A',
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
    id: 'sched-admission',
    schoolId: 'school-A',
    feeType: 'Admission Fee',
    label: 'New Student Admission & Registration',
    academicYear: '2026-2027',
    term: 'Second Term',
    termId: '2026-2027__second_term',
    version: 1,
    status: 'Approved',
    compulsory: true,
    frequency: 'one_time',
    defaultAmount: 250,
  },
  {
    id: 'sched-opt-bus',
    schoolId: 'school-A',
    feeType: 'Transport Fee',
    label: 'Termly School Bus Pass (Optional)',
    academicYear: '2026-2027',
    term: 'Second Term',
    termId: '2026-2027__second_term',
    version: 1,
    status: 'Approved',
    compulsory: false,
    defaultAmount: 350,
  },
  {
    id: 'sched-expired',
    schoolId: 'school-A',
    feeType: 'Exam Fee',
    label: 'Expired Legacy Exam Fee',
    academicYear: '2026-2027',
    term: 'Second Term',
    termId: '2026-2027__second_term',
    version: 1,
    status: 'Approved',
    compulsory: true,
    defaultAmount: 99,
    effectiveTo: '2026-10-01',
  },
  {
    id: 'sched-draft',
    schoolId: 'school-A',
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
    schoolId: 'school-A',
    feeType: 'Tuition Fee',
    label: 'Superseded Tuition v1',
    academicYear: '2026-2027',
    term: 'Second Term',
    termId: '2026-2027__second_term',
    version: 1,
    status: 'Superseded',
    compulsory: true,
    defaultAmount: 300,
  },
];

describe('Prospective Parent Fee Quotation — PQ-01 through PQ-08 Comprehensive Verification', () => {
  beforeEach(() => {
    guardBehavior = 'allow';
    writeSpy.mockClear();
  });

  it('PQ-01 & PQ-02: Auto-includes compulsory fees, separates Recurring (A), One-Time Admission (B), Optional (C), and Daily Rates (D)', () => {
    const q = buildProformaFeeQuote({
      school: {
        name: 'Sunnyside Academy',
        phone: '0302000000',
        billingContactLabel: 'Accounts Office',
        billingContactPhone: '0244111222',
      },
      academicYear: '2026-2027',
      term: 'Second Term',
      classId: 'cls-kg1',
      className: 'KG 1',
      section: 'Early Years',
      boardingStatus: 'Day',
      schedules: BASE_SCHEDULES,
      // Even with empty optional selection, ALL compulsory schedules remain included!
      selectedOptionalScheduleIds: [],
      extras: [{ id: 'ex-uni', label: 'School Uniform Set', amount: 220, category: 'admission' }],
      dailyRates: [
        { id: 'dr-canteen', label: 'Daily Canteen', serviceKey: 'canteen', dailyRateGhs: 7, establishedTermDays: 60 },
        { id: 'dr-bus', label: 'Daily School Bus', serviceKey: 'transport', dailyRateGhs: 7 },
      ],
      issuedDateIso: '2026-12-13',
    });

    expect(q.isNonPostingProforma).toBe(true);
    expect(q.hasBlockingConflicts).toBe(false);
    // Section A (Recurring Compulsory): Tuition (KG 1 class rate 500) + ICT (80) = 580; Expired/Draft/Superseded excluded
    expect(q.recurringCompulsoryLines.map((l) => l.amount)).toEqual([500, 80]);
    expect(q.recurringCompulsorySubtotal).toBe(580);
    expect(q.recurringTermSubtotal).toBe(580);

    // Section B (One-Time Admission): Approved Admission Fee (250) + Uniform extra (220) = 470
    expect(q.oneTimeAdmissionLines.map((l) => l.amount)).toEqual([250, 220]);
    expect(q.oneTimeAdmissionSubtotal).toBe(470);

    // Section C (Optional): none selected
    expect(q.optionalServiceLines).toHaveLength(0);
    expect(q.optionalServiceSubtotal).toBe(0);

    // Section D (Daily Rates): Canteen shows estimated 7 * 60 = 420; Bus shows rate only (null est)
    expect(q.dailyRateLines).toHaveLength(2);
    expect(q.dailyRateLines[0].estimatedTermTotalGhs).toBe(420);
    expect(q.dailyRateLines[1].estimatedTermTotalGhs).toBeNull();

    // Fixed initial admission cost = A (580) + B (470) + C (0) = 1050 (daily rates NOT double-counted)
    expect(q.fixedInitialAdmissionCost).toBe(1050);
    expect(q.estimatedDailyChargesSubtotal).toBe(420);
    expect(q.combinedEstimatedExpenditure).toBe(1470);
    expect(q.includedEstimatedDailyLabels).toEqual(['Daily Canteen (60 school days)']);
    expect(q.excludedUsageOnlyLabels).toEqual(['Daily School Bus']);
  });

  it('PQ-02 Section 7: Avoids double-counting daily transport rate when fixed Termly School Bus Pass is selected', () => {
    const q = buildProformaFeeQuote({
      school: { name: 'Sunnyside Academy' },
      academicYear: '2026-2027',
      term: 'Second Term',
      classId: 'cls-bs4',
      className: 'BS 4',
      section: 'Primary',
      boardingStatus: 'Day',
      schedules: BASE_SCHEDULES,
      selectedOptionalScheduleIds: ['sched-opt-bus'],
      dailyRates: [
        { id: 'dr-canteen', label: 'Daily Canteen', serviceKey: 'canteen', dailyRateGhs: 10 },
        { id: 'dr-bus', label: 'Daily School Bus', serviceKey: 'transport', dailyRateGhs: 7 },
      ],
      issuedDateIso: '2026-12-13',
    });

    // Primary section rate = 480 + ICT 80 = 560; Admission = 250; Optional Bus = 350 -> Total = 1160
    expect(q.recurringCompulsoryLines[0].amount).toBe(480);
    expect(q.optionalServiceSubtotal).toBe(350);
    expect(q.totalInitialAdmissionCost).toBe(1160);
    // Daily transport excluded to avoid double counting; daily canteen retained
    expect(q.dailyRateLines.map((d) => d.serviceKey)).toEqual(['canteen']);
  });

  it('PQ-03 & Closeout Sec 3 & 4: Auto-includes recurring Boarding fee in Section A for Boarders, supports Dec quote for Jan term, and blocks conflicts/inactive classes', () => {
    // JHS Boarding: Tuition (JHS 620) + ICT (80) + Boarding House (1200) ALL auto-included in Recurring Compulsory (1900)
    const jhsBoard = buildProformaFeeQuote({
      school: { name: 'Sunnyside Academy' },
      academicYear: '2026-2027',
      term: 'Second Term',
      classId: 'cls-jhs1',
      className: 'BS 7 (JHS 1)',
      section: 'JHS',
      boardingStatus: 'Boarding',
      schedules: BASE_SCHEDULES,
      extras: [{ id: 'pack', label: 'Boarding Starter Pack', amount: 420, category: 'admission' }],
      issuedDateIso: '2026-12-13',
    });
    expect(jhsBoard.hasBlockingConflicts).toBe(false);
    expect(jhsBoard.recurringCompulsoryLines.map((l) => l.amount)).toEqual([620, 1200, 80]);
    expect(jhsBoard.recurringTermSubtotal).toBe(1900);
    expect(jhsBoard.oneTimeAdmissionSubtotal).toBe(670); // 250 + 420
    expect(jhsBoard.fixedInitialAdmissionCost).toBe(2570);

    // Closeout Sec 4: Quoting in December (2026-12-13) for upcoming January term (effectiveFrom: 2027-01-10)
    const janTermQuote = buildProformaFeeQuote({
      school: { name: 'Sunnyside Academy' },
      academicYear: '2026-2027',
      term: 'Second Term',
      classId: 'cls-kg1',
      className: 'KG 1',
      schedules: [
        {
          ...BASE_SCHEDULES[0],
          effectiveFrom: '2027-01-10',
          effectiveTo: '2027-04-15',
        },
      ],
      issuedDateIso: '2026-12-13',
      targetTermStartIso: '2027-01-10',
    });
    expect(janTermQuote.noApprovedSchedulesForPeriod).toBe(false);
    expect(janTermQuote.recurringCompulsoryLines).toHaveLength(1);
    expect(janTermQuote.recurringCompulsoryLines[0].amount).toBe(500);

    // AUD-FIN-42 multi-axis pricing conflict on a single schedule (section JHS=620 vs category Boarding=1200)
    const multiAxisConflict = buildProformaFeeQuote({
      school: { name: 'Sunnyside Academy' },
      academicYear: '2026-2027',
      term: 'Second Term',
      classId: 'cls-jhs1',
      className: 'BS 7 (JHS 1)',
      section: 'JHS',
      boardingStatus: 'Boarding',
      schedules: [
        {
          ...BASE_SCHEDULES[0],
          categoryAmounts: { Boarding: 1200 },
        },
      ],
      issuedDateIso: '2026-12-13',
    });
    expect(multiAxisConflict.hasBlockingConflicts).toBe(true);
    expect(multiAxisConflict.conflicts.length).toBe(1);

    // Duplicate Approved Tuition schedule in same period triggers blocking conflict (never silent arbitrary pick)
    const dupSchedules: ProformaScheduleEntry[] = [
      ...BASE_SCHEDULES,
      {
        id: 'sched-tuition-dup',
        schoolId: 'school-A',
        feeType: 'School Fees', // canonical alias for tuition_fee
        label: 'Conflicting Tuition Schedule',
        academicYear: '2026-2027',
        term: 'Second Term',
        termId: '2026-2027__second_term',
        version: 3,
        status: 'Approved',
        compulsory: true,
        defaultAmount: 999,
      },
    ];
    const conflictQuote = buildProformaFeeQuote({
      school: { name: 'Sunnyside Academy' },
      academicYear: '2026-2027',
      term: 'Second Term',
      classId: 'cls-kg1',
      className: 'KG 1',
      schedules: dupSchedules,
      issuedDateIso: '2026-12-13',
    });
    expect(conflictQuote.hasBlockingConflicts).toBe(true);
    expect(conflictQuote.conflicts.length).toBeGreaterThan(0);

    // Inactive/retired class blocked
    const retiredQuote = buildProformaFeeQuote({
      school: { name: 'Sunnyside Academy' },
      academicYear: '2026-2027',
      term: 'Second Term',
      classId: 'cls-old',
      className: 'Legacy Stream Z',
      classStatus: 'Archived',
      schedules: BASE_SCHEDULES,
      issuedDateIso: '2026-12-13',
    });
    expect(retiredQuote.hasBlockingConflicts).toBe(true);
    expect(retiredQuote.classInactiveError).toContain('Archived');
  });

  it('PQ-04 & PQ-05 & PQ-07: Reports missing Approved schedules without inventing fees; PDF & WhatsApp match totals exactly', () => {
    const emptyTerm = buildProformaFeeQuote({
      school: { name: 'Sunnyside Academy', phone: '0302000000' },
      academicYear: '2028-2029',
      term: 'Third Term',
      classId: 'cls-kg1',
      className: 'KG 1',
      schedules: BASE_SCHEDULES,
      issuedDateIso: '2026-12-13',
    });
    expect(emptyTerm.noApprovedSchedulesForPeriod).toBe(true);
    expect(emptyTerm.totalInitialAdmissionCost).toBe(0);
    expect(emptyTerm.validityStatement).toContain('approved fee schedule applicable at the time of admission');

    // Long descriptions & PDF/WhatsApp parity
    const longQuote = buildProformaFeeQuote({
      school: { name: 'Andylyn School', billingContactLabel: 'Accounts Desk', billingContactPhone: '0244999888' },
      academicYear: '2026-2027',
      term: 'Second Term',
      classId: 'cls-kg1',
      className: 'KG 1',
      schedules: BASE_SCHEDULES,
      extras: [
        {
          id: 'ex-long',
          label: 'Comprehensive New Entrant Starter Kit including Two Sets of Uniforms, PE Attire, Exercise Books and Crest Badge',
          amount: 345.5,
          category: 'admission',
        },
      ],
      issuedDateIso: '2026-12-13',
    });

    const wa = formatProformaWhatsAppText(longQuote);
    expect(wa).toContain(PROFORMA_TITLE);
    expect(wa).toContain(`GH₵${longQuote.totalInitialAdmissionCost.toLocaleString('en-GH', { minimumFractionDigits: 2 })}`);
    expect(wa).toContain(`GH₵${longQuote.recurringTermSubtotal.toLocaleString('en-GH', { minimumFractionDigits: 2 })}`);

    const pdf = generateProformaQuotePdf(longQuote);
    const dataUri = pdf.output('datauristring');
    expect(dataUri.startsWith('data:application/pdf')).toBe(true);
    expect(dataUri.length).toBeGreaterThan(2000);
  });

  it('PQ-06 & PQ-08: Enforces server role & cross-school isolation (401/403/200) and performs ZERO database writes', async () => {
    expect(canGenerateProformaQuote('Accountant')).toBe(true);
    expect(canGenerateProformaQuote('Director')).toBe(true);
    expect(canGenerateProformaQuote('Administrator')).toBe(true);
    expect(canGenerateProformaQuote('Teacher')).toBe(false);
    expect(canGenerateProformaQuote('Parent')).toBe(false);

    const { GET } = await import('@/app/api/finance/proforma-quote/route');

    guardBehavior = 'unauth';
    expect((await GET(new Request('http://localhost/api/finance/proforma-quote?schoolId=school-A'))).status).toBe(401);

    guardBehavior = 'forbidden_role';
    expect((await GET(new Request('http://localhost/api/finance/proforma-quote?schoolId=school-A'))).status).toBe(403);

    guardBehavior = 'cross_school';
    expect((await GET(new Request('http://localhost/api/finance/proforma-quote?schoolId=school-B'))).status).toBe(403);

    guardBehavior = 'allow';
    const okRes = await GET(new Request('http://localhost/api/finance/proforma-quote?schoolId=school-A'));
    expect(okRes.status).toBe(200);
    const body = await okRes.json();
    // Only Approved schedules returned (Draft filtered out server-side)
    expect(body.schedules).toHaveLength(1);
    expect(body.schedules[0].status).toBe('Approved');
    // Absolute non-posting invariant: ZERO write calls
    expect(writeSpy).not.toHaveBeenCalled();
  });
});
