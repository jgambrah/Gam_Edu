import { describe, it, expect } from 'vitest';
import {
  canonicalFeeFamilySlug,
  detectDuplicateBilling,
  resolveScheduledFeeAmount,
  type FeeScheduleEntry,
} from '../billing-engine';
import { computeAuthoritativeBulkPreview, type BulkPreviewRequest } from '../bulk-billing-preview';
import { computeLedgerFigures } from '../finance-summary';
import { makeTermStamp } from '../term';
// Import compiled Cloud Functions helpers to verify source/compiled parity & AUD-FIN-21/34
// eslint-disable-next-line @typescript-eslint/no-var-requires
const fnAgg = require('../../../functions/lib/dashboard-aggregators.js');

const SID = 'school_rem_1';
const T2 = makeTermStamp('2026-2027', 'Second Term')!;

const TUITION_SCHEDULE: FeeScheduleEntry = {
  id: 'sch_tuition_t2',
  schoolId: SID,
  feeType: 'Tuition Fee',
  label: 'Second Term Tuition',
  academicYear: '2026-2027',
  term: 'Second Term',
  termId: T2.termId,
  version: 1,
  status: 'Approved',
  compulsory: true,
  defaultAmount: 450,
  classAmounts: { c1: 500 },
  categoryAmounts: { Boarding: 900 },
};

const CLASSES = [
  { id: 'c1', name: 'KG 1', section: 'KG' },
  { id: 'c2', name: 'Primary 1', section: 'Primary' },
];

const STUDENTS = [
  { uid: 'stu_1', id: 'stu_1', schoolId: SID, studentId: 'S1', firstName: 'Ama', lastName: 'Mensah', classId: 'c1', enrollmentStatus: 'Active', boardingStatus: 'Day' },
  { uid: 'stu_2', id: 'stu_2', schoolId: SID, studentId: 'S2', firstName: 'Kofi', lastName: 'Boateng', classId: 'c2', enrollmentStatus: 'Active', boardingStatus: 'Boarding' },
  { uid: 'stu_3', id: 'stu_3', schoolId: SID, studentId: 'S3', firstName: 'Yaa', lastName: 'Asante', classId: 'c1', enrollmentStatus: 'Active', boardingStatus: 'Boarding' },
];

