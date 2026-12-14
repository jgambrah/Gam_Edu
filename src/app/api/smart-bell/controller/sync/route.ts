import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import {
  authenticateControllerRequest,
  BELL_DEVICES_COLLECTION,
  loadSchoolBellConfig,
  loadSchoolCalendarSnapshot,
} from '@/lib/smart-bell/server';

/**
 * Local Controller Sync Endpoint.
 * Authenticated via Bearer device token (SHA-256 matched against schoolBellDevices).
 * Returns the school's latest schedule config + academic calendar snapshot + active manual command.
 * Immediately denies revoked devices with 401 DEVICE_REVOKED.
 */
export async function GET(req: Request) {
  try {
    const authRes = await authenticateControllerRequest(req);
    if (!authRes.ok) {
      return NextResponse.json({ error: authRes.error, code: authRes.code }, { status: authRes.status });
    }
    const { controller } = authRes;
    const config = await loadSchoolBellConfig(controller.schoolId);
    const calendar = await loadSchoolCalendarSnapshot(controller.schoolId, config.timeZone);

    // Only expose non-expired manual commands to the primary controller
    const nowMs = Date.now();
    const pendingManualCommand =
      controller.isPrimary &&
      config.pendingManualCommand &&
      new Date(config.pendingManualCommand.expiresAt).getTime() > nowMs
        ? config.pendingManualCommand
        : null;

    const db = getAdminDb();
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

    return NextResponse.json({
      ok: true,
      serverTimeIso: new Date().toISOString(),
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
