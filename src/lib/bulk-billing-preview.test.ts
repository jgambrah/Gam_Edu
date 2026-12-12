import { describe, expect, it } from 'vitest';
import {
  computeAuthoritativeBulkPreview,
  computePreviewHash,
  type BulkPreviewRequest,
} from './bulk-billing-preview';
import { isBulkBillingPostingEnabled } from './billing-post-service';
import type { ExistingBillLite, FeeScheduleEntry, StudentConcession } from './billing-engine';

const SCHOOL_ID = 'school_alpha';
const OTHER_SCHOOL_ID = 'school_beta';

const CLASSES = [
  { id: 'cls_p1', name: 'Primary 1', section: 'Primary' },
  { id: 'cls_jhs1', name: 'JHS 1', section: 'JHS' },
];

const TUITION_SCHEDULE: FeeScheduleEntry = {
  id: 'sch_tuition_v2',
  schoolId: SCHOOL_ID,
  feeType: 'Tuition Fee',
  label: 'Second Term Tuition',
  academicYear: '2026-2027',
  term: 'Second Term',
  termId: '2026-2027__T2',
  compulsory: true,
  status: 'Approved',
  version: 2,
  defaultAmount: 450,
  classAmounts: { cls_p1: 400 },
  categoryAmounts: { Boarder: 750 },
};

const EXAM_SCHEDULE: FeeScheduleEntry = {
  id: 'sch_exam_v1',
  schoolId: SCHOOL_ID,
  feeType: 'Examination Fee',
  label: 'Term Exam Fee',
  academicYear: '2026-2027',
  term: 'Second Term',
  termId: '2026-2027__T2',
  compulsory: true,
  status: 'Approved',
  version: 1,
  defaultAmount: 50,
};

const DRAFT_SCHEDULE: FeeScheduleEntry = {
  id: 'sch_draft_v1',
  schoolId: SCHOOL_ID,
  feeType: 'ICT Levy',
  label: 'Draft ICT Levy',
  academicYear: '2026-2027',
  term: 'Second Term',
  termId: '2026-2027__T2',
  compulsory: false,
  status: 'Draft',
  version: 1,
  defaultAmount: 80,
};

const OTHER_SCHOOL_SCHEDULE: FeeScheduleEntry = {
  id: 'sch_other_v1',
  schoolId: OTHER_SCHOOL_ID,
  feeType: 'Tuition Fee',
  label: 'Beta Tuition',
  academicYear: '2026-2027',
  term: 'Second Term',
  termId: '2026-2027__T2',
  compulsory: true,
  status: 'Approved',
  version: 1,
  defaultAmount: 999,
};

const STUDENTS = [
  {
    uid: 'stu_1',
    schoolId: SCHOOL_ID,
    studentId: 'STU-001',
    firstName: 'Ama',
    lastName: 'Mensah',
    classId: 'cls_p1',
    enrollmentStatus: 'Active',
    boardingStatus: 'Day',
  },
  {
    uid: 'stu_2',
    schoolId: SCHOOL_ID,
    studentId: 'STU-002',
    firstName: 'Kofi',
    lastName: 'Boateng',
    classId: 'cls_jhs1',
    enrollmentStatus: 'Active',
    boardingStatus: 'Boarder',
  },
  {
    uid: 'stu_3',
    schoolId: SCHOOL_ID,
    studentId: 'STU-003',
    firstName: 'Yaa',
    lastName: 'Asante',
    classId: 'cls_p1',
    enrollmentStatus: 'Active',
    isSponsored: true,
  },
  {
    uid: 'stu_other_school',
    schoolId: OTHER_SCHOOL_ID,
    studentId: 'BETA-001',
    firstName: 'Intruder',
    lastName: 'CrossTenant',
    classId: 'cls_p1',
    enrollmentStatus: 'Active',
  },
];

function makeBaseRequest(overrides: Partial<BulkPreviewRequest> = {}): BulkPreviewRequest {
  return {
    schoolId: SCHOOL_ID,
    academicYear: '2026-2027',
    term: 'Second Term',
    dueDate: '2026-02-15',
    targetScope: 'school',
    feeItems: [{ scheduleId: TUITION_SCHEDULE.id }, { scheduleId: EXAM_SCHEDULE.id }],
    ...overrides,
  };
}

