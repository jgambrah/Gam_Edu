import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '@/lib/firebaseAdmin';
import { getSchoolSecrets } from '@/lib/school-secrets';
import { isInactiveFinancialRecord } from '@/lib/financial-lifecycle';
import {
  computePaystackChargeBreakdown,
  defaultPaystackAdapter,
  fromPesewas,
  toPesewas,
} from '@/lib/paystack-posting-service';

/**
 * Server-Authorised Parent Portal "Pay Online" Initiation API (Section 3 & PAY-F09).
 *
 * Ensures Parent Pay Now uses the EXACT SAME server-authorised `paymentRequests/{reference}`
 * durable pre-provider write, school fee-policy breakdown, Paystack `POST /transaction/initialize`,
 * and `PAY-008` recovery controls as Accountant-Initiated MoMo and Signed Payment Links.
 */
export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }
    const decoded = await getAdminAuth().verifyIdToken(match[1].trim());
    const uid = decoded.uid;

    const body = await req.json();
    const schoolId = String(body?.schoolId || '').trim();
    const studentId = String(body?.studentId || '').trim();
    const recordId = String(body?.recordId || '').trim();
    if (!schoolId || !studentId || !recordId) {
      return NextResponse.json({ error: 'schoolId, studentId, and recordId are required.' }, { status: 400 });
    }

    const db = getAdminDb();
    const [parentSnap, studentSnap, billSnap, settingsSnap, secrets] = await Promise.all([
      db.collection('parents').doc(uid).get(),
      db.collection('students').doc(studentId).get(),
      db.collection('financialRecords').doc(recordId).get(),
      db.collection('schoolSettings').doc(schoolId).get(),
      getSchoolSecrets(db, schoolId),
    ]);

    if (!studentSnap.exists) return NextResponse.json({ error: 'Student not found.' }, { status: 404 });
    const student = studentSnap.data() as any;
    if (student.schoolId && student.schoolId !== schoolId) {
      return NextResponse.json({ error: 'Cross-school access forbidden.' }, { status: 403 });
    }

    // Verify caller is either the student themselves or a linked parent/guardian
    const parentData = parentSnap.exists ? (parentSnap.data() as any) : null;
    const parentLinkedIds: string[] = Array.isArray(parentData?.studentIds) ? parentData.studentIds.map(String) : [];
    const ownsStudent =
      uid === studentId ||
      uid === String(student.uid || '') ||
      uid === String(student.parentId || '') ||
      uid === String(student.parentUid || '') ||
      uid === String(student.guardianId || '') ||
      parentLinkedIds.includes(studentId) ||
      (student.uid && parentLinkedIds.includes(String(student.uid)));
    if (!ownsStudent) {
      return NextResponse.json({ error: 'You are not linked to this student account.' }, { status: 403 });
    }

    if (!billSnap.exists) return NextResponse.json({ error: 'Bill not found.' }, { status: 404 });
    const bill = billSnap.data() as any;
    if (String(bill.schoolId || '') !== schoolId || String(bill.studentId || '') !== studentId) {
      return NextResponse.json({ error: 'Bill does not belong to this student and school.' }, { status: 403 });
    }
    if (isInactiveFinancialRecord(bill)) {
      return NextResponse.json({ error: 'This bill is archived, reversed, or voided and cannot be paid.' }, { status: 409 });
    }

    const balanceGhs = Math.max(
      0,
      Math.round((Number(bill.billedAmount || 0) - Number(bill.amountPaid || 0) - Number(bill.waiverAmount || 0)) * 100) / 100,
    );
    if (balanceGhs <= 0.01) {
      return NextResponse.json({ error: 'This bill is already paid in full.' }, { status: 409 });
    }

    const requestedGhs = body?.amountGhs !== undefined ? Number(body.amountGhs) : balanceGhs;
    const principalPesewas = toPesewas(requestedGhs);
    if (!Number.isFinite(principalPesewas) || principalPesewas < 100 || principalPesewas > 50_000_000) {
      return NextResponse.json({ error: 'Payment amount must be between GH₵1.00 and GH₵500,000.00.' }, { status: 400 });
    }

    const settings = (settingsSnap.exists ? settingsSnap.data() : {}) as any;
    if (!settings?.enablePaystack || !settings?.paystackPubKey || !secrets.paystackSecKey) {
      return NextResponse.json({ error: 'Online payments are not enabled for this school.' }, { status: 400 });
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
    const reference = `GAMPAR_${Date.now()}_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const expiresAtIso = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    // PAY-F09: Durably persist paymentRequests/{reference} BEFORE calling Paystack.
    // If this local write fails, Paystack is NEVER called.
    const reqRef = db.collection('paymentRequests').doc(reference);
    await reqRef.set({
      reference,
      schoolId,
      studentId,
      studentName,
      recordId,
      provider: 'parent_portal',
      sourceChannel: 'parent_portal',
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
      initiatedByUid: uid,
      initiatedByName: decoded.name || decoded.email || 'Parent Portal',
      initiatedByRole: 'Parent',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    let initRes: any;
    try {
      initRes = await defaultPaystackAdapter.initializeTransaction(secrets.paystackSecKey, {
        email: decoded.email || student.parentEmail || `parent-${studentId.slice(0, 8)}@gamedu.app`,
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
          initiatedByUid: uid,
          initiatedByName: decoded.name || decoded.email || 'Parent Portal',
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
          gatewayResponse: String(providerErr?.message || 'Paystack connection/timeout error during checkout initialization'),
          updatedAt: FieldValue.serverTimestamp(),
        });
      } catch {
        // Pre-written doc with providerStatus='initiated', postingStatus='unposted' remains durable
      }
      return NextResponse.json(
        {
          error: `Online checkout initialization (${reference}) encountered a network error. Please wait briefly before retrying.`,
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
        gatewayResponse: String(initRes?.message || 'Could not initialize Paystack checkout.'),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return NextResponse.json(
        { error: initRes?.message || 'Could not initialize Paystack checkout.' },
        { status: 502 },
      );
    }

    await reqRef.update({
      providerStatus: 'awaiting_authorisation',
      authorizationUrl: String(initRes.data.authorization_url),
      accessCode: String(initRes.data.access_code || ''),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({
      result: {
        reference,
        authorizationUrl: String(initRes.data.authorization_url),
        accessCode: String(initRes.data.access_code || ''),
        grossChargeAmount: fromPesewas(breakdown.grossChargePesewas),
        studentCreditAmount: fromPesewas(breakdown.studentCreditPesewas),
        disclosedParentFee: fromPesewas(breakdown.disclosedParentFeePesewas),
        feePolicy: breakdown.feePolicy,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Could not start online payment.' }, { status: 400 });
  }
}
