import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { AuthError } from '@/lib/admin-guard';
import { requireFinanceStaff } from '@/lib/finance-guard';
import { verifyAndPostPaystackReference } from '@/lib/paystack-posting-service';

/** Authoritative Paystack transaction verification & posting recovery endpoint (PAY-003). */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const schoolId = String(body?.schoolId || '').trim();
    const reference = String(body?.reference || '').trim();
    if (!reference) {
      return NextResponse.json({ error: 'reference is required.' }, { status: 400 });
    }
    await requireFinanceStaff(req, schoolId);
    const db = getAdminDb();

    const result = await verifyAndPostPaystackReference({
      db,
      schoolId,
      reference,
      source: 'verify_api',
    });

    return NextResponse.json({ result });
  } catch (err: any) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const status = typeof err?.statusCode === 'number' ? err.statusCode : 400;
    return NextResponse.json({ error: err?.message || 'Verification failed.' }, { status });
  }
}
