import { describe, expect, it } from 'vitest';
import {
  BUILT_IN_SOUNDS,
  buildScheduleFromTemplate,
  createDefaultSchoolBellConfig,
} from './templates';
import {
  detectScheduleConflicts,
  evaluateBellTick,
  getNextBellToday,
  getZonedDateParts,
  makeBellEventKey,
  resolveDaySchedule,
  validateSchoolBellConfig,
} from './engine';
import { synthesizeBellPcm16Wav } from './audio-synth';
import type { SchoolBellConfig } from './types';

function makeEnabledSchoolConfig(): SchoolBellConfig {
  const cfg = createDefaultSchoolBellConfig('school-test-1');
  cfg.enabled = true;
  cfg.schedules[0].active = true; // Activate Normal School Day (11 entries)
  return cfg;
}

describe('GAM EDU Smart School Bell — Scheduling, Calendar, Safety & Audio Engine', () => {
  it('defaults to disabled and never auto-activates sample schedules for existing schools', () => {
    const cfg = createDefaultSchoolBellConfig('school-new');
    expect(cfg.enabled).toBe(false);
    expect(cfg.timeZone).toBe('Africa/Accra');
    expect(cfg.schedules[0].active).toBe(false);
    expect(cfg.schedules[0].entries).toHaveLength(11);
  });

  it('plays normal scheduled bell once at exact time and prevents duplicate firing', () => {
    const cfg = makeEnabledSchoolConfig();
    const fired = new Set<string>();
    // Monday 2026-10-12 07:30:05 UTC (Africa/Accra is UTC+0)
    const t1 = new Date('2026-10-12T07:30:05Z');
    const r1 = evaluateBellTick({
      config: cfg,
      now: t1,
      firedEventKeys: fired,
      calendarCtx: { termStartDate: '2026-09-01', termEndDate: '2026-12-18' },
    });
    expect(r1.dueEvents).toHaveLength(1);
    expect(r1.dueEvents[0].activityName).toBe('Morning assembly');
    expect(r1.dueEvents[0].soundId).toBe('triple-bell');

    // Mark fired and tick again 3 seconds later — must NOT duplicate
    fired.add(r1.dueEvents[0].eventKey);
    const t2 = new Date('2026-10-12T07:30:08Z');
    const r2 = evaluateBellTick({
      config: cfg,
      now: t2,
      firedEventKeys: fired,
      calendarCtx: { termStartDate: '2026-09-01', termEndDate: '2026-12-18' },
    });
    expect(r2.dueEvents).toHaveLength(0);
  });

  it('resolves all 11 sample daily activities in chronological sequence with correct sounds', () => {
    const cfg = makeEnabledSchoolConfig();
    const resolved = resolveDaySchedule(cfg, '2026-10-12', 1, {
      termStartDate: '2026-09-01',
      termEndDate: '2026-12-18',
    });
    expect(resolved.suppressed).toBe(false);
    expect(resolved.entries.map((e) => `${e.time} ${e.activityName}`)).toEqual([
      '07:00 School opens',
      '07:30 Morning assembly',
      '08:00 Lessons begin',
      '10:00 Morning break',
      '10:30 Break ends',
      '12:00 Lunch break',
      '13:00 Afternoon lessons',
      '15:00 School closes',
      '18:30 Evening preparation',
      '21:00 Preparation ends',
      '21:30 Lights-out',
    ]);
  });

  it('overrides Normal School Day with Friday Schedule on Fridays while preserving Mon-Thu', () => {
    const cfg = makeEnabledSchoolConfig();
    const friday = buildScheduleFromTemplate('friday', 'sched-fri');
    friday.active = true;
    cfg.schedules.push(friday);

    // Thursday 2026-10-15 -> Normal (11 entries)
    const thu = resolveDaySchedule(cfg, '2026-10-15', 4, {
      termStartDate: '2026-09-01',
      termEndDate: '2026-12-18',
    });
    expect(thu.activeSchedule?.templateType).toBe('normal');
    expect(thu.entries).toHaveLength(11);

    // Friday 2026-10-16 -> Friday schedule (6 entries, closing 13:30)
    const fri = resolveDaySchedule(cfg, '2026-10-16', 5, {
      termStartDate: '2026-09-01',
      termEndDate: '2026-12-18',
    });
    expect(fri.activeSchedule?.templateType).toBe('friday');
    expect(fri.entries.some((e) => e.time === '13:30' && e.activityName.includes('Friday'))).toBe(true);
  });

  it('excludes weekends automatically unless a Weekend schedule is explicitly active', () => {
    const cfg = makeEnabledSchoolConfig();
    // Saturday 2026-10-17 (ISO weekday 6)
    const sat = resolveDaySchedule(cfg, '2026-10-17', 6, {
      termStartDate: '2026-09-01',
      termEndDate: '2026-12-18',
    });
    expect(sat.suppressed).toBe(true);
    expect(sat.entries).toHaveLength(0);

    // Adding an active weekend schedule enables weekend bells
    const wknd = buildScheduleFromTemplate('weekend', 'sched-wknd');
    wknd.active = true;
    cfg.schedules.push(wknd);
    const satWithWknd = resolveDaySchedule(cfg, '2026-10-17', 6, {
      termStartDate: '2026-09-01',
      termEndDate: '2026-12-18',
    });
    expect(satWithWknd.suppressed).toBe(false);
    expect(satWithWknd.activeSchedule?.templateType).toBe('weekend');
  });

  it('suspends bells on Academic Calendar public holidays, closures, and vacations, and flags missing term dates', () => {
    const cfg = makeEnabledSchoolConfig();
    // Public holiday
    const holiday = resolveDaySchedule(cfg, '2026-12-04', 5, {
      termStartDate: '2026-09-01',
      termEndDate: '2026-12-18',
      dayRecord: { kind: 'Public Holiday', attendance: 'closed', reason: 'Farmers Day' },
    });
    expect(holiday.suppressed).toBe(true);
    expect(holiday.suppressionReason).toContain('Public Holiday');

    // After term closing (vacation)
    const vacation = resolveDaySchedule(cfg, '2026-12-22', 2, {
      termStartDate: '2026-09-01',
      termEndDate: '2026-12-18',
    });
    expect(vacation.suppressed).toBe(true);
    expect(vacation.suppressionReason).toContain('Vacation');

    // Missing term dates -> explicitly flagged as calendarIncomplete
    const missing = resolveDaySchedule(cfg, '2026-10-12', 1, {});
    expect(missing.calendarIncomplete).toBe(true);
  });

  it('applies Examination schedule override cleanly without modifying normal schedule', () => {
    const cfg = makeEnabledSchoolConfig();
    const exam = buildScheduleFromTemplate('examination', 'sched-exam');
    exam.active = false; // Even if inactive, an explicit calendar override applies it for exam week
    cfg.schedules.push(exam);
    cfg.overrides.push({
      id: 'ov-exam',
      name: 'End of Term Exams',
      startDate: '2026-12-07',
      endDate: '2026-12-11',
      mode: 'use_schedule',
      scheduleId: 'sched-exam',
    });

    const examDay = resolveDaySchedule(cfg, '2026-12-08', 2, {
      termStartDate: '2026-09-01',
      termEndDate: '2026-12-18',
    });
    expect(examDay.suppressed).toBe(false);
    expect(examDay.activeSchedule?.id).toBe('sched-exam');
    expect(examDay.entries[0].activityName).toBe('Candidates seated');
  });

  it('honours pause, resume, temporary mute, and skip-next safeguards', () => {
    const cfg = makeEnabledSchoolConfig();
    const now = new Date('2026-10-12T07:30:05Z');

    // Paused
    cfg.paused = true;
    cfg.pausedReason = 'PTA Meeting';
    const pausedTick = evaluateBellTick({ config: cfg, now, firedEventKeys: new Set() });
    expect(pausedTick.dueEvents).toHaveLength(0);
    expect(pausedTick.suppressedReason).toBe('PTA Meeting');

    // Resumed but muted
    cfg.paused = false;
    cfg.mutedUntil = new Date(now.getTime() + 15 * 60_000).toISOString();
    const mutedTick = evaluateBellTick({ config: cfg, now, firedEventKeys: new Set() });
    expect(mutedTick.muted).toBe(true);
    expect(mutedTick.dueEvents).toHaveLength(0);

    // Unmuted but skipped next
    cfg.mutedUntil = null;
    cfg.skippedEventKey = makeBellEventKey('2026-10-12', 'sample-normal-day', 'sample-normal-day-2', '07:30');
    const skippedTick = evaluateBellTick({ config: cfg, now, firedEventKeys: new Set() });
    expect(skippedTick.dueEvents).toHaveLength(0);
  });

  it('logs missed bells after downtime/restart WITHOUT replaying accumulated missed bells', () => {
    const cfg = makeEnabledSchoolConfig();
    const fired = new Set<string>();
    // Controller last checked at 07:20, PC was off until 08:10 (missed 07:30 and 08:00)
    const prevCheck = new Date('2026-10-12T07:20:00Z');
    const restartNow = new Date('2026-10-12T08:10:00Z');
    const tick = evaluateBellTick({
      config: cfg,
      now: restartNow,
      previousCheckAt: prevCheck,
      firedEventKeys: fired,
      calendarCtx: { termStartDate: '2026-09-01', termEndDate: '2026-12-18' },
    });
    expect(tick.dueEvents).toHaveLength(0); // NEVER replays missed bells
    expect(tick.missedEvents.map((m) => m.time)).toEqual(['07:30', '08:00']);

    // Next bell is 10:00 Morning break (future events resume cleanly)
    const next = getNextBellToday(cfg, restartNow, {
      termStartDate: '2026-09-01',
      termEndDate: '2026-12-18',
    });
    expect(next.nextBell?.entry.time).toBe('10:00');
  });

  it('detects overlapping schedule entries and equal-priority schedule conflicts', () => {
    const cfg = makeEnabledSchoolConfig();
    cfg.schedules[0].entries.push({
      id: 'dup-entry',
      activityName: 'Conflicting Bell',
      time: '08:00',
      daysOfWeek: [1, 2, 3, 4, 5],
      soundId: 'double-bell',
      durationSeconds: 3,
      volume: 80,
      active: true,
    });
    const conflicts = detectScheduleConflicts(cfg.schedules);
    expect(conflicts.length).toBeGreaterThan(0);
    expect(conflicts[0].reason).toContain('08:00');
  });

  it('validates config payloads and rejects invalid times, excessive durations, or unknown sounds', () => {
    const cfg = makeEnabledSchoolConfig();
    cfg.schedules[0].entries[0].time = '25:99';
    cfg.schedules[0].entries[0].durationSeconds = 999;
    cfg.schedules[0].entries[0].soundId = 'custom:missing-id';
    const res = validateSchoolBellConfig(cfg);
    expect(res.valid).toBe(false);
    expect(res.errors.length).toBeGreaterThanOrEqual(3);
  });

  it('synthesizes valid 16-bit PCM RIFF/WAVE audio for all 8 built-in sounds and rejects invalid sounds', () => {
    for (const sound of BUILT_IN_SOUNDS) {
      const wav = synthesizeBellPcm16Wav(sound.id, 2, 75);
      expect(wav.byteLength).toBeGreaterThan(44_000);
      // Verify RIFF / WAVE header
      const header = String.fromCharCode(wav[0], wav[1], wav[2], wav[3], wav[8], wav[9], wav[10], wav[11]);
      expect(header).toBe('RIFFWAVE');
    }
    expect(() => synthesizeBellPcm16Wav('invalid-sound' as any, 2, 80)).toThrow();
  });

  it('computes school time zone parts deterministically in Africa/Accra', () => {
    const parts = getZonedDateParts(new Date('2026-10-12T15:05:30Z'), 'Africa/Accra');
    expect(parts.dateStr).toBe('2026-10-12');
    expect(parts.timeStr).toBe('15:05');
    expect(parts.second).toBe(30);
    expect(parts.isoWeekday).toBe(1);
  });
});