describe('AUD-FIN-21, AUD-FIN-34 & AUD-FIN-40: Cloud Functions aggregator & client ledger parity', () => {
  it('excludes Reversed, Void, Voided, Cancelled, and voided:true bills while keeping Pending Reversal active identically in functions aggregator and client ledger', () => {
    const ledger = [
      { id: 'b1', schoolId: SID, studentId: 'stu_1', type: 'Tuition Fee', academicYear: '2026-2027', term: 'Second Term', termId: T2.termId, billedAmount: 500, amountPaid: 200, waiverAmount: 0, status: 'Partially Paid' },
      { id: 'b2', schoolId: SID, studentId: 'stu_1', type: 'Tuition Fee', academicYear: '2026-2027', term: 'Second Term', termId: T2.termId, billedAmount: 500, amountPaid: 0, waiverAmount: 0, status: 'Reversed' },
      { id: 'b3', schoolId: SID, studentId: 'stu_1', type: 'Examination Fee', academicYear: '2026-2027', term: 'Second Term', termId: T2.termId, billedAmount: 100, amountPaid: 0, waiverAmount: 0, status: 'Void' },
      { id: 'b4', schoolId: SID, studentId: 'stu_1', type: 'PTA Levy', academicYear: '2026-2027', term: 'Second Term', termId: T2.termId, billedAmount: 50, amountPaid: 0, waiverAmount: 0, status: 'Voided' },
      { id: 'b5', schoolId: SID, studentId: 'stu_1', type: 'ICT Fee', academicYear: '2026-2027', term: 'Second Term', termId: T2.termId, billedAmount: 80, amountPaid: 0, waiverAmount: 0, status: 'Cancelled' },
      { id: 'b6', schoolId: SID, studentId: 'stu_1', type: 'Canteen Fee (Daily)', academicYear: '2026-2027', term: 'Second Term', termId: T2.termId, billedAmount: 10, amountPaid: 0, waiverAmount: 0, status: 'Unpaid', voided: true },
      // AUD-FIN-40: Pending Reversal MUST remain recognised at its current balance until completed!
      { id: 'b7', schoolId: SID, studentId: 'stu_1', type: 'Tuition Fee', academicYear: '2026-2027', term: 'Second Term', termId: T2.termId, billedAmount: 400, amountPaid: 100, waiverAmount: 0, status: 'Pending Reversal' },
    ];

    const client = computeLedgerFigures(ledger, STUDENTS, '2026-2027', () => '2026-2027');
    let fnBilled = 0;
    let fnOutstanding = 0;
    let fnStudentDebt = 0;
    for (const r of ledger) {
      const c = fnAgg.recordContribution(r);
      fnBilled += c.billed;
      fnOutstanding += c.outstanding;
      const lb = fnAgg.ledgerBalance(r);
      if (lb > 0) fnStudentDebt += lb;
    }

    expect(client.performance.billed).toBe(900); // 500 (b1) + 400 (b7 pending reversal)
    expect(client.gross).toBe(600); // 300 (b1) + 300 (b7 pending reversal)
    expect(fnBilled).toBe(client.performance.billed);
    expect(fnOutstanding).toBe(client.gross);
    expect(fnStudentDebt).toBe(client.gross);
  });

  it('AUD-FIN-34: excludes opening balances from current-year billed performance while retaining them in outstanding debt', () => {
    const ledger = [
      { id: 'b1', schoolId: SID, studentId: 'stu_1', type: 'Tuition Fee', academicYear: '2026-2027', term: 'Second Term', termId: T2.termId, billedAmount: 500, amountPaid: 250, waiverAmount: 0, status: 'Partially Paid' },
      { id: 'ob1', schoolId: SID, studentId: 'stu_1', type: 'Arrears B/F', academicYear: '2026-2027', term: 'Second Term', termId: T2.termId, billedAmount: 250, amountPaid: 0, waiverAmount: 0, status: 'Unpaid', isOpeningBalance: true, isCarryForward: true },
    ];

    const client = computeLedgerFigures(ledger, STUDENTS, '2026-2027', () => '2026-2027');
    expect(client.performance.billed).toBe(500);
    expect(client.performance.paid).toBe(250);
    expect(client.performance.rate).toBe(50);
    expect(client.gross).toBe(500); // 250 remaining tuition + 250 opening balance
    expect(client.earlierYearsDebt).toBe(250);

    const obContrib = fnAgg.recordContribution(ledger[1]);
    expect(obContrib.billed).toBe(0);
    expect(obContrib.paid).toBe(0);
    expect(obContrib.outstanding).toBe(250);
    expect(obContrib.isOpeningBalance).toBe(true);
    expect(fnAgg.ledgerBalance(ledger[1])).toBe(250);
  });
});

