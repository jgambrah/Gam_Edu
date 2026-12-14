import crypto from 'crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { createDefaultSchoolBellConfig, DEFAULT_BELL_TIMEZONE } from './templates';
import { getZonedDateParts } from './engine';
import type {
  BellActivityLog,
  BellControllerDevice,
  BellEquipmentPathway,
  BellLogKind,
  BellPlaybackOutcome,
  SchoolBellConfig,
} from './types';
import type { CalendarDayRecord } from '@/lib/school-calendar';

export const BELL_CONFIG_COLLECTION = 'schoolBellConfigs';
export const BELL_DEVICES_COLLECTION = 'schoolBellDevices';
export const BELL_LOGS_COLLECTION = 'schoolBellLogs';

export function hashDeviceToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken.trim()).digest('hex');
}

export function generateDeviceToken(): { rawToken: string; tokenHash: string } {
  const rawToken = `gbell_${crypto.randomBytes(24).toString('base64url')}`;
  return { rawToken, tokenHash: hashDeviceToken(rawToken) };
}

function toIso(v: any): string | null {
  if (!v) return null;
  if (typeof v === 'string') return v;
  if (typeof v?.toDate === 'function') return v.toDate().toISOString();
  if (typeof v?._seconds === 'number') return new Date(v._seconds * 1000).toISOString();
  return null;
}

export async function loadSchoolBellConfig(schoolId: string): Promise<SchoolBellConfig> {
  const db = getAdminDb();
  const snap = await db.collection(BELL_CONFIG_COLLECTION).doc(schoolId).get();
  if (!snap.exists) {
    return createDefaultSchoolBellConfig(schoolId);
  }
  const d = snap.data() || {};
  return {
    ...createDefaultSchoolBellConfig(schoolId),
    ...d,
    schoolId,
    timeZone: typeof d.timeZone === 'string' && d.timeZone.trim() ? d.timeZone : DEFAULT_BELL_TIMEZONE,
    schedules: Array.isArray(d.schedules) ? d.schedules : [],
    overrides: Array.isArray(d.overrides) ? d.overrides : [],
    customAudio: Array.isArray(d.customAudio) ? d.customAudio : [],
    updatedAt: toIso(d.updatedAt) || undefined,
  };
}

export async function loadSchoolBellDevices(schoolId: string): Promise<BellControllerDevice[]> {
  const db = getAdminDb();
  const snap = await db
    .collection(BELL_DEVICES_COLLECTION)
    .where('schoolId', '==', schoolId)
    .get();

  return snap.docs
    .map((doc) => {
      const d = doc.data() || {};
      return {
        id: doc.id,
        schoolId: String(d.schoolId || schoolId),
        deviceName: String(d.deviceName || 'School Bell Controller'),
        locationLabel: d.locationLabel || '',
        zone: d.zone || 'Main Campus',
        pathway: (d.pathway || 'computer-audio') as BellEquipmentPathway,
        status: (d.status === 'revoked' ? 'revoked' : 'active') as 'active' | 'revoked',
        isPrimary: Boolean(d.isPrimary),
        osInfo: d.osInfo || '',
        appVersion: d.appVersion || '',
        audioReady: typeof d.audioReady === 'boolean' ? d.audioReady : undefined,
        offlineCacheReady: typeof d.offlineCacheReady === 'boolean' ? d.offlineCacheReady : undefined,
        lastSeenAt: toIso(d.lastSeenAt),
        lastSyncAt: toIso(d.lastSyncAt),
        lastSyncVersion: typeof d.lastSyncVersion === 'number' ? d.lastSyncVersion : undefined,
        lastError: d.lastError || null,
        pairedAt: toIso(d.pairedAt) || new Date().toISOString(),
        pairedByUid: String(d.pairedByUid || ''),
        pairedByName: String(d.pairedByName || ''),
        revokedAt: toIso(d.revokedAt),
        revokedByUid: d.revokedByUid || null,
        revokedByName: d.revokedByName || null,
      };
    })
    .sort((a, b) => (b.pairedAt || '').localeCompare(a.pairedAt || ''));
}

export async function loadSchoolBellLogs(schoolId: string, limitCount = 50): Promise<BellActivityLog[]> {
  const db = getAdminDb();
  const snap = await db
    .collection(BELL_LOGS_COLLECTION)
    .where('schoolId', '==', schoolId)
    .orderBy('timestamp', 'desc')
    .limit(Math.min(100, limitCount))
    .get()
    .catch(async () => {
      // Fallback if composite index is not yet created
      const all = await db
        .collection(BELL_LOGS_COLLECTION)
        .where('schoolId', '==', schoolId)
        .limit(100)
        .get();
      return all;
    });

  return snap.docs
    .map((doc) => {
      const d = doc.data() || {};
      return {
        id: doc.id,
        schoolId: String(d.schoolId || schoolId),
        kind: (d.kind || 'scheduled_ring') as BellLogKind,
        outcome: (d.outcome || 'n/a') as BellPlaybackOutcome,
        summary: String(d.summary || ''),
        eventKey: d.eventKey || undefined,
        activityName: d.activityName || undefined,
        soundId: d.soundId || undefined,
        deviceId: d.deviceId || undefined,
        deviceName: d.deviceName || undefined,
        actorUid: d.actorUid || undefined,
        actorName: d.actorName || undefined,
        timestamp: toIso(d.timestamp) || new Date().toISOString(),
      };
    })
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, limitCount);
}

