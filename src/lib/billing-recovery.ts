/**
 * BILL-29 (final iteration): finance-controlled reconciliation of one school day's daily canteen/transport levies.
 *
 * Two plans, both pure (no database access here, so every decision is unit-tested):
 *  - planMissingCharges: students RECORDED Present/Late with no levy, decided by the shared daily decision
 *    (calendar, pauses, approved arrangements, fixed-term cover, rates). Students the decision does not charge
 *    (covered for the term, exempt, zero rate, paused, not subscribed) are counted, not listed as exceptions.
 *  - planAbsenceRecovery: levies still standing for students RECORDED Absent/Excused, i.e. an absence correction
 *    that never ran or failed (offline device, rules refusal, server billing off or dry-run). Only the two
 *    deterministic daily-levy ids of that student and date are ever considered; termly bills and every other
 *    charge are out of reach by construction. A student with no attendance record is never treated as absent.
 *
 * The reversal itself is the established absence correction (`absenceReversalFor`, shared with
 * `reverseDailyBillsForAbsence`): an unpaid levy is removed; a levy with money on it is voided (billed 0) and the
 * payment stays on it as the student's credit, held for the accounts office to apply.
 *
 * `applyAbsenceRecovery` re-reads attendance and re-checks each levy inside a transaction before changing it, so a
 * preview that is out of date (attendance changed, a payment arrived) changes nothing. It is idempotent: a levy
 * already removed or voided is reported as already corrected, never corrected twice, and no credit document is
 * created (the credit is the payment kept on the voided levy), so a repeated or resumed run cannot duplicate it.
 */

export type DailyService = 'canteen' | 'transport';
export const DAILY_SERVICES: DailyService[] = ['canteen', 'transport'];
export const DAILY_LEVY_TYPES: Record<DailyService, string> = {
  canteen: 'Canteen Fee (Daily)',
  transport: 'Transport Fee (Daily)',
};
const EPS = 0.009;
const num = (v: unknown) => Number(v) || 0;

export const dailyLevyId = (service: DailyService, studentUid: string, dateStr: string) => `${service}-${studentUid}-${dateStr}`;

/** Statuses the register treats as attendance (charged) and as absence (corrected). Nothing else counts. */
export function isRecordedPresence(status: unknown): boolean { return status === 'Present' || status === 'Late'; }
export function isRecordedAbsence(status: unknown): boolean { return status === 'Absent' || status === 'Excused'; }

// ── Shared absence-correction decision ──────────────────────────────────────────────────────────────

export type AbsenceReversal =
  | { op: 'none' }
  | { op: 'delete' }
  | { op: 'void'; patch: Record<string, unknown>; credit: number };

/**
 * What the absence correction does to one daily levy: nothing when it is already voided or archived; delete it
 * when nothing was paid or waived; otherwise void it (billed 0) and keep the payment on it as credit. A waiver on a
 * cancelled day is not money, so it is cleared (kept in originalWaiverAmount) and creates no credit.
 */
export function absenceReversalFor(d: any, voidedAt: unknown): AbsenceReversal {
  if (!d || d.voided || d.isArchived) return { op: 'none' };
  const paid = num(d.amountPaid);
  const waiver = num(d.waiverAmount);
  if (paid + waiver <= EPS) return { op: 'delete' };
  return {
    op: 'void',
    credit: paid > EPS ? paid : 0,
    patch: {
      billedAmount: 0,
      originalBilledAmount: num(d.billedAmount),
      waiverAmount: 0,
      originalWaiverAmount: waiver,
      voided: true,
      voidReason: 'Student marked absent/excused',
      voidedAt,
      status: paid > EPS ? 'Paid' : 'Void',
    },
  };
}

// ── Inputs ──────────────────────────────────────────────────────────────────────────────────────────

export interface DayAttendanceRow { studentId: string; studentName?: string; classId?: string; status: string }
export interface StudentLike { uid?: string; id?: string; firstName?: string; lastName?: string; classId?: string; enrollmentStatus?: string; [k: string]: any }
export interface DecisionLike { amount: number | null; reason: string | null }

const studentNameOf = (row: DayAttendanceRow, s: StudentLike | undefined) =>
  row.studentName || (s ? `${s.firstName || ''} ${s.lastName || ''}`.trim() : '') || row.studentId;

// ── Missing charges (students recorded present) ─────────────────────────────────────────────────────

export interface MissingChargeItem {
  id: string;               // the levy id that is missing (or voided)
  studentId: string;        // the student's uid (as on the register)
  studentName: string;
  classId: string;
  service: DailyService;
  amount: number;           // what the shared decision charges (a voided levy is restored at its original amount)
  action: 'create' | 'restore';
  reason: string;
}
export interface MissingChargePlan {
  items: MissingChargeItem[];
  /** Present students the shared decision does not charge, by reason (covered-by-fixed-term, exempt, paused...). */
  notChargeable: Record<string, number>;
  unknownStudents: number;
  inactiveStudents: number;
}

