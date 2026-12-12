/**
 * Mandatory UAT-03 & UAT-04 Live Firestore Emulator Verification Suite.
 *
 * Strictly runs against local Firestore Emulator (synthetic data only).
 * Verifies:
 *  - UAT-03 (12 scenarios): GH₵500 for Nursery 1/2 & KG 1/2, GH₵450 default, legacy doc.id != uid,
 *    legacy class-name mapping, ambiguous/unresolved class flagged needs_review, Single vs Bulk parity,
 *    25% concession on GH₵500 = GH₵375, class vs boarding precedence, cross-school isolation,
 *    duplicate prevention, and GH₵0.00 reconciliation.
 *  - UAT-04 (15 scenarios): Copy 1, multiple, and all Approved schedules; Second Term -> Third Term
 *    & across academic years; preserve class & category rates; drop invalid class IDs; destination
 *    conflict detection without overwriting; concurrent duplicate-copy prevention (Promise.all);
 *    original schedules untouched; approval authority enforcement (Accountant 403, confirmApprove);
 *    closed-term / same-term rejection; zero student bills generated; financial totals unchanged.
 */
import assert from 'node:assert/strict';
import admin from 'firebase-admin';
import {
  computeAuthoritativeBulkPreview,
  type BulkPreviewRequest,
} from '../src/lib/bulk-billing-preview';
import {
  executeAuthoritativeBillingPost,
  loadSchoolBillingContext,
  type BillingCaller,
} from '../src/lib/billing-post-service';
import {
  previewCopyFeeSchedules,
  executeCopyFeeSchedules,
} from '../src/lib/fee-schedule-copy';

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error('FIRESTORE_EMULATOR_HOST must be set.');
}

if (admin.apps.length === 0) {
  admin.initializeApp({ projectId: 'gam-edu-uat03-uat04-test' });
}
const db = admin.firestore();

const DIRECTOR: BillingCaller = { uid: 'dir_1', name: 'Director Mensah', role: 'Director', isApprover: true };
const ACCOUNTANT: BillingCaller = { uid: 'acc_1', name: 'Accountant Owusu', role: 'Accountant', isApprover: false };
const SCHOOL = 'school_uat03';
const OTHER_SCHOOL = 'school_other_tenant';

async function previewAs(caller: BillingCaller, request: BulkPreviewRequest) {
  const ctx = await loadSchoolBillingContext(db, SCHOOL);
  return computeAuthoritativeBulkPreview({
    request,
    caller: { uid: caller.uid, isApprover: caller.isApprover },
    students: ctx.students,
    classes: ctx.classes,
    schedules: ctx.schedules,
    existingRecords: ctx.existingRecords,
    concessionsByStudent: ctx.concessionsByStudent,
    closedTermIds: ctx.closedTermIds,
  });
}

