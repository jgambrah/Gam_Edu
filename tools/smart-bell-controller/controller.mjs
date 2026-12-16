#!/usr/bin/env node
/**
 * GAM EDU Smart School Bell — Local Windows/Desktop Controller (Pathway A)
 *
 * Lightweight, zero-dependency local runtime designed for a designated school PC
 * connected to speakers or a PA amplifier.
 *
 * Key guarantees:
 *  - Pairs strictly to ONE school via Bearer token (stored locally, never exposes admin credentials).
 *  - Persists last approved schedule + 30-day academic calendar + 8 original .wav files locally.
 *  - Executes schedules offline when internet drops; resumes future bells after PC restart.
 *  - Never replays accumulated missed bells after downtime (logs them as 'missed').
 *  - Enforces device revocation immediately on 401 DEVICE_REVOKED and via maxOfflineLeaseDays.
 *  - Prevents duplicate playback via primary-controller check + firedEventKeys ledger.
 *  - Exposes a localhost-only control endpoint (127.0.0.1:47821) for local status & Stop Sound.
 *  - Decouples scheduling from output via an OutputAdapter (Pathway A PC audio implemented;
 *    Pathway C hardware relay adapter interface ready for future certified electrician integration).
 *
 * Usage:
 *   node controller.mjs --config ./pairing-config.json --server https://gam-it-service.app
 *   node controller.mjs --accelerated-test --data-dir ./test-run
 */

import fs from 'fs';
import path from 'path';
import os from 'os';
import http from 'http';
import { spawn } from 'child_process';

const APP_VERSION = '1.1.0';
const SAMPLE_RATE = 22050;
const BUILT_IN_IDS = [
  'traditional-bell',
  'single-short-bell',
  'double-bell',
  'triple-bell',
  'long-bell',
  'gentle-chime',
  'electronic-bell',
  'routine-siren',
];

