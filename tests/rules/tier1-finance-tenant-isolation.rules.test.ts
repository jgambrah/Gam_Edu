/**
 * D-053 Tier 1: tenant isolation of finance and procurement collections.
 * Run: npm run test:rules  (Firestore emulator; synthetic data only, never production).
 *
 * For each collection: same-school staff keep working; other-school accounts (staff, finance, parent)
 * cannot read, create into, update or delete another school's documents; schoolId cannot be moved.
 */
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, getDocs, query, where, collection, updateDoc, deleteDoc } from 'firebase/firestore';
import fs from 'node:fs';
import path from 'node:path';

const hasEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const A = 'school-a';
const B = 'school-b';

/** collection -> whether its READ is tenant-scoped in Tier 1 (budget_items read is deferred: client queries by budgetId only). */
const COLLECTIONS: Array<{ name: string; scopedRead: boolean; writeOps: Array<'create' | 'update' | 'delete'> }> = [
  { name: 'vendors', scopedRead: true, writeOps: ['create', 'update', 'delete'] },
  { name: 'sponsors', scopedRead: true, writeOps: ['create', 'update', 'delete'] },
  { name: 'suppliers', scopedRead: true, writeOps: ['create', 'update', 'delete'] },
  { name: 'purchase_orders', scopedRead: true, writeOps: ['create', 'update', 'delete'] },
  { name: 'vendor_bills', scopedRead: true, writeOps: ['create', 'update', 'delete'] },
  { name: 'accountsReceivable', scopedRead: true, writeOps: ['create', 'update', 'delete'] },
  { name: 'inventory', scopedRead: true, writeOps: ['create', 'update', 'delete'] },
  { name: 'products', scopedRead: true, writeOps: ['create', 'update', 'delete'] },
  { name: 'categories', scopedRead: true, writeOps: ['create', 'update', 'delete'] },
  { name: 'pos_transactions', scopedRead: true, writeOps: ['create', 'update'] },
  { name: 'school_shop_items', scopedRead: true, writeOps: ['create', 'update', 'delete'] },
  { name: 'school_shop_transactions', scopedRead: true, writeOps: ['create', 'update', 'delete'] },
  { name: 'accounts', scopedRead: true, writeOps: ['create', 'update', 'delete'] },
  { name: 'budgets', scopedRead: true, writeOps: ['create', 'update', 'delete'] },
  { name: 'budget_items', scopedRead: false, writeOps: ['create', 'update', 'delete'] },
  { name: 'fixed_assets', scopedRead: true, writeOps: ['create', 'update', 'delete'] },
  { name: 'depreciation_logs', scopedRead: true, writeOps: ['create', 'update', 'delete'] },
  { name: 'payroll_settings', scopedRead: true, writeOps: ['create', 'update', 'delete'] },
  { name: 'payroll_runs', scopedRead: true, writeOps: ['create', 'update', 'delete'] },
];

