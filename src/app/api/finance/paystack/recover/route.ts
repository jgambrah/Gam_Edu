import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { AuthError } from '@/lib/admin-guard';
import { requireFinanceStaff } from '@/lib/finance-guard';
import { recoverPendingPaystackRequests } from '@/lib/paystack-posting-service';

/** Bounded recovery sweep for unresolved / unposted Paystack requests of a school (PAY-008). */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const schoolId = String(body?.schoolId || '').trim();
    await requireFinanceStaff(req, schoolId);
    const db = getAdminDb();

    const summary = await recoverPendingPaystackRequests({
      db,
      schoolId,
      maxItems: Number(body?.maxItems || 25),
    });
    return NextResponse.json({ summary });
  } catch (err: any) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const status = typeof err?.statusCode === 'number' ? err.statusCode : 400;
    return NextResponse.json({ error: err?.message || 'Recovery sweep failed.' }, { status });
  }
}
