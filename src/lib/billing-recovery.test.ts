/**
 * BILL-29 (final iteration): finance-controlled reconciliation of one school day.
 * Expected figures are worked out by hand from the inputs in each scenario (rates: canteen class b4 GH₵12,
 * no class rate for b5; route kasoa GH₵10 a day), not taken from the implementation.
 */
import { describe, it, expect } from 'vitest';
import {
  absenceReversalFor,
  applyAbsenceRecovery,
  planAbsenceRecovery,
  planMissingCharges,
  type AbsenceRecoveryItem,
  type DayAttendanceRow,
  type RecoveryIO,
  type TxnDecision,
} from '@/lib/billing-recovery';
import { dailyDecisionFor, type DailyChargeInputs } from '@/lib/billing';
import { termlyServiceBillId } from '@/lib/service-charging';

const SCHOOL = 'school-A';
const DATE = '2027-02-03';           // Wednesday, inside term 2026-2027_T2
const TERM = { termId: '2026-2027_T2', academicYear: '2026/2027', term: 'Second Term' } as any;
const ctx = { schoolId: SCHOOL, dateStr: DATE, currentTermId: TERM.termId };

const student = (uid: string, extra: any = {}) => ({ uid, id: `doc-${uid}`, firstName: uid, lastName: 'T', classId: 'b4', schoolId: SCHOOL, ...extra });
const byKey = (list: any[]) => { const m = new Map<string, any>(); list.forEach(s => { m.set(s.id, s); m.set(s.uid, s); }); return m; };
const row = (studentId: string, status: string): DayAttendanceRow => ({ studentId, status, classId: 'b4' });
const levy = (service: 'canteen' | 'transport', uid: string, billed: number, extra: any = {}) => ({
  schoolId: SCHOOL, studentId: uid, type: service === 'canteen' ? 'Canteen Fee (Daily)' : 'Transport Fee (Daily)',
  billedAmount: billed, amountPaid: 0, waiverAmount: 0, status: 'Unpaid', termId: TERM.termId, isArchived: false, ...extra,
});

// ── Missing charges ────────────────────────────────────────────────────────────────────────────────

