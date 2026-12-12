import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { requireSchoolAdmin, AuthError } from '@/lib/admin-guard';

/**
 * Server-side endpoint for updating school-specific Accounts & Billing Contact and Term Bill
 * payment instructions on `schoolSettings/{schoolId}`.
 *
 * This is the ONLY pathway for these fields: firestore.rules refuses them from every client (audit AUD-FIN-07).
 * It enforces Administrator / Director authorisation and tenant isolation, preserves all unrelated
 * `schoolSettings` fields via `{ merge: true }`, never reads or exposes personal staff profile contacts, and
 * writes the settings change and its `auditLogs` entry in ONE batch, so a change is never left unaudited.
 */
const MAX_BODY_BYTES = 16 * 1024;

export async function POST(req: Request) {
  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Request too large.' }, { status: 413 });
    }
    let body: any;
    try { body = JSON.parse(raw); } catch { body = null; }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
    }
    const schoolId = typeof body.schoolId === 'string' ? body.schoolId.trim() : '';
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
    const settingsRef = db.collection('schoolSettings').doc(schoolId);
    const before = await settingsRef.get();
    const prev: any = before.exists ? before.data() : {};

    const next = {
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
    };
    const changedFields = Object.keys(next).filter(k => (prev?.[k] ?? '') !== (next as any)[k]);

    const batch = db.batch();
    batch.set(
      settingsRef,
      {
        schoolId,
        ...next,
        billingContactUpdatedAt: FieldValue.serverTimestamp(),
        billingContactUpdatedBy: admin.uid,
      },
      { merge: true },
    );
    batch.set(db.collection('auditLogs').doc(), {
      schoolId,
      userId: admin.uid,
      userName: admin.name || admin.uid,
      action: 'UPDATE_BILLING_CONTACT_SETTINGS',
      details: `Updated Term Bill payment & billing enquiries contact (${billingContactDesignation}).`,
      changedFields,
      timestamp: FieldValue.serverTimestamp(),
    });
    await batch.commit();

    return NextResponse.json({ ok: true, changedFields });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[api/finance/billing-contact] failed:', error?.code || error?.message);
    return NextResponse.json({ error: 'Failed to update billing contact settings.' }, { status: 500 });
  }
}
