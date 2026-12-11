/**
 * Read-only assessments of legacy records (BILL-17, BILL-27). Pure functions: counts and totals only — no names,
 * no record contents — so a report can be shared without disclosing any student's finances.
 */
import { buildIdentityIndex, resolveRecordOwner, type IdentityStudent } from './student-identity';

const bal = (r: any) => (Number(r?.billedAmount) || 0) - (Number(r?.amountPaid) || 0) - (Number(r?.waiverAmount) || 0);
const round = (n: number) => Math.round(n * 100) / 100;

export interface FinancialIdentityAssessment {
  schoolId: string;
  records: number;
  canonical: { count: number; outstanding: number };
  legacyUnique: { count: number; outstanding: number };   // attributable: a legacy number of exactly one student
  ambiguous: { count: number; outstanding: number };      // a number shared by two students, or conflicting ids
  unmatched: { count: number; outstanding: number };      // no student of the school carries the identifier
  studentsAffected: number;                               // students with at least one legacy-numbered record
}

/** Classifies a school's current (non-archived, non-pending-reversal) records by how they can be attributed. */
export function assessFinancialIdentity(schoolId: string, students: IdentityStudent[], records: any[]): FinancialIdentityAssessment {
  const index = buildIdentityIndex(students, schoolId);
  const out: FinancialIdentityAssessment = {
    schoolId, records: 0,
    canonical: { count: 0, outstanding: 0 }, legacyUnique: { count: 0, outstanding: 0 },
    ambiguous: { count: 0, outstanding: 0 }, unmatched: { count: 0, outstanding: 0 }, studentsAffected: 0,
  };
  const affected = new Set<string>();
  for (const r of records) {
    if (!r || r.schoolId !== schoolId || r.isArchived === true || r.status === 'Pending Reversal') continue;
    out.records++;
    const who = resolveRecordOwner(r, index);
    const slot = who.status === 'resolved' ? (who.via === 'canonical' ? out.canonical : out.legacyUnique)
      : who.status === 'ambiguous' ? out.ambiguous : out.unmatched;
    slot.count++; slot.outstanding += bal(r);
    if (who.status === 'resolved' && who.via === 'legacy') affected.add(who.owner);
  }
  for (const k of ['canonical', 'legacyUnique', 'ambiguous', 'unmatched'] as const) out[k].outstanding = round(out[k].outstanding);
  out.studentsAffected = affected.size;
  return out;
}

export interface AttendanceOwnershipAssessment {
  records: number;
  withSchoolId: number;
  legacyOwnedViaStudent: number;
  legacyOwnedViaClass: number;
  legacyConflicting: number;   // the student's and the class's schools differ: needs manual resolution
  legacyUnowned: number;       // neither student nor class known: only the super administrator may correct
  bySchool: Record<string, number>; // legacy records per verified owning school
}

/** Mirrors attendanceOwnedByMySchool() in firestore.rules (student first, then class). */
export function assessAttendanceOwnership(
  records: any[],
  studentSchool: Map<string, string>,
  classSchool: Map<string, string>,
): AttendanceOwnershipAssessment {
  const out: AttendanceOwnershipAssessment = { records: 0, withSchoolId: 0, legacyOwnedViaStudent: 0, legacyOwnedViaClass: 0, legacyConflicting: 0, legacyUnowned: 0, bySchool: {} };
  for (const r of records) {
    out.records++;
    if (typeof r?.schoolId === 'string' && r.schoolId) { out.withSchoolId++; continue; }
    const bySt = typeof r?.studentId === 'string' && r.studentId ? studentSchool.get(r.studentId) : undefined;
    const byCl = typeof r?.classId === 'string' && r.classId ? classSchool.get(r.classId) : undefined;
    if (bySt && byCl && bySt !== byCl) out.legacyConflicting++;
    const owner = bySt || byCl;
    if (!owner) { out.legacyUnowned++; continue; }
    if (bySt) out.legacyOwnedViaStudent++; else out.legacyOwnedViaClass++;
    out.bySchool[owner] = (out.bySchool[owner] || 0) + 1;
  }
  return out;
}
