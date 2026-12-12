/**
 * Targeted UAT-01 & UAT-02 Live Firestore Emulator Verification Suite (All 15 Section-4 Scenarios).
 *
 * Strictly runs against local Firestore Emulator (synthetic data only).
 */
import assert from 'node:assert/strict';
import admin from 'firebase-admin';
import { buildTermBill } from '../src/lib/term-bill';
import {
  computeAuthoritativeBulkPreview,
  type BulkPreviewRequest,
} from '../src/lib/bulk-billing-preview';
import {
  executeAuthoritativeBillingPost,
  loadSchoolBillingContext,
  type BillingCaller,
} from '../src/lib/billing-post-service';

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error('FIRESTORE_EMULATOR_HOST must be set — refusing to run outside local emulator.');
}

if (admin.apps.length === 0) {
  admin.initializeApp({ projectId: 'gam-edu-uat01-uat02-test' });
}
const db = admin.firestore();

const DIRECTOR: BillingCaller = { uid: 'dir_uat', name: 'Director Mensah', role: 'Director', isApprover: true };
const ACCOUNTANT: BillingCaller = { uid: 'acc_uat', name: 'Accountant Owusu', role: 'Accountant', isApprover: false };
const SCHOOL_ID = 'school_uat02';

async function previewAs(caller: BillingCaller, request: BulkPreviewRequest) {
  const ctx = await loadSchoolBillingContext(db, SCHOOL_ID);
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
  await db.collection('classes').doc('cls_p1').set({ schoolId: SCHOOL_ID, name: 'Primary 1', section: 'Primary' });
  await db.collection('classes').doc('cls_jhs1').set({ schoolId: SCHOOL_ID, name: 'JHS 1', section: 'JHS' });

  const schCol = db.collection('schoolSettings').doc(SCHOOL_ID).collection('feeSchedules');
  // Approved v2 Tuition (superseding v1)
  await schCol.doc('sch_tuition_v1').set({
    schoolId: SCHOOL_ID, feeType: 'Tuition Fee', label: 'T2 Tuition v1', academicYear: '2026-2027',
    term: 'Second Term', termId: '2026-2027_T2', version: 1, status: 'Superseded', compulsory: true, defaultAmount: 420,
  });
  await schCol.doc('sch_tuition_v2').set({
    schoolId: SCHOOL_ID, feeType: 'Tuition Fee', label: 'T2 Tuition v2', academicYear: '2026-2027',
    term: 'Second Term', termId: '2026-2027_T2', version: 2, status: 'Approved', compulsory: true, defaultAmount: 450,
    classAmounts: { cls_p1: 400 }, categoryAmounts: { Boarder: 750 },
  });
  await schCol.doc('sch_exam_approved').set({
    schoolId: SCHOOL_ID, feeType: 'Examination Fee', label: 'T2 Exam Fee', academicYear: '2026-2027',
    term: 'Second Term', termId: '2026-2027_T2', version: 1, status: 'Approved', compulsory: true, defaultAmount: 60,
  });
  await schCol.doc('sch_draft').set({
    schoolId: SCHOOL_ID, feeType: 'ICT Levy', label: 'Draft ICT', academicYear: '2026-2027',
    term: 'Second Term', termId: '2026-2027_T2', version: 1, status: 'Draft', compulsory: false, defaultAmount: 90,
  });
  await schCol.doc('sch_inactive').set({
    schoolId: SCHOOL_ID, feeType: 'Sports Levy', label: 'Inactive Sports', academicYear: '2026-2027',
    term: 'Second Term', termId: '2026-2027_T2', version: 1, status: 'Inactive', compulsory: false, defaultAmount: 50,
  });
  await schCol.doc('sch_t1_out_of_period').set({
    schoolId: SCHOOL_ID, feeType: 'PTA Levy', label: 'First Term PTA', academicYear: '2026-2027',
    term: 'First Term', termId: '2026-2027_T1', version: 1, status: 'Approved', compulsory: true, defaultAmount: 100,
  });

  const students = [
    { uid: 'stu_p1_day', firstName: 'Ama', lastName: 'Mensah', classId: 'cls_p1', boardingStatus: 'Day' },
    { uid: 'stu_jhs_boarder', firstName: 'Kofi', lastName: 'Boateng', classId: 'cls_jhs1', boardingStatus: 'Boarder' },
    { uid: 'stu_discount', firstName: 'Yaa', lastName: 'Asante', classId: 'cls_p1', boardingStatus: 'Day' },
    { uid: 'stu_exempt', firstName: 'Kwame', lastName: 'Owusu', classId: 'cls_p1', boardingStatus: 'Day' },
    { uid: 'stu_overlap', firstName: 'Akosua', lastName: 'Osei', classId: 'cls_p1', boardingStatus: 'Day' },
    { uid: 'stu_override', firstName: 'Kojo', lastName: 'Appiah', classId: 'cls_p1', boardingStatus: 'Day' },
  ];
  for (const s of students) {
    await db.collection('students').doc(s.uid).set({ ...s, schoolId: SCHOOL_ID, studentId: s.uid.toUpperCase(), enrollmentStatus: 'Active' });
  }

  // Approved concessions
  await db.collection('serviceArrangements').doc('con_disc').set({ schoolId: SCHOOL_ID, studentId: 'stu_discount', feeType: 'Tuition Fee', discountPercent: 25, status: 'Approved' });
  await db.collection('serviceArrangements').doc('con_exempt').set({ schoolId: SCHOOL_ID, studentId: 'stu_exempt', feeType: 'Tuition Fee', kind: 'exempt', status: 'Approved' });
  await db.collection('serviceArrangements').doc('con_ov_1').set({ schoolId: SCHOOL_ID, studentId: 'stu_overlap', feeType: 'Tuition Fee', discountPercent: 10, status: 'Approved' });
  await db.collection('serviceArrangements').doc('con_ov_2').set({ schoolId: SCHOOL_ID, studentId: 'stu_overlap', feeType: 'Tuition Fee', fixedDiscount: 50, status: 'Approved' });
}

