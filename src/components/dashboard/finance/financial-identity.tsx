'use client';
/**
 * The school's financial identity index for the dashboard (BILL-17), built once from the students list the page
 * already has, plus the Firestore finder used to verify legacy numbers before money is moved.
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { buildIdentityIndex, recordsOfStudent, unresolvedRecordsFor, type IdentityIndex, type IdentityStudent } from '@/lib/student-identity';

const Ctx = createContext<IdentityIndex | null>(null);

export function FinancialIdentityProvider({ students, schoolId, children }: { students: IdentityStudent[] | null | undefined; schoolId: string | null | undefined; children: ReactNode }) {
  const index = useMemo(() => (students && students.length ? buildIdentityIndex(students, schoolId || null) : null), [students, schoolId]);
  return <Ctx.Provider value={index}>{children}</Ctx.Provider>;
}

/** The school index, or null outside the provider (callers then fall back to the student's own identifiers). */
export function useFinancialIdentity(): IdentityIndex | null {
  return useContext(Ctx);
}

/** One student's records: through the school index when available, else through the student's own identifiers. */
export function ownRecords<R extends { id?: string }>(student: IdentityStudent, records: R[], index: IdentityIndex | null, schoolId?: string | null): R[] {
  return recordsOfStudent(student, records, index || buildIdentityIndex([student], schoolId || null));
}
export function unresolvedFor<R extends { id?: string }>(student: IdentityStudent, records: R[], index: IdentityIndex | null): R[] {
  return index ? unresolvedRecordsFor(student, records, index) : [];
}

export { clientStudentFinder } from '@/lib/student-identity-firestore';
