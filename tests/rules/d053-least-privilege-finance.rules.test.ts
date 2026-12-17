/**
 * D-053 Least-Privilege Finance, Procurement, Shop, Inventory & Payroll Rules Suite.
 * Run: npm run test:rules (Firestore emulator; synthetic demo- project & synthetic users only).
 *
 * Verifies:
 *  1. Role-by-collection enforcement (Finance/Admin, Storekeeper/Shop Staff, Teacher, Parent, Student, Unauthenticated).
 *  2. Strict non-lenient tenant isolation (mandatory schoolId on create, immutable schoolId on update).
 *  3. Legacy unstamped documents (missing schoolId) unreadable and unclaimable by any non-super-admin.
 *  4. Intra-school personal data privacy (parents read only own school_shop_orders; staff read only own payroll_runs).
 *  5. Tier 1b budget_items strict schoolId + role scoping.
 */
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, getDocs, query, where, collection, updateDoc, deleteDoc } from 'firebase/firestore';
import fs from 'node:fs';
import path from 'node:path';

const hasEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const A = 'school-a';
const B = 'school-b';

const FINANCE_ONLY_READ_COLS = [
  'vendors', 'sponsors', 'suppliers', 'purchase_orders', 'vendor_bills',
  'accountsReceivable', 'accounts', 'budgets', 'budget_items',
  'fixed_assets', 'depreciation_logs', 'payroll_settings',
];

