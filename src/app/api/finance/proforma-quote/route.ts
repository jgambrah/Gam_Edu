import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { AuthError } from '@/lib/admin-guard';
import { requireFinanceStaff } from '@/lib/finance-guard';
import type {
  ProformaAcademicCalendar,
  ProformaPeriodStatusCounts,
  ProformaScheduleEntry,
  ProformaSchoolInfo,
} from '@/lib/proforma-fee-quote';

function toIsoDate(v: unknown): string | null {
  if (!v) return null;
  if (typeof v === 'string') {
    const s = v.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const parsed = Date.parse(s);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString().slice(0, 10);
    return null;
  }
  if (typeof (v as any)?.toDate === 'function') {
    const d = (v as any).toDate();
    if (d instanceof Date && !Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  return null;
}

/**
 * Strictly READ-ONLY Server API for Prospective Parent Fee Quotation (PQ-06 & PQ-08).
 *
 * Enforces:
 *  - Verified Firebase ID token (401)
 *  - Authorised Accountant / Director / Administrator / SuperAdmin role (403 for Teacher, Parent, Student, etc.)
 *  - Strict school isolation (403 if caller does not belong to `schoolId`)
 *  - Reads from the SAME authoritative `schoolSettings/{schoolId}/feeSchedules` subcollection and
 *    `schoolSettings/{schoolId}/rates/{canteen,transport}` subcollection used by normal student billing
 *  - Returns ONLY `status === 'Approved'` fee schedules (plus non-sensitive status counts per period for diagnostics)
 *  - ZERO database writes (absolute non-posting invariant)
 */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const schoolId = String(url.searchParams.get('schoolId') || '').trim();
    await requireFinanceStaff(req, schoolId);
    const db = getAdminDb();

    const settingsRef = db.collection('schoolSettings').doc(schoolId);
    const [settingsSnap, schoolSnap, classSnap, schedSnap, canteenRateSnap, transportRateSnap] = await Promise.all([
      settingsRef.get(),
      db.collection('schools').doc(schoolId).get(),
      db.collection('classes').where('schoolId', '==', schoolId).get(),
      settingsRef.collection('feeSchedules').get(),
      settingsRef.collection('rates').doc('canteen').get(),
      settingsRef.collection('rates').doc('transport').get(),
    ]);

    const st = settingsSnap.exists ? (settingsSnap.data() as Record<string, any>) : {};
    const sch = schoolSnap.exists ? (schoolSnap.data() as Record<string, any>) : {};

    const school: ProformaSchoolInfo = {
      name: String(st.name || st.schoolName || sch.name || sch.schoolName || 'School'),
      address: st.address || sch.address || '',
      phone: st.phone || sch.phone || '',
      email: st.email || sch.email || '',
      motto: st.motto || sch.motto || '',
      logoUrl: st.logoUrl || sch.logoUrl || '',
      primaryColor: st.brandColor || st.primaryColor || sch.brandColor || sch.primaryColor || '',
      secondaryColor: st.secondaryColor || sch.secondaryColor || '',
      billingContactLabel: st.billingContactLabel || st.billingContactDesignation || sch.billingContactLabel || '',
      billingContactPhone: st.billingContactPhone || sch.billingContactPhone || sch.accountsContact || '',
      billingContactEmail: st.billingContactEmail || sch.billingContactEmail || '',
      billingOfficeHours: st.billingOfficeHours || sch.billingOfficeHours || '',
      paymentInstructions: st.paymentInstructions || st.termBillPaymentInfo || st.billPaymentInstructions || sch.billPaymentInstructions || '',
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

    // Only Approved schedules are ever exposed to quotation generation.
    // Non-approved schedules are counted per period (no amounts/details exposed) so the UI can give accurate diagnostics.
    const schedules: ProformaScheduleEntry[] = [];
    const periodStatusSummary: Record<string, ProformaPeriodStatusCounts> = {};

    for (const d of schedSnap.docs) {
      const raw = d.data() as Record<string, any>;
      // Defensive school isolation guard (subcollection is already scoped to schoolId)
      if (raw.schoolId && String(raw.schoolId) !== schoolId) continue;

      const yr = String(raw.academicYear || '').trim();
      const tm = String(raw.term || '').trim();
      const periodKey = `${yr}__${tm}`;
      const status = String(raw.status || '').trim();

      if (status === 'Approved') {
        const effectiveFrom = toIsoDate(raw.effectiveFrom) ?? toIsoDate(raw.effectiveDate);
        const effectiveTo = toIsoDate(raw.effectiveTo);
        const dueDate = toIsoDate(raw.dueDate) ?? toIsoDate(raw.paymentDueDate);
        schedules.push({
          ...(raw as any),
          id: d.id,
          schoolId,
          academicYear: yr,
          term: tm,
          status: 'Approved',
          ...(effectiveFrom ? { effectiveFrom, effectiveDate: effectiveFrom } : {}),
          ...(effectiveTo ? { effectiveTo } : {}),
          ...(dueDate ? { dueDate } : {}),
        });
      } else {
        if (!periodStatusSummary[periodKey]) {
          periodStatusSummary[periodKey] = { draft: 0, pending: 0, inactive: 0, superseded: 0 };
        }
        const normStatus = status.toLowerCase();
        if (normStatus === 'draft') periodStatusSummary[periodKey].draft += 1;
        else if (normStatus === 'pending' || normStatus === 'pending approval' || normStatus === 'submitted') {
          periodStatusSummary[periodKey].pending += 1;
        } else if (normStatus === 'superseded') periodStatusSummary[periodKey].superseded += 1;
        else periodStatusSummary[periodKey].inactive += 1;
      }
    }

    // Authoritative academic calendar metadata (used to derive target term start dates & optional due date)
    const academicYear = String(st.academicYear || sch.academicYear || '2026-2027');
    const term = String(st.term || sch.term || 'First Term');
    const academicCalendar: ProformaAcademicCalendar = {
      currentAcademicYear: academicYear,
      currentTerm: term,
      termStartDate: toIsoDate(st.termStartDate) ?? toIsoDate(sch.termStartDate),
      termEndDate: toIsoDate(st.termEndDate) ?? toIsoDate(sch.termEndDate),
      nextTermDate: toIsoDate(st.nextTermDate) ?? toIsoDate(st.nextTermStartDate) ?? toIsoDate(sch.nextTermDate) ?? toIsoDate(sch.nextTermStartDate),
      paymentDueDate: toIsoDate(st.feeDueDate) ?? toIsoDate(st.paymentDueDate) ?? toIsoDate(sch.feeDueDate) ?? toIsoDate(sch.paymentDueDate),
    };

    // Extract daily service rates from authoritative `schoolSettings/{schoolId}/rates/{canteen,transport}`
    // with fallback to root `schoolSettings/{schoolId}` fields for backward compatibility.
    const canteenDoc = canteenRateSnap.exists ? (canteenRateSnap.data() as Record<string, any>) : {};
    const transportDoc = transportRateSnap.exists ? (transportRateSnap.data() as Record<string, any>) : {};

    const canteenDailyDefault = Number(
      canteenDoc.dailyRate ?? st.defaultDailyCanteenFee ?? st.canteenDailyRate ?? 0,
    );
    const transportDailyDefault = Number(
      transportDoc.dailyRate ?? st.defaultDailyTransportFee ?? st.defaultTransportFee ?? 0,
    );
    const customClassCanteenRates: Record<string, number> = {};
    if (st.customClassRates && typeof st.customClassRates === 'object') {
      for (const [k, v] of Object.entries(st.customClassRates as Record<string, any>)) {
        const daily = Number((v as any)?.daily ?? (v as any)?.dailyRate ?? 0);
        if (Number.isFinite(daily) && daily > 0) customClassCanteenRates[k] = daily;
      }
    }
    if (canteenDoc.classRates && typeof canteenDoc.classRates === 'object') {
      for (const [k, v] of Object.entries(canteenDoc.classRates as Record<string, any>)) {
        const daily = Number(v ?? 0);
        if (Number.isFinite(daily) && daily > 0) customClassCanteenRates[k] = daily;
      }
    }

    return NextResponse.json({
      schoolId,
      academicYear,
      term,
      academicCalendar,
      school,
      classes,
      schedules,
      periodStatusSummary,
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
