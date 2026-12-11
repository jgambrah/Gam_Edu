/**
 * Parent financial privacy (billing completion, item A). Run with the Firestore emulator:
 *   npm run test:rules   (or FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx vitest run -c vitest.rules.config.ts tests/rules/financial-privacy.rules.test.ts)
 * Synthetic data only.
 */
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, getDocs, query, where, collection, collectionGroup, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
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
        ['cook-1', S, 'Cook'], ['lib-1', S, 'Librarian'], ['nurse-1', S, 'Nurse'], ['sec-1', S, 'Secretary'],
        ['driver-1', S, 'Transport Staff'], ['hr-1', S, 'HR Officer'], ['bursar-1', S, 'Bursar'], ['teacher-b', OTHER, 'Teacher'],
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
      // A daily canteen levy (attendance charging) and a termly transport bill
      await setDoc(doc(db, 'financialRecords', 'canteen-stu-1-2027-01-12'), { ...bill('stu-1'), type: 'Canteen Fee (Daily)', billedAmount: 6 });
      await setDoc(doc(db, 'financialRecords', 'transport-termly-stu-1-T2'), { ...bill('stu-1'), type: 'Transport Fee (Termly)', billedAmount: 300 });
      await setDoc(doc(db, 'financialRecords', 'canteen-stu-1-2027-01-11'), { ...bill('stu-1', OTHER), type: 'Canteen Fee (Daily)', billedAmount: 6 });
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
    it('finance staff and the director of the school keep access; other schools do not', async () => {
      await assertSucceeds(bills(as('acc-1'), where('schoolId', '==', S)));
      await assertSucceeds(bills(as('bursar-1'), where('schoolId', '==', S)));
      await assertSucceeds(getDoc(doc(as('dir-1'), 'financialRecords', 'bill-3')));
      await assertFails(getDoc(doc(as('acc-b'), 'financialRecords', 'bill-1')));
      await assertFails(bills(as('acc-b'), where('schoolId', '==', S)));
    });
    it('looking up a bill that does not exist is still allowed (billing existence checks)', async () => {
      await assertSucceeds(getDoc(doc(as('teacher-1'), 'financialRecords', 'canteen-stu-1-2027-01-12')));
    });
  });

  describe('BILL-16: role-scoped access', () => {
    const levy = (extra: Record<string, any> = {}) => ({ ...bill('stu-1'), type: 'Canteen Fee (Daily)', billedAmount: 6, ...extra });
    it('teachers: no tuition bills, receipts, waivers or school-wide lists; knowing an id is not enough', async () => {
      const t = as('teacher-1');
      await assertFails(getDoc(doc(t, 'financialRecords', 'bill-3')));
      await assertFails(bills(t, where('schoolId', '==', S)));
      await assertFails(bills(t, where('schoolId', '==', S), where('classId', '==', 'b4')));
      await assertFails(getDocs(collection(t, 'financialRecords', 'bill-1', 'payments')));
      await assertFails(getDocs(query(collectionGroup(t, 'payments'), where('schoolId', '==', S))));
      await assertFails(getDoc(doc(t, 'waiverRequests', 'w1')));
      await assertFails(updateDoc(doc(t, 'financialRecords', 'bill-1'), { billedAmount: 1 }));
      await assertFails(setDoc(doc(t, 'financialRecords', 'new-tuition'), { ...bill('stu-1'), type: 'Tuition Fee' }));
      await assertFails(deleteDoc(doc(t, 'financialRecords', 'bill-1')));
    });
    it('teachers: what attendance charging needs (service bills by id, void/restore, unpaid delete)', async () => {
      const t = as('teacher-1');
      await assertSucceeds(getDoc(doc(t, 'financialRecords', 'canteen-stu-1-2027-01-12')));
      await assertSucceeds(getDoc(doc(t, 'financialRecords', 'transport-termly-stu-1-T2')));
      await assertSucceeds(getDoc(doc(t, 'financialRecords', 'canteen-stu-9-2027-01-12'))); // not there yet
      await assertSucceeds(updateDoc(doc(t, 'financialRecords', 'canteen-stu-1-2027-01-12'),
        { billedAmount: 0, originalBilledAmount: 6, waiverAmount: 0, originalWaiverAmount: 0, voided: true, voidReason: 'absent', voidedAt: serverTimestamp(), status: 'Void' }));
      await assertSucceeds(updateDoc(doc(t, 'financialRecords', 'canteen-stu-1-2027-01-12'),
        { billedAmount: 6, waiverAmount: 0, voided: false, voidReason: null, restoredAt: serverTimestamp(), status: 'Unpaid' }));
      // nothing else on a levy: not the student, not the amount paid
      await assertFails(updateDoc(doc(t, 'financialRecords', 'canteen-stu-1-2027-01-12'), { studentId: 'stu-3' }));
      await assertFails(updateDoc(doc(t, 'financialRecords', 'canteen-stu-1-2027-01-12'), { description: 'x' }));
      await assertFails(updateDoc(doc(t, 'financialRecords', 'transport-termly-stu-1-T2'), { billedAmount: 0, voided: true }));
      await assertSucceeds(deleteDoc(doc(t, 'financialRecords', 'canteen-stu-1-2027-01-12')));
      await assertFails(deleteDoc(doc(t, 'financialRecords', 'transport-termly-stu-1-T2')));
      await assertFails(setDoc(doc(t, 'financialRecords', 'x-termly'), { ...bill('stu-1'), type: 'Canteen Fee (Termly)', billedAmount: 300 }));
    });
    it('teachers of another school: nothing, not even a service bill', async () => {
      await assertFails(getDoc(doc(as('teacher-b'), 'financialRecords', 'canteen-stu-1-2027-01-12')));
      await assertFails(deleteDoc(doc(as('teacher-b'), 'financialRecords', 'canteen-stu-1-2027-01-12')));
      await assertFails(deleteDoc(doc(as('teacher-1'), 'financialRecords', 'canteen-stu-1-2027-01-11'))); // other school's levy
    });
    it('a librarian creates an overdue-library fine and nothing else', async () => {
      const l = as('lib-1');
      const fine = { schoolId: S, studentId: 'stu-1', studentName: 'X', feeType: 'Library Overdue Fine', description: 'Overdue', billedAmount: 3, amountPaid: 0, waiverAmount: 0, status: 'Unpaid' };
      await assertSucceeds(setDoc(doc(l, 'financialRecords', 'fine-1'), fine));
      await assertFails(setDoc(doc(l, 'financialRecords', 'fine-2'), { ...fine, type: 'Tuition Fee' }));
      await assertFails(setDoc(doc(l, 'financialRecords', 'fine-3'), { ...fine, amountPaid: 3 }));
      await assertFails(setDoc(doc(l, 'financialRecords', 'fine-4'), { ...fine, schoolId: OTHER }));
      await assertFails(getDoc(doc(l, 'financialRecords', 'bill-1')));
      await assertFails(getDoc(doc(l, 'financialRecords', 'canteen-stu-1-2027-01-12')));
      await assertFails(bills(l, where('schoolId', '==', S)));
    });
    it('cooks, drivers, nurses, secretaries and HR: no financial access at all', async () => {
      for (const uid of ['cook-1', 'driver-1', 'nurse-1', 'sec-1', 'hr-1']) {
        const d = as(uid);
        await assertFails(getDoc(doc(d, 'financialRecords', 'bill-1')));
        await assertFails(getDoc(doc(d, 'financialRecords', 'canteen-stu-1-2027-01-12')));
        await assertFails(bills(d, where('schoolId', '==', S)));
        await assertFails(getDocs(collection(d, 'financialRecords', 'bill-1', 'payments')));
        await assertFails(getDoc(doc(d, 'waiverRequests', 'w1')));
        await assertFails(setDoc(doc(d, 'financialRecords', `canteen-stu-1-2027-01-13-${uid}`), levy()));
        await assertFails(getDocs(query(collection(d, 'serviceArrangements'), where('schoolId', '==', S))));
      }
    });
    it('finance roles keep the full ledger', async () => {
      await assertSucceeds(getDocs(collection(as('bursar-1'), 'financialRecords', 'bill-1', 'payments')));
      await assertSucceeds(getDoc(doc(as('bursar-1'), 'waiverRequests', 'w1')));
      await assertSucceeds(getDocs(query(collection(as('acc-1'), 'serviceArrangements'), where('schoolId', '==', S))));
      await assertSucceeds(getDocs(query(collection(as('teacher-1'), 'serviceArrangements'), where('schoolId', '==', S), where('status', '==', 'Approved'))));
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
