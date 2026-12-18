import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import {
  authenticateObservationCaller,
  canSuperviseTeacher,
  canViewObservation,
  loadSchoolDepartments,
  loadSchoolRubrics,
  OBSERVATIONS_COLLECTION,
  readBoundedJson,
  resolveTeacherInSchool,
  SCHOOL_WIDE_ADMIN_ROLES,
  sanitizeActionItems,
  sanitizeDeliveryEvidence,
  supervisedTeacherIdsOf,
} from '@/lib/observations/server';
import { computeObservationScore, sanitizeDomainRatings } from '@/lib/observations/scoring';
import type {
  ClassroomObservation,
  LessonPlanObservationSnapshot,
  ObservationType,
} from '@/lib/observations/types';

const RELEASED_STATUSES = new Set(['released', 'acknowledged', 'follow_up_open', 'closed']);
const SCHOOL_WIDE_CONFIG_ROLES = SCHOOL_WIDE_ADMIN_ROLES;

export async function GET(req: Request) {
  const authRes = await authenticateObservationCaller(req);
  if (!authRes.ok) {
    return NextResponse.json({ error: authRes.error }, { status: authRes.status });
  }
  const { caller } = authRes;
  const { searchParams } = new URL(req.url);
  const requestedSchoolId = (searchParams.get('schoolId') || '').trim();
  if (requestedSchoolId && requestedSchoolId !== caller.schoolId) {
    return NextResponse.json({ error: 'Cross-school access denied.' }, { status: 403 });
  }

  const db = getAdminDb();
  const snap = await db
    .collection(OBSERVATIONS_COLLECTION)
    .where('schoolId', '==', caller.schoolId)
    .get();

  let items: ClassroomObservation[] = snap.docs.map(
    (d) => ({ id: d.id, ...(d.data() as any) }) as ClassroomObservation
  );

  // Confidentiality & TOBS-17 scope enforcement:
  // - School-wide admins & explicitly authorised school-wide heads see all school observations.
  // - Scoped supervisors (HoD, Deputy/Coordinator, un-elevated Head) see ONLY their assigned
  //   teachers/departments, observations where they are observerId, or their own released observations.
  // - Regular teachers see ONLY their own released observations (NEVER drafts/scheduled)
  //   OR peer/self-reflection drafts they themselves created as observerId.
  // Departments come only from the Director-managed, server-only assignment records (audit TOBS-22).
  let supervisedTeacherIds: string[] | null = null;
  if (caller.supervisionScope !== 'school') {
    const departments =
      caller.supervisionScope === 'assigned' || caller.supervisionScope === 'department'
        ? await loadSchoolDepartments(caller.schoolId)
        : new Map<string, string>();
    items = items.filter((o) => canViewObservation(caller, o, departments.get(o.teacherId) || ''));
    supervisedTeacherIds = caller.isManagementObserver ? supervisedTeacherIdsOf(caller, departments) : [];
  }

  // Optional query filters
  const fTeacher = (searchParams.get('teacherId') || '').trim();
  const fObserver = (searchParams.get('observerId') || '').trim();
  const fClass = (searchParams.get('classId') || '').trim();
  const fSubject = (searchParams.get('subjectId') || '').trim();
  const fYear = (searchParams.get('academicYear') || '').trim();
  const fTerm = (searchParams.get('term') || '').trim();
  const fType = (searchParams.get('observationType') || '').trim();
  const fStatus = (searchParams.get('status') || '').trim();

  if (fTeacher) items = items.filter((o) => o.teacherId === fTeacher);
  if (fObserver) items = items.filter((o) => o.observerId === fObserver);
  if (fClass) items = items.filter((o) => o.classId === fClass);
  if (fSubject) items = items.filter((o) => o.subjectId === fSubject);
  if (fYear) items = items.filter((o) => o.academicYear === fYear);
  if (fTerm) items = items.filter((o) => o.term === fTerm);
  if (fType) items = items.filter((o) => o.observationType === fType);
  if (fStatus) items = items.filter((o) => o.status === fStatus);

  items.sort((a, b) => (b.observationDate || '').localeCompare(a.observationDate || ''));

  // `scope` lets the dashboard use the caller's own supervisory population as the coverage denominator
  // (audit TOBS-23): null teacher list = school-wide.
  return NextResponse.json({
    ok: true,
    observations: items,
    scope: {
      supervisionScope: caller.supervisionScope,
      supervisedTeacherIds,
      canConfigureSupervision: SCHOOL_WIDE_CONFIG_ROLES.has(caller.role),
      canManageRubrics: caller.canManageRubrics,
    },
  });
}

