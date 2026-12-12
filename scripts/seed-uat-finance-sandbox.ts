/**
 * Isolated Non-Production Finance UAT Seeder (Sections 6 & 7).
 *
 * Strictly refuses to run against production (`gamedu-69888475-f5783`).
 * Seeds a self-contained synthetic school (`uat_sunnyside_synthetic`) with:
 *  - 3 classes (Primary 1, Primary 4, JHS 1)
 *  - 25 synthetic students (mix of Day/Boarder, 2 approved concessions, 1 sponsored student)
 *  - 2 Approved fee schedules (Tuition Fee with class/category amounts + Examination Fee) & 1 Draft schedule
 *  - Representative First Term & Second Term financial records (including 1 paid bill & 1 partial bill)
 *  - Dedicated Billing Contact & Payment Instructions in `schoolSettings/uat_sunnyside_synthetic`
 *
 * Usage (non-production ONLY):
 *   FIREBASE_PROJECT_ID=gam-sms-dev npx tsx scripts/seed-uat-finance-sandbox.ts
 *   or with local emulators:
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 npx tsx scripts/seed-uat-finance-sandbox.ts
 */
import admin from 'firebase-admin';

const PRODUCTION_PROJECT_ID = 'gamedu-69888475-f5783';
const ALLOWED_NON_PROD_PROJECTS = new Set(['gam-sms-dev', 'gam-edu-uat-local', 'gam-edu-stage-b3-test']);

const targetProject = process.env.FIREBASE_PROJECT_ID || (process.env.FIRESTORE_EMULATOR_HOST ? 'gam-edu-uat-local' : '');
if (!targetProject || targetProject === PRODUCTION_PROJECT_ID || !ALLOWED_NON_PROD_PROJECTS.has(targetProject)) {
  throw new Error(
    `[UAT SAFETY GUARD] Refusing to seed project "${targetProject || '(unset)'}". Allowed non-production targets: ${Array.from(ALLOWED_NON_PROD_PROJECTS).join(', ')}.`,
  );
}

if (admin.apps.length === 0) {
  admin.initializeApp({ projectId: targetProject });
}
const db = admin.firestore();
const SCHOOL_ID = 'uat_sunnyside_synthetic';

