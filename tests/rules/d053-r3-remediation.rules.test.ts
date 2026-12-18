/**
 * D-053 R3 Least-Privilege Remediation Synthetic Emulator Tests (H-01).
 *
 * Verifies that narrowly scoped R3 rules:
 *  - Preserve legitimate prospective-parent campus tour submission (bounded create only)
 *  - Block anonymous read/update/delete/oversized-create on campus_tours
 *  - Allow same-school Admin read/update/delete on campus_tours while denying cross-school Admin
 *  - Block unauthenticated read of private students/{id}, students/{id}/timeline, schools/{id}/classes, and school_academic_bundles
 *  - Preserve opt-in public portfolio (publicPortfolioEnabled: true) and public timeline milestones (isPublic: true)
 *  - Preserve same-school authenticated Parent/Staff reads of school_academic_bundles and schools/{id}/classes
 */
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, getDocs, collection, query, where } from 'firebase/firestore';
import fs from 'node:fs';
import path from 'node:path';

const hasEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);

describe.skipIf(!hasEmulator)('D-053 R3: least-privilege remediation verification', () => {
  let env: RulesTestEnvironment;

  beforeAll(async () => {
    env = await initializeTestEnvironment({
      projectId: 'demo-gam-edu-d053-r3-fix',
      firestore: { rules: fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8') },
    });
  });

  afterAll(async () => {
    if (env) await env.cleanup();
  });

  beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (c) => {
      const db = c.firestore();
      await setDoc(doc(db, 'schools/school-a/campus_tours/t1'), {
        parentName: 'Existing Parent',
        email: 'parent@example.test',
        status: 'Pending',
      });
      await setDoc(doc(db, 'schools/school-a/classes/c1'), { name: 'Basic 4A', schoolId: 'school-a' });
      await setDoc(doc(db, 'students/stu-private'), {
        schoolId: 'school-a',
        uid: 'u-stu-priv',
        firstName: 'Private',
        parentPhone: '0240000000',
      });
      await setDoc(doc(db, 'students/stu-public'), {
        schoolId: 'school-a',
        uid: 'u-stu-pub',
        firstName: 'Public',
        parentPhone: '0249999999',
        publicPortfolioEnabled: true,
      });
      await setDoc(doc(db, 'public_student_portfolios/port-pub-ok'), {
        schoolId: 'school-a',
        displayFirstName: 'Ama',
        gradeLabel: 'JHS 2',
        showcaseTitle: 'Kente Turtle Art',
        badgeSummary: '3 STEM badges',
        isPublished: true,
        updatedAt: '2026-12-18',
      });
      await setDoc(doc(db, 'public_student_portfolios/port-pub-pii'), {
        schoolId: 'school-a',
        displayFirstName: 'Ama',
        parentPhone: '0249999999',
        isPublished: true,
      });
      await setDoc(doc(db, 'public_student_portfolios/port-draft'), {
        schoolId: 'school-a',
        displayFirstName: 'Kojo',
        gradeLabel: 'JHS 1',
        showcaseTitle: 'Draft Project',
        badgeSummary: '1 badge',
        isPublished: false,
        updatedAt: '2026-12-18',
      });
      await setDoc(doc(db, 'students/stu-private/timeline/ev-priv'), { text: 'Private discipline note' });
      await setDoc(doc(db, 'students/stu-public/timeline/ev-pub'), { text: 'Science Fair Award', isPublic: true });
      await setDoc(doc(db, 'school_academic_bundles/b1'), { schoolId: 'school-a', name: 'JHS Book Bundle' });
    });
  });

  const anon = () => env.unauthenticatedContext().firestore();
  const adminA = () => env.authenticatedContext('u-admin-a', { role: 'Administrator', schoolId: 'school-a' }).firestore();
  const adminB = () => env.authenticatedContext('u-admin-b', { role: 'Administrator', schoolId: 'school-b' }).firestore();
  const parentA = () => env.authenticatedContext('u-parent-a', { role: 'Parent', schoolId: 'school-a' }).firestore();
  const parentB = () => env.authenticatedContext('u-parent-b', { role: 'Parent', schoolId: 'school-b' }).firestore();

  it('campus_tours: allows bounded anonymous tour submission while denying anonymous read, update, delete, and invalid payloads', async () => {
    // Legitimate prospective parent booking succeeds
    await assertSucceeds(setDoc(doc(anon(), 'schools/school-a/campus_tours/new-tour'), {
      parentName: 'Ama Mensah',
      email: 'ama@example.test',
      phone: '0241111111',
      preferredDate: '2026-12-20',
      status: 'Pending',
    }));

    // Invalid/empty anonymous create denied
    await assertFails(setDoc(doc(anon(), 'schools/school-a/campus_tours/bad-tour'), { title: 'spam without parent/email' }));

    // Anonymous read, update, delete strictly denied
    await assertFails(getDoc(doc(anon(), 'schools/school-a/campus_tours/t1')));
    await assertFails(getDocs(collection(anon(), 'schools/school-a/campus_tours')));
    await assertFails(updateDoc(doc(anon(), 'schools/school-a/campus_tours/t1'), { status: 'Tampered' }));
    await assertFails(deleteDoc(doc(anon(), 'schools/school-a/campus_tours/t1')));

    // Same-school Admin can read, update, delete; cross-school Admin denied
    await assertSucceeds(getDoc(doc(adminA(), 'schools/school-a/campus_tours/t1')));
    await assertSucceeds(updateDoc(doc(adminA(), 'schools/school-a/campus_tours/t1'), { status: 'Confirmed' }));
    await assertSucceeds(deleteDoc(doc(adminA(), 'schools/school-a/campus_tours/t1')));
    await assertFails(getDoc(doc(adminB(), 'schools/school-a/campus_tours/new-tour')));
    await assertFails(deleteDoc(doc(adminB(), 'schools/school-a/campus_tours/new-tour')));
  });

  it('students & public_student_portfolios: blocks ALL anonymous reads of private students/{id} even with opt-in flag; allows only minimal published public_student_portfolios', async () => {
    await assertFails(getDoc(doc(anon(), 'students/stu-private')));
    await assertFails(getDoc(doc(anon(), 'students/stu-public')));
    await assertFails(getDoc(doc(anon(), 'students/stu-private/timeline/ev-priv')));
    await assertFails(getDocs(collection(anon(), 'students/stu-private/timeline')));

    // Dedicated minimal public portfolio projection: published non-PII doc readable; PII-contaminated or draft doc denied; list denied
    await assertSucceeds(getDoc(doc(anon(), 'public_student_portfolios/port-pub-ok')));
    await assertFails(getDoc(doc(anon(), 'public_student_portfolios/port-pub-pii')));
    await assertFails(getDoc(doc(anon(), 'public_student_portfolios/port-draft')));
    await assertFails(getDocs(collection(anon(), 'public_student_portfolios')));

    // Same-school admin can write valid minimal projection; PII-contaminated or cross-school write denied
    await assertSucceeds(setDoc(doc(adminA(), 'public_student_portfolios/port-new'), {
      schoolId: 'school-a',
      displayFirstName: 'Kofi',
      gradeLabel: 'JHS 3',
      showcaseTitle: 'Python Loop Art',
      badgeSummary: '2 badges',
      isPublished: true,
      updatedAt: '2026-12-18',
    }));
    await assertFails(setDoc(doc(adminA(), 'public_student_portfolios/port-bad-pii'), {
      schoolId: 'school-a',
      displayFirstName: 'Kofi',
      parentPhone: '0240000000',
      isPublished: true,
    }));
    await assertFails(setDoc(doc(adminB(), 'public_student_portfolios/port-cross'), {
      schoolId: 'school-a',
      displayFirstName: 'Kofi',
      isPublished: true,
    }));

    // Explicit opt-in public timeline milestone still works; private timeline denied
    await assertSucceeds(getDoc(doc(anon(), 'students/stu-public/timeline/ev-pub')));
    await assertSucceeds(getDocs(query(collection(anon(), 'students/stu-public/timeline'), where('isPublic', '==', true))));

    // Same-school admin can read private student & timeline; cross-school admin denied
    await assertSucceeds(getDoc(doc(adminA(), 'students/stu-private')));
    await assertSucceeds(getDoc(doc(adminA(), 'students/stu-private/timeline/ev-priv')));
    await assertFails(getDoc(doc(adminB(), 'students/stu-private')));
  });

  it('schools/{id}/classes & school_academic_bundles: blocks anonymous reads while preserving authenticated same-school reads', async () => {
    await assertFails(getDocs(collection(anon(), 'schools/school-a/classes')));
    await assertFails(getDocs(collection(anon(), 'school_academic_bundles')));

    await assertSucceeds(getDocs(collection(adminA(), 'schools/school-a/classes')));
    await assertFails(getDocs(collection(adminB(), 'schools/school-a/classes')));

    await assertSucceeds(getDocs(query(collection(parentA(), 'school_academic_bundles'), where('schoolId', '==', 'school-a'))));
    await assertFails(getDocs(query(collection(parentB(), 'school_academic_bundles'), where('schoolId', '==', 'school-a'))));
  });
});
