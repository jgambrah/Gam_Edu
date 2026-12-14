import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { requireSchoolAdmin, AuthError } from '@/lib/admin-guard';
import {
  appendBellLog,
  BELL_CONFIG_COLLECTION,
  loadSchoolBellConfig,
} from '@/lib/smart-bell/server';
import {
  BUILT_IN_SOUNDS,
  MANUAL_RING_COOLDOWN_MS,
  MAX_MANUAL_DURATION_SECONDS,
} from '@/lib/smart-bell/templates';
import type { BellSoundId, ManualBellCommand } from '@/lib/smart-bell/types';

const BUILT_IN_SET = new Set<string>(BUILT_IN_SOUNDS.map((s) => s.id));

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }
    const schoolId = typeof body.schoolId === 'string' ? body.schoolId.trim() : '';
    const action = typeof body.action === 'string' ? body.action.trim() : '';
    if (!schoolId || !action) {
      return NextResponse.json({ error: 'schoolId and action are required.' }, { status: 400 });
    }

    const admin = await requireSchoolAdmin(req, schoolId);
    const config = await loadSchoolBellConfig(schoolId);
    const db = getAdminDb();
    const configRef = db.collection(BELL_CONFIG_COLLECTION).doc(schoolId);
    const now = new Date();

    if (action === 'ring_now' || action === 'test_sound') {
      // Safeguard against repeated accidental activation
      if (config.lastManualRingAt) {
        const elapsed = now.getTime() - new Date(config.lastManualRingAt).getTime();
        if (elapsed >= 0 && elapsed < MANUAL_RING_COOLDOWN_MS) {
          const waitSec = Math.ceil((MANUAL_RING_COOLDOWN_MS - elapsed) / 1000);
          return NextResponse.json(
            { error: `Please wait ${waitSec}s before triggering another manual bell.` },
            { status: 429 }
          );
        }
      }

      const soundId: BellSoundId =
        typeof body.soundId === 'string' && BUILT_IN_SET.has(body.soundId)
          ? (body.soundId as BellSoundId)
          : 'traditional-bell';
      const durationSeconds = Math.max(
        1,
        Math.min(MAX_MANUAL_DURATION_SECONDS, Number(body.durationSeconds) || 4)
      );
      const volume = Math.max(0, Math.min(100, Number(body.volume) ?? 80));

      const cmd: ManualBellCommand = {
        id: `cmd_${crypto.randomBytes(6).toString('hex')}`,
        action,
        soundId,
        durationSeconds,
        volume,
        issuedAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + 45_000).toISOString(),
        issuedByUid: admin.uid,
        issuedByName: admin.name || admin.uid,
      };

      await configRef.set(
        {
          schoolId,
          pendingManualCommand: cmd,
          lastManualRingAt: now.toISOString(),
          configVersion: (config.configVersion || 0) + 1,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      await appendBellLog({
        schoolId,
        kind: action === 'ring_now' ? 'manual_ring' : 'test_sound',
        outcome: 'software_reported_played',
        summary: `${action === 'ring_now' ? 'Manual Ring Now' : 'Test Sound'} requested (${soundId}, ${durationSeconds}s, ${volume}% vol).`,
        soundId,
        actorUid: admin.uid,
        actorName: admin.name || admin.uid,
      });

      return NextResponse.json({ ok: true, command: cmd });
    }

    if (action === 'stop_sound') {
      const cmd: ManualBellCommand = {
        id: `cmd_${crypto.randomBytes(6).toString('hex')}`,
        action: 'stop_sound',
        issuedAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + 30_000).toISOString(),
        issuedByUid: admin.uid,
        issuedByName: admin.name || admin.uid,
      };
      await configRef.set(
        {
          schoolId,
          pendingManualCommand: cmd,
          configVersion: (config.configVersion || 0) + 1,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      await appendBellLog({
        schoolId,
        kind: 'stop_sound',
        outcome: 'software_reported_stopped',
        summary: 'Manual Stop Sound issued.',
        actorUid: admin.uid,
        actorName: admin.name || admin.uid,
      });
      return NextResponse.json({ ok: true, command: cmd });
    }

    if (action === 'pause') {
      const reason = String(body.reason || 'Paused manually by administrator').trim().slice(0, 160);
      const durationMinutes = Number(body.durationMinutes) || 0;
      const pausedUntil =
        durationMinutes > 0 ? new Date(now.getTime() + durationMinutes * 60_000).toISOString() : null;
      await configRef.set(
        {
          schoolId,
          paused: true,
          pausedReason: reason,
          pausedUntil,
          configVersion: (config.configVersion || 0) + 1,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      await appendBellLog({
        schoolId,
        kind: 'pause',
        outcome: 'suppressed',
        summary: `Automatic bell schedule paused (${reason}).`,
        actorUid: admin.uid,
        actorName: admin.name || admin.uid,
      });
      return NextResponse.json({ ok: true, paused: true, pausedUntil });
    }

    if (action === 'resume') {
      await configRef.set(
        {
          schoolId,
          paused: false,
          pausedReason: '',
          pausedUntil: null,
          mutedUntil: null,
          configVersion: (config.configVersion || 0) + 1,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      await appendBellLog({
        schoolId,
        kind: 'resume',
        outcome: 'n/a',
        summary: 'Automatic bell schedule resumed.',
        actorUid: admin.uid,
        actorName: admin.name || admin.uid,
      });
      return NextResponse.json({ ok: true, paused: false });
    }

    if (action === 'skip_next') {
      const eventKey = String(body.eventKey || '').trim().slice(0, 160);
      if (!eventKey) {
        return NextResponse.json({ error: 'eventKey is required to skip the next bell.' }, { status: 400 });
      }
      await configRef.set(
        {
          schoolId,
          skippedEventKey: eventKey,
          configVersion: (config.configVersion || 0) + 1,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      await appendBellLog({
        schoolId,
        kind: 'suppressed',
        outcome: 'suppressed',
        summary: `Next scheduled bell skipped (${String(body.activityName || eventKey)}).`,
        eventKey,
        actorUid: admin.uid,
        actorName: admin.name || admin.uid,
      });
      return NextResponse.json({ ok: true, skippedEventKey: eventKey });
    }

    if (action === 'mute_temp') {
      const minutes = Math.max(5, Math.min(240, Number(body.minutes) || 30));
      const mutedUntil = new Date(now.getTime() + minutes * 60_000).toISOString();
      await configRef.set(
        {
          schoolId,
          mutedUntil,
          configVersion: (config.configVersion || 0) + 1,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      await appendBellLog({
        schoolId,
        kind: 'pause',
        outcome: 'suppressed',
        summary: `Bell output muted temporarily for ${minutes} minutes.`,
        actorUid: admin.uid,
        actorName: admin.name || admin.uid,
      });
      return NextResponse.json({ ok: true, mutedUntil });
    }

    return NextResponse.json({ error: `Unsupported manual action "${action}".` }, { status: 400 });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: 'Manual control request failed.' }, { status: 500 });
  }
}