describe('planMissingCharges — shared decision; covered, exempt, zero-rate and paused students are not exceptions', () => {
  const canteenRates = { pricingModel: 'Class-Based', classRates: { b4: 12 } };
  const routeRate = new Map([['s1', 10], ['s2', 10]]);
  const students = [
    student('s1', { usesBusService: true, transportBillingModel: 'Daily' }),           // daily canteen + daily bus
    student('s2', { usesBusService: true, transportBillingModel: 'Daily' }),           // termly canteen bill exists
    student('s3'),                                                                      // approved canteen exemption
    student('s4', { classId: 'b5' }),                                                   // class with no canteen rate
    student('s5'),                                                                      // already charged
    student('s6'),                                                                      // levy voided, now present
    student('s7', { usesCanteen: false, enrollmentStatus: 'Inactive' }),                // inactive
  ];
  const inputs: DailyChargeInputs = {
    arrangements: [{ id: 'arr-3', schoolId: SCHOOL, studentId: 's3', service: 'canteen', method: 'Exempt', status: 'Approved', effectiveFrom: '2027-01-01' } as any],
    dayServices: { canteen: true, transport: true },
    fixedTermBills: new Map([[termlyServiceBillId('canteen', 's2', TERM.termId), { billedAmount: 650 }]]),
  };
  const bills = new Map<string, any>([
    [`canteen-s5-${DATE}`, levy('canteen', 's5', 12)],
    [`canteen-s6-${DATE}`, levy('canteen', 's6', 0, { voided: true, originalBilledAmount: 12, status: 'Void' })],
  ]);
  const rows = ['s1', 's2', 's3', 's4', 's5', 's6', 's7'].map(s => row(s, 'Present')).concat([row('s9-unknown', 'Late'), row('s8', 'Absent')]);
  const decideWith = (paused: { canteen: boolean; transport: boolean }) =>
    (s: any) => dailyDecisionFor(s, DATE, canteenRates, routeRate.get(s.uid), inputs, TERM, paused);

  it('lists only genuine missing charges at the decided amounts', () => {
    const plan = planMissingCharges({ dateStr: DATE, rows, studentByKey: byKey(students), bills, decide: decideWith({ canteen: false, transport: false }) });
    // Hand calculation: s1 canteen 12 + transport 10; s2 transport 10 (canteen covered by the termly bill);
    // s6 canteen restored at its original 12. Total 44. s3 exempt, s4 no rate, s5 already charged: not listed.
    expect(plan.items.map(i => [i.id, i.amount, i.action])).toEqual([
      [`canteen-s1-${DATE}`, 12, 'create'], [`transport-s1-${DATE}`, 10, 'create'],
      [`transport-s2-${DATE}`, 10, 'create'], [`canteen-s6-${DATE}`, 12, 'restore'],
    ]);
    expect(plan.items.reduce((a, i) => a + i.amount, 0)).toBe(44);
    expect(plan.notChargeable).toEqual({ 'covered-by-fixed-term': 1, exempt: 1, 'no-rate': 1 });
    expect(plan.unknownStudents).toBe(1);
    expect(plan.inactiveStudents).toBe(1);
    // An absent student is never a missing charge.
    expect(plan.items.some(i => i.studentId === 's8')).toBe(false);
  });

  it('a paused service is counted as paused, not listed', () => {
    const plan = planMissingCharges({ dateStr: DATE, rows, studentByKey: byKey(students), bills, decide: decideWith({ canteen: false, transport: true }) });
    expect(plan.items.map(i => i.id)).toEqual([`canteen-s1-${DATE}`, `canteen-s6-${DATE}`]);
    expect(plan.notChargeable.paused).toBe(2); // s1 and s2 transport
  });

  it('repeated scans after the charges exist list nothing', () => {
    const after = new Map(bills);
    after.set(`canteen-s1-${DATE}`, levy('canteen', 's1', 12));
    after.set(`transport-s1-${DATE}`, levy('transport', 's1', 10));
    after.set(`transport-s2-${DATE}`, levy('transport', 's2', 10));
    after.set(`canteen-s6-${DATE}`, levy('canteen', 's6', 12, { restoredAt: 'x' }));
    const plan = planMissingCharges({ dateStr: DATE, rows, studentByKey: byKey(students), bills: after, decide: decideWith({ canteen: false, transport: false }) });
    expect(plan.items).toEqual([]);
  });
});

// ── Shared absence-correction decision ─────────────────────────────────────────────────────────────

describe('absenceReversalFor — the established correction', () => {
  it('removes an unpaid levy, voids a paid or waived one, leaves voided and archived ones alone', () => {
    expect(absenceReversalFor(levy('canteen', 'x', 12), 'T')).toEqual({ op: 'delete' });
    expect(absenceReversalFor(levy('canteen', 'x', 12, { amountPaid: 12 }), 'T')).toEqual({ op: 'void', credit: 12, patch: {
      billedAmount: 0, originalBilledAmount: 12, waiverAmount: 0, originalWaiverAmount: 0, voided: true,
      voidReason: 'Student marked absent/excused', voidedAt: 'T', status: 'Paid' } });
    const waived = absenceReversalFor(levy('canteen', 'x', 12, { waiverAmount: 12 }), 'T') as any;
    expect([waived.op, waived.credit, waived.patch.status, waived.patch.originalWaiverAmount]).toEqual(['void', 0, 'Void', 12]);
    expect(absenceReversalFor(levy('canteen', 'x', 0, { voided: true }), 'T')).toEqual({ op: 'none' });
    expect(absenceReversalFor(levy('canteen', 'x', 12, { isArchived: true }), 'T')).toEqual({ op: 'none' });
    expect(absenceReversalFor(null, 'T')).toEqual({ op: 'none' });
  });
});

