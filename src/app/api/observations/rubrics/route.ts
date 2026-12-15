import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import {
  authenticateObservationCaller,
  loadSchoolRubrics,
  RUBRICS_COLLECTION,
} from '@/lib/observations/server';
import { validateObservationRubric } from '@/lib/observations/scoring';
import type { ObservationRubric } from '@/lib/observations/types';

export async function GET(req: Request) {
  const authRes = await authenticateObservationCaller(req);
  if (!authRes.ok) {
    return NextResponse.json({ error: authRes.error }, { status: authRes.status });
  }
  const rubrics = await loadSchoolRubrics(authRes.caller.schoolId);
  return NextResponse.json({ ok: true, rubrics });
}

export async function POST(req: Request) {
  const authRes = await authenticateObservationCaller(req);
  if (!authRes.ok) {
    return NextResponse.json({ error: authRes.error }, { status: authRes.status });
  }
  const { caller } = authRes;
  if (!caller.isManagementObserver) {
    return NextResponse.json(
      { error: 'Only authorised school administrators or supervisors may configure observation rubrics.' },
      { status: 403 }
    );
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const rubricId =
    typeof body.id === 'string' && body.id.trim()
      ? body.id.trim().slice(0, 80)
      : `custom-rubric-${Date.now()}`;

  const db = getAdminDb();
  const ref = db.collection(RUBRICS_COLLECTION).doc(`${caller.schoolId}_${rubricId}`);
  const prevSnap = await ref.get();
  const prevVerNum = prevSnap.exists ? Number(prevSnap.data()?.versionNumber || 1) : 0;
  const nextVerNum = prevVerNum + 1;

  const rubric: ObservationRubric = {
    id: rubricId,
    schoolId: caller.schoolId,
    name: String(body.name || '').trim().slice(0, 120),
    version: `school-custom/${nextVerNum}`,
    levelPreset: body.levelPreset || 'general',
    isWalkthrough: Boolean(body.isWalkthrough),
    minCoveragePercent: Math.max(20, Math.min(100, Number(body.minCoveragePercent) || 60)),
    domains: Array.isArray(body.domains) ? body.domains : [],
    active: body.active !== false,
    updatedAt: new Date().toISOString(),
    updatedBy: caller.name,
  };

  const validation = validateObservationRubric(rubric);
  if (!validation.valid) {
    return NextResponse.json({ error: validation.errors[0], errors: validation.errors }, { status: 400 });
  }

  const batch = db.batch();
  batch.set(ref, { ...rubric, versionNumber: nextVerNum });
  batch.set(db.collection('auditLogs').doc(), {
    schoolId: caller.schoolId,
    userId: caller.uid,
    userName: caller.name,
    action: 'SAVE_OBSERVATION_RUBRIC',
    details: `Saved observation rubric "${rubric.name}" (${rubric.version}).`,
    timestamp: FieldValue.serverTimestamp(),
  });
  await batch.commit();

  return NextResponse.json({ ok: true, rubric });
}
