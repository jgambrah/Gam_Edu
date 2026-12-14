import type {
  BellSchedule,
  BellScheduleTemplateType,
  BuiltInSoundSpec,
  SchoolBellConfig,
} from './types';

export const DEFAULT_BELL_TIMEZONE = 'Africa/Accra';
export const MAX_DURATION_SECONDS = 30;
export const MAX_MANUAL_DURATION_SECONDS = 15;
export const MANUAL_RING_COOLDOWN_MS = 5_000;
export const MAX_CUSTOM_AUDIO_BYTES = 2 * 1024 * 1024; // 2 MB
export const ALLOWED_CUSTOM_AUDIO_MIMES = ['audio/wav', 'audio/mpeg', 'audio/ogg'] as const;

export const BUILT_IN_SOUNDS: BuiltInSoundSpec[] = [
  {
    id: 'traditional-bell',
    name: 'Traditional School Bell',
    description: 'Warm metallic school bell resonance suitable for standard lesson transitions.',
    defaultDurationSeconds: 4,
    category: 'bell',
    distinctFromFireAlarmNote: 'Single/harmonic metallic school bell cadence; distinct from continuous high-pitched fire alarms.',
  },
  {
    id: 'single-short-bell',
    name: 'Single Short Bell',
    description: 'One crisp metallic bell strike for quick period transitions or warnings.',
    defaultDurationSeconds: 2,
    category: 'bell',
    distinctFromFireAlarmNote: 'Brief single chime strike; cannot be confused with an emergency alarm.',
  },
  {
    id: 'double-bell',
    name: 'Double Bell',
    description: 'Two distinct resonant bell strikes for lessons beginning and break ending.',
    defaultDurationSeconds: 3,
    category: 'bell',
    distinctFromFireAlarmNote: 'Two-beat rhythmic school bell pattern.',
  },
  {
    id: 'triple-bell',
    name: 'Triple Bell',
    description: 'Three clear bell strikes ideal for morning assembly and evening prep.',
    defaultDurationSeconds: 4,
    category: 'bell',
    distinctFromFireAlarmNote: 'Three-beat assembly cadence; clearly different from evacuation sirens.',
  },
  {
    id: 'long-bell',
    name: 'Long Bell',
    description: 'Sustained school bell tone suitable for closing time.',
    defaultDurationSeconds: 6,
    category: 'bell',
    distinctFromFireAlarmNote: 'Warm bell harmonics capped at bounded duration; not a life-safety alarm.',
  },
  {
    id: 'gentle-chime',
    name: 'Gentle Chime',
    description: 'Pleasant three-note ascending chime (C-E-G) for school opening, breaks, and lights-out.',
    defaultDurationSeconds: 4,
    category: 'chime',
    distinctFromFireAlarmNote: 'Musical triad chime; completely distinct from emergency alerts.',
  },
  {
    id: 'electronic-bell',
    name: 'Electronic School Bell',
    description: 'Clean modern dual-tone electronic bell for auditoriums and PA systems.',
    defaultDurationSeconds: 4,
    category: 'electronic',
    distinctFromFireAlarmNote: 'Calm dual-tone institutional chime.',
  },
  {
    id: 'routine-siren',
    name: 'Routine School Siren Tone',
    description: 'Moderate-pitch smooth institutional tone for large campuses requiring extra reach.',
    defaultDurationSeconds: 5,
    category: 'routine-siren',
    distinctFromFireAlarmNote: 'Low-to-mid steady institutional horn (440–520 Hz), deliberately distinct from high-frequency pulsing fire/evacuation alarms (2000–3500 Hz).',
  },
];

export const PRERECORDED_ANNOUNCEMENT_EXAMPLES = [
  {
    id: 'ann-assembly',
    label: 'Morning Assembly',
    text: 'Good morning. All students should proceed to the assembly grounds.',
  },
  {
    id: 'ann-break-over',
    label: 'Break Over',
    text: 'Break time is over. Kindly return to your classrooms.',
  },
  {
    id: 'ann-afternoon',
    label: 'Afternoon Lessons',
    text: 'Afternoon lessons are about to begin.',
  },
  {
    id: 'ann-prep',
    label: 'Evening Preparation',
    text: 'Evening preparation begins now.',
  },
  {
    id: 'ann-closing',
    label: 'School Closing',
    text: 'School has closed for the day.',
  },
];

export const TEMPLATE_METADATA: Record<
  BellScheduleTemplateType,
  { label: string; description: string; defaultPriority: number }
