import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { AuthError } from '@/lib/admin-guard';
import { requireFinanceStaff } from '@/lib/finance-guard';
import { computeAuthoritativeBulkPreview, type BulkPreviewRequest } from '@/lib/bulk-billing-preview';
import type { ExistingBillLite, FeeScheduleEntry, StudentConcession } from '@/lib/billing-engine';

/**
 * Authoritative Server-Side Bulk Billing Preview API (Workstream B — Stage B2).
 *
 * Strictly READ-ONLY: creates zero financial records.
 * Executes a constant 5 school-scoped Firestore queries (no per-student queries),
 * reports both query count and document read count, and returns a tamper-resistant
 * SHA-256 `previewHash` + 15-minute expiry bound to the caller, school, term, and schedule versions.
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as BulkPreviewRequest;
    const schoolId = String(body?.schoolId || '').trim();
    const caller = await requireFinanceStaff(req, schoolId);

    const db = getAdminDb();
    const [studentsSnap, classesSnap, schedulesSnap, recordsSnap, arrangementsSnap] = await Promise.all([
      db.collection('students').where('schoolId', '==', schoolId).get(),
      db.collection('classes').where('schoolId', '==', schoolId).get(),
      db.collection('schoolSettings').doc(schoolId).collection('feeSchedules').get(),
      db.collection('financialRecords').where('schoolId', '==', schoolId).get(),
      db.collection('serviceArrangements').where('schoolId', '==', schoolId).where('status', '==', 'Approved').get(),
    ]);

    const students = studentsSnap.docs.map(d => ({ id: d.id, ...(d.data() as any) }));
    const classes = classesSnap.docs.map(d => ({ id: d.id, ...(d.data() as any) }));
    const schedules = schedulesSnap.docs.map(d => ({ id: d.id, ...(d.data() as any) })) as FeeScheduleEntry[];
    const existingRecords = recordsSnap.docs.map(d => ({ id: d.id, ...(d.data() as any) })) as ExistingBillLite[];

    // Map approved concessions/exemptions per studentId (preserving existing serviceArrangements schema)
    const concessionsByStudent = new Map<string, StudentConcession[]>();
    for (const d of arrangementsSnap.docs) {
      const r: any = d.data();
      const sid = String(r.studentId || '').trim();
      if (!sid) continue;
      // Only map general fee concessions (or explicit feeType concessions) — canteen/transport daily arrangements stay scoped to their services
      const feeType = r.feeType || (r.service === 'canteen' ? 'Canteen Fee' : r.service === 'transport' ? 'Transport Fee' : '*');
      let kind: StudentConcession['kind'] | null = null;
      let value: number | undefined;
      if (r.kind === 'exempt' || r.exempt === true || r.type === 'Exemption') {
        kind = 'exempt';
      } else if (typeof r.discountPercent === 'number' && r.discountPercent > 0) {
        kind = 'percent_discount';
        value = r.discountPercent;
      } else if (typeof r.fixedDiscount === 'number' && r.fixedDiscount > 0) {
        kind = 'fixed_discount';
        value = r.fixedDiscount;
      } else if (typeof r.customAmount === 'number' && r.customAmount >= 0 && r.feeType) {
        kind = 'custom_amount';
        value = r.customAmount;
      }
      if (!kind) continue;
      const list = concessionsByStudent.get(sid) || [];
      list.push({ id: d.id, status: 'Approved', feeType, kind, value });
      concessionsByStudent.set(sid, list);
    }

    const documentReads =
      studentsSnap.size + classesSnap.size + schedulesSnap.size + recordsSnap.size + arrangementsSnap.size;

    const result = computeAuthoritativeBulkPreview({
      request: body,
      caller: { uid: caller.uid, isApprover: caller.isApprover },
      students,
      classes,
      schedules,
      existingRecords,
      concessionsByStudent,
      firestoreQueries: 5,
      documentReads,
    });

    return NextResponse.json({ ok: true, preview: result });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const msg = String(error?.message || 'Failed to compute billing preview.');
    const isClientErr = /required|invalid|must be|only a director|provide a justification|select at least|not found/i.test(msg);
    if (!isClientErr) console.error('[api/finance/billing/preview] failed:', error?.code || msg);
    return NextResponse.json({ error: msg }, { status: isClientErr ? 400 : 500 });
  }
}
