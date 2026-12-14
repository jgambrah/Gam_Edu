import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { requireSchoolAdmin, AuthError } from '@/lib/admin-guard';
import {
  appendBellLog,
  BELL_CONFIG_COLLECTION,
  loadSchoolBellConfig,
  loadSchoolBellDevices,
  loadSchoolBellLogs,
  loadSchoolCalendarSnapshot,
} from '@/lib/smart-bell/server';
import { detectScheduleConflicts, safeTimeZone, validateSchoolBellConfig } from '@/lib/smart-bell/engine';
import type { SchoolBellConfig } from '@/lib/smart-bell/types';

const MAX_BODY_BYTES = 128 * 1024;

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const schoolId = (searchParams.get('schoolId') || '').trim();
    if (!schoolId) {
      return NextResponse.json({ error: 'schoolId is required.' }, { status: 400 });
    }
    await requireSchoolAdmin(req, schoolId);

    const config = await loadSchoolBellConfig(schoolId);
    const [devices, logs, calendar] = await Promise.all([
      loadSchoolBellDevices(schoolId),
      loadSchoolBellLogs(schoolId, 60),
      loadSchoolCalendarSnapshot(schoolId, config.timeZone),
    ]);
    const conflicts = detectScheduleConflicts(config.schedules);

    return NextResponse.json({
      ok: true,
      config,
      devices,
      logs,
      calendar,
      conflicts,
      serverTimeIso: new Date().toISOString(),
    });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: 'Failed to load Smart School Bell configuration.' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Configuration payload too large.' }, { status: 413 });
    }
    let body: any;
    try {
      body = JSON.parse(raw);
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
    }
    const schoolId = typeof body?.schoolId === 'string' ? body.schoolId.trim() : '';
    if (!schoolId) {
      return NextResponse.json({ error: 'schoolId is required.' }, { status: 400 });
    }
    const admin = await requireSchoolAdmin(req, schoolId);
    const existing = await loadSchoolBellConfig(schoolId);

    const nextConfig: SchoolBellConfig = {
      schoolId,
      enabled: Boolean(body.enabled),
      timeZone: safeTimeZone(body.timeZone),
      respectAcademicCalendar: body.respectAcademicCalendar !== false,
      suspendOnWeekends: body.suspendOnWeekends !== false,
      paused: Boolean(body.paused),
      pausedReason: typeof body.pausedReason === 'string' ? body.pausedReason.trim().slice(0, 160) : '',
      pausedUntil: typeof body.pausedUntil === 'string' ? body.pausedUntil : null,
      mutedUntil: typeof body.mutedUntil === 'string' ? body.mutedUntil : null,
      skippedEventKey: typeof body.skippedEventKey === 'string' ? body.skippedEventKey : null,
      maxOfflineLeaseDays: Math.max(1, Math.min(30, Number(body.maxOfflineLeaseDays) || 14)),
      schedules: Array.isArray(body.schedules) ? body.schedules : existing.schedules,
      overrides: Array.isArray(body.overrides) ? body.overrides : existing.overrides,
      customAudio: Array.isArray(body.customAudio) ? body.customAudio : existing.customAudio,
      pendingManualCommand: existing.pendingManualCommand || null,
      lastManualRingAt: existing.lastManualRingAt || null,
      configVersion: (existing.configVersion || 0) + 1,
      updatedBy: admin.name || admin.uid,
    };

    const validation = validateSchoolBellConfig(nextConfig);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.errors[0], errors: validation.errors }, { status: 400 });
    }

    const db = getAdminDb();
    await db.collection(BELL_CONFIG_COLLECTION).doc(schoolId).set({
      ...nextConfig,
      updatedAt: FieldValue.serverTimestamp(),
    });

    const summary =
      typeof body.changeSummary === 'string' && body.changeSummary.trim()
        ? body.changeSummary.trim().slice(0, 200)
        : `Updated Smart School Bell configuration (v${nextConfig.configVersion}, enabled=${nextConfig.enabled}).`;

    await appendBellLog({
      schoolId,
      kind: 'schedule_change',
      outcome: 'n/a',
      summary,
      actorUid: admin.uid,
      actorName: admin.name || admin.uid,
    });

    const conflicts = detectScheduleConflicts(nextConfig.schedules);

    return NextResponse.json({
      ok: true,
      config: { ...nextConfig, updatedAt: new Date().toISOString() },
      conflicts,
    });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: 'Failed to save Smart School Bell configuration.' }, { status: 500 });
  }
}
