import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { AuthError } from '@/lib/admin-guard';
import { requireFinanceStaff } from '@/lib/finance-guard';
import {
  executeAuthoritativeBillingPost,
  isBulkBillingPostingEnabled,
  validateSingleModeScope,
  type PostBillingInput,
} from '@/lib/billing-post-service';

/**
 * Shared Authoritative Server-Side Billing Post API (Workstream B — Stage B3).
 *
 * Serves BOTH single-student billing (`mode: 'single'`) and bulk student billing (`mode: 'bulk'`),
 * plus safe interruption resume (`resumeBatchId`).
 *
 * Security invariants (AUD-FIN-32 / AUD-FIN-24 / AUD-FIN-33):
 * - Single-student mode is strictly enforced server-side (`targetScope === 'selected'`,
 *   exactly one non-empty `studentId`, no `resumeBatchId`). Invalid single-mode scope
 *   is rejected with HTTP 400 before any financial mutation regardless of release-gate state.
 * - Bulk posting and batch resume are gated server-side by `GAM_EDU_ENABLE_BULK_BILLING_POST=true` (fail-closed).
 * - Request-level `isOpeningBalance` is ignored; opening-balance classification is derived
 *   solely from validated opening-balance fee items.
 */
// Large schools post in many chunked transactions; allow the same ceiling as the term rollover routes.
export const maxDuration = 300;

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as PostBillingInput;
    const schoolId = String(body?.request?.schoolId || '').trim();
    const caller = await requireFinanceStaff(req, schoolId);

    const requestedMode = body?.mode === 'single' ? 'single' : 'bulk';
    if (requestedMode === 'single') {
      // Strictly validate single-student scope before touching Firestore (AUD-FIN-32).
      // Rejects single+school, single+class, single+>1 student, and single+resumeBatchId with 400.
      validateSingleModeScope(body);
    } else if (!isBulkBillingPostingEnabled()) {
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
      mode: requestedMode,
      request: body.request,
      previewHash: body.previewHash,
      previewToken: body.previewToken,
      previewExpiresAt: body.previewExpiresAt,
      resumeBatchId: requestedMode === 'single' ? undefined : body.resumeBatchId,
      chunkSize: body.chunkSize,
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
