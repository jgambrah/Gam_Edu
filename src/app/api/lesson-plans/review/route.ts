import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '@/lib/firebaseAdmin';
import type { LessonPlanRevisionSnapshot } from '@/lib/types';
import {
  authenticateObservationCaller,
  canSuperviseTeacher,
  loadSchoolDepartments,
  loadSupervisionAssignment,
  loadTrustedDepartment,
  readBoundedJson,
  resolveSupervisionScope,
  type ObservationCaller,
} from '@/lib/observations/server';
import { TEACHING_ROLES } from '@/lib/staff-roles';

const TEACHING_ROLE_SET = new Set<string>(TEACHING_ROLES);

/** Converts Firestore Timestamps (and nested plain objects) to ISO strings for a JSON response. */
function toJsonSafe(v: any): any {
  if (v && typeof v.toDate === 'function') return v.toDate().toISOString();
  if (Array.isArray(v)) return v.map(toJsonSafe);
  if (v && typeof v === 'object' && v.constructor === Object) {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toJsonSafe(x)]));
  }
  return v;
}

/**
 * GET: the lesson plans the caller may review, plus their own (audit TOBS-26). Heads of Department, Academic
 * Coordinators, Heads of School and Director-designated reviewers cannot list other teachers' plans directly from
 * Firestore (the lesson-plans rule allows that only to isAdmin() roles), so the review queue is served here with
 * the same scope the POST enforces: school-wide supervisors see the school; scoped supervisors see their assigned
 * teachers and departments; designated reviewers see the school's plans; everyone sees their own.
 */
export async function GET(req: Request) {
  const authRes = await authenticateObservationCaller(req);
  if (!authRes.ok) {
    return NextResponse.json({ error: authRes.error }, { status: authRes.status });
  }
  const { caller } = authRes;
  const db = getAdminDb();
  const snap = await db.collection('lesson-plans').where('schoolId', '==', caller.schoolId).get();
  let allowed: (teacherId: string) => boolean;
  if (caller.supervisionScope === 'school' || caller.lessonPlanReviewer) {
    allowed = () => true;
  } else if (caller.supervisionScope === 'assigned' || caller.supervisionScope === 'department') {
    const departments = await loadSchoolDepartments(caller.schoolId);
    allowed = (tid) => tid === caller.uid || canSuperviseTeacher(caller, tid, departments.get(tid) || '');
  } else {
    allowed = (tid) => tid === caller.uid;
  }
  const plans = snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as any) }))
    .filter((p) => allowed(String(p.teacherId || '')))
    .map(toJsonSafe)
    .sort((a: any, b: any) => String(b.date || '').localeCompare(String(a.date || '')));
  return NextResponse.json({
    ok: true,
    plans,
    canReview: caller.supervisionScope !== 'teacher' || caller.lessonPlanReviewer,
  });
}

/**
 * Server-side Lesson Plan Review, Approval, Resubmission & Post-Lesson Reflection workflow.
 *
 * Supported actions:
 *  - 'submit'           (Teacher owner: draft -> submitted)
 *  - 'resubmit'         (Teacher owner: revision_required or amended approved -> resubmitted, preserves snapshot)
 *  - 'approve'          (Supervisor/Admin: submitted/resubmitted/legacy -> approved)
 *  - 'request_revision' (Supervisor/Admin: submitted/resubmitted -> revision_required with feedback)
 *  - 'reflect'          (Teacher owner: saves postLessonReflection without altering approved plan)
 */
