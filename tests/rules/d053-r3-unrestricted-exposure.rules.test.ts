/**
 * D-053 audit roadmap R3 (Claude, independent): characterisation of `if true` rules in firestore.rules.
 * Expectations derived from the rule text (grep of `if true`) BEFORE running. These tests DOCUMENT current exposure;
 * "EXPOSED" cases pass while the exposure exists and must be inverted when a fix lands. Synthetic emulator data only.
 */
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, deleteDoc, getDocs, collection } from 'firebase/firestore';
import fs from 'node:fs';
import path from 'node:path';

const hasEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
describe.skipIf(!hasEmulator)('D-053 R3: unauthenticated exposure characterisation', () => {
  let env: RulesTestEnvironment;
  beforeAll(async () => {
    env = await initializeTestEnvironment({ projectId: 'demo-gam-edu-d053-r3', firestore: { rules: fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8') } });
  });
  afterAll(async () => { if (env) await env.cleanup(); });
  beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (c) => {
      const db = c.firestore();
      await setDoc(doc(db, 'schools/school-a/campus_tours/t1'), { title: 'tour' });
      await setDoc(doc(db, 'schools/school-a/classes/c1'), { name: 'Class 1' });
      await setDoc(doc(db, 'schools/school-a/students/s1'), { name: 'Synthetic Pupil', schoolId: 'school-a' });
      await setDoc(doc(db, 'students/stu-a'), { schoolId: 'school-a', name: 'Synthetic Pupil', uid: 'u-stu' });
      await setDoc(doc(db, 'students/stu-a/timeline/e1'), { text: 'event' });
      await setDoc(doc(db, 'school_academic_bundles/b1'), { schoolId: 'school-a' });
    });
  });
  const anon = () => env.unauthenticatedContext().firestore();
  const other = () => env.authenticatedContext('u-other', { role: 'Teacher', schoolId: 'school-b' }).firestore();

  it('CONTROL: unauthenticated cannot read the school-scoped students subcollection', async () => {
    await assertFails(getDoc(doc(anon(), 'schools/school-a/students/s1')));
  });
  it('CONTROL: unauthenticated cannot list the top-level students collection', async () => {
    await assertFails(getDocs(collection(anon(), 'students')));
  });
  it('EXPOSED (write, unauthenticated): schools/{id}/campus_tours accepts anonymous create, update and delete', async () => {
    await assertSucceeds(setDoc(doc(anon(), 'schools/school-a/campus_tours/evil'), { title: 'anonymous write' }));
    await assertSucceeds(setDoc(doc(anon(), 'schools/school-a/campus_tours/t1'), { title: 'overwritten' }));
    await assertSucceeds(deleteDoc(doc(anon(), 'schools/school-a/campus_tours/t1')));
  });
  it('EXPOSED (read, unauthenticated): schools/{id}/classes list and get', async () => {
    await assertSucceeds(getDocs(collection(anon(), 'schools/school-a/classes')));
  });
  it('EXPOSED (read, unauthenticated): students/{id} get by id returns the whole pupil document', async () => {
    const snap = await assertSucceeds(getDoc(doc(anon(), 'students/stu-a')));
    if (!snap.exists() || snap.data()?.name !== 'Synthetic Pupil') throw new Error('expected full document readable');
  });
  it('EXPOSED (read, unauthenticated): students/{id}/timeline list', async () => {
    await assertSucceeds(getDocs(collection(anon(), 'students/stu-a/timeline')));
  });
  it('EXPOSED (read, unauthenticated): school_academic_bundles list', async () => {
    await assertSucceeds(getDocs(collection(anon(), 'school_academic_bundles')));
  });
  it('CONTROL: unauthenticated cannot write a pupil timeline event or a pupil document', async () => {
    await assertFails(setDoc(doc(anon(), 'students/stu-a/timeline/x'), { text: 'x' }));
    await assertFails(setDoc(doc(anon(), 'students/stu-a'), { name: 'x' }));
  });
  it('CONTROL: other-school signed-in teacher cannot write another school classes', async () => {
    await assertFails(setDoc(doc(other(), 'schools/school-a/classes/hack'), { name: 'x' }));
  });
});