export function planMissingCharges(params: {
  dateStr: string;
  rows: DayAttendanceRow[];
  studentByKey: Map<string, StudentLike>;
  decide: (student: StudentLike) => Record<DailyService, DecisionLike>;
  bills: Map<string, any>;
}): MissingChargePlan {
  const plan: MissingChargePlan = { items: [], notChargeable: {}, unknownStudents: 0, inactiveStudents: 0 };
  const seen = new Set<string>();
  for (const row of params.rows) {
    if (!isRecordedPresence(row.status)) continue;
    const s = params.studentByKey.get(row.studentId);
    if (!s) { plan.unknownStudents++; continue; }
    const uid = String(s.uid || s.id || row.studentId);
    if (seen.has(uid)) continue;
    seen.add(uid);
    if (s.enrollmentStatus === 'Inactive') { plan.inactiveStudents++; continue; }
    const decision = params.decide(s);
    for (const service of DAILY_SERVICES) {
      const d = decision[service];
      if (d.amount == null || !(d.amount > 0)) {
        if (d.reason !== 'not-subscribed') {
          const key = d.reason || 'no-rate';
          plan.notChargeable[key] = (plan.notChargeable[key] || 0) + 1;
        }
        continue;
      }
      const id = dailyLevyId(service, uid, params.dateStr);
      const bill = params.bills.get(id);
      const base = { id, studentId: uid, studentName: studentNameOf(row, s), classId: String(row.classId || s.classId || ''), service };
      if (!bill) {
        plan.items.push({ ...base, amount: d.amount, action: 'create', reason: 'Recorded present; no levy for this day.' });
      } else if (bill.voided && !bill.isArchived) {
        const original = num(bill.originalBilledAmount);
        plan.items.push({ ...base, amount: original > 0 ? original : d.amount, action: 'restore', reason: 'Recorded present; the levy was voided by an earlier absence correction.' });
      }
    }
  }
  return plan;
}

// ── Absence recovery (students recorded absent) ─────────────────────────────────────────────────────

export type RecoveryAction = 'remove-unpaid' | 'void-keep-payment' | 'void-waived';
export interface AbsenceRecoveryItem {
  billId: string;
  studentUid: string;
  studentDocId: string;
  studentName: string;
  classId: string;
  service: DailyService;
  attendanceStatus: string;
  billedAmount: number;
  amountPaid: number;
  waiverAmount: number;
  outcome: 'eligible' | 'already-corrected' | 'unresolved';
  action: RecoveryAction | null;
  /** Payment kept on the levy as the student's credit when it is voided. */
  credit: number;
  note: string;
  /** The levy's financial state at preview time; the apply step changes nothing if it differs. */
  fingerprint: string;
}

export interface RecoveryContext { schoolId: string; dateStr: string; currentTermId: string | null }

export function levyFingerprint(d: any): string {
  return [num(d?.billedAmount), num(d?.amountPaid), num(d?.waiverAmount), d?.voided ? 1 : 0, d?.isArchived ? 1 : 0,
    d?.closedInTermId || '', d?.termId || '', d?.schoolId || '', d?.studentId || '', d?.type || ''].join('|');
}

/** The recovery decision for one existing levy of an absent student. */
export function recoveryForLevy(
  ctx: RecoveryContext,
  who: { studentUid: string; studentDocId: string; studentName: string; classId: string; attendanceStatus: string; studentKnown: boolean },
  service: DailyService,
  billId: string,
  d: any,
): AbsenceRecoveryItem {
  const item: AbsenceRecoveryItem = {
    billId, ...who, service,
    billedAmount: num(d?.billedAmount), amountPaid: num(d?.amountPaid), waiverAmount: num(d?.waiverAmount),
    outcome: 'unresolved', action: null, credit: 0, note: '', fingerprint: levyFingerprint(d),
  };
  delete (item as any).studentKnown;
  const unresolved = (note: string) => ({ ...item, outcome: 'unresolved' as const, note });
  if (!who.studentKnown) return unresolved('Student record not found in this school; not changed.');
  if ((d?.schoolId || '') !== ctx.schoolId) return unresolved('Recorded for another school; not changed.');
  if (d?.type !== DAILY_LEVY_TYPES[service]) return unresolved('Not a daily levy; not changed.');
  if (String(d?.studentId || '') !== who.studentUid) return unresolved('Filed under a different student; not changed.');
  if (d?.voided) return { ...item, outcome: 'already-corrected', note: 'Already voided by an absence correction.' };
  if (d?.isArchived || d?.closedInTermId) return unresolved('In a closed term; use the closed-term correction procedure.');
  if (ctx.currentTermId && d?.termId && d.termId !== ctx.currentTermId) return unresolved(`Recorded for term ${d.termId}, not the current term; not changed.`);
  const r = absenceReversalFor(d, null);
  if (r.op === 'none') return unresolved('Nothing to correct.');
  if (r.op === 'delete') return { ...item, outcome: 'eligible', action: 'remove-unpaid', note: 'Unpaid levy for a day recorded absent: remove.' };
  return {
    ...item, outcome: 'eligible', action: r.credit > 0 ? 'void-keep-payment' : 'void-waived', credit: r.credit,
    note: r.credit > 0
      ? `Paid levy for a day recorded absent: void it; the GH₵${r.credit.toFixed(2)} paid stays as credit for the accounts office to apply.`
      : 'Waived levy for a day recorded absent: void it (a waiver is not money; no credit).',
  };
}

