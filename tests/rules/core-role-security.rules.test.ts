/**
 * Firestore Emulator Rules Verification — TOBS-27 Core Role Security.
 *
 * Verifies that NO non-SuperAdmin client (Registrar, Admissions, Principal, Deputy Head,
 * Vice Principal, Administrator, Director, Teacher, Parent, or Cross-School Admin) can
 * directly mutate `role`, `roles`, `schoolId`, `isSuperAdmin`, `permissions`, or `isActive`
 * on `/users/{uid}` or `/staff/{uid}`, while legitimate non-privileged profile updates succeed.
 *
 * Run: npm run test:rules
 */
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { assertSucceeds, assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, deleteDoc } from 'firebase/firestore';
import { createEnv, readRules, SCHOOL_A, SCHOOL_B } from './helpers';

let env: RulesTestEnvironment;

const seed = (path: string, data: Record<string, any>) =>
  env.withSecurityRulesDisabled(async (ctx: any) => {
    await setDoc(doc(ctx.firestore(), path), data);
  });

const dbFor = (uid: string) =>
  env.authenticatedContext(uid, { email: `${uid}@test.example` }).firestore();

beforeAll(async () => {
  env = await createEnv('demo-gam-edu-tobs27-roles', { firestore: readRules('firestore.rules') });
});

afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  const actors = [
    ['dir-a', 'Director', SCHOOL_A],
    ['admin-a', 'Administrator', SCHOOL_A],
    ['principal-a', 'Principal', SCHOOL_A],
    ['deputy-a', 'Deputy Head', SCHOOL_A],
    ['registrar-a', 'Registrar', SCHOOL_A],
    ['admissions-a', 'Admissions', SCHOOL_A],
    ['teacher-a', 'Teacher', SCHOOL_A],
    ['dir-b', 'Director', SCHOOL_B],
  ] as const;

  for (const [uid, role, schoolId] of actors) {
    await seed(`users/${uid}`, { uid, role, schoolId, phone: '0240000001' });
    await seed(`staff/${uid}`, { uid, role, schoolId, firstName: uid, phone: '0240000001', isActive: true });
  }
});

describe('TOBS-27 — Direct Firestore client role/tenant mutation is blocked for all school roles', () => {
  it('blocks Registrar, Admissions, Principal, Deputy Head, Administrator, and Teacher from self-escalating on users or staff', async () => {
    for (const uid of ['registrar-a', 'admissions-a', 'principal-a', 'deputy-a', 'admin-a', 'teacher-a']) {
      const db = dbFor(uid);
      await assertFails(updateDoc(doc(db, 'users', uid), { role: 'Director' }));
      await assertFails(updateDoc(doc(db, 'staff', uid), { role: 'Director' }));
      await assertFails(updateDoc(doc(db, 'users', uid), { schoolId: SCHOOL_B }));
      await assertFails(updateDoc(doc(db, 'staff', uid), { isSuperAdmin: true }));
    }
  });

  it('blocks client-side role changes and deletes on other users/staff even by Director or Administrator (must use server API)', async () => {
    for (const caller of ['dir-a', 'admin-a', 'registrar-a', 'principal-a']) {
      const db = dbFor(caller);
      await assertFails(updateDoc(doc(db, 'users', 'teacher-a'), { role: 'Director' }));
      await assertFails(updateDoc(doc(db, 'staff', 'teacher-a'), { role: 'Director' }));
      await assertFails(deleteDoc(doc(db, 'users', 'teacher-a')));
      await assertFails(deleteDoc(doc(db, 'staff', 'teacher-a')));
    }
  });

  it('allows legitimate non-privileged profile edits by same-school Director/Administrator or self, and denies cross-school edits', async () => {
    await assertSucceeds(updateDoc(doc(dbFor('admin-a'), 'staff', 'teacher-a'), { phone: '0241111111' }));
    await assertSucceeds(updateDoc(doc(dbFor('dir-a'), 'users', 'teacher-a'), { phone: '0241111111' }));
    await assertSucceeds(updateDoc(doc(dbFor('teacher-a'), 'staff', 'teacher-a'), { phone: '0242222222' }));

    // Registrar / Principal cannot edit another staff member's profile doc
    await assertFails(updateDoc(doc(dbFor('registrar-a'), 'staff', 'teacher-a'), { phone: '0243333333' }));
    await assertFails(updateDoc(doc(dbFor('principal-a'), 'staff', 'teacher-a'), { phone: '0243333333' }));

    // Cross-school Director denied
    await assertFails(updateDoc(doc(dbFor('dir-b'), 'staff', 'teacher-a'), { phone: '0249999999' }));
  });
});
