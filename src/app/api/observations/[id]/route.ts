import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import {
  authenticateObservationCaller,
  OBSERVATIONS_COLLECTION,
  readBoundedJson,
  sanitizeActionItems,
  sanitizeDeliveryEvidence,
} from '@/lib/observations/server';
import { computeObservationScore, sanitizeDomainRatings } from '@/lib/observations/scoring';
import type { ClassroomObservation, ObservationAmendment } from '@/lib/observations/types';

const RELEASED_STATUSES = new Set(['released', 'acknowledged', 'follow_up_open', 'closed']);

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const authRes = await authenticateObservationCaller(req);
  if (!authRes.ok) {
    return NextResponse.json({ error: authRes.error }, { status: authRes.status });
  }
  const { caller } = authRes;
  const { id } = await context.params;
  const db = getAdminDb();
  const snap = await db.collection(OBSERVATIONS_COLLECTION).doc(id).get();
  if (!snap.exists) {
    return NextResponse.json({ error: 'Observation not found.' }, { status: 404 });
  }
  const obs = { id: snap.id, ...(snap.data() as any) } as ClassroomObservation;
  if (obs.schoolId !== caller.schoolId) {
    return NextResponse.json({ error: 'Cross-school access denied.' }, { status: 403 });
  }
  if (!caller.isManagementObserver) {
    const canSee =
      (obs.teacherId === caller.uid && RELEASED_STATUSES.has(obs.status)) ||
      obs.observerId === caller.uid;
    if (!canSee) {
      return NextResponse.json({ error: 'Access denied to this observation record.' }, { status: 403 });
    }
  }
  return NextResponse.json({ ok: true, observation: obs });
}

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const authRes = await authenticateObservationCaller(req);
  if (!authRes.ok) {
    return NextResponse.json({ error: authRes.error }, { status: authRes.status });
  }
  const { caller } = authRes;
  const { id } = await context.params;
  const parsed = await readBoundedJson(req);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }
  const body = parsed.body;
  const followUpDateOf = (v: unknown, fallback: string | null | undefined) =>
    v === undefined ? fallback ?? null : typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;

  const db = getAdminDb();
  const ref = db.collection(OBSERVATIONS_COLLECTION).doc(id);
  const snap = await ref.get();
  if (!snap.exists) {
    return NextResponse.json({ error: 'Observation not found.' }, { status: 404 });
  }
  const obs = { id: snap.id, ...(snap.data() as any) } as ClassroomObservation;
  if (obs.schoolId !== caller.schoolId) {
    return NextResponse.json({ error: 'Cross-school access denied.' }, { status: 403 });
  }

  const action = String(body.action || '').trim();
  const nowIso = new Date().toISOString();
  const batch = db.batch();

  // 1. SAVE DRAFT (observer/management only while unreleased)
  if (action === 'save_draft') {
    if (!caller.isManagementObserver && obs.observerId !== caller.uid) {
      return NextResponse.json({ error: 'Only the assigned observer or management may edit a draft.' }, { status: 403 });
    }
    if (RELEASED_STATUSES.has(obs.status)) {
      return NextResponse.json(
        { error: 'Released observations cannot be silently overwritten. Use an audit-logged amendment instead.' },
        { status: 409 }
      );
    }
    const domainRatings = sanitizeDomainRatings(
      obs.rubricSnapshot,
      Array.isArray(body.domainRatings) ? body.domainRatings : obs.domainRatings
    );
    const scoring = computeObservationScore(obs.rubricSnapshot, domainRatings);
    const updated: Partial<ClassroomObservation> = {
      status: 'draft',
      lessonTopic: typeof body.lessonTopic === 'string' ? body.lessonTopic.trim().slice(0, 200) : obs.lessonTopic,
      durationMinutes: typeof body.durationMinutes === 'number' ? Math.max(5, Math.min(180, body.durationMinutes)) : obs.durationMinutes,
      lessonDeliveryEvidence:
        body.lessonDeliveryEvidence !== undefined
          ? sanitizeDeliveryEvidence(body.lessonDeliveryEvidence)
          : obs.lessonDeliveryEvidence || {},
      domainRatings,
      scoring,
      strengths: typeof body.strengths === 'string' ? body.strengths.trim().slice(0, 2000) : obs.strengths,
      improvementAreas: typeof body.improvementAreas === 'string' ? body.improvementAreas.trim().slice(0, 2000) : obs.improvementAreas,
      recommendations: typeof body.recommendations === 'string' ? body.recommendations.trim().slice(0, 2000) : obs.recommendations,
      supportRequired: typeof body.supportRequired === 'string' ? body.supportRequired.trim().slice(0, 500) : obs.supportRequired,
      actionItems: Array.isArray(body.actionItems) ? sanitizeActionItems(body.actionItems) : obs.actionItems,
      followUpRequired: typeof body.followUpRequired === 'boolean' ? body.followUpRequired : obs.followUpRequired,
      followUpDate: followUpDateOf(body.followUpDate, obs.followUpDate),
      updatedAt: nowIso,
    };
    await ref.set(updated, { merge: true });
    return NextResponse.json({ ok: true, observation: { ...obs, ...updated } });
  }

  // 2. RELEASE OBSERVATION (enforces mandatory assessment coverage)
  if (action === 'release') {
    if (!caller.isManagementObserver) {
      return NextResponse.json({ error: 'Only authorised supervisors/management may release observations.' }, { status: 403 });
    }
    if (RELEASED_STATUSES.has(obs.status)) {
      return NextResponse.json({ error: 'Observation is already released.' }, { status: 409 });
    }
    const domainRatings = sanitizeDomainRatings(
      obs.rubricSnapshot,
      Array.isArray(body.domainRatings) ? body.domainRatings : obs.domainRatings
    );
    const scoring = computeObservationScore(obs.rubricSnapshot, domainRatings);
    if (!scoring.canReleaseFormally) {
      return NextResponse.json(
        {
          error: scoring.releaseBlockers[0] || 'Observation does not meet minimum assessment coverage for release.',
          blockers: scoring.releaseBlockers,
          scoring,
        },
        { status: 400 }
      );
    }

    const updated: Partial<ClassroomObservation> = {
      status: 'released',
      domainRatings,
      scoring,
      strengths: typeof body.strengths === 'string' ? body.strengths.trim().slice(0, 2000) : obs.strengths,
      improvementAreas: typeof body.improvementAreas === 'string' ? body.improvementAreas.trim().slice(0, 2000) : obs.improvementAreas,
      recommendations: typeof body.recommendations === 'string' ? body.recommendations.trim().slice(0, 2000) : obs.recommendations,
      supportRequired: typeof body.supportRequired === 'string' ? body.supportRequired.trim().slice(0, 500) : obs.supportRequired,
      actionItems: Array.isArray(body.actionItems) ? sanitizeActionItems(body.actionItems) : obs.actionItems,
      followUpRequired: typeof body.followUpRequired === 'boolean' ? body.followUpRequired : obs.followUpRequired,
      followUpDate: followUpDateOf(body.followUpDate, obs.followUpDate),
      releasedAt: nowIso,
      releasedByUid: caller.uid,
      releasedByName: caller.name,
      updatedAt: nowIso,
    };

    batch.set(ref, updated, { merge: true });
    batch.set(db.collection('auditLogs').doc(), {
      schoolId: caller.schoolId,
      userId: caller.uid,
      userName: caller.name,
      action: 'RELEASE_CLASSROOM_OBSERVATION',
      details: `Released ${obs.observationType} observation ${obs.id} for ${obs.teacherName} (score: ${scoring.weightedScoreDisplay}%, coverage: ${scoring.assessedCoveragePercent}%).`,
      timestamp: FieldValue.serverTimestamp(),
    });
    await batch.commit();
    return NextResponse.json({ ok: true, observation: { ...obs, ...updated } });
  }

  // 3. TEACHER ACKNOWLEDGEMENT, REFLECTION & ACTION PROGRESS (strictly cannot modify observer ratings!)
  if (action === 'teacher_response') {
    if (obs.teacherId !== caller.uid) {
      return NextResponse.json({ error: 'Only the observed teacher may submit a teacher response.' }, { status: 403 });
    }
    if (!RELEASED_STATUSES.has(obs.status)) {
      return NextResponse.json({ error: 'Cannot respond to an unreleased draft observation.' }, { status: 403 });
    }
    const teacherComments =
      typeof body.teacherComments === 'string' ? body.teacherComments.trim().slice(0, 1500) : obs.teacherComments || '';
    const teacherReflection =
      typeof body.teacherReflection === 'string' ? body.teacherReflection.trim().slice(0, 2000) : obs.teacherReflection || '';
    const teacherSupportRequest =
      typeof body.teacherSupportRequest === 'string' ? body.teacherSupportRequest.trim().slice(0, 800) : obs.teacherSupportRequest || '';

    const hasResponseText = Boolean(teacherComments || teacherReflection || teacherSupportRequest);
    const acknowledgementStatus = hasResponseText
      ? 'acknowledged_with_comments'
      : 'acknowledged_without_comments';

    // Allow teacher to update ONLY status & completionEvidence on existing actionItems
    let updatedActions = obs.actionItems || [];
    if (Array.isArray(body.actionProgress)) {
      const progressMap = new Map<string, { status?: string; completionEvidence?: string }>();
      for (const p of body.actionProgress) {
        if (p?.id) progressMap.set(String(p.id), p);
      }
      updatedActions = updatedActions.map((item) => {
        const upd = progressMap.get(item.id);
        if (!upd) return item;
        const validStatus =
          upd.status === 'open' || upd.status === 'in_progress' || upd.status === 'completed'
            ? upd.status
            : item.status;
        return {
          ...item,
          status: validStatus,
          completionEvidence:
            typeof upd.completionEvidence === 'string'
              ? upd.completionEvidence.trim().slice(0, 500)
              : item.completionEvidence,
        };
      });
    }

    // Keep every earlier acknowledgement (audit OBS-AUD-09): a re-acknowledgement after an amendment must not
    // erase when, on which version, and with what comments the teacher first acknowledged.
    const acknowledgementHistory = [
      ...(obs.acknowledgementHistory || []),
      ...(obs.acknowledged
        ? [
            {
              acknowledgedAt: obs.acknowledgedAt || null,
              acknowledgedVersion: obs.acknowledgedVersion ?? null,
              acknowledgementStatus: obs.acknowledgementStatus || null,
              teacherComments: obs.teacherComments || '',
              teacherReflection: obs.teacherReflection || '',
              teacherSupportRequest: obs.teacherSupportRequest || '',
            },
          ]
        : []),
    ].slice(-20);

    const updated: Partial<ClassroomObservation> = {
      // A closed record stays closed (audit OBS-AUD-04); otherwise follow-up or acknowledged.
      status: obs.status === 'closed' ? 'closed' : obs.followUpRequired ? 'follow_up_open' : 'acknowledged',
      acknowledgementHistory,
      acknowledged: true,
      acknowledgementStatus,
      acknowledgedAt: nowIso,
      acknowledgedVersion: obs.version || 1,
      materialAmendmentSinceAck: false,
      teacherComments,
      teacherReflection,
      teacherSupportRequest,
      actionItems: updatedActions,
      updatedAt: nowIso,
    };

    batch.set(ref, updated, { merge: true });
    batch.set(db.collection('auditLogs').doc(), {
      schoolId: caller.schoolId,
      userId: caller.uid,
      userName: caller.name,
      action: 'ACKNOWLEDGE_CLASSROOM_OBSERVATION',
      details: `Teacher acknowledged observation ${obs.id} (v${obs.version || 1}, ${acknowledgementStatus}).`,
      timestamp: FieldValue.serverTimestamp(),
    });
    await batch.commit();
    return NextResponse.json({ ok: true, observation: { ...obs, ...updated } });
  }

  // 4. AUDIT-LOGGED AMENDMENT / ADDENDUM ON RELEASED RECORD (never silently overwrites!)
  if (action === 'add_amendment') {
    if (!caller.isManagementObserver) {
      return NextResponse.json({ error: 'Only authorised management may log an amendment.' }, { status: 403 });
    }
    if (!RELEASED_STATUSES.has(obs.status)) {
      return NextResponse.json({ error: 'Use save_draft for unreleased observations.' }, { status: 400 });
    }
    const reason = String(body.reason || '').trim().slice(0, 400);
    const summary = String(body.summary || '').trim().slice(0, 1000);
    if (!reason || !summary) {
      return NextResponse.json({ error: 'Both reason and amendment summary are required.' }, { status: 400 });
    }
    const nextVersion = (obs.version || 1) + 1;
    const materialChange = body.materialChange !== false;
    const amendment: ObservationAmendment = {
      id: `amd_${crypto.randomBytes(4).toString('hex')}`,
      version: nextVersion,
      amendedAt: nowIso,
      amendedByUid: caller.uid,
      amendedByName: caller.name,
      reason,
      summary,
      materialChange,
    };

    const updated: Partial<ClassroomObservation> = {
      version: nextVersion,
      amendments: [...(obs.amendments || []), amendment],
      materialAmendmentSinceAck: obs.acknowledged && materialChange ? true : obs.materialAmendmentSinceAck,
      updatedAt: nowIso,
    };

    batch.set(ref, updated, { merge: true });
    batch.set(db.collection('auditLogs').doc(), {
      schoolId: caller.schoolId,
      userId: caller.uid,
      userName: caller.name,
      action: 'AMEND_CLASSROOM_OBSERVATION',
      details: `Logged v${nextVersion} addendum on observation ${obs.id}: ${reason}`,
      timestamp: FieldValue.serverTimestamp(),
    });
    await batch.commit();
    return NextResponse.json({ ok: true, observation: { ...obs, ...updated } });
  }

  // 5. CLOSE OBSERVATION
  if (action === 'close') {
    if (!caller.isManagementObserver) {
      return NextResponse.json({ error: 'Only authorised management may close observations.' }, { status: 403 });
    }
    // Only a formally released record may be closed (audit OBS-AUD-04). 'closed' counts as released for teacher
    // visibility and appraisal evidence, so closing a draft or scheduled record would bypass the release gate.
    if (!RELEASED_STATUSES.has(obs.status)) {
      return NextResponse.json(
        { error: 'Only a released observation can be closed. Release it (meeting minimum coverage) first.' },
        { status: 409 }
      );
    }
    batch.set(ref, { status: 'closed', updatedAt: nowIso }, { merge: true });
    batch.set(db.collection('auditLogs').doc(), {
      schoolId: caller.schoolId,
      userId: caller.uid,
      userName: caller.name,
      action: 'CLOSE_CLASSROOM_OBSERVATION',
      details: `Closed observation ${obs.id} (was ${obs.status}).`,
      timestamp: FieldValue.serverTimestamp(),
    });
    await batch.commit();
    return NextResponse.json({ ok: true, observation: { ...obs, status: 'closed', updatedAt: nowIso } });
  }

  return NextResponse.json({ error: `Unsupported action "${action}".` }, { status: 400 });
}