async function main() {
  // 1. School & Authoritative SchoolSettings (with Billing Enquiries Contact & Payment Instructions)
  await db.collection('schools').doc(SCHOOL_ID).set({
    name: 'Sunnyside UAT Academy (Synthetic)',
    motto: 'Synthetic Testing Only — No Production Data',
    address: 'Plot 10, Synthetic Education Avenue, Accra',
    phone: '030-000-0100',
    email: 'office@uat-synthetic.example',
    brandColor: '#1d4ed8',
    academicYear: '2026-2027',
    term: 'Second Term',
  });

  await db.collection('schoolSettings').doc(SCHOOL_ID).set({
    schoolId: SCHOOL_ID,
    name: 'Sunnyside UAT Academy (Synthetic)',
    phone: '030-000-0100',
    email: 'office@uat-synthetic.example',
    academicYear: '2026-2027',
    term: 'Second Term',
    currentTermId: '2026-2027_T2',
    billingContactDesignation: 'Accounts Office',
    billingContactPhone: '030-000-0199',
    billingContactEmail: 'accounts@uat-synthetic.example',
    billingContactHours: 'Mon–Fri, 8:00 AM – 4:00 PM',
    billPaymentInstructions: 'SYNTHETIC UAT ONLY: Pay via Bank Transfer (Demo Bank Acc 0000123456) or Accounts Desk. Quote student ID.',
    billNotes: 'This is a synthetic UAT statement for owner testing only.',
    showBillingAppreciation: true,
    billingAppreciationMessage: 'Thank you for your continued support and cooperation.',
  });

  // 2. Classes
  const classes = [
    { id: 'uat_cls_p1', name: 'Primary 1', section: 'Primary' },
    { id: 'uat_cls_p4', name: 'Primary 4', section: 'Primary' },
    { id: 'uat_cls_jhs1', name: 'JHS 1', section: 'JHS' },
  ];
  for (const c of classes) {
    await db.collection('classes').doc(c.id).set({ schoolId: SCHOOL_ID, name: c.name, section: c.section });
  }

  // 3. Fee Schedules (2 Approved + 1 Draft)
  const schedulesRef = db.collection('schoolSettings').doc(SCHOOL_ID).collection('feeSchedules');
  await schedulesRef.doc('uat_sch_tuition_v1').set({
    schoolId: SCHOOL_ID,
    feeType: 'Tuition Fee',
    label: 'Second Term Tuition (2026-2027)',
    academicYear: '2026-2027',
    term: 'Second Term',
    termId: '2026-2027_T2',
    version: 1,
    status: 'Approved',
    compulsory: true,
    defaultAmount: 450,
    classAmounts: { uat_cls_p1: 400, uat_cls_p4: 450, uat_cls_jhs1: 600 },
    categoryAmounts: { Boarder: 750 },
    approvedBy: 'uat_director',
    approvedByName: 'UAT Director',
    approvedAt: admin.firestore.FieldValue.serverTimestamp(),
  });
  await schedulesRef.doc('uat_sch_exam_v1').set({
    schoolId: SCHOOL_ID,
    feeType: 'Examination Fee',
    label: 'Second Term Examination Fee',
    academicYear: '2026-2027',
    term: 'Second Term',
    termId: '2026-2027_T2',
    version: 1,
    status: 'Approved',
    compulsory: true,
    defaultAmount: 60,
    classAmounts: { uat_cls_jhs1: 85 },
    approvedBy: 'uat_director',
    approvedByName: 'UAT Director',
    approvedAt: admin.firestore.FieldValue.serverTimestamp(),
  });
  await schedulesRef.doc('uat_sch_ict_draft').set({
    schoolId: SCHOOL_ID,
    feeType: 'ICT & Lab Levy',
    label: 'ICT & Robotics Levy (Draft)',
    academicYear: '2026-2027',
    term: 'Second Term',
    termId: '2026-2027_T2',
    version: 1,
    status: 'Draft',
    compulsory: false,
    defaultAmount: 95,
  });

  // 4. 25 Synthetic Students + 2 Approved Concessions
  const firstNames = ['Ama', 'Kofi', 'Yaa', 'Kwame', 'Akosua', 'Kojo', 'Efua', 'Yaw', 'Abena', 'Fiifi'];
  const lastNames = ['Mensah', 'Boateng', 'Asante', 'Owusu', 'Osei', 'Appiah', 'Darko', 'Bonsu', 'Adjei', 'Tetteh'];
  const wb = db.batch();
  for (let i = 0; i < 25; i++) {
    const uid = `uat_stu_${String(i + 1).padStart(3, '0')}`;
    const cls = classes[i % classes.length];
    wb.set(db.collection('students').doc(uid), {
      uid,
      schoolId: SCHOOL_ID,
      studentId: `UAT-${String(i + 1).padStart(3, '0')}`,
      firstName: firstNames[i % firstNames.length],
      lastName: `${lastNames[Math.floor(i / 3) % lastNames.length]} (UAT)`,
      classId: cls.id,
      className: cls.name,
      enrollmentStatus: 'Active',
      boardingStatus: i % 5 === 0 ? 'Boarder' : 'Day',
      isSponsored: i === 4,
    });
  }
  await wb.commit();

  // Approved 25% Tuition discount for uat_stu_002; Approved Exam exemption for uat_stu_003
  await db.collection('serviceArrangements').doc('uat_con_discount_002').set({
    schoolId: SCHOOL_ID,
    studentId: 'uat_stu_002',
    feeType: 'Tuition Fee',
    discountPercent: 25,
    status: 'Approved',
    reason: 'Synthetic sibling discount (25%)',
  });
  await db.collection('serviceArrangements').doc('uat_con_exempt_003').set({
    schoolId: SCHOOL_ID,
    studentId: 'uat_stu_003',
    feeType: 'Examination Fee',
    kind: 'exempt',
    status: 'Approved',
    reason: 'Synthetic merit exam exemption',
  });

  // 5. Representative Financial History (Previous Term arrears + 1 existing Second Term Tuition for duplicate test)
  await db.collection('financialRecords').doc('uat_prev_arrears_001').set({
    schoolId: SCHOOL_ID,
    studentId: 'uat_stu_001',
    studentName: 'Ama Mensah (UAT)',
    classId: 'uat_cls_p1',
    type: 'Tuition Fee',
    description: 'First Term Tuition Arrears',
    billedAmount: 400,
    amountPaid: 150,
    waiverAmount: 0,
    status: 'Partially Paid',
    academicYear: '2026-2027',
    term: 'First Term',
    termId: '2026-2027_T1',
    dueDate: admin.firestore.Timestamp.fromDate(new Date('2025-10-15T00:00:00Z')),
  });
  await db.collection('financialRecords').doc('uat_existing_t2_001').set({
    schoolId: SCHOOL_ID,
    studentId: 'uat_stu_001',
    studentName: 'Ama Mensah (UAT)',
    classId: 'uat_cls_p1',
    type: 'Tuition Fee',
    description: 'Second Term Tuition (Pre-existing legacy record for duplicate test)',
    billedAmount: 400,
    amountPaid: 0,
    waiverAmount: 0,
    status: 'Unpaid',
    academicYear: '2026-2027',
    term: 'Second Term',
    termId: '2026-2027_T2',
    dueDate: admin.firestore.Timestamp.fromDate(new Date('2026-02-20T00:00:00Z')),
  });

  console.log(JSON.stringify({ ok: true, projectId: targetProject, schoolId: SCHOOL_ID, studentsSeeded: 25, approvedSchedules: 2, draftSchedules: 1 }, null, 2));
}

main().catch(err => {
  console.error('UAT_SEED_FAILED:', err);
  process.exit(1);
});
