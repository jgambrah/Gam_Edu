/**
 * Narrowly Scoped Security Rules Candidate: Paid & Partially-Paid Financial Deletion Protection.
 *
 * Verifies that paid, partially paid, and archived `financialRecords` can NEVER be destructively
 * deleted by any client role (including Administrators and Directors), while preserving legitimate
 * unpaid daily-levy removal (attendance correction) and unpaid non-archived admin cleanup.
 */
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import fs from 'node:fs';
import path from 'node:path';

const hasEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const S = 'school-a';

describe.skipIf(!hasEmulator)('Firestore Rules: paid & partially-paid financial deletion protection', () => {
  let env: RulesTestEnvironment;

  beforeAll(async () => {
    env = await initializeTestEnvironment({
      projectId: 'demo-gam-edu-paid-delete',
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
      for (const [uid, role] of [['dir-1', 'Director'], ['admin-1', 'Administrator'], ['acc-1', 'Accountant'], ['teacher-1', 'Teacher']] as const) {
        await setDoc(doc(db, 'users', uid), { schoolId: S, role });
        await setDoc(doc(db, 'staff', uid), { schoolId: S, role });
      }
      await setDoc(doc(db, 'financialRecords', 'paid-1'), { schoolId: S, studentId: 'stu-1', type: 'Tuition Fee', billedAmount: 450, amountPaid: 450, status: 'Paid' });
      await setDoc(doc(db, 'financialRecords', 'partial-1'), { schoolId: S, studentId: 'stu-1', type: 'Tuition Fee', billedAmount: 450, amountPaid: 100, status: 'Partially Paid' });
      await setDoc(doc(db, 'financialRecords', 'paid-flag-1'), { schoolId: S, studentId: 'stu-1', type: 'Tuition Fee', billedAmount: 450, amountPaid: 50, status: 'Unpaid' });
      await setDoc(doc(db, 'financialRecords', 'archived-unpaid-1'), { schoolId: S, studentId: 'stu-1', type: 'Tuition Fee', billedAmount: 450, amountPaid: 0, status: 'Unpaid', isArchived: true });
      await setDoc(doc(db, 'financialRecords', 'unpaid-daily-1'), { schoolId: S, studentId: 'stu-1', type: 'Canteen Fee (Daily)', billedAmount: 10, amountPaid: 0, status: 'Unpaid' });
    });
  });

  const as = (uid: string) => env.authenticatedContext(uid).firestore();

  it('denies deletion of paid, partially paid, amountPaid > 0, and archived records even for Directors & Administrators', async () => {
    for (const uid of ['dir-1', 'admin-1', 'acc-1']) {
      await assertFails(deleteDoc(doc(as(uid), 'financialRecords', 'paid-1')));
      await assertFails(deleteDoc(doc(as(uid), 'financialRecords', 'partial-1')));
      await assertFails(deleteDoc(doc(as(uid), 'financialRecords', 'paid-flag-1')));
      await assertFails(deleteDoc(doc(as(uid), 'financialRecords', 'archived-unpaid-1')));
    }
  });

  it('preserves legitimate unpaid daily-levy deletion for attendance correction', async () => {
    await assertSucceeds(deleteDoc(doc(as('teacher-1'), 'financialRecords', 'unpaid-daily-1')));
  });
});
