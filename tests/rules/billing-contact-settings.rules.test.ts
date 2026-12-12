/**
 * Term Bill billing settings are server-only (audit AUD-FIN-07 / AUD-FIN-09). Run with the Firestore emulator:
 *   npm run test:rules
 * Synthetic data only.
 */
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, deleteDoc, getDoc } from 'firebase/firestore';
import fs from 'node:fs';
import path from 'node:path';

const hasEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const S = 'school-a';
const OTHER = 'school-b';
const PROTECTED = [
  'billingContactPhone', 'billingContactEmail', 'billingContactDesignation', 'billingContactHours', 'accountsContact',
  'billPaymentInstructions', 'billNotes', 'showBillingAppreciation', 'billingAppreciationMessage',
  'billingContactUpdatedAt', 'billingContactUpdatedBy',
];

describe.skipIf(!hasEmulator)('Firestore Rules: Term Bill billing settings are server-only', () => {
  let env: RulesTestEnvironment;
  beforeAll(async () => {
    env = await initializeTestEnvironment({ projectId: 'demo-gam-edu-billing-contact', firestore: { rules: fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8') } });
  });
  afterAll(async () => { if (env) await env.cleanup(); });

  beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      const people: Array<[string, string, string]> = [
        ['dir-1', S, 'Director'], ['admin-1', S, 'Administrator'], ['acc-1', S, 'Accountant'], ['bursar-1', S, 'Bursar'],
        ['teacher-1', S, 'Teacher'], ['parent-1', S, 'Parent'], ['dir-b', OTHER, 'Director'], ['acc-b', OTHER, 'Accountant'],
      ];
      for (const [uid, schoolId, role] of people) {
        await setDoc(doc(db, 'users', uid), { schoolId, role });
        if (role !== 'Parent') await setDoc(doc(db, 'staff', uid), { schoolId, role });
      }
      await setDoc(doc(db, 'schoolSettings', S), {
        schoolId: S, academicYear: '2026-2027', term: 'Second Term', policy: 'warn',
        billPaymentInstructions: 'Pay at the accounts office', accountsContact: '030 000 0000', billingContactPhone: '030 000 0000',
      });
      await setDoc(doc(db, 'schoolSettings', S, 'rates', 'canteen'), { dailyRate: 6 });
    });
  });

  const as = (uid: string) => env.authenticatedContext(uid).firestore();

  for (const uid of ['dir-1', 'admin-1', 'acc-1', 'bursar-1']) {
    it(`${uid}: cannot change any protected billing field directly`, async () => {
      for (const f of PROTECTED) {
        await assertFails(updateDoc(doc(as(uid), 'schoolSettings', S), { [f]: f === 'showBillingAppreciation' ? false : 'forged' }));
      }
    });
  }

  it('finance staff still update unrelated finance settings (existing Finance Settings operations)', async () => {
    await assertSucceeds(setDoc(doc(as('acc-1'), 'schoolSettings', S), { termlyRate: 50 }, { merge: true }));
    await assertSucceeds(setDoc(doc(as('dir-1'), 'schoolSettings', S), { academicYear: '2026-2027', term: 'Second Term' }, { merge: true }));
    await assertSucceeds(setDoc(doc(as('acc-1'), 'schoolSettings', S, 'rates', 'canteen'), { dailyRate: 7 }, { merge: true }));
  });

  it('a merge write that repeats the current billing values unchanged is allowed (School Profile-style save)', async () => {
    await assertSucceeds(setDoc(doc(as('admin-1'), 'schoolSettings', S), { billPaymentInstructions: 'Pay at the accounts office', name: 'X' }, { merge: true }));
  });

  it('creating a settings document carrying a protected field is refused; without one it is allowed', async () => {
    await env.withSecurityRulesDisabled(async ctx => { await deleteDoc(doc(ctx.firestore(), 'schoolSettings', S)); });
    await assertFails(setDoc(doc(as('dir-1'), 'schoolSettings', S), { schoolId: S, billNotes: 'x' }));
    await assertSucceeds(setDoc(doc(as('dir-1'), 'schoolSettings', S), { schoolId: S, term: 'Second Term' }));
  });

  it('teachers, parents and other schools cannot write; only super admin may delete the document', async () => {
    await assertFails(setDoc(doc(as('teacher-1'), 'schoolSettings', S), { termlyRate: 1 }, { merge: true }));
    await assertFails(setDoc(doc(as('parent-1'), 'schoolSettings', S), { termlyRate: 1 }, { merge: true }));
    await assertFails(setDoc(doc(as('dir-b'), 'schoolSettings', S), { termlyRate: 1 }, { merge: true }));
    await assertFails(setDoc(doc(as('acc-b'), 'schoolSettings', S), { termlyRate: 1 }, { merge: true }));
    await assertFails(deleteDoc(doc(as('dir-1'), 'schoolSettings', S)));
    await assertFails(deleteDoc(doc(as('acc-1'), 'schoolSettings', S)));
  });

  it('reads are unchanged (any signed-in user; pre-existing AUD-FIN-20)', async () => {
    await assertSucceeds(getDoc(doc(as('parent-1'), 'schoolSettings', S)));
  });
});
