import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { AuthError } from '@/lib/admin-guard';
import { requireFinanceStaff } from '@/lib/finance-guard';
import { computeAuthoritativeBulkPreview, type BulkPreviewRequest } from '@/lib/bulk-billing-preview';
import { loadSchoolBillingContext } from '@/lib/billing-post-service';

/**
 * Authoritative Server-Side Bulk Billing Preview API (Workstream B — Stage B2/B3).
 *
 * Strictly READ-ONLY: creates zero financial records.
 * Shares `loadSchoolBillingContext` with `/api/finance/billing/post` so preview and post
 * evaluate identical school-scoped datasets, closed-term restrictions, and concessions.
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as BulkPreviewRequest;
    const schoolId = String(body?.schoolId || '').trim();
    const caller = await requireFinanceStaff(req, schoolId);

    const db = getAdminDb();
    const ctx = await loadSchoolBillingContext(db, schoolId);

    const preview = computeAuthoritativeBulkPreview({
      request: body,
      caller: { uid: caller.uid, isApprover: caller.isApprover },
      students: ctx.students,
      classes: ctx.classes,
      schedules: ctx.schedules,
      existingRecords: ctx.existingRecords,
      concessionsByStudent: ctx.concessionsByStudent,
      closedTermIds: ctx.closedTermIds,
      firestoreQueries: ctx.firestoreQueries,
      documentReads: ctx.documentReads,
    });

    return NextResponse.json({ preview });
  } catch (err: any) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: err?.message || 'Failed to compute authoritative preview.' }, { status: 400 });
  }
}
