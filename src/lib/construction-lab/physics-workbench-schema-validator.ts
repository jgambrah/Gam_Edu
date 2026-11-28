/**
 * GAM EDU — Step 5G.1 Self-Contained Strict Schema Validator for `labKind: 'physics-workbench'` (1.10.0)
 *
 * Intentionally does NOT import `physics-workbench-engine.ts` or `physics-optics-geometry.ts`
 * so the shared `/narrated-lessons/[lessonId]` route bundle never downloads the physics simulation
 * or optical ray geometry code (keeping them 100% inside the lazy-loaded `PhysicsWorkbenchLab` chunk!).
 */

import type {
  PhysicsChallengeGoal,
  PhysicsInteractionMode,
  PhysicsWorkbenchMode,
} from './physics-workbench-engine';

const LIMITS = {
  minIncidenceDeg: 0,
  maxIncidenceDeg: 85,
  minRefractiveIndex: 1.0,
  maxRefractiveIndex: 2.5,
  minFocalLengthCm: 4,
  maxFocalLengthCm: 30,
  minObjectDistCm: 2,
  maxObjectDistCm: 80,
  minObjectHeightCm: 1,
  maxObjectHeightCm: 15,
  minBeamPosM: -5,
  maxBeamPosM: 5,
  maxForces: 6,
  maxForceN: 200,
  maxPulleyStrands: 6,
  maxExamples: 8,
} as const;

const SHARED_KEYS = [
  'id',
  'engine',
  'schemaVersion',
  'minEngineVersion',
  'title',
  'instructions',
  'accessibilityLabel',
  'fallbackText',
  'hints',
  'persistCompletion',
  'labKind',
  'mode',
  'curriculumLevel',
  'interactionMode',
  'subjectTag',
  'modelNote',
  'prediction',
  'successExplanation',
  'exploreFurther',
  'isAssessment',
  'goal',
  'examples',
] as const;

const MODE_SPECIFIC_KEYS: Record<PhysicsWorkbenchMode, readonly string[]> = {
  reflection: ['initialIncidentAngleDeg'],
  refraction: ['initialIncidentAngleDeg', 'initialN1', 'initialN2', 'medium1Name', 'medium2Name'],
  'thin-lens': ['elementKind', 'initialFocalLengthCm', 'initialObjectDistanceCm', 'initialObjectHeightCm'],
  'spherical-mirror': ['elementKind', 'initialFocalLengthCm', 'initialObjectDistanceCm', 'initialObjectHeightCm'],
  moments: ['initialPivotPositionM', 'initialForces', 'equilibriumToleranceNm'],
  'simple-machines': [
    'machineKind',
    'initialLoadN',
    'initialLoadDistanceM',
    'initialEfficiencyPct',
    'initialEffortArmM',
    'initialLoadArmM',
    'initialSupportingStrands',
    'initialPlaneLengthM',
    'initialPlaneHeightM',
  ],
};

/** Strict per-mode allowed challenge metrics (prevents cross-mode invalid goals like requireTIR on moments!) */
const MODE_ALLOWED_METRICS: Record<PhysicsWorkbenchMode, ReadonlySet<PhysicsChallengeGoal['metric']>> = {
  reflection: new Set(['reflectedAngleDeg', 'angleBetweenRaysDeg']),
  refraction: new Set(['refractedAngleDeg', 'requireTIR']),
  'thin-lens': new Set(['imageDistanceCm', 'requireVirtualImage', 'requireImageAtInfinity']),
  'spherical-mirror': new Set(['imageDistanceCm', 'requireVirtualImage', 'requireImageAtInfinity']),
  moments: new Set(['requireRotationalEquilibrium']),
  'simple-machines': new Set(['actualEffortN', 'mechanicalAdvantage']),
};

type NumericPhysicsMetric =
  | 'reflectedAngleDeg'
  | 'angleBetweenRaysDeg'
  | 'refractedAngleDeg'
  | 'imageDistanceCm'
  | 'actualEffortN'
  | 'mechanicalAdvantage';