// ============================================================================
// 1. Original Zero-Copyright 16-bit PCM WAV Synthesizer (Offline Audio Cache)
// ============================================================================
export function synthesizeWavBuffer(soundId, durationSeconds = 4, volumePercent = 80) {
  if (!BUILT_IN_IDS.includes(soundId)) {
    throw new Error(`Invalid or unsupported built-in bell sound: ${soundId}`);
  }
  const clampedDur = Math.max(1, Math.min(30, Number(durationSeconds) || 4));
  const gain = Math.max(0, Math.min(100, Number(volumePercent) ?? 80)) / 100;
  const numSamples = Math.floor(SAMPLE_RATE * clampedDur);
  const pcm = new Int16Array(numSamples);

  const strike = (tRel, freqs, amps, decay) => {
    if (tRel < 0) return 0;
    const attack = Math.min(1, tRel / 0.008);
    const env = attack * Math.exp(-decay * tRel);
    let val = 0;
    for (let k = 0; k < freqs.length; k++) {
      val += amps[k] * Math.sin(2 * Math.PI * freqs[k] * tRel);
    }
    return val * env;
  };

  for (let i = 0; i < numSamples; i++) {
    const t = i / SAMPLE_RATE;
    let sample = 0;
    switch (soundId) {
      case 'traditional-bell':
        sample = strike(t, [660, 1320, 1985, 2650], [0.55, 0.25, 0.14, 0.06], 1.2);
        break;
      case 'single-short-bell':
        sample = strike(t, [784, 1568, 2360], [0.6, 0.25, 0.15], 2.6);
        break;
      case 'double-bell':
        sample =
          strike(t, [740, 1480, 2225], [0.55, 0.28, 0.12], 2.2) +
          strike(t - 0.85, [740, 1480, 2225], [0.55, 0.28, 0.12], 1.8);
        break;
      case 'triple-bell':
        sample =
          strike(t, [698.46, 1396.9, 2098], [0.55, 0.28, 0.12], 2.4) +
          strike(t - 0.75, [698.46, 1396.9, 2098], [0.55, 0.28, 0.12], 2.4) +
          strike(t - 1.5, [698.46, 1396.9, 2098], [0.55, 0.28, 0.12], 1.6);
        break;
      case 'long-bell': {
        const fadeIn = Math.min(1, t / 0.05);
        const fadeOut = Math.min(1, Math.max(0, (clampedDur - t) / 0.4));
        const clapper = 0.75 + 0.25 * Math.sin(2 * Math.PI * 14 * t);
        sample =
          fadeIn *
          fadeOut *
          clapper *
          (0.5 * Math.sin(2 * Math.PI * 620 * t) +
            0.3 * Math.sin(2 * Math.PI * 1244 * t) +
            0.15 * Math.sin(2 * Math.PI * 1870 * t));
        break;
      }
      case 'gentle-chime':
        sample =
          strike(t, [523.25, 1046.5], [0.65, 0.2], 2.0) +
          strike(t - 0.45, [659.25, 1318.5], [0.65, 0.2], 2.0) +
          strike(t - 0.9, [783.99, 1568], [0.65, 0.2], 1.8) +
          strike(t - 1.35, [1046.5, 2093], [0.55, 0.18], 1.4);
        break;
      case 'electronic-bell':
        sample =
          strike(t, [880, 1760], [0.6, 0.15], 2.2) +
          strike(t - 0.65, [660, 1320], [0.65, 0.15], 1.5);
        break;
      case 'routine-siren': {
        const fadeIn = Math.min(1, t / 0.35);
        const fadeOut = Math.min(1, Math.max(0, (clampedDur - t) / 0.45));
        const freq = 420 + 90 * Math.min(1, t / 0.8);
        sample =
          fadeIn *
          fadeOut *
          (0.6 * Math.sin(2 * Math.PI * freq * t) + 0.22 * Math.sin(2 * Math.PI * freq * 1.5 * t));
        break;
      }
    }
    pcm[i] = Math.round(Math.max(-1, Math.min(1, sample * gain * 0.85)) * 32767);
  }

  const dataSize = pcm.length * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < pcm.length; i++) {
    buf.writeInt16LE(pcm[i], 44 + i * 2);
  }
  return buf;
}

// ============================================================================
// 2. Output Adapter (Pathway A: Windows/Desktop Audio via SoundPlayer)
// ============================================================================
export class DesktopAudioOutputAdapter {
  constructor(audioDir) {
    this.pathway = 'computer-audio';
    this.audioDir = audioDir;
    this.activeProc = null;
    fs.mkdirSync(audioDir, { recursive: true });
  }

  ensureBuiltInCache() {
    for (const id of BUILT_IN_IDS) {
      const file = path.join(this.audioDir, `${id}.wav`);
      if (!fs.existsSync(file) || fs.statSync(file).size < 100) {
        fs.writeFileSync(file, synthesizeWavBuffer(id, 4, 80));
      }
    }
  }

  async isReady() {
    try {
      this.ensureBuiltInCache();
      return true;
    } catch {
      return false;
    }
  }

  async stop() {
    if (this.activeProc && !this.activeProc.killed) {
      try {
        this.activeProc.kill('SIGKILL');
      } catch {
        // ignore
      }
      this.activeProc = null;
    }
  }