export async function POST(req: Request) {
  const authRes = await authenticateObservationCaller(req);
  if (!authRes.ok) {
    return NextResponse.json({ error: authRes.error }, { status: authRes.status });
  }
  const { caller } = authRes;
  const parsed = await readBoundedJson(req);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }
  const body = parsed.body;
  if (body.schoolId && String(body.schoolId).trim() !== caller.schoolId) {
    return NextResponse.json({ error: 'Cross-school access denied.' }, { status: 403 });
  }

  const observationType: ObservationType = body.observationType || 'formal';

  // Only management observers may create formal/walkthrough/targeted/follow_up observations;
  // teachers may only create their own self_reflection.
  if (!caller.isManagementObserver) {
    if (observationType !== 'self_reflection' || String(body.teacherId || '') !== caller.uid) {
      return NextResponse.json(
        { error: 'Only authorised supervisors may create classroom observations for teachers.' },
        { status: 403 }
      );
    }
  }

  const teacherId = String(body.teacherId || '').trim();
  const classId = String(body.classId || '').trim();
  const lessonTopic = String(body.lessonTopic || '').trim().slice(0, 200);
  const observationDate = String(body.observationDate || '').trim();
  if (!teacherId || !classId || !observationDate) {
    return NextResponse.json(
      { error: 'teacherId, classId, and observationDate are required.' },
      { status: 400 }
    );
  }

  // A supervisor never formally observes (and so never releases or scores) themselves (audit TOBS-22).
  if (teacherId === caller.uid && observationType !== 'self_reflection') {
    return NextResponse.json(
      { error: 'You cannot record a supervisory observation of yourself. Use a self-reflection instead.' },
      { status: 400 }
    );
  }

  // The observed teacher must be a teaching member of this school (audit OBS-AUD-08).
  const teacher = await resolveTeacherInSchool(teacherId, caller.schoolId);
  if (!teacher.ok) {
    return NextResponse.json({ error: 'The selected teacher is not a teaching member of this school.' }, { status: 400 });
  }

  // TOBS-17: Scoped supervisors (HoD, Deputy/Coordinator, un-elevated Principal/Head) may only
  // observe teachers within their assigned supervisory scope (or their own self-reflection).
  if (
    caller.isManagementObserver &&
    caller.supervisionScope !== 'school' &&
    !(observationType === 'self_reflection' && teacherId === caller.uid) &&
    !canSuperviseTeacher(caller, teacherId, teacher.department)
  ) {
    return NextResponse.json(
      { error: 'You are not assigned to supervise this teacher. Contact your School Director for supervisory scope assignment.' },
      { status: 403 }
    );
  }

  const rubrics = await loadSchoolRubrics(caller.schoolId);
  const chosenRubric =
    rubrics.find((r) => r.id === body.rubricId) ||
    rubrics.find((r) => (observationType === 'walkthrough' ? r.isWalkthrough : !r.isWalkthrough)) ||
    rubrics[0];

  const db = getAdminDb();

  // Optional linked lesson plan snapshot (read-only; never modifies the teacher's plan)
  let lessonPlanSnapshot: LessonPlanObservationSnapshot | null = null;
  let lessonPlanAvailability: ClassroomObservation['lessonPlanAvailability'] = 'unavailable';
  const lessonPlanId = typeof body.lessonPlanId === 'string' && body.lessonPlanId.trim() ? body.lessonPlanId.trim() : null;

  if (lessonPlanId) {
    const lpSnap = await db.collection('lesson-plans').doc(lessonPlanId).get();
    // Only the observed teacher's own plan from this school may be linked (audit OBS-AUD-08).
    if (lpSnap.exists && lpSnap.data()?.schoolId === caller.schoolId && lpSnap.data()?.teacherId === teacherId) {
      const lp = lpSnap.data() || {};
      lessonPlanAvailability = lp.reviewStatus === 'approved' ? 'approved' : 'not_yet_reviewed';
      // Optional fields are omitted, never written as undefined (Firestore rejects undefined; audit LP-AUD-04).
      lessonPlanSnapshot = {
        ...(lp.assessmentStrategy ? { assessmentStrategy: String(lp.assessmentStrategy) } : {}),
        ...(lp.curriculumStandard ? { curriculumStandard: String(lp.curriculumStandard) } : {}),
        planId: lpSnap.id,
        planVersion: Number(lp.planVersion || 1),
        reviewStatus: lp.reviewStatus || 'legacy',
        topic: String(lp.topic || ''),
        objectives: String(lp.objectives || ''),
        activities: String(lp.activities || ''),
        materials: String(lp.materials || ''),
        capturedAt: new Date().toISOString(),
      };
    }
  }

  const domainRatings = sanitizeDomainRatings(chosenRubric, body.domainRatings);
  const scoring = computeObservationScore(chosenRubric, domainRatings);
  const nowIso = new Date().toISOString();

  const ref = db.collection(OBSERVATIONS_COLLECTION).doc();
  const docData: ClassroomObservation = {
    id: ref.id,
    schoolId: caller.schoolId,
    teacherId,
    teacherName: (teacher.name || String(body.teacherName || 'Teacher')).trim().slice(0, 120),
    ...(teacher.department ? { department: teacher.department } : {}),
    observerId: caller.uid,
    observerName: caller.name,
    classId,
    className: String(body.className || 'Class').trim().slice(0, 80),
    subjectId: typeof body.subjectId === 'string' ? body.subjectId.trim() : '',
    subjectName: typeof body.subjectName === 'string' ? body.subjectName.trim().slice(0, 100) : '',
    lessonTopic: lessonTopic || lessonPlanSnapshot?.topic || 'Classroom Lesson',
    observationDate,
    observationTime: typeof body.observationTime === 'string' ? body.observationTime.trim().slice(0, 10) : '',
    durationMinutes: Math.max(5, Math.min(180, Number(body.durationMinutes) || (observationType === 'walkthrough' ? 10 : 40))),
    academicYear: String(body.academicYear || '').trim().slice(0, 20),
    term: String(body.term || '').trim().slice(0, 30),
    observationType,
    schedulingMode: body.schedulingMode === 'unannounced' ? 'unannounced' : 'scheduled',
    status: body.status === 'scheduled' ? 'scheduled' : 'draft',
    lessonPlanId: lessonPlanSnapshot ? lessonPlanId : null,
    lessonPlanAvailability,
    lessonPlanSnapshot,
    lessonDeliveryEvidence: sanitizeDeliveryEvidence(body.lessonDeliveryEvidence),
    rubricId: chosenRubric.id,
    rubricVersion: chosenRubric.version,
    rubricSnapshot: chosenRubric,
    domainRatings,
    scoring,
    strengths: String(body.strengths || '').trim().slice(0, 2000),
    improvementAreas: String(body.improvementAreas || '').trim().slice(0, 2000),
    recommendations: String(body.recommendations || '').trim().slice(0, 2000),
    supportRequired: String(body.supportRequired || '').trim().slice(0, 500),
    actionItems: sanitizeActionItems(body.actionItems),
    followUpRequired: Boolean(body.followUpRequired),
    followUpDate: typeof body.followUpDate === 'string' && body.followUpDate ? body.followUpDate : null,
    followUpOfObservationId: typeof body.followUpOfObservationId === 'string' && body.followUpOfObservationId ? body.followUpOfObservationId : null,
    // Quick walkthroughs NEVER automatically contribute to formal appraisal evidence
    eligibleForAppraisal:
      observationType === 'walkthrough' || observationType === 'self_reflection'
        ? false
        : body.eligibleForAppraisal !== false,
    releasedAt: null,
    releasedByUid: null,
    releasedByName: null,
    acknowledged: false,
    acknowledgementStatus: null,
    acknowledgedAt: null,
    acknowledgedVersion: null,
    teacherComments: '',
    teacherReflection: '',
    teacherSupportRequest: '',
    materialAmendmentSinceAck: false,
    amendments: [],
    version: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const batch = db.batch();
  batch.set(ref, docData);
  batch.set(db.collection('auditLogs').doc(), {
    schoolId: caller.schoolId,
    userId: caller.uid,
    userName: caller.name,
    action: 'CREATE_CLASSROOM_OBSERVATION',
    details: `Created ${docData.status} ${observationType} observation for ${docData.teacherName} (${docData.className}).`,
    timestamp: FieldValue.serverTimestamp(),
  });
  await batch.commit();

  return NextResponse.json({ ok: true, observation: docData });
}
