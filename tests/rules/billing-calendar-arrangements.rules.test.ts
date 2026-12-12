/**
 * Firestore Rules: academic calendar at the attendance / daily-levy write boundary, the calendar-day register,
 * and individual canteen / transport arrangements.
 *
 * Requires Java 17+ and the Firestore Emulator (`npm run test:rules`). Skipped when FIRESTORE_EMULATOR_HOST is unset.
 * Dates (term 2027-01-11 … 2027-04-09): 2027-01-13 Wednesday, 2027-01-16 Saturday, 2027-03-08 Monday.
 */
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, writeBatch, Timestamp, collection, getDocs, query, where } from 'firebase/firestore';
import fs from 'node:fs';
import path from 'node:path';

const hasEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const S = 'school-a';
const OTHER = 'school-b';

const att = (dateStr: string, extra: Record<string, unknown> = {}) => ({
  schoolId: S, classId: 'b4', studentId: 'stu-1', studentName: 'Ama', status: 'Present', dateStr,
  date: Timestamp.fromDate(new Date(`${dateStr}T00:00:00Z`)), ...extra,
});
const levy = (service: 'canteen' | 'transport', dateStr: string) => ({
  schoolId: S, studentId: 'stu-1', studentName: 'Ama', classId: 'b4',
  type: service === 'canteen' ? 'Canteen Fee (Daily)' : 'Transport Fee (Daily)',
  billedAmount: 10, amountPaid: 0, waiverAmount: 0, status: 'Unpaid', isArchived: false,
});
const arrangement = (extra: Record<string, unknown> = {}) => ({
  schoolId: S, studentId: 'stu-1', service: 'canteen', method: 'Daily', rate: 7, effectiveFrom: '2027-01-11',
  effectiveTo: null, reason: 'Staff child', status: 'Pending', requestedBy: 'acc-1', ...extra,
});

