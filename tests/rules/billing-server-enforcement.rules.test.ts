/**
 * Workstream B (BILL-35 / BILL-36 / BILL-40 / BILL-41) — Server-Only Billing Enforcement Rules Suite.
 *
 * Verifies against the live Firestore Emulator that:
 *  1. Direct client creation of scheduled/general bills (`Tuition Fee`, `Examination Fee`, `Other`,
 *     `classId: 'all'`) is DENIED even for school Accountants and Directors (must go via Admin SDK `/api/finance/billing/post`).
 *  2. Legitimate client creation of daily/termly Canteen & Transport service bills and Library Overdue Fines remains ALLOWED.
 *  3. Direct client writes to `schoolSettings/{schoolId}/feeSchedules`, `billingBatches`, `billingBatches/{id}/chunks`,
 *     and `billingLocks` are DENIED for all client roles (server-only via Admin SDK).
 *  4. Finance roles retain read access to their own school's `feeSchedules` and `billingBatches`; cross-school staff and
 *     non-finance roles are DENIED.
 */
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc } from 'firebase/firestore';
import fs from 'node:fs';
import path from 'node:path';

const hasEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const S = 'school-a';
const OTHER = 'school-b';

describe.skipIf(!hasEmulator)('Firestore Rules: Workstream B server-only billing enforcement', () => {
  let env: RulesTestEnvironment;

  beforeAll(async () => {
    env = await initializeTestEnvironment({
      projectId: 'demo-gam-edu-billing-server-enforce',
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
        ['lib-1', S, 'Librarian'],
        ['acc-b', OTHER, 'Accountant'],
        ['dir-b', OTHER, 'Director'],
      ];
      for (const [uid, schoolId, role] of people) {
        await setDoc(doc(db, 'users', uid), { schoolId, role });
        await setDoc(doc(db, 'staff', uid), { schoolId, role });
      }
      await setDoc(doc(db, 'schoolSettings', S, 'feeSchedules', 'sch-1'), {
        schoolId: S,
        feeType: 'Tuition Fee',
        status: 'Approved',
        defaultAmount: 450,
      });
      await setDoc(doc(db, 'billingBatches', 'batch-1'), {
        schoolId: S,
        status: 'completed',
        postedCount: 10,
      });
      await setDoc(doc(db, 'billingBatches', 'batch-1', 'chunks', '0000'), {
        index: 0,
        lines: [],
      });
      await setDoc(doc(db, 'billingLocks', `${S}__lock1`), {
        schoolId: S,
        status: 'active',
      });
      await setDoc(doc(db, 'financialRecords', 'paid-bill-1'), {
        schoolId: S,
        studentId: 'stu-1',
        type: 'Tuition Fee',
        billedAmount: 450,
        amountPaid: 450,
        status: 'Paid',
      });
      await setDoc(doc(db, 'financialRecords', 'partial-bill-1'), {
        schoolId: S,
        studentId: 'stu-1',
        type: 'Tuition Fee',
        billedAmount: 450,
        amountPaid: 100,
        status: 'Partially Paid',
      });
    });
  });

  const as = (uid: string) => env.authenticatedContext(uid).firestore();

  it('denies direct client creation of scheduled/tuition/general bills even for Accountants and Directors', async () => {
    const tuition = {
      schoolId: S,
      studentId: 'stu-1',
      studentName: 'Ama',
      classId: 'cls-1',
      type: 'Tuition Fee',
      billedAmount: 450,
      amountPaid: 0,
      waiverAmount: 0,
      status: 'Unpaid',
    };
    await assertFails(setDoc(doc(as('acc-1'), 'financialRecords', 'direct-tuition-1'), tuition));
    await assertFails(setDoc(doc(as('dir-1'), 'financialRecords', 'direct-tuition-2'), tuition));
    await assertFails(
      setDoc(doc(as('dir-1'), 'financialRecords', 'direct-exam-1'), { ...tuition, type: 'Examination Fee' }),
    );
    await assertFails(
      setDoc(doc(as('acc-1'), 'financialRecords', 'direct-all-1'), { ...tuition, classId: 'all', type: 'Other' }),
    );
  });

  it('preserves legitimate client creation of termly canteen/transport service bills and library fines', async () => {
    await assertSucceeds(
      setDoc(doc(as('acc-1'), 'financialRecords', 'termly-canteen-1'), {
        schoolId: S,
        studentId: 'stu-1',
        studentName: 'Ama',
        classId: 'cls-1',
        type: 'Canteen Fee (Termly)',
        billedAmount: 300,
        amountPaid: 0,
        waiverAmount: 0,
        status: 'Unpaid',
      }),
    );
    await assertSucceeds(
      setDoc(doc(as('lib-1'), 'financialRecords', 'lib-fine-1'), {
        schoolId: S,
        studentId: 'stu-1',
        studentName: 'Ama',
        feeType: 'Library Overdue Fine',
        description: 'Overdue book',
        billedAmount: 5,
        amountPaid: 0,
        waiverAmount: 0,
        status: 'Unpaid',
      }),
    );
  });

  it('enforces server-only writes on feeSchedules, billingBatches, chunks, and billingLocks with tenant-scoped reads', async () => {
    // Fee schedules: own finance staff can read, NOBODY can write directly from client
    await assertSucceeds(getDoc(doc(as('acc-1'), 'schoolSettings', S, 'feeSchedules', 'sch-1')));
    await assertSucceeds(getDoc(doc(as('dir-1'), 'schoolSettings', S, 'feeSchedules', 'sch-1')));
    await assertFails(getDoc(doc(as('acc-b'), 'schoolSettings', S, 'feeSchedules', 'sch-1')));
    await assertFails(getDoc(doc(as('teacher-1'), 'schoolSettings', S, 'feeSchedules', 'sch-1')));
    await assertFails(setDoc(doc(as('dir-1'), 'schoolSettings', S, 'feeSchedules', 'sch-forged'), { schoolId: S, status: 'Approved', defaultAmount: 1 }));
    await assertFails(setDoc(doc(as('acc-1'), 'schoolSettings', S, 'feeSchedules', 'sch-forged2'), { schoolId: S, status: 'Approved', defaultAmount: 1 }));

    // Billing batches: own finance staff can read, NOBODY can write, chunks are completely denied
    await assertSucceeds(getDoc(doc(as('acc-1'), 'billingBatches', 'batch-1')));
    await assertFails(getDoc(doc(as('acc-b'), 'billingBatches', 'batch-1')));
    await assertFails(getDoc(doc(as('teacher-1'), 'billingBatches', 'batch-1')));
    await assertFails(setDoc(doc(as('dir-1'), 'billingBatches', 'batch-forged'), { schoolId: S, status: 'completed' }));
    await assertFails(getDoc(doc(as('dir-1'), 'billingBatches', 'batch-1', 'chunks', '0000')));
    await assertFails(setDoc(doc(as('dir-1'), 'billingBatches', 'batch-1', 'chunks', '0001'), { index: 1 }));

    // Billing locks: completely server-only (no client read or write)
    await assertFails(getDoc(doc(as('dir-1'), 'billingLocks', `${S}__lock1`)));
    await assertFails(setDoc(doc(as('dir-1'), 'billingLocks', `${S}__lock2`), { schoolId: S, status: 'active' }));
  });

  it('refuses destructive deletion of paid or partially paid financialRecords even for Directors (Section 3 / 5G)', async () => {
    await assertFails(deleteDoc(doc(as('dir-1'), 'financialRecords', 'paid-bill-1')));
    await assertFails(deleteDoc(doc(as('acc-1'), 'financialRecords', 'paid-bill-1')));
    await assertFails(deleteDoc(doc(as('dir-1'), 'financialRecords', 'partial-bill-1')));
    await assertFails(deleteDoc(doc(as('acc-1'), 'financialRecords', 'partial-bill-1')));
  });
});
