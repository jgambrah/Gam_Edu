import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import {
  authenticateObservationCaller,
  canManageObservation,
  canViewObservation,
  loadTrustedDepartment,
  OBSERVATIONS_COLLECTION,
  readBoundedJson,
  RELEASED_OBSERVATION_STATUSES,
  sanitizeActionItems,
  sanitizeDeliveryEvidence,
} from '@/lib/observations/server';
import { computeObservationScore, sanitizeDomainRatings } from '@/lib/observations/scoring';
import type { ClassroomObservation, DomainRatingValue, ObservationAmendment } from '@/lib/observations/types';

const RELEASED_STATUSES = RELEASED_OBSERVATION_STATUSES;

/** The teacher's CURRENT trusted (Director-set) department; never users.department or obs.department (TOBS-22). */
async function resolveObsDepartment(_db: ReturnType<typeof getAdminDb>, obs: ClassroomObservation): Promise<string> {
  if (!obs.teacherId) return '';
  return loadTrustedDepartment(obs.schoolId, obs.teacherId);
}

type Db = ReturnType<typeof getAdminDb>;
type DocRef = ReturnType<ReturnType<Db['collection']>['doc']>;

/**
 * Collects the writes of one PATCH and commits them in a transaction ONLY if the observation is unchanged since it
 * was read (same version and updatedAt). Two simultaneous corrections, amendments or progress updates would
 * otherwise both append to the history read before either wrote, and the later write would silently drop the
 * earlier entry (audit TOBS-24). The loser receives HTTP 409 and re-reads.
 */
function guardedWriter(db: Db, ref: DocRef, readVersion: unknown, readUpdatedAt: unknown) {
  const ops: Array<{ ref: DocRef; data: Record<string, unknown>; opts?: { merge: boolean } }> = [];
  return {
    set(r: DocRef, data: Record<string, unknown>, opts?: { merge: boolean }) {
      ops.push({ ref: r, data, opts });
    },
    async commit(): Promise<boolean> {
      return db.runTransaction(async (tx) => {
        const fresh = await tx.get(ref);
        const cur = (fresh.data() || {}) as Record<string, unknown>;
        if ((cur.version ?? null) !== (readVersion ?? null) || (cur.updatedAt ?? null) !== (readUpdatedAt ?? null)) {
          return false;
        }
        for (const op of ops) {
          if (op.opts) tx.set(op.ref, op.data, op.opts);
          else tx.set(op.ref, op.data);
        }
        return true;
      });
    },
  };
}