const NUMERIC_METRICS = new Set<PhysicsChallengeGoal['metric']>([
  'reflectedAngleDeg',
  'angleBetweenRaysDeg',
  'refractedAngleDeg',
  'imageDistanceCm',
  'actualEffortN',
  'mechanicalAdvantage',
]);

/** Metric-specific tolerance bounds replacing the overly broad 0.01..50 range (Step 5G closure). */
const METRIC_TOLERANCE_BOUNDS: Record<NumericPhysicsMetric, { min: number; max: number; unit: string }> = {
  reflectedAngleDeg: { min: 0.01, max: 5, unit: '°' },
  angleBetweenRaysDeg: { min: 0.01, max: 10, unit: '°' },
  refractedAngleDeg: { min: 0.01, max: 5, unit: '°' },
  imageDistanceCm: { min: 0.05, max: 10, unit: ' cm' },
  actualEffortN: { min: 0.05, max: 25, unit: ' N' },
  mechanicalAdvantage: { min: 0.01, max: 1.0, unit: '' },
};

const EXAMPLE_META_KEYS = ['id', 'label', 'prompt', 'modelNote', 'successExplanation', 'goal'] as const;
const GOAL_ALLOWED_KEYS = new Set(['description', 'metric', 'targetValue', 'tolerance']);
const FORCE_ALLOWED_KEYS = new Set(['id', 'label', 'forceN', 'positionM', 'direction']);
const VALID_MODES = new Set<PhysicsWorkbenchMode>([
  'reflection',
  'refraction',
  'thin-lens',
  'spherical-mirror',
  'moments',
  'simple-machines',
]);
const VALID_LEVELS = new Set(['introductory', 'igcse', 'as-a-level']);
const VALID_INTERACTION_MODES = new Set<PhysicsInteractionMode>(['free-exploration', 'guided', 'independent-challenge']);

function isFiniteInRange(n: unknown, min: number, max: number): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
}

function checkAllowed(rec: Record<string, unknown>, allowed: ReadonlySet<string>, ctx: string, errors: string[]): void {
  for (const k of Object.keys(rec)) {
    if (!allowed.has(k)) errors.push(`Unknown field "${k}" in ${ctx}.`);
  }
}