// ── Absence recovery ───────────────────────────────────────────────────────────────────────────────

function scenario() {
  const students = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9', 'a10', 'a11', 'p1'].map(u => student(u));
  const store = new Map<string, any>([
    [`canteen-a1-${DATE}`, levy('canteen', 'a1', 12)],                                        // unpaid
    [`transport-a1-${DATE}`, levy('transport', 'a1', 10)],                                    // unpaid
    [`canteen-a2-${DATE}`, levy('canteen', 'a2', 12, { amountPaid: 12, status: 'Paid' })],   // fully paid
    [`transport-a3-${DATE}`, levy('transport', 'a3', 10, { amountPaid: 4, status: 'Partially Paid' })], // part paid (Excused)
    [`canteen-a4-${DATE}`, levy('canteen', 'a4', 12, { waiverAmount: 12, status: 'Paid' })], // waived
    [`canteen-a5-${DATE}`, levy('canteen', 'a5', 12)],                                        // no attendance row
    [`canteen-a6-${DATE}`, levy('canteen', 'a6', 0, { voided: true, originalBilledAmount: 12, status: 'Void' })], // already corrected
    [`canteen-a7-${DATE}`, levy('canteen', 'a7', 12, { isArchived: true, closedInTermId: '2026-2027_T1' })],     // closed term
    [`canteen-a8-${DATE}`, levy('canteen', 'a8', 12, { termId: '2026-2027_T3' })],          // another term
    [`canteen-a9-${DATE}`, levy('canteen', 'a9', 12, { type: 'Tuition' })],                  // not a daily levy
    [`canteen-a10-${DATE}`, levy('canteen', 'a10', 12, { schoolId: 'school-B' })],           // another school
    [termlyServiceBillId('canteen', 'a11', TERM.termId), { schoolId: SCHOOL, studentId: 'a11', type: 'Canteen Fee (Termly)', billedAmount: 650, amountPaid: 0 }],
    [`canteen-a12-${DATE}`, levy('canteen', 'a12', 12)],                                      // student not in this school's list
    [`canteen-p1-${DATE}`, levy('canteen', 'p1', 12)],                                        // present: never reversed
  ]);
  const attendance = new Map<string, string>([
    ['a1', 'Absent'], ['a2', 'Absent'], ['a3', 'Excused'], ['a4', 'Absent'], ['a6', 'Absent'], ['a7', 'Absent'],
    ['a8', 'Absent'], ['a9', 'Absent'], ['a10', 'Absent'], ['a11', 'Absent'], ['a12', 'Absent'], ['p1', 'Present'],
  ]);
  const rows = () => Array.from(attendance.entries()).map(([s, st]) => row(s, st));
  const credits: string[] = [];
  const audits: any[] = [];
  let txCalls = 0;
  let failOn: number | null = null;
  const io: RecoveryIO = {
    attendanceStatuses: async () => new Map(attendance),
    transactBill: async (billId: string, decide: (c: any) => TxnDecision) => {
      txCalls++;
      if (failOn === txCalls) throw new Error('network lost');
      const cur = store.has(billId) ? { ...store.get(billId) } : null;
      const d = decide(cur);
      if (d.op === 'delete') store.delete(billId);
      if (d.op === 'update') store.set(billId, { ...cur, ...d.patch });
      return d;
    },
    markHeldCredit: async (docId: string) => { credits.push(docId); },
    audit: async (e: any) => { audits.push(e); },
    now: () => 'NOW',
  };
  const plan = () => planAbsenceRecovery({ ...ctx, rows: rows(), studentByKey: byKey(students), bills: store });
  return { store, attendance, credits, audits, io, plan, failAt: (n: number | null) => { failOn = n; txCalls = 0; } };
}
const run = (s: ReturnType<typeof scenario>, items: AbsenceRecoveryItem[]) =>
  applyAbsenceRecovery(s.io, { ...ctx, performedBy: 'Bursar' }, items);

