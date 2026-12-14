import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import {
  authenticateControllerRequest,
  BELL_DEVICES_COLLECTION,
  loadSchoolBellConfig,
  loadSchoolCalendarSnapshot,
} from '@/lib/smart-bell/server';
import { getZonedDateParts } from '@/lib/smart-bell/engine';

const LAST_SEEN_WRITE_THROTTLE_MS = 5 * 60_000; // Write lastSeenAt at most once every 5 minutes

/**
 * Local Controller Sync Endpoint (cost-optimised).
 * - Authenticated via Bearer device token (SHA-256 matched against schoolBellDevices).
 * - Immediately denies revoked devices with 401 DEVICE_REVOKED.
 * - Supports `?knownVersion=<n>&calendarDate=<yyyy-MM-dd>` so unchanged polls skip loading
 *   `schools`, `schoolSettings`, and `schoolCalendarDays` and return a tiny ~220-byte response.
 * - Throttles `lastSeenAt` Firestore writes to once every 5 minutes unless configVersion changed.
 */
export async function GET(req: Request) {
  try {
    const authRes = await authenticateControllerRequest(req);
    if (!authRes.ok) {
      return NextResponse.json({ error: authRes.error, code: authRes.code }, { status: authRes.status });
    }
    const { controller } = authRes;
    const { searchParams } = new URL(req.url);
    const knownVersion = Number(searchParams.get('knownVersion') || 0);
    const knownCalendarDate = (searchParams.get('calendarDate') || '').trim();

    const config = await loadSchoolBellConfig(controller.schoolId);
    const now = new Date();
    const todayStr = getZonedDateParts(now, config.timeZone).dateStr;

    // Only expose non-expired manual commands to the primary controller
    const pendingManualCommand =
      controller.isPrimary &&
      config.pendingManualCommand &&
      new Date(config.pendingManualCommand.expiresAt).getTime() > now.getTime()
        ? config.pendingManualCommand
        : null;

    const isUnchanged =
      knownVersion > 0 &&
      knownVersion === config.configVersion &&
      knownCalendarDate === todayStr &&
      !pendingManualCommand;

    // Throttle device lastSeenAt writes to once per 5 minutes (unless version changed)
    const db = getAdminDb();
    const shouldUpdateDeviceDoc =
      !isUnchanged ||
      !controller.lastSeenAtMs ||
      now.getTime() - controller.lastSeenAtMs >= LAST_SEEN_WRITE_THROTTLE_MS;

    if (shouldUpdateDeviceDoc) {
      await db
        .collection(BELL_DEVICES_COLLECTION)
        .doc(controller.deviceId)
        .set(
          {
            lastSeenAt: FieldValue.serverTimestamp(),
            lastSyncAt: FieldValue.serverTimestamp(),
            lastSyncVersion: config.configVersion,
          },
          { merge: true }
        );
    }

    if (isUnchanged) {
      return NextResponse.json({
        ok: true,
        unchanged: true,
        configVersion: config.configVersion,
        calendarDate: todayStr,
        serverTimeIso: now.toISOString(),
        controller: {
          deviceId: controller.deviceId,
          deviceName: controller.deviceName,
          schoolId: controller.schoolId,
          isPrimary: controller.isPrimary,
          pathway: controller.pathway,
        },
      });
    }

    const calendar = await loadSchoolCalendarSnapshot(controller.schoolId, config.timeZone);

    return NextResponse.json({
      ok: true,
      unchanged: false,
      configVersion: config.configVersion,
      calendarDate: todayStr,
      serverTimeIso: now.toISOString(),
      controller: {
        deviceId: controller.deviceId,
        deviceName: controller.deviceName,
        schoolId: controller.schoolId,
        isPrimary: controller.isPrimary,
        pathway: controller.pathway,
      },
      config: {
        ...config,
        pendingManualCommand,
      },
      calendar,
    });
  } catch {
    return NextResponse.json({ error: 'Controller sync failed.' }, { status: 500 });
  }
}