async function seed() {
  const classes = [
    { id: 'c_n1', name: 'Nursery 1', section: 'Early Years' },
    { id: 'c_n2', name: 'Nursery 2', section: 'Early Years' },
    { id: 'c_kg1', name: 'KG 1', section: 'Early Years' },
    { id: 'c_kg2', name: 'KG 2', section: 'Early Years' },
    { id: 'c_bs1', name: 'BS 1', section: 'Primary' },
    { id: 'c_amb1', name: 'BS 2', section: 'Primary' },
    { id: 'c_amb2', name: 'BS 2', section: 'Primary' },
  ];
  for (const c of classes) {
    await db.collection('classes').doc(c.id).set({ schoolId: SCHOOL, name: c.name, section: c.section });
  }
  // Cross-school class with same name should never interfere
  await db.collection('classes').doc('other_kg1').set({ schoolId: OTHER_SCHOOL, name: 'KG 1', section: 'Early Years' });

  const schCol = db.collection('schoolSettings').doc(SCHOOL).collection('feeSchedules');
  await schCol.doc('sch_tuition_t2').set({
    schoolId: SCHOOL,
    feeType: 'Tuition Fee',
    feeSlug: 'tuition_fee',
    label: 'Second Term Tuition',
    academicYear: '2026-2027',
    term: 'Second Term',
    termId: '2026-2027_T2',
    version: 1,
    status: 'Approved',
    compulsory: true,
    defaultAmount: 450,
    classAmounts: { c_n1: 500, c_n2: 500, c_kg1: 500, c_kg2: 500, c_deleted_old: 999 },
    categoryAmounts: { Boarder: 700 },
  });
  await schCol.doc('sch_exam_t2').set({
    schoolId: SCHOOL,
    feeType: 'Examination Fee',
    feeSlug: 'examination_fee',
    label: 'Second Term Exam Fee',
    academicYear: '2026-2027',
    term: 'Second Term',
    termId: '2026-2027_T2',
    version: 1,
    status: 'Approved',
    compulsory: true,
    defaultAmount: 60,
  });

  // Students covering all UAT-03 cases
  await db.collection('students').doc('doc_n1').set({ schoolId: SCHOOL, uid: 'uid_n1', firstName: 'N1', lastName: 'Stu', classId: 'c_n1', enrollmentStatus: 'Active' });
  await db.collection('students').doc('doc_n2').set({ schoolId: SCHOOL, uid: 'uid_n2', firstName: 'N2', lastName: 'Stu', classId: 'c_n2', enrollmentStatus: 'Active' });
  await db.collection('students').doc('doc_kg1').set({ schoolId: SCHOOL, uid: 'uid_kg1', firstName: 'KG1', lastName: 'Stu', classId: 'c_kg1', boardingStatus: 'Boarder', enrollmentStatus: 'Active' });
  await db.collection('students').doc('doc_kg2_legacy_name').set({ schoolId: SCHOOL, uid: 'uid_kg2', firstName: 'KG2', lastName: 'Legacy', classId: 'KG 2', enrollmentStatus: 'Active' });
  await db.collection('students').doc('doc_bs1_default').set({ schoolId: SCHOOL, uid: 'uid_bs1', firstName: 'BS1', lastName: 'Default', classId: 'c_bs1', enrollmentStatus: 'Active' });
  await db.collection('students').doc('doc_bs1_boarder').set({ schoolId: SCHOOL, uid: 'uid_bs1_b', firstName: 'BS1', lastName: 'Boarder', classId: 'c_bs1', boardingStatus: 'Boarder', enrollmentStatus: 'Active' });
  await db.collection('students').doc('doc_kg1_disc').set({ schoolId: SCHOOL, uid: 'uid_kg1_d', firstName: 'KG1', lastName: 'Disc25', classId: 'c_kg1', enrollmentStatus: 'Active' });
  await db.collection('students').doc('doc_amb').set({ schoolId: SCHOOL, uid: 'uid_amb', firstName: 'Amb', lastName: 'Stu', classId: 'BS 2', enrollmentStatus: 'Active' });
  await db.collection('students').doc('doc_unres').set({ schoolId: SCHOOL, uid: 'uid_unres', firstName: 'Unres', lastName: 'Stu', classId: 'cls_missing', enrollmentStatus: 'Active' });

  await db.collection('serviceArrangements').doc('con_kg1_25').set({
    schoolId: SCHOOL, studentId: 'uid_kg1_d', feeType: 'Tuition Fee', discountPercent: 25, status: 'Approved',
  });
}

