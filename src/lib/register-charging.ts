/**
 * BILL-29: the day's canteen/transport charging for a saved register, shared by every path that saves one
 * without the register page's own charging step (offline registers replayed later; finance's missing-bill
 * reconciliation). It runs exactly the charging the register page runs: the shared daily decision
 * (calendar, pauses, approved arrangements, fixed-term cover, rates) for Present/Late students, and the
 * absence correction for Absent/Excused ones. Both are idempotent: deterministic bill ids, an existing bill is
 * never overwritten (a voided one is restored), and an absent student's unpaid levy is removed only once.
 * So running it again — or after the server's reconciliation — never charges twice.
 */
import type { Firestore } from 'firebase/firestore';
import type { Student } from '@/lib/types';
import { billMultipleStudents, reverseDailyBillsForAbsence } from '@/lib/billing';
import { schoolDayFromDateStr } from '@/lib/attendance-date';
import { isRecordedAbsence, isRecordedPresence } from '@/lib/billing-recovery';

export interface RegisterEntry { studentId: string; status: string }
export interface RegisterChargingResult {
  billed: { successful: number; failed: number; totalBilled: number } | null;
  corrected: number;          // absent/excused students whose levies were checked
  unknownStudents: number;    // register entries whose student record was not found (not charged)
  error: string | null;       // charging could not complete: the accounts office must reconcile the day
}
export interface RegisterChargingDeps {
  bill: typeof billMultipleStudents;
  reverse: typeof reverseDailyBillsForAbsence;
}
const DEFAULT_DEPS: RegisterChargingDeps = { bill: billMultipleStudents, reverse: reverseDailyBillsForAbsence };

export async function chargeSavedRegister(
  firestore: Firestore,
  schoolId: string,
  dateStr: string,
  entries: RegisterEntry[],
  students: Student[],
  deps: RegisterChargingDeps = DEFAULT_DEPS,
): Promise<RegisterChargingResult> {
  const out: RegisterChargingResult = { billed: null, corrected: 0, unknownStudents: 0, error: null };
  const day = schoolDayFromDateStr(dateStr);
  if (!day || !schoolId) return { ...out, error: 'Invalid register date.' };
  const byUid = new Map<string, Student>();
  students.forEach(s => { const k = (s as any).uid || (s as any).id; if (k) byUid.set(String(k), s); });
  // One status per student (the last entry wins), so a student is never both charged and corrected.
  const status = new Map<string, string>();
  entries.forEach(e => { if (e?.studentId) status.set(String(e.studentId), String(e.status || '')); });
  const present: Student[] = [];
  const absent: string[] = [];
  status.forEach((st, sid) => {
    if (isRecordedPresence(st)) {
      const s = byUid.get(sid);
      if (s) present.push(s); else out.unknownStudents++;
    } else if (isRecordedAbsence(st)) absent.push(sid);
  });
  try {
    if (present.length) {
      const r = await deps.bill(firestore, present, day, schoolId);
      out.billed = { successful: r.successful, failed: r.failed, totalBilled: r.totalBilled };
      if (r.failed > 0) out.error = `${r.failed} charge(s) could not be recorded.`;
    }
  } catch (e: any) {
    out.error = e?.message || 'Daily charging could not complete.';
  }
  await Promise.all(absent.map(async sid => {
    const s: any = byUid.get(sid) || { uid: sid };
    await deps.reverse(firestore, schoolId, s, dateStr); // never throws
    out.corrected++;
  }));
  return out;
}