export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('authorization') || req.headers.get('Authorization') || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match?.[1]) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const parsed = await readBoundedJson(req, 16 * 1024);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: parsed.status });
    }
    const body = parsed.body;

    const planId = typeof body.planId === 'string' ? body.planId.trim() : '';
    const action = typeof body.action === 'string' ? body.action.trim() : '';
    if (!planId || !action) {
      return NextResponse.json({ error: 'planId and action are required.' }, { status: 400 });
    }

    const decoded = await getAdminAuth().verifyIdToken(match[1].trim());
    const callerUid = decoded.uid;

    const db = getAdminDb();
    const [userSnap, planSnap] = await Promise.all([
      db.collection('users').doc(callerUid).get(),
      db.collection('lesson-plans').doc(planId).get(),
    ]);

    if (!planSnap.exists) {
      return NextResponse.json({ error: 'Lesson plan not found.' }, { status: 404 });
    }
    const userData = userSnap.data() || {};
    const planData = planSnap.data() || {};

    const callerSchoolId = String(userData.schoolId || '');
    const planSchoolId = String(planData.schoolId || '');
    if (!callerSchoolId || !planSchoolId || callerSchoolId !== planSchoolId) {
      return NextResponse.json({ error: 'Cross-school access denied.' }, { status: 403 });
    }

    const callerRole = String(userData.role || '');
    const callerName = String(decoded.name || userData.name || decoded.email || callerUid);
    const isOwner = String(planData.teacherId || '') === callerUid;
    // Authorisation comes only from the Director-managed, server-only assignment record (audit TOBS-22).
    const assignment = await loadSupervisionAssignment(callerSchoolId, callerUid);
    const scopeInfo = resolveSupervisionScope(assignment, callerRole);
    const isAcademicStaff = scopeInfo.isManagementObserver || TEACHING_ROLE_SET.has(callerRole);
    const callerObj: ObservationCaller = {
      uid: callerUid,
      schoolId: callerSchoolId,
      role: callerRole,
      name: callerName,
      isManagementObserver: scopeInfo.isManagementObserver,
      isTeacher: TEACHING_ROLE_SET.has(callerRole),
      supervisionScope: scopeInfo.supervisionScope,
      canManageRubrics: scopeInfo.canManageRubrics,
      assignedTeacherIds: scopeInfo.assignedTeacherIds,
      assignedDepartments: scopeInfo.assignedDepartments,
      department: typeof assignment?.department === 'string' ? assignment.department.trim() : '',
      lessonPlanReviewer: assignment?.lessonPlanReviewer === true,
    };

    const currentVersion = Number(planData.planVersion || 1);
    // Workflow state machine (audit LP-AUD-01). A plan with no reviewStatus is a legacy plan written before the
    // review workflow existed; it is never treated as approved unless a supervisor explicitly approves it.
    const currentStatus: string = planData.reviewStatus || 'legacy';
    const conflict = (allowed: string[]) =>
      NextResponse.json(
        { error: `This action is not allowed while the plan is "${currentStatus}" (allowed from: ${allowed.join(', ')}).` },
        { status: 409 }
      );
    const existingHistory: LessonPlanRevisionSnapshot[] = Array.isArray(planData.revisionHistory)
      ? planData.revisionHistory.slice(-15)
      : [];
    const nowIso = new Date().toISOString();

    // Firestore rejects `undefined` field values (the Admin SDK is not configured with ignoreUndefinedProperties),
    // so optional snapshot fields are omitted rather than written as undefined (audit LP-AUD-04).
    const withoutUndefined = <T extends object>(o: T): T =>
      Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
    const makeSnapshot = (): LessonPlanRevisionSnapshot => withoutUndefined({
      version: currentVersion,
      savedAt: nowIso,
      reviewStatus: planData.reviewStatus || 'legacy',
      topic: String(planData.topic || ''),
      objectives: String(planData.objectives || ''),
      activities: String(planData.activities || ''),
      materials: String(planData.materials || ''),
      assessmentStrategy: planData.assessmentStrategy || undefined,
      curriculumStandard: planData.curriculumStandard || undefined,
      reviewerFeedback: planData.reviewerFeedback || undefined,
      reviewerName: planData.reviewerName || undefined,
      reviewedAt: planData.reviewedAt || undefined,
    });

    const batch = db.batch();

    if (action === 'submit') {
      if (!isOwner) {
        return NextResponse.json({ error: 'Only the lesson plan author may submit it.' }, { status: 403 });
      }
      if (!['draft', 'legacy'].includes(currentStatus)) return conflict(['draft', 'legacy']);
      batch.set(
        planSnap.ref,
        {
          reviewStatus: 'submitted',
          submittedAt: nowIso,
          planVersion: currentVersion,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      batch.set(db.collection('auditLogs').doc(), {
        schoolId: planSchoolId,
        userId: callerUid,
        userName: callerName,
        action: 'LESSON_PLAN_SUBMITTED',
        details: `Submitted lesson plan "${planData.topic || planId}" (v${currentVersion}) for review.`,
        timestamp: FieldValue.serverTimestamp(),
      });
      await batch.commit();
      return NextResponse.json({ ok: true, reviewStatus: 'submitted', planVersion: currentVersion, submittedAt: nowIso });
    }

    if (action === 'resubmit') {
      if (!isOwner) {
        return NextResponse.json({ error: 'Only the lesson plan author may resubmit revisions.' }, { status: 403 });
      }
      if (currentStatus !== 'revision_required') return conflict(['revision_required']);
      // The version that was reviewed is already archived (with the reviewer's decision) by request_revision,
      // so the resubmission becomes the next version without re-archiving the revised text under the old number.
      const nextVersion = currentVersion + 1;
      batch.set(
        planSnap.ref,
        {
          reviewStatus: 'resubmitted',
          submittedAt: nowIso,
          planVersion: nextVersion,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      batch.set(db.collection('auditLogs').doc(), {
        schoolId: planSchoolId,
        userId: callerUid,
        userName: callerName,
        action: 'LESSON_PLAN_RESUBMITTED',
        details: `Resubmitted lesson plan "${planData.topic || planId}" (v${nextVersion}; reviewed v${currentVersion} is in the revision history).`,
        timestamp: FieldValue.serverTimestamp(),
      });
      await batch.commit();
      return NextResponse.json({ ok: true, reviewStatus: 'resubmitted', planVersion: nextVersion, submittedAt: nowIso });
    }

    if (action === 'approve' || action === 'request_revision') {
      // No self-review (audit LP-AUD-01): a supervisor or independent reviewer cannot approve or return their own lesson plan.
      if (isOwner) {
        return NextResponse.json(
          { error: 'A lesson plan must be reviewed by an authorised supervisor or independent reviewer other than its author.' },
          { status: 403 }
        );
      }

      // TOBS-17: Determine whether caller is authorised to review this specific plan:
      //  1. School-wide supervisor (Director, Admin, or explicitly authorised school-wide Head/Deputy)
      //  2. Scoped supervisor (HoD, Deputy, Academic Coordinator, un-elevated Head) assigned to the teacher/department
      //  3. Director-designated independent Lesson Plan reviewer, recorded ONLY in the server-only supervision
      //     assignment (lessonPlanReviewer), and only for same-school academic staff.
      // Never trusted (audit TOBS-22): plan.assignedReviewerId and plan.department (written by the plan's own author,
      // who could name a colleague to approve it or route it to a friendly department) and
      // schoolSettings.independentLessonPlanReviewerUids (writable by finance roles), nor users.department.
      let canReviewPlan = false;
      if (callerObj.supervisionScope === 'school') {
        canReviewPlan = true;
      } else if (isAcademicStaff) {
        const planTeacherId = String(planData.teacherId || '');
        const teacherDept = callerObj.isManagementObserver ? await loadTrustedDepartment(planSchoolId, planTeacherId) : '';
        if (callerObj.isManagementObserver && canSuperviseTeacher(callerObj, planTeacherId, teacherDept)) {
          canReviewPlan = true;
        } else if (callerObj.lessonPlanReviewer) {
          canReviewPlan = true;
        }
      }

      if (!canReviewPlan) {
        return NextResponse.json(
          { error: 'Only authorised school supervisors within scope or a Director-designated independent reviewer may review this lesson plan.' },
          { status: 403 }
        );
      }
      if (!['submitted', 'resubmitted', 'legacy'].includes(currentStatus)) {
        return conflict(['submitted', 'resubmitted', 'legacy']);
      }
      const feedback = typeof body.reviewerFeedback === 'string' ? body.reviewerFeedback.trim().slice(0, 1500) : '';
      if (action === 'request_revision' && !feedback) {
        return NextResponse.json(
          { error: 'Constructive reviewer feedback is required when requesting a revision.' },
          { status: 400 }
        );
      }
      const nextStatus = action === 'approve' ? 'approved' : 'revision_required';
      // Archive exactly the version that was reviewed, with the decision, feedback, reviewer and timestamp
      // (audit LP-AUD-02), so submitted and approved versions survive later edits.
      const nextHistory = [
        ...existingHistory,
        withoutUndefined({
          ...makeSnapshot(),
          reviewStatus: nextStatus,
          reviewerFeedback: feedback || undefined,
          reviewerName: callerName,
          reviewedAt: nowIso,
        } as LessonPlanRevisionSnapshot),
      ].slice(-15);

      batch.set(
        planSnap.ref,
        {
          reviewStatus: nextStatus,
          reviewerFeedback: feedback,
          reviewerId: callerUid,
          reviewerName: callerName,
          reviewedAt: nowIso,
          planVersion: currentVersion,
          revisionHistory: nextHistory,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      batch.set(db.collection('auditLogs').doc(), {
        schoolId: planSchoolId,
        userId: callerUid,
        userName: callerName,
        action: action === 'approve' ? 'LESSON_PLAN_APPROVED' : 'LESSON_PLAN_REVISION_REQUESTED',
        details: `${action === 'approve' ? 'Approved' : 'Requested revision on'} lesson plan "${planData.topic || planId}" (v${currentVersion}).`,
        timestamp: FieldValue.serverTimestamp(),
      });
      await batch.commit();
      return NextResponse.json({
        ok: true,
        reviewStatus: nextStatus,
        reviewerFeedback: feedback,
        reviewerName: callerName,
        reviewedAt: nowIso,
      });
    }

    if (action === 'reflect') {
      if (!isOwner) {
        return NextResponse.json(
          { error: 'Only the lesson plan author may record a post-lesson reflection.' },
          { status: 403 }
        );
      }
      const reflection =
        typeof body.postLessonReflection === 'string' ? body.postLessonReflection.trim().slice(0, 2000) : '';
      batch.set(
        planSnap.ref,
        {
          postLessonReflection: reflection,
          postLessonReflectionAt: nowIso,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      await batch.commit();
      return NextResponse.json({ ok: true, postLessonReflection: reflection, postLessonReflectionAt: nowIso });
    }

    return NextResponse.json({ error: `Unsupported action "${action}".` }, { status: 400 });
  } catch (err: any) {
    if (err?.code?.startsWith?.('auth/')) {
      return NextResponse.json({ error: 'Invalid or expired authentication token.' }, { status: 401 });
    }
    return NextResponse.json({ error: 'Lesson plan workflow action failed.' }, { status: 500 });
  }
}
