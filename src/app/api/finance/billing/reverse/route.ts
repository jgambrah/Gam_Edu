import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { AuthError } from '@/lib/admin-guard';
import { requireFinanceStaff } from '@/lib/finance-guard';
import {
  executeControlledBatchReversal,
  isBulkBillingPostingEnabled,
  type ReverseBatchInput,
} from '@/lib/billing-post-service';

/**
 * Director / Administrator-Only Controlled Batch Reversal API (Workstream B — Stage B3).
 * Server-gated by `GAM_EDU_ENABLE_BULK_BILLING_POST=true` (fail-closed) until final acceptance.
 */
// Large schools post in many chunked transactions; allow the same ceiling as the term rollover routes.
export const maxDuration = 300;

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as ReverseBatchInput;
    const schoolId = String(body?.schoolId || '').trim();
    const caller = await requireFinanceStaff(req, schoolId);

    if (!isBulkBillingPostingEnabled()) {
      return NextResponse.json(
        {
          error:
            'Batch reversal is currently disabled pending final acceptance and owner activation (GAM_EDU_ENABLE_BULK_BILLING_POST).',
          releaseGateDisabled: true,
        },
        { status: 503 },
      );
    }

    const db = getAdminDb();
    const result = await executeControlledBatchReversal(db, caller, {
      schoolId,
      batchId: String(body?.batchId || '').trim(),
      reason: String(body?.reason || '').trim(),
      dryRun: Boolean(body?.dryRun),
      confirmPartialReversal: Boolean(body?.confirmPartialReversal),
    });

    const status = result.status === 'requires_partial_confirmation' ? 409 : 200;
    return NextResponse.json({ result }, { status });
  } catch (err: any) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const status = typeof err?.statusCode === 'number' ? err.statusCode : 400;
    return NextResponse.json({ error: err?.message || 'Failed to reverse billing batch.' }, { status });
  }
}
