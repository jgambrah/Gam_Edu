import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '@/lib/firebaseAdmin';

const MAX_BODY_BYTES = 16 * 1024;

/**
 * Persistent, server-authorised Teacher / Staff Appraisal Acknowledgement endpoint.
 *
 * Security guarantees:
 *  - Verifies Firebase ID token on the server.
 *  - Verifies caller is the exact `staffId` of the target `performanceReviews/{reviewId}`
 *    and belongs to the exact same `schoolId`.
 *  - Never allows the staff member to modify `rating`, `metrics`, `strengths`,
 *    `improvementAreas`, `goals`, or `reviewerId`.
 *  - Persists acknowledgement status (with or without comments), timestamp, optional response,
 *    and applicable appraisal version, plus writes an auditLogs entry in the same batch.
 */
export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('authorization') || req.headers.get('Authorization') || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match?.[1]) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Request payload too large.' }, { status: 413 });
    }
    let body: any;
    try {
      body = JSON.parse(raw);
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
    }

    const reviewId = typeof body?.reviewId === 'string' ? body.reviewId.trim() : '';
    const staffComments =
      typeof body?.staffComments === 'string' ? body.staffComments.trim().slice(0, 1500) : '';
    if (!reviewId) {
      return NextResponse.json({ error: 'reviewId is required.' }, { status: 400 });
    }

    const decoded = await getAdminAuth().verifyIdToken(match[1].trim());
    const callerUid = decoded.uid;

    const db = getAdminDb();
    const [userSnap, reviewSnap] = await Promise.all([
      db.collection('users').doc(callerUid).get(),
      db.collection('performanceReviews').doc(reviewId).get(),
    ]);

    if (!reviewSnap.exists) {
      return NextResponse.json({ error: 'Appraisal record not found.' }, { status: 404 });
    }
    const userData = userSnap.data() || {};
    const reviewData = reviewSnap.data() || {};

    const callerSchoolId = String(userData.schoolId || '');
    const reviewSchoolId = String(reviewData.schoolId || '');
    if (!callerSchoolId || !reviewSchoolId || callerSchoolId !== reviewSchoolId) {
      return NextResponse.json({ error: 'Cross-school access denied.' }, { status: 403 });
    }
    if (String(reviewData.staffId || '') !== callerUid) {
      return NextResponse.json(
        { error: 'Only the appraised staff member may acknowledge this appraisal.' },
        { status: 403 }
      );
    }

    const appraisalVersion = Number(reviewData.appraisalVersion || 1);

    // Duplicate submissions (audit APR-AUD-01): an appraisal version is acknowledged once. A second request for
    // the same version must not overwrite the original timestamp or comments; it returns the stored record.
    if (reviewData.acknowledged === true && Number(reviewData.acknowledgedVersion || 1) === appraisalVersion) {
      return NextResponse.json(
        {
          error: 'This appraisal version has already been acknowledged.',
          alreadyAcknowledged: true,
          acknowledgementStatus: reviewData.acknowledgementStatus || null,
          acknowledgedAt: reviewData.acknowledgedAtIso || null,
          acknowledgedVersion: appraisalVersion,
          staffComments: reviewData.staffComments || '',
        },
        { status: 409 }
      );
    }
    // A re-acknowledgement of an amended appraisal keeps the earlier acknowledgement on record.
    const acknowledgementHistory = [
      ...(Array.isArray(reviewData.acknowledgementHistory) ? reviewData.acknowledgementHistory : []),
      ...(reviewData.acknowledged === true
        ? [
            {
              acknowledgedAtIso: reviewData.acknowledgedAtIso || null,
              acknowledgedVersion: Number(reviewData.acknowledgedVersion || 1),
              acknowledgementStatus: reviewData.acknowledgementStatus || null,
              staffComments: reviewData.staffComments || '',
            },
          ]
        : []),
    ]; // Audit TOBS-33: every earlier acknowledgement is kept (no truncation).
    const acknowledgementStatus = staffComments
      ? 'acknowledged_with_comments'
      : 'acknowledged_without_comments';
    const acknowledgedAtIso = new Date().toISOString();

    const batch = db.batch();
    batch.set(
      reviewSnap.ref,
      {
        acknowledged: true,
        acknowledgementStatus,
        acknowledgedAt: FieldValue.serverTimestamp(),
        acknowledgedAtIso,
        acknowledgedByUid: callerUid,
        acknowledgedVersion: appraisalVersion,
        acknowledgementHistory,
        staffComments,
      },
      { merge: true }
    );
    batch.set(db.collection('auditLogs').doc(), {
      schoolId: reviewSchoolId,
      userId: callerUid,
      userName: decoded.name || decoded.email || callerUid,
      action: 'ACKNOWLEDGE_STAFF_APPRAISAL',
      details: `Staff acknowledged appraisal ${reviewId} (v${appraisalVersion}, ${acknowledgementStatus}).`,
      timestamp: FieldValue.serverTimestamp(),
    });
    await batch.commit();

    return NextResponse.json({
      ok: true,
      reviewId,
      staffId: callerUid,
      acknowledgementStatus,
      acknowledgedAt: acknowledgedAtIso,
      acknowledgedVersion: appraisalVersion,
      staffComments,
    });
  } catch (err: any) {
    if (err?.code?.startsWith?.('auth/')) {
      return NextResponse.json({ error: 'Invalid or expired authentication token.' }, { status: 401 });
    }
    return NextResponse.json({ error: 'Failed to record appraisal acknowledgement.' }, { status: 500 });
  }
}
