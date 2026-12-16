/**
 * ACAD-22 — Bonus-mark policy governance, verified through the real Firestore security boundary (emulator).
 *
 *  - Role matrix: only director / owner / administrator / admin may change `schoolSettings.allowBonusMarks`.
 *  - Finance-only roles (accountant, bursar, cashier, finance) and every other role are denied, but keep their
 *    legitimate finance-settings access.
 *  - Cross-school writers are denied.
 *  - Every change of the policy MUST strictly advance `academicConfigVersion` (so cached Master Sheet snapshots
 *    built under the previous policy become unusable). A write that omits, repeats or lowers the version fails,
 *    for every role, including an authorised manager.
 */
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { assertSucceeds, assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
import { createEnv, readRules, SCHOOL_A, SCHOOL_B } from './helpers';

let env: RulesTestEnvironment;

const seed = (path: string, data: Record<string, any>) =>
  env.withSecurityRulesDisabled(async (ctx: any) => {
    await setDoc(doc(ctx.firestore(), path), data);
  });
const dbFor = (uid: string) => env.authenticatedContext(uid, { email: `${uid}@test.example` }).firestore();
const settings = (uid: string) => doc(dbFor(uid), 'schoolSettings', SCHOOL_A);

beforeAll(async () => {
  env = await createEnv('demo-gam-edu-academic-bonus-policy', { firestore: readRules('firestore.rules') });
});
afterAll(async () => {
  await env?.cleanup();
});

const MANAGERS = [['dir-a', 'Director'], ['owner-a', 'Owner'], ['admin-a', 'Administrator'], ['adm-a', 'Admin']] as const;
const FINANCE_ONLY = [['accountant-a', 'Accountant'], ['bursar-a', 'Bursar'], ['cashier-a', 'Cashier'], ['finance-a', 'Finance']] as const;
const OTHERS = [['principal-a', 'Principal'], ['registrar-a', 'Registrar'], ['teacher-a', 'Teacher'], ['parent-a', 'Parent'], ['student-a', 'Student']] as const;

beforeEach(async () => {
  await env.clearFirestore();
  const actors = [
    ...MANAGERS.map(([u, r]) => [u, r, SCHOOL_A] as const),
    ...FINANCE_ONLY.map(([u, r]) => [u, r, SCHOOL_A] as const),
    ...OTHERS.map(([u, r]) => [u, r, SCHOOL_A] as const),
    ['dir-b', 'Director', SCHOOL_B] as const,
    ['admin-b', 'Administrator', SCHOOL_B] as const,
  ];
  for (const [uid, role, schoolId] of actors) {
    await seed(`users/${uid}`, { uid, role, schoolId });
    await seed(`staff/${uid}`, { uid, role, schoolId, isActive: true });
  }
  await seed(`schoolSettings/${SCHOOL_A}`, { schoolId: SCHOOL_A, allowBonusMarks: false, academicConfigVersion: 1, smsSenderId: 'OLD' });
});

describe('ACAD-22 — who may change the bonus policy', () => {
  for (const [uid, role] of MANAGERS) {
    it(`${role} (${uid}) may change it when the version advances`, async () => {
      await assertSucceeds(updateDoc(settings(uid), { allowBonusMarks: true, academicConfigVersion: 2 }));
    });
  }
  for (const [uid, role] of [...FINANCE_ONLY, ...OTHERS]) {
    it(`${role} (${uid}) cannot change it, even with a version bump`, async () => {
      await assertFails(updateDoc(settings(uid), { allowBonusMarks: true, academicConfigVersion: 2 }));
      await assertFails(updateDoc(settings(uid), { allowBonusMarks: true }));
    });
  }
  it('a Director or Administrator of another school cannot change it', async () => {
    await assertFails(updateDoc(settings('dir-b'), { allowBonusMarks: true, academicConfigVersion: 2 }));
    await assertFails(updateDoc(settings('admin-b'), { allowBonusMarks: true, academicConfigVersion: 2 }));
  });
  it('finance roles keep their legitimate finance-settings access (no collateral lockout)', async () => {
    for (const [uid] of FINANCE_ONLY) {
      await assertSucceeds(updateDoc(settings(uid), { smsSenderId: `S-${uid}` }));
    }
    await assertSucceeds(setDoc(settings('accountant-a'), { termlyRate: 50 }, { merge: true }));
  });
  it('a finance role cannot smuggle the policy inside an otherwise legitimate write', async () => {
    await assertFails(updateDoc(settings('accountant-a'), { smsSenderId: 'X', allowBonusMarks: true, academicConfigVersion: 2 }));
    await assertFails(setDoc(settings('bursar-a'), { allowBonusMarks: true, academicConfigVersion: 2 }, { merge: true }));
  });
});

describe('ACAD-22 — a policy change must advance academicConfigVersion', () => {
  for (const [uid, role] of MANAGERS) {
    it(`${role} cannot change the policy without bumping the version`, async () => {
      await assertFails(updateDoc(settings(uid), { allowBonusMarks: true }));
    });
  }
  it('repeating or lowering the version is rejected', async () => {
    await assertFails(updateDoc(settings('dir-a'), { allowBonusMarks: true, academicConfigVersion: 1 }));
    await assertFails(updateDoc(settings('dir-a'), { allowBonusMarks: true, academicConfigVersion: 0 }));
  });
  it('a non-numeric version is rejected', async () => {
    await assertFails(updateDoc(settings('dir-a'), { allowBonusMarks: true, academicConfigVersion: '2' }));
    await assertFails(updateDoc(settings('dir-a'), { allowBonusMarks: true, academicConfigVersion: null }));
  });
  it('a strictly greater version succeeds, and a following change must advance again', async () => {
    await assertSucceeds(updateDoc(settings('dir-a'), { allowBonusMarks: true, academicConfigVersion: 2 }));
    await assertFails(updateDoc(settings('dir-a'), { allowBonusMarks: false, academicConfigVersion: 2 }));
    await assertSucceeds(updateDoc(settings('admin-a'), { allowBonusMarks: false, academicConfigVersion: 3 }));
  });
  it('setting the same value again does not require a bump (no change to the policy)', async () => {
    await assertSucceeds(updateDoc(settings('dir-a'), { allowBonusMarks: false, smsSenderId: 'SAME' }));
  });
  it('creating settings with a policy requires a version of at least 1', async () => {
    await env.withSecurityRulesDisabled(async (ctx: any) => {
      const { deleteDoc } = await import('firebase/firestore');
      await deleteDoc(doc(ctx.firestore(), 'schoolSettings', SCHOOL_A));
    });
    await assertFails(setDoc(settings('dir-a'), { schoolId: SCHOOL_A, allowBonusMarks: true }));
    await assertFails(setDoc(settings('dir-a'), { schoolId: SCHOOL_A, allowBonusMarks: true, academicConfigVersion: 0 }));
    await assertSucceeds(setDoc(settings('dir-a'), { schoolId: SCHOOL_A, allowBonusMarks: true, academicConfigVersion: 1 }));
  });
  it('unrelated settings edits by managers are unaffected by the version rule', async () => {
    await assertSucceeds(updateDoc(settings('dir-a'), { term: 'Second Term' }));
    await assertSucceeds(updateDoc(settings('admin-a'), { academicYear: '2026-2027' }));
  });
});
