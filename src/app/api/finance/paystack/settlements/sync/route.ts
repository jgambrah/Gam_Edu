import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { AuthError } from '@/lib/admin-guard';
import { requireFinanceStaff } from '@/lib/finance-guard';
import { getSchoolSecrets } from '@/lib/school-secrets';

/**
 * Paystack Provider Settlement Sync API (Section 9).
 *
 * Calls Paystack's official `GET /settlement` using the school's own merchant secret key
 * and records provider-reported settlement batches under `paystackSettlements/{schoolId}_{id}`.
 *
 * CRITICAL DISTINCTION:
 *  - Synced batches are marked `provider_reported_settled` ONLY — NEVER `bank_confirmed` or `reconciled`.
 *  - Independent bank receipt confirmation requires explicit manual confirmation via
 *    `POST /api/finance/paystack/settlements/confirm`.
 *  - Never modifies `financialRecords` or student balances.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const schoolId = String(body?.schoolId || '').trim();
    const caller = await requireFinanceStaff(req, schoolId);
    const db = getAdminDb();

    const secrets = await getSchoolSecrets(db, schoolId);
    const secretKey = String(secrets?.paystackSecKey || '').trim();
    if (!secretKey) {
      return NextResponse.json(
        {
          error:
            'School Paystack secret key is not configured. Configure keys in School Profile or use manual bank-statement confirmation.',
        },
        { status: 400 },
      );
    }

    const from = body?.from ? `&from=${encodeURIComponent(String(body.from))}` : '';
    const to = body?.to ? `&to=${encodeURIComponent(String(body.to))}` : '';
    const res = await fetch(`https://api.paystack.co/settlement?perPage=30${from}${to}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${secretKey}` },
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok || json?.status !== true || !Array.isArray(json?.data)) {
      return NextResponse.json(
        {
          error:
            json?.message ||
            'Paystack Settlement API is unavailable for this merchant key. Use manual bank-statement confirmation instead.',
          providerFallbackRequired: true,
        },
        { status: 502 },
      );
    }

    let syncedCount = 0;
    const syncedIds: string[] = [];

    for (const s of json.data) {
      const psId = String(s.id || '').trim();
      if (!psId) continue;
      const docId = `${schoolId}_ps_${psId}`;
      const ref = db.collection('paystackSettlements').doc(docId);
      const existing = await ref.get();
      const prevStatus = existing.exists ? String(existing.data()?.status || '') : '';

      // Do not downgrade already bank_confirmed / reconciled / reconciliation_exception batches
      const preserveConfirmed =
        prevStatus === 'bank_confirmed' || prevStatus === 'reconciled' || prevStatus === 'reconciliation_exception';

      const settlementDate = String(s.settlement_date || s.createdAt || new Date().toISOString()).slice(0, 10);
      const totalAmountP = Math.round(Number(s.total_amount || 0));
      const totalFeesP = Math.round(Number(s.total_fees || 0));

      await ref.set(
        {
          schoolId,
          paystackSettlementId: psId,
          settlementDate,
          status: preserveConfirmed ? prevStatus : 'provider_reported_settled',
          providerReportedNetPesewas: totalAmountP,
          expectedFeesPesewas: existing.exists ? existing.data()?.expectedFeesPesewas ?? totalFeesP : totalFeesP,
          expectedNetPesewas: existing.exists ? existing.data()?.expectedNetPesewas ?? totalAmountP : totalAmountP,
          expectedGrossPesewas: existing.exists
            ? existing.data()?.expectedGrossPesewas ?? totalAmountP + totalFeesP
            : totalAmountP + totalFeesP,
          providerSettlementStatusRaw: String(s.status || ''),
          lastSyncedAt: FieldValue.serverTimestamp(),
          lastSyncedByUid: caller.uid,
        },
        { merge: true },
      );
      syncedCount += 1;
      syncedIds.push(docId);
    }

    return NextResponse.json({
      ok: true,
      syncedCount,
      syncedIds,
      note: 'Provider-reported settlements synced. Confirm against your bank statement to mark as bank-confirmed / reconciled.',
    });
  } catch (err: any) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: err?.message || 'Could not sync Paystack settlements.' }, { status: 400 });
  }
}