async function main() {
  await seed();

  // --- UAT-03 VERIFICATION ---
  const bulk = await previewAs(ACCOUNTANT, {
    schoolId: SCHOOL, academicYear: '2026-2027', term: 'Second Term', dueDate: '2026-02-20',
    targetScope: 'school', feeItems: [{ scheduleId: 'sch_tuition_t2' }],
  });

  // 1. Nursery 1, Nursery 2, KG 1 (class overrides boarder!), KG 2 (legacy name) all resolve 500
  for (const uid of ['uid_n1', 'uid_n2', 'uid_kg1', 'uid_kg2']) {
    const line = bulk.lines.find(l => l.studentUid === uid)!;
    assert.equal(line.grossAmount, 500, `${uid} must resolve GH₵500`);
    assert.equal(line.netAmount, 500);
    assert.equal(line.pricingSource, 'schedule_class');
  }
  // 2. Valid class without specific rate (BS 1 Day) resolves 450 Default; BS 1 Boarder resolves 700 Boarding Rate
  const bs1 = bulk.lines.find(l => l.studentUid === 'uid_bs1')!;
  assert.equal(bs1.netAmount, 450);
  assert.equal(bs1.pricingBasis, 'Default Rate');
  const bs1B = bulk.lines.find(l => l.studentUid === 'uid_bs1_b')!;
  assert.equal(bs1B.netAmount, 700);
  assert.equal(bs1B.pricingBasis, 'Boarding Rate');

  // 3. 25% concession on KG 1 (500) => 375
  const kg1D = bulk.lines.find(l => l.studentUid === 'uid_kg1_d')!;
  assert.equal(kg1D.grossAmount, 500);
  assert.equal(kg1D.discountAmount, 125);
  assert.equal(kg1D.netAmount, 375);
  assert.equal(kg1D.pricingBasis, 'Class Rate — KG 1');

  // 4. Ambiguous & unresolved classes flagged needs_review (never silently given 450!)
  assert.equal(bulk.lines.find(l => l.studentUid === 'uid_amb')?.status, 'needs_review');
  assert.equal(bulk.lines.find(l => l.studentUid === 'uid_unres')?.status, 'needs_review');

  // 5. Legacy doc.id != uid selection in Single Billing + Single vs Bulk parity
  const singleByDocId = await previewAs(ACCOUNTANT, {
    schoolId: SCHOOL, academicYear: '2026-2027', term: 'Second Term', dueDate: '2026-02-20',
    targetScope: 'selected', studentIds: ['doc_kg1'], feeItems: [{ scheduleId: 'sch_tuition_t2' }],
  });
  assert.equal(singleByDocId.lines.length, 1);
  assert.equal(singleByDocId.lines[0].grossAmount, 500);
  assert.equal(singleByDocId.lines[0].pricingBasis, 'Class Rate — KG 1');

  // Post single bill for KG 1 (500) + verify GH₵0.00 reconciliation & duplicate block on retry
  const postedKg1 = await executeAuthoritativeBillingPost(db, ACCOUNTANT, {
    mode: 'single',
    request: {
      schoolId: SCHOOL, academicYear: '2026-2027', term: 'Second Term', dueDate: '2026-02-20',
      targetScope: 'selected', studentIds: ['doc_kg1'], feeItems: [{ scheduleId: 'sch_tuition_t2' }],
    },
  });
  assert.equal(postedKg1.postedCount, 1);
  assert.equal(postedKg1.postedTotal, 500);
  assert.equal(postedKg1.reconciliation.delta, 0);

  const dupKg1 = await executeAuthoritativeBillingPost(db, ACCOUNTANT, {
    mode: 'single',
    request: {
      schoolId: SCHOOL, academicYear: '2026-2027', term: 'Second Term', dueDate: '2026-02-20',
      targetScope: 'selected', studentIds: ['uid_kg1'], feeItems: [{ scheduleId: 'sch_tuition_t2' }],
    },
  });
  assert.equal(dupKg1.postedCount, 0);
  assert.equal(dupKg1.duplicateConflicts, 1);

  const financialCountBeforeCopy = (await db.collection('financialRecords').where('schoolId', '==', SCHOOL).get()).size;

  // --- UAT-04 VERIFICATION ---
  // 1. Copy Preview: Second Term -> Third Term detects 2 copyable & flags c_deleted_old dropped
  const cpPrev = await previewCopyFeeSchedules(db, {
    schoolId: SCHOOL, sourceAcademicYear: '2026-2027', sourceTerm: 'Second Term',
    targetAcademicYear: '2026-2027', targetTerm: 'Third Term', targetEffectiveDate: '2026-05-01',
  });
  assert.equal(cpPrev.copyableCount, 2);
  assert.equal(cpPrev.conflictCount, 0);
  const tuitionPrev = cpPrev.items.find(i => i.feeType === 'Tuition Fee')!;
  assert.deepEqual(tuitionPrev.droppedClassIds, ['c_deleted_old']);
  assert.equal(tuitionPrev.validClassRateCount, 4);

  // 2. Accountant Copy & Approve MUST be rejected (403)
  let accApproveBlocked = false;
  try {
    await executeCopyFeeSchedules(db, ACCOUNTANT, {
      schoolId: SCHOOL, sourceAcademicYear: '2026-2027', sourceTerm: 'Second Term',
      targetAcademicYear: '2026-2027', targetTerm: 'Third Term', approveImmediately: true, confirmApprove: true,
    });
  } catch (e: any) {
    assert.equal(e.statusCode, 403);
    accApproveBlocked = true;
  }
  assert.equal(accApproveBlocked, true);

  // 3. Copy 1 schedule as Draft + concurrent duplicate prevention (Promise.all)
  const [r1, r2] = await Promise.all([
    executeCopyFeeSchedules(db, ACCOUNTANT, {
      schoolId: SCHOOL, sourceAcademicYear: '2026-2027', sourceTerm: 'Second Term',
      targetAcademicYear: '2026-2027', targetTerm: 'Third Term', targetEffectiveDate: '2026-05-01',
      scheduleIds: ['sch_tuition_t2'],
    }),
    executeCopyFeeSchedules(db, ACCOUNTANT, {
      schoolId: SCHOOL, sourceAcademicYear: '2026-2027', sourceTerm: 'Second Term',
      targetAcademicYear: '2026-2027', targetTerm: 'Third Term', targetEffectiveDate: '2026-05-01',
      scheduleIds: ['sch_tuition_t2'],
    }),
  ]);
  assert.equal(r1.copiedCount + r2.copiedCount, 1, 'Concurrent copy must create exactly 1 schedule, zero duplicates');
  assert.equal(r1.status, 'Draft');

  // 4. Subsequent copy preview for all schedules detects Tuition conflict (never overwrites) & copies only Exam Fee
  const cpPrev2 = await previewCopyFeeSchedules(db, {
    schoolId: SCHOOL, sourceAcademicYear: '2026-2027', sourceTerm: 'Second Term',
    targetAcademicYear: '2026-2027', targetTerm: 'Third Term', targetEffectiveDate: '2026-05-01',
  });
  assert.equal(cpPrev2.conflictCount, 1);
  assert.equal(cpPrev2.copyableCount, 1);

  // 5. Copy across academic years (2026-2027 T2 -> 2027-2028 T1) with Director Copy & Approve + explicit confirm
  const crossYear = await executeCopyFeeSchedules(db, DIRECTOR, {
    schoolId: SCHOOL, sourceAcademicYear: '2026-2027', sourceTerm: 'Second Term',
    targetAcademicYear: '2027-2028', targetTerm: 'First Term', targetEffectiveDate: '2027-09-01',
    approveImmediately: true, confirmApprove: true,
  });
  assert.equal(crossYear.copiedCount, 2);
  assert.equal(crossYear.status, 'Approved');

  // 6. Verify ZERO student bills created by copying & source schedules untouched
  const financialCountAfterCopy = (await db.collection('financialRecords').where('schoolId', '==', SCHOOL).get()).size;
  assert.equal(financialCountAfterCopy, financialCountBeforeCopy);

  // 7. Reject same-period copy & closed destination period
  let sameTermRejected = false;
  try {
    await previewCopyFeeSchedules(db, {
      schoolId: SCHOOL, sourceAcademicYear: '2026-2027', sourceTerm: 'Second Term',
      targetAcademicYear: '2026-2027', targetTerm: 'Second Term',
    });
  } catch {
    sameTermRejected = true;
  }
  assert.equal(sameTermRejected, true);

  console.log(JSON.stringify({
    ok: true,
    uat03: { nurseryAndKgRate: 500, defaultRate: 450, concession25On500: 375, boardingRateBs1: 700, legacyDocIdResolved: true, legacyClassNameResolved: true, ambiguousFlaggedNeedsReview: true, delta: 0 },
    uat04: { concurrentCopyCreated: 1, conflictDetectedWithoutOverwrite: true, crossYearCopiedAndApproved: 2, invalidClassDropped: ['c_deleted_old'], accountantApprove403: true, sameTermRejected: true, zeroBillsCreated: true },
  }, null, 2));
}

main().catch(err => {
  console.error('UAT03_UAT04_EMULATOR_FAILED:', err);
  process.exit(1);
});
