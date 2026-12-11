'use client';

/**
 * Fixed-term (termly) canteen and transport bills from the Student Billing forms.
 *
 * Uses the shared planner (`planTermlyServiceBills`): one bill per student, service and academic term under the
 * canonical id `{service}-termly-{uid}-{termId}`. A student who already has this term's bill (canonical or legacy
 * id) is skipped, so running the form twice never charges twice and never resets a paid bill. Approved
 * individual arrangements (rate, discount, exemption, daily instead of termly) take precedence.
 */
import { collection, doc, documentId, getDocs, query, serverTimestamp, Timestamp, where, writeBatch } from 'firebase/firestore';
import type { Firestore } from 'firebase/firestore';
import type { Student } from '@/lib/types';
import { makeTermStamp } from '@/lib/term';
import {
  isArrangementWellFormed,
  legacyTermlyServiceBillIds,
  planTermlyServiceBills,
  termlyServiceBillId,
  type NoChargeReason,
  type RateConfig,
  type ServiceArrangement,
  type ServiceKind,
} from '@/lib/service-charging';

export interface TermlyBillingResult {
  created: number;
  total: number;
  skipped: Array<{ studentUid: string; reason: NoChargeReason | 'already-billed' }>;
}

const SKIP_TEXT: Record<string, string> = {
  'already-billed': 'already billed for this term',
  'no-rate': 'no rate set',
  exempt: 'exempt',
  'not-subscribed': 'not on a termly plan',
  'conflicting-arrangements': 'overlapping approved arrangements (resolve first)',
};

export function describeTermlySkips(skipped: TermlyBillingResult['skipped']): string {
  const counts = new Map<string, number>();
  skipped.forEach(s => counts.set(s.reason, (counts.get(s.reason) || 0) + 1));
  return Array.from(counts.entries()).map(([r, n]) => `${n} ${SKIP_TEXT[r] || r}`).join(', ');
}

export async function createTermlyServiceBills(firestore: Firestore, params: {
  service: ServiceKind;
  schoolId: string;
  students: Student[];
  academicYear: string;
  term: string;
  dueDate: Date;
  /** The form's "same amount for everyone" (treated as the school default). */
  overrideAmount?: number | null;
  ratesFor: (student: Student) => RateConfig;
  /** Day the arrangements are read on (the term's start / re-opening day). */
  effectiveDay: string;
  createdBy?: string;
}): Promise<TermlyBillingResult> {
  const stamp = makeTermStamp(params.academicYear, params.term);
  if (!stamp) throw new Error(`Unrecognised academic year / term: ${params.academicYear} ${params.term}`);
  const termNumber = Number(stamp.termId.slice(-1)) as 1 | 2 | 3;
  const students = params.students.filter(s => s?.uid);

  const ids = students.flatMap(s => [termlyServiceBillId(params.service, s.uid, stamp.termId),
    ...legacyTermlyServiceBillIds(params.service, s.uid, stamp.academicYear, termNumber)]);
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 30) chunks.push(ids.slice(i, i + 30));
  const [arrSnap, existingSnaps] = await Promise.all([
    getDocs(query(collection(firestore, 'serviceArrangements'), where('schoolId', '==', params.schoolId), where('status', '==', 'Approved'))),
    Promise.all(chunks.map(c => getDocs(query(collection(firestore, 'financialRecords'), where('schoolId', '==', params.schoolId), where(documentId(), 'in', c))))),
  ]);
  const arrangements = arrSnap.docs.map(d => ({ ...(d.data() as any), id: d.id }) as Partial<ServiceArrangement>).filter(isArrangementWellFormed);
  const existingIds = new Set<string>();
  existingSnaps.forEach(s => s.docs.forEach(d => existingIds.add(d.id)));

  const plan = planTermlyServiceBills({
    service: params.service,
    students: students as any,
    termId: stamp.termId,
    academicYear: stamp.academicYear,
    termNumber,
    effectiveDay: params.effectiveDay,
    arrangements,
    ratesFor: s => params.ratesFor(s as unknown as Student),
    existingIds,
    overrideAmount: params.overrideAmount,
  });

  const byUid = new Map(students.map(s => [s.uid, s]));
  const label = params.service === 'canteen' ? 'Canteen' : 'Transport';
  const overdue = params.dueDate.getTime() < Date.now() - 24 * 60 * 60 * 1000;
  let total = 0;
  for (let i = 0; i < plan.create.length; i += 400) {
    const batch = writeBatch(firestore);
    for (const item of plan.create.slice(i, i + 400)) {
      const st = byUid.get(item.studentUid)!;
      // No merge: the planner has confirmed this term's bill does not exist yet.
      batch.set(doc(firestore, 'financialRecords', item.billId), {
        studentId: st.uid,
        studentName: `${st.firstName} ${st.lastName}`,
        classId: st.classId || '',
        type: `${label} Fee (Termly)`,
        description: `${label} Fee - ${params.academicYear} ${params.term} (Termly)`,
        billedAmount: item.amount,
        amountPaid: 0,
        waiverAmount: 0,
        status: overdue ? 'Overdue' : 'Unpaid',
        dueDate: Timestamp.fromDate(params.dueDate),
        createdAt: serverTimestamp(),
        schoolId: params.schoolId,
        termId: stamp.termId,
        academicYear: stamp.academicYear,
        term: params.term,
        isArchived: false,
        rateSource: item.source,
        rateApplied: item.amount,
        ...(item.baseAmount !== item.amount ? { baseRate: item.baseAmount } : {}),
        ...(item.discountPercent ? { discountPercent: item.discountPercent } : {}),
        ...(item.arrangementId ? { arrangementId: item.arrangementId } : {}),
        ...(params.createdBy ? { createdBy: params.createdBy } : {}),
      });
      total += item.amount;
    }
    await batch.commit();
  }
  return { created: plan.create.length, total: Math.round(total * 100) / 100, skipped: plan.skipped };
}
