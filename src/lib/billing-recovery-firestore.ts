'use client';
/**
 * BILL-29: the Firestore side of finance's absence recovery (`applyAbsenceRecovery` in billing-recovery.ts).
 * Runs in the finance user's own session, so the Firestore rules decide what is allowed exactly as for any other
 * finance correction (no new permission): removing an unpaid daily levy, voiding one (billed and waiver to 0,
 * payment unchanged), flagging the student's held credit, and writing the audit entry.
 */
import { addDoc, collection, doc, getDocs, query, runTransaction, serverTimestamp, Timestamp, updateDoc, where } from 'firebase/firestore';
import type { Firestore } from 'firebase/firestore';
import { deduplicateAttendanceForDate, schoolDayFromDateStr, schoolDayQueryBoundsUtc } from '@/lib/attendance-date';
import type { DayAttendanceRow, RecoveryIO, TxnDecision } from '@/lib/billing-recovery';

/** The day's attendance, deduplicated to one status per student (same reading as the register reports). */
export async function readDayAttendance(firestore: Firestore, schoolId: string, dateStr: string): Promise<DayAttendanceRow[]> {
  const utc = schoolDayFromDateStr(dateStr);
  if (!utc) throw new Error('Invalid date.');
  // The picker's local calendar date for that day (the bounds helper reads local date parts).
  const { queryStart, queryEnd, targetDateStr } = schoolDayQueryBoundsUtc(new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate()));
  if (targetDateStr !== dateStr) throw new Error('Date mismatch.');
  const snap = await getDocs(query(
    collection(firestore, 'attendance'),
    where('schoolId', '==', schoolId),
    where('date', '>=', Timestamp.fromDate(queryStart)),
    where('date', '<=', Timestamp.fromDate(queryEnd)),
  ));
  return deduplicateAttendanceForDate(snap.docs.map(d => ({ id: d.id, data: d.data() })), targetDateStr, 'all')
    .map(r => ({ studentId: r.studentId, studentName: r.studentName, classId: r.classId, status: r.status }));
}

export function firestoreRecoveryIO(firestore: Firestore, schoolId: string, dateStr: string, user: { uid?: string | null; name: string }): RecoveryIO {
  return {
    async attendanceStatuses() {
      const rows = await readDayAttendance(firestore, schoolId, dateStr);
      return new Map(rows.map(r => [r.studentId, r.status]));
    },
    async transactBill(billId: string, decide: (current: any | null) => TxnDecision) {
      const ref = doc(firestore, 'financialRecords', billId);
      return runTransaction(firestore, async tx => {
        const snap = await tx.get(ref);
        const d = decide(snap.exists() ? snap.data() : null);
        if (d.op === 'delete') tx.delete(ref);
        else if (d.op === 'update') tx.update(ref, d.patch);
        return d;
      });
    },
    async markHeldCredit(studentDocId: string) {
      await updateDoc(doc(firestore, 'students', studentDocId), { hasAccountCredit: true });
    },
    async audit(entry: Record<string, unknown>) {
      await addDoc(collection(firestore, 'auditLogs'), { ...entry, userName: user.name, userId: user.uid || null, timestamp: serverTimestamp() });
    },
    now: () => serverTimestamp(),
  };
}
