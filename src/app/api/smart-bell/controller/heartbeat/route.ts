import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import {
  appendBellLog,
  authenticateControllerRequest,
  BELL_DEVICES_COLLECTION,
} from '@/lib/smart-bell/server';
import type { BellLogKind, BellPlaybackOutcome } from '@/lib/smart-bell/types';

const ALLOWED_KINDS = new Set<BellLogKind>([
  'scheduled_ring',
  'manual_ring',
  'test_sound',
  'stop_sound',
  'missed',
  'suppressed',
  'sync_error',
  'audio_error',
]);

const ALLOWED_OUTCOMES = new Set<BellPlaybackOutcome>([
  'software_reported_played',
  'software_reported_stopped',
  'audio_error',
  'suppressed',
  'missed',
  'n/a',
]);

export async function POST(req: Request) {
  try {
    const authRes = await authenticateControllerRequest(req);
    if (!authRes.ok) {
      return NextResponse.json({ error: authRes.error, code: authRes.code }, { status: authRes.status });
    }
    const { controller } = authRes;
    const body = await req.json().catch(() => ({}));

    const db = getAdminDb();
    await db
      .collection(BELL_DEVICES_COLLECTION)
      .doc(controller.deviceId)
      .set(
        {
          lastSeenAt: FieldValue.serverTimestamp(),
          osInfo: typeof body.osInfo === 'string' ? body.osInfo.slice(0, 100) : undefined,
          appVersion: typeof body.appVersion === 'string' ? body.appVersion.slice(0, 40) : undefined,
          audioReady: typeof body.audioReady === 'boolean' ? body.audioReady : true,
          offlineCacheReady: typeof body.offlineCacheReady === 'boolean' ? body.offlineCacheReady : true,
          lastSyncVersion: typeof body.lastSyncVersion === 'number' ? body.lastSyncVersion : undefined,
          lastError: typeof body.lastError === 'string' ? body.lastError.slice(0, 200) : null,
        },
        { merge: true }
      );

    // Bounded batch of local events (max 20 per heartbeat to protect Firestore write costs)
    const events = Array.isArray(body.events) ? body.events.slice(0, 20) : [];
    for (const ev of events) {
      if (!ev || typeof ev !== 'object') continue;
      const kind = ALLOWED_KINDS.has(ev.kind) ? (ev.kind as BellLogKind) : 'scheduled_ring';
      const outcome = ALLOWED_OUTCOMES.has(ev.outcome)
        ? (ev.outcome as BellPlaybackOutcome)
        : 'software_reported_played';
      await appendBellLog({
        schoolId: controller.schoolId,
        kind,
        outcome,
        summary: String(ev.summary || 'Controller event').slice(0, 300),
        eventKey: typeof ev.eventKey === 'string' ? ev.eventKey.slice(0, 160) : undefined,
        activityName: typeof ev.activityName === 'string' ? ev.activityName.slice(0, 100) : undefined,
        soundId: typeof ev.soundId === 'string' ? ev.soundId.slice(0, 60) : undefined,
        deviceId: controller.deviceId,
        deviceName: controller.deviceName,
        timestampIso: typeof ev.timestamp === 'string' ? ev.timestamp : undefined,
      });
    }

    return NextResponse.json({
      ok: true,
      serverTimeIso: new Date().toISOString(),
      acceptedEvents: events.length,
    });
  } catch {
    return NextResponse.json({ error: 'Heartbeat failed.' }, { status: 500 });
  }
}