describe('AUD-FIN-25 & AUD-FIN-03: Canonical fee aliases, custom charge authorisation, and legacy duplicate detection', () => {
  it('canonicalFeeFamilySlug maps Tuition / School Fees / Tuition Fees to the same canonical family', () => {
    expect(canonicalFeeFamilySlug('Tuition')).toBe('tuition_fee');
    expect(canonicalFeeFamilySlug('School Fees')).toBe('tuition_fee');
    expect(canonicalFeeFamilySlug('Tuition Fee')).toBe('tuition_fee');
    expect(canonicalFeeFamilySlug('Tuition Fees')).toBe('tuition_fee');
  });

  it('AUD-FIN-25: refuses Accountant posting arbitrary custom charges', () => {
    const req: BulkPreviewRequest = {
      schoolId: SID,
      academicYear: '2026-2027',
      term: 'Second Term',
      dueDate: '2099-02-20',
      targetScope: 'selected',
      studentIds: ['stu_1'],
      feeItems: [{ customFeeType: 'Excursion Fee', customAmount: 5000, overrideReason: 'Trip' }],
    };
    expect(() =>
      computeAuthoritativeBulkPreview({
        request: req,
        caller: { uid: 'acc_1', isApprover: false },
        students: STUDENTS,
        classes: CLASSES,
        schedules: [TUITION_SCHEDULE],
        existingRecords: [],
        concessionsByStudent: new Map(),
      }),
    ).toThrow(/Only a Director or school Administrator/);
  });

  it('AUD-FIN-25: refuses even Director from bypassing Approved Tuition Fee schedule via alias "Tuition" or "School Fees"', () => {
    for (const alias of ['Tuition', 'School Fees', 'Tuition Fees']) {
      const req: BulkPreviewRequest = {
        schoolId: SID,
        academicYear: '2026-2027',
        term: 'Second Term',
        dueDate: '2099-02-20',
        targetScope: 'selected',
        studentIds: ['stu_1'],
        feeItems: [{ customFeeType: alias, customAmount: 100, overrideReason: 'Special' }],
      };
      expect(() =>
        computeAuthoritativeBulkPreview({
          request: req,
          caller: { uid: 'dir_1', isApprover: true },
          students: STUDENTS,
          classes: CLASSES,
          schedules: [TUITION_SCHEDULE],
          existingRecords: [],
          concessionsByStudent: new Map(),
        }),
      ).toThrow(/Approved fee schedule/);
    }
  });

  it('AUD-FIN-03: legacy random-ID bill named "Tuition" blocks scheduled "Tuition Fee", while voided:true does not', () => {
    const dup = detectDuplicateBilling({
      existingRecords: [
        { id: 'leg1', schoolId: SID, studentId: 'stu_1', termId: T2.termId, type: 'Tuition', billedAmount: 450, status: 'Unpaid' },
      ],
      schoolId: SID,
      studentKeys: ['stu_1'],
      term: T2,
      feeType: 'Tuition Fee',
      occurrenceKey: 'term',
    });
    expect(dup.isDuplicate).toBe(true);

    const notDupVoided = detectDuplicateBilling({
      existingRecords: [
        { id: 'leg2', schoolId: SID, studentId: 'stu_1', termId: T2.termId, type: 'Tuition', billedAmount: 0, status: 'Unpaid', voided: true },
      ],
      schoolId: SID,
      studentKeys: ['stu_1'],
      term: T2,
      feeType: 'Tuition Fee',
      occurrenceKey: 'term',
    });
    expect(notDupVoided.isDuplicate).toBe(false);
  });
});

describe('AUD-FIN-33 & Section 6: Opening balance period validation & overlapping rate review', () => {
  it('AUD-FIN-33: rejects current-term or future-term originalPeriod on opening balances and accepts prior historical period', () => {
    const mkReq = (originalPeriod: string): BulkPreviewRequest => ({
      schoolId: SID,
      academicYear: '2026-2027',
      term: 'Second Term',
      dueDate: '2099-02-20',
      targetScope: 'selected',
      studentIds: ['stu_1'],
      feeItems: [{ isOpeningBalance: true, originalPeriod, customAmount: 250, overrideReason: 'Ref: LEDGER-99' }],
    });
    const run = (orig: string) =>
      computeAuthoritativeBulkPreview({
        request: mkReq(orig),
        caller: { uid: 'acc_1', isApprover: false },
        students: STUDENTS,
        classes: CLASSES,
        schedules: [TUITION_SCHEDULE],
        existingRecords: [],
        concessionsByStudent: new Map(),
      });

    expect(() => run('')).toThrow(/original historical period/);
    expect(() => run('2026-2027 Second Term')).toThrow(/prior historical term/);
    expect(() => run('2026-2027 Third Term')).toThrow(/prior historical term/);
    expect(() => run('2027-2028 First Term')).toThrow(/future academic year/);

    const ok = run('2025-2026 Third Term');
    expect(ok.summary.proposedRecords).toBe(1);
    expect(ok.lines[0].feeType).toBe('Arrears B/F');
    expect(ok.lines[0].occurrenceKey).toBe('opening_balance');
  });

  it('Section 6: flags overlapping conflicting class rate vs boarding category rate as needsReview', () => {
    const res = resolveScheduledFeeAmount({
      schedule: TUITION_SCHEDULE,
      student: { classId: 'c1', className: 'KG 1', boardingStatus: 'Boarding' },
    });
    expect(res.needsReview).toBe(true);
    expect(res.reviewReason).toMatch(/Overlapping/i);

    // Non-overlapping Day student in KG 1 still resolves cleanly to GH₵500
    const dayRes = resolveScheduledFeeAmount({
      schedule: TUITION_SCHEDULE,
      student: { classId: 'c1', className: 'KG 1', boardingStatus: 'Day' },
    });
    expect(dayRes.needsReview).toBe(false);
    expect(dayRes.netAmount).toBe(500);
  });
});