> = {
  normal: {
    label: 'Normal School Day',
    description: 'Standard Monday–Friday routine (includes editable sample school schedule).',
    defaultPriority: 10,
  },
  friday: {
    label: 'Friday Schedule',
    description: 'Alternative Friday timings (automatically overrides Normal School Day on Fridays when active).',
    defaultPriority: 20,
  },
  boarding: {
    label: 'Boarding School Schedule',
    description: 'Full residential day including rising bell, dining, evening prep, and lights-out.',
    defaultPriority: 15,
  },
  examination: {
    label: 'Examination Period',
    description: 'Temporary examination timetable with start, warning, and papers-down bells.',
    defaultPriority: 40,
  },
  weekend: {
    label: 'Weekend Activities',
    description: 'Optional Saturday/Sunday schedule for boarding houses or weekend classes.',
    defaultPriority: 25,
  },
  special_event: {
    label: 'Special School Event',
    description: 'Speech & Prize-Giving Day, Sports Day, Open Day, or PTA assembly schedule.',
    defaultPriority: 50,
  },
  custom: {
    label: 'Custom Schedule',
    description: 'Blank schedule ready for full school customisation.',
    defaultPriority: 30,
  },
};

/**
 * Builds an editable, INACTIVE-by-default schedule from a reusable template.
 * Never auto-activated — an administrator must explicitly review and activate it.
 */
