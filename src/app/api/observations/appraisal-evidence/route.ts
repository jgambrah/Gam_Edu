import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import {
  authenticateObservationCaller,
  OBSERVATIONS_COLLECTION,
} from '@/lib/observations/server';
import { summarizeObservationEvidenceForAppraisal } from '@/lib/observations/scoring';
import type { ClassroomObservation } from '@/lib/observations/types';

/**
 * Read-only Classroom Observation Evidence summary for Teacher Appraisal integration.
 *  - Deduplicates observations.
 *  - Excludes drafts and quick walkthroughs.
 *  - Strictly school-scoped (management or the observed teacher themselves).
 */
export async function GET(req: Request) {
  const authRes = await authenticateObservationCaller(req);
  if (!authRes.ok) {
    return NextResponse.json({ error: authRes.error }, { status: authRes.status });
  }
  const { caller } = authRes;
  const { searchParams } = new URL(req.url);
  const teacherId = (searchParams.get('teacherId') || '').trim();
  const academicYear = (searchParams.get('academicYear') || '').trim();
  const term = (searchParams.get('term') || '').trim();

  if (!teacherId) {
    return NextResponse.json({ error: 'teacherId is required.' }, { status: 400 });
  }
  if (!caller.isManagementObserver && caller.uid !== teacherId) {
    return NextResponse.json({ error: 'Access denied.' }, { status: 403 });
  }

  const db = getAdminDb();
  const snap = await db
    .collection(OBSERVATIONS_COLLECTION)
    .where('schoolId', '==', caller.schoolId)
    .where('teacherId', '==', teacherId)
    .get();

  let list: ClassroomObservation[] = snap.docs.map(
    (d) => ({ id: d.id, ...(d.data() as any) }) as ClassroomObservation
  );
  if (academicYear) list = list.filter((o) => o.academicYear === academicYear);
  if (term) list = list.filter((o) => o.term === term);

  const summary = summarizeObservationEvidenceForAppraisal(list);
  return NextResponse.json({ ok: true, summary });
}
