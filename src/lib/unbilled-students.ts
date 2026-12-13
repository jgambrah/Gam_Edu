/**
 * Pure, deterministic "Students Not Billed This Term" evaluator (Section 10 / 18.3).
 *
 * Preserves the existing Sunnyside Academy revenue-protection control while ensuring:
 *  - Active eligible students without a current-term Tuition bill are flagged.
 *  - Newly admitted students without an Admission Fee bill are flagged.
 *  - Students whose only Tuition bill was reversed/voided are flagged (since termBilling excludes inactive bills).
 *  - Students with only historical-term Tuition bills are flagged for the current term.
 *  - Withdrawn / inactive / archived students are excluded.
 *  - Students with approved full Tuition exemptions are distinguished from genuine omissions.
 *  - Students with partial concessions (billed > 0) are counted as billed (not flagged).
 */
import type { TermStamp } from './term';

export interface FlaggedUnbilledStudent {
  id: string;
  name: string;
  classId: string;
  studentId: string;
  isNew: boolean;
  noTuition: boolean;
  noAdmission: boolean;
  otherFees: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export const isActiveEnrolledStudent = (s: any): boolean =>
  Boolean(s && s.isArchived !== true && (s.enrollmentStatus === 'Active' || !s.enrollmentStatus));

function toMs(v: any): number {
  if (!v) return 0;
  if (typeof v?.toMillis === 'function') return v.toMillis();
  if (typeof v?.seconds === 'number') return v.seconds * 1000;
  if (typeof v?._seconds === 'number') return v._seconds * 1000;
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? t : 0;
}

/**
 * Determine whether an approved concession/arrangement grants a full Tuition exemption.
 */
export function isApprovedFullTuitionExemption(arr: any): boolean {
  if (!arr) return false;
  const active = arr.status === 'Approved' || arr.isActive === true;
  if (!active) return false;
  const isFullExempt =
    arr.exempt === true ||
    arr.kind === 'exempt' ||
    Number(arr.discountPercent) >= 100 ||
    (arr.kind === 'percent_discount' && Number(arr.value) >= 100);
  if (!isFullExempt) return false;
  const ft = String(arr.feeType || '*').trim().toLowerCase();
  return ft === '*' || ft === 'all' || ft.includes('tuition') || ft.includes('school fee');
}

export function evaluateUnbilledStudents(params: {
  rosterStudents: Record<string, any>;
  termFeesForCurrentTerm: Record<string, { t?: number; a?: number; o?: number }>;
  currentTerm: TermStamp;
  termStartDate?: any;
  approvedTuitionExemptKeys?: Set<string>;
  nowMs?: number;
}): FlaggedUnbilledStudent[] {
  const {
    rosterStudents,
    termFeesForCurrentTerm,
    termStartDate,
    approvedTuitionExemptKeys = new Set<string>(),
    nowMs = Date.now(),
  } = params;

  const termStartMs = toMs(termStartDate);
  const newSince = termStartMs || nowMs - 120 * DAY_MS;

  const out: FlaggedUnbilledStudent[] = [];
  Object.entries(rosterStudents || {}).forEach(([id, s]) => {
    if (!isActiveEnrolledStudent(s)) return;
    const keys = Array.from(
      new Set([id, s.uid, s.studentId, s.admissionNo, s.admissionNumber].filter(Boolean).map(String)),
    );
    let t = 0;
    let a = 0;
    let o = 0;
    keys.forEach(k => {
      const f = termFeesForCurrentTerm?.[k];
      if (f) {
        t += Number(f.t) || 0;
        a += Number(f.a) || 0;
        o += Number(f.o) || 0;
      }
    });

    const isTuitionExempt =
      s.tuitionExempt === true ||
      s.isFeeExempt === true ||
      keys.some(k => approvedTuitionExemptKeys.has(k));

    const joinedMs = toMs(s.admissionDate) || toMs(s.enrollmentDate) || toMs(s.createdAt);
    const isNew = s.isImported !== true && joinedMs > 0 && joinedMs >= newSince;
    const noTuition = !isTuitionExempt && t <= 0;
    const noAdmission = isNew && a <= 0;
    if (!noTuition && !noAdmission) return;

    out.push({
      id,
      name: `${s.firstName || ''} ${s.lastName || ''}`.trim() || 'Unnamed pupil',
      classId: s.classId || '',
      studentId: s.studentId || s.admissionNo || '',
      isNew,
      noTuition,
      noAdmission,
      otherFees: o,
    });
  });

  out.sort((x, y) => x.classId.localeCompare(y.classId) || x.name.localeCompare(y.name));
  return out;
}
