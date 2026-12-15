import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '@/lib/firebaseAdmin';
import { TEACHING_ROLES } from '@/lib/staff-roles';
import {
  DEPARTMENT_HEAD_ROLES,
  DEPUTY_COORDINATOR_ROLES,
  PRINCIPAL_HEAD_ROLES,
  readBoundedJson,
  SCHOOL_WIDE_ADMIN_ROLES,
  SUPERVISION_ASSIGNMENTS_COLLECTION,
  supervisionAssignmentDocId,
  type SupervisionAssignment,
} from '@/lib/observations/server';

/**
 * Director-managed academic supervision configuration (TOBS-17, audit TOBS-22).
 *
 * Only a Director / Administrator of the school may read or change it. Each staff member has one record in the
 * server-only collection `observationSupervisionAssignments` (no Firestore rule matches it, so clients can neither
 * read nor write it): their academic department, explicit school-wide supervision (Principal / Head / Deputy /
 * Academic Coordinator only), assigned teachers, assigned departments, and the independent Lesson Plan reviewer
 * flag. Every change is audit-logged with the before and after values.
 */

const TEACHING_ROLE_SET = new Set<string>(TEACHING_ROLES);
const ELEVATABLE_ROLES = new Set<string>([...PRINCIPAL_HEAD_ROLES, ...DEPUTY_COORDINATOR_ROLES]);
const SUPERVISOR_ROLES = new Set<string>([
  ...SCHOOL_WIDE_ADMIN_ROLES,
  ...PRINCIPAL_HEAD_ROLES,
  ...DEPUTY_COORDINATOR_ROLES,
  ...DEPARTMENT_HEAD_ROLES,
]);

async function authenticateDirector(req: Request) {
  const m = (req.headers.get('authorization') || '').match(/^Bearer\s+(.+)$/i);
  if (!m?.[1]) return { ok: false as const, status: 401, error: 'Authentication required.' };
  try {
    const decoded = await getAdminAuth().verifyIdToken(m[1].trim());
    const snap = await getAdminDb().collection('users').doc(decoded.uid).get();
    const u = snap.data() || {};
    const schoolId = String(u.schoolId || '').trim();
    const role = String(u.role || '').trim();
    if (!schoolId || !SCHOOL_WIDE_ADMIN_ROLES.has(role)) {
      return {
        ok: false as const,
        status: 403,
        error: 'Only the school Director or Administrator may configure academic supervision.',
      };
    }
    return {
      ok: true as const,
      uid: decoded.uid,
      schoolId,
      name: String(decoded.name || u.name || decoded.email || decoded.uid),
    };
  } catch {
    return { ok: false as const, status: 401, error: 'Invalid or expired authentication token.' };
  }
}

const cleanText = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const cleanList = (v: unknown, max: number, itemMax: number) =>
  Array.isArray(v)
    ? Array.from(
        new Set(
          v
            .map((x) => cleanText(x, itemMax))
            .filter((x) => x.length > 0)
        )
      ).slice(0, max)
    : [];

export async function GET(req: Request) {
  const auth = await authenticateDirector(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const snap = await getAdminDb()
    .collection(SUPERVISION_ASSIGNMENTS_COLLECTION)
    .where('schoolId', '==', auth.schoolId)
    .get();
  const assignments = snap.docs.map((d) => d.data() as SupervisionAssignment).filter((a) => a.schoolId === auth.schoolId);
  return NextResponse.json({ ok: true, assignments });
}

export async function POST(req: Request) {
  const auth = await authenticateDirector(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const parsed = await readBoundedJson(req, 32 * 1024);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  const body = parsed.body;

  const db = getAdminDb();
  const uid = cleanText(body.uid, 128);
  if (!uid) return NextResponse.json({ error: 'uid is required.' }, { status: 400 });
  const targetSnap = await db.collection('users').doc(uid).get();
  const target = targetSnap.data() || {};
  const targetRole = String(target.role || '').trim();
  if (!targetSnap.exists || String(target.schoolId || '') !== auth.schoolId) {
    return NextResponse.json({ error: 'That staff member does not belong to this school.' }, { status: 400 });
  }
  if (!TEACHING_ROLE_SET.has(targetRole) && !SUPERVISOR_ROLES.has(targetRole)) {
    return NextResponse.json(
      { error: 'Supervision can be configured only for teaching staff and academic supervisors.' },
      { status: 400 }
    );
  }

  // Assigned teachers must be academic staff of the same school; nobody is assigned to supervise themselves.
  const requestedTeachers = cleanList(body.assignedTeacherIds, 200, 128).filter((t) => t !== uid);
  const assignedTeacherIds: string[] = [];
  for (const tid of requestedTeachers) {
    const t = (await db.collection('users').doc(tid).get()).data();
    const tRole = String(t?.role || '');
    if (t && String(t.schoolId || '') === auth.schoolId && (TEACHING_ROLE_SET.has(tRole) || SUPERVISOR_ROLES.has(tRole))) {
      assignedTeacherIds.push(tid);
    } else {
      return NextResponse.json({ error: `Assigned teacher ${tid} is not academic staff of this school.` }, { status: 400 });
    }
  }

  const ref = db.collection(SUPERVISION_ASSIGNMENTS_COLLECTION).doc(supervisionAssignmentDocId(auth.schoolId, uid));
  const before = ((await ref.get()).data() || null) as SupervisionAssignment | null;
  const record: SupervisionAssignment = {
    schoolId: auth.schoolId,
    uid,
    department: cleanText(body.department, 80),
    // Explicit school-wide supervision exists only for Principal / Head / Deputy / Academic Coordinator titles;
    // Directors and Administrators are school-wide by role, Heads of Department and teachers never are.
    academicSupervisionAuthorized: ELEVATABLE_ROLES.has(targetRole) && body.academicSupervisionAuthorized === true,
    assignedTeacherIds: SUPERVISOR_ROLES.has(targetRole) ? assignedTeacherIds : [],
    assignedDepartments: SUPERVISOR_ROLES.has(targetRole) ? cleanList(body.assignedDepartments, 30, 80) : [],
    lessonPlanReviewer: body.lessonPlanReviewer === true,
    updatedAt: new Date().toISOString(),
    updatedByUid: auth.uid,
    updatedByName: auth.name,
  };

  const batch = db.batch();
  batch.set(ref, record);
  batch.set(db.collection('auditLogs').doc(), {
    schoolId: auth.schoolId,
    userId: auth.uid,
    userName: auth.name,
    action: 'UPDATE_ACADEMIC_SUPERVISION_ASSIGNMENT',
    details: `Academic supervision for ${uid} (${targetRole}) changed from ${JSON.stringify(
      before
        ? {
            department: before.department || '',
            academicSupervisionAuthorized: before.academicSupervisionAuthorized === true,
            assignedTeacherIds: before.assignedTeacherIds || [],
            assignedDepartments: before.assignedDepartments || [],
            lessonPlanReviewer: before.lessonPlanReviewer === true,
          }
        : null
    )} to ${JSON.stringify({
      department: record.department,
      academicSupervisionAuthorized: record.academicSupervisionAuthorized,
      assignedTeacherIds: record.assignedTeacherIds,
      assignedDepartments: record.assignedDepartments,
      lessonPlanReviewer: record.lessonPlanReviewer,
    })}`.slice(0, 4000),
    timestamp: FieldValue.serverTimestamp(),
  });
  await batch.commit();
  return NextResponse.json({ ok: true, assignment: record });
}
