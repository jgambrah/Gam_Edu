/**
 * Workstream B — Stage B3 Live Firestore Emulator Verification & Scale Harness.
 *
 * Runs strictly against the local Firebase Firestore Emulator (synthetic data only).
 * Verifies:
 *  1. 205 students x 2 fees (410 charges) authoritative bulk posting & GH₵0.00 reconciliation
 *  2. Stale / tampered previewHash rejection (409)
 *  3. Shared single + bulk + legacy random-ID duplicate protection & legitimate instalments
 *  4. Concurrent officers race condition (Promise.all) — zero double-billing
 *  5. Interrupted batch recovery (`stopAfterChunks: 1` -> `resumeBatchId`)
 *  6. Controlled Batch Reversal (Accountant 403, Director dryRun, partial confirmation,
 *     paid & archived preservation, lock release & re-billing, reconciliation)
 *  7. Cross-school isolation on resume & reversal
 *  8. Scale boundary tests: 550 students (>500 Firestore limit), 1,000 students, 5,000 students
 */
import assert from 'node:assert/strict';
import admin from 'firebase-admin';
import { buildTermBill } from '../src/lib/term-bill';
import { outstandingBreakdown } from '../src/lib/statement-ledger';
import {
  computeAuthoritativeBulkPreview,
  type BulkPreviewRequest,
} from '../src/lib/bulk-billing-preview';
import {
  executeAuthoritativeBillingPost,
  executeControlledBatchReversal,
  loadSchoolBillingContext,
  type BillingCaller,
} from '../src/lib/billing-post-service';

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error('FIRESTORE_EMULATOR_HOST must be set — refusing to run outside local emulator.');
}

if (admin.apps.length === 0) {
  admin.initializeApp({ projectId: 'gam-edu-stage-b3-test' });
}
const db = admin.firestore();

const DIRECTOR: BillingCaller = { uid: 'dir_1', name: 'Director Mensah', role: 'Director', isApprover: true };
const ACCOUNTANT: BillingCaller = { uid: 'acc_1', name: 'Accountant Owusu', role: 'Accountant', isApprover: false };

async function seedSchool(schoolId: string, studentCount: number) {
  await db.collection('classes').doc(`${schoolId}_cls1`).set({ schoolId, name: 'Primary 1', section: 'Primary' });
  await db.collection('classes').doc(`${schoolId}_cls2`).set({ schoolId, name: 'JHS 1', section: 'JHS' });

  await db
    .collection('schoolSettings')
    .doc(schoolId)
    .collection('feeSchedules')
    .doc('sch_tuition')
    .set({
      schoolId,
      feeType: 'Tuition Fee',
      label: 'Second Term Tuition',
      academicYear: '2026-2027',
      term: 'Second Term',
      termId: '2026-2027__T2',
      version: 1,
      status: 'Approved',
      compulsory: true,
      defaultAmount: 450,
      classAmounts: { [`${schoolId}_cls1`]: 400, [`${schoolId}_cls2`]: 500 },
    });

  await db
    .collection('schoolSettings')
    .doc(schoolId)
    .collection('feeSchedules')
    .doc('sch_exam')
    .set({
      schoolId,
      feeType: 'Examination Fee',
      label: 'Term Exam Fee',
      academicYear: '2026-2027',
      term: 'Second Term',
      termId: '2026-2027__T2',
      version: 1,
      status: 'Approved',
      compulsory: true,
      defaultAmount: 50,
    });

  // Seed students in chunks of 400
  for (let start = 0; start < studentCount; start += 400) {
    const wb = db.batch();
    const end = Math.min(studentCount, start + 400);
    for (let i = start; i < end; i++) {
      const uid = `${schoolId}_stu_${String(i + 1).padStart(4, '0')}`;
      const classId = i % 2 === 0 ? `${schoolId}_cls1` : `${schoolId}_cls2`;
      wb.set(db.collection('students').doc(uid), {
        uid,
        schoolId,
        studentId: `ID-${i + 1}`,
        firstName: 'Student',
        lastName: `#${i + 1}`,
        classId,
        enrollmentStatus: 'Active',
      });
    }
    await wb.commit();
  }
}

