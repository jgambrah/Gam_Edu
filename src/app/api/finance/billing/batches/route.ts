import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { AuthError } from '@/lib/admin-guard';
import { requireFinanceStaff } from '@/lib/finance-guard';

/**
 * School-Scoped Billing Batch History API (Workstream B — Stage B3).
 */
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const schoolId = String(searchParams.get('schoolId') || '').trim();
    await requireFinanceStaff(req, schoolId);

    const db = getAdminDb();
    const snap = await db
      .collection('billingBatches')
      .where('schoolId', '==', schoolId)
      .get();

    const batches = snap.docs
      .map(d => {
        const data = d.data() as any;
        const createdAtIso = data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : data.createdAt || null;
        return {
          batchId: data.batchId || d.id,
          schoolId: data.schoolId,
          mode: data.mode || 'bulk',
          termId: data.termId,
          academicYear: data.academicYear,
          term: data.term,
          billingDate: data.billingDate,
          dueDate: data.dueDate,
          status: data.status,
          initiatedBy: data.initiatedBy,
          initiatedByName: data.initiatedByName,
          initiatedByRole: data.initiatedByRole,
          proposedCount: Number(data.proposedCount || 0),
          proposedTotal: Number(data.proposedTotal || 0),
          postedCount: Number(data.postedCount || 0),
          postedTotal: Number(data.postedTotal || 0),
          skippedCount: Number(data.skippedCount || 0),
          duplicateConflicts: Number(data.duplicateConflicts || 0),
          totalChunks: Number(data.totalChunks || 0),
          completedChunks: Number(data.completedChunks || 0),
          reconciliation: data.reconciliation || null,
          reversalHistory: Array.isArray(data.reversalHistory) ? data.reversalHistory : [],
          createdAt: createdAtIso,
        };
      })
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
      .slice(0, 50);

    return NextResponse.json({ batches });
  } catch (err: any) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: err?.message || 'Failed to load billing batches.' }, { status: 400 });
  }
}
