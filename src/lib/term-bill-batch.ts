/**
 * Term Bills for one or many students — ONE calculation for the individual Term Bill dialog and for bulk
 * generation, so the two can never disagree. Read-only: nothing here writes or charges anything.
 */
import { buildTermBill, studentDailyServices, type TermBill } from '@/lib/term-bill';
import type { ServiceArrangement } from '@/lib/service-charging';
import type { TermStamp } from '@/lib/term';
import { buildIdentityIndex, recordsOfStudent, unresolvedRecordsFor, type IdentityIndex } from '@/lib/student-identity';

export interface TermBillContext {
  schoolId: string;
  term: TermStamp;
  /** Start of the selected term (yyyy-MM-dd) — legacy unstamped records before it count as previous. */
  termStartDate?: string | null;
  reopeningDate?: string | null;
  today: string;
  canteen: any;
  routes: any[];
  /** Approved service arrangements of the school (or of the students concerned). */
  arrangements?: Array<Partial<ServiceArrangement>> | null;
  /** The day whose rates are shown (term reopening for a bill prepared in advance, else today). */
  rateDay: string;
  classNames?: Record<string, string>;
  /** The approved arrangements could not be read: individual rates are unknown, so no daily rate is shown. */
  arrangementsUnavailable?: boolean;
  /** The school's financial identity index (all its students). Without it, only this student's own
   *  identifiers are used and shared numbers cannot be detected. */
  identity?: IdentityIndex;
  /** Set by the parent portal when the server could not establish every record (balance not final). */
  incomplete?: { count: number; amount: number } | null;
}

/** Every identifier a bill may carry for this student (bills are keyed by several student-ID forms). */
export function studentRecordKeys(student: any): string[] {
  return [student?.id, student?.uid, student?.studentId, student?.admissionNo, student?.admissionNumber]
    .filter((k): k is string => typeof k === 'string' && k.length > 0);
}

export function isRecordOfStudent(r: any, keys: Set<string>): boolean {
  if (!r) return false;
  return keys.has(r.studentId) || keys.has(r.studentUid) || keys.has(r.uid) || keys.has(r.admissionNumber) || keys.has(r.admissionNo);
}

export function termBillForStudent(student: any, records: any[], ctx: TermBillContext): TermBill {
  // Only this student's records of this school, each attributed to exactly one student (BILL-17): a record of
  // another student or school, or one filed under a number shared with another student, never shows.
  const index = ctx.identity || buildIdentityIndex([{ ...student, schoolId: student?.schoolId || ctx.schoolId }], ctx.schoolId);
  const sameSchool = (records || []).filter(r => !r?.schoolId || r.schoolId === ctx.schoolId);
  const own = recordsOfStudent(student, sameSchool, index);
  const unresolved = ctx.identity ? unresolvedRecordsFor(student, sameSchool, index).filter(r => r?.isArchived !== true) : [];
  const incomplete = ctx.incomplete && ctx.incomplete.count > 0
    ? ctx.incomplete
    : unresolved.length ? { count: unresolved.length, amount: unresolved.reduce((s, r) => s + ((Number(r.billedAmount) || 0) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0)), 0) } : null;
  const className = ctx.classNames?.[student?.classId] || student?.className;
  return buildTermBill({
    studentKey: student?.uid || student?.id || '',
    term: ctx.term,
    records: own,
    termStartDate: ctx.termStartDate,
    reopeningDate: ctx.reopeningDate,
    ...(() => {
      const services = studentDailyServices(student, ctx.canteen, ctx.routes, className,
        { arrangements: ctx.arrangements, dayKey: ctx.rateDay, ratesUnknown: ctx.arrangementsUnavailable === true });
      return {
        dailyServices: services,
        dailyRates: services.filter(l => l.status === 'daily' && !!l.rate).map(l => ({ service: l.service, rate: l.rate as number, basis: l.basis || '' })),
        ratesConfirmed: ctx.arrangementsUnavailable !== true,
      };
    })(),
    today: ctx.today,
    incomplete,
  });
}

export interface TermBillBatchRow {
  student: any;
  bill: TermBill;
}

export function termBillsForStudents(students: any[], records: any[], ctx: TermBillContext): TermBillBatchRow[] {
  return (students || []).map(student => ({ student, bill: termBillForStudent(student, records, ctx) }));
}

export function termBillBatchTotals(rows: TermBillBatchRow[]) {
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return rows.reduce((t, { bill }) => ({
    students: t.students + 1,
    previousBalance: r2(t.previousBalance + bill.summary.previousBalance),
    currentCharges: r2(t.currentCharges + bill.summary.currentCharges),
    netPayable: r2(t.netPayable + bill.summary.netPayable),
    owing: t.owing + (bill.summary.netPayable > 0 ? 1 : 0),
  }), { students: 0, previousBalance: 0, currentCharges: 0, netPayable: 0, owing: 0 });
}

/** Bulk generation is read in bounded groups so a whole school never loads or renders at once. */
export const TERM_BILL_BATCH_SIZE = 25;
export const TERM_BILL_MAX_STUDENTS = 1500;

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