function validateGoal(
  mode: PhysicsWorkbenchMode,
  raw: unknown,
  ownerRec: Record<string, unknown>,
  ctx: string,
  errors: string[],
): void {
  if (raw === undefined) return;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    errors.push(`${ctx}.goal must be an object.`);
    return;
  }
  const g = raw as Record<string, unknown>;
  checkAllowed(g, GOAL_ALLOWED_KEYS, `${ctx}.goal`, errors);
  if (typeof g.description !== 'string' || g.description.trim().length < 4) {
    errors.push(`${ctx}.goal.description must be a non-empty string.`);
  }
  const metric = g.metric as PhysicsChallengeGoal['metric'];
  if (typeof metric !== 'string' || !MODE_ALLOWED_METRICS[mode].has(metric)) {
    errors.push(`${ctx}.goal.metric "${String(g.metric)}" is not valid for mode "${mode}".`);
    return;
  }

  const elementKind = typeof ownerRec.elementKind === 'string' ? ownerRec.elementKind : undefined;
  const machineKind = typeof ownerRec.machineKind === 'string' ? ownerRec.machineKind : undefined;

  if (NUMERIC_METRICS.has(metric)) {
    const numMetric = metric as NumericPhysicsMetric;
    if (typeof g.targetValue !== 'number' || !Number.isFinite(g.targetValue)) {
      errors.push(`${ctx}.goal.targetValue must be a finite number for numeric metric "${metric}".`);
    } else {
      // Achievability bounds within supported model and UI ranges
      if (numMetric === 'reflectedAngleDeg' && (g.targetValue < LIMITS.minIncidenceDeg || g.targetValue > LIMITS.maxIncidenceDeg)) {
        errors.push(`${ctx}.goal.targetValue ${g.targetValue}° is outside achievable reflection range ${LIMITS.minIncidenceDeg}..${LIMITS.maxIncidenceDeg}°.`);
      }
      if (numMetric === 'angleBetweenRaysDeg' && (g.targetValue < 0 || g.targetValue > 2 * LIMITS.maxIncidenceDeg)) {
        errors.push(`${ctx}.goal.targetValue ${g.targetValue}° is outside achievable range 0..${2 * LIMITS.maxIncidenceDeg}°.`);
      }
      if (numMetric === 'refractedAngleDeg' && (g.targetValue < 0 || g.targetValue >= 90)) {
        errors.push(`${ctx}.goal.targetValue ${g.targetValue}° is outside achievable refraction range [0°, 90°).`);
      }
      if (numMetric === 'imageDistanceCm') {
        if (elementKind === 'diverging-lens' || elementKind === 'convex-mirror') {
          if (g.targetValue >= 0 || g.targetValue <= -LIMITS.maxFocalLengthCm) {
            errors.push(`${ctx}.goal.targetValue ${g.targetValue} cm is not achievable for ${elementKind} (virtual image distance must satisfy -${LIMITS.maxFocalLengthCm} < v < 0 cm).`);
          }
        } else if (g.targetValue === 0 || Math.abs(g.targetValue) < 1 || Math.abs(g.targetValue) > 500) {
          errors.push(`${ctx}.goal.targetValue ${g.targetValue} cm is outside achievable optical image distance range (1 <= |v| <= 500 cm).`);
        }
      }
      if (numMetric === 'mechanicalAdvantage') {
        const maMax = machineKind === 'pulley' ? LIMITS.maxPulleyStrands : machineKind === 'lever' ? 100 : 200;
        const maMin = machineKind === 'lever' ? 0.001 : 0.1;
        if (g.targetValue < maMin || g.targetValue > maMax) {
          errors.push(`${ctx}.goal.targetValue ${g.targetValue} is outside achievable mechanicalAdvantage range ${maMin}..${maMax} for ${machineKind ?? 'simple-machines'}.`);
        }
      }
      if (numMetric === 'actualEffortN') {
        const loadN = isFiniteInRange(ownerRec.initialLoadN, 1, 5000) ? ownerRec.initialLoadN : 100;
        const vrMax = machineKind === 'pulley' ? LIMITS.maxPulleyStrands : machineKind === 'lever' ? 100 : 200;
        const vrMin = machineKind === 'lever' ? 0.01 : 1;
        const minEffort = loadN / vrMax; // best case: max VR at 100% efficiency
        const maxEffort = loadN / (vrMin * 0.1); // worst case: min VR at 10% efficiency
        if (g.targetValue <= 0 || g.targetValue < minEffort - 1e-6 || g.targetValue > maxEffort + 1e-6) {
          errors.push(
            `${ctx}.goal.targetValue ${g.targetValue} N is outside achievable actualEffortN range ${minEffort.toFixed(2)}..${maxEffort.toFixed(2)} N for ${machineKind ?? 'simple-machines'} (load ${loadN} N).`,
          );
        }
      }
    }
    const tolBounds = METRIC_TOLERANCE_BOUNDS[numMetric];
    if (g.tolerance !== undefined && !isFiniteInRange(g.tolerance, tolBounds.min, tolBounds.max)) {
      errors.push(
        `${ctx}.goal.tolerance for "${numMetric}" must be a finite number between ${tolBounds.min} and ${tolBounds.max}${tolBounds.unit}.`,
      );
    }
  } else {
    if (g.targetValue !== undefined) {
      errors.push(`${ctx}.goal.targetValue must not be set for boolean/qualitative metric "${metric}".`);
    }
    if (g.tolerance !== undefined) {
      errors.push(`${ctx}.goal.tolerance must not be set for boolean/qualitative metric "${metric}".`);
    }
    if (metric === 'requireImageAtInfinity' && (elementKind === 'diverging-lens' || elementKind === 'convex-mirror')) {
      errors.push(`${ctx}.goal.metric "requireImageAtInfinity" is not achievable for ${elementKind} with a real object.`);
    }
  }
}

