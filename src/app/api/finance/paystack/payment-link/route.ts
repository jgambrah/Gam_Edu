import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { AuthError } from '@/lib/admin-guard';
import { requireFinanceStaff } from '@/lib/finance-guard';
import { getSchoolSecrets } from '@/lib/school-secrets';
import {
  computePaystackChargeBreakdown,
  defaultPaystackAdapter,
  fromPesewas,
  signPaymentLinkToken,
  toPesewas,
} from '@/lib/paystack-posting-service';

/**
 * Signed, Expiring Transaction-Specific Payment Link Generator (PAY-005 / PAY-009 / PAY-007 / PAY-F09).
 *
 * Generates an unauthenticated `/pay/req/[token]` URL backed by an authoritative server
 * `paymentRequests/{reference}` durable pre-provider write + Paystack Hosted Checkout
 * (`POST /transaction/initialize`). The parent cannot tamper with school, student, merchant, or amount.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const schoolId = String(body?.schoolId || '').trim();
    const studentId = String(body?.studentId || '').trim();
    const recordId = body?.recordId ? String(body.recordId).trim() : null;
    const principalPesewas = toPesewas(Number(body?.amountGhs ?? body?.amount ?? 0));
    const caller = await requireFinanceStaff(req, schoolId);

    if (!studentId) return NextResponse.json({ error: 'studentId is required.' }, { status: 400 });
    if (!Number.isFinite(principalPesewas) || principalPesewas < 100 || principalPesewas > 50_000_000) {
      return NextResponse.json({ error: 'Amount must be between GH₵1.00 and GH₵500,000.00.' }, { status: 400 });
    }

    const db = getAdminDb();
    const [settingsSnap, studentSnap, secrets] = await Promise.all([
      db.collection('schoolSettings').doc(schoolId).get(),
      db.collection('students').doc(studentId).get(),
      getSchoolSecrets(db, schoolId),
    ]);
    const settings = (settingsSnap.exists ? settingsSnap.data() : {}) as any;
    if (!settings?.enablePaystack || !settings?.paystackPubKey || !secrets.paystackSecKey) {
      return NextResponse.json({ error: 'Paystack is not fully configured for this school.' }, { status: 400 });
    }
    if (!studentSnap.exists) return NextResponse.json({ error: 'Student not found.' }, { status: 404 });
    const student = studentSnap.data() as any;
    if (student.schoolId && student.schoolId !== schoolId) {
      return NextResponse.json({ error: 'Cross-school payment link creation is forbidden.' }, { status: 403 });
    }

    const breakdown = computePaystackChargeBreakdown({
      principalPesewas,
      feePolicy: settings.paystackFeePolicy,
      configuredFeeRatePercent: settings.paystackFeeRatePercent,
      fixedFeePesewas: settings.paystackFixedFeePesewas,
      feeCapPesewas: settings.paystackFeeCapPesewas,
      // PAY-F02: the Director policy saves paystackAlreadyChargesCustomer; paystackCustomerBearsFee was never written by any screen.
      paystackAlreadyChargesCustomer: settings.paystackAlreadyChargesCustomer === true || settings.paystackCustomerBearsFee === true,
    });

    const studentName = `${student.firstName || ''} ${student.lastName || ''}`.trim() || student.name || studentId;
    const reference = `GAMLINK_${Date.now()}_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const ttlMinutes = Math.max(15, Math.min(72 * 60, Number(body?.expiresInMinutes || 24 * 60)));
    const expiresAtIso = new Date(Date.now() + ttlMinutes * 60 * 1000).toISOString();

    // PAY-F09: Durably persist paymentRequests/{reference} BEFORE calling Paystack.
    // If this local write fails, Paystack is NEVER called.
    const reqRef = db.collection('paymentRequests').doc(reference);
    await reqRef.set({
      reference,
      schoolId,
      studentId,
      studentName,
      recordId,
      provider: 'hosted_link',
      sourceChannel: 'payment_link',
      feePolicy: breakdown.feePolicy,
      principalPesewas: breakdown.principalPesewas,
      disclosedParentFeePesewas: breakdown.disclosedParentFeePesewas,
      estimatedProviderFeePesewas: breakdown.estimatedProviderFeePesewas,
      grossChargePesewas: breakdown.grossChargePesewas,
      studentCreditPesewas: breakdown.studentCreditPesewas,
      grossAmount: fromPesewas(breakdown.grossChargePesewas),
      studentCreditAmount: fromPesewas(breakdown.studentCreditPesewas),
      currency: 'GHS',
      providerStatus: 'initiated',
      postingStatus: 'unposted',
      settlementStatus: 'not_applicable',
      authorizationUrl: null,
      accessCode: null,
      expiresAt: expiresAtIso,
      supersedesRequestId: body?.supersedesRequestId ? String(body.supersedesRequestId) : null,
      initiatedByUid: caller.uid,
      initiatedByName: caller.name,
      initiatedByRole: caller.role,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    let initRes: any;
    try {
      initRes = await defaultPaystackAdapter.initializeTransaction(secrets.paystackSecKey, {
        email: student.parentEmail || student.email || `parent-${studentId.slice(0, 8)}@gamedu.app`,
        amount: breakdown.grossChargePesewas,
        currency: 'GHS',
        reference,
        channels: ['mobile_money', 'card'],
        metadata: {
          type: 'school_fee_payment',
          schoolId,
          studentId,
          studentName,
          recordId,
          paymentRequestId: reference,
          initiatedByUid: caller.uid,
          initiatedByName: caller.name,
          feePolicy: breakdown.feePolicy,
          principalPesewas: breakdown.principalPesewas,
        },
      });
    } catch (providerErr: any) {
      // PAY-F09: Provider transport/5xx/timeout error -> mark uncertain & keep unposted for recovery
      try {
        await reqRef.update({
          providerStatus: 'uncertain',
          postingStatus: 'unposted',
          gatewayResponse: String(providerErr?.message || 'Paystack connection/timeout error during payment link initialization'),
          updatedAt: FieldValue.serverTimestamp(),
        });
      } catch {
        // Pre-written doc with providerStatus='initiated', postingStatus='unposted' remains durable
      }
      return NextResponse.json(
        {
          error: `Payment link initialization (${reference}) encountered a network error and is marked uncertain. Verify before retrying.`,
          reference,
        },
        { status: 502 },
      );
    }

    if (!initRes?.status || !initRes?.data?.authorization_url) {
      // Definitive provider rejection -> close cleanly (PAY-F07)
      await reqRef.update({
        providerStatus: 'failed',
        postingStatus: 'not_applicable',
        gatewayResponse: String(initRes?.message || 'Could not initialize Paystack payment link.'),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return NextResponse.json(
        { error: initRes?.message || 'Could not initialize Paystack payment link.' },
        { status: 502 },
      );
    }

    const token = signPaymentLinkToken({ reference, schoolId, expiresAtIso });
    await reqRef.update({
      providerStatus: 'requires_private_checkout',
      authorizationUrl: String(initRes.data.authorization_url),
      accessCode: String(initRes.data.access_code || ''),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({
      result: {
        reference,
        token,
        paymentPath: `/pay/req/${token}`,
        authorizationUrl: String(initRes.data.authorization_url),
        expiresAt: expiresAtIso,
        grossChargeAmount: fromPesewas(breakdown.grossChargePesewas),
        studentCreditAmount: fromPesewas(breakdown.studentCreditPesewas),
        disclosedParentFee: fromPesewas(breakdown.disclosedParentFeePesewas),
      },
    });
  } catch (err: any) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const status = typeof err?.statusCode === 'number' ? err.statusCode : 400;
    return NextResponse.json({ error: err?.message || 'Could not generate payment link.' }, { status });
  }
}
