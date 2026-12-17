/**
 * D-053 Gate G2 — Profile-Document Auth Fallback & Synthetic End-to-End Application Workflow Suite
 *
 * Addresses Claude C-06 Gate G2 findings using synthetic emulator data only:
 *   1. Exercises Firestore profile-document fallback (`staff/{uid}` and `users/{uid}`) with ZERO custom claims.
 *   2. Exercises multi-step finance, budget, procurement/inventory subcollection, payroll, and school-shop
 *      client workflows against `firestore.rules` with positive and negative security controls.
 *
 * Run: npm run test:rules (Java 21 + Firebase Firestore emulator; synthetic demo- project only).
 */
import { describe, it, beforeAll, afterAll, beforeEach, expect } from 'vitest';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  doc,
  getDoc,
  setDoc,
  getDocs,
  query,
  where,
  collection,
  updateDoc,
  deleteDoc,
} from 'firebase/firestore';
import fs from 'node:fs';
import path from 'node:path';

const hasEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const A = 'school-a';
const B = 'school-b';

describe.skipIf(!hasEmulator)(
  'Firestore Rules: D-053 Gate G2 Profile-Document Fallback & Synthetic Client Workflows',
  () => {
    let env: RulesTestEnvironment;

    beforeAll(async () => {
      env = await initializeTestEnvironment({
        projectId: 'demo-gam-edu-d053-g2',
        firestore: {
          rules: fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8'),
        },
      });
    });

    afterAll(async () => {
      if (env) await env.cleanup();
    });

    /** Authenticated context with NO custom claims — forces Firestore `staff/{uid}` / `users/{uid}` fallback. */
    const profileOnlyCtx = (uid: string) => env.authenticatedContext(uid, {}).firestore();

    beforeEach(async () => {
      await env.clearFirestore();
      await env.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();

        // Synthetic staff/{uid} profile documents (NO custom claims)
        await setDoc(doc(db, 'staff', 'staff-acct-a'), { role: 'Accountant', schoolId: A });
        await setDoc(doc(db, 'staff', 'staff-acct-b'), { role: 'Accountant', schoolId: B });
        await setDoc(doc(db, 'staff', 'staff-dir-a'), { role: 'Director', schoolId: A });
        await setDoc(doc(db, 'staff', 'staff-store-a'), { role: 'Storekeeper', schoolId: A });
        await setDoc(doc(db, 'staff', 'staff-store-b'), { role: 'Storekeeper', schoolId: B });
        await setDoc(doc(db, 'staff', 'staff-proc-a'), { role: 'Procurement Officer', schoolId: A });
        await setDoc(doc(db, 'staff', 'staff-cook-a'), { role: 'Cook', schoolId: A });
        await setDoc(doc(db, 'staff', 'staff-mess-a'), { role: 'Mess Manager', schoolId: A });
        await setDoc(doc(db, 'staff', 'staff-teacher-a1'), { role: 'Teacher', schoolId: A });
        await setDoc(doc(db, 'staff', 'staff-teacher-a2'), { role: 'Teacher', schoolId: A });

        // Synthetic users/{uid} profile documents (when no staff/{uid} doc exists)
        await setDoc(doc(db, 'users', 'user-acct-a'), { role: 'Accountant', schoolId: A });
        await setDoc(doc(db, 'users', 'user-store-a'), { role: 'Storekeeper', schoolId: A });
        await setDoc(doc(db, 'users', 'user-parent-a1'), { role: 'Parent', schoolId: A });
        await setDoc(doc(db, 'users', 'user-parent-a2'), { role: 'Parent', schoolId: A });
        await setDoc(doc(db, 'users', 'user-parent-b1'), { role: 'Parent', schoolId: B });

        // Seeded baseline docs across schools + unstamped legacy docs
        for (const col of ['budgets', 'budget_items', 'accounts', 'purchase_orders', 'payroll_settings', 'inventory', 'school_shop_items']) {
          await setDoc(doc(db, col, 'seed-a'), { schoolId: A, budgetId: 'seed-a', name: 'Seed A' });
          await setDoc(doc(db, col, 'seed-b'), { schoolId: B, budgetId: 'seed-b', name: 'Seed B' });
          await setDoc(doc(db, col, 'seed-legacy'), { name: 'Legacy Unstamped' });
        }
        await setDoc(doc(db, 'inventory', 'seed-a', 'transactions', 'tx-seed-a'), { schoolId: A, qty: 10 });
        await setDoc(doc(db, 'inventory', 'seed-b', 'transactions', 'tx-seed-b'), { schoolId: B, qty: 10 });
        await setDoc(doc(db, 'school_shop_items', 'seed-a', 'transactions', 'stx-seed-a'), { schoolId: A, qty: 4 });
        await setDoc(doc(db, 'school_academic_bundles', 'bundle-global'), { schoolId: A, title: 'JHS Bundle' });
      });
    });

    it('enforces staff/{uid} profile-document fallback across finance, shop, and non-finance roles (no custom claims)', async () => {
      const acctA = profileOnlyCtx('staff-acct-a');
      const acctB = profileOnlyCtx('staff-acct-b');
      const storeA = profileOnlyCtx('staff-store-a');
      const procA = profileOnlyCtx('staff-proc-a');
      const cookA = profileOnlyCtx('staff-cook-a');
      const messA = profileOnlyCtx('staff-mess-a');
      const teacherA = profileOnlyCtx('staff-teacher-a1');

      // Accountant via staff/{uid} fallback: same-school finance allowed, cross-school & legacy denied
      await assertSucceeds(getDoc(doc(acctA, 'budgets', 'seed-a')));
      await assertSucceeds(getDoc(doc(acctA, 'purchase_orders', 'seed-a')));
      await assertSucceeds(getDoc(doc(acctA, 'payroll_settings', 'seed-a')));
      await assertFails(getDoc(doc(acctA, 'budgets', 'seed-b')));
      await assertFails(getDoc(doc(acctA, 'budgets', 'seed-legacy')));
      await assertFails(getDoc(doc(acctB, 'budgets', 'seed-a')));

      // Storekeeper & Procurement Officer via staff/{uid} fallback: shop/inventory allowed, finance-only denied
      await assertSucceeds(getDoc(doc(storeA, 'inventory', 'seed-a')));
      await assertSucceeds(getDoc(doc(storeA, 'inventory', 'seed-a', 'transactions', 'tx-seed-a')));
      await assertSucceeds(getDoc(doc(procA, 'inventory', 'seed-a')));
      await assertFails(getDoc(doc(storeA, 'budgets', 'seed-a')));
      await assertFails(getDoc(doc(storeA, 'payroll_settings', 'seed-a')));
      await assertFails(getDoc(doc(storeA, 'inventory', 'seed-b')));

      // Cook, Mess Manager, Teacher via staff/{uid} fallback: denied on finance & shop-staff collections
      for (const nonFin of [cookA, messA, teacherA]) {
        await assertFails(getDoc(doc(nonFin, 'budgets', 'seed-a')));
        await assertFails(getDoc(doc(nonFin, 'inventory', 'seed-a')));
        await assertFails(getDoc(doc(nonFin, 'inventory', 'seed-a', 'transactions', 'tx-seed-a')));
        await assertFails(getDoc(doc(nonFin, 'school_shop_items', 'seed-a', 'transactions', 'stx-seed-a')));
      }
    });

    it('enforces users/{uid} profile-document fallback when no staff/{uid} doc exists', async () => {
      const userAcctA = profileOnlyCtx('user-acct-a');
      const userStoreA = profileOnlyCtx('user-store-a');
      const parentA1 = profileOnlyCtx('user-parent-a1');

      await assertSucceeds(getDoc(doc(userAcctA, 'budgets', 'seed-a')));
      await assertFails(getDoc(doc(userAcctA, 'budgets', 'seed-b')));

      await assertSucceeds(getDoc(doc(userStoreA, 'inventory', 'seed-a')));
      await assertFails(getDoc(doc(userStoreA, 'budgets', 'seed-a')));

      await assertSucceeds(getDoc(doc(parentA1, 'school_shop_items', 'seed-a')));
      await assertSucceeds(getDoc(doc(parentA1, 'school_academic_bundles', 'bundle-global')));
      await assertFails(getDoc(doc(parentA1, 'budgets', 'seed-a')));
      await assertFails(getDoc(doc(parentA1, 'inventory', 'seed-a')));
    });

    it('Workflow 1: Budget creation, budget_items composite schoolId+budgetId query, update & tenant isolation', async () => {
      const acctA = profileOnlyCtx('staff-acct-a');
      const dirA = profileOnlyCtx('staff-dir-a');
      const acctB = profileOnlyCtx('staff-acct-b');

      await assertSucceeds(setDoc(doc(acctA, 'budgets', 'bud-2026'), { schoolId: A, title: 'Term 2 Budget', total: 50000 }));
      await assertSucceeds(setDoc(doc(acctA, 'budget_items', 'bi-1'), { schoolId: A, budgetId: 'bud-2026', amount: 12000 }));

      const snap = await assertSucceeds(
        getDocs(query(collection(acctA, 'budget_items'), where('schoolId', '==', A), where('budgetId', '==', 'bud-2026'))),
      );
      expect(snap.size).toBe(1);

      await assertSucceeds(updateDoc(doc(acctA, 'budget_items', 'bi-1'), { amount: 15000 }));
      await assertFails(updateDoc(doc(acctB, 'budget_items', 'bi-1'), { amount: 99999 }));
      await assertFails(deleteDoc(doc(acctB, 'budget_items', 'bi-1')));
      // Role separation: Accountant cannot delete budget_items; same-school Director (staff/{uid} fallback) can
      await assertFails(deleteDoc(doc(acctA, 'budget_items', 'bi-1')));
      await assertSucceeds(deleteDoc(doc(dirA, 'budget_items', 'bi-1')));
    });

    it('Workflow 2: Inventory item creation + subcollection stock movement transactions', async () => {
      const storeA = profileOnlyCtx('staff-store-a');
      const storeB = profileOnlyCtx('staff-store-b');
      const cookA = profileOnlyCtx('staff-cook-a');

      await assertSucceeds(setDoc(doc(storeA, 'inventory', 'inv-lab'), { schoolId: A, name: 'Lab Beakers', qty: 30 }));
      await assertSucceeds(
        setDoc(doc(storeA, 'inventory', 'inv-lab', 'transactions', 'tx-in-1'), { schoolId: A, type: 'IN', qty: 30 }),
      );
      const txSnap = await assertSucceeds(getDocs(collection(storeA, 'inventory', 'inv-lab', 'transactions')));
      expect(txSnap.size).toBe(1);

      await assertFails(
        setDoc(doc(storeB, 'inventory', 'inv-lab', 'transactions', 'tx-hijack'), { schoolId: A, type: 'OUT', qty: 30 }),
      );
      await assertFails(getDocs(collection(cookA, 'inventory', 'inv-lab', 'transactions')));
    });

    it('Workflow 3: Payroll run creation by Finance + own-staff payslip read (other staff & cross-school denied)', async () => {
      const dirA = profileOnlyCtx('staff-dir-a');
      const acctB = profileOnlyCtx('staff-acct-b');
      const teacherA1 = profileOnlyCtx('staff-teacher-a1');
      const teacherA2 = profileOnlyCtx('staff-teacher-a2');

      await assertSucceeds(
        setDoc(doc(dirA, 'payroll_runs', 'pr-dec-a1'), { schoolId: A, staffId: 'staff-teacher-a1', netPay: 2500 }),
      );
      await assertSucceeds(getDoc(doc(teacherA1, 'payroll_runs', 'pr-dec-a1')));
      await assertFails(updateDoc(doc(teacherA1, 'payroll_runs', 'pr-dec-a1'), { netPay: 99999 }));
      await assertFails(getDoc(doc(teacherA2, 'payroll_runs', 'pr-dec-a1')));
      await assertFails(getDoc(doc(acctB, 'payroll_runs', 'pr-dec-a1')));
    });

    it('Workflow 4: School Shop storefront browse, Parent order creation, own-order isolation & Finance fulfilment', async () => {
      const storeA = profileOnlyCtx('staff-store-a');
      const acctA = profileOnlyCtx('staff-acct-a');
      const parentA1 = profileOnlyCtx('user-parent-a1');
      const parentA2 = profileOnlyCtx('user-parent-a2');
      const parentB1 = profileOnlyCtx('user-parent-b1');

      // Storekeeper stocks item + logs stock transaction
      await assertSucceeds(setDoc(doc(storeA, 'school_shop_items', 'uniform-m'), { schoolId: A, price: 120, stock: 50 }));
      await assertSucceeds(
        setDoc(doc(storeA, 'school_shop_items', 'uniform-m', 'transactions', 'stx-1'), { schoolId: A, qty: 50 }),
      );

      // Parent A1 browses school-a storefront & creates own order
      const storefront = await assertSucceeds(
        getDocs(query(collection(parentA1, 'school_shop_items'), where('schoolId', '==', A))),
      );
      expect(storefront.size).toBeGreaterThanOrEqual(2);

      await assertSucceeds(
        setDoc(doc(parentA1, 'school_shop_orders', 'ord-a1'), {
          schoolId: A,
          parentId: 'user-parent-a1',
          total: 120,
          paymentStatus: 'UNPAID',
        }),
      );
      const myOrders = await assertSucceeds(
        getDocs(
          query(
            collection(parentA1, 'school_shop_orders'),
            where('schoolId', '==', A),
            where('parentId', '==', 'user-parent-a1'),
          ),
        ),
      );
      expect(myOrders.size).toBe(1);

      // Negative controls: other parents cannot read or hijack the order, nor browse cross-school storefront
      await assertFails(getDoc(doc(parentA2, 'school_shop_orders', 'ord-a1')));
      await assertFails(getDoc(doc(parentB1, 'school_shop_orders', 'ord-a1')));
      await assertFails(getDoc(doc(parentB1, 'school_shop_items', 'uniform-m')));

      // Finance fulfils / marks order paid
      await assertSucceeds(updateDoc(doc(acctA, 'school_shop_orders', 'ord-a1'), { paymentStatus: 'PAID' }));
    });
  },
);
