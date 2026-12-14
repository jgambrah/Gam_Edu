/**
 * Tests for GET /api/finance/proforma-quote (read-only authoritative fee-schedule retrieval).
 * Verifies that schedules are read from `schoolSettings/{schoolId}/feeSchedules` (NOT top-level `feeSchedules`),
 * daily rates are read from `schoolSettings/{schoolId}/rates/{canteen,transport}`, non-approved schedules are
 * excluded from `schedules` while summarized for diagnostics, and finance auth / school isolation are enforced.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockState = vi.hoisted(() => ({
  authError: null as any,
  dbData: {} as Record<string, any>,
}));

vi.mock('@/lib/finance-guard', () => ({
  requireFinanceStaff: vi.fn(async () => {
    if (mockState.authError) throw mockState.authError;
    return { uid: 'acc-1', role: 'Accountant', schoolId: 'syn-sunnyside' };
  }),
}));

function makeSnap(docId: string, data: any) {
  return { id: docId, exists: data != null, data: () => data };
}

function makeQuerySnap(entries: Array<[string, any]>) {
  return { docs: entries.map(([id, data]) => makeSnap(id, data)) };
}

function makeFakeDb() {
  return {
    collection: (colName: string) => ({
      doc: (docId: string) => ({
        get: async () => makeSnap(docId, mockState.dbData[`${colName}/${docId}`] ?? null),
        collection: (subCol: string) => ({
          get: async () => {
            const prefix = `${colName}/${docId}/${subCol}/`;
            const matched = Object.entries(mockState.dbData)
              .filter(([k]) => k.startsWith(prefix))
              .map(([k, v]) => [k.slice(prefix.length), v] as [string, any]);
            return makeQuerySnap(matched);
          },
          doc: (subId: string) => ({
            get: async () => makeSnap(subId, mockState.dbData[`${colName}/${docId}/${subCol}/${subId}`] ?? null),
          }),
        }),
      }),
      where: (field: string, _op: string, val: any) => ({
        get: async () => {
          const prefix = `${colName}/`;
          const matched = Object.entries(mockState.dbData)
            .filter(([k, v]) => k.startsWith(prefix) && !k.slice(prefix.length).includes('/') && v?.[field] === val)
            .map(([k, v]) => [k.slice(prefix.length), v] as [string, any]);
          return makeQuerySnap(matched);
        },
      }),
    }),
  };
}

vi.mock('@/lib/firebaseAdmin', () => ({
  getAdminDb: () => makeFakeDb(),
}));

import { GET } from './route';
import { AuthError } from '@/lib/admin-guard';

describe('GET /api/finance/proforma-quote', () => {
  beforeEach(() => {
    mockState.authError = null;
    mockState.dbData = {
      'schools/syn-sunnyside': {
        name: 'Sunnyside Demo Academy',
        academicYear: '2026-2027',
        term: 'First Term',
        termStartDate: '2026-09-07',
        termEndDate: '2026-12-18',
        nextTermDate: '2027-01-11',
      },
      'schoolSettings/syn-sunnyside': {
        academicYear: '2026-2027',
        term: 'First Term',
        termStartDate: '2026-09-07',
        termEndDate: '2026-12-18',
        nextTermDate: '2027-01-11',
      },
      'schoolSettings/syn-sunnyside/rates/canteen': {
        pricingModel: 'Class-Based',
        dailyRate: 0,
        classRates: { HoPWXL6GmvsC7NeLPYQw: 7, nrSUXJy5s6TGOX51LuJ9: 8 },
      },
      'schoolSettings/syn-sunnyside/rates/transport': {
        dailyRate: 7,
      },
      'classes/HoPWXL6GmvsC7NeLPYQw': { schoolId: 'syn-sunnyside', name: 'KG 1', status: 'Active' },
      'classes/nrSUXJy5s6TGOX51LuJ9': { schoolId: 'syn-sunnyside', name: 'BS 1 (Class 1)', status: 'Active' },
      'classes/other-school-cls': { schoolId: 'other-school', name: 'Other Class', status: 'Active' },
      // Authoritative subcollection: schoolSettings/{schoolId}/feeSchedules
      'schoolSettings/syn-sunnyside/feeSchedules/t2-tuition': {
        schoolId: 'syn-sunnyside', feeType: 'Tuition Fee', label: 'Tuition Fees',
        academicYear: '2026-2027', term: 'Second Term', version: 1, compulsory: true,
        effectiveDate: '2027-01-11', defaultAmount: 450, classAmounts: { HoPWXL6GmvsC7NeLPYQw: 500 },
        status: 'Approved',
      },
      'schoolSettings/syn-sunnyside/feeSchedules/t2-exam-v2': {
        schoolId: 'syn-sunnyside', feeType: 'Examination Fees', label: 'Examination Fees',
        academicYear: '2026-2027', term: 'Second Term', version: 2, compulsory: true,
        effectiveDate: '2027-01-11', defaultAmount: 40, classAmounts: { HoPWXL6GmvsC7NeLPYQw: 30 },
        status: 'Approved',
      },
      'schoolSettings/syn-sunnyside/feeSchedules/t2-exam-v1-inactive': {
        schoolId: 'syn-sunnyside', feeType: 'Examination fees', label: 'Old Exam Fee',
        academicYear: '2026-2027', term: 'Second Term', version: 1, compulsory: true,
        effectiveDate: '2027-01-11', defaultAmount: 40, status: 'Inactive',
      },
      'schoolSettings/syn-sunnyside/feeSchedules/t3-draft': {
        schoolId: 'syn-sunnyside', feeType: 'Tuition Fee', label: 'Draft T3 Tuition',
        academicYear: '2026-2027', term: 'Third Term', version: 1, compulsory: true,
        defaultAmount: 999, status: 'Draft',
      },
      // Deliberately NO documents in top-level `feeSchedules/*` (mirrors real production Firestore!)
    };
  });

  it('retrieves Approved schedules from schoolSettings/{schoolId}/feeSchedules and daily rates from rates/{canteen,transport}', async () => {
    const res = await GET(new Request('http://localhost/api/finance/proforma-quote?schoolId=syn-sunnyside'));
    expect(res.status).toBe(200);
    const json = await res.json();

    expect(json.school.name).toBe('Sunnyside Demo Academy');
    expect(json.academicCalendar).toMatchObject({
      currentAcademicYear: '2026-2027',
      currentTerm: 'First Term',
      termStartDate: '2026-09-07',
      termEndDate: '2026-12-18',
      nextTermDate: '2027-01-11',
    });

    // Only Approved schedules returned (Draft & Inactive excluded!)
    expect(json.schedules.map((s: any) => s.id).sort()).toEqual(['t2-exam-v2', 't2-tuition']);
    expect(json.schedules.find((s: any) => s.id === 't2-tuition')?.effectiveFrom).toBe('2027-01-11');

    // Non-approved schedules summarized per period without leaking amounts
    expect(json.periodStatusSummary['2026-2027__Second Term']).toEqual({ draft: 0, pending: 0, inactive: 1, superseded: 0 });
    expect(json.periodStatusSummary['2026-2027__Third Term']).toEqual({ draft: 1, pending: 0, inactive: 0, superseded: 0 });
    expect(JSON.stringify(json.schedules)).not.toContain('999');

    // Daily canteen & transport rates from authoritative rates subcollection
    expect(json.dailyRatesConfig.customClassCanteenRates['HoPWXL6GmvsC7NeLPYQw']).toBe(7);
    expect(json.dailyRatesConfig.customClassCanteenRates['nrSUXJy5s6TGOX51LuJ9']).toBe(8);
    expect(json.dailyRatesConfig.transportDailyDefault).toBe(7);

    // School isolation on classes
    expect(json.classes.map((c: any) => c.id)).not.toContain('other-school-cls');
  });

  it('returns 403 when requireFinanceStaff rejects unauthorised role or cross-school access', async () => {
    mockState.authError = new AuthError('Forbidden', 403);
    const res = await GET(new Request('http://localhost/api/finance/proforma-quote?schoolId=syn-sunnyside'));
    expect(res.status).toBe(403);
  });
});
