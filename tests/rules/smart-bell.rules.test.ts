import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import {
  assertFails,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Smart School Bell Firestore Security Rules Suite.
 * Verifies effective permissions across ALL overlapping rules (including the bottom
 * SuperAdmin wildcard): schoolBellConfigs, schoolBellDevices (which stores device token hashes),
 * and schoolBellLogs MUST be strictly server-only (denied to every client SDK role).
 */
let testEnv: RulesTestEnvironment;

const COLLECTIONS = ['schoolBellConfigs', 'schoolBellDevices', 'schoolBellLogs'] as const;

describe('Smart School Bell — Server-Only Firestore Rules (Including Wildcard Exclusion)', () => {
  beforeAll(async () => {
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    testEnv = await initializeTestEnvironment({
      projectId: 'demo-gam-edu-smart-bell',
      firestore: { rules },
    });
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users/dir_a'), { uid: 'dir_a', role: 'Director', schoolId: 'sch_a' });
      await setDoc(doc(db, 'staff/dir_a'), { uid: 'dir_a', role: 'Director', schoolId: 'sch_a', isActive: true });
      await setDoc(doc(db, 'users/dir_b'), { uid: 'dir_b', role: 'Director', schoolId: 'sch_b' });
      await setDoc(doc(db, 'staff/dir_b'), { uid: 'dir_b', role: 'Director', schoolId: 'sch_b', isActive: true });
      await setDoc(doc(db, 'users/teacher_a'), { uid: 'teacher_a', role: 'Teacher', schoolId: 'sch_a' });
      await setDoc(doc(db, 'staff/teacher_a'), { uid: 'teacher_a', role: 'Teacher', schoolId: 'sch_a', isActive: true });
      await setDoc(doc(db, 'users/acct_a'), { uid: 'acct_a', role: 'Accountant', schoolId: 'sch_a' });
      await setDoc(doc(db, 'users/student_a'), { uid: 'student_a', role: 'Student', schoolId: 'sch_a' });
      await setDoc(doc(db, 'users/super_1'), { uid: 'super_1', role: 'SuperAdmin', schoolId: 'sch_a' });

      await setDoc(doc(db, 'schoolBellConfigs/sch_a'), {
        schoolId: 'sch_a',
        enabled: true,
        configVersion: 3,
      });
      await setDoc(doc(db, 'schoolBellDevices/dev_a1'), {
        schoolId: 'sch_a',
        deviceName: 'Office Bell PC',
        tokenHash: 'sha256_secret_hash_must_never_leak_to_client',
        status: 'active',
        isPrimary: true,
      });
      await setDoc(doc(db, 'schoolBellLogs/log_a1'), {
        schoolId: 'sch_a',
        kind: 'scheduled_ring',
        summary: 'Morning Assembly played',
      });
    });
  });

  const actors: Array<{ label: string; getDb: () => any }> = [
    { label: 'unauthenticated client', getDb: () => testEnv.unauthenticatedContext().firestore() },
    { label: 'Student (sch_a)', getDb: () => testEnv.authenticatedContext('student_a', { role: 'Student', schoolId: 'sch_a' }).firestore() },
    { label: 'Teacher (sch_a)', getDb: () => testEnv.authenticatedContext('teacher_a', { role: 'Teacher', schoolId: 'sch_a' }).firestore() },
    { label: 'Accountant (sch_a)', getDb: () => testEnv.authenticatedContext('acct_a', { role: 'Accountant', schoolId: 'sch_a' }).firestore() },
    { label: 'Director (same school sch_a)', getDb: () => testEnv.authenticatedContext('dir_a', { role: 'Director', schoolId: 'sch_a' }).firestore() },
    { label: 'Director (other school sch_b)', getDb: () => testEnv.authenticatedContext('dir_b', { role: 'Director', schoolId: 'sch_b' }).firestore() },
    { label: 'SuperAdmin (wildcard bypass probe)', getDb: () => testEnv.authenticatedContext('super_1', { role: 'SuperAdmin', schoolId: 'sch_a', email: 'superadmin@gam-edu.app' }).firestore() },
  ];

  for (const actor of actors) {
    it(`denies ${actor.label} all direct client read/list/create/update/delete on schoolBellConfigs, schoolBellDevices, and schoolBellLogs`, async () => {
      const db = actor.getDb();
      const docIds: Record<(typeof COLLECTIONS)[number], string> = {
        schoolBellConfigs: 'sch_a',
        schoolBellDevices: 'dev_a1',
        schoolBellLogs: 'log_a1',
      };

      for (const col of COLLECTIONS) {
        const existingRef = doc(db, `${col}/${docIds[col]}`);
        const newRef = doc(db, `${col}/injected_doc`);
        await assertFails(getDoc(existingRef));
        await assertFails(getDocs(query(collection(db, col), where('schoolId', '==', 'sch_a'))));
        await assertFails(setDoc(newRef, { schoolId: 'sch_a', injected: true }));
        await assertFails(updateDoc(existingRef, { tampered: true }));
        await assertFails(deleteDoc(existingRef));
      }
    });
  }
});
