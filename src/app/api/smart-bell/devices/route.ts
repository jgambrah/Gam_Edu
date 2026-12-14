import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { requireSchoolAdmin, AuthError } from '@/lib/admin-guard';
import {
  appendBellLog,
  BELL_DEVICES_COLLECTION,
  generateDeviceToken,
  loadSchoolBellDevices,
} from '@/lib/smart-bell/server';
import type { BellEquipmentPathway } from '@/lib/smart-bell/types';

const ALLOWED_PATHWAYS = new Set<BellEquipmentPathway>(['computer-audio', 'android-kiosk', 'hardware-relay']);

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
    const db = getAdminDb();

    if (action === 'pair') {
      const deviceName = String(body.deviceName || '').trim().slice(0, 80);
      if (!deviceName) {
        return NextResponse.json({ error: 'Device name is required.' }, { status: 400 });
      }
      const locationLabel = String(body.locationLabel || '').trim().slice(0, 80);
      const zone = String(body.zone || 'Main Campus').trim().slice(0, 60) || 'Main Campus';
      const pathway: BellEquipmentPathway = ALLOWED_PATHWAYS.has(body.pathway)
        ? body.pathway
        : 'computer-audio';
      const makePrimary = body.makePrimary !== false;

      const { rawToken, tokenHash } = generateDeviceToken();
      const deviceRef = db.collection(BELL_DEVICES_COLLECTION).doc();

      // Prevent duplicate playback: only ONE active primary controller per school+zone
      const batch = db.batch();
      let staleOfflinePrimaryWarning: string | null = null;
      if (makePrimary) {
        const existingActive = await db
          .collection(BELL_DEVICES_COLLECTION)
          .where('schoolId', '==', schoolId)
          .where('status', '==', 'active')
          .get();
        existingActive.docs.forEach((doc) => {
          const d = doc.data();
          if ((d.zone || 'Main Campus') === zone && d.isPrimary) {
            batch.update(doc.ref, { isPrimary: false });
            const lastSeenMs = d.lastSeenAt?.toDate ? d.lastSeenAt.toDate().getTime() : 0;
            const isOffline = !lastSeenMs || Date.now() - lastSeenMs > 5 * 60_000;
            if (isOffline) {
              staleOfflinePrimaryWarning =
                `Previous primary controller "${d.deviceName}" appears offline. Until it reconnects (or its offline lease expires), it may still ring from its local cache. Please Revoke it and stop/disconnect the old PC to prevent duplicate bells.`;
            }
          }
        });
      }

      batch.set(deviceRef, {
        schoolId,
        deviceName,
        locationLabel,
        zone,
        pathway,
        status: 'active',
        isPrimary: makePrimary,
        tokenHash,
        pairedAt: FieldValue.serverTimestamp(),
        pairedByUid: admin.uid,
        pairedByName: admin.name || admin.uid,
        lastSeenAt: null,
        lastSyncAt: null,
        lastSyncVersion: 0,
      });
      await batch.commit();

      await appendBellLog({
        schoolId,
        kind: 'pair_device',
        outcome: 'n/a',
        summary: `Paired controller "${deviceName}" (${pathway}, zone: ${zone}${makePrimary ? ', Primary' : ', Standby'}).`,
        deviceId: deviceRef.id,
        deviceName,
        actorUid: admin.uid,
        actorName: admin.name || admin.uid,
      });

      const devices = await loadSchoolBellDevices(schoolId);
      return NextResponse.json({
        ok: true,
        deviceId: deviceRef.id,
        // Shown ONCE at pairing; only SHA-256 hash is stored in Firestore
        oneTimeToken: rawToken,
        staleOfflinePrimaryWarning,
        pairingBundle: {
          schoolId,
          deviceId: deviceRef.id,
          deviceName,
          zone,
          pathway,
          token: rawToken,
        },
        devices,
      });
    }

    if (action === 'revoke') {
      const deviceId = String(body.deviceId || '').trim();
      if (!deviceId) {
        return NextResponse.json({ error: 'deviceId is required.' }, { status: 400 });
      }
      const ref = db.collection(BELL_DEVICES_COLLECTION).doc(deviceId);
      const snap = await ref.get();
      if (!snap.exists || snap.data()?.schoolId !== schoolId) {
        return NextResponse.json({ error: 'Controller device not found for this school.' }, { status: 404 });
      }
      const devName = String(snap.data()?.deviceName || deviceId);
      await ref.update({
        status: 'revoked',
        isPrimary: false,
        revokedAt: FieldValue.serverTimestamp(),
        revokedByUid: admin.uid,
        revokedByName: admin.name || admin.uid,
      });

      await appendBellLog({
        schoolId,
        kind: 'revoke_device',
        outcome: 'n/a',
        summary: `Revoked controller "${devName}". Device token immediately invalidated.`,
        deviceId,
        deviceName: devName,
        actorUid: admin.uid,
        actorName: admin.name || admin.uid,
      });

      const devices = await loadSchoolBellDevices(schoolId);
      return NextResponse.json({ ok: true, devices });
    }

    if (action === 'set_primary') {
      const deviceId = String(body.deviceId || '').trim();
      if (!deviceId) {
        return NextResponse.json({ error: 'deviceId is required.' }, { status: 400 });
      }
      const ref = db.collection(BELL_DEVICES_COLLECTION).doc(deviceId);
      const snap = await ref.get();
      if (!snap.exists || snap.data()?.schoolId !== schoolId || snap.data()?.status !== 'active') {
        return NextResponse.json({ error: 'Active controller device not found.' }, { status: 404 });
      }
      const targetZone = snap.data()?.zone || 'Main Campus';
      const activeSnap = await db
        .collection(BELL_DEVICES_COLLECTION)
        .where('schoolId', '==', schoolId)
        .where('status', '==', 'active')
        .get();
      const batch = db.batch();
      activeSnap.docs.forEach((doc) => {
        if ((doc.data().zone || 'Main Campus') === targetZone) {
          batch.update(doc.ref, { isPrimary: doc.id === deviceId });
        }
      });
      await batch.commit();

      const devices = await loadSchoolBellDevices(schoolId);
      return NextResponse.json({ ok: true, devices });
    }

    return NextResponse.json({ error: `Unsupported action "${action}".` }, { status: 400 });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: 'Device operation failed.' }, { status: 500 });
  }
}
