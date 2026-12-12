import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { AuthError } from '@/lib/admin-guard';
import { requireFinanceStaff } from '@/lib/finance-guard';
import {
  executeAuthoritativeBillingPost,
  isBulkBillingPostingEnabled,
  type PostBillingInput,
} from '@/lib/billing-post-service';

/**
 * Shared Authoritative Server-Side Billing Post API (Workstream B — Stage B3).
 *
 * Serves BOTH single-student billing (`mode: 'single'`) and bulk student billing (`mode: 'bulk'`),
 * plus safe interruption resume (`resumeBatchId`).
 * Bulk posting is gated server-side by `GAM_EDU_ENABLE_BULK_BILLING_POST=true` (fail-closed).
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as PostBillingInput;
    const schoolId = String(body?.request?.schoolId || '').trim();
    const caller = await requireFinanceStaff(req, schoolId);

    const mode = body?.mode === 'single' ? 'single' : 'bulk';
    if (mode === 'bulk' && !isBulkBillingPostingEnabled()) {
      return NextResponse.json(
        {
          error:
            'Bulk billing posting is currently in read-only inspection mode pending final acceptance and owner activation (GAM_EDU_ENABLE_BULK_BILLING_POST). Authoritative previews remain available.',
          releaseGateDisabled: true,
        },
        { status: 503 },
      );
    }
    const db = getAdminDb();

    const result = await executeAuthoritativeBillingPost(db, caller, {
      mode,
      request: body.request,
      previewHash: body.previewHash,
      previewToken: body.previewToken,
      previewExpiresAt: body.previewExpiresAt,
      resumeBatchId: body.resumeBatchId,
      chunkSize: body.chunkSize,
      isOpeningBalance: body.isOpeningBalance,
    });

    return NextResponse.json({ result });
  } catch (err: any) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const status = typeof err?.statusCode === 'number' ? err.statusCode : 400;
    return NextResponse.json(
      {
        error: err?.message || 'Failed to post billing batch.',
        ...(err?.updatedPreview ? { updatedPreview: err.updatedPreview } : {}),
      },
      { status },
    );
  }
}