const concurrentModification = () =>
  NextResponse.json(
    { error: 'This observation was changed by someone else a moment ago. Reload it and try again.' },
    { status: 409 }
  );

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
  const teacherDept = caller.supervisionScope === 'school' ? '' : await resolveObsDepartment(db, obs);
  if (!canViewObservation(caller, obs, teacherDept)) {
    return NextResponse.json({ error: 'Access denied to this observation record.' }, { status: 403 });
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
  const batch = guardedWriter(db, ref, (snap.data() as any)?.version, (snap.data() as any)?.updatedAt);
  const teacherDept = caller.supervisionScope === 'school' ? '' : await resolveObsDepartment(db, obs);
  const canManage = canManageObservation(caller, obs, teacherDept);

  // 1. SAVE DRAFT (observer/management within scope only while unreleased)
  if (action === 'save_draft') {
    if (!canManage && obs.observerId !== caller.uid) {
      return NextResponse.json({ error: 'Only the assigned observer or authorised supervisor may edit a draft.' }, { status: 403 });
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
    if (!canManage) {
      return NextResponse.json({ error: 'Only authorised supervisors/management within scope may release observations.' }, { status: 403 });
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
    if (!(await batch.commit())) return concurrentModification();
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
        const nextTeacherText =
          typeof upd.completionEvidence === 'string'
            ? upd.completionEvidence.trim().slice(0, 500)
            : item.teacherProgressNote || item.completionEvidence || '';
        return {
          ...item,
          status: validStatus,
          ...(nextTeacherText
            ? {
                completionEvidence: nextTeacherText,
                teacherProgressNote: nextTeacherText,
                teacherProgressUpdatedAt: nowIso,
                teacherProgressUpdatedBy: caller.name,
                teacherUpdatedAt: nowIso,
              }
            : {}),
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
    if (!(await batch.commit())) return concurrentModification();
    return NextResponse.json({ ok: true, observation: { ...obs, ...updated } });
  }

  // 4. AUDIT-LOGGED AMENDMENT / ADDENDUM ON RELEASED RECORD (never silently overwrites!)
  if (action === 'add_amendment') {
    if (!canManage) {
      return NextResponse.json({ error: 'Only authorised management within scope may log an amendment.' }, { status: 403 });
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
    if (!(await batch.commit())) return concurrentModification();
    return NextResponse.json({ ok: true, observation: { ...obs, ...updated } });
  }

  // 4b. TOBS-16: MANAGEMENT FOLLOW-UP & ACTION PROGRESS UPDATE ON RELEASED RECORD
  if (action === 'update_actions') {
    if (!canManage) {
      return NextResponse.json({ error: 'Only authorised management within scope may update follow-up actions.' }, { status: 403 });
    }
    if (!RELEASED_STATUSES.has(obs.status)) {
      return NextResponse.json({ error: 'Use save_draft for unreleased observations.' }, { status: 400 });
    }
    // TOBS-29: Management updates NEVER silently overwrite a teacher's original progress statement.
    // Preserve existing teacherProgressNote/teacherProgressUpdatedAt/teacherProgressUpdatedBy and record
    // management's own progress text separately with contributor identity and timestamp.
    const existingById = new Map((obs.actionItems || []).map((a) => [a.id, a]));
    const nextActions = Array.isArray(body.actionItems)
      ? sanitizeActionItems(body.actionItems).map((sanitized) => {
          const prev = existingById.get(sanitized.id);
          const preservedTeacherNote =
            prev?.teacherProgressNote ||
            (prev?.teacherUpdatedAt ? prev.completionEvidence : '') ||
            '';
          const mgmtIncomingNote =
            sanitized.managementProgressNote ||
            (sanitized.completionEvidence && sanitized.completionEvidence !== preservedTeacherNote
              ? sanitized.completionEvidence
              : '');
          const mgmtChanged =
            Boolean(mgmtIncomingNote) && mgmtIncomingNote !== (prev?.managementProgressNote || '');
          const out = { ...sanitized };
          if (preservedTeacherNote) {
            out.teacherProgressNote = preservedTeacherNote;
            if (prev?.teacherProgressUpdatedAt || prev?.teacherUpdatedAt) {
              out.teacherProgressUpdatedAt = prev.teacherProgressUpdatedAt || prev.teacherUpdatedAt;
            }
            if (prev?.teacherProgressUpdatedBy) {
              out.teacherProgressUpdatedBy = prev.teacherProgressUpdatedBy;
            }
            if (prev?.teacherUpdatedAt) out.teacherUpdatedAt = prev.teacherUpdatedAt;
          }
          if (mgmtChanged) {
            out.managementProgressNote = mgmtIncomingNote;
            out.managementProgressUpdatedAt = nowIso;
            out.managementProgressUpdatedBy = caller.name;
          } else if (prev?.managementProgressNote) {
            out.managementProgressNote = prev.managementProgressNote;
            if (prev.managementProgressUpdatedAt) out.managementProgressUpdatedAt = prev.managementProgressUpdatedAt;
            if (prev.managementProgressUpdatedBy) out.managementProgressUpdatedBy = prev.managementProgressUpdatedBy;
          }
          return out;
        })
      : obs.actionItems || [];
    const nextFollowUpRequired =
      typeof body.followUpRequired === 'boolean' ? body.followUpRequired : obs.followUpRequired;
    const nextFollowUpDate = followUpDateOf(body.followUpDate, obs.followUpDate);
    const updated: Partial<ClassroomObservation> = {
      actionItems: nextActions,
      followUpRequired: nextFollowUpRequired,
      followUpDate: nextFollowUpDate,
      status:
        obs.status === 'closed'
          ? 'closed'
          : nextFollowUpRequired
            ? 'follow_up_open'
            : obs.acknowledged
              ? 'acknowledged'
              : 'released',
      updatedAt: nowIso,
    };
    batch.set(ref, updated, { merge: true });
    batch.set(db.collection('auditLogs').doc(), {
      schoolId: caller.schoolId,
      userId: caller.uid,
      userName: caller.name,
      action: 'UPDATE_OBSERVATION_ACTIONS',
      details: `Updated improvement actions / follow-up outcomes on observation ${obs.id} (${nextActions.length} action item(s)).`,
      timestamp: FieldValue.serverTimestamp(),
    });
    if (!(await batch.commit())) return concurrentModification();
    return NextResponse.json({ ok: true, observation: { ...obs, ...updated } });
  }

  // 4c. TOBS-20: CONTROLLED, AUDIT-LOGGED RATING CORRECTION ON RELEASED RECORD
  if (action === 'correct_rating') {
    if (!canManage) {
      return NextResponse.json({ error: 'Only authorised management within scope may correct a released rating.' }, { status: 403 });
    }
    if (!RELEASED_STATUSES.has(obs.status)) {
      return NextResponse.json({ error: 'Use save_draft to edit ratings before release.' }, { status: 400 });
    }
    const domainId = String(body.domainId || '').trim();
    const reason = String(body.reason || '').trim().slice(0, 500);
    const rawNewRating = body.newRating;
    const targetDomain = (obs.rubricSnapshot?.domains || []).find((d) => d.id === domainId);
    if (!targetDomain) {
      return NextResponse.json({ error: 'Valid rubric domainId is required.' }, { status: 400 });
    }
    if (!reason) {
      return NextResponse.json({ error: 'A clear documented reason is required to correct a released rating.' }, { status: 400 });
    }
    const validNumeric =
      typeof rawNewRating === 'number' && Number.isInteger(rawNewRating) && rawNewRating >= 1 && rawNewRating <= 5;
    const validSpecial = rawNewRating === 'not_observed' || rawNewRating === 'not_applicable';
    if (!validNumeric && !validSpecial) {
      return NextResponse.json(
        { error: 'newRating must be an integer 1-5, "not_observed", or "not_applicable".' },
        { status: 400 }
      );
    }
    const newRating = rawNewRating as DomainRatingValue;
    const exclusionReason = typeof body.exclusionReason === 'string' ? body.exclusionReason.trim().slice(0, 400) : '';
    if (newRating === 'not_applicable' && !exclusionReason) {
      return NextResponse.json(
        { error: 'An exclusionReason is required when changing a domain rating to Not Applicable.' },
        { status: 400 }
      );
    }

    const existingEntry = (obs.domainRatings || []).find((r) => r.domainId === domainId);
    const oldRating: DomainRatingValue | null = existingEntry ? existingEntry.rating : null;
    const oldScoreDisplay = obs.scoring?.weightedScoreDisplay ?? null;

    const mergedRawRatings = (obs.rubricSnapshot?.domains || []).map((d) => {
      const cur = (obs.domainRatings || []).find((r) => r.domainId === d.id);
      if (d.id !== domainId) {
        return cur || { domainId: d.id, rating: null, evidence: '' };
      }
      const nextEvidence =
        typeof body.evidence === 'string' && body.evidence.trim()
          ? body.evidence.trim().slice(0, 2000)
          : cur?.evidence || '';
      return {
        domainId: d.id,
        rating: newRating,
        evidence: nextEvidence,
        ...(newRating === 'not_applicable' || newRating === 'not_observed'
          ? { exclusionReason: exclusionReason || cur?.exclusionReason || '' }
          : {}),
      };
    });

    const domainRatings = sanitizeDomainRatings(obs.rubricSnapshot, mergedRawRatings);
    const scoring = computeObservationScore(obs.rubricSnapshot, domainRatings);
    if (!scoring.canReleaseFormally) {
      return NextResponse.json(
        {
          error:
            scoring.releaseBlockers[0] ||
            'Rating correction would reduce assessed coverage below the formal release threshold.',
          blockers: scoring.releaseBlockers,
          scoring,
        },
        { status: 400 }
      );
    }

    const nextVersion = (obs.version || 1) + 1;
    const summaryText = `Corrected "${targetDomain.name}" rating from ${oldRating ?? 'unanswered'} to ${newRating} (weighted score ${oldScoreDisplay ?? 'N/A'}% → ${scoring.weightedScoreDisplay ?? 'N/A'}%).`;
    const amendment: ObservationAmendment = {
      id: `amd_${crypto.randomBytes(4).toString('hex')}`,
      version: nextVersion,
      amendedAt: nowIso,
      amendedByUid: caller.uid,
      amendedByName: caller.name,
      reason,
      summary: summaryText,
      materialChange: true,
      ratingCorrection: {
        domainId: targetDomain.id,
        domainName: targetDomain.name,
        fromRating: oldRating,
        toRating: newRating,
        fromScoreDisplay: oldScoreDisplay,
        toScoreDisplay: scoring.weightedScoreDisplay,
      },
    };

    const updated: Partial<ClassroomObservation> = {
      version: nextVersion,
      domainRatings,
      scoring,
      amendments: [...(obs.amendments || []), amendment],
      materialAmendmentSinceAck: obs.acknowledged ? true : obs.materialAmendmentSinceAck,
      updatedAt: nowIso,
    };

    batch.set(ref, updated, { merge: true });
    batch.set(db.collection('auditLogs').doc(), {
      schoolId: caller.schoolId,
      userId: caller.uid,
      userName: caller.name,
      action: 'CORRECT_OBSERVATION_RATING',
      details: `v${nextVersion} rating correction on observation ${obs.id}: ${summaryText} Reason: ${reason}`,
      timestamp: FieldValue.serverTimestamp(),
    });
    if (!(await batch.commit())) return concurrentModification();
    return NextResponse.json({ ok: true, observation: { ...obs, ...updated } });
  }

  // 4d. TEACHER IMPROVEMENT-ACTION PROGRESS (audit TOBS-25)
  // The observed teacher records progress on their improvement actions at any time after release WITHOUT
  // re-acknowledging: acknowledgement fields, acknowledgement history and the material-amendment flag are untouched
  // (before, progress could only be saved through teacher_response, which re-acknowledged the record and cleared the
  // re-acknowledgement request raised by a rating correction).
  if (action === 'teacher_action_progress') {
    if (obs.teacherId !== caller.uid) {
      return NextResponse.json({ error: 'Only the observed teacher may update their action progress.' }, { status: 403 });
    }
    if (!RELEASED_STATUSES.has(obs.status) || obs.status === 'closed') {
      return NextResponse.json({ error: 'Progress can be recorded only on a released, open observation.' }, { status: 409 });
    }
    if (!Array.isArray(body.actionProgress) || body.actionProgress.length === 0) {
      return NextResponse.json({ error: 'actionProgress is required.' }, { status: 400 });
    }
    const progressMap = new Map<string, { status?: unknown; completionEvidence?: unknown }>();
    for (const p of body.actionProgress.slice(0, 12)) {
      if (p && typeof p === 'object' && typeof p.id === 'string') progressMap.set(p.id, p);
    }
    let changed = 0;
    const actionItems = (obs.actionItems || []).map((item) => {
      const upd = progressMap.get(item.id);
      if (!upd) return item;
      const status =
        upd.status === 'open' || upd.status === 'in_progress' || upd.status === 'completed' ? upd.status : item.status;
      const completionEvidence =
        typeof upd.completionEvidence === 'string' ? upd.completionEvidence.trim().slice(0, 500) : item.completionEvidence || '';
      if (status === item.status && completionEvidence === (item.teacherProgressNote || item.completionEvidence || '')) return item;
      changed++;
      return {
        ...item,
        status,
        ...(completionEvidence
          ? {
              completionEvidence,
              teacherProgressNote: completionEvidence,
              teacherProgressUpdatedAt: nowIso,
              teacherProgressUpdatedBy: caller.name,
            }
          : {}),
        teacherUpdatedAt: nowIso,
      };
    });
    if (changed === 0) {
      return NextResponse.json({ ok: true, observation: obs, unchanged: true });
    }
    const updated: Partial<ClassroomObservation> = { actionItems, updatedAt: nowIso };
    batch.set(ref, updated, { merge: true });
    batch.set(db.collection('auditLogs').doc(), {
      schoolId: caller.schoolId,
      userId: caller.uid,
      userName: caller.name,
      action: 'UPDATE_OBSERVATION_ACTION_PROGRESS',
      details: `Teacher updated progress on ${changed} improvement action(s) of observation ${obs.id}.`,
      timestamp: FieldValue.serverTimestamp(),
    });
    if (!(await batch.commit())) return concurrentModification();
    return NextResponse.json({ ok: true, observation: { ...obs, ...updated } });
  }

  // 5. CLOSE OBSERVATION
  if (action === 'close') {
    if (!canManage) {
      return NextResponse.json({ error: 'Only authorised management within scope may close observations.' }, { status: 403 });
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
    if (!(await batch.commit())) return concurrentModification();
    return NextResponse.json({ ok: true, observation: { ...obs, status: 'closed', updatedAt: nowIso } });
  }

  return NextResponse.json({ error: `Unsupported action "${action}".` }, { status: 400 });
}