describe('computeAuthoritativeBulkPreview (Workstream B — Stage B2)', () => {
  it('computes exact multi-fee, class-specific and category-specific totals without mutating state', () => {
    const result = computeAuthoritativeBulkPreview({
      request: makeBaseRequest(),
      caller: { uid: 'acc_1', isApprover: false },
      students: STUDENTS,
      classes: CLASSES,
      schedules: [TUITION_SCHEDULE, EXAM_SCHEDULE],
      existingRecords: [],
      concessionsByStudent: new Map(),
      firestoreQueries: 5,
      documentReads: 12,
      now: new Date('2026-01-10T10:00:00.000Z'),
    });

    expect(result.readOnly).toBe(true);
    // stu_other_school must be excluded by schoolId filter
    expect(result.summary.targetedStudents).toBe(3);
    expect(result.summary.eligibleStudents).toBe(3);
    expect(result.summary.proposedRecords).toBe(6);

    // Tuition: stu_1 (cls_p1: 400) + stu_2 (Boarder category: 750) + stu_3 (cls_p1, sponsored without waiver: 400) = 1550
    // Exam: 50 * 3 = 150
    expect(result.summary.totalGross).toBe(1700);
    expect(result.summary.totalDiscounts).toBe(0);
    expect(result.summary.totalNetProposed).toBe(1700);
    expect(result.metrics).toEqual({ firestoreQueries: 5, documentReads: 12 });

    const tuitionAgg = result.totalsByFee.find(f => f.feeType === 'Tuition Fee');
    expect(tuitionAgg).toEqual({
      feeType: 'Tuition Fee',
      label: 'Second Term Tuition',
      count: 3,
      gross: 1550,
      discounts: 0,
      net: 1550,
    });

    const p1Agg = result.totalsByClass.find(c => c.classId === 'cls_p1');
    expect(p1Agg).toEqual({
      classId: 'cls_p1',
      className: 'Primary 1',
      studentCount: 2,
      recordCount: 4,
      net: 900, // (400 + 50) * 2
    });
  });

  it('rejects Draft schedules and cross-school schedules', () => {
    expect(() =>
      computeAuthoritativeBulkPreview({
        request: makeBaseRequest({ feeItems: [{ scheduleId: DRAFT_SCHEDULE.id }] }),
        caller: { uid: 'dir_1', isApprover: true },
        students: STUDENTS,
        classes: CLASSES,
        schedules: [DRAFT_SCHEDULE],
        existingRecords: [],
        concessionsByStudent: new Map(),
      })
    ).toThrow(/must be Approved/i);

    expect(() =>
      computeAuthoritativeBulkPreview({
        request: makeBaseRequest({ feeItems: [{ scheduleId: OTHER_SCHOOL_SCHEDULE.id }] }),
        caller: { uid: 'dir_1', isApprover: true },
        students: STUDENTS,
        classes: CLASSES,
        schedules: [OTHER_SCHOOL_SCHEDULE],
        existingRecords: [],
        concessionsByStudent: new Map(),
      })
    ).toThrow(/not found for this school/i);
  });

  it('applies approved discounts/exemptions, preserves sponsorship non-waiver, and flags overlapping concessions as needs_review', () => {
    const concessions = new Map<string, StudentConcession[]>([
      [
        'stu_1',
        [
          {
            id: 'con_1',
            kind: 'percent_discount',
            value: 25,
            feeType: 'Tuition Fee',
            status: 'Approved',
          },
        ],
      ],
      [
        'stu_2',
        [
          {
            id: 'con_2',
            kind: 'exempt',
            feeType: 'Examination Fee',
            status: 'Approved',
          },
          {
            id: 'con_3a',
            kind: 'fixed_discount',
            value: 100,
            feeType: 'Tuition Fee',
            status: 'Approved',
          },
          {
            id: 'con_3b',
            kind: 'percent_discount',
            value: 10,
            feeType: 'Tuition Fee',
            status: 'Approved',
          },
        ],
      ],
    ]);

    const result = computeAuthoritativeBulkPreview({
      request: makeBaseRequest(),
      caller: { uid: 'acc_1', isApprover: false },
      students: STUDENTS,
      classes: CLASSES,
      schedules: [TUITION_SCHEDULE, EXAM_SCHEDULE],
      existingRecords: [],
      concessionsByStudent: concessions,
    });

    // stu_1 tuition: 400 - 25% (100) = 300
    const stu1Tuition = result.lines.find(l => l.studentUid === 'stu_1' && l.feeType === 'Tuition Fee');
    expect(stu1Tuition?.status).toBe('eligible');
    expect(stu1Tuition?.discountAmount).toBe(100);
    expect(stu1Tuition?.netAmount).toBe(300);

    // stu_2 exam: exempt
    const stu2Exam = result.lines.find(l => l.studentUid === 'stu_2' && l.feeType === 'Examination Fee');
    expect(stu2Exam?.status).toBe('exempt');
    expect(stu2Exam?.netAmount).toBe(0);

    // stu_2 tuition: overlapping concessions -> needs_review
    const stu2Tuition = result.lines.find(l => l.studentUid === 'stu_2' && l.feeType === 'Tuition Fee');
    expect(stu2Tuition?.status).toBe('needs_review');

    // stu_3 (isSponsored: true, no concession) -> full tuition 400
    const stu3Tuition = result.lines.find(l => l.studentUid === 'stu_3' && l.feeType === 'Tuition Fee');
    expect(stu3Tuition?.status).toBe('eligible');
    expect(stu3Tuition?.netAmount).toBe(400);

    expect(result.summary.exemptCount).toBe(1);
    expect(result.summary.needsReviewCount).toBe(1);
    expect(result.summary.proposedRecords).toBe(4);
    expect(result.summary.totalNetProposed).toBe(300 + 50 + 400 + 50);
  });

  it('detects both legacy random-ID and deterministic duplicates, honours notYetBilledOnly, and allows legitimate instalments', () => {
    const existingRecords: ExistingBillLite[] = [
      {
        id: 'legacy_random_abc123',
        schoolId: SCHOOL_ID,
        studentId: 'stu_1',
        type: 'Tuition Fee',
        academicYear: '2026-2027',
        term: 'Second Term',
        billedAmount: 400,
        status: 'Unpaid',
      },
      {
        id: 'det_rec_2',
        schoolId: SCHOOL_ID,
        studentId: 'stu_2',
        type: 'Tuition Fee',
        academicYear: '2026-2027',
        term: 'Second Term',
        billingKey: '2026-2027__T2__tuition_fee__term__stu_2',
        billedAmount: 750,
        status: 'Paid',
      },
    ];

    const resDefault = computeAuthoritativeBulkPreview({
      request: makeBaseRequest({ feeItems: [{ scheduleId: TUITION_SCHEDULE.id }] }),
      caller: { uid: 'acc_1', isApprover: false },
      students: STUDENTS,
      classes: CLASSES,
      schedules: [TUITION_SCHEDULE],
      existingRecords,
      concessionsByStudent: new Map(),
    });

    expect(resDefault.summary.duplicateConflicts).toBe(2);
    expect(resDefault.summary.proposedRecords).toBe(1); // only stu_3
    const stu1Dup = resDefault.lines.find(l => l.studentUid === 'stu_1');
    expect(stu1Dup?.status).toBe('duplicate_conflict');
    expect(stu1Dup?.existingRecordId).toBe('legacy_random_abc123');

    // notYetBilledOnly hides duplicate conflicts as excluded
    const resNotYet = computeAuthoritativeBulkPreview({
      request: makeBaseRequest({
        feeItems: [{ scheduleId: TUITION_SCHEDULE.id }],
        filters: { notYetBilledOnly: true },
      }),
      caller: { uid: 'acc_1', isApprover: false },
      students: STUDENTS,
      classes: CLASSES,
      schedules: [TUITION_SCHEDULE],
      existingRecords,
      concessionsByStudent: new Map(),
    });
    expect(resNotYet.summary.duplicateConflicts).toBe(0);
    expect(resNotYet.summary.excludedCount).toBe(2);
    expect(resNotYet.summary.proposedRecords).toBe(1);

    // Section 5D: instalment_2 on stu_1/stu_2 who already have full-term Tuition is blocked as overlap,
    // while stu_3 (no full-term Tuition) is allowed; and distinct instalments on Exam Fee succeed for all 3.
    const resInstalmentOverlap = computeAuthoritativeBulkPreview({
      request: makeBaseRequest({
        feeItems: [{ scheduleId: TUITION_SCHEDULE.id, occurrenceKey: 'instalment_2' }],
      }),
      caller: { uid: 'acc_1', isApprover: false },
      students: STUDENTS,
      classes: CLASSES,
      schedules: [TUITION_SCHEDULE],
      existingRecords,
      concessionsByStudent: new Map(),
    });
    expect(resInstalmentOverlap.summary.duplicateConflicts).toBe(2);
    expect(resInstalmentOverlap.summary.proposedRecords).toBe(1);

    const resInstalmentOk = computeAuthoritativeBulkPreview({
      request: makeBaseRequest({
        feeItems: [{ scheduleId: EXAM_SCHEDULE.id, occurrenceKey: 'instalment_2' }],
      }),
      caller: { uid: 'acc_1', isApprover: false },
      students: STUDENTS,
      classes: CLASSES,
      schedules: [EXAM_SCHEDULE],
      existingRecords: [
        {
          id: 'exam_inst_1',
          schoolId: SCHOOL_ID,
          studentId: 'stu_1',
          type: 'Examination Fee',
          academicYear: '2026-2027',
          term: 'Second Term',
          occurrenceKey: 'instalment_1',
          billedAmount: 25,
          status: 'Unpaid',
        },
      ],
      concessionsByStudent: new Map(),
    });
    expect(resInstalmentOk.summary.duplicateConflicts).toBe(0);
    expect(resInstalmentOk.summary.proposedRecords).toBe(3);
  });

  it('enforces Director/Admin-only fee overrides with mandatory reason and rejects unassigned classes', () => {
    expect(() =>
      computeAuthoritativeBulkPreview({
        request: makeBaseRequest({
          feeItems: [{ scheduleId: TUITION_SCHEDULE.id, overrideAmount: 300, overrideReason: 'Promo' }],
        }),
        caller: { uid: 'acc_1', isApprover: false },
        students: STUDENTS,
        classes: CLASSES,
        schedules: [TUITION_SCHEDULE],
        existingRecords: [],
        concessionsByStudent: new Map(),
      })
    ).toThrow(/Director or school Administrator/i);

    expect(() =>
      computeAuthoritativeBulkPreview({
        request: makeBaseRequest({
          feeItems: [{ scheduleId: TUITION_SCHEDULE.id, overrideAmount: 300, overrideReason: '   ' }],
        }),
        caller: { uid: 'dir_1', isApprover: true },
        students: STUDENTS,
        classes: CLASSES,
        schedules: [TUITION_SCHEDULE],
        existingRecords: [],
        concessionsByStudent: new Map(),
      })
    ).toThrow(/mandatory reason/i);

    const withUnassigned = [
      ...STUDENTS,
      {
        uid: 'stu_no_class',
        schoolId: SCHOOL_ID,
        firstName: 'Ghost',
        lastName: 'Classless',
        classId: 'cls_deleted',
        enrollmentStatus: 'Active',
      },
    ];
    const okOverride = computeAuthoritativeBulkPreview({
      request: makeBaseRequest({
        feeItems: [{ scheduleId: TUITION_SCHEDULE.id, overrideAmount: 300, overrideReason: 'Board resolution #12' }],
      }),
      caller: { uid: 'dir_1', isApprover: true },
      students: withUnassigned,
      classes: CLASSES,
      schedules: [TUITION_SCHEDULE],
      existingRecords: [],
      concessionsByStudent: new Map(),
    });

    expect(okOverride.summary.proposedRecords).toBe(3);
    expect(okOverride.summary.needsReviewCount).toBe(1);
    expect(okOverride.summary.totalNetProposed).toBe(900);
    const badClassLine = okOverride.lines.find(l => l.studentUid === 'stu_no_class');
    expect(badClassLine?.status).toBe('needs_review');
  });

  it('produces a tamper-resistant SHA-256 previewHash sensitive to caller, dueDate, versions and line amounts', () => {
    const base = {
      schoolId: SCHOOL_ID,
      callerUid: 'dir_1',
      termId: '2026-2027__T2',
      dueDate: '2026-02-15',
      scheduleVersions: { sch_tuition_v2: 2 },
      eligibleLines: [
        { billingKey: 'k1', studentUid: 'stu_1', classId: 'cls_p1', feeType: 'Tuition Fee', netAmount: 400 },
      ],
    };
    const h1 = computePreviewHash(base);
    const h1Repeat = computePreviewHash({ ...base });
    expect(h1).toHaveLength(64);
    expect(h1).toBe(h1Repeat);

    expect(computePreviewHash({ ...base, callerUid: 'dir_2' })).not.toBe(h1);
    expect(computePreviewHash({ ...base, dueDate: '2026-02-16' })).not.toBe(h1);
    expect(computePreviewHash({ ...base, scheduleVersions: { sch_tuition_v2: 3 } })).not.toBe(h1);
    expect(
      computePreviewHash({
        ...base,
        eligibleLines: [
          { billingKey: 'k1', studentUid: 'stu_1', classId: 'cls_p1', feeType: 'Tuition Fee', netAmount: 401 },
        ],
      })
    ).not.toBe(h1);
  });

  it('treats archived closed-term records as blocking obligations (never cancelled) and blocks closed academic terms', () => {
    const archivedRecord: ExistingBillLite = {
      id: 'archived_bill_1',
      schoolId: SCHOOL_ID,
      studentId: 'stu_1',
      type: 'Tuition Fee',
      academicYear: '2026-2027',
      term: 'Second Term',
      billedAmount: 400,
      status: 'Unpaid',
      isArchived: true,
    };

    const res = computeAuthoritativeBulkPreview({
      request: makeBaseRequest({ feeItems: [{ scheduleId: TUITION_SCHEDULE.id }] }),
      caller: { uid: 'dir_1', isApprover: true },
      students: STUDENTS,
      classes: CLASSES,
      schedules: [TUITION_SCHEDULE],
      existingRecords: [archivedRecord],
      concessionsByStudent: new Map(),
    });

    const stu1Line = res.lines.find(l => l.studentUid === 'stu_1');
    expect(stu1Line?.status).toBe('duplicate_conflict');
    expect(stu1Line?.reason).toMatch(/archived/i);
    expect(res.summary.proposedRecords).toBe(2);

    // Closed term must throw immediately
    expect(() =>
      computeAuthoritativeBulkPreview({
        request: makeBaseRequest({ feeItems: [{ scheduleId: TUITION_SCHEDULE.id }] }),
        caller: { uid: 'dir_1', isApprover: true },
        students: STUDENTS,
        classes: CLASSES,
        schedules: [TUITION_SCHEDULE],
        existingRecords: [],
        concessionsByStudent: new Map(),
        closedTermIds: new Set([res.term.termId]),
      })
    ).toThrow(/closed/i);
  });

  it('keeps bulk financial posting disabled by default via server-side release gate (fail-closed)', () => {
    expect(isBulkBillingPostingEnabled({} as NodeJS.ProcessEnv)).toBe(false);
    expect(isBulkBillingPostingEnabled({ GAM_EDU_ENABLE_BULK_BILLING_POST: 'false' } as any)).toBe(false);
    expect(isBulkBillingPostingEnabled({ GAM_EDU_ENABLE_BULK_BILLING_POST: '1' } as any)).toBe(false);
    expect(isBulkBillingPostingEnabled({ GAM_EDU_ENABLE_BULK_BILLING_POST: 'true' } as any)).toBe(true);
  });

  it('prevents One-Off Custom Charge from bypassing an active Approved recurring fee schedule (UAT-02)', () => {
    expect(() =>
      computeAuthoritativeBulkPreview({
        request: makeBaseRequest({
          feeItems: [
            {
              customFeeType: 'Tuition Fee',
              customLabel: 'Manual Tuition Bypass',
              customAmount: 100,
              overrideReason: 'Attempt to bypass schedule',
            },
          ],
        }),
        caller: { uid: 'dir_1', isApprover: true },
        students: STUDENTS,
        classes: CLASSES,
        schedules: [TUITION_SCHEDULE],
        existingRecords: [],
        concessionsByStudent: new Map(),
      })
    ).toThrow(/Approved fee schedule/i);
  });

  it('resolves GH₵500 for Nursery 1/2 & KG 1/2, GH₵450 default, 25% concession = GH₵375, legacy class names, and flags ambiguous/unresolved classes (UAT-03)', () => {
    const schoolClasses = [
      { id: 'c_n1', name: 'Nursery 1', section: 'Early Years' },
      { id: 'c_n2', name: 'Nursery 2', section: 'Early Years' },
      { id: 'c_kg1', name: 'KG 1', section: 'Early Years' },
      { id: 'c_kg2', name: 'KG 2', section: 'Early Years' },
      { id: 'c_bs1', name: 'BS 1', section: 'Primary' },
      { id: 'c_amb_a', name: 'BS 2', section: 'Primary' },
      { id: 'c_amb_b', name: 'BS 2', section: 'Primary' },
    ];
    const sch: FeeScheduleEntry = {
      id: 'sch_owner_tuition',
      schoolId: SCHOOL_ID,
      feeType: 'Tuition Fee',
      label: 'Second Term Tuition',
      academicYear: '2026-2027',
      term: 'Second Term',
      termId: '2026-2027_T2',
      version: 1,
      status: 'Approved',
      compulsory: true,
      defaultAmount: 450,
      classAmounts: { c_n1: 500, c_n2: 500, c_kg1: 500, c_kg2: 500 },
    };
    const stuList = [
      { id: 'doc_kg1', uid: 'auth_kg1', schoolId: SCHOOL_ID, firstName: 'Abena', lastName: 'KG1', classId: 'c_kg1', enrollmentStatus: 'Active' },
      { id: 'doc_kg1_legacy', uid: 'auth_kg1_leg', schoolId: SCHOOL_ID, firstName: 'Yaw', lastName: 'LegacyName', classId: 'KG 1', enrollmentStatus: 'Active' },
      { id: 'doc_bs1', uid: 'auth_bs1', schoolId: SCHOOL_ID, firstName: 'Kojo', lastName: 'BS1', classId: 'c_bs1', enrollmentStatus: 'Active' },
      { id: 'doc_amb', uid: 'auth_amb', schoolId: SCHOOL_ID, firstName: 'Efua', lastName: 'Ambig', classId: 'BS 2', enrollmentStatus: 'Active' },
    ];
    const concessions = new Map<string, StudentConcession[]>([
      ['auth_kg1', [{ id: 'c25', status: 'Approved', feeType: 'Tuition Fee', kind: 'percent_discount', value: 25 }]],
    ]);

    const res = computeAuthoritativeBulkPreview({
      request: makeBaseRequest({ feeItems: [{ scheduleId: sch.id }] }),
      caller: { uid: 'acc_1', isApprover: false },
      students: stuList,
      classes: schoolClasses,
      schedules: [sch],
      existingRecords: [],
      concessionsByStudent: concessions,
    });

    const kg1 = res.lines.find(l => l.studentUid === 'auth_kg1')!;
    expect(kg1.grossAmount).toBe(500);
    expect(kg1.discountAmount).toBe(125);
    expect(kg1.netAmount).toBe(375);
    expect(kg1.pricingBasis).toBe('Class Rate — KG 1');

    const kg1Leg = res.lines.find(l => l.studentUid === 'auth_kg1_leg')!;
    expect(kg1Leg.grossAmount).toBe(500);
    expect(kg1Leg.netAmount).toBe(500);
    expect(kg1Leg.pricingBasis).toBe('Class Rate — KG 1');

    const bs1 = res.lines.find(l => l.studentUid === 'auth_bs1')!;
    expect(bs1.grossAmount).toBe(450);
    expect(bs1.pricingBasis).toBe('Default Rate');

    const amb = res.lines.find(l => l.studentUid === 'auth_amb')!;
    expect(amb.status).toBe('needs_review');
  });
});