describe('planAbsenceRecovery — preview', () => {
  it('identifies only standing daily levies of students recorded absent, within the school, student, date and term', () => {
    const s = scenario();
    const p = s.plan();
    const eligible = p.filter(i => i.outcome === 'eligible').map(i => [i.billId, i.action, i.credit]);
    expect(eligible).toEqual([
      [`canteen-a1-${DATE}`, 'remove-unpaid', 0], [`transport-a1-${DATE}`, 'remove-unpaid', 0],
      [`canteen-a2-${DATE}`, 'void-keep-payment', 12], [`transport-a3-${DATE}`, 'void-keep-payment', 4],
      [`canteen-a4-${DATE}`, 'void-waived', 0],
    ]);
    const other = Object.fromEntries(p.filter(i => i.outcome !== 'eligible').map(i => [i.studentUid, i.outcome]));
    expect(other).toEqual({ a6: 'already-corrected', a7: 'unresolved', a8: 'unresolved', a9: 'unresolved', a10: 'unresolved', a12: 'unresolved' });
    // Never: the student with no attendance (a5), the present student (p1), the termly bill (a11).
    expect(p.some(i => ['a5', 'p1', 'a11'].includes(i.studentUid))).toBe(false);
  });
});

describe('applyAbsenceRecovery', () => {
  it('unpaid levies are removed; paid ones are voided with the payment kept as held credit; nothing else changes', async () => {
    const s = scenario();
    const before = new Map(s.store);
    const r = await run(s, s.plan());
    // Removed from accounts: 12 + 10 (a1) + 12 (a2) + 10 (a3) + 12 (a4) = 56. Credit held: 12 (a2) + 4 (a3) = 16.
    expect([r.applied, r.failed, r.amountRemoved, r.creditHeld]).toEqual([5, 0, 56, 16]);
    expect(s.store.has(`canteen-a1-${DATE}`)).toBe(false);
    expect(s.store.has(`transport-a1-${DATE}`)).toBe(false);
    const a2 = s.store.get(`canteen-a2-${DATE}`);
    expect([a2.billedAmount, a2.amountPaid, a2.voided, a2.originalBilledAmount, a2.status]).toEqual([0, 12, true, 12, 'Paid']);
    const a3 = s.store.get(`transport-a3-${DATE}`);
    expect([a3.billedAmount, a3.amountPaid, a3.billedAmount - a3.amountPaid]).toEqual([0, 4, -4]); // GH₵4 credit
    const a4 = s.store.get(`canteen-a4-${DATE}`);
    expect([a4.billedAmount, a4.waiverAmount, a4.originalWaiverAmount, a4.status]).toEqual([0, 0, 12, 'Void']);
    // Held credit is flagged for finance (the established marker), once per student, and not applied here.
    expect(s.credits.sort()).toEqual(['doc-a2', 'doc-a3']);
    // Untouched: no attendance, present, closed term, other term, other school, termly bill, unknown student.
    for (const id of [`canteen-a5-${DATE}`, `canteen-p1-${DATE}`, `canteen-a7-${DATE}`, `canteen-a8-${DATE}`, `canteen-a9-${DATE}`,
      `canteen-a10-${DATE}`, `canteen-a12-${DATE}`, termlyServiceBillId('canteen', 'a11', TERM.termId), `canteen-a6-${DATE}`]) {
      expect(s.store.get(id)).toEqual(before.get(id));
    }
    expect(s.audits).toHaveLength(1);
    expect(s.audits[0]).toMatchObject({ action: 'ABSENCE_LEVY_RECOVERY', schoolId: SCHOOL, dateStr: DATE, applied: 5, creditHeld: 16, amountRemoved: 56 });
    expect(r.auditRecorded).toBe(true);
  });

  it('repeated reconciliation changes nothing and creates no second credit', async () => {
    const s = scenario();
    const preview = s.plan();
    await run(s, preview);
    const snapshot = JSON.stringify(Array.from(s.store.entries()));
    const again = await run(s, preview);                       // the same (stale) preview applied twice
    expect([again.applied, again.amountRemoved, again.creditHeld]).toEqual([0, 0, 0]);
    expect(again.results.filter(r => r.outcome === 'already-corrected')).toHaveLength(6); // 5 corrected + a6
    expect(JSON.stringify(Array.from(s.store.entries()))).toBe(snapshot);
    expect(s.credits).toHaveLength(2);
    expect(s.plan().filter(i => i.outcome === 'eligible')).toEqual([]);      // a re-scan finds nothing to do
  });

  it('changed attendance or a payment after the preview: that levy is not changed', async () => {
    const s = scenario();
    const preview = s.plan();
    s.attendance.set('a1', 'Present');                                         // re-marked present
    s.attendance.delete('a4');                                                 // record removed: not absence
    s.store.set(`canteen-a2-${DATE}`, { ...s.store.get(`canteen-a2-${DATE}`), amountPaid: 14 }); // more money arrived
    const r = await run(s, preview);
    const by = Object.fromEntries(r.results.map(x => [x.billId, x.outcome]));
    expect(by).toMatchObject({
      [`canteen-a1-${DATE}`]: 'skipped', [`transport-a1-${DATE}`]: 'skipped', [`canteen-a4-${DATE}`]: 'skipped',
      [`canteen-a2-${DATE}`]: 'skipped', [`transport-a3-${DATE}`]: 'applied',
    });
    expect(s.store.get(`canteen-a1-${DATE}`).billedAmount).toBe(12);
    expect(s.store.get(`canteen-a4-${DATE}`).waiverAmount).toBe(12);
    expect(s.store.get(`canteen-a2-${DATE}`).voided).toBeUndefined();
    expect([r.applied, r.creditHeld]).toEqual([1, 4]);
  });

  it('interrupted processing: a failed write is reported and a re-scan completes the rest, with the same final result', async () => {
    const s = scenario();
    s.failAt(3);                                                                // the third levy's write is lost
    const first = await run(s, s.plan());
    expect([first.applied, first.failed]).toEqual([4, 1]);
    expect(first.results.find(r => r.outcome === 'failed')?.billId).toBe(`canteen-a2-${DATE}`);
    expect(s.store.get(`canteen-a2-${DATE}`).voided).toBeUndefined();          // nothing half-done

    // Run stopped part-way (only the first two items reached the database), then a fresh scan and apply.
    const t = scenario();
    const preview = t.plan();
    await run(t, preview.slice(0, 2));
    s.failAt(null); t.failAt(null);
    const resumedS = await run(s, s.plan().filter(i => i.outcome === 'eligible'));
    const resumedT = await run(t, t.plan().filter(i => i.outcome === 'eligible'));
    expect([resumedS.applied, resumedS.creditHeld]).toEqual([1, 12]);
    expect([resumedT.applied, resumedT.creditHeld]).toEqual([3, 16]);

    // Both end exactly where one uninterrupted run ends.
    const u = scenario();
    await run(u, u.plan());
    const norm = (m: Map<string, any>) => JSON.stringify(Array.from(m.entries()).sort());
    expect(norm(s.store)).toBe(norm(u.store));
    expect(norm(t.store)).toBe(norm(u.store));
    expect(new Set(s.credits)).toEqual(new Set(['doc-a2', 'doc-a3']));
  });

  it('attendance that cannot be re-read changes nothing', async () => {
    const s = scenario();
    s.io.attendanceStatuses = async () => { throw new Error('offline'); };
    const before = JSON.stringify(Array.from(s.store.entries()));
    const r = await run(s, s.plan());
    expect(r.applied).toBe(0);
    expect(r.failed).toBe(r.results.length);
    expect(JSON.stringify(Array.from(s.store.entries()))).toBe(before);
  });
});