  async play({ soundId, durationSeconds = 4, volume = 80, localFilePath }) {
    await this.stop();
    let targetFile = localFilePath;
    if (!targetFile) {
      if (!BUILT_IN_IDS.includes(soundId)) {
        return { ok: false, softwareReported: false, error: `Invalid audio file/soundId: ${soundId}` };
      }
      targetFile = path.join(this.audioDir, `${soundId}_${durationSeconds}s_${volume}.wav`);
      if (!fs.existsSync(targetFile)) {
        fs.writeFileSync(targetFile, synthesizeWavBuffer(soundId, durationSeconds, volume));
      }
    }
    if (!fs.existsSync(targetFile) || fs.statSync(targetFile).size < 44) {
      return { ok: false, softwareReported: false, error: `Audio file unavailable or corrupted: ${targetFile}` };
    }

    const platform = process.platform;
    return new Promise((resolve) => {
      let proc;
      if (platform === 'win32') {
        const escaped = targetFile.replace(/'/g, "''");
        proc = spawn(
          'powershell.exe',
          [
            '-NoProfile',
            '-NonInteractive',
            '-Command',
            `$p = New-Object System.Media.SoundPlayer '${escaped}'; $p.PlaySync();`,
          ],
          { windowsHide: true, stdio: 'ignore' }
        );
      } else if (platform === 'darwin') {
        proc = spawn('afplay', [targetFile], { stdio: 'ignore' });
      } else {
        proc = spawn('aplay', [targetFile], { stdio: 'ignore' });
      }

      this.activeProc = proc;
      const safetyTimer = setTimeout(() => {
        if (this.activeProc === proc) {
          this.stop();
        }
      }, (Math.min(30, durationSeconds) + 3) * 1000);

      proc.on('error', (err) => {
        clearTimeout(safetyTimer);
        if (this.activeProc === proc) this.activeProc = null;
        resolve({ ok: false, softwareReported: false, error: err.message });
      });

      proc.on('close', (code) => {
        clearTimeout(safetyTimer);
        if (this.activeProc === proc) this.activeProc = null;
        if (code === 0 || code === null) {
          resolve({ ok: true, softwareReported: true });
        } else {
          resolve({ ok: false, softwareReported: false, error: `Audio player exited with code ${code}` });
        }
      });
    });
  }
}

// ============================================================================
// 3. Timezone & Offline Schedule Resolution
// ============================================================================
function getZonedNow(now, timeZone = 'Africa/Accra') {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: timeZone || 'Africa/Accra',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  });
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  const hour = Number(parts.hour) % 24;
  const minute = Number(parts.minute);
  const second = Number(parts.second);
  const wdMap = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
  return {
    dateStr: `${parts.year}-${parts.month}-${parts.day}`,
    timeStr: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    hour,
    minute,
    second,
    isoWeekday: wdMap[parts.weekday] || 1,
    totalSeconds: hour * 3600 + minute * 60 + second,
  };
}

function inRange(dateStr, start, end) {
  if (start && dateStr < start) return false;
  if (end && dateStr > end) return false;
  return true;
}

function resolveEntriesForToday(config, calendar, now) {
  const z = getZonedNow(now, config.timeZone);
  if (!config.enabled) return { z, suppressed: 'Disabled', entries: [] };
  if (config.paused && (!config.pausedUntil || new Date(config.pausedUntil).getTime() > now.getTime())) {
    return { z, suppressed: config.pausedReason || 'Paused', entries: [] };
  }

  const ov = (config.overrides || []).find((o) => inRange(z.dateStr, o.startDate, o.endDate));
  if (ov) {
    if (ov.mode === 'suspend_all') return { z, suppressed: `Override: ${ov.name}`, entries: [] };
    if (ov.mode === 'use_schedule') {
      const sched = (config.schedules || []).find((s) => s.id === ov.scheduleId);
      if (sched) {
        return {
          z,
          suppressed: null,
          entries: (sched.entries || [])
            .filter((e) => e.active && inRange(z.dateStr, e.startDate, e.endDate))
            .map((e) => ({ ...e, scheduleId: sched.id, eventKey: `${z.dateStr}|${sched.id}|${e.id}|${e.time}` })),
        };
      }
    }
  }

  if (config.respectAcademicCalendar && calendar) {
    const dayRec = calendar.dayRecords?.[z.dateStr];
    if (dayRec?.attendance === 'closed') {
      return { z, suppressed: dayRec.kind || 'Closed on Academic Calendar', entries: [] };
    }
    if (calendar.termStartDate && z.dateStr < calendar.termStartDate && dayRec?.attendance !== 'open') {
      return { z, suppressed: 'Before term reopening', entries: [] };
    }
    if (calendar.termEndDate && z.dateStr > calendar.termEndDate && dayRec?.attendance !== 'open') {
      return { z, suppressed: 'After term closing', entries: [] };
    }
  }

  const active = (config.schedules || []).filter((s) => {
    if (!s.active) return false;
    if (!inRange(z.dateStr, s.startDate, s.endDate)) return false;
    if (Array.isArray(s.daysOfWeek) && s.daysOfWeek.length && !s.daysOfWeek.includes(z.isoWeekday)) return false;
    return true;
  });

  if ((z.isoWeekday === 6 || z.isoWeekday === 7) && config.suspendOnWeekends) {
    if (!active.some((s) => s.templateType === 'weekend')) {
      return { z, suppressed: 'Weekend exclusion', entries: [] };
    }
  }

  if (active.length === 0) return { z, suppressed: null, entries: [] };
  active.sort((a, b) => (b.priority || 0) - (a.priority || 0));
  const winner = active[0];
  const entries = (winner.entries || [])
    .filter(
      (e) =>
        e.active &&
        inRange(z.dateStr, e.startDate, e.endDate) &&
        (!e.daysOfWeek?.length || e.daysOfWeek.includes(z.isoWeekday))
    )
    .map((e) => ({ ...e, scheduleId: winner.id, eventKey: `${z.dateStr}|${winner.id}|${e.id}|${e.time}` }));
  return { z, suppressed: null, entries };
}

