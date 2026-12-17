/**
 * D-053 Comprehensive Generated Collection x Role Matrix, Subcollection & Legitimate Workflow Suite
 * (Closes C-05 findings G1, G2, G3, G4, and verifies S1 aggregate count query semantics on synthetic emulator data).
 *
 * Run: npm run test:rules (Firestore emulator; synthetic demo- project & synthetic users only).
 */
import { describe, it, beforeAll, afterAll, beforeEach, expect } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, getDocs, query, where, collection, updateDoc, deleteDoc, getCountFromServer } from 'firebase/firestore';
import fs from 'node:fs';
import path from 'node:path';

const hasEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const A = 'school-a';
const B = 'school-b';

const FINANCE_ONLY_COLS = [
  'vendors', 'sponsors', 'suppliers', 'purchase_orders', 'vendor_bills',
  'accountsReceivable', 'accounts', 'budgets', 'budget_items',
  'fixed_assets', 'depreciation_logs', 'payroll_settings',
];

const SHOP_STAFF_COLS = [
  'inventory', 'products', 'categories', 'pos_transactions', 'school_shop_transactions',
];

describe.skipIf(!hasEmulator)('Firestore Rules: D-053 Full Collection x Role Matrix, Subcollections & Workflows', () => {
  let env: RulesTestEnvironment;

  beforeAll(async () => {
    env = await initializeTestEnvironment({
      projectId: 'demo-gam-edu-d053-lp',
      firestore: { rules: fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8') },
    });
  });

  afterAll(async () => {
    if (env) await env.cleanup();
  });

  const ctxFor = (uid: string, role: string, schoolId: string) =>
    env.authenticatedContext(uid, { role, schoolId }).firestore();

  beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      for (const col of [...FINANCE_ONLY_COLS, ...SHOP_STAFF_COLS, 'school_shop_items']) {
        await setDoc(doc(db, col, 'doc-a'), { schoolId: A, budgetId: 'bud-a', name: 'A-item' });
        await setDoc(doc(db, col, 'doc-b'), { schoolId: B, budgetId: 'bud-b', name: 'B-item' });
        await setDoc(doc(db, col, 'doc-legacy-unstamped'), { name: 'Legacy-no-schoolId' });
      }
      // Subcollections (G3)
      await setDoc(doc(db, 'inventory', 'doc-a', 'transactions', 'tx-a'), { schoolId: A, delta: 5 });
      await setDoc(doc(db, 'inventory', 'doc-b', 'transactions', 'tx-b'), { schoolId: B, delta: 5 });
      await setDoc(doc(db, 'school_shop_items', 'doc-a', 'transactions', 'stx-a'), { schoolId: A, qty: 2 });
      await setDoc(doc(db, 'school_shop_items', 'doc-b', 'transactions', 'stx-b'), { schoolId: B, qty: 2 });
      // Personal / own-record collections
      await setDoc(doc(db, 'school_shop_orders', 'order-p1'), { schoolId: A, parentId: 'parent-a1', paymentStatus: 'UNPAID' });
      await setDoc(doc(db, 'school_shop_orders', 'order-p2'), { schoolId: A, parentId: 'parent-a2', paymentStatus: 'UNPAID' });
      await setDoc(doc(db, 'payroll_runs', 'run-t1'), { schoolId: A, staffId: 'teacher-a1', netPay: 1000 });
      await setDoc(doc(db, 'payroll_runs', 'run-t2'), { schoolId: A, staffId: 'teacher-a2', netPay: 1200 });
      await setDoc(doc(db, 'school_academic_bundles', 'bundle-1'), { schoolId: A, title: 'JHS Bundle' });
    });
  });

  // G1: Generated matrix over all 12 Finance-only collections
  for (const col of FINANCE_ONLY_COLS) {
    it(`G1 matrix [${col}]: finance/admin same-school allowed; cross-school, unstamped, storekeeper, cook, teacher, parent, student, unauth denied`, async () => {
      const acctA = ctxFor('acct-a', 'Accountant', A);
      const acctB = ctxFor('acct-b', 'Accountant', B);
      const dirA = ctxFor('dir-a', 'Director', A);
      const storeA = ctxFor('store-a', 'Storekeeper', A);
      const cookA = ctxFor('cook-a', 'Cook', A);
      const messA = ctxFor('mess-a', 'Mess Manager', A);
      const teacherA = ctxFor('teacher-a1', 'Teacher', A);
      const parentA = ctxFor('parent-a1', 'Parent', A);
      const studentA = ctxFor('student-a1', 'Student', A);
      const unauth = env.unauthenticatedContext().firestore();

      // Same-school finance allowed
      await assertSucceeds(getDoc(doc(acctA, col, 'doc-a')));
      await assertSucceeds(setDoc(doc(acctA, col, 'new-a'), { schoolId: A, name: 'ok' }));
      await assertSucceeds(updateDoc(doc(acctA, col, 'doc-a'), { name: 'upd' }));

      // Cross-school finance denied on read/create/update/delete
      await assertFails(getDoc(doc(acctB, col, 'doc-a')));
      await assertFails(setDoc(doc(acctB, col, 'forged-a'), { schoolId: A, name: 'x' }));
      await assertFails(updateDoc(doc(acctB, col, 'doc-a'), { name: 'hijack' }));
      await assertFails(deleteDoc(doc(acctB, col, 'doc-a')));

      // Unstamped legacy doc unreadable, unclaimable, undeletable; schoolId immutable & mandatory
      await assertFails(getDoc(doc(acctA, col, 'doc-legacy-unstamped')));
      await assertFails(updateDoc(doc(acctA, col, 'doc-legacy-unstamped'), { schoolId: A }));
      await assertFails(deleteDoc(doc(acctA, col, 'doc-legacy-unstamped')));
      await assertFails(setDoc(doc(acctA, col, 'no-sid'), { name: 'missing' }));
      await assertFails(updateDoc(doc(acctA, col, 'doc-a'), { schoolId: B }));

      // Non-finance roles (incl. Storekeeper, Cook, Mess Manager, Teacher, Parent, Student, Unauth) denied read & write
      for (const db of [storeA, cookA, messA, teacherA, parentA, studentA, unauth]) {
        await assertFails(getDoc(doc(db, col, 'doc-a')));
        await assertFails(setDoc(doc(db, col, 'denied-write'), { schoolId: A, name: 'x' }));
      }

      // Delete: budgets/budget_items require Admin/Director; others allow Accountant
      if (col === 'budgets' || col === 'budget_items') {
        await assertFails(deleteDoc(doc(acctA, col, 'doc-a')));
        await assertSucceeds(deleteDoc(doc(dirA, col, 'doc-a')));
      } else {
        await assertSucceeds(deleteDoc(doc(acctA, col, 'doc-a')));
      }
    });
  }

  // G1 + G4: Generated matrix over all 5 Shop/POS/Inventory collections
  for (const col of SHOP_STAFF_COLS) {
    it(`G1/G4 matrix [${col}]: Storekeeper/Shop Staff/Procurement/Finance same-school allowed; Cook/Mess Manager/Teacher/Parent/Student & cross-school denied`, async () => {
      const storeA = ctxFor('store-a', 'Storekeeper', A);
      const shopA = ctxFor('shop-a', 'Shop Staff', A);
      const procA = ctxFor('proc-a', 'Procurement Officer', A);
      const storeB = ctxFor('store-b', 'Storekeeper', B);
      const cookA = ctxFor('cook-a', 'Cook', A);
      const messA = ctxFor('mess-a', 'Mess Manager', A);
      const teacherA = ctxFor('teacher-a1', 'Teacher', A);
      const parentA = ctxFor('parent-a1', 'Parent', A);
      const studentA = ctxFor('student-a1', 'Student', A);

      for (const db of [storeA, shopA, procA]) {
        await assertSucceeds(getDoc(doc(db, col, 'doc-a')));
        await assertSucceeds(setDoc(doc(db, col, `ok-${Math.random()}`), { schoolId: A, name: 'ok' }));
      }
      await assertFails(getDoc(doc(storeB, col, 'doc-a')));
      await assertFails(updateDoc(doc(storeB, col, 'doc-a'), { name: 'hijack' }));

      // Cook, Mess Manager (Boarding-only), Teacher, Parent, Student denied
      for (const db of [cookA, messA, teacherA, parentA, studentA]) {
        await assertFails(getDoc(doc(db, col, 'doc-a')));
        await assertFails(setDoc(doc(db, col, 'denied-create'), { schoolId: A, name: 'x' }));
      }
    });
  }

  // G3: Explicit school-scoped subcollection rules
  it('G3 subcollections: inventory/{id}/transactions and school_shop_items/{id}/transactions enforce parent schoolId and shop-staff role', async () => {
    const storeA = ctxFor('store-a', 'Storekeeper', A);
    const storeB = ctxFor('store-b', 'Storekeeper', B);
    const teacherA = ctxFor('teacher-a1', 'Teacher', A);

    await assertSucceeds(getDoc(doc(storeA, 'inventory', 'doc-a', 'transactions', 'tx-a')));
    await assertSucceeds(setDoc(doc(storeA, 'inventory', 'doc-a', 'transactions', 'tx-new'), { schoolId: A, delta: 1 }));
    await assertFails(getDoc(doc(storeB, 'inventory', 'doc-a', 'transactions', 'tx-a')));
    await assertFails(getDoc(doc(teacherA, 'inventory', 'doc-a', 'transactions', 'tx-a')));
    await assertFails(deleteDoc(doc(storeA, 'inventory', 'doc-a', 'transactions', 'tx-a')));

    await assertSucceeds(getDoc(doc(storeA, 'school_shop_items', 'doc-a', 'transactions', 'stx-a')));
    await assertSucceeds(setDoc(doc(storeA, 'school_shop_items', 'doc-a', 'transactions', 'stx-new'), { schoolId: A, qty: 1 }));
    await assertFails(getDoc(doc(storeB, 'school_shop_items', 'doc-a', 'transactions', 'stx-a')));
    await assertFails(getDoc(doc(teacherA, 'school_shop_items', 'doc-a', 'transactions', 'stx-a')));
  });

  // G2: Legitimate finance, shop, parent storefront, payroll, and Tier 1b budget_items query workflows
  it('G2 workflows: verifies real client query shapes for budget_items, shop storefront, parent orders, payroll runs, and public bundles', async () => {
    const acctA = ctxFor('acct-a', 'Accountant', A);
    const parent1 = ctxFor('parent-a1', 'Parent', A);
    const parentB = ctxFor('parent-b1', 'Parent', B);
    const teacher1 = ctxFor('teacher-a1', 'Teacher', A);
    const unauth = env.unauthenticatedContext().firestore();

    // Tier 1b budget_items scoped query succeeds; unscoped budgetId-only fails
    await assertSucceeds(
      getDocs(query(collection(acctA, 'budget_items'), where('schoolId', '==', A), where('budgetId', '==', 'bud-a'))),
    );
    await assertFails(getDocs(query(collection(acctA, 'budget_items'), where('budgetId', '==', 'bud-a'))));

    // Parent storefront & own orders
    await assertSucceeds(getDocs(query(collection(parent1, 'school_shop_items'), where('schoolId', '==', A))));
    await assertFails(getDocs(query(collection(parentB, 'school_shop_items'), where('schoolId', '==', A))));
    await assertSucceeds(getDoc(doc(parent1, 'school_shop_orders', 'order-p1')));
    await assertFails(getDoc(doc(parent1, 'school_shop_orders', 'order-p2')));
    await assertSucceeds(
      setDoc(doc(parent1, 'school_shop_orders', 'order-new'), { schoolId: A, parentId: 'parent-a1', paymentStatus: 'VERIFYING' }),
    );

    // Staff own payroll run
    await assertSucceeds(getDoc(doc(teacher1, 'payroll_runs', 'run-t1')));
    await assertFails(getDoc(doc(teacher1, 'payroll_runs', 'run-t2')));

    // Intentionally global public catalog
    await assertSucceeds(getDoc(doc(unauth, 'school_academic_bundles', 'bundle-1')));
  });

  // S1: Verify separated Firestore aggregate count() query semantics on synthetic data
  it('S1 aggregate counts: separates valid non-empty string, empty string, explicit null, and absent/other types accurately', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'vendors', 's1-valid'), { schoolId: A });
      await setDoc(doc(db, 'vendors', 's1-empty'), { schoolId: '' });
      await setDoc(doc(db, 'vendors', 's1-null'), { schoolId: null });
      await setDoc(doc(db, 'vendors', 's1-number'), { schoolId: 12345 });
      // Note: beforeEach already created doc-a (valid), doc-b (valid), doc-legacy-unstamped (absent)
    });

    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const colRef = collection(db, 'vendors');
      const total = (await getCountFromServer(colRef)).data().count;
      const validStr = (await getCountFromServer(query(colRef, where('schoolId', '>', ''), where('schoolId', '<', '\uffff')))).data().count;
      const emptyStr = (await getCountFromServer(query(colRef, where('schoolId', '==', '')))).data().count;
      const explicitNull = (await getCountFromServer(query(colRef, where('schoolId', '==', null)))).data().count;
      const absentOrOther = total - validStr - emptyStr - explicitNull;

      expect(total).toBe(7);
      expect(validStr).toBe(3);       // doc-a, doc-b, s1-valid
      expect(emptyStr).toBe(1);       // s1-empty
      expect(explicitNull).toBe(1);   // s1-null
      expect(absentOrOther).toBe(2);  // doc-legacy-unstamped (absent) + s1-number (non-string)
    });
  });
});