function validateModePayload(mode: PhysicsWorkbenchMode, rec: Record<string, unknown>, ctx: string, errors: string[]): void {
  if (mode === 'reflection') {
    const angle = rec.initialIncidentAngleDeg === undefined ? 30 : rec.initialIncidentAngleDeg;
    if (!isFiniteInRange(angle, LIMITS.minIncidenceDeg, LIMITS.maxIncidenceDeg)) {
      errors.push(`${ctx}.initialIncidentAngleDeg must be between ${LIMITS.minIncidenceDeg} and ${LIMITS.maxIncidenceDeg}.`);
    }
    return;
  }

  if (mode === 'refraction') {
    const angle = rec.initialIncidentAngleDeg === undefined ? 30 : rec.initialIncidentAngleDeg;
    const n1 = rec.initialN1 === undefined ? 1.0 : rec.initialN1;
    const n2 = rec.initialN2 === undefined ? 1.52 : rec.initialN2;
    if (!isFiniteInRange(angle, LIMITS.minIncidenceDeg, LIMITS.maxIncidenceDeg)) {
      errors.push(`${ctx}.initialIncidentAngleDeg must be between ${LIMITS.minIncidenceDeg} and ${LIMITS.maxIncidenceDeg}.`);
    }
    if (!isFiniteInRange(n1, LIMITS.minRefractiveIndex, LIMITS.maxRefractiveIndex)) {
      errors.push(`${ctx}.initialN1 must be between ${LIMITS.minRefractiveIndex} and ${LIMITS.maxRefractiveIndex}.`);
    }
    if (!isFiniteInRange(n2, LIMITS.minRefractiveIndex, LIMITS.maxRefractiveIndex)) {
      errors.push(`${ctx}.initialN2 must be between ${LIMITS.minRefractiveIndex} and ${LIMITS.maxRefractiveIndex}.`);
    }
    return;
  }

  if (mode === 'thin-lens' || mode === 'spherical-mirror') {
    const expectedKinds =
      mode === 'thin-lens' ? ['converging-lens', 'diverging-lens'] : ['concave-mirror', 'convex-mirror'];
    if (typeof rec.elementKind !== 'string' || !expectedKinds.includes(rec.elementKind)) {
      errors.push(`${ctx}.elementKind must be one of ${expectedKinds.join(', ')}.`);
    }
    const f = rec.initialFocalLengthCm === undefined ? 12 : rec.initialFocalLengthCm;
    const u = rec.initialObjectDistanceCm === undefined ? 24 : rec.initialObjectDistanceCm;
    const ho = rec.initialObjectHeightCm === undefined ? 6 : rec.initialObjectHeightCm;
    if (!isFiniteInRange(f, LIMITS.minFocalLengthCm, LIMITS.maxFocalLengthCm)) {
      errors.push(`${ctx}.initialFocalLengthCm must be between ${LIMITS.minFocalLengthCm} and ${LIMITS.maxFocalLengthCm}.`);
    }
    if (!isFiniteInRange(u, LIMITS.minObjectDistCm, LIMITS.maxObjectDistCm)) {
      errors.push(`${ctx}.initialObjectDistanceCm must be between ${LIMITS.minObjectDistCm} and ${LIMITS.maxObjectDistCm}.`);
    }
    if (!isFiniteInRange(ho, LIMITS.minObjectHeightCm, LIMITS.maxObjectHeightCm)) {
      errors.push(`${ctx}.initialObjectHeightCm must be between ${LIMITS.minObjectHeightCm} and ${LIMITS.maxObjectHeightCm}.`);
    }
    return;
  }

  if (mode === 'moments') {
    const pivot = rec.initialPivotPositionM === undefined ? 0 : rec.initialPivotPositionM;
    if (!isFiniteInRange(pivot, LIMITS.minBeamPosM, LIMITS.maxBeamPosM)) {
      errors.push(`${ctx}.initialPivotPositionM must be between ${LIMITS.minBeamPosM} and ${LIMITS.maxBeamPosM}.`);
    }
    if (!Array.isArray(rec.initialForces) || rec.initialForces.length < 1 || rec.initialForces.length > LIMITS.maxForces) {
      errors.push(`${ctx}.initialForces must contain 1 to ${LIMITS.maxForces} force objects.`);
      return;
    }
    const seenIds = new Set<string>();
    for (let i = 0; i < rec.initialForces.length; i++) {
      const f = rec.initialForces[i];
      if (!f || typeof f !== 'object' || Array.isArray(f)) {
        errors.push(`${ctx}.initialForces[${i}] must be an object.`);
        continue;
      }
      const fRec = f as Record<string, unknown>;
      checkAllowed(fRec, FORCE_ALLOWED_KEYS, `${ctx}.initialForces[${i}]`, errors);
      if (typeof fRec.id !== 'string' || !fRec.id.trim()) {
        errors.push(`${ctx}.initialForces[${i}].id must be a non-empty string.`);
      } else if (seenIds.has(fRec.id)) {
        errors.push(`${ctx}: duplicate force id "${fRec.id}".`);
      } else {
        seenIds.add(fRec.id);
      }
      if (typeof fRec.label !== 'string' || !fRec.label.trim()) {
        errors.push(`${ctx}.initialForces[${i}].label must be a non-empty string.`);
      }
      if (!isFiniteInRange(fRec.forceN, 0, LIMITS.maxForceN)) {
        errors.push(`${ctx}.initialForces[${i}].forceN must be between 0 and ${LIMITS.maxForceN}.`);
      }
      if (!isFiniteInRange(fRec.positionM, LIMITS.minBeamPosM, LIMITS.maxBeamPosM)) {
        errors.push(`${ctx}.initialForces[${i}].positionM must be between ${LIMITS.minBeamPosM} and ${LIMITS.maxBeamPosM}.`);
      }
      if (fRec.direction !== 'down' && fRec.direction !== 'up') {
        errors.push(`${ctx}.initialForces[${i}].direction must be "down" or "up".`);
      }
    }
    return;
  }

  // simple-machines
  const mk = rec.machineKind;
  if (mk !== 'lever' && mk !== 'pulley' && mk !== 'inclined-plane') {
    errors.push(`${ctx}.machineKind must be "lever", "pulley", or "inclined-plane".`);
    return;
  }
  const loadN = rec.initialLoadN ?? 100;
  const dLoad = rec.initialLoadDistanceM ?? 1;
  const eff = rec.initialEfficiencyPct ?? 100;
  if (!isFiniteInRange(loadN, 1, 5000)) errors.push(`${ctx}.initialLoadN must be between 1 and 5000.`);
  if (!isFiniteInRange(dLoad, 0.1, 20)) errors.push(`${ctx}.initialLoadDistanceM must be between 0.1 and 20.`);
  if (!isFiniteInRange(eff, 10, 100)) errors.push(`${ctx}.initialEfficiencyPct must be between 10 and 100.`);

  if (mk === 'lever') {
    if (!isFiniteInRange(rec.initialEffortArmM, 0.1, 10) || !isFiniteInRange(rec.initialLoadArmM, 0.1, 10)) {
      errors.push(`${ctx}: lever requires initialEffortArmM and initialLoadArmM in 0.1..10 m.`);
    }
  } else if (mk === 'pulley') {
    const s = rec.initialSupportingStrands;
    if (typeof s !== 'number' || !Number.isInteger(s) || s < 1 || s > LIMITS.maxPulleyStrands) {
      errors.push(`${ctx}: pulley requires integer initialSupportingStrands in 1..${LIMITS.maxPulleyStrands}.`);
    }
  } else {
    const len = rec.initialPlaneLengthM;
    const h = rec.initialPlaneHeightM;
    if (!isFiniteInRange(len, 0.5, 20) || !isFiniteInRange(h, 0.1, 20) || h > len) {
      errors.push(`${ctx}: inclined-plane requires initialPlaneLengthM in 0.5..20, initialPlaneHeightM in 0.1..20, and height <= length.`);
    }
  }
}