export function planAbsenceRecovery(params: RecoveryContext & {
  rows: DayAttendanceRow[];
  studentByKey: Map<string, StudentLike>;
  bills: Map<string, any>;
}): AbsenceRecoveryItem[] {
  const out: AbsenceRecoveryItem[] = [];
  const seen = new Set<string>();
  for (const row of params.rows) {
    if (!isRecordedAbsence(row.status)) continue;
    const s = params.studentByKey.get(row.studentId);
    const uid = String(s?.uid || s?.id || row.studentId);
    if (seen.has(uid)) continue;
    seen.add(uid);
    const who = {
      studentUid: uid, studentDocId: String(s?.id || uid), studentName: studentNameOf(row, s),
      classId: String(row.classId || s?.classId || ''), attendanceStatus: row.status, studentKnown: !!s,
    };
    for (const service of DAILY_SERVICES) {
      const id = dailyLevyId(service, uid, params.dateStr);
      const bill = params.bills.get(id);
      if (!bill) continue; // nothing standing: nothing to correct
      out.push(recoveryForLevy(params, who, service, id, bill));
    }
  }
  return out;
}

/** The levy ids planAbsenceRecovery needs read for a day's attendance (absent students only). */
export function absenceLevyIds(rows: DayAttendanceRow[], studentByKey: Map<string, StudentLike>, dateStr: string): string[] {
  const ids = new Set<string>();
  rows.filter(r => isRecordedAbsence(r.status)).forEach(r => {
    const s = studentByKey.get(r.studentId);
    const uid = String(s?.uid || s?.id || r.studentId);
    DAILY_SERVICES.forEach(sv => ids.add(dailyLevyId(sv, uid, dateStr)));
  });
  return Array.from(ids);
}

// ── Applying the recovery ───────────────────────────────────────────────────────────────────────────

export type TxnDecision =
  | { op: 'none'; outcome: 'already-corrected' | 'skipped' | 'unresolved'; note: string }
  | { op: 'delete' }
  | { op: 'update'; patch: Record<string, unknown>; credit: number };

export interface RecoveryIO {
  /** Fresh, deduplicated attendance statuses for the date, by the register's student id. */
  attendanceStatuses(): Promise<Map<string, string>>;
  /** Runs `decide` on the levy's current data inside a transaction and applies the operation it returns. */
  transactBill(billId: string, decide: (current: any | null) => TxnDecision): Promise<TxnDecision>;
  /** Flags the student so the accounts office applies the held credit (the established marker). */
  markHeldCredit(studentDocId: string): Promise<void>;
  audit(entry: Record<string, unknown>): Promise<void>;
  /** Timestamp value stored as voidedAt. */
  now(): unknown;
}

export interface RecoveryResult {
  billId: string;
  studentUid: string;
  studentName: string;
  service: DailyService;
  outcome: 'applied' | 'already-corrected' | 'skipped' | 'unresolved' | 'failed';
  action: RecoveryAction | null;
  amountRemoved: number;     // billed amount taken off the student's account
  creditHeld: number;        // payment kept on the voided levy, held for finance
  note: string;
}
export interface RecoveryRun {
  results: RecoveryResult[];
  applied: number;
  failed: number;
  notApplied: number;
  amountRemoved: number;
  creditHeld: number;
  auditRecorded: boolean;
}