describe.skipIf(!hasEmulator)('Firestore Rules: calendar enforcement and service arrangements', () => {
  let env: RulesTestEnvironment;

  beforeAll(async () => {
    env = await initializeTestEnvironment({ projectId: 'demo-gam-edu', firestore: { rules: fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8') } });
  });
  afterAll(async () => { if (env) await env.cleanup(); });

  beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      const people: Array<[string, string, string]> = [
        ['teacher-1', S, 'Teacher'], ['acc-1', S, 'Accountant'], ['dir-1', S, 'Director'], ['admin-1', S, 'Administrator'],
        ['parent-1', S, 'Parent'], ['parent-x', S, 'Parent'], ['teacher-b', OTHER, 'Teacher'], ['acc-b', OTHER, 'Accountant'], ['dir-b', OTHER, 'Director'],
        ['cook-1', S, 'Cook'], ['sec-1', S, 'Secretary'], ['lib-1', S, 'Librarian'], ['class-t', S, 'Class Teacher'],
      ];
      for (const [uid, schoolId, role] of people) {
        await setDoc(doc(db, 'users', uid), { schoolId, role });
        if (role !== 'Parent') await setDoc(doc(db, 'staff', uid), { schoolId, role });
      }
      await setDoc(doc(db, 'parents', 'parent-1'), { schoolId: S, studentIds: ['stu-1'] });
      await setDoc(doc(db, 'parents', 'parent-x'), { schoolId: S, studentIds: ['stu-9'] });
      await setDoc(doc(db, 'attendance', 'existing-normal-record'), att('2027-01-13'));
      await setDoc(doc(db, 'attendance', 'existing-normal-record', 'notes', 'n1'), { schoolId: S, text: 'x' });
      await setDoc(doc(db, 'schools', S), { termStartDate: '2027-01-11', termEndDate: '2027-04-09' });
      await setDoc(doc(db, 'schoolCalendarDays', `${S}_2027-03-08`), { schoolId: S, dateStr: '2027-03-08', kind: 'Public Holiday', attendance: 'closed', updatedBy: 'admin-1' });
      await setDoc(doc(db, 'schoolCalendarDays', `${S}_2027-01-16`), { schoolId: S, dateStr: '2027-01-16', kind: 'Exceptional School Day', attendance: 'open', services: { canteen: true }, updatedBy: 'admin-1' });
      await setDoc(doc(db, 'schoolCalendarDays', `${S}_2027-04-20`), { schoolId: S, dateStr: '2027-04-20', kind: 'Vacation Session', attendance: 'open', classIds: ['jhs3'], updatedBy: 'admin-1' });
      await setDoc(doc(db, 'attendance', 'existing-holiday-record'), att('2027-03-08'));
      // BILL-27: records written before schoolId was stored (synthetic)
      const legacy = (extra: Record<string, any>) => { const a: any = { ...att('2027-01-13'), ...extra }; delete a.schoolId; return a; };
      await setDoc(doc(db, 'students', 'stu-own'), { schoolId: S });
      await setDoc(doc(db, 'students', 'stu-other'), { schoolId: OTHER });
      await setDoc(doc(db, 'classes', 'cls-own'), { schoolId: S });
      await setDoc(doc(db, 'attendance', 'legacy-own-student'), legacy({ studentId: 'stu-own' }));
      await setDoc(doc(db, 'attendance', 'legacy-other-student'), legacy({ studentId: 'stu-other' }));
      await setDoc(doc(db, 'attendance', 'legacy-own-class'), legacy({ studentId: '', classId: 'cls-own' }));
      await setDoc(doc(db, 'attendance', 'legacy-unknown'), legacy({ studentId: 'stu-gone', classId: 'cls-gone' }));
      await setDoc(doc(db, 'serviceArrangements', 'approved-1'), arrangement({ status: 'Approved', approvedBy: 'dir-1' }));
      await setDoc(doc(db, 'serviceArrangements', 'pending-1'), arrangement({ rate: 5 }));
    });
  });

  const as = (uid: string) => env.authenticatedContext(uid).firestore();

  describe('attendance', () => {
    it('allows a normal school day', async () => {
      await assertSucceeds(setDoc(doc(as('teacher-1'), 'attendance', 'a1'), att('2027-01-13')));
    });
    it('refuses weekends, holidays, before re-opening and after closing', async () => {
      const db = as('teacher-1');
      await assertFails(setDoc(doc(db, 'attendance', 'a2'), att('2027-01-17')));
      await assertFails(setDoc(doc(db, 'attendance', 'a3'), att('2027-03-08', { studentId: 'stu-2' })));
      await assertFails(setDoc(doc(db, 'attendance', 'a4'), att('2027-01-08')));
      await assertFails(setDoc(doc(db, 'attendance', 'a5'), att('2027-04-12')));
    });
    it('allows an authorised exceptional day and a vacation session for its classes only', async () => {
      const db = as('teacher-1');
      await assertSucceeds(setDoc(doc(db, 'attendance', 'a6'), att('2027-01-16')));
      await assertSucceeds(setDoc(doc(db, 'attendance', 'a7'), att('2027-04-20', { classId: 'jhs3' })));
      await assertFails(setDoc(doc(db, 'attendance', 'a8'), att('2027-04-20', { classId: 'b4' })));
    });
    it('refuses another school and malformed dates', async () => {
      await assertFails(setDoc(doc(as('teacher-b'), 'attendance', 'a9'), att('2027-01-13')));
      await assertFails(setDoc(doc(as('teacher-1'), 'attendance', 'a10'), att('13/01/2027')));
    });
    it('administrator correction with a recorded reason; not for teachers', async () => {
      const override = (by: string) => ({ eligibilityOverride: { reason: 'Register lost; re-entered from paper', by } });
      await assertFails(setDoc(doc(as('teacher-1'), 'attendance', 'a11'), att('2027-01-17', override('teacher-1'))));
      await assertSucceeds(setDoc(doc(as('admin-1'), 'attendance', 'a12'), att('2027-01-17', override('admin-1'))));
      await assertFails(setDoc(doc(as('admin-1'), 'attendance', 'a13'), att('2027-01-17', { eligibilityOverride: { reason: 'x', by: 'admin-1' } })));
    });
    it('keeps an existing record correctable even if the day was later closed', async () => {
      await assertSucceeds(updateDoc(doc(as('teacher-1'), 'attendance', 'existing-holiday-record'), { status: 'Absent' }));
      // ...but moving it to another class on that closed day is checked like a new record
      await assertFails(updateDoc(doc(as('teacher-1'), 'attendance', 'existing-holiday-record'), { classId: 'jhs3' }));
    });
    // BILL-22: school isolation for every attendance operation
    it('staff of another school cannot update, delete or re-home a record; parents cannot write', async () => {
      await assertFails(updateDoc(doc(as('teacher-b'), 'attendance', 'existing-normal-record'), { status: 'Absent' }));
      await assertFails(deleteDoc(doc(as('teacher-b'), 'attendance', 'existing-normal-record')));
      await assertFails(updateDoc(doc(as('teacher-1'), 'attendance', 'existing-normal-record'), { schoolId: OTHER }));
      await assertFails(updateDoc(doc(as('parent-1'), 'attendance', 'existing-normal-record'), { status: 'Absent' }));
      await assertSucceeds(updateDoc(doc(as('teacher-1'), 'attendance', 'existing-normal-record'), { status: 'Late' }));
      await assertSucceeds(deleteDoc(doc(as('admin-1'), 'attendance', 'existing-normal-record')));
    });
    // BILL-27: a record without schoolId belongs to its student's (or class's) school, never the requester's
    it('legacy records without schoolId: ownership comes from the student or class record', async () => {
      await assertSucceeds(updateDoc(doc(as('teacher-1'), 'attendance', 'legacy-own-student'), { status: 'Late' }));
      await assertSucceeds(updateDoc(doc(as('teacher-1'), 'attendance', 'legacy-own-class'), { status: 'Late' }));
      await assertSucceeds(updateDoc(doc(as('teacher-1'), 'attendance', 'legacy-own-student'), { schoolId: S }));   // given its verified school
      await assertFails(updateDoc(doc(as('teacher-1'), 'attendance', 'legacy-own-class'), { schoolId: OTHER }));
      await assertFails(updateDoc(doc(as('teacher-1'), 'attendance', 'legacy-other-student'), { status: 'Late' }));
      await assertFails(deleteDoc(doc(as('admin-1'), 'attendance', 'legacy-other-student')));
      await assertSucceeds(updateDoc(doc(as('teacher-b'), 'attendance', 'legacy-other-student'), { status: 'Late' })); // its real school
    });
    it('legacy records whose ownership cannot be established: refused, even to administrators', async () => {
      await assertFails(updateDoc(doc(as('admin-1'), 'attendance', 'legacy-unknown'), { status: 'Late' }));
      await assertFails(deleteDoc(doc(as('dir-1'), 'attendance', 'legacy-unknown')));
      await assertFails(updateDoc(doc(as('teacher-1'), 'attendance', 'legacy-unknown'), { schoolId: S }));
    });
    // BILL-29: whoever may save a register may also record its levies (academic staff and finance roles)
    it('attendance is written by academic staff and finance roles only', async () => {
      await assertSucceeds(setDoc(doc(as('class-t'), 'attendance', 'b29-1'), att('2027-01-13')));
      await assertSucceeds(setDoc(doc(as('acc-1'), 'attendance', 'b29-2'), att('2027-01-13')));
      await assertSucceeds(updateDoc(doc(as('acc-1'), 'attendance', 'existing-normal-record'), { status: 'Late' }));
      for (const uid of ['cook-1', 'sec-1', 'lib-1']) {
        await assertFails(setDoc(doc(as(uid), 'attendance', `b29-${uid}`), att('2027-01-13')));
        await assertFails(updateDoc(doc(as(uid), 'attendance', 'existing-normal-record'), { status: 'Absent' }));
        await assertFails(deleteDoc(doc(as(uid), 'attendance', 'existing-normal-record')));
      }
    });
    it('attendance sub-documents: no client writes; reads stay within the school', async () => {
      await assertFails(setDoc(doc(as('teacher-1'), 'attendance', 'existing-normal-record', 'notes', 'n2'), { schoolId: S }));
      await assertFails(setDoc(doc(as('teacher-b'), 'attendance', 'existing-normal-record', 'notes', 'n3'), { schoolId: OTHER }));
      await assertSucceeds(getDoc(doc(as('teacher-1'), 'attendance', 'existing-normal-record', 'notes', 'n1')));
      await assertFails(getDoc(doc(as('teacher-b'), 'attendance', 'existing-normal-record', 'notes', 'n1')));
    });
    it('incomplete calendar: no term dates → weekdays allowed, weekends still refused', async () => {
      await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), 'schools', S), { name: 'A' }); });
      await assertSucceeds(setDoc(doc(as('teacher-1'), 'attendance', 'a14'), att('2026-12-02')));
      await assertFails(setDoc(doc(as('teacher-1'), 'attendance', 'a15'), att('2026-12-05')));
    });
    it('a class of 40 in one batch stays within the rules access limits', async () => {
      const db = as('teacher-1');
      const b = writeBatch(db);
      for (let i = 0; i < 40; i++) b.set(doc(db, 'attendance', `att-${S}-b4-s${i}-2027-01-13`), att('2027-01-13', { studentId: `s${i}` }), { merge: true });
      b.set(doc(db, 'attendance', `${S}_b4_2027-01-13`), { schoolId: S, classId: 'b4', dateStr: '2027-01-13', date: Timestamp.fromDate(new Date('2027-01-13T00:00:00Z')), totalStudents: 40 }, { merge: true });
      await assertSucceeds(b.commit());
    });
  });

  describe('daily levies', () => {
    it('allows a normal day; refuses weekend, holiday, outside term', async () => {
      const db = as('teacher-1');
      await assertSucceeds(setDoc(doc(db, 'financialRecords', 'canteen-stu-1-2027-01-13'), levy('canteen', '2027-01-13')));
      await assertFails(setDoc(doc(db, 'financialRecords', 'canteen-stu-1-2027-01-17'), levy('canteen', '2027-01-17')));
      await assertFails(setDoc(doc(db, 'financialRecords', 'transport-stu-1-2027-03-08'), levy('transport', '2027-03-08')));
      await assertFails(setDoc(doc(db, 'financialRecords', 'canteen-stu-1-2027-04-12'), levy('canteen', '2027-04-12')));
    });
    it('on an exceptional day only the services the school enabled', async () => {
      const db = as('teacher-1');
      await assertSucceeds(setDoc(doc(db, 'financialRecords', 'canteen-stu-1-2027-01-16'), levy('canteen', '2027-01-16')));
      await assertFails(setDoc(doc(db, 'financialRecords', 'transport-stu-1-2027-01-16'), levy('transport', '2027-01-16')));
    });
    it('other bills are not affected by the calendar', async () => {
      // Termly service bills remain client-creatable and unaffected by daily calendar checks;
      // Tuition/general scheduled bills are now server-only via /api/finance/billing/post (BILL-36).
      await assertSucceeds(setDoc(doc(as('acc-1'), 'financialRecords', 'termly-canteen-1'), { ...levy('canteen', '2027-01-17'), type: 'Canteen Fee (Termly)' }));
    });
  });

  describe('calendar-day register', () => {
    const day = (dateStr: string, extra: Record<string, unknown> = {}) => ({ schoolId: S, dateStr, kind: 'School Closure', attendance: 'closed', updatedBy: 'admin-1', ...extra });
    it('administrators write their own school; id must match; never deleted', async () => {
      await assertSucceeds(setDoc(doc(as('admin-1'), 'schoolCalendarDays', `${S}_2027-02-03`), day('2027-02-03')));
      await assertFails(setDoc(doc(as('admin-1'), 'schoolCalendarDays', `${S}_2027-02-04`), day('2027-02-05')));
      await assertFails(setDoc(doc(as('admin-1'), 'schoolCalendarDays', `${S}_2027-02-06`), day('2027-02-06', { attendance: 'maybe' })));
      await assertFails(deleteDoc(doc(as('admin-1'), 'schoolCalendarDays', `${S}_2027-03-08`)));
    });
    it('teachers and other schools cannot write', async () => {
      await assertFails(setDoc(doc(as('teacher-1'), 'schoolCalendarDays', `${S}_2027-02-03`), day('2027-02-03', { updatedBy: 'teacher-1' })));
      await assertFails(setDoc(doc(as('dir-b'), 'schoolCalendarDays', `${S}_2027-02-03`), day('2027-02-03', { updatedBy: 'dir-b' })));
    });
  });

  describe('service arrangements', () => {
    it('finance staff request (Pending) but cannot approve their own', async () => {
      await assertSucceeds(setDoc(doc(as('acc-1'), 'serviceArrangements', 'n1'), arrangement()));
      await assertFails(setDoc(doc(as('acc-1'), 'serviceArrangements', 'n2'), arrangement({ status: 'Approved', approvedBy: 'acc-1' })));
      await assertFails(updateDoc(doc(as('acc-1'), 'serviceArrangements', 'pending-1'), { status: 'Approved', approvedBy: 'acc-1' }));
    });
    it('the Director approves, ends and revokes, but never edits approved terms', async () => {
      const db = as('dir-1');
      await assertSucceeds(updateDoc(doc(db, 'serviceArrangements', 'pending-1'), { status: 'Approved', approvedBy: 'dir-1' }));
      await assertFails(updateDoc(doc(db, 'serviceArrangements', 'approved-1'), { rate: 1 }));
      await assertFails(updateDoc(doc(db, 'serviceArrangements', 'approved-1'), { effectiveTo: '2027-01-01' }));
      await assertSucceeds(updateDoc(doc(db, 'serviceArrangements', 'approved-1'), { effectiveTo: '2027-02-12', endedBy: 'dir-1' }));
      await assertSucceeds(setDoc(doc(db, 'serviceArrangements', 'n3'), arrangement({ requestedBy: 'dir-1', status: 'Approved', approvedBy: 'dir-1', effectiveFrom: '2027-02-15' })));
      await assertFails(deleteDoc(doc(db, 'serviceArrangements', 'n3')));
    });
    it('invalid shapes are refused', async () => {
      const db = as('acc-1');
      await assertFails(setDoc(doc(db, 'serviceArrangements', 'b1'), arrangement({ rate: -1 })));
      await assertFails(setDoc(doc(db, 'serviceArrangements', 'b2'), arrangement({ discountPercent: 10 })));
      await assertFails(setDoc(doc(db, 'serviceArrangements', 'b3'), arrangement({ effectiveFrom: '2027-02-01', effectiveTo: '2027-01-01' })));
      await assertFails(setDoc(doc(db, 'serviceArrangements', 'b4'), arrangement({ reason: '' })));
      await assertFails(setDoc(doc(db, 'serviceArrangements', 'b5'), arrangement({ requestedBy: 'someone-else' })));
    });
    // BILL-24: approved policy (abe19350) — a LINKED parent may read their own child's APPROVED arrangement;
    // unapproved arrangements, unlinked parents and other schools stay refused.
    it('school staff read; a linked parent reads only the approved arrangement; others do not', async () => {
      await assertSucceeds(getDoc(doc(as('teacher-1'), 'serviceArrangements', 'approved-1')));
      await assertSucceeds(getDocs(query(collection(as('acc-1'), 'serviceArrangements'), where('schoolId', '==', S))));
      await assertSucceeds(getDoc(doc(as('parent-1'), 'serviceArrangements', 'approved-1')));   // linked, approved
      await assertFails(getDoc(doc(as('parent-1'), 'serviceArrangements', 'pending-1')));       // linked, not approved
      await assertFails(getDoc(doc(as('parent-x'), 'serviceArrangements', 'approved-1')));      // not linked
      await assertFails(getDocs(query(collection(as('parent-1'), 'serviceArrangements'), where('schoolId', '==', S))));
      await assertFails(getDoc(doc(as('acc-b'), 'serviceArrangements', 'approved-1')));
      await assertFails(setDoc(doc(as('acc-b'), 'serviceArrangements', 'x'), arrangement({ requestedBy: 'acc-b' })));
    });
  });
});