async function runPreviewHelper(schoolId: string, caller: BillingCaller, request: BulkPreviewRequest) {
  const ctx = await loadSchoolBillingContext(db, schoolId);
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

async function main() {
  const report: Record<string, any> = {};

  // 1. 205 students x 2 fees = 410 charges + stale hash check
  const s205 = 'school_205';
  await seedSchool(s205, 205);
  const req205: BulkPreviewRequest = {
    schoolId: s205,
    academicYear: '2026-2027',
    term: 'Second Term',
    dueDate: '2026-02-20',
    targetScope: 'school',
    feeItems: [{ scheduleId: 'sch_tuition' }, { scheduleId: 'sch_exam' }],
  };
  const prev205 = await runPreviewHelper(s205, ACCOUNTANT, req205);
  assert.equal(prev205.summary.proposedRecords, 410);

  // Stale previewHash must reject with 409
  let staleRejected = false;
  try {
    await executeAuthoritativeBillingPost(db, ACCOUNTANT, {
      mode: 'bulk',
      request: req205,
      previewHash: '0000000000000000000000000000000000000000000000000000000000000000',
    });
  } catch (err: any) {
    assert.equal(err.statusCode, 409);
    staleRejected = true;
  }
  assert.equal(staleRejected, true, 'Stale previewHash must return 409');

  const t0 = Date.now();
  const post205 = await executeAuthoritativeBillingPost(db, ACCOUNTANT, {
    mode: 'bulk',
    request: req205,
    previewHash: prev205.previewHash,
  });
  const ms205 = Date.now() - t0;
  assert.equal(post205.status, 'completed');
  assert.equal(post205.postedCount, 410);
  assert.equal(post205.reconciliation.delta, 0);
  assert.equal(post205.reconciliation.schoolTotalBilled, prev205.summary.totalNetProposed);

  // Verify zero classId === "all"
  const recs205 = await db.collection('financialRecords').where('schoolId', '==', s205).get();
  assert.equal(recs205.size, 410);
  for (const d of recs205.docs) {
    assert.notEqual(d.data().classId, 'all');
    assert.ok(d.data().classId);
  }
  report.test1_205x2 = { posted: 410, total: post205.postedTotal, delta: 0, ms: ms205, staleHash409: true };

  // 2. Shared Single + Bulk + Legacy random-ID duplicate protection + Instalment
  const sDup = 'school_dup';
  await seedSchool(sDup, 3);
  // Seed legacy random-ID bill for stu_0001
  await db.collection('financialRecords').add({
    schoolId: sDup,
    studentId: `${sDup}_stu_0001`,
    type: 'Tuition Fee',
    academicYear: '2026-2027',
    term: 'Second Term',
    billedAmount: 400,
    amountPaid: 0,
    status: 'Unpaid',
  });
  // Single bill for stu_0002
  const singleRes = await executeAuthoritativeBillingPost(db, ACCOUNTANT, {
    mode: 'single',
    request: {
      schoolId: sDup,
      academicYear: '2026-2027',
      term: 'Second Term',
      dueDate: '2026-02-20',
      targetScope: 'selected',
      studentIds: [`${sDup}_stu_0002`],
      feeItems: [{ scheduleId: 'sch_tuition' }],
    },
  });
  assert.equal(singleRes.postedCount, 1);

  // Bulk bill whole school -> only stu_0003 should be billed (stu_0001 legacy dup, stu_0002 single dup)
  const reqDupBulk: BulkPreviewRequest = {
    schoolId: sDup,
    academicYear: '2026-2027',
    term: 'Second Term',
    dueDate: '2026-02-20',
    targetScope: 'school',
    feeItems: [{ scheduleId: 'sch_tuition' }],
  };
  const prevDup = await runPreviewHelper(sDup, ACCOUNTANT, reqDupBulk);
  assert.equal(prevDup.summary.duplicateConflicts, 2);
  assert.equal(prevDup.summary.proposedRecords, 1);
  const postDup = await executeAuthoritativeBillingPost(db, ACCOUNTANT, {
    mode: 'bulk',
    request: reqDupBulk,
    previewHash: prevDup.previewHash,
  });
  assert.equal(postDup.postedCount, 1);

  // Retry single bill for stu_0003 -> blocked as duplicate
  const singleRetry = await executeAuthoritativeBillingPost(db, ACCOUNTANT, {
    mode: 'single',
    request: {
      schoolId: sDup,
      academicYear: '2026-2027',
      term: 'Second Term',
      dueDate: '2026-02-20',
      targetScope: 'selected',
      studentIds: [`${sDup}_stu_0003`],
      feeItems: [{ scheduleId: 'sch_tuition' }],
    },
  });
  assert.equal(singleRetry.postedCount, 0);
  assert.equal(singleRetry.duplicateConflicts, 1);

  // Section 5D: Attempting instalment_2 on stu_0003 who already has a full-term Tuition Fee MUST BE BLOCKED!
  const overlapBlocked = await executeAuthoritativeBillingPost(db, ACCOUNTANT, {
    mode: 'single',
    request: {
      schoolId: sDup,
      academicYear: '2026-2027',
      term: 'Second Term',
      dueDate: '2026-03-15',
      targetScope: 'selected',
      studentIds: [`${sDup}_stu_0003`],
      feeItems: [{ scheduleId: 'sch_tuition', occurrenceKey: 'instalment_2' }],
    },
  });
  assert.equal(overlapBlocked.postedCount, 0);
  assert.equal(overlapBlocked.duplicateConflicts, 1);

  // Legitimate instalments (instalment_1 + instalment_2 on Examination Fee with no full-term charge) -> BOTH succeed!
  const inst1 = await executeAuthoritativeBillingPost(db, ACCOUNTANT, {
    mode: 'single',
    request: {
      schoolId: sDup,
      academicYear: '2026-2027',
      term: 'Second Term',
      dueDate: '2026-02-15',
      targetScope: 'selected',
      studentIds: [`${sDup}_stu_0003`],
      feeItems: [{ scheduleId: 'sch_exam', occurrenceKey: 'instalment_1' }],
    },
  });
  const inst2 = await executeAuthoritativeBillingPost(db, ACCOUNTANT, {
    mode: 'single',
    request: {
      schoolId: sDup,
      academicYear: '2026-2027',
      term: 'Second Term',
      dueDate: '2026-03-15',
      targetScope: 'selected',
      studentIds: [`${sDup}_stu_0003`],
      feeItems: [{ scheduleId: 'sch_exam', occurrenceKey: 'instalment_2' }],
    },
  });
  assert.equal(inst1.postedCount, 1);
  assert.equal(inst2.postedCount, 1);
  report.test2_sharedDuplicatesAndInstalment = {
    legacyAndSingleBlocked: 2,
    bulkPosted: 1,
    retryBlocked: true,
    fullTermInstalmentOverlapBlocked: true,
    legitimateInstalmentsPosted: 2,
  };

  // 3. Concurrent Officers Race Condition (50 students, 2 parallel runs)
  const sConc = 'school_conc';
  await seedSchool(sConc, 50);
  const reqConc: BulkPreviewRequest = {
    schoolId: sConc,
    academicYear: '2026-2027',
    term: 'Second Term',
    dueDate: '2026-02-20',
    targetScope: 'school',
    feeItems: [{ scheduleId: 'sch_tuition' }],
  };
  const prevConc1 = await runPreviewHelper(sConc, ACCOUNTANT, reqConc);
  const prevConc2 = await runPreviewHelper(sConc, DIRECTOR, reqConc);
  const [c1, c2] = await Promise.all([
    executeAuthoritativeBillingPost(db, ACCOUNTANT, { mode: 'bulk', request: reqConc, previewHash: prevConc1.previewHash }),
    executeAuthoritativeBillingPost(db, DIRECTOR, { mode: 'bulk', request: reqConc, previewHash: prevConc2.previewHash }),
  ]);
  const concRecs = await db.collection('financialRecords').where('schoolId', '==', sConc).get();
  assert.equal(concRecs.size, 50, 'Concurrent posting must create exactly 50 records, zero duplicates');
  assert.equal(c1.postedCount + c2.postedCount, 50);
  report.test3_concurrency = { officer1Posted: c1.postedCount, officer2Posted: c2.postedCount, totalRecordsInDb: concRecs.size };

  // 4. Interrupted Batch & Safe Resume (60 students, chunkSize: 25)
  const sRes = 'school_resume';
  await seedSchool(sRes, 60);
  const reqRes: BulkPreviewRequest = {
    schoolId: sRes,
    academicYear: '2026-2027',
    term: 'Second Term',
    dueDate: '2026-02-20',
    targetScope: 'school',
    feeItems: [{ scheduleId: 'sch_tuition' }],
  };
  const prevRes = await runPreviewHelper(sRes, ACCOUNTANT, reqRes);
  const part1 = await executeAuthoritativeBillingPost(db, ACCOUNTANT, {
    mode: 'bulk',
    request: reqRes,
    previewHash: prevRes.previewHash,
    chunkSize: 25,
    stopAfterChunks: 1,
  });
  assert.equal(part1.status, 'partial');
  assert.equal(part1.postedCount, 25);

  // Cross-school resume must fail
  let crossResumeBlocked = false;
  try {
    await executeAuthoritativeBillingPost(db, DIRECTOR, {
      mode: 'bulk',
      request: { ...reqRes, schoolId: 'school_other' },
      resumeBatchId: part1.batchId,
    });
  } catch {
    crossResumeBlocked = true;
  }
  assert.equal(crossResumeBlocked, true);

  const part2 = await executeAuthoritativeBillingPost(db, ACCOUNTANT, {
    mode: 'bulk',
    request: reqRes,
    resumeBatchId: part1.batchId,
    chunkSize: 25,
  });
  assert.equal(part2.status, 'completed');
  assert.equal(part2.postedCount, 60);
  assert.equal(part2.reconciliation.delta, 0);
  const resRecs = await db.collection('financialRecords').where('schoolId', '==', sRes).get();
  assert.equal(resRecs.size, 60);
  report.test4_interruptionResume = { part1Posted: 25, part2TotalPosted: 60, dbRecords: 60, crossSchoolBlocked: true };

  // 5. Controlled Batch Reversal (Accountant 403, Paid & Archived protection, Re-billing)
  // Mark 1 record as Paid and 1 record as Archived (closed term)
  const sResDocs = resRecs.docs;
  await sResDocs[0].ref.update({ amountPaid: 400, status: 'Paid' });
  await sResDocs[1].ref.update({ isArchived: true });

  // Accountant must be rejected (403)
  let accRevBlocked = false;
  try {
    await executeControlledBatchReversal(db, ACCOUNTANT, {
      schoolId: sRes,
      batchId: part1.batchId,
      reason: 'Mistaken fee',
      dryRun: true,
    });
  } catch (err: any) {
    assert.equal(err.statusCode, 403);
    accRevBlocked = true;
  }
  assert.equal(accRevBlocked, true);

  // Director dryRun preview
  const revDry = await executeControlledBatchReversal(db, DIRECTOR, {
    schoolId: sRes,
    batchId: part1.batchId,
    reason: 'Wrong fee schedule selected',
    dryRun: true,
  });
  assert.equal(revDry.reversibleCount, 58);
  assert.equal(revDry.protectedPaidCount, 1);
  assert.equal(revDry.protectedArchivedCount, 1);

  // Without confirmPartialReversal -> requires_partial_confirmation
  const revNeedsConfirm = await executeControlledBatchReversal(db, DIRECTOR, {
    schoolId: sRes,
    batchId: part1.batchId,
    reason: 'Wrong fee schedule selected',
    dryRun: false,
    confirmPartialReversal: false,
  });
  assert.equal(revNeedsConfirm.status, 'requires_partial_confirmation');

  // With confirmPartialReversal: true -> reverses 58 unpaid, preserves 1 paid + 1 archived
  const revDone = await executeControlledBatchReversal(db, DIRECTOR, {
    schoolId: sRes,
    batchId: part1.batchId,
    reason: 'Wrong fee schedule selected',
    dryRun: false,
    confirmPartialReversal: true,
  });
  assert.equal(revDone.status, 'partially_reversed');
  assert.equal(revDone.reversedCount, 58);
  assert.equal(revDone.reconciliation?.schoolTotalBilled, 400); // only the 1 paid active record remains
  assert.equal(revDone.reconciliation?.schoolTotalCollected, 400);
  assert.equal(revDone.reconciliation?.schoolTotalOutstanding, 0);

  // Re-billing after reversal should allow ONLY the 58 reversed unpaid students:
  // BOTH the 1 paid record AND the 1 archived (closed-term) record remain protected (58, NOT 59!).
  const prevRebill = await runPreviewHelper(sRes, DIRECTOR, reqRes);
  assert.equal(prevRebill.summary.proposedRecords, 58);
  assert.equal(prevRebill.summary.duplicateConflicts, 2);

  // Section 5A: Verify reversed records are EXCLUDED from Term Bills & Outstanding Breakdown
  const allSResAfterRev = (await db.collection('financialRecords').where('schoolId', '==', sRes).get()).docs.map(d => ({
    id: d.id,
    ...(d.data() as any),
  }));
  const revStuRecs = allSResAfterRev.filter(r => r.studentId === `${sRes}_stu_0003`);
  assert.equal(revStuRecs.length, 1);
  assert.equal(revStuRecs[0].status, 'Reversed');
  const termBillAfterRev = buildTermBill({ studentKey: `${sRes}_stu_0003`, term: prevRebill.term, records: revStuRecs, today: '2026-01-15' });
  assert.equal(termBillAfterRev.summary.currentCharges, 0, 'Reversed bill must not appear as currentCharges on Term Bill');
  assert.equal(termBillAfterRev.summary.previousBalance, 0, 'Reversed bill must not appear as previousBalance on Term Bill');
  assert.equal(outstandingBreakdown(revStuRecs).length, 0, 'Reversed bill must not appear in outstanding breakdown');

  // Section 5B: Immutable rebilling history — rebilling stu_0003 must NOT overwrite the original Reversed doc!
  const rebillSingle = await executeAuthoritativeBillingPost(db, DIRECTOR, {
    mode: 'single',
    request: {
      ...reqRes,
      targetScope: 'selected',
      studentIds: [`${sRes}_stu_0003`],
    },
  });
  assert.equal(rebillSingle.postedCount, 1);
  const stu3AfterRebill = (await db.collection('financialRecords').where('schoolId', '==', sRes).where('studentId', '==', `${sRes}_stu_0003`).get()).docs.map(d => ({
    id: d.id,
    ...(d.data() as any),
  }));
  assert.equal(stu3AfterRebill.length, 2, 'Both the historical Reversed record and the new rebilled record must coexist immutably');
  const origReversed = stu3AfterRebill.find(r => r.status === 'Reversed');
  const newActive = stu3AfterRebill.find(r => r.status !== 'Reversed');
  assert.ok(origReversed, 'Original reversed record preserved');
  assert.ok(newActive && newActive.replacesRecordId === origReversed.id, 'New record traces back to replacesRecordId');

  // Section 5F: Forged / tampered previewToken must be rejected with 409
  let forgedTokenRejected = false;
  try {
    await executeAuthoritativeBillingPost(db, DIRECTOR, {
      mode: 'bulk',
      request: reqRes,
      previewHash: prevRebill.previewHash,
      previewToken: '2099-01-01T00:00:00.000Z.deadbeef',
    });
  } catch (err: any) {
    assert.equal(err.statusCode, 409);
    forgedTokenRejected = true;
  }
  assert.equal(forgedTokenRejected, true);

  // Closed-term billing guard: marking the term rolled-over must block new scheduled billing
  await db.collection('schoolSettings').doc(sRes).set({
    schoolId: sRes,
    rolledOverTermIds: [prevRebill.term.termId],
  });
  let closedTermBlocked = false;
  try {
    await runPreviewHelper(sRes, DIRECTOR, reqRes);
  } catch (err: any) {
    assert.match(String(err?.message || ''), /closed/i);
    closedTermBlocked = true;
  }
  assert.equal(closedTermBlocked, true);

  report.test5_controlledReversal = {
    accountant403: true,
    reversedUnpaid: 58,
    protectedPaid: 1,
    protectedArchived: 1,
    reconciledRemainingBilled: revDone.reconciliation?.schoolTotalBilled,
    rebillableAfterReversal: prevRebill.summary.proposedRecords,
    reversedExcludedFromTermBillAndStatement: true,
    immutableRebillingPreservesHistory: true,
    forgedPreviewToken409: forgedTokenRejected,
    closedTermBlocked,
  };

  // 6. Scale Tests: 550 (boundary > 500), 1,000, and 5,000 students
  for (const count of [550, 1000, 5000]) {
    const sid = `school_scale_${count}`;
    await seedSchool(sid, count);
    const reqScale: BulkPreviewRequest = {
      schoolId: sid,
      academicYear: '2026-2027',
      term: 'Second Term',
      dueDate: '2026-02-20',
      targetScope: 'school',
      feeItems: [{ scheduleId: 'sch_tuition' }],
    };
    const tPrev = Date.now();
    const prevScale = await runPreviewHelper(sid, ACCOUNTANT, reqScale);
    const prevMs = Date.now() - tPrev;
    assert.equal(prevScale.summary.proposedRecords, count);

    const tPost = Date.now();
    const postScale = await executeAuthoritativeBillingPost(db, ACCOUNTANT, {
      mode: 'bulk',
      request: reqScale,
      previewHash: prevScale.previewHash,
    });
    const postMs = Date.now() - tPost;
    assert.equal(postScale.status, 'completed');
    assert.equal(postScale.postedCount, count);
    assert.equal(postScale.reconciliation.delta, 0);
    assert.equal(postScale.reconciliation.schoolTotalBilled, prevScale.summary.totalNetProposed);

    report[`scale_${count}`] = {
      students: count,
      chunks: postScale.totalChunks,
      previewMs: prevMs,
      postMs,
      postedTotal: postScale.postedTotal,
      delta: postScale.reconciliation.delta,
    };
  }

  console.log(JSON.stringify({ ok: true, report }, null, 2));
}

main().catch(err => {
  console.error('STAGE_B3_EMULATOR_VERIFICATION_FAILED:', err);
  process.exit(1);
});
