import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { AuthError } from '@/lib/admin-guard';
import { requireFinanceStaff } from '@/lib/finance-guard';
import {
  computePaystackChargeBreakdown,
  fromPesewas,
  toPesewas,
  type PaystackFeePolicy,
} from '@/lib/paystack-posting-service';

/**
 * School-Specific Paystack Charge Policy & Settlement Configuration API (Section 1 & Section 3).
 *
 * - GET: Finance staff & Directors retrieve the school's approved fee-bearing policy and
 *        authoritative pre-initiation amount disclosure breakdown for a given school fee principal.
 *        Accountants CANNOT override the policy per transaction.
 * - POST: Restricted strictly to Director / Administrator (`caller.isApprover`).
 *         Updates `schoolSettings/{schoolId}` and records an immutable audit trail entry
 *         in `auditLogs` so historical payment requests preserve their original policy.
 */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const schoolId = String(url.searchParams.get('schoolId') || '').trim();
    const amountGhs = Number(url.searchParams.get('amountGhs') || '0');
    const caller = await requireFinanceStaff(req, schoolId);
    const db = getAdminDb();

    const snap = await db.collection('schoolSettings').doc(schoolId).get();
    const data = snap.exists ? (snap.data() as Record<string, any>) : {};

    const feePolicy: PaystackFeePolicy = data.paystackFeePolicy === 'parent_borne' ? 'parent_borne' : 'school_borne';
    const configuredFeeRatePercent = Number(data.paystackFeeRatePercent ?? 1.95);
    const paystackFixedFeePesewas = Math.max(0, Math.round(Number(data.paystackFixedFeePesewas ?? 0)));
    const paystackFeeCapPesewas = Math.max(0, Math.round(Number(data.paystackFeeCapPesewas ?? 0)));
    const paystackAlreadyChargesCustomer = data.paystackAlreadyChargesCustomer === true;
    const settlementDelayWorkingDays = Math.max(1, Math.round(Number(data.paystackSettlementDelayDays ?? 1)));
    const payoutThresholdGhs = Math.max(0, Number(data.paystackPayoutThresholdGhs ?? 0));
    const additionalHolidays: string[] = Array.isArray(data.paystackAdditionalHolidays)
      ? data.paystackAdditionalHolidays.map(String)
      : [];

    const principalPesewas = amountGhs > 0 ? toPesewas(amountGhs) : 0;
    const breakdown = computePaystackChargeBreakdown({
      principalPesewas,
      feePolicy,
      configuredFeeRatePercent,
      fixedFeePesewas: data.paystackFixedFeePesewas,
      feeCapPesewas: data.paystackFeeCapPesewas,
      paystackAlreadyChargesCustomer,
    });

    const estimatedProviderChargePesewas = breakdown.estimatedProviderFeePesewas;

    return NextResponse.json({
      schoolId,
      canModifyPolicy: caller.isApprover,
      policy: {
        feePolicy,
        configuredFeeRatePercent,
        paystackFixedFeePesewas,
        paystackFeeCapPesewas,
        paystackAlreadyChargesCustomer,
        settlementDelayWorkingDays,
        payoutThresholdGhs,
        additionalHolidays,
        enablePaystack: data.enablePaystack === true,
        enableAccountantMoMo: data.enableAccountantMoMo === true,
        paystackAutoSmsReceipt: data.paystackAutoSmsReceipt === true,
      },
      disclosure: {
        schoolFeePrincipalGhs: fromPesewas(breakdown.principalPesewas),
        parentProcessingChargeGhs: fromPesewas(breakdown.disclosedParentFeePesewas),
        estimatedProviderChargeGhs: fromPesewas(estimatedProviderChargePesewas),
        totalPayableByParentGhs: fromPesewas(breakdown.grossChargePesewas),
        studentAccountCreditGhs: fromPesewas(breakdown.studentCreditPesewas),
        expectedSchoolNetSettlementGhs: fromPesewas(breakdown.expectedSchoolNetPesewas),
        feePolicy,
        paystackAlreadyChargesCustomer,
      },
    });
  } catch (err: any) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: err?.message || 'Could not load Paystack policy.' }, { status: 400 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const schoolId = String(body?.schoolId || '').trim();
    const caller = await requireFinanceStaff(req, schoolId);

    if (!caller.isApprover) {
      return NextResponse.json(
        { error: 'Only the School Director or an authorised Administrator may change Paystack charge policy settings.' },
        { status: 403 },
      );
    }

    const db = getAdminDb();
    const settingsRef = db.collection('schoolSettings').doc(schoolId);
    const existingSnap = await settingsRef.get();
    const prev = existingSnap.exists ? (existingSnap.data() as Record<string, any>) : {};

    // PAY-F05: a field left out of the request keeps its stored value (a partial save must not silently reset the policy).
    const has = (k: string) => body?.[k] !== undefined && body?.[k] !== null;
    const nextPolicy: PaystackFeePolicy = (has('paystackFeePolicy') ? body.paystackFeePolicy : prev.paystackFeePolicy) === 'parent_borne' ? 'parent_borne' : 'school_borne';
    const nextRate = Number(has('paystackFeeRatePercent') ? body.paystackFeeRatePercent : (prev.paystackFeeRatePercent ?? 1.95));
    if (!Number.isFinite(nextRate) || nextRate < 0 || nextRate >= 15) {
      return NextResponse.json({ error: 'Paystack fee rate must be between 0% and 14.99%.' }, { status: 400 });
    }
    // PAY-F10: Validate, clamp, preserve omitted values, and audit fixed-fee & fee-cap settings
    const nextFixedFeePesewas = Math.round(
      Number(has('paystackFixedFeePesewas') ? body.paystackFixedFeePesewas : (prev.paystackFixedFeePesewas ?? 0)),
    );
    if (!Number.isFinite(nextFixedFeePesewas) || nextFixedFeePesewas < 0 || nextFixedFeePesewas > 50_000) {
      return NextResponse.json({ error: 'Paystack fixed fee must be between 0 and 50,000 pesewas (GH₵500.00).' }, { status: 400 });
    }
    const nextFeeCapPesewas = Math.round(
      Number(has('paystackFeeCapPesewas') ? body.paystackFeeCapPesewas : (prev.paystackFeeCapPesewas ?? 0)),
    );
    if (!Number.isFinite(nextFeeCapPesewas) || nextFeeCapPesewas < 0 || nextFeeCapPesewas > 5_000_000) {
      return NextResponse.json({ error: 'Paystack fee cap must be between 0 and 5,000,000 pesewas (GH₵50,000.00).' }, { status: 400 });
    }
    const nextAlreadyCharges = has('paystackAlreadyChargesCustomer') ? body.paystackAlreadyChargesCustomer === true : prev.paystackAlreadyChargesCustomer === true;
    const nextDelayDays = Math.max(1, Math.min(10, Math.round(Number(has('paystackSettlementDelayDays') ? body.paystackSettlementDelayDays : (prev.paystackSettlementDelayDays ?? 1)))));
    const nextThresholdGhs = Math.max(0, Number(has('paystackPayoutThresholdGhs') ? body.paystackPayoutThresholdGhs : (prev.paystackPayoutThresholdGhs ?? 0)));
    const nextAutoSms = typeof body?.paystackAutoSmsReceipt === 'boolean' ? body.paystackAutoSmsReceipt : undefined;
    const nextEnableAccountantMoMo =
      typeof body?.enableAccountantMoMo === 'boolean' ? body.enableAccountantMoMo : undefined;
    const nextHolidays = Array.isArray(body?.paystackAdditionalHolidays)
      ? body.paystackAdditionalHolidays.map((s: any) => String(s).trim()).filter((s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s))
      : undefined;

    const updatePayload: Record<string, any> = {
      schoolId,
      paystackFeePolicy: nextPolicy,
      paystackFeeRatePercent: nextRate,
      paystackFixedFeePesewas: nextFixedFeePesewas,
      paystackFeeCapPesewas: nextFeeCapPesewas,
      paystackAlreadyChargesCustomer: nextAlreadyCharges,
      paystackSettlementDelayDays: nextDelayDays,
      paystackPayoutThresholdGhs: nextThresholdGhs,
      paystackPolicyUpdatedAt: FieldValue.serverTimestamp(),
      paystackPolicyUpdatedByUid: caller.uid,
      paystackPolicyUpdatedByName: caller.name,
    };
    if (typeof nextAutoSms === 'boolean') updatePayload.paystackAutoSmsReceipt = nextAutoSms;
    if (typeof nextEnableAccountantMoMo === 'boolean') updatePayload.enableAccountantMoMo = nextEnableAccountantMoMo;
    if (nextHolidays !== undefined) updatePayload.paystackAdditionalHolidays = nextHolidays;

    const batch = db.batch();
    batch.set(settingsRef, updatePayload, { merge: true });

    const auditRef = db.collection('auditLogs').doc();
    batch.set(auditRef, {
      schoolId,
      action: 'PAYSTACK_CHARGE_POLICY_UPDATED',
      category: 'finance_settings',
      actorUid: caller.uid,
      actorName: caller.name,
      actorRole: caller.role,
      previous: {
        paystackFeePolicy: prev.paystackFeePolicy || 'school_borne',
        paystackFeeRatePercent: Number(prev.paystackFeeRatePercent ?? 1.95),
        paystackFixedFeePesewas: Number(prev.paystackFixedFeePesewas ?? 0),
        paystackFeeCapPesewas: Number(prev.paystackFeeCapPesewas ?? 0),
        paystackAlreadyChargesCustomer: prev.paystackAlreadyChargesCustomer === true,
        paystackSettlementDelayDays: Number(prev.paystackSettlementDelayDays ?? 1),
        paystackPayoutThresholdGhs: Number(prev.paystackPayoutThresholdGhs ?? 0),
        paystackAutoSmsReceipt: prev.paystackAutoSmsReceipt === true,
        enableAccountantMoMo: prev.enableAccountantMoMo === true,
      },
      next: {
        paystackFeePolicy: nextPolicy,
        paystackFeeRatePercent: nextRate,
        paystackFixedFeePesewas: nextFixedFeePesewas,
        paystackFeeCapPesewas: nextFeeCapPesewas,
        paystackAlreadyChargesCustomer: nextAlreadyCharges,
        paystackSettlementDelayDays: nextDelayDays,
        paystackPayoutThresholdGhs: nextThresholdGhs,
        paystackAutoSmsReceipt: nextAutoSms ?? (prev.paystackAutoSmsReceipt === true),
        enableAccountantMoMo: nextEnableAccountantMoMo ?? (prev.enableAccountantMoMo === true),
      },
      createdAt: FieldValue.serverTimestamp(),
    });

    await batch.commit();

    return NextResponse.json({
      ok: true,
      auditLogId: auditRef.id,
      policy: {
        paystackFeePolicy: nextPolicy,
        paystackFeeRatePercent: nextRate,
        paystackFixedFeePesewas: nextFixedFeePesewas,
        paystackFeeCapPesewas: nextFeeCapPesewas,
        paystackAlreadyChargesCustomer: nextAlreadyCharges,
        paystackSettlementDelayDays: nextDelayDays,
        paystackPayoutThresholdGhs: nextThresholdGhs,
        paystackAutoSmsReceipt: nextAutoSms ?? (prev.paystackAutoSmsReceipt === true),
        enableAccountantMoMo: nextEnableAccountantMoMo ?? (prev.enableAccountantMoMo === true),
      },
    });
  } catch (err: any) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: err?.message || 'Could not update Paystack policy.' }, { status: 400 });
  }
}
