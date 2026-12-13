/**
 * Live Firestore Emulator Security Rules Tests for Paystack `paymentRequests` & `paystackEvents`.
 */
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import fs from 'node:fs';
import path from 'node:path';

const hasEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const S = 'school-a';
const OTHER = 'school-b';

describe.skipIf(!hasEmulator)('Firestore Rules: Paystack paymentRequests & paystackEvents', () => {
  let env: RulesTestEnvironment;

  beforeAll(async () => {
    env = await initializeTestEnvironment({
      projectId: 'demo-gam-edu-paystack-rules',
      firestore: { rules: fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8') },
    });
  });

  afterAll(async () => {
    if (env) await env.cleanup();
  });

  beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      const people: Array<[string, string, string]> = [
        ['acc-1', S, 'Accountant'],
        ['dir-1', S, 'Director'],
        ['teacher-1', S, 'Teacher'],
        ['parent-1', S, 'Parent'],
        ['acc-b', OTHER, 'Accountant'],
      ];
      for (const [uid, schoolId, role] of people) {
        await setDoc(doc(db, 'users', uid), { schoolId, role });
        await setDoc(doc(db, 'staff', uid), { schoolId, role });
      }
      await setDoc(doc(db, 'paymentRequests', 'GAMMOMO_1'), {
        reference: 'GAMMOMO_1',
        schoolId: S,
        studentId: 'stu-1',
        providerStatus: 'awaiting_authorisation',
        postingStatus: 'unposted',
      });
      await setDoc(doc(db, 'paystackEvents', 'GAMMOMO_1'), {
        reference: 'GAMMOMO_1',
        schoolId: S,
      });
      await setDoc(doc(db, 'paystackSettlements', 'school-a_batch_1'), {
        schoolId: S,
        settlementDate: '2026-12-14',
        status: 'provider_reported_settled',
      });
    });
  });

  const as = (uid: string) => env.authenticatedContext(uid).firestore();

  it('allows own-school finance roles to read paymentRequests, denies cross-school/non-finance reads, and denies ALL client writes', async () => {
    await assertSucceeds(getDoc(doc(as('acc-1'), 'paymentRequests', 'GAMMOMO_1')));
    await assertSucceeds(getDoc(doc(as('dir-1'), 'paymentRequests', 'GAMMOMO_1')));
    await assertFails(getDoc(doc(as('acc-b'), 'paymentRequests', 'GAMMOMO_1')));
    await assertFails(getDoc(doc(as('teacher-1'), 'paymentRequests', 'GAMMOMO_1')));
    await assertFails(getDoc(doc(as('parent-1'), 'paymentRequests', 'GAMMOMO_1')));

    // All client writes denied (even Director)
    await assertFails(setDoc(doc(as('dir-1'), 'paymentRequests', 'GAMMOMO_FORGED'), { schoolId: S, providerStatus: 'success' }));
    await assertFails(updateDoc(doc(as('acc-1'), 'paymentRequests', 'GAMMOMO_1'), { providerStatus: 'success' }));
    await assertFails(updateDoc(doc(as('dir-1'), 'paymentRequests', 'GAMMOMO_1'), { postingStatus: 'posted' }));

    // paystackEvents completely server-only
    await assertFails(getDoc(doc(as('dir-1'), 'paystackEvents', 'GAMMOMO_1')));
    await assertFails(setDoc(doc(as('dir-1'), 'paystackEvents', 'GAMMOMO_2'), { schoolId: S }));

    // paystackSettlements: own-school finance read only, ALL client writes denied
    await assertSucceeds(getDoc(doc(as('dir-1'), 'paystackSettlements', 'school-a_batch_1')));
    await assertSucceeds(getDoc(doc(as('acc-1'), 'paystackSettlements', 'school-a_batch_1')));
    await assertFails(getDoc(doc(as('acc-b'), 'paystackSettlements', 'school-a_batch_1')));
    await assertFails(getDoc(doc(as('teacher-1'), 'paystackSettlements', 'school-a_batch_1')));
    await assertFails(setDoc(doc(as('dir-1'), 'paystackSettlements', 'forged_batch'), { schoolId: S, status: 'reconciled' }));
    await assertFails(updateDoc(doc(as('dir-1'), 'paystackSettlements', 'school-a_batch_1'), { status: 'reconciled' }));
  });
});