describe.skipIf(!hasEmulator)('Firestore Rules: D-053 Tier 1 finance tenant isolation', () => {
  let env: RulesTestEnvironment;
  beforeAll(async () => {
    env = await initializeTestEnvironment({ projectId: 'demo-gam-edu-d053', firestore: { rules: fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8') } });
  });
  afterAll(async () => { if (env) await env.cleanup(); });

  beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      const people: Array<[string, string, string]> = [
        ['dir-a', A, 'Director'], ['acc-a', A, 'Accountant'], ['teacher-a', A, 'Teacher'], ['parent-a', A, 'Parent'],
        ['dir-b', B, 'Director'], ['acc-b', B, 'Accountant'], ['teacher-b', B, 'Teacher'], ['parent-b', B, 'Parent'],
      ];
      for (const [uid, schoolId, role] of people) {
        await setDoc(doc(db, 'users', uid), { schoolId, role });
        if (!['Parent', 'Student'].includes(role)) await setDoc(doc(db, 'staff', uid), { schoolId, role });
      }
      for (const c of COLLECTIONS) {
        await setDoc(doc(db, c.name, 'doc-a'), { schoolId: A, name: 'A item', staffId: 'acc-a', amount: 1 });
        await setDoc(doc(db, c.name, 'doc-b'), { schoolId: B, name: 'B item', staffId: 'acc-b', amount: 1 });
      }
    });
  });

  const as = (uid: string) => env.authenticatedContext(uid).firestore();

  for (const c of COLLECTIONS) {
    describe(c.name, () => {
      if (c.scopedRead) {
        it('same-school finance staff read by id and by schoolId query', async () => {
          await assertSucceeds(getDoc(doc(as('acc-a'), c.name, 'doc-a')));
          await assertSucceeds(getDocs(query(collection(as('acc-a'), c.name), where('schoolId', '==', A))));
          await assertSucceeds(getDoc(doc(as('dir-a'), c.name, 'doc-a')));
        });
        it('other-school accounts (finance, teacher, parent) cannot read this school\'s documents', async () => {
          for (const uid of ['acc-b', 'dir-b', 'teacher-b', 'parent-b']) {
            await assertFails(getDoc(doc(as(uid), c.name, 'doc-a')));
            await assertFails(getDocs(query(collection(as(uid), c.name), where('schoolId', '==', A))));
          }
        });
        it('an unfiltered list is denied (no school-wide scan)', async () => {
          await assertFails(getDocs(collection(as('acc-b'), c.name)));
          await assertFails(getDocs(collection(as('parent-b'), c.name)));
        });
      }
      if (c.writeOps.includes('create')) {
        it('same-school director creates; other-school staff cannot create into this school', async () => {
          await assertSucceeds(setDoc(doc(as('dir-a'), c.name, 'new-a'), { schoolId: A, name: 'n' }));
          await assertFails(setDoc(doc(as('dir-b'), c.name, 'forged-a'), { schoolId: A, name: 'x' }));
          await assertFails(setDoc(doc(as('teacher-b'), c.name, 'forged-a2'), { schoolId: A, name: 'x' }));
          await assertFails(setDoc(doc(as('acc-b'), c.name, 'forged-a3'), { schoolId: A, name: 'x' }));
          await assertFails(setDoc(doc(as('dir-a'), c.name, 'cross'), { schoolId: B, name: 'x' }));
        });
      }
      if (c.writeOps.includes('update')) {
        it('same-school update works; other-school update is denied; schoolId cannot be moved', async () => {
          await assertSucceeds(updateDoc(doc(as('dir-a'), c.name, 'doc-a'), { name: 'renamed' }));
          await assertFails(updateDoc(doc(as('dir-b'), c.name, 'doc-a'), { name: 'hijack' }));
          await assertFails(updateDoc(doc(as('teacher-b'), c.name, 'doc-a'), { name: 'hijack' }));
          await assertFails(updateDoc(doc(as('acc-b'), c.name, 'doc-a'), { name: 'hijack' }));
          await assertFails(updateDoc(doc(as('dir-a'), c.name, 'doc-a'), { schoolId: B }));
        });
      }
      if (c.writeOps.includes('delete')) {
        it('same-school delete works; other-school delete is denied', async () => {
          await assertFails(deleteDoc(doc(as('dir-b'), c.name, 'doc-a')));
          await assertFails(deleteDoc(doc(as('teacher-b'), c.name, 'doc-a')));
          await assertSucceeds(deleteDoc(doc(as('dir-a'), c.name, 'doc-a')));
        });
      }
    });
  }

  describe('school_shop_orders (parent flow preserved)', () => {
    beforeEach(async () => {
      await env.withSecurityRulesDisabled(async ctx => {
        const db = ctx.firestore();
        await setDoc(doc(db, 'school_shop_orders', 'o-a'), { schoolId: A, parentId: 'parent-a', paymentStatus: 'UNPAID' });
        await setDoc(doc(db, 'school_shop_orders', 'o-b'), { schoolId: B, parentId: 'parent-b', paymentStatus: 'UNPAID' });
      });
    });
    it('a parent still places an UNPAID order in their own school', async () => {
      await assertSucceeds(setDoc(doc(as('parent-a'), 'school_shop_orders', 'new'), { schoolId: A, parentId: 'parent-a', paymentStatus: 'UNPAID' }));
    });
    it('a parent cannot place an order into another school, or as someone else', async () => {
      await assertFails(setDoc(doc(as('parent-b'), 'school_shop_orders', 'x1'), { schoolId: A, parentId: 'parent-b', paymentStatus: 'UNPAID' }));
      await assertFails(setDoc(doc(as('parent-a'), 'school_shop_orders', 'x2'), { schoolId: A, parentId: 'parent-b', paymentStatus: 'UNPAID' }));
      await assertFails(setDoc(doc(as('parent-a'), 'school_shop_orders', 'x3'), { schoolId: A, parentId: 'parent-a', paymentStatus: 'PAID' }));
    });
    it('same-school reads work; other-school reads and updates are denied', async () => {
      await assertSucceeds(getDoc(doc(as('parent-a'), 'school_shop_orders', 'o-a')));
      await assertSucceeds(getDocs(query(collection(as('acc-a'), 'school_shop_orders'), where('schoolId', '==', A))));
      await assertFails(getDoc(doc(as('parent-b'), 'school_shop_orders', 'o-a')));
      await assertFails(getDoc(doc(as('acc-b'), 'school_shop_orders', 'o-a')));
      await assertFails(updateDoc(doc(as('acc-b'), 'school_shop_orders', 'o-a'), { paymentStatus: 'PAID' }));
      await assertSucceeds(updateDoc(doc(as('acc-a'), 'school_shop_orders', 'o-a'), { paymentStatus: 'PAID' }));
    });
  });

  describe('school_academic_bundles (public read preserved, write scoped)', () => {
    it('anyone may still read; other-school staff cannot write', async () => {
      await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), 'school_academic_bundles', 'b-a'), { schoolId: A, name: 'Bundle' }); });
      await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'school_academic_bundles', 'b-a')));
      await assertSucceeds(updateDoc(doc(as('dir-a'), 'school_academic_bundles', 'b-a'), { name: 'ok' }));
      await assertFails(updateDoc(doc(as('dir-b'), 'school_academic_bundles', 'b-a'), { name: 'hijack' }));
      await assertFails(setDoc(doc(as('teacher-b'), 'school_academic_bundles', 'forged'), { schoolId: A }));
    });
  });
});
