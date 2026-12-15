import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '@/lib/firebaseAdmin';
import {
  isDelegatedAdminRole,
  isSchoolOwnerRole,
  PLATFORM_SUPER_ADMIN_UIDS,
} from '@/lib/role-security';

const MAX_BODY_BYTES = 16 * 1024;

/**
 * Audited, versioned Staff Appraisal amendment route (TOBS-28).
 *
 * Protects finalised appraisal records and frozen `observationEvidenceRefs` against silent
 * overwrite. Only a same-school Director, Owner, Administrator, or Admin (never the appraised
 * staff member themselves) may log an amendment with a mandatory documented reason.
 * Preserves the previous snapshot in `amendments[]`, increments `appraisalVersion`, and writes
 * an immutable audit log entry.
 */
export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('authorization') || req.headers.get('Authorization') || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match?.[1]) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const raw = await req.text().catch(() => '');
    if (raw.length > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Request payload too large.' }, { status: 413 });
    }
    let body: Record<string, any>;
    try {
      body = JSON.parse(raw);
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
      }
    } catch {
      return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
    }

    const reviewId = typeof body.reviewId === 'string' ? body.reviewId.trim() : '';
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 500) : '';
    if (!reviewId || !reason) {
      return NextResponse.json(
        { error: 'reviewId and a documented amendment reason are required.' },
        { status: 400 }
      );
    }

    const auth = getAdminAuth();
    const decoded = await auth.verifyIdToken(match[1].trim());
    const callerUid = decoded.uid;
    const isSuperAdmin =
      PLATFORM_SUPER_ADMIN_UIDS.has(callerUid) || decoded.role === 'super_admin';

    const db = getAdminDb();

    const result = await db.runTransaction(async (tx) => {
      const reviewRef = db.collection('performanceReviews').doc(reviewId);
      const callerUserRef = db.collection('users').doc(callerUid);
      const callerStaffRef = db.collection('staff').doc(callerUid);

      const [reviewSnap, callerUserSnap, callerStaffSnap] = await Promise.all([
        tx.get(reviewRef),
        tx.get(callerUserRef),
        tx.get(callerStaffRef),
      ]);

      if (!reviewSnap.exists) {
        return { ok: false as const, status: 404, error: 'Appraisal record not found.' };
      }

      const review = reviewSnap.data() || {};
      const callerData = {
        ...(callerUserSnap.exists ? callerUserSnap.data() || {} : {}),
        ...(callerStaffSnap.exists ? callerStaffSnap.data() || {} : {}),
      };
      const callerRole = String(callerData.role || '').trim();
      const callerSchoolId = String(callerData.schoolId || '').trim();
      const reviewSchoolId = String(review.schoolId || '').trim();
      const callerName = String(
        decoded.name ||
          callerData.name ||
          `${callerData.firstName || ''} ${callerData.lastName || ''}`.trim() ||
          decoded.email ||
          callerUid
      );

      if (!isSuperAdmin) {
        if (!callerSchoolId || callerSchoolId !== reviewSchoolId) {
          return { ok: false as const, status: 403, error: 'Cross-school access denied.' };
        }
        if (!isSchoolOwnerRole(callerRole) && !isDelegatedAdminRole(callerRole)) {
          return {
            ok: false as const,
            status: 403,
            error: 'Only an authorised School Director, Owner, or Administrator may amend appraisals.',
          };
        }
        if (String(review.staffId || '') === callerUid) {
          return {
            ok: false as const,
            status: 403,
            error: 'Staff members cannot amend their own appraisal record.',
          };
        }
      }

      // Frozen observationEvidenceRefs can NEVER be altered or deleted via amendment
      const nowIso = new Date().toISOString();
      const currentVersion = Number(review.appraisalVersion || 1);
      const nextVersion = currentVersion + 1;

      const prevMetrics = review.metrics && typeof review.metrics === 'object' ? review.metrics : {};
      const nextMetrics =
        body.metrics && typeof body.metrics === 'object'
          ? {
              teaching: Number.isFinite(Number(body.metrics.teaching))
                ? Math.max(1, Math.min(5, Math.round(Number(body.metrics.teaching))))
                : prevMetrics.teaching ?? 3,
              punctuality: Number.isFinite(Number(body.metrics.punctuality))
                ? Math.max(1, Math.min(5, Math.round(Number(body.metrics.punctuality))))
                : prevMetrics.punctuality ?? 3,
              engagement: Number.isFinite(Number(body.metrics.engagement))
                ? Math.max(1, Math.min(5, Math.round(Number(body.metrics.engagement))))
                : prevMetrics.engagement ?? 3,
              professionalism: Number.isFinite(Number(body.metrics.professionalism))
                ? Math.max(1, Math.min(5, Math.round(Number(body.metrics.professionalism))))
                : prevMetrics.professionalism ?? 3,
            }
          : prevMetrics;

      const nextRating = Number.isFinite(Number(body.rating))
        ? Math.max(1, Math.min(5, Math.round(Number(body.rating))))
        : Number(review.rating || 3);

      const nextStrengths =
        typeof body.strengths === 'string' ? body.strengths.trim().slice(0, 2000) : String(review.strengths || '');
      const nextImprovementAreas =
        typeof body.improvementAreas === 'string'
          ? body.improvementAreas.trim().slice(0, 2000)
          : String(review.improvementAreas || '');
      const nextGoals =
        typeof body.goals === 'string' ? body.goals.trim().slice(0, 2000) : String(review.goals || '');

      const amendmentEntry = {
        id: `app_amd_${crypto.randomBytes(4).toString('hex')}`,
        version: nextVersion,
        amendedAt: nowIso,
        amendedByUid: callerUid,
        amendedByName: callerName,
        reason,
        previousSnapshot: {
          appraisalVersion: currentVersion,
          rating: Number(review.rating || 0),
          metrics: prevMetrics,
          strengths: String(review.strengths || ''),
          improvementAreas: String(review.improvementAreas || ''),
          goals: String(review.goals || ''),
        },
      };

      // Audit TOBS-33: the full amendment history is kept (earlier snapshots were dropped after 20 amendments).
      const existingAmendments = Array.isArray(review.amendments) ? review.amendments : [];
      if (existingAmendments.length >= 200) {
        return {
          ok: false as const,
          status: 409,
          error: 'This appraisal has reached the amendment limit. Record a new appraisal instead.',
        };
      }
      const updatedFields = {
        appraisalVersion: nextVersion,
        rating: nextRating,
        metrics: nextMetrics,
        strengths: nextStrengths,
        improvementAreas: nextImprovementAreas,
        goals: nextGoals,
        amendments: [...existingAmendments, amendmentEntry],
        updatedAt: nowIso,
      };

      tx.set(reviewRef, updatedFields, { merge: true });
      tx.set(db.collection('auditLogs').doc(), {
        schoolId: reviewSchoolId,
        userId: callerUid,
        userName: callerName,
        officerRole: isSuperAdmin ? 'super_admin' : callerRole,
        action: 'AMEND_STAFF_APPRAISAL',
        reviewId,
        previousVersion: currentVersion,
        newVersion: nextVersion,
        reason,
        details: `Amended appraisal ${reviewId} from v${currentVersion} to v${nextVersion} (rating ${review.rating} → ${nextRating}). Reason: ${reason}`,
        timestamp: FieldValue.serverTimestamp(),
      });

      return { ok: true as const, reviewId, appraisalVersion: nextVersion, amendment: amendmentEntry };
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result);
  } catch (err: any) {
    if (err?.code?.startsWith?.('auth/')) {
      return NextResponse.json({ error: 'Invalid or expired authentication token.' }, { status: 401 });
    }
    return NextResponse.json({ error: 'Failed to amend appraisal.' }, { status: 500 });
  }
}
