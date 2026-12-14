/**
 * GAM EDU Smart School Bell — Core Data Contracts & Types
 *
 * Designed around three equipment pathways:
 *  - Pathway A ('computer-audio'): Existing Windows/desktop PC + speakers/PA amplifier (primary, supported now)
 *  - Pathway B ('android-kiosk'): Architectural provision for dedicated Android device (deferred native app)
 *  - Pathway C ('hardware-relay'): Architectural adapter provision for electrician-installed relay/siren (future)
 */

export type BellEquipmentPathway = 'computer-audio' | 'android-kiosk' | 'hardware-relay';

export type BellScheduleTemplateType =
  | 'normal'
  | 'friday'
  | 'boarding'
  | 'examination'
  | 'weekend'
  | 'special_event'
  | 'custom';

export type BuiltInBellSoundId =
  | 'traditional-bell'
  | 'single-short-bell'
  | 'double-bell'
  | 'triple-bell'
  | 'long-bell'
  | 'gentle-chime'
  | 'electronic-bell'
  | 'routine-siren';

export type BellSoundId = BuiltInBellSoundId | `custom:${string}`;

export interface BuiltInSoundSpec {
  id: BuiltInBellSoundId;
  name: string;
  description: string;
  defaultDurationSeconds: number;
  category: 'bell' | 'chime' | 'electronic' | 'routine-siren';
  distinctFromFireAlarmNote: string;
}

export interface CustomAudioAsset {
  id: string;
  name: string;
  kind: 'bell' | 'announcement';
  mimeType: 'audio/wav' | 'audio/mpeg' | 'audio/ogg';
  sizeBytes: number;
  durationSeconds: number;
  storageUrl?: string;
  sha256?: string;
  uploadedAt: string;
  uploadedBy: string;
  transcript?: string;
}

export interface BellScheduleEntry {
  id: string;
  activityName: string;
  /** 24-hour HH:mm format in the school's configured time zone */
  time: string;
  /** ISO weekdays: 1 = Monday ... 7 = Sunday */
  daysOfWeek: number[];
  soundId: BellSoundId;
  /** Bounded 1–30 seconds */
  durationSeconds: number;
  /** 0–100 */
  volume: number;
  active: boolean;
  /** Optional yyyy-MM-dd inclusive start date */
  startDate?: string;
  /** Optional yyyy-MM-dd inclusive end date */
  endDate?: string;
  /** Optional campus or school section label */
  section?: string;
  /** Optional prerecorded announcement text/reference (never invokes AI at playback) */
  announcementNote?: string;
}

export interface BellSchedule {
  id: string;
  name: string;
  templateType: BellScheduleTemplateType;
  description?: string;
  active: boolean;
  /** Higher priority wins when two schedules apply on the same day (e.g., Friday > Normal, Exam > Friday) */
  priority: number;
  /** Optional yyyy-MM-dd date window for temporary schedules (e.g., Exam week) */
  startDate?: string;
  endDate?: string;
  /** Optional ISO weekdays filter for the whole schedule (1..7) */
  daysOfWeek?: number[];
  entries: BellScheduleEntry[];
  updatedAt?: string;
}

export interface BellCalendarOverride {
  id: string;
  name: string;
  startDate: string; // yyyy-MM-dd
  endDate: string;   // yyyy-MM-dd
  mode: 'suspend_all' | 'use_schedule';
  scheduleId?: string;
  reason?: string;
  createdBy?: string;
  createdAt?: string;
}

export interface ManualBellCommand {
  id: string;
  action: 'ring_now' | 'test_sound' | 'stop_sound';
  soundId?: BellSoundId;
  durationSeconds?: number;
  volume?: number;
  issuedAt: string;
  expiresAt: string;
  issuedByUid: string;
  issuedByName: string;
}

export interface SchoolBellConfig {
  schoolId: string;
  enabled: boolean;
  timeZone: string; // Defaults to 'Africa/Accra'
  respectAcademicCalendar: boolean;
  suspendOnWeekends: boolean;
  paused: boolean;
  pausedReason?: string;
  pausedUntil?: string | null;
  mutedUntil?: string | null;
  /** Event key skipped once: yyyy-MM-dd|scheduleId|entryId|HH:mm */
  skippedEventKey?: string | null;
  /** Maximum days a local controller may execute cached schedules without re-validating revocation */
  maxOfflineLeaseDays: number;
  schedules: BellSchedule[];
  overrides: BellCalendarOverride[];
  customAudio: CustomAudioAsset[];
  pendingManualCommand?: ManualBellCommand | null;
  lastManualRingAt?: string | null;
  configVersion: number;
  updatedAt?: string;
  updatedBy?: string;
}

export interface BellControllerDevice {
  id: string;
  schoolId: string;
  deviceName: string;
  locationLabel?: string;
  zone?: string;
  pathway: BellEquipmentPathway;
  status: 'active' | 'revoked';
  isPrimary: boolean;
  osInfo?: string;
  appVersion?: string;
  audioReady?: boolean;
  offlineCacheReady?: boolean;
  lastSeenAt?: string | null;
  lastSyncAt?: string | null;
  lastSyncVersion?: number;
  lastError?: string | null;
  pairedAt: string;
  pairedByUid: string;
  pairedByName: string;
  revokedAt?: string | null;
  revokedByUid?: string | null;
  revokedByName?: string | null;
}

export type BellLogKind =
  | 'scheduled_ring'
  | 'manual_ring'
  | 'test_sound'
  | 'stop_sound'
  | 'missed'
  | 'suppressed'
  | 'schedule_change'
  | 'pause'
  | 'resume'
  | 'pair_device'
  | 'revoke_device'
  | 'sync_error'
  | 'audio_error';

export type BellPlaybackOutcome =
  | 'software_reported_played'
  | 'software_reported_stopped'
  | 'audio_error'
  | 'suppressed'
  | 'missed'
  | 'n/a';

export interface BellActivityLog {
  id: string;
  schoolId: string;
  kind: BellLogKind;
  /** Explicitly distinguishes software-reported playback from physically confirmed loudspeaker output */
  outcome: BellPlaybackOutcome;
  summary: string;
  eventKey?: string;
  activityName?: string;
  soundId?: string;
  deviceId?: string;
  deviceName?: string;
  actorUid?: string;
  actorName?: string;
  timestamp: string;
}

export interface BellScheduleConflict {
  dayOfWeek: number;
  entryAId: string;
  entryAName: string;
  entryATime: string;
  entryBId: string;
  entryBName: string;
  entryBTime: string;
  scheduleAName: string;
  scheduleBName: string;
  reason: string;
}

/**
 * Abstract output adapter interface so scheduling is cleanly decoupled from audio/hardware output.
 * Allows Pathway A (PC audio), Pathway B (Android kiosk), and Pathway C (electrician-installed relay)
 * to share the exact same scheduling engine.
 */
export interface BellOutputAdapter {
  readonly pathway: BellEquipmentPathway;
  isReady(): Promise<boolean>;
  play(params: {
    soundId: BellSoundId;
    durationSeconds: number;
    volume: number;
    localFilePath?: string;
  }): Promise<{ ok: boolean; softwareReported: boolean; error?: string }>;
  stop(): Promise<void>;
}
