/** BILL-17 / BILL-27 read-only assessments (synthetic data only). */
import { describe, it, expect } from 'vitest';
import { assessAttendanceOwnership, assessFinancialIdentity } from '@/lib/legacy-record-assessment';

describe('assessFinancialIdentity', () => {
  const students = [
    { id: 'u1', uid: 'u1', schoolId: 's1', admissionNumber: 'ADM-1' },
    { id: 'u2', uid: 'u2', schoolId: 's1', admissionNumber: 'DUP' },
    { id: 'u3', uid: 'u3', schoolId: 's1', admissionNumber: 'DUP' },
  ];
  const r = (studentId: string, billedAmount: number, extra: any = {}) => ({ schoolId: 's1', studentId, billedAmount, amountPaid: 0, waiverAmount: 0, status: 'Unpaid', ...extra });
  it('counts and totals each category; archived and other-school records are left out', () => {
    const a = assessFinancialIdentity('s1', students, [
      r('u1', 1292), r('ADM-1', 12), r('DUP', 80), r('GHOST', 40), r('u2', 100, { amountPaid: 30 }),
      r('u1', 999, { isArchived: true }), r('u1', 5, { schoolId: 's2' }), r('u1', 7, { status: 'Pending Reversal' }),
    ]);
    expect(a).toEqual({
      schoolId: 's1', records: 5,
      canonical: { count: 2, outstanding: 1362 }, legacyUnique: { count: 1, outstanding: 12 },
      ambiguous: { count: 1, outstanding: 80 }, unmatched: { count: 1, outstanding: 40 }, studentsAffected: 1,
    });
  });
});

describe('assessAttendanceOwnership', () => {
  it('mirrors the rules: student first, then class; unknown and conflicting records are reported', () => {
    const a = assessAttendanceOwnership(
      [
        { schoolId: 's1', studentId: 'u1' },
        { studentId: 'u1', classId: 'c1' },
        { studentId: '', classId: 'c1' },
        { studentId: 'u9', classId: 'c9' },
        { studentId: 'u1', classId: 'c2' },
      ],
      new Map([['u1', 's1']]),
      new Map([['c1', 's1'], ['c2', 's2']]),
    );
    expect(a).toEqual({ records: 5, withSchoolId: 1, legacyOwnedViaStudent: 2, legacyOwnedViaClass: 1, legacyConflicting: 1, legacyUnowned: 1, bySchool: { s1: 3 } });
  });
});