export function buildScheduleFromTemplate(
  templateType: BellScheduleTemplateType,
  idPrefix = `sched-${Date.now()}`
): BellSchedule {
  const meta = TEMPLATE_METADATA[templateType];

  if (templateType === 'normal') {
    return {
      id: idPrefix,
      name: 'Normal School Day (Sample — Editable)',
      templateType: 'normal',
      description: 'Editable sample schedule for demonstration. Review times and activate when ready.',
      active: false,
      priority: meta.defaultPriority,
      daysOfWeek: [1, 2, 3, 4, 5],
      entries: [
        { id: `${idPrefix}-1`, activityName: 'School opens', time: '07:00', daysOfWeek: [1, 2, 3, 4, 5], soundId: 'gentle-chime', durationSeconds: 4, volume: 80, active: true },
        { id: `${idPrefix}-2`, activityName: 'Morning assembly', time: '07:30', daysOfWeek: [1, 2, 3, 4, 5], soundId: 'triple-bell', durationSeconds: 4, volume: 85, active: true, announcementNote: 'Good morning. All students should proceed to the assembly grounds.' },
        { id: `${idPrefix}-3`, activityName: 'Lessons begin', time: '08:00', daysOfWeek: [1, 2, 3, 4, 5], soundId: 'double-bell', durationSeconds: 3, volume: 85, active: true },
        { id: `${idPrefix}-4`, activityName: 'Morning break', time: '10:00', daysOfWeek: [1, 2, 3, 4, 5], soundId: 'gentle-chime', durationSeconds: 4, volume: 80, active: true },
        { id: `${idPrefix}-5`, activityName: 'Break ends', time: '10:30', daysOfWeek: [1, 2, 3, 4, 5], soundId: 'double-bell', durationSeconds: 3, volume: 85, active: true, announcementNote: 'Break time is over. Kindly return to your classrooms.' },
        { id: `${idPrefix}-6`, activityName: 'Lunch break', time: '12:00', daysOfWeek: [1, 2, 3, 4, 5], soundId: 'gentle-chime', durationSeconds: 4, volume: 80, active: true },
        { id: `${idPrefix}-7`, activityName: 'Afternoon lessons', time: '13:00', daysOfWeek: [1, 2, 3, 4, 5], soundId: 'double-bell', durationSeconds: 3, volume: 85, active: true, announcementNote: 'Afternoon lessons are about to begin.' },
        { id: `${idPrefix}-8`, activityName: 'School closes', time: '15:00', daysOfWeek: [1, 2, 3, 4, 5], soundId: 'long-bell', durationSeconds: 6, volume: 85, active: true, announcementNote: 'School has closed for the day.' },
        { id: `${idPrefix}-9`, activityName: 'Evening preparation', time: '18:30', daysOfWeek: [1, 2, 3, 4, 5], soundId: 'triple-bell', durationSeconds: 4, volume: 80, active: true, announcementNote: 'Evening preparation begins now.' },
        { id: `${idPrefix}-10`, activityName: 'Preparation ends', time: '21:00', daysOfWeek: [1, 2, 3, 4, 5], soundId: 'double-bell', durationSeconds: 3, volume: 75, active: true },
        { id: `${idPrefix}-11`, activityName: 'Lights-out', time: '21:30', daysOfWeek: [1, 2, 3, 4, 5], soundId: 'gentle-chime', durationSeconds: 4, volume: 70, active: true },
      ],
    };
  }

  if (templateType === 'friday') {
    return {
      id: idPrefix,
      name: 'Friday Schedule',
      templateType: 'friday',
      description: 'Alternative Friday timings with earlier closing.',
      active: false,
      priority: meta.defaultPriority,
      daysOfWeek: [5],
      entries: [
        { id: `${idPrefix}-1`, activityName: 'School opens', time: '07:00', daysOfWeek: [5], soundId: 'gentle-chime', durationSeconds: 4, volume: 80, active: true },
        { id: `${idPrefix}-2`, activityName: 'Morning assembly', time: '07:30', daysOfWeek: [5], soundId: 'triple-bell', durationSeconds: 4, volume: 85, active: true },
        { id: `${idPrefix}-3`, activityName: 'Lessons begin', time: '08:00', daysOfWeek: [5], soundId: 'double-bell', durationSeconds: 3, volume: 85, active: true },
        { id: `${idPrefix}-4`, activityName: 'Morning break', time: '10:00', daysOfWeek: [5], soundId: 'gentle-chime', durationSeconds: 4, volume: 80, active: true },
        { id: `${idPrefix}-5`, activityName: 'Break ends', time: '10:30', daysOfWeek: [5], soundId: 'double-bell', durationSeconds: 3, volume: 85, active: true },
        { id: `${idPrefix}-6`, activityName: 'Friday early closing', time: '13:30', daysOfWeek: [5], soundId: 'long-bell', durationSeconds: 6, volume: 85, active: true },
      ],
    };
  }

  if (templateType === 'boarding') {
    return {
      id: idPrefix,
      name: 'Boarding School Schedule',
      templateType: 'boarding',
      description: 'Residential routine covering rising, dining, lessons, prep, and lights-out.',
      active: false,
      priority: meta.defaultPriority,
      daysOfWeek: [1, 2, 3, 4, 5],
      entries: [
        { id: `${idPrefix}-1`, activityName: 'Rising bell', time: '05:30', daysOfWeek: [1, 2, 3, 4, 5], soundId: 'traditional-bell', durationSeconds: 5, volume: 80, active: true },
        { id: `${idPrefix}-2`, activityName: 'Breakfast', time: '06:30', daysOfWeek: [1, 2, 3, 4, 5], soundId: 'gentle-chime', durationSeconds: 4, volume: 80, active: true },
        { id: `${idPrefix}-3`, activityName: 'Morning assembly', time: '07:30', daysOfWeek: [1, 2, 3, 4, 5], soundId: 'triple-bell', durationSeconds: 4, volume: 85, active: true },
        { id: `${idPrefix}-4`, activityName: 'Dinner', time: '17:30', daysOfWeek: [1, 2, 3, 4, 5], soundId: 'gentle-chime', durationSeconds: 4, volume: 80, active: true },
        { id: `${idPrefix}-5`, activityName: 'Evening preparation', time: '18:30', daysOfWeek: [1, 2, 3, 4, 5], soundId: 'triple-bell', durationSeconds: 4, volume: 80, active: true },
        { id: `${idPrefix}-6`, activityName: 'Preparation ends', time: '21:00', daysOfWeek: [1, 2, 3, 4, 5], soundId: 'double-bell', durationSeconds: 3, volume: 75, active: true },
        { id: `${idPrefix}-7`, activityName: 'Lights-out', time: '21:30', daysOfWeek: [1, 2, 3, 4, 5], soundId: 'gentle-chime', durationSeconds: 4, volume: 70, active: true },
      ],
    };
  }

  if (templateType === 'examination') {
    return {
      id: idPrefix,
      name: 'Examination Period Schedule',
      templateType: 'examination',
      description: 'Use with Start/End dates or a Temporary Override during exam weeks.',
      active: false,
      priority: meta.defaultPriority,
      daysOfWeek: [1, 2, 3, 4, 5],
      entries: [
        { id: `${idPrefix}-1`, activityName: 'Candidates seated', time: '08:15', daysOfWeek: [1, 2, 3, 4, 5], soundId: 'single-short-bell', durationSeconds: 2, volume: 80, active: true },
        { id: `${idPrefix}-2`, activityName: 'Paper 1 begins', time: '08:30', daysOfWeek: [1, 2, 3, 4, 5], soundId: 'double-bell', durationSeconds: 3, volume: 85, active: true },
        { id: `${idPrefix}-3`, activityName: 'Paper 1 ends', time: '10:30', daysOfWeek: [1, 2, 3, 4, 5], soundId: 'long-bell', durationSeconds: 5, volume: 85, active: true },
        { id: `${idPrefix}-4`, activityName: 'Paper 2 begins', time: '11:15', daysOfWeek: [1, 2, 3, 4, 5], soundId: 'double-bell', durationSeconds: 3, volume: 85, active: true },
        { id: `${idPrefix}-5`, activityName: 'Paper 2 ends', time: '13:15', daysOfWeek: [1, 2, 3, 4, 5], soundId: 'long-bell', durationSeconds: 5, volume: 85, active: true },
      ],
    };
  }

  if (templateType === 'weekend') {
    return {
      id: idPrefix,
      name: 'Weekend Activities Schedule',
      templateType: 'weekend',
      description: 'Saturday & Sunday activities (e.g., boarding dining and study).',
      active: false,
      priority: meta.defaultPriority,
      daysOfWeek: [6, 7],
      entries: [
        { id: `${idPrefix}-1`, activityName: 'Weekend rising bell', time: '06:30', daysOfWeek: [6, 7], soundId: 'gentle-chime', durationSeconds: 4, volume: 75, active: true },
        { id: `${idPrefix}-2`, activityName: 'Breakfast', time: '07:30', daysOfWeek: [6, 7], soundId: 'gentle-chime', durationSeconds: 4, volume: 75, active: true },
        { id: `${idPrefix}-3`, activityName: 'Weekend study', time: '19:00', daysOfWeek: [6, 7], soundId: 'double-bell', durationSeconds: 3, volume: 75, active: true },
        { id: `${idPrefix}-4`, activityName: 'Lights-out', time: '22:00', daysOfWeek: [6, 7], soundId: 'gentle-chime', durationSeconds: 4, volume: 70, active: true },
      ],
    };
  }

  if (templateType === 'special_event') {
    return {
      id: idPrefix,
      name: 'Special School Event',
      templateType: 'special_event',
      description: 'Speech Day, Sports Day, or Open Day timings.',
      active: false,
      priority: meta.defaultPriority,
      daysOfWeek: [1, 2, 3, 4, 5, 6],
      entries: [
        { id: `${idPrefix}-1`, activityName: 'Guests & students assemble', time: '08:30', daysOfWeek: [1, 2, 3, 4, 5, 6], soundId: 'gentle-chime', durationSeconds: 4, volume: 80, active: true },
        { id: `${idPrefix}-2`, activityName: 'Event opening bell', time: '09:00', daysOfWeek: [1, 2, 3, 4, 5, 6], soundId: 'triple-bell', durationSeconds: 4, volume: 85, active: true },
        { id: `${idPrefix}-3`, activityName: 'Refreshment break', time: '11:30', daysOfWeek: [1, 2, 3, 4, 5, 6], soundId: 'gentle-chime', durationSeconds: 4, volume: 80, active: true },
        { id: `${idPrefix}-4`, activityName: 'Event closing', time: '14:00', daysOfWeek: [1, 2, 3, 4, 5, 6], soundId: 'long-bell', durationSeconds: 5, volume: 85, active: true },
      ],
    };
  }

  return {
    id: idPrefix,
    name: 'Custom Schedule',
    templateType: 'custom',
    description: 'Custom school-defined bell schedule.',
    active: false,
    priority: meta.defaultPriority,
    daysOfWeek: [1, 2, 3, 4, 5],
    entries: [],
  };
}

/**
 * Default initial config for a school that has not configured Smart School Bell yet.
 * Always disabled by default — never auto-activates for existing schools.
 */
export function createDefaultSchoolBellConfig(schoolId: string): SchoolBellConfig {
  return {
    schoolId,
    enabled: false,
    timeZone: DEFAULT_BELL_TIMEZONE,
    respectAcademicCalendar: true,
    suspendOnWeekends: true,
    paused: false,
    pausedReason: '',
    pausedUntil: null,
    mutedUntil: null,
    skippedEventKey: null,
    maxOfflineLeaseDays: 14,
    schedules: [buildScheduleFromTemplate('normal', 'sample-normal-day')],
    overrides: [],
    customAudio: [],
    pendingManualCommand: null,
    lastManualRingAt: null,
    configVersion: 1,
  };
}