export async function applyAbsenceRecovery(
  io: RecoveryIO,
  ctx: RecoveryContext & { performedBy: string },
  selected: AbsenceRecoveryItem[],
): Promise<RecoveryRun> {
  const results: RecoveryResult[] = [];
  const base = (it: AbsenceRecoveryItem) => ({ billId: it.billId, studentUid: it.studentUid, studentName: it.studentName, service: it.service });
  let statuses: Map<string, string> | null = null;
  try { statuses = await io.attendanceStatuses(); } catch (e: any) {
    selected.forEach(it => results.push({ ...base(it), outcome: 'failed', action: null, amountRemoved: 0, creditHeld: 0, note: `Attendance could not be re-read (${e?.message || 'error'}); nothing changed.` }));
  }
  const creditStudents = new Map<string, string[]>(); // studentDocId -> bill ids
  if (statuses) {
    for (const it of selected) {
      if (it.outcome !== 'eligible') {
        results.push({ ...base(it), outcome: it.outcome === 'already-corrected' ? 'already-corrected' : 'unresolved', action: null, amountRemoved: 0, creditHeld: 0, note: it.note });
        continue;
      }
      const st = statuses.get(it.studentUid) ?? statuses.get(it.studentDocId);
      if (!isRecordedAbsence(st)) {
        results.push({ ...base(it), outcome: 'skipped', action: null, amountRemoved: 0, creditHeld: 0,
          note: st ? `Attendance is now "${st}"; not changed.` : 'No attendance is recorded now (never treated as absence); not changed.' });
        continue;
      }
      try {
        const who = { studentUid: it.studentUid, studentDocId: it.studentDocId, studentName: it.studentName, classId: it.classId, attendanceStatus: st as string, studentKnown: true };
        const d = await io.transactBill(it.billId, cur => {
          if (!cur) return { op: 'none', outcome: 'already-corrected', note: 'Already removed.' };
          const fresh = recoveryForLevy(ctx, who, it.service, it.billId, cur);
          if (fresh.outcome === 'already-corrected') return { op: 'none', outcome: 'already-corrected', note: fresh.note };
          if (fresh.outcome !== 'eligible') return { op: 'none', outcome: 'unresolved', note: fresh.note };
          if (fresh.fingerprint !== it.fingerprint) return { op: 'none', outcome: 'skipped', note: 'Changed since the preview (amount, payment or waiver); scan again.' };
          const r = absenceReversalFor(cur, io.now());
          if (r.op === 'delete') return { op: 'delete' };
          if (r.op === 'void') return { op: 'update', patch: r.patch, credit: r.credit };
          return { op: 'none', outcome: 'already-corrected', note: 'Nothing to correct.' };
        });
        if (d.op === 'none') {
          results.push({ ...base(it), outcome: d.outcome, action: null, amountRemoved: 0, creditHeld: 0, note: d.note });
        } else if (d.op === 'delete') {
          results.push({ ...base(it), outcome: 'applied', action: 'remove-unpaid', amountRemoved: it.billedAmount, creditHeld: 0, note: 'Unpaid levy removed.' });
        } else {
          results.push({ ...base(it), outcome: 'applied', action: d.credit > 0 ? 'void-keep-payment' : 'void-waived', amountRemoved: it.billedAmount, creditHeld: d.credit,
            note: d.credit > 0 ? `Levy voided; GH₵${d.credit.toFixed(2)} paid kept as credit for the accounts office to apply.` : 'Levy voided (waiver cleared; no credit).' });
          if (d.credit > 0) creditStudents.set(it.studentDocId, [...(creditStudents.get(it.studentDocId) || []), it.billId]);
        }
      } catch (e: any) {
        results.push({ ...base(it), outcome: 'failed', action: null, amountRemoved: 0, creditHeld: 0, note: `Not changed: ${e?.message || 'write refused'}. Scan again to retry.` });
      }
    }
  }
  for (const [docId, billIds] of Array.from(creditStudents.entries())) {
    try { await io.markHeldCredit(docId); } catch {
      results.filter(r => billIds.includes(r.billId)).forEach(r => {
        r.note += ' The credit flag could not be set; the credit is still on the voided levy and the Accounts overpayment check finds it.';
      });
    }
  }
  const run: RecoveryRun = {
    results,
    applied: results.filter(r => r.outcome === 'applied').length,
    failed: results.filter(r => r.outcome === 'failed').length,
    notApplied: results.filter(r => r.outcome !== 'applied' && r.outcome !== 'failed').length,
    amountRemoved: round2(results.reduce((a, r) => a + r.amountRemoved, 0)),
    creditHeld: round2(results.reduce((a, r) => a + r.creditHeld, 0)),
    auditRecorded: false,
  };
  try {
    await io.audit({
      action: 'ABSENCE_LEVY_RECOVERY', schoolId: ctx.schoolId, dateStr: ctx.dateStr, performedBy: ctx.performedBy,
      applied: run.applied, failed: run.failed, notApplied: run.notApplied, amountRemoved: run.amountRemoved, creditHeld: run.creditHeld,
      items: results.map(r => ({ billId: r.billId, studentUid: r.studentUid, service: r.service, outcome: r.outcome, action: r.action, amountRemoved: r.amountRemoved, creditHeld: r.creditHeld })),
    });
    run.auditRecorded = true;
  } catch { /* reported to the user: the levies themselves carry the change */ }
  return run;
}

function round2(n: number) { return Math.round(n * 100) / 100; }