export function validatePhysicsWorkbenchConfig(obj: Record<string, unknown>, errors: string[]): void {
  const mode = obj.mode as PhysicsWorkbenchMode;
  if (typeof mode !== 'string' || !VALID_MODES.has(mode)) {
    errors.push(
      'physics-workbench "mode" must be reflection, refraction, thin-lens, spherical-mirror, moments, or simple-machines.',
    );
    return;
  }

  const allowedTop = new Set<string>([...SHARED_KEYS, ...MODE_SPECIFIC_KEYS[mode]]);
  checkAllowed(obj, allowedTop, `physics-workbench(${mode})`, errors);

  if (typeof obj.curriculumLevel !== 'string' || !VALID_LEVELS.has(obj.curriculumLevel)) {
    errors.push('physics-workbench "curriculumLevel" must be "introductory", "igcse", or "as-a-level".');
  }
  if (
    obj.interactionMode !== undefined &&
    (typeof obj.interactionMode !== 'string' || !VALID_INTERACTION_MODES.has(obj.interactionMode as PhysicsInteractionMode))
  ) {
    errors.push('physics-workbench "interactionMode" must be "free-exploration", "guided", or "independent-challenge".');
  }

  if (obj.isAssessment !== undefined && typeof obj.isAssessment !== 'boolean') {
    errors.push(`physics-workbench(${mode}) "isAssessment" must be a boolean.`);
  }
  if (obj.isAssessment === true && obj.exploreFurther === true) {
    errors.push(`physics-workbench(${mode}) cannot enable "exploreFurther" when "isAssessment" is true.`);
  }
  const requiresGoal = obj.interactionMode === 'independent-challenge' || obj.isAssessment === true;
  if (requiresGoal && obj.goal === undefined) {
    errors.push(
      `physics-workbench(${mode}) requires a valid "goal" when interactionMode is "independent-challenge" or isAssessment is true.`,
    );
  }

  validateGoal(mode, obj.goal, obj, `physics-workbench(${mode})`, errors);
  validateModePayload(mode, obj, `physics-workbench(${mode})`, errors);

  if (obj.examples !== undefined) {
    if (!Array.isArray(obj.examples) || obj.examples.length < 1 || obj.examples.length > LIMITS.maxExamples) {
      errors.push(`physics-workbench "examples" must contain 1 to ${LIMITS.maxExamples} validated examples.`);
      return;
    }
    const allowedEx = new Set<string>([...EXAMPLE_META_KEYS, ...MODE_SPECIFIC_KEYS[mode]]);
    const seenIds = new Set<string>();
    obj.examples.forEach((rawEx, idx) => {
      const ctx = `physics-workbench(${mode}).examples[${idx}]`;
      if (!rawEx || typeof rawEx !== 'object' || Array.isArray(rawEx)) {
        errors.push(`${ctx} must be an object.`);
        return;
      }
      const rec = rawEx as Record<string, unknown>;
      checkAllowed(rec, allowedEx, ctx, errors);
      if (typeof rec.id !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(rec.id)) {
        errors.push(`${ctx}.id must be a 1-40 char identifier.`);
      } else if (seenIds.has(rec.id)) {
        errors.push(`Duplicate example id "${rec.id}" in physics-workbench(${mode}).examples.`);
      } else {
        seenIds.add(rec.id);
      }
      if (typeof rec.label !== 'string' || rec.label.trim().length < 2) {
        errors.push(`${ctx}.label must be a non-empty string.`);
      }
      validateGoal(mode, rec.goal, rec, ctx, errors);
      validateModePayload(mode, rec, ctx, errors);
    });
  }
}
