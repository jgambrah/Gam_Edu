/**
 * D-053 audit roadmap R1 (Claude, independent): parents/{uid} and students/{uid} fallback and conflicting-profile cases.
 * Expectations were derived from the text of getUserRole()/getUserSchoolId() in firestore.rules BEFORE running:
 *   token claims > hard-coded super admin > staff/{uid} > users/{uid} > students/{uid} (schoolId only) > parents/{uid} (schoolId only).
 *   The first EXISTING profile document wins for each function; there is no fall-through on a missing field.
 * Synthetic emulator data only. Positive and negative controls are labelled.
 */
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import fs from 'node:fs';
import path from 'node:path';

const hasEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const A = 'school-a';
const B = 'school-b';

describe.skipIf(!hasEmulator)('D-053 R1: parent/student fallback and conflicting profiles', () => {
  let env: RulesTestEnvironment;
  beforeAll(async () => {
    env = await initializeTestEnvironment({
      projectId: 'demo-gam-edu-d053-r1',
      firestore: { rules: fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8') },
    });
  });
  afterAll(async () => { if (env) await env.cleanup(); });
  const ctx = (uid: string, claims: Record<string, unknown> = {}) => env.authenticatedContext(uid, claims).firestore();

  beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (c) => {
      const db = c.firestore();
      for (const col of ['budgets', 'inventory']) {
        await setDoc(doc(db, col, 'seed-a'), { schoolId: A, name: 'A' });
        await setDoc(doc(db, col, 'seed-b'), { schoolId: B, name: 'B' });
        await setDoc(doc(db, col, 'seed-legacy'), { name: 'legacy unstamped' });
      }
      // single-source profiles
      await setDoc(doc(db, 'students', 'stu-a'), { schoolId: A, name: 'Synthetic Student' });
      await setDoc(doc(db, 'parents', 'par-a'), { schoolId: A, name: 'Synthetic Parent' });
      // conflicts
      await setDoc(doc(db, 'staff', 'c-staffA-usersB'), { role: 'Accountant', schoolId: A });
      await setDoc(doc(db, 'users', 'c-staffA-usersB'), { role: 'Parent', schoolId: B });
      await setDoc(doc(db, 'staff', 'c-staffNoRole'), { schoolId: A });
      await setDoc(doc(db, 'users', 'c-staffNoRole'), { role: 'Accountant', schoolId: A });
      await setDoc(doc(db, 'staff', 'c-staffNoSchool'), { role: 'Accountant' });
      await setDoc(doc(db, 'users', 'c-staffNoSchool'), { role: 'Accountant', schoolId: A });
      await setDoc(doc(db, 'staff', 'c-staffA-studentB'), { role: 'Accountant', schoolId: A });
      await setDoc(doc(db, 'students', 'c-staffA-studentB'), { schoolId: B });
      await setDoc(doc(db, 'users', 'c-usersAcct-parentB'), { role: 'Accountant', schoolId: A });
      await setDoc(doc(db, 'parents', 'c-usersAcct-parentB'), { schoolId: B });
      await setDoc(doc(db, 'staff', 'c-tokenOverride'), { role: 'Accountant', schoolId: A });
      await setDoc(doc(db, 'users', 'c-onlyUsersAcct'), { role: 'Accountant', schoolId: A });
    });
  });

  it('students/{uid} only: school resolves but role is empty, so finance and inventory are denied in both schools', async () => {
    const s = ctx('stu-a');
    for (const col of ['budgets', 'inventory']) {
      await assertFails(getDoc(doc(s, col, 'seed-a')));
      await assertFails(getDoc(doc(s, col, 'seed-b')));
      await assertFails(getDoc(doc(s, col, 'seed-legacy')));
    }
  });

  it('parents/{uid} only: role is empty, so finance and inventory are denied in both schools', async () => {
    const p = ctx('par-a');
    for (const col of ['budgets', 'inventory']) {
      await assertFails(getDoc(doc(p, col, 'seed-a')));
      await assertFails(getDoc(doc(p, col, 'seed-b')));
      await assertFails(getDoc(doc(p, col, 'seed-legacy')));
    }
  });

  it('conflict staff(Accountant,A) vs users(Parent,B): staff wins for BOTH role and school', async () => {
    const u = ctx('c-staffA-usersB');
    await assertSucceeds(getDoc(doc(u, 'budgets', 'seed-a')));          // positive control
    await assertFails(getDoc(doc(u, 'budgets', 'seed-b')));             // negative control: users school ignored
  });

  it('conflict staff(no role) vs users(Accountant): no fall-through, role is empty, so access is denied (fails closed)', async () => {
    await assertFails(getDoc(doc(ctx('c-staffNoRole'), 'budgets', 'seed-a')));
  });

  it('conflict staff(Accountant, no schoolId) vs users(A): schoolId resolves to empty, same-school and unstamped legacy docs are denied', async () => {
    const u = ctx('c-staffNoSchool');
    await assertFails(getDoc(doc(u, 'budgets', 'seed-a')));
    await assertFails(getDoc(doc(u, 'budgets', 'seed-b')));
    await assertFails(getDoc(doc(u, 'budgets', 'seed-legacy'))); // key control: empty school must not match unstamped documents
  });

  it('conflict staff(Accountant,A) vs students(B): staff wins, school B is never reachable', async () => {
    const u = ctx('c-staffA-studentB');
    await assertSucceeds(getDoc(doc(u, 'budgets', 'seed-a')));
    await assertFails(getDoc(doc(u, 'budgets', 'seed-b')));
  });

  it('conflict users(Accountant,A) vs parents(B): users wins, school B is never reachable', async () => {
    const u = ctx('c-usersAcct-parentB');
    await assertSucceeds(getDoc(doc(u, 'budgets', 'seed-a')));
    await assertFails(getDoc(doc(u, 'budgets', 'seed-b')));
  });

  it('token claims override profile documents (role Parent claim defeats staff Accountant; school claim B defeats staff A)', async () => {
    await assertFails(getDoc(doc(ctx('c-tokenOverride', { role: 'Parent', schoolId: A }), 'budgets', 'seed-a')));
    await assertFails(getDoc(doc(ctx('c-tokenOverride', { role: 'Accountant', schoolId: B }), 'budgets', 'seed-a')));
    await assertSucceeds(getDoc(doc(ctx('c-tokenOverride', { role: 'Accountant', schoolId: B }), 'budgets', 'seed-b')));
  });

  it('mixed claims: role claim only (no schoolId claim) takes school from the profile document', async () => {
    await assertSucceeds(getDoc(doc(ctx('c-onlyUsersAcct', { role: 'Accountant' }), 'budgets', 'seed-a')));
    await assertFails(getDoc(doc(ctx('c-onlyUsersAcct', { role: 'Accountant' }), 'budgets', 'seed-b')));
  });

  it('profile removal: deleting staff/{uid} while a users/{uid} Accountant doc remains does NOT revoke access (characterisation)', async () => {
    await env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'staff', 'c-onlyUsersAcct'), { role: 'Teacher', schoolId: A }); });
    await assertFails(getDoc(doc(ctx('c-onlyUsersAcct'), 'budgets', 'seed-a')));       // staff Teacher wins: denied
    await env.withSecurityRulesDisabled(async (c) => { const { deleteDoc } = await import('firebase/firestore'); await deleteDoc(doc(c.firestore(), 'staff', 'c-onlyUsersAcct')); });
    await assertSucceeds(getDoc(doc(ctx('c-onlyUsersAcct'), 'budgets', 'seed-a')));     // users doc now governs: offboarding must remove ALL profile docs
  });
});
