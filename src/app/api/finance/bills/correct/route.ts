import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { AuthError } from '@/lib/admin-guard';
import { requireFinanceStaff } from '@/lib/finance-guard';
import {
  executeAuthoritativeBillCorrection,
  type BillCorrectionInput,
} from '@/lib/bill-correction-service';

/**
 * Authoritative Server-Side Bill Correction API (AUD-FIN-41).
 *
 * Keeps core financial fields locked in Firestore security rules (AUD-FIN-02) while providing
 * a secure, transactionally audited bill correction pathway for legitimate school operations.
 */
export async function POST(req: Request) {
  try {
    const raw = await req.text();
    if (raw.length > 16_384) {
      return NextResponse.json({ error: 'Request payload too large.' }, { status: 413 });
    }
    const body = JSON.parse(raw) as BillCorrectionInput;
    const schoolId = String(body?.schoolId || '').trim();
    const caller = await requireFinanceStaff(req, schoolId);
    const db = getAdminDb();

    const result = await executeAuthoritativeBillCorrection(db, caller, {
      schoolId,
      recordId: body.recordId,
      changes: body.changes,
      reason: body.reason,
      evidenceRef: body.evidenceRef,
      confirmCreateCredit: body.confirmCreateCredit,
      expectedUpdatedAtMs: body.expectedUpdatedAtMs,
    });

    return NextResponse.json({ result });
  } catch (err: any) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const status = typeof err?.statusCode === 'number' ? err.statusCode : 400;
    return NextResponse.json(
      { error: err?.message || 'Failed to correct bill.' },
      { status },
    );
  }
}
