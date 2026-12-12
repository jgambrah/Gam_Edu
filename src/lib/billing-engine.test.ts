import { describe, it, expect } from 'vitest';
import { makeTermStamp } from './term';
import {
  buildBillingKey,
  detectDuplicateBilling,
  deterministicBillDocId,
  MAX_FIRESTORE_BATCH_WRITES,
  planWriteChunks,
  resolveAuthoritativeClassId,
  resolveScheduledFeeAmount,
  type FeeScheduleEntry,
} from './billing-engine';

const T2 = makeTermStamp('2025-2026', 'Second Term')!;

describe('Workstream B Stage B1 — Shared Billing Identity & Duplicate Detection', () => {
  it('detects duplicates across BOTH legacy random-ID records and new deterministic billingKey records', () => {
    const existing = [
      { id: 'rand_legacy_999', schoolId: 's1', studentId: 'stu-1', academicYear: '2025-2026', term: 'Second Term', type: 'Tuition Fee', billedAmount: 450, status: 'Unpaid' },
      {
        id: deterministicBillDocId('s1', buildBillingKey({ termId: T2.termId, feeType: 'Exam Fee', studentUid: 'stu-2' })),
        schoolId: 's1',
        studentId: 'stu-2',
        termId: T2.termId,
        type: 'Exam Fee',
        billedAmount: 80,
        status: 'Unpaid',
        billingKey: buildBillingKey({ termId: T2.termId, feeType: 'Exam Fee', studentUid: 'stu-2' }),
      },
      // Reversed bill must NOT block legitimate re-billing
      { id: 'rev-1', schoolId: 's1', studentId: 'stu-3', termId: T2.termId, type: 'Tuition Fee', billedAmount: 450, status: 'Reversed' },
      // Cross-school bill must NEVER block s1
      { id: 'other-school', schoolId: 's2', studentId: 'stu-3', termId: T2.termId, type: 'Tuition Fee', billedAmount: 450, status: 'Unpaid' },
    ];

    // Legacy random-ID caught
    const d1 = detectDuplicateBilling({ existingRecords: existing, schoolId: 's1', studentKeys: ['stu-1'], term: T2, feeType: 'Tuition Fee' });
    expect(d1.isDuplicate).toBe(true);
    expect(d1.reason).toBe('legacy_random_id_match');
    expect(d1.existingRecordId).toBe('rand_legacy_999');

    // Deterministic billingKey caught
    const d2 = detectDuplicateBilling({ existingRecords: existing, schoolId: 's1', studentKeys: ['stu-2'], term: T2, feeType: 'Exam Fee' });
    expect(d2.isDuplicate).toBe(true);
    expect(d2.reason).toBe('deterministic_billing_key');

    // Section 5D: Full-term + instalment overlap on stu-1 is blocked
    const overlap = detectDuplicateBilling({ existingRecords: existing, schoolId: 's1', studentKeys: ['stu-1'], term: T2, feeType: 'Tuition Fee', occurrenceKey: 'instalment-2' });
    expect(overlap.isDuplicate).toBe(true);
    expect(overlap.reason).toBe('full_term_instalment_overlap');

    // Legitimate distinct instalments (instalment-1 -> instalment-2 with no full-term charge) are permitted
    const inst = detectDuplicateBilling({
      existingRecords: [
        { id: 'inst1', schoolId: 's1', studentId: 'stu-4', academicYear: '2026-2027', term: 'Second Term', type: 'Tuition Fee', occurrenceKey: 'instalment_1', billedAmount: 200, status: 'Unpaid' },
      ],
      schoolId: 's1',
      studentKeys: ['stu-4'],
      term: T2,
      feeType: 'Tuition Fee',
      occurrenceKey: 'instalment-2',
    });
    expect(inst.isDuplicate).toBe(false);

    // Reversed & cross-school records do NOT falsely flag stu-3
    const d3 = detectDuplicateBilling({ existingRecords: existing, schoolId: 's1', studentKeys: ['stu-3'], term: T2, feeType: 'Tuition Fee' });
    expect(d3.isDuplicate).toBe(false);
  });

  it('rejects corrupted classId "all" and validates against school classes', () => {
    const validClasses = new Set(['c1', 'c2']);
    expect(resolveAuthoritativeClassId('all', validClasses).valid).toBe(false);
    expect(resolveAuthoritativeClassId('', validClasses).valid).toBe(false);
    expect(resolveAuthoritativeClassId('unknown', validClasses).valid).toBe(false);
    expect(resolveAuthoritativeClassId('c1', validClasses)).toEqual({ classId: 'c1', valid: true });
  });

  it('resolves approved fee schedules, applies concessions safely, flags conflicts, and never treats sponsorship as an automatic waiver', () => {
    const schedule: FeeScheduleEntry = {
      id: 'sch-tuition-t2',
      schoolId: 's1',
      feeType: 'Tuition Fee',
      label: 'Second Term Tuition',
      academicYear: '2025-2026',
      term: 'Second Term',
      termId: T2.termId,
      version: 1,
      status: 'Approved',
      compulsory: true,
      defaultAmount: 400,
      sectionAmounts: { Primary: 450, JHS: 550 },
      categoryAmounts: { Boarding: 900 },
      classAmounts: { b4: 475 },
    };

    // Class-specific overrides section & default; sponsorship does NOT waive fee
    const sponsored = resolveScheduledFeeAmount({
      schedule,
      student: { classId: 'b4', section: 'Primary', isSponsored: true },
    });
    expect(sponsored.grossAmount).toBe(475);
    expect(sponsored.discountAmount).toBe(0);
    expect(sponsored.netAmount).toBe(475);
    expect(sponsored.exempt).toBe(false);
    expect(sponsored.needsReview).toBe(false);

    // Approved 25% discount
    const disc = resolveScheduledFeeAmount({
      schedule,
      student: { classId: 'b4' },
      concessions: [{ id: 'c1', status: 'Approved', feeType: 'Tuition Fee', kind: 'percent_discount', value: 25 }],
    });
    expect(disc.netAmount).toBe(356.25);
    expect(disc.discountAmount).toBe(118.75);

    // Overlapping concessions flagged for review rather than silently overbilling
    const conflict = resolveScheduledFeeAmount({
      schedule,
      student: { classId: 'b4' },
      concessions: [
        { id: 'c1', status: 'Approved', feeType: 'Tuition Fee', kind: 'percent_discount', value: 10 },
        { id: 'c2', status: 'Approved', feeType: '*', kind: 'fixed_discount', value: 50 },
      ],
    });
    expect(conflict.needsReview).toBe(true);
  });

  it('plans Firestore write chunks strictly within the 500-write ceiling for 205, 500, 550, 1000, and 5000 workloads', () => {
    for (const totalCharges of [205 * 2, 500, 550, 1000 * 2, 5000]) {
      const items = Array.from({ length: totalCharges }, (_, i) => i);
      const chunks = planWriteChunks(items, 2, 2);
      expect(chunks.reduce((sum, c) => sum + c.length, 0)).toBe(totalCharges);
      for (const c of chunks) {
        expect(c.length * 2 + 2).toBeLessThanOrEqual(MAX_FIRESTORE_BATCH_WRITES);
      }
    }
  });
});
