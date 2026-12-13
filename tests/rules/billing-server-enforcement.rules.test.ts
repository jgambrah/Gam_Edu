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
import { arrayUnion, deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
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
      await setDoc(doc(db, 'financialRecords', 'posted-unpaid-1'), {
        schoolId: S,
        studentId: 'stu-1',
        type: 'Tuition Fee',
        academicYear: '2026-2027',
        term: 'Second Term',
        termId: '2026-2027::Second Term',
        billedAmount: 500,
        grossAmount: 500,
        discountAmount: 0,
        amountPaid: 0,
        waiverAmount: 0,
        status: 'Unpaid',
        isArchived: false,
        isOpeningBalance: false,
        isCarryForward: false,
        batchId: 'batch-1',
        billingKey: '2026-2027::Second Term|stu-1|Tuition Fee|term',
        scheduleId: 'sch-1',
        scheduleVersion: 1,
        occurrenceKey: 'term',
      });
      await setDoc(doc(db, 'financialRecords', 'credit-source-1'), {
        schoolId: S,
        studentId: 'stu-1',
        type: 'Tuition Fee',
        billedAmount: 200,
        amountPaid: 350,
        waiverAmount: 0,
        status: 'Paid',
        creditAllocations: [],
      });
      await setDoc(doc(db, 'financialRecords', 'canteen-stu-1-2026-10-12'), {
        schoolId: S,
        studentId: 'stu-1',
        type: 'Canteen Fee (Daily)',
        billedAmount: 10,
        amountPaid: 0,
        waiverAmount: 0,
        status: 'Unpaid',
        voided: false,
      });
      await setDoc(doc(db, 'tills', 'till-acc-open'), {
        schoolId: S,
        accountantId: 'acc-1',
        status: 'Open',
      });
      await setDoc(doc(db, 'tills', 'till-acc-submitted'), {
        schoolId: S,
        accountantId: 'acc-1',
        status: 'Submitted',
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

  it('refuses destructive deletion of paid, partially paid, or server-posted financialRecords even for Directors (Section 3 / 5G / AUD-FIN-35)', async () => {
    await assertFails(deleteDoc(doc(as('dir-1'), 'financialRecords', 'paid-bill-1')));
    await assertFails(deleteDoc(doc(as('acc-1'), 'financialRecords', 'paid-bill-1')));
    await assertFails(deleteDoc(doc(as('dir-1'), 'financialRecords', 'partial-bill-1')));
    await assertFails(deleteDoc(doc(as('acc-1'), 'financialRecords', 'partial-bill-1')));
    // AUD-FIN-35: Unpaid server-posted bills carrying batchId/billingKey cannot be hard-deleted by Admin/Director
    await assertFails(deleteDoc(doc(as('dir-1'), 'financialRecords', 'posted-unpaid-1')));
    await assertFails(deleteDoc(doc(as('acc-1'), 'financialRecords', 'posted-unpaid-1')));
  });

  it('AUD-FIN-02: denies direct client modification of core financial fields and unauthorised reversal statuses', async () => {
    const deniedPatches: Array<[string, Record<string, any>]> = [
      ['billedAmount', { billedAmount: 10 }],
      ['grossAmount', { grossAmount: 10 }],
      ['discountAmount', { discountAmount: 200 }],
      ['type', { type: 'Other' }],
      ['studentId', { studentId: 'stu-2' }],
      ['academicYear', { academicYear: '2025-2026' }],
      ['term', { term: 'First Term' }],
      ['termId', { termId: '2025-2026::First Term' }],
      ['isArchived', { isArchived: true }],
      ['isOpeningBalance', { isOpeningBalance: true }],
      ['isCarryForward', { isCarryForward: true }],
      ['batchId', { batchId: 'forged-batch' }],
      ['billingKey', { billingKey: 'forged-key' }],
      ['scheduleId', { scheduleId: 'forged-sch' }],
      ['scheduleVersion', { scheduleVersion: 99 }],
      ['occurrenceKey', { occurrenceKey: 'inst-2' }],
      ['status->Reversed', { status: 'Reversed' }],
      ['status->Void', { status: 'Void' }],
      ['status->Voided', { status: 'Voided' }],
      ['status->Cancelled', { status: 'Cancelled' }],
      ['status->Canceled', { status: 'Canceled' }],
    ];
    for (const [, patch] of deniedPatches) {
      await assertFails(updateDoc(doc(as('acc-1'), 'financialRecords', 'posted-unpaid-1'), patch));
      await assertFails(updateDoc(doc(as('dir-1'), 'financialRecords', 'posted-unpaid-1'), patch));
    }
  });

  it('AUD-FIN-02: preserves legitimate payment+receipt, Director waiver, Pending Reversal, credit allocation, and daily void/restore flows', async () => {
    // 1. Legitimate payment + receipt batch by Accountant
    const payDb = as('acc-1');
    const payBatch = writeBatch(payDb);
    payBatch.update(doc(payDb, 'financialRecords', 'posted-unpaid-1'), {
      amountPaid: 200,
      status: 'Unpaid',
      lastPaymentDate: serverTimestamp(),
      paymentNarration: 'Part payment',
      lastPaymentId: 'RCPT-001',
    });
    payBatch.set(doc(payDb, 'financialRecords', 'posted-unpaid-1', 'payments', 'RCPT-001'), {
      id: 'RCPT-001',
      schoolId: S,
      studentId: 'stu-1',
      amount: 200,
      method: 'Cash',
      paidAt: serverTimestamp(),
    });
    await assertSucceeds(payBatch.commit());

    // 2. Legitimate Pending Reversal request by Accountant
    await assertSucceeds(
      updateDoc(doc(payDb, 'financialRecords', 'posted-unpaid-1'), {
        status: 'Pending Reversal',
        statusBeforeReversal: 'Unpaid',
        reversalReason: 'Cashier entered wrong receipt',
        reversalRequestedAt: serverTimestamp(),
      }),
    );

    // 3. Legitimate Reversal rejection by Director
    const dirDb = as('dir-1');
    await assertSucceeds(
      updateDoc(doc(dirDb, 'financialRecords', 'posted-unpaid-1'), {
        status: 'Unpaid',
        reversalRejectedAt: serverTimestamp(),
      }),
    );

    // 4. Legitimate Director waiver approval
    await assertSucceeds(
      updateDoc(doc(dirDb, 'financialRecords', 'posted-unpaid-1'), {
        waiverAmount: 50,
        waiverReason: 'Sibling scholarship',
        status: 'Unpaid',
      }),
    );

    // 5. Legitimate Credit Allocation from overpaid bill to unpaid bill
    const allocBatch = writeBatch(payDb);
    allocBatch.update(doc(payDb, 'financialRecords', 'credit-source-1'), {
      amountPaid: 250,
      status: 'Paid',
      creditAllocations: arrayUnion({ toOthers: 100, at: '2026-12-12T10:00:00Z', by: 'acc-1' }),
    });
    allocBatch.update(doc(payDb, 'financialRecords', 'posted-unpaid-1'), {
      amountPaid: 300,
      status: 'Unpaid',
      creditAllocations: arrayUnion({
        fromRecordId: 'credit-source-1',
        amount: 100,
        at: '2026-12-12T10:00:00Z',
        by: 'acc-1',
      }),
    });
    await assertSucceeds(allocBatch.commit());

    // 6. Legitimate Daily Service Bill void by Teacher (absence correction)
    const teacherDb = as('teacher-1');
    await assertSucceeds(
      updateDoc(doc(teacherDb, 'financialRecords', 'canteen-stu-1-2026-10-12'), {
        billedAmount: 0,
        originalBilledAmount: 10,
        waiverAmount: 0,
        originalWaiverAmount: 0,
        status: 'Paid',
        voided: true,
        voidReason: 'Marked Absent',
        voidedAt: serverTimestamp(),
      }),
    );
  });

  it('AUD-FIN-39 & AUD-FIN-40: freezes lifecycle/void fields, enforces amount-consistent status, and restricts reversal completion', async () => {
    const accDb = as('acc-1');
    const dirDb = as('dir-1');
    const teacherDb = as('teacher-1');

    // 1. Newly frozen lifecycle fields denied for both Accountant and Director
    const frozenPatches: Array<Record<string, any>> = [
      { voided: true },
      { voidReason: 'fake' },
      { originalBilledAmount: 10 },
      { originalWaiverAmount: 5 },
      { createdBy: 'spoof' },
      { schoolId: OTHER },
    ];
    for (const patch of frozenPatches) {
      await assertFails(updateDoc(doc(accDb, 'financialRecords', 'posted-unpaid-1'), patch));
      await assertFails(updateDoc(doc(dirDb, 'financialRecords', 'posted-unpaid-1'), patch));
    }

    // 2. Marking an unpaid bill Paid without payment is DENIED (AUD-FIN-39)
    await assertFails(updateDoc(doc(accDb, 'financialRecords', 'posted-unpaid-1'), { status: 'Paid' }));
    await assertFails(updateDoc(doc(dirDb, 'financialRecords', 'posted-unpaid-1'), { status: 'Paid' }));

    // 3. Requesting Pending Reversal on an unpaid bill (amountPaid == 0) is DENIED (AUD-FIN-40 / AUD-FIN-39)
    await assertFails(
      updateDoc(doc(accDb, 'financialRecords', 'posted-unpaid-1'), {
        status: 'Pending Reversal',
        statusBeforeReversal: 'Unpaid',
        reversalReason: 'No receipt exists',
      }),
    );

    // 4. Daily void with arbitrary non-zero billedAmount is DENIED (AUD-FIN-39)
    await assertFails(
      updateDoc(doc(teacherDb, 'financialRecords', 'canteen-stu-1-2026-10-12'), {
        billedAmount: 5,
        originalBilledAmount: 10,
        waiverAmount: 0,
        originalWaiverAmount: 0,
        status: 'Unpaid',
        voided: true,
        voidReason: 'Bad amount',
        voidedAt: serverTimestamp(),
      }),
    );

    // 5. Accountant CANNOT reverse a receipt on a Submitted till (AUD-FIN-40)
    const badRevBatch = writeBatch(accDb);
    badRevBatch.set(doc(accDb, 'financialRecords', 'partial-bill-1', 'payments', 'R1-REV'), {
      id: 'R1-REV',
      schoolId: S,
      studentId: 'stu-1',
      amount: -100,
      isReversal: true,
      tillId: 'till-acc-submitted',
      paidAt: serverTimestamp(),
    });
    badRevBatch.update(doc(accDb, 'financialRecords', 'partial-bill-1'), {
      amountPaid: 0,
      status: 'Unpaid',
      lastPaymentId: 'R1-REV',
    });
    await assertFails(badRevBatch.commit());

    // 6. Cashier CAN perform immediate reversal on their OWN Open till (Section 18.1 — Mavis Test):
    //    the receipt taken on that till is marked Reversed, its -REV record is written, the bill is reduced.
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'financialRecords', 'partial-bill-1', 'payments', 'R2'), {
        id: 'R2', schoolId: S, studentId: 'stu-1', amount: 100, method: 'Cash', status: 'Completed',
        tillId: 'till-acc-open', paidAt: new Date('2026-12-13T08:00:00Z'),
      });
    });
    const openTillRevBatch = writeBatch(accDb);
    openTillRevBatch.update(doc(accDb, 'financialRecords', 'partial-bill-1', 'payments', 'R2'), {
      status: 'Reversed',
      reversedAt: serverTimestamp(),
      reversedBy: 'Accountant',
    });
    openTillRevBatch.set(doc(accDb, 'financialRecords', 'partial-bill-1', 'payments', 'R2-REV'), {
      id: 'R2-REV',
      schoolId: S,
      studentId: 'stu-1',
      amount: -100,
      isReversal: true,
      reversedReceiptId: 'R2',
      notes: 'Immediate Reversal of Receipt #R2. Reason: Wrong pupil selected',
      tillId: 'till-acc-open',
      paidAt: serverTimestamp(),
    });
    openTillRevBatch.update(doc(accDb, 'financialRecords', 'partial-bill-1'), {
      amountPaid: 0,
      status: 'Unpaid',
      lastPaymentId: 'R2-REV',
    });
    await assertSucceeds(openTillRevBatch.commit());

    // 7. Pending Reversal on a paid bill can ONLY be rejected/completed by Director/Admin, NOT Accountant (AUD-FIN-40)
    await assertSucceeds(
      updateDoc(doc(accDb, 'financialRecords', 'paid-bill-1'), {
        status: 'Pending Reversal',
        statusBeforeReversal: 'Paid',
        reversalReason: 'Duplicate payment',
      }),
    );
    await assertFails(updateDoc(doc(accDb, 'financialRecords', 'paid-bill-1'), { status: 'Paid' }));
    await assertSucceeds(updateDoc(doc(dirDb, 'financialRecords', 'paid-bill-1'), { status: 'Paid' }));
  });

  it('AUD-FIN-47: receipt, reversal record, bill and till stay consistent; reversed receipts stay reversed', async () => {
    const accDb = as('acc-1');
    const dirDb = as('dir-1');
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      // A receipt taken on another (earlier, submitted) till.
      await setDoc(doc(db, 'financialRecords', 'paid-bill-1', 'payments', 'R9'), {
        id: 'R9', schoolId: S, studentId: 'stu-1', amount: 450, method: 'Cash', status: 'Completed',
        tillId: 'till-acc-submitted', paidAt: new Date('2026-12-01T08:00:00Z'),
      });
    });
    const rev = (db: any, extra: Record<string, any> = {}) => ({
      id: 'R9-REV', schoolId: S, studentId: 'stu-1', amount: -450, isReversal: true, reversedReceiptId: 'R9',
      paidAt: serverTimestamp(), ...extra,
    });
    const billDown = { amountPaid: 0, status: 'Unpaid', lastPaymentId: 'R9-REV' };
    const markReversed = { status: 'Reversed', reversedAt: serverTimestamp(), reversedBy: 'x' };

    // 1. A stand-alone reversal record (receipt and bill untouched) is denied, even for the Director.
    for (const db of [accDb, dirDb]) {
      await assertFails(setDoc(doc(db, 'financialRecords', 'paid-bill-1', 'payments', 'R9-REV'), rev(db)));
    }
    // 2. Receipt marked Reversed with its record but the bill NOT reduced: denied (money would vanish from collections only).
    for (const db of [accDb, dirDb]) {
      const b = writeBatch(db);
      b.update(doc(db, 'financialRecords', 'paid-bill-1', 'payments', 'R9'), markReversed);
      b.set(doc(db, 'financialRecords', 'paid-bill-1', 'payments', 'R9-REV'), rev(db));
      await assertFails(b.commit());
    }
    // 3. Reversal record for a different amount than the receipt: denied.
    {
      const b = writeBatch(dirDb);
      b.update(doc(dirDb, 'financialRecords', 'paid-bill-1', 'payments', 'R9'), markReversed);
      b.set(doc(dirDb, 'financialRecords', 'paid-bill-1', 'payments', 'R9-REV'), rev(dirDb, { amount: -50 }));
      b.update(doc(dirDb, 'financialRecords', 'paid-bill-1'), { amountPaid: 400, status: 'Partially Paid', lastPaymentId: 'R9-REV' });
      await assertFails(b.commit());
    }
    // 4. Cashier naming their own open till cannot reverse a receipt taken on another till (historical): denied.
    {
      const b = writeBatch(accDb);
      b.update(doc(accDb, 'financialRecords', 'paid-bill-1', 'payments', 'R9'), markReversed);
      b.set(doc(accDb, 'financialRecords', 'paid-bill-1', 'payments', 'R9-REV'), rev(accDb, { tillId: 'till-acc-open' }));
      b.update(doc(accDb, 'financialRecords', 'paid-bill-1'), billDown);
      await assertFails(b.commit());
    }
    // 5. The Director completes the historical reversal consistently: allowed.
    {
      const b = writeBatch(dirDb);
      b.update(doc(dirDb, 'financialRecords', 'paid-bill-1', 'payments', 'R9'), markReversed);
      b.set(doc(dirDb, 'financialRecords', 'paid-bill-1', 'payments', 'R9-REV'), rev(dirDb));
      b.update(doc(dirDb, 'financialRecords', 'paid-bill-1'), billDown);
      await assertSucceeds(b.commit());
    }
    // 6. A reversed receipt cannot be switched back to count as money received again.
    for (const db of [accDb, dirDb]) {
      await assertFails(updateDoc(doc(db, 'financialRecords', 'paid-bill-1', 'payments', 'R9'), { status: 'Completed' }));
    }
  });

  it('PAY-F06: a cashier cannot reverse a Paystack/online receipt as an own-till correction', async () => {
    const accDb = as('acc-1');
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tills', 'till-acc-open'), {
        schoolId: S, accountantId: 'acc-1', status: 'Open', dateOpened: new Date('2026-12-13T07:00:00Z'), currentBalance: 0,
      });
      // Online receipt: provider reference, no till, taken after the cashier's till was opened.
      await setDoc(doc(db, 'financialRecords', 'partial-bill-1', 'payments', 'ONLINE-GAMMOMO_1797181743248_AB12CD34'), {
        id: 'ONLINE-743248_AB12CD', schoolId: S, studentId: 'stu-1', amount: 100, method: 'Paystack MoMo', status: 'Completed',
        reference: 'GAMMOMO_1797181743248_AB12CD34', paidAt: new Date('2026-12-13T09:00:00Z'),
      });
    });
    const pid = 'ONLINE-GAMMOMO_1797181743248_AB12CD34';
    const b = writeBatch(accDb);
    b.update(doc(accDb, 'financialRecords', 'partial-bill-1', 'payments', pid), { status: 'Reversed', reversedAt: serverTimestamp(), reversedBy: 'x' });
    b.set(doc(accDb, 'financialRecords', 'partial-bill-1', 'payments', pid + '-REV'), {
      id: pid + '-REV', schoolId: S, studentId: 'stu-1', amount: -100, isReversal: true, reversedReceiptId: pid,
      tillId: 'till-acc-open', paidAt: serverTimestamp(),
    });
    b.update(doc(accDb, 'financialRecords', 'partial-bill-1'), { amountPaid: 0, status: 'Unpaid', lastPaymentId: pid + '-REV' });
    await assertFails(b.commit());
  });

  it('PAY-F01: finance staff cannot write the Paystack charge policy or the Accountant-MoMo pilot switch directly', async () => {
    const accDb = as('acc-1');
    const dirDb = as('dir-1');
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'schoolSettings', S), { schoolId: S, name: 'Test School', paystackFeePolicy: 'school_borne' });
    });
    const ref = (db: any) => doc(db, 'schoolSettings', S);
    for (const patch of [
      { enableAccountantMoMo: true },
      { paystackFeePolicy: 'parent_borne' },
      { paystackFeeRatePercent: 0 },
      { paystackFixedFeePesewas: 50 },
      { paystackFeeCapPesewas: 2000 },
      { paystackAlreadyChargesCustomer: true },
      { paystackSettlementDelayDays: 5 },
    ]) {
      await assertFails(setDoc(ref(accDb), patch, { merge: true }));
      await assertFails(setDoc(ref(dirDb), patch, { merge: true })); // server API only (audited)
    }
    // Other settings stay editable, and re-saving the unchanged policy value is not a change.
    await assertSucceeds(setDoc(ref(accDb), { motto: 'Learning' }, { merge: true }));
    await assertSucceeds(setDoc(ref(dirDb), { paystackFeePolicy: 'school_borne', motto: 'Learning 2' }, { merge: true }));
  });

  it('FIN-51: super-admin cannot create an orphan reversal payment document without paired receipt & bill mutation', async () => {
    const superDb = env.authenticatedContext('super-admin-1', { role: 'super_admin' }).firestore();
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'financialRecords', 'paid-bill-1', 'payments', 'R-SA'), {
        id: 'R-SA', schoolId: S, studentId: 'stu-1', amount: 150, method: 'Cash', status: 'Completed',
      });
    });

    // Orphan reversal doc without paired receipt reversal & bill reduction -> DENIED even for super_admin
    await assertFails(
      setDoc(doc(superDb, 'financialRecords', 'paid-bill-1', 'payments', 'R-SA-REV'), {
        id: 'R-SA-REV',
        schoolId: S,
        studentId: 'stu-1',
        amount: -150,
        isReversal: true,
        reversedReceiptId: 'R-SA',
        paidAt: serverTimestamp(),
      }),
    );

    // Paired consistent 3-doc reversal batch by super_admin -> ALLOWED
    const b = writeBatch(superDb);
    b.update(doc(superDb, 'financialRecords', 'paid-bill-1', 'payments', 'R-SA'), {
      status: 'Reversed',
      reversedAt: serverTimestamp(),
      reversedBy: 'super-admin-1',
    });
    b.set(doc(superDb, 'financialRecords', 'paid-bill-1', 'payments', 'R-SA-REV'), {
      id: 'R-SA-REV',
      schoolId: S,
      studentId: 'stu-1',
      amount: -150,
      isReversal: true,
      reversedReceiptId: 'R-SA',
      paidAt: serverTimestamp(),
    });
    b.update(doc(superDb, 'financialRecords', 'paid-bill-1'), {
      amountPaid: 300,
      status: 'Partially Paid',
      lastPaymentId: 'R-SA-REV',
    });
    await assertSucceeds(b.commit());
  });
});