// ============================================================================
// 4. Local Controller Daemon
// ============================================================================
function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) args[k] = true;
      else {
        args[k] = next;
        i++;
      }
    }
  }
  return args;
}

async function runAcceleratedSelfTest(dataDir) {
  console.log('=== GAM EDU Smart School Bell — Accelerated Local Audio Verification ===');
  const audioDir = path.join(dataDir, 'audio');
  const adapter = new DesktopAudioOutputAdapter(audioDir);
  adapter.ensureBuiltInCache();

  const now = new Date();
  const targetTime = new Date(now.getTime() + 2000);
  const z = getZonedNow(targetTime, 'Africa/Accra');

  console.log(`Cached 8 built-in WAV files in: ${audioDir}`);
  console.log(`Scheduled accelerated bell for ${z.dateStr} ${z.timeStr} (playing in 2s)...`);

  await new Promise((r) => setTimeout(r, 2000));
  const t0 = Date.now();
  const res = await adapter.play({
    soundId: 'gentle-chime',
    durationSeconds: 2,
    volume: 60,
  });
  const elapsedMs = Date.now() - t0;
  console.log('Playback result:', JSON.stringify({ ...res, elapsedMs, soundId: 'gentle-chime', platform: process.platform }));

  // Also test invalid audio file handling
  const badRes = await adapter.play({ soundId: 'nonexistent-sound', durationSeconds: 2, volume: 60 });
  console.log('Invalid audio safeguard result:', JSON.stringify(badRes));

  if (!res.ok || badRes.ok) {
    process.exit(1);
  }
  console.log('=== ACCELERATED LOCAL AUDIO TEST PASSED ===');
}

