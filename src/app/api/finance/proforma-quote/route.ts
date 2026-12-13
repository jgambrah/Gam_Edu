import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { AuthError } from '@/lib/admin-guard';
import { requireFinanceStaff } from '@/lib/finance-guard';
import type { ProformaScheduleEntry, ProformaSchoolInfo } from '@/lib/proforma-fee-quote';

/**
 * Strictly READ-ONLY Server API for Prospective Parent Fee Quotation (PQ-06 & PQ-08).
 *
 * Enforces:
 *  - Verified Firebase ID token (401)
 *  - Authorised Accountant / Director / Administrator / SuperAdmin role (403 for Teacher, Parent, Student, etc.)
 *  - Strict school isolation (403 if caller does not belong to `schoolId`)
 *  - Returns ONLY `status === 'Approved'` fee schedules and active/labelled class metadata
 *  - ZERO database writes (absolute non-posting invariant)
 */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const schoolId = String(url.searchParams.get('schoolId') || '').trim();
    await requireFinanceStaff(req, schoolId);
    const db = getAdminDb();

    const [settingsSnap, classSnap, schedSnap] = await Promise.all([
      db.collection('schoolSettings').doc(schoolId).get(),
      db.collection('classes').where('schoolId', '==', schoolId).get(),
      db.collection('feeSchedules').where('schoolId', '==', schoolId).get(),
    ]);

    const st = settingsSnap.exists ? (settingsSnap.data() as Record<string, any>) : {};

    const school: ProformaSchoolInfo = {
      name: String(st.name || st.schoolName || 'School'),
      address: st.address || '',
      phone: st.phone || '',
      email: st.email || '',
      motto: st.motto || '',
      billingContactLabel: st.billingContactLabel || st.billingContactDesignation || '',
      billingContactPhone: st.billingContactPhone || '',
      billingContactEmail: st.billingContactEmail || '',
      billingOfficeHours: st.billingOfficeHours || '',
      paymentInstructions: st.paymentInstructions || st.termBillPaymentInfo || '',
      quotationValidityDays:
        typeof st.quotationValidityDays === 'number' && st.quotationValidityDays > 0 ? st.quotationValidityDays : null,
    };

    const classes = classSnap.docs
      .map((d) => {
        const data = d.data() as Record<string, any>;
        return {
          id: d.id,
          name: String(data.name || d.id),
          status: String(data.status || 'Active'),
          section: String(data.section || data.department || ''),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    // Only Approved schedules are ever exposed to quotation generation
    const schedules: ProformaScheduleEntry[] = schedSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as any) }))
      .filter((s) => s.status === 'Approved');

    // Extract daily service rates from school settings (Canteen / Transport) for Section D
    const canteenDailyDefault = Number(st.defaultDailyCanteenFee ?? st.canteenDailyRate ?? 0);
    const transportDailyDefault = Number(st.defaultDailyTransportFee ?? st.defaultTransportFee ?? 0);
    const customClassCanteenRates: Record<string, number> = {};
    if (st.customClassRates && typeof st.customClassRates === 'object') {
      for (const [k, v] of Object.entries(st.customClassRates as Record<string, any>)) {
        const daily = Number((v as any)?.daily ?? (v as any)?.dailyRate ?? 0);
        if (Number.isFinite(daily) && daily > 0) customClassCanteenRates[k] = daily;
      }
    }

    return NextResponse.json({
      schoolId,
      academicYear: String(st.academicYear || '2026-2027'),
      term: String(st.term || 'First Term'),
      school,
      classes,
      schedules,
      dailyRatesConfig: {
        canteenDailyDefault: Number.isFinite(canteenDailyDefault) && canteenDailyDefault > 0 ? canteenDailyDefault : 0,
        transportDailyDefault:
          Number.isFinite(transportDailyDefault) && transportDailyDefault > 0 ? transportDailyDefault : 0,
        customClassCanteenRates,
      },
    });
  } catch (err: any) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: err?.message || 'Could not load proforma fee schedule data.' }, { status: 400 });
  }
}
