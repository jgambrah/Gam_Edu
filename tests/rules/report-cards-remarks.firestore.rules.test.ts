/**
 * Firestore rules — Report Card Remarks & Draft Saving (Teacher without custom claims).
 *
 * Reproduces the real-world Mercy's Springfield Academy teacher flow:
 *  - Teacher with `staff/{uid}` doc and NO custom claims (`claims: null`)
 *  - Teacher with `users/{uid}` doc ONLY (no `staff/{uid}` doc) and NO custom claims
 *  - Single `setDoc(..., { merge: true })` to create a draft with `classTeacherComment`
 *  - Single `setDoc(..., { merge: true })` to update an existing draft (including one that already has `headmasterSignatureUrl` & `headmasterComment`) with `classTeacherComment`
 *  - `writeBatch` compiling multiple draft report cards (Compile All Class Drafts)
 *  - Security boundaries: teacher CANNOT publish, CANNOT mutate `headmasterComment`/`headmasterSignatureUrl`/`headmasterName`/`headmasterSignedAt`/`digitalFingerprint`, CANNOT edit another school's report card, CANNOT edit a Published report card.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { assertSucceeds, assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { createEnv, readRules, SCHOOL_A, SCHOOL_B } from './helpers';

let env: RulesTestEnvironment;

const seed = (path: string, data: Record<string, any>) =>
  env.withSecurityRulesDisabled(async (ctx: any) => {
    await setDoc(doc(ctx.firestore(), path), data);
  });

beforeAll(async () => {
  env = await createEnv('demo-gam-edu-report-remarks', { firestore: readRules('firestore.rules') });
});

afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  // Teacher WITH staff/{uid} + users/{uid}, NO custom claims (Mercy Springfield standard teacher)
  await seed('staff/teacherStaff', { uid: 'teacherStaff', role: 'Teacher', schoolId: SCHOOL_A });
  await seed('users/teacherStaff', { uid: 'teacherStaff', role: 'Teacher', schoolId: SCHOOL_A });

  // Teacher WITH users/{uid} ONLY, NO staff/{uid}, NO custom claims (Mercy Springfield teacher 3ISC5Bzen3Q2cW4VJzpDewLmes82)
  await seed('users/teacherUsersOnly', { uid: 'teacherUsersOnly', role: 'Teacher', schoolId: SCHOOL_A });

  // Existing Draft report card that already has headmasterSignatureUrl & headmasterComment from earlier compile
  await seed('report-cards/rc_existing_draft', {
    schoolId: SCHOOL_A,
    classId: 'jhs1',
    studentId: 'stu1',
    academicYear: '2025-2026',
    term: 'Second Term',
    status: 'Draft',
    headmasterSignatureUrl: 'https://example.com/hm-sig.png',
    headmasterComment: '',
    classTeacherComment: 'Initial remark',
  });

  // Existing Published report card
  await seed('report-cards/rc_published', {
    schoolId: SCHOOL_A,
    classId: 'jhs1',
    studentId: 'stu2',
    academicYear: '2025-2026',
    term: 'Second Term',
    status: 'Published',
    headmasterSignatureUrl: 'https://example.com/hm-sig.png',
    headmasterName: 'Head of School',
    headmasterComment: 'Well done',
  });

  // Other school's Draft report card
  await seed('report-cards/rc_school_b', {
    schoolId: SCHOOL_B,
    classId: 'jhs1',
    studentId: 'stuB1',
    academicYear: '2025-2026',
    term: 'Second Term',
    status: 'Draft',
  });
});

describe('Report card remarks — teachers WITHOUT custom claims', () => {
  const ctxNoClaims = (uid: string) =>
    env.authenticatedContext(uid, { email: `${uid}@mercy.example` }).firestore();

  it('Teacher (staff/{uid}, no claims) can create a new Draft report card with classTeacherComment', async () => {
    const db = ctxNoClaims('teacherStaff');
    await assertSucceeds(
      setDoc(
        doc(db, 'report-cards/rc_new_1'),
        {
          schoolId: SCHOOL_A,
          classId: 'jhs1',
          studentId: 'stu3',
          status: 'Draft',
          classTeacherComment: 'Hardworking and attentive in class.',
        },
        { merge: true }
      )
    );
  });

  it('Teacher (staff/{uid}, no claims) can save classTeacherComment on an existing Draft card (setDoc merge)', async () => {
    const db = ctxNoClaims('teacherStaff');
    await assertSucceeds(
      setDoc(
        doc(db, 'report-cards/rc_existing_draft'),
        {
          schoolId: SCHOOL_A,
          classId: 'jhs1',
          studentId: 'stu1',
          status: 'Draft',
          classTeacherComment: 'Shows great improvement in Mathematics.',
        },
        { merge: true }
      )
    );
  });

  it('Teacher (users/{uid} ONLY, no staff doc, no claims) can create and update Draft report card remarks', async () => {
    const db = ctxNoClaims('teacherUsersOnly');
    await assertSucceeds(
      setDoc(
        doc(db, 'report-cards/rc_new_2'),
        {
          schoolId: SCHOOL_A,
          classId: 'jhs1',
          studentId: 'stu4',
          status: 'Draft',
          classTeacherComment: 'Very polite and diligent pupil.',
        },
        { merge: true }
      )
    );
    await assertSucceeds(
      setDoc(
        doc(db, 'report-cards/rc_existing_draft'),
        {
          schoolId: SCHOOL_A,
          classId: 'jhs1',
          studentId: 'stu1',
          status: 'Draft',
          classTeacherComment: 'Updated remark from users-only teacher.',
        },
        { merge: true }
      )
    );
  });

  it('Teacher (staff/{uid}, no claims) can batch-compile 15 Draft report cards in a single writeBatch', async () => {
    const db = ctxNoClaims('teacherStaff');
    const batch = writeBatch(db);
    for (let i = 0; i < 15; i++) {
      batch.set(
        doc(db, `report-cards/rc_batch_${i}`),
        {
          schoolId: SCHOOL_A,
          classId: 'jhs1',
          studentId: `stu_batch_${i}`,
          status: 'Draft',
          classTeacherComment: `Auto remark ${i}`,
        },
        { merge: true }
      );
    }
    await assertSucceeds(batch.commit());
  });

  it('Teacher CANNOT publish, mutate headmasterComment/headmasterSignatureUrl, edit Published cards, or write to another school', async () => {
    const db = ctxNoClaims('teacherStaff');
    await assertFails(updateDoc(doc(db, 'report-cards/rc_existing_draft'), { status: 'Published' }));
    await assertFails(updateDoc(doc(db, 'report-cards/rc_existing_draft'), { headmasterComment: 'Spoofed' }));
    await assertFails(updateDoc(doc(db, 'report-cards/rc_existing_draft'), { headmasterSignatureUrl: 'https://evil.test/sig.png' }));
    await assertFails(updateDoc(doc(db, 'report-cards/rc_published'), { classTeacherComment: 'Post-publish edit' }));
    await assertFails(updateDoc(doc(db, 'report-cards/rc_school_b'), { classTeacherComment: 'Cross-school edit' }));
  });
});