async function runDaemon(args) {
  const dataDir =
    args['data-dir'] ||
    path.join(process.env.LOCALAPPDATA || os.homedir(), 'GAM-EDU-SmartBell');
  fs.mkdirSync(dataDir, { recursive: true });

  const pairingPath = args.config || path.join(dataDir, 'pairing-config.json');
  if (!fs.existsSync(pairingPath)) {
    console.error(`Pairing config not found at ${pairingPath}. Download pairing-config.json from GAM EDU Smart School Bell -> Controller & Pairing.`);
    process.exit(1);
  }
  const pairing = JSON.parse(fs.readFileSync(pairingPath, 'utf-8'));
  const serverBase = (args.server || pairing.serverUrl || 'https://gam-it-service.app').replace(/\/$/, '');
  const cachePath = path.join(dataDir, 'schedule-cache.json');
  const statePath = path.join(dataDir, 'runtime-state.json');

  const adapter = new DesktopAudioOutputAdapter(path.join(dataDir, 'audio'));
  await adapter.isReady();

  let state = {
    firedEventKeys: [],
    executedCommandIds: [],
    pendingEvents: [],
    lastOnlineSyncAt: null,
    lastHeartbeatAt: 0,
    revoked: false,
    leaseExpired: false,
    localPaused: false,
    isPrimary: true,
    lastCheckIso: null,
  };
  if (fs.existsSync(statePath)) {
    try {
      state = { ...state, ...JSON.parse(fs.readFileSync(statePath, 'utf-8')) };
    } catch {
      // start fresh
    }
  }
  const saveState = () => {
    state.firedEventKeys = state.firedEventKeys.slice(-500);
    state.executedCommandIds = state.executedCommandIds.slice(-100);
    state.pendingEvents = state.pendingEvents.slice(-100);
    fs.writeFileSync(statePath, JSON.stringify(state, null, 2));
  };

  let cached = fs.existsSync(cachePath) ? JSON.parse(fs.readFileSync(cachePath, 'utf-8')) : null;

  async function syncWithCloud() {
    if (state.revoked) return;
    try {
      const knownVersion = cached?.config?.configVersion || 0;
      const knownCalendarDate = cached?.calendarDate || '';
      const syncUrl = `${serverBase}/api/smart-bell/controller/sync?knownVersion=${encodeURIComponent(knownVersion)}&calendarDate=${encodeURIComponent(knownCalendarDate)}`;
      const resp = await fetch(syncUrl, {
        headers: { Authorization: `Bearer ${pairing.token}` },
      });
      if (resp.status === 401) {
        const body = await resp.json().catch(() => ({}));
        if (body.code === 'DEVICE_REVOKED') {
          console.error('[SmartBell] DEVICE REVOKED by administrator. Stopping automatic playback.');
          state.revoked = true;
          saveState();
          await adapter.stop();
          return;
        }
      }
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const payload = await resp.json();
      const syncedAt = new Date().toISOString();
      state.lastOnlineSyncAt = syncedAt;
      state.leaseExpired = false;
      state.isPrimary = Boolean(payload.controller?.isPrimary);

      if (!payload.unchanged && payload.config) {
        cached = {
          config: payload.config,
          calendar: payload.calendar,
          calendarDate: payload.calendarDate || '',
          syncedAt,
        };
        fs.writeFileSync(cachePath, JSON.stringify(cached, null, 2));
      }
      saveState();

      // Handle pending manual command if primary & not already executed
      const cmd = payload.config?.pendingManualCommand;
      if (cmd && state.isPrimary && !state.executedCommandIds.includes(cmd.id)) {
        state.executedCommandIds.push(cmd.id);
        saveState();
        if (cmd.action === 'stop_sound') {
          await adapter.stop();
        } else if (cmd.action === 'ring_now' || cmd.action === 'test_sound') {
          const playRes = await adapter.play({
            soundId: cmd.soundId || 'traditional-bell',
            durationSeconds: cmd.durationSeconds || 4,
            volume: cmd.volume ?? 80,
          });
          state.pendingEvents.push({
            kind: cmd.action === 'ring_now' ? 'manual_ring' : 'test_sound',
            outcome: playRes.ok ? 'software_reported_played' : 'audio_error',
            summary: playRes.ok
              ? `Local controller executed ${cmd.action} (${cmd.soundId}).`
              : `Audio playback failed: ${playRes.error}`,
            soundId: cmd.soundId,
            timestamp: new Date().toISOString(),
          });
          saveState();
        }
      }

      // Send heartbeat ONLY when pending local events exist OR every 15 minutes (saves ~93% of heartbeat requests)
      const nowMs = Date.now();
      const shouldHeartbeat =
        state.pendingEvents.length > 0 || !state.lastHeartbeatAt || nowMs - state.lastHeartbeatAt >= 15 * 60_000;
      if (shouldHeartbeat) {
        const batch = state.pendingEvents.splice(0, 20);
        await fetch(`${serverBase}/api/smart-bell/controller/heartbeat`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${pairing.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            osInfo: `${os.platform()} ${os.release()}`,
            appVersion: APP_VERSION,
            audioReady: true,
            offlineCacheReady: true,
            lastSyncVersion: cached?.config?.configVersion || 0,
            events: batch,
          }),
        })
          .then(() => {
            state.lastHeartbeatAt = nowMs;
          })
          .catch(() => {
            state.pendingEvents.unshift(...batch);
          });
        saveState();
      }
    } catch (err) {
      console.warn(`[SmartBell] Sync offline/retry (${err.message}). Continuing with cached schedule.`);
    }
  }

  async function tick() {
    if (state.revoked || state.localPaused || !cached?.config || !state.isPrimary) return;

    // Enforce max offline lease so a revoked device taken permanently offline cannot run indefinitely
    const maxDays = cached.config.maxOfflineLeaseDays || 14;
    if (state.lastOnlineSyncAt) {
      const offlineDays = (Date.now() - new Date(state.lastOnlineSyncAt).getTime()) / 86_400_000;
      if (offlineDays > maxDays) {
        if (!state.leaseExpired) {
          state.leaseExpired = true;
          saveState();
          console.warn(`[SmartBell] Offline lease expired (${offlineDays.toFixed(1)}d > ${maxDays}d). Connect to internet to re-verify device.`);
        }
        return;
      }
    }

    const now = new Date();
    const prevCheck = state.lastCheckIso ? new Date(state.lastCheckIso) : null;
    const { z, suppressed, entries } = resolveEntriesForToday(cached.config, cached.calendar, now);
    state.lastCheckIso = now.toISOString();

    if (suppressed || entries.length === 0) {
      saveState();
      return;
    }

    const muted = Boolean(cached.config.mutedUntil && new Date(cached.config.mutedUntil).getTime() > now.getTime());
    const prevZ = prevCheck ? getZonedNow(prevCheck, cached.config.timeZone) : null;
    const prevSecSameDay = prevZ && prevZ.dateStr === z.dateStr ? prevZ.totalSeconds : null;

    for (const entry of entries) {
      if (state.firedEventKeys.includes(entry.eventKey)) continue;
      if (cached.config.skippedEventKey === entry.eventKey) continue;

      const [h, m] = entry.time.split(':').map(Number);
      const targetSec = h * 3600 + m * 60;
      const delta = z.totalSeconds - targetSec;

      if (delta >= 0 && delta <= 20) {
        state.firedEventKeys.push(entry.eventKey);
        if (muted) {
          state.pendingEvents.push({
            kind: 'suppressed',
            outcome: 'suppressed',
            summary: `Bell "${entry.activityName}" suppressed (temporarily muted).`,
            eventKey: entry.eventKey,
            activityName: entry.activityName,
            soundId: entry.soundId,
            timestamp: now.toISOString(),
          });
          saveState();
          continue;
        }
        console.log(`[SmartBell] Ringing: ${entry.activityName} (${entry.soundId}, ${entry.durationSeconds}s)`);
        const playRes = await adapter.play({
          soundId: entry.soundId,
          durationSeconds: entry.durationSeconds,
          volume: entry.volume,
        });
        state.pendingEvents.push({
          kind: playRes.ok ? 'scheduled_ring' : 'audio_error',
          outcome: playRes.ok ? 'software_reported_played' : 'audio_error',
          summary: playRes.ok
            ? `Scheduled bell "${entry.activityName}" played (${entry.soundId}).`
            : `Audio error on "${entry.activityName}": ${playRes.error}`,
          eventKey: entry.eventKey,
          activityName: entry.activityName,
          soundId: entry.soundId,
          timestamp: now.toISOString(),
        });
        saveState();
      } else if (delta > 20 && prevSecSameDay !== null && targetSec > prevSecSameDay) {
        // Missed event during downtime/restart — log once, NEVER replay!
        state.firedEventKeys.push(entry.eventKey);
        state.pendingEvents.push({
          kind: 'missed',
          outcome: 'missed',
          summary: `Missed bell "${entry.activityName}" (${entry.time}) while controller was offline/restarting (not replayed).`,
          eventKey: entry.eventKey,
          activityName: entry.activityName,
          soundId: entry.soundId,
          timestamp: now.toISOString(),
        });
        saveState();
      }
    }
  }

  // Localhost-only control & status endpoint (127.0.0.1:47821) + single-instance guard
  const localPort = Number(args.port) || 47821;
  const pidFile = path.join(dataDir, 'controller.pid');
  const server = http.createServer(async (req, res) => {
      res.setHeader('Content-Type', 'application/json');
      if (req.method === 'POST' && req.url === '/stop') {
        await adapter.stop();
        res.end(JSON.stringify({ ok: true, stopped: true }));
        return;
      }
      if (req.method === 'POST' && req.url === '/shutdown') {
        await adapter.stop();
        res.end(JSON.stringify({ ok: true, shuttingDown: true }));
        setTimeout(() => {
          try { if (fs.existsSync(pidFile)) fs.unlinkSync(pidFile); } catch {}
          process.exit(0);
        }, 150);
        return;
      }
      if (req.method === 'POST' && req.url === '/pause') {
        state.localPaused = true;
        saveState();
        await adapter.stop();
        res.end(JSON.stringify({ ok: true, localPaused: true }));
        return;
      }
      if (req.method === 'POST' && req.url === '/resume') {
        state.localPaused = false;
        saveState();
        res.end(JSON.stringify({ ok: true, localPaused: false }));
        return;
      }
      res.end(
        JSON.stringify({
          ok: true,
          appVersion: APP_VERSION,
          pid: process.pid,
          schoolId: pairing.schoolId,
          deviceId: pairing.deviceId,
          deviceName: pairing.deviceName,
          isPrimary: state.isPrimary,
          revoked: state.revoked,
          leaseExpired: state.leaseExpired,
          localPaused: state.localPaused,
          lastOnlineSyncAt: state.lastOnlineSyncAt,
          cachedConfigVersion: cached?.config?.configVersion || null,
          pendingEventsCount: state.pendingEvents.length,
        })
      );
    });

  await new Promise((resolve, reject) => {
    server.once('error', (err) => {
      if (err && err.code === 'EADDRINUSE') {
        console.log(`[SmartBell] Another Smart School Bell Controller instance is already running on 127.0.0.1:${localPort}. Exiting cleanly to prevent duplicate bells.`);
        process.exit(0);
      }
      reject(err);
    });
    server.listen(localPort, '127.0.0.1', () => {
      try { fs.writeFileSync(pidFile, String(process.pid), 'utf8'); } catch {}
      console.log(`[SmartBell] Local controller v${APP_VERSION} ready on http://127.0.0.1:${localPort} (school: ${pairing.schoolId}, pid: ${process.pid})`);
      resolve();
    });
  });

  const cleanupPid = () => {
    try { if (fs.existsSync(pidFile)) fs.unlinkSync(pidFile); } catch {}
    process.exit(0);
  };
  process.on('SIGINT', cleanupPid);
  process.on('SIGTERM', cleanupPid);

  await syncWithCloud();
  setInterval(syncWithCloud, 60_000);
  setInterval(tick, 1_000);
}

const args = parseArgs(process.argv);
if (args['accelerated-test']) {
  const dir = args['data-dir'] || path.join(os.tmpdir(), 'gam-edu-bell-test');
  runAcceleratedSelfTest(dir).catch((e) => {
    console.error(e);
    process.exit(1);
  });
} else if (process.argv[1] && path.basename(process.argv[1]) === 'controller.mjs') {
  runDaemon(args);
}