export async function appendBellLog(params: {
  schoolId: string;
  kind: BellLogKind;
  outcome: BellPlaybackOutcome;
  summary: string;
  eventKey?: string;
  activityName?: string;
  soundId?: string;
  deviceId?: string;
  deviceName?: string;
  actorUid?: string;
  actorName?: string;
  timestampIso?: string;
}): Promise<void> {
  const db = getAdminDb();
  const ts = params.timestampIso ? Timestamp.fromDate(new Date(params.timestampIso)) : FieldValue.serverTimestamp();
  await db.collection(BELL_LOGS_COLLECTION).doc().set({
    schoolId: params.schoolId,
    kind: params.kind,
    outcome: params.outcome,
    summary: params.summary.slice(0, 300),
    eventKey: params.eventKey || null,
    activityName: params.activityName || null,
    soundId: params.soundId || null,
    deviceId: params.deviceId || null,
    deviceName: params.deviceName || null,
    actorUid: params.actorUid || null,
    actorName: params.actorName || null,
    timestamp: ts,
  });
}

/**
 * Loads the school's academic calendar profile + next 30 days of `schoolCalendarDays` records
 * so both the dashboard and the offline local controller can honour holidays, closures, and vacations.
 */
export async function loadSchoolCalendarSnapshot(schoolId: string, timeZone = DEFAULT_BELL_TIMEZONE) {
  const db = getAdminDb();
  const [schoolSnap, settingsSnap] = await Promise.all([
    db.collection('schools').doc(schoolId).get(),
    db.collection('schoolSettings').doc(schoolId).get(),
  ]);
  const schoolData = schoolSnap.data() || {};
  const settingsData = settingsSnap.data() || {};

  const termStartDate =
    (typeof settingsData.termStartDate === 'string' && settingsData.termStartDate) ||
    (typeof schoolData.termStartDate === 'string' && schoolData.termStartDate) ||
    null;
  const termEndDate =
    (typeof settingsData.termEndDate === 'string' && settingsData.termEndDate) ||
    (typeof schoolData.termEndDate === 'string' && schoolData.termEndDate) ||
    null;
  const schoolWeekDays = Array.isArray(settingsData.schoolWeekDays)
    ? settingsData.schoolWeekDays
    : Array.isArray(schoolData.schoolWeekDays)
      ? schoolData.schoolWeekDays
      : [1, 2, 3, 4, 5];

  const todayStr = getZonedDateParts(new Date(), timeZone).dateStr;
  const calDaysSnap = await db
    .collection('schoolCalendarDays')
    .where('schoolId', '==', schoolId)
    .get()
    .catch(() => null);

  const dayRecords: Record<string, CalendarDayRecord> = {};
  if (calDaysSnap) {
    for (const d of calDaysSnap.docs) {
      const data = d.data() as CalendarDayRecord;
      if (data?.dateStr && data.dateStr >= todayStr) {
        dayRecords[data.dateStr] = data;
      }
    }
  }

  return {
    schoolName: String(schoolData.name || settingsData.name || 'School'),
    termStartDate,
    termEndDate,
    schoolWeekDays,
    dayRecords,
    termDatesMissing: !termStartDate || !termEndDate,
  };
}

export interface AuthenticatedController {
  deviceId: string;
  schoolId: string;
  deviceName: string;
  isPrimary: boolean;
  pathway: BellEquipmentPathway;
  lastSeenAtMs?: number | null;
}

/**
 * Authenticates a local Smart School Bell controller via `Authorization: Bearer gbell_...`.
 * Strictly enforces school isolation and immediate revocation.
 */
export async function authenticateControllerRequest(
  req: Request
): Promise<
  | { ok: true; controller: AuthenticatedController }
  | { ok: false; status: number; code: string; error: string }
> {
  const authHeader = req.headers.get('authorization') || req.headers.get('Authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match || !match[1]?.trim()) {
    return { ok: false, status: 401, code: 'MISSING_TOKEN', error: 'Controller bearer token required.' };
  }
  const tokenHash = hashDeviceToken(match[1].trim());
  const db = getAdminDb();
  const snap = await db
    .collection(BELL_DEVICES_COLLECTION)
    .where('tokenHash', '==', tokenHash)
    .limit(1)
    .get();

  if (snap.empty) {
    return { ok: false, status: 401, code: 'INVALID_TOKEN', error: 'Unrecognised controller token.' };
  }
  const doc = snap.docs[0];
  const d = doc.data() || {};
  if (d.status === 'revoked') {
    return {
      ok: false,
      status: 401,
      code: 'DEVICE_REVOKED',
      error: 'This controller device has been revoked by the school administrator.',
    };
  }
  const lastSeenIso = toIso(d.lastSeenAt);
  return {
    ok: true,
    controller: {
      deviceId: doc.id,
      schoolId: String(d.schoolId || ''),
      deviceName: String(d.deviceName || 'Bell Controller'),
      isPrimary: Boolean(d.isPrimary),
      pathway: (d.pathway || 'computer-audio') as BellEquipmentPathway,
      lastSeenAtMs: lastSeenIso ? new Date(lastSeenIso).getTime() : null,
    },
  };
}