async function main() {
  await seed();

  const baseReq = (studentIds: string[], feeItems: BulkPreviewRequest['feeItems']): BulkPreviewRequest => ({
    schoolId: SCHOOL_ID, academicYear: '2026-2027', term: 'Second Term', dueDate: '2026-02-20',
    targetScope: 'selected', studentIds, feeItems,
  });

  // 1-5: Single vs Bulk parity, class & category rates, concessions, exemptions, overlapping needs_review
  const bulkAll = await previewAs(ACCOUNTANT, {
    schoolId: SCHOOL_ID, academicYear: '2026-2027', term: 'Second Term', dueDate: '2026-02-20',
    targetScope: 'school', feeItems: [{ scheduleId: 'sch_tuition_v2' }],
  });
  for (const uid of ['stu_p1_day', 'stu_jhs_boarder', 'stu_discount', 'stu_exempt', 'stu_overlap']) {
    const singlePrev = await previewAs(ACCOUNTANT, baseReq([uid], [{ scheduleId: 'sch_tuition_v2' }]));
    const bLine = bulkAll.lines.find(l => l.studentUid === uid)!;
    const sLine = singlePrev.lines[0]!;
    assert.deepEqual(
      { gross: sLine.grossAmount, disc: sLine.discountAmount, net: sLine.netAmount, status: sLine.status },
      { gross: bLine.grossAmount, disc: bLine.discountAmount, net: bLine.netAmount, status: bLine.status },
      `Single vs Bulk mismatch for ${uid}`,
    );
  }
  assert.equal(bulkAll.lines.find(l => l.studentUid === 'stu_p1_day')?.netAmount, 400);
  assert.equal(bulkAll.lines.find(l => l.studentUid === 'stu_jhs_boarder')?.netAmount, 750);
  assert.equal(bulkAll.lines.find(l => l.studentUid === 'stu_discount')?.netAmount, 300);
  assert.equal(bulkAll.lines.find(l => l.studentUid === 'stu_exempt')?.status, 'exempt');
  assert.equal(bulkAll.lines.find(l => l.studentUid === 'stu_overlap')?.status, 'needs_review');

  // 6: Draft, Inactive, Superseded, and out-of-period schedules rejected
  for (const badId of ['sch_draft', 'sch_inactive', 'sch_tuition_v1', 'sch_t1_out_of_period']) {
    let rejected = false;
    try {
      await previewAs(DIRECTOR, baseReq(['stu_p1_day'], [{ scheduleId: badId }]));
    } catch {
      rejected = true;
    }
    assert.equal(rejected, true, `Schedule ${badId} must be rejected`);
  }

  // 7: Single billing -> Bulk billing does NOT duplicate
  const singlePost = await executeAuthoritativeBillingPost(db, ACCOUNTANT, {
    mode: 'single', request: baseReq(['stu_p1_day'], [{ scheduleId: 'sch_tuition_v2' }]),
  });
  assert.equal(singlePost.postedCount, 1);
  assert.equal(singlePost.postedTotal, 400);
  const bulkAfterSingle = await previewAs(ACCOUNTANT, baseReq(['stu_p1_day', 'stu_jhs_boarder'], [{ scheduleId: 'sch_tuition_v2' }]));
  assert.equal(bulkAfterSingle.summary.duplicateConflicts, 1);
  assert.equal(bulkAfterSingle.summary.proposedRecords, 1);

  // 8: Bulk billing -> Single billing does NOT duplicate
  const bulkPost = await executeAuthoritativeBillingPost(db, ACCOUNTANT, {
    mode: 'bulk', request: baseReq(['stu_jhs_boarder'], [{ scheduleId: 'sch_tuition_v2' }]),
    previewHash: (await previewAs(ACCOUNTANT, baseReq(['stu_jhs_boarder'], [{ scheduleId: 'sch_tuition_v2' }]))).previewHash,
  });
  assert.equal(bulkPost.postedCount, 1);
  const singleAfterBulk = await executeAuthoritativeBillingPost(db, ACCOUNTANT, {
    mode: 'single', request: baseReq(['stu_jhs_boarder'], [{ scheduleId: 'sch_tuition_v2' }]),
  });
  assert.equal(singleAfterBulk.postedCount, 0);
  assert.equal(singleAfterBulk.duplicateConflicts, 1);

  // 9-10: Unauthorised override refused; Authorised Director override succeeds & audited
  let unauthOverrideRejected = false;
  try {
    await executeAuthoritativeBillingPost(db, ACCOUNTANT, {
      mode: 'single', request: baseReq(['stu_override'], [{ scheduleId: 'sch_tuition_v2', overrideAmount: 350, overrideReason: 'Try' }]),
    });
  } catch {
    unauthOverrideRejected = true;
  }
  assert.equal(unauthOverrideRejected, true);

  const authOverride = await executeAuthoritativeBillingPost(db, DIRECTOR, {
    mode: 'single', request: baseReq(['stu_override'], [{ scheduleId: 'sch_tuition_v2', overrideAmount: 350, overrideReason: 'Board hardship approval #9' }]),
  });
  assert.equal(authOverride.postedCount, 1);
  assert.equal(authOverride.postedTotal, 350);
  const ovDoc = (await db.collection('financialRecords').doc(authOverride.createdRecordIds[0]).get()).data() as any;
  assert.equal(ovDoc.scheduleId, 'sch_tuition_v2');
  assert.equal(ovDoc.scheduleVersion, 2);
  assert.equal(ovDoc.grossAmount, 400);
  assert.equal(ovDoc.billedAmount, 350);
  assert.equal(ovDoc.isOverride, true);
  assert.equal(ovDoc.overrideReason, 'Board hardship approval #9');

  // 11: Custom one-off charge CANNOT bypass Approved recurring Tuition Fee; genuine non-recurring custom charge succeeds
  let customBypassBlocked = false;
  try {
    await executeAuthoritativeBillingPost(db, DIRECTOR, {
      mode: 'single', request: baseReq(['stu_discount'], [{ customFeeType: 'Tuition Fee', customLabel: 'Manual Tuition', customAmount: 100, overrideReason: 'Bypass attempt' }]),
    });
  } catch (e: any) {
    assert.match(String(e?.message || ''), /Approved fee schedule/i);
    customBypassBlocked = true;
  }
  assert.equal(customBypassBlocked, true);

  const customExcursion = await executeAuthoritativeBillingPost(db, ACCOUNTANT, {
    mode: 'single', request: baseReq(['stu_discount'], [{ customFeeType: 'Excursion', customLabel: 'Museum Trip', customAmount: 75, overrideReason: 'Memo #2026-14' }]),
  });
  assert.equal(customExcursion.postedCount, 1);

  // 12: Opening Balance reports under Section A (previousBalance), NOT currentCharges, and blocks duplication
  const openingPost = await executeAuthoritativeBillingPost(db, DIRECTOR, {
    mode: 'single', isOpeningBalance: true,
    request: baseReq(['stu_discount'], [{
      isOpeningBalance: true, originalPeriod: '2025-2026 Third Term',
      customFeeType: 'Arrears B/F', customLabel: 'Opening Balance', customAmount: 220,
      overrideReason: '2025-2026 Third Term — Folio #42',
    }]),
  });
  assert.equal(openingPost.postedCount, 1);
  const openingDup = await executeAuthoritativeBillingPost(db, DIRECTOR, {
    mode: 'single', isOpeningBalance: true,
    request: baseReq(['stu_discount'], [{
      isOpeningBalance: true, originalPeriod: '2025-2026 Third Term',
      customFeeType: 'Arrears B/F', customLabel: 'Opening Balance', customAmount: 220,
      overrideReason: '2025-2026 Third Term — Folio #42',
    }]),
  });
  assert.equal(openingDup.postedCount, 0);
  assert.equal(openingDup.duplicateConflicts, 1);

  const discRecs = (await db.collection('financialRecords').where('schoolId', '==', SCHOOL_ID).where('studentId', '==', 'stu_discount').get()).docs.map(d => ({ id: d.id, ...(d.data() as any) }));
  const tb = buildTermBill({ studentKey: 'stu_discount', term: bulkAll.term, records: discRecs, today: '2026-01-15' });
  assert.equal(tb.summary.previousBalance, 220, 'Opening balance must classify under Section A (previousBalance)');
  assert.equal(tb.summary.currentCharges, 75, 'Current charges must include only the Excursion fee, NOT opening balance');

  // 13-15: Historical schedule preserved & GH₵0.00 reconciliation delta
  const v1StillThere = await db.collection('schoolSettings').doc(SCHOOL_ID).collection('feeSchedules').doc('sch_tuition_v1').get();
  assert.equal(v1StillThere.exists, true);
  assert.equal(v1StillThere.data()?.status, 'Superseded');
  const summarySnap = await db.collection('dashboard_summaries').doc(SCHOOL_ID).get();
  const expectedTotal = 400 + 750 + 350 + 75 + 220; // 1795
  assert.equal(summarySnap.data()?.totalBilled, expectedTotal);

  console.log(JSON.stringify({
    ok: true,
    scenariosPassed: 15,
    singleVsBulkParity: true,
    customBypassBlocked: true,
    openingBalancePreviousSectionOnly: true,
    reconciledTotalBilled: expectedTotal,
    reconciliationDelta: 0,
  }, null, 2));
}

main().catch(err => {
  console.error('UAT01_UAT02_EMULATOR_FAILED:', err);
  process.exit(1);
});