describe.skipIf(!hasEmulator)('Firestore Rules: D-053 Least-Privilege Finance & Procurement Isolation', () => {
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
      // Seed stamped School A docs and one unstamped legacy doc in each finance collection
      for (const col of [...FINANCE_ONLY_READ_COLS, 'inventory', 'products', 'categories', 'pos_transactions', 'school_shop_items', 'school_shop_transactions']) {
        await setDoc(doc(db, col, 'doc-a'), { schoolId: A, budgetId: 'bud-a', name: 'A-item' });
        await setDoc(doc(db, col, 'doc-b'), { schoolId: B, budgetId: 'bud-b', name: 'B-item' });
        await setDoc(doc(db, col, 'doc-legacy-unstamped'), { name: 'Legacy-no-schoolId' });
      }
      await setDoc(doc(db, 'school_shop_orders', 'order-p1'), { schoolId: A, parentId: 'parent-a1', paymentStatus: 'UNPAID' });
      await setDoc(doc(db, 'school_shop_orders', 'order-p2'), { schoolId: A, parentId: 'parent-a2', paymentStatus: 'UNPAID' });
      await setDoc(doc(db, 'payroll_runs', 'run-t1'), { schoolId: A, staffId: 'teacher-a1', netPay: 1000 });
      await setDoc(doc(db, 'payroll_runs', 'run-t2'), { schoolId: A, staffId: 'teacher-a2', netPay: 1200 });
      await setDoc(doc(db, 'school_academic_bundles', 'bundle-1'), { schoolId: A, title: 'JHS Bundle' });
    });
  });

  it('denies same-school Teacher, Parent, and Student from reading Finance books & Payroll settings', async () => {
    const teacher = ctxFor('teacher-a1', 'Teacher', A);
    const parent = ctxFor('parent-a1', 'Parent', A);
    const student = ctxFor('student-a1', 'Student', A);
    const accountant = ctxFor('acct-a', 'Accountant', A);

    for (const col of FINANCE_ONLY_READ_COLS) {
      await assertSucceeds(getDoc(doc(accountant, col, 'doc-a')));
      await assertFails(getDoc(doc(accountant, col, 'doc-b')));
      await assertFails(getDoc(doc(teacher, col, 'doc-a')));
      await assertFails(getDoc(doc(parent, col, 'doc-a')));
      await assertFails(getDoc(doc(student, col, 'doc-a')));
    }
  });

  it('forbids reading, claiming/updating, or deleting unstamped legacy documents and forbids creating docs without schoolId', async () => {
    const accountantA = ctxFor('acct-a', 'Accountant', A);
    const accountantB = ctxFor('acct-b', 'Accountant', B);

    // Unstamped legacy document unreadable, unclaimable, undeletable by any school accountant
    await assertFails(getDoc(doc(accountantA, 'vendors', 'doc-legacy-unstamped')));
    await assertFails(updateDoc(doc(accountantA, 'vendors', 'doc-legacy-unstamped'), { schoolId: A }));
    await assertFails(updateDoc(doc(accountantB, 'vendors', 'doc-legacy-unstamped'), { schoolId: B }));
    await assertFails(deleteDoc(doc(accountantA, 'vendors', 'doc-legacy-unstamped')));

    // Creating without schoolId or with foreign schoolId must fail
    await assertFails(setDoc(doc(accountantA, 'vendors', 'no-sid'), { name: 'Missing schoolId' }));
    await assertFails(setDoc(doc(accountantA, 'vendors', 'wrong-sid'), { schoolId: B, name: 'Foreign' }));

    // Mutating schoolId on an existing document must fail
    await assertFails(updateDoc(doc(accountantA, 'vendors', 'doc-a'), { schoolId: B }));
  });

  it('restricts pos_transactions create to Shop/Finance staff (denies Student, Parent, Teacher)', async () => {
    const student = ctxFor('student-a1', 'Student', A);
    const parent = ctxFor('parent-a1', 'Parent', A);
    const teacher = ctxFor('teacher-a1', 'Teacher', A);
    const storekeeper = ctxFor('store-a', 'Storekeeper', A);

    await assertFails(setDoc(doc(student, 'pos_transactions', 'pos-s'), { schoolId: A, amount: 10 }));
    await assertFails(setDoc(doc(parent, 'pos_transactions', 'pos-p'), { schoolId: A, amount: 10 }));
    await assertFails(setDoc(doc(teacher, 'pos_transactions', 'pos-t'), { schoolId: A, amount: 10 }));
    await assertSucceeds(setDoc(doc(storekeeper, 'pos_transactions', 'pos-ok'), { schoolId: A, amount: 10 }));
  });

  it('protects intra-school privacy on school_shop_orders and payroll_runs while keeping storefront items & public bundles accessible', async () => {
    const parent1 = ctxFor('parent-a1', 'Parent', A);
    const parentB = ctxFor('parent-b1', 'Parent', B);
    const teacher1 = ctxFor('teacher-a1', 'Teacher', A);
    const unauth = env.unauthenticatedContext().firestore();

    // Parent reads own school storefront items, denied other school items
    await assertSucceeds(getDoc(doc(parent1, 'school_shop_items', 'doc-a')));
    await assertFails(getDoc(doc(parentB, 'school_shop_items', 'doc-a')));

    // Parent reads own order only, denied another parent's order in same school
    await assertSucceeds(getDoc(doc(parent1, 'school_shop_orders', 'order-p1')));
    await assertFails(getDoc(doc(parent1, 'school_shop_orders', 'order-p2')));

    // Parent creates own UNPAID order in own school; denied in foreign school or without schoolId
    await assertSucceeds(setDoc(doc(parent1, 'school_shop_orders', 'order-new'), { schoolId: A, parentId: 'parent-a1', paymentStatus: 'UNPAID' }));
    await assertFails(setDoc(doc(parent1, 'school_shop_orders', 'order-foreign'), { schoolId: B, parentId: 'parent-a1', paymentStatus: 'UNPAID' }));
    await assertFails(setDoc(doc(parent1, 'school_shop_orders', 'order-nosid'), { parentId: 'parent-a1', paymentStatus: 'UNPAID' }));

    // Staff reads own payroll run only, denied another staff member's payroll run
    await assertSucceeds(getDoc(doc(teacher1, 'payroll_runs', 'run-t1')));
    await assertFails(getDoc(doc(teacher1, 'payroll_runs', 'run-t2')));

    // Intentionally public catalog remains readable
    await assertSucceeds(getDoc(doc(unauth, 'school_academic_bundles', 'bundle-1')));
  });

  it('enforces Tier 1b scoped schoolId + budgetId query on budget_items', async () => {
    const accountantA = ctxFor('acct-a', 'Accountant', A);
    const teacherA = ctxFor('teacher-a1', 'Teacher', A);

    await assertSucceeds(
      getDocs(query(collection(accountantA, 'budget_items'), where('schoolId', '==', A), where('budgetId', '==', 'bud-a'))),
    );
    // Unscoped budgetId-only query must now be rejected
    await assertFails(getDocs(query(collection(accountantA, 'budget_items'), where('budgetId', '==', 'bud-a'))));
    // Non-finance role must be rejected even with schoolId filter
    await assertFails(
      getDocs(query(collection(teacherA, 'budget_items'), where('schoolId', '==', A), where('budgetId', '==', 'bud-a'))),
    );
  });
});
