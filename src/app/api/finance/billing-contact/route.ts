import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { requireSchoolAdmin, AuthError } from '@/lib/admin-guard';

/**
 * Server-side endpoint for updating school-specific Accounts & Billing Contact and Term Bill
 * payment instructions on `schoolSettings/{schoolId}`.
 *
 * Enforces Administrator / Director authorisation and strict tenant isolation beyond the UI,
 * preserves all unrelated `schoolSettings` fields via `{ merge: true }`, never reads or exposes
 * personal staff profile contacts, and writes an authoritative server-side `auditLogs` entry.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const schoolId = typeof body?.schoolId === 'string' ? body.schoolId.trim() : '';
    if (!schoolId) {
      return NextResponse.json({ error: 'schoolId is required.' }, { status: 400 });
    }

    const admin = await requireSchoolAdmin(req, schoolId);

    const clean = (v: unknown, max = 300) =>
      typeof v === 'string' ? v.trim().slice(0, max) : '';

    const billingContactPhone = clean(body.billingContactPhone, 80);
    const billingContactEmail = clean(body.billingContactEmail, 120);
    const billingContactDesignation = clean(body.billingContactDesignation, 80) || 'Accounts Office';
    const billingContactHours = clean(body.billingContactHours, 120);
    const billPaymentInstructions = clean(body.billPaymentInstructions, 1000);
    const billNotes = clean(body.billNotes, 500);
    const showBillingAppreciation = body.showBillingAppreciation !== false;
    const billingAppreciationMessage = clean(body.billingAppreciationMessage, 240);

    const db = getAdminDb();
    await db.collection('schoolSettings').doc(schoolId).set(
      {
        schoolId,
        billingContactPhone,
        // Keep legacy `accountsContact` aligned for backward compatibility
        accountsContact: billingContactPhone,
        billingContactEmail,
        billingContactDesignation,
        billingContactHours,
        billPaymentInstructions,
        billNotes,
        showBillingAppreciation,
        billingAppreciationMessage,
        billingContactUpdatedAt: FieldValue.serverTimestamp(),
        billingContactUpdatedBy: admin.uid,
      },
      { merge: true },
    );

    await db.collection('auditLogs').add({
      schoolId,
      userId: admin.uid,
      userName: admin.name || admin.uid,
      action: 'UPDATE_BILLING_CONTACT_SETTINGS',
      details: `Updated Term Bill payment & billing enquiries contact (${billingContactDesignation}).`,
      timestamp: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({ ok: true });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[api/finance/billing-contact] failed:', error?.code || error?.message);
    return NextResponse.json({ error: 'Failed to update billing contact settings.' }, { status: 500 });
  }
}
