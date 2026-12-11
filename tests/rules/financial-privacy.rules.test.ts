/**
 * Parent financial privacy (billing completion, item A). Run with the Firestore emulator:
 *   npm run test:rules   (or FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx vitest run -c vitest.rules.config.ts tests/rules/financial-privacy.rules.test.ts)
 * Synthetic data only.
 */
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, getDocs, query, where, collection, collectionGroup } from 'firebase/firestore';
import fs from 'node:fs';
import path from 'node:path';

const hasEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const S = 'school-a';
const OTHER = 'school-b';
const bill = (studentId: string, schoolId = S) => ({ schoolId, studentId, studentName: 'X', type: 'Tuition Fee', billedAmount: 900, amountPaid: 0, waiverAmount: 0, status: 'Unpaid' });

describe.skipIf(!hasEmulator)('Firestore Rules: parent financial privacy', () => {
  let env: RulesTestEnvironment;
  beforeAll(async () => {
    env = await initializeTestEnvironment({ projectId: 'demo-gam-edu-privacy', firestore: { rules: fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8') } });
  });
  afterAll(async () => { if (env) await env.cleanup(); });

  beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      const people: Array<[string, string, string]> = [
        ['acc-1', S, 'Accountant'], ['dir-1', S, 'Director'], ['teacher-1', S, 'Teacher'],
        ['parent-1', S, 'Parent'], ['parent-2', S, 'Parent'], ['parent-3', S, 'Parent'], ['parent-u', S, 'Parent'], ['stu-1', S, 'Student'],
        ['acc-b', OTHER, 'Accountant'], ['parent-b', OTHER, 'Parent'],
      ];
      for (const [uid, schoolId, role] of people) {
        await setDoc(doc(db, 'users', uid), { schoolId, role });
        if (!['Parent', 'Student'].includes(role)) await setDoc(doc(db, 'staff', uid), { schoolId, role });
      }
      await setDoc(doc(db, 'parents', 'parent-1'), { schoolId: S, studentIds: ['stu-1'] }); // linked by parent record
      await setDoc(doc(db, 'parents', 'parent-2'), { schoolId: S, studentIds: [] });
      await setDoc(doc(db, 'parents', 'parent-3'), { schoolId: S });                       // no linked children
      await setDoc(doc(db, 'users', 'parent-u'), { schoolId: S, role: 'Parent', studentIds: ['stu-3'] }); // linked by user profile only
      await setDoc(doc(db, 'parents', 'parent-b'), { schoolId: OTHER, studentIds: ['stu-1'] }); // other school
      await setDoc(doc(db, 'students', 'stu-2'), { schoolId: S, parentId: 'parent-2' });     // linked by student record
      await setDoc(doc(db, 'students', 'stu-1'), { schoolId: S });
      await setDoc(doc(db, 'students', 'stu-3'), { schoolId: S });

      await setDoc(doc(db, 'financialRecords', 'bill-1'), bill('stu-1'));
      await setDoc(doc(db, 'financialRecords', 'bill-2'), bill('stu-2'));
      await setDoc(doc(db, 'financialRecords', 'bill-3'), bill('stu-3'));
      await setDoc(doc(db, 'financialRecords', 'bill-adm'), bill('ADM-0001'));            // filed under an admission no.
      await setDoc(doc(db, 'financialRecords', 'bill-nostudent'), { ...bill(''), studentId: '' });
      await setDoc(doc(db, 'financialRecords', 'bill-b'), bill('stu-1', OTHER));
      await setDoc(doc(db, 'financialRecords', 'bill-1', 'payments', 'p1'), { schoolId: S, studentId: 'stu-1', amount: 100 });
      await setDoc(doc(db, 'financialRecords', 'bill-3', 'payments', 'p3'), { schoolId: S, studentId: 'stu-3', amount: 50 });
      await setDoc(doc(db, 'waiverRequests', 'w1'), { schoolId: S, studentId: 'stu-1', amount: 50, status: 'Pending' });
      await setDoc(doc(db, 'waiverRequests', 'w3'), { schoolId: S, studentId: 'stu-3', amount: 80, status: 'Pending' });
      const arr = (studentId: string, status: string) => ({ schoolId: S, studentId, service: 'canteen', method: 'Daily', rate: 6, effectiveFrom: '2027-01-01', status, reason: 'r', requestedBy: 'acc-1' });
      await setDoc(doc(db, 'serviceArrangements', 'a1'), arr('stu-1', 'Approved'));
      await setDoc(doc(db, 'serviceArrangements', 'a1p'), arr('stu-1', 'Pending'));
      await setDoc(doc(db, 'serviceArrangements', 'a3'), arr('stu-3', 'Approved'));
    });
  });

  const as = (uid: string) => env.authenticatedContext(uid).firestore();
  const bills = (db: any, ...w: any[]) => getDocs(query(collection(db, 'financialRecords'), ...w));

  describe('bills', () => {
    it('a linked parent reads their child\'s bills (get and studentId query)', async () => {
      await assertSucceeds(getDoc(doc(as('parent-1'), 'financialRecords', 'bill-1')));
      await assertSucceeds(bills(as('parent-1'), where('schoolId', '==', S), where('studentId', '==', 'stu-1')));
      await assertSucceeds(getDoc(doc(as('parent-2'), 'financialRecords', 'bill-2'))); // via students/stu-2.parentId
      await assertSucceeds(bills(as('parent-2'), where('schoolId', '==', S), where('studentId', '==', 'stu-2')));
      await assertSucceeds(getDoc(doc(as('parent-u'), 'financialRecords', 'bill-3'))); // via users/{uid}.studentIds
      await assertFails(getDoc(doc(as('parent-u'), 'financialRecords', 'bill-1')));
    });
    it('a parent cannot read another child\'s bill, or list the school', async () => {
      await assertFails(getDoc(doc(as('parent-1'), 'financialRecords', 'bill-3')));
      await assertFails(bills(as('parent-1'), where('schoolId', '==', S)));
      await assertFails(bills(as('parent-1'), where('schoolId', '==', S), where('studentId', 'in', ['stu-1', 'stu-3'])));
      await assertFails(bills(as('parent-1'), where('schoolId', '==', S), where('studentId', '==', 'stu-3')));
    });
    it('missing or ambiguous linkage gives no access', async () => {
      await assertFails(getDoc(doc(as('parent-3'), 'financialRecords', 'bill-1')));
      await assertFails(getDoc(doc(as('parent-1'), 'financialRecords', 'bill-adm')));
      await assertFails(getDoc(doc(as('parent-1'), 'financialRecords', 'bill-nostudent')));
    });
    it('a parent of another school cannot read, even with a matching child id', async () => {
      await assertFails(getDoc(doc(as('parent-b'), 'financialRecords', 'bill-1')));
    });
    it('a student reads only their own bills', async () => {
      await assertSucceeds(getDoc(doc(as('stu-1'), 'financialRecords', 'bill-1')));
      await assertFails(getDoc(doc(as('stu-1'), 'financialRecords', 'bill-3')));
    });
    it('finance staff, director and teachers of the school keep access; other schools do not', async () => {
      await assertSucceeds(bills(as('acc-1'), where('schoolId', '==', S)));
      await assertSucceeds(getDoc(doc(as('dir-1'), 'financialRecords', 'bill-3')));
      await assertSucceeds(getDoc(doc(as('teacher-1'), 'financialRecords', 'bill-3')));
      await assertFails(getDoc(doc(as('acc-b'), 'financialRecords', 'bill-1')));
      await assertFails(bills(as('acc-b'), where('schoolId', '==', S)));
    });
    it('looking up a bill that does not exist is still allowed (billing existence checks)', async () => {
      await assertSucceeds(getDoc(doc(as('teacher-1'), 'financialRecords', 'canteen-stu-1-2027-01-12')));
    });
  });

  describe('receipts', () => {
    it('a linked parent reads their child\'s receipts only', async () => {
      await assertSucceeds(getDocs(collection(as('parent-1'), 'financialRecords', 'bill-1', 'payments')));
      await assertFails(getDocs(collection(as('parent-1'), 'financialRecords', 'bill-3', 'payments')));
      await assertSucceeds(getDocs(collection(as('parent-u'), 'financialRecords', 'bill-3', 'payments')));
      await assertSucceeds(getDocs(collection(as('acc-1'), 'financialRecords', 'bill-3', 'payments')));
      await assertFails(getDocs(collection(as('acc-b'), 'financialRecords', 'bill-1', 'payments')));
    });
    it('school-wide receipt feed is staff only', async () => {
      await assertFails(getDocs(query(collectionGroup(as('parent-1'), 'payments'), where('schoolId', '==', S))));
      await assertSucceeds(getDocs(query(collectionGroup(as('acc-1'), 'payments'), where('schoolId', '==', S))));
    });
  });

  describe('waiver requests', () => {
    it('no longer readable by any signed-in user', async () => {
      await assertFails(getDocs(query(collection(as('parent-1'), 'waiverRequests'), where('schoolId', '==', S))));
      await assertFails(getDoc(doc(as('parent-1'), 'waiverRequests', 'w3')));
      await assertFails(getDoc(doc(as('acc-b'), 'waiverRequests', 'w1')));
      await assertSucceeds(getDocs(query(collection(as('acc-1'), 'waiverRequests'), where('schoolId', '==', S), where('status', '==', 'Pending'))));
      await assertSucceeds(getDoc(doc(as('parent-1'), 'waiverRequests', 'w1')));
    });
  });

  describe('service arrangements', () => {
    it('a linked parent reads only the approved arrangements of their child', async () => {
      const q = (studentId: string, status?: string) => getDocs(query(collection(as('parent-1'), 'serviceArrangements'),
        where('schoolId', '==', S), where('studentId', '==', studentId), ...(status ? [where('status', '==', status)] : [])));
      await assertSucceeds(q('stu-1', 'Approved'));
      await assertFails(q('stu-1'));                 // would include the pending one
      await assertFails(q('stu-3', 'Approved'));
      await assertFails(getDoc(doc(as('parent-1'), 'serviceArrangements', 'a1p')));
    });
  });
});
