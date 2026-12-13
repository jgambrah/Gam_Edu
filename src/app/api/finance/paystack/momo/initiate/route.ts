import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { AuthError } from '@/lib/admin-guard';
import { requireFinanceStaff } from '@/lib/finance-guard';
import { initiateAccountantMoMoPayment, type MoMoProviderCode } from '@/lib/paystack-posting-service';

/**
 * Accountant-Initiated "Request MoMo Payment" API.
 *
 * - MTN (`mtn`) & ATMoney (`atl`): Direct Paystack Charge API (`pay_offline` handset prompt).
 * - Telecel (`vod`): Direct Paystack Hosted Checkout (`POST /transaction/initialize`) so zero
 *   abandoned `send_otp` Charge is ever created.
 * - Enforces PAY-006 overlap guard and never collects PINs/OTPs/vouchers.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const schoolId = String(body?.schoolId || '').trim();
    const caller = await requireFinanceStaff(req, schoolId);
    const db = getAdminDb();

    const result = await initiateAccountantMoMoPayment({
      db,
      caller: { uid: caller.uid, name: caller.name, role: caller.role },
      schoolId,
      studentId: String(body?.studentId || '').trim(),
      recordId: body?.recordId ? String(body.recordId).trim() : undefined,
      amountGhs: Number(body?.amountGhs ?? body?.amount ?? 0),
      phone: String(body?.phone || ''),
      provider: String(body?.provider || '').toLowerCase() as MoMoProviderCode,
      parentConsented: body?.parentConsented === true,
    });

    return NextResponse.json({ result });
  } catch (err: any) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const status = typeof err?.statusCode === 'number' ? err.statusCode : 400;
    return NextResponse.json({ error: err?.message || 'Could not initiate MoMo payment request.' }, { status });
  }
}
