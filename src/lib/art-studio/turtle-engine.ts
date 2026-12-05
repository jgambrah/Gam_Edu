/**
 * Deterministic, Bounded Turtle Graphics & Art Studio AST Interpreter (Step 5H Foundation).
 *
 * Security & Architecture:
 * - Pure TypeScript JSON AST interpreter: ZERO eval(), ZERO new Function(), ZERO DOM/network access.
 * - Strict schema validation with explicit numeric bounds, colour allowlist, and nesting/step caps.
 * - Emits structured per-step execution trace snapshots for Play / Step / Stop / Reset and future tracing.
 * - Generates semantically accurate read-only Python (turtle) and Cambridge 0478 Pseudocode previews.
 * - Includes deterministic educational grading with zero paid AI and zero Firestore writes.
 */

import type {
  DrawingCommandInterface,
  DrawingPoint,
  DrawingSegment,
  ExecutionTraceEvent,
} from '@/lib/coding-platform/execution-contract';

export const ART_STUDIO_LIMITS = {
  canvasWidth: 600,
  canvasHeight: 420,
  minCoordX: -300,
  maxCoordX: 300,
  minCoordY: -210,
  maxCoordY: 210,
  maxMoveSteps: 400,
  maxTurnDegrees: 720,
  minPenWidth: 1,
  maxPenWidth: 16,
  maxCommands: 120,
  maxRepeatCount: 360,
  maxRepeatNesting: 4,
  maxExecutedSteps: 2000,
  maxSegments: 2000,
} as const;

export const ART_PALETTE = [
  { name: 'Indigo', hex: '#4F46E5' },
  { name: 'Crimson', hex: '#DC2626' },
  { name: 'Emerald', hex: '#16A34A' },
  { name: 'Amber', hex: '#D97706' },
  { name: 'Sky', hex: '#0284C7' },
  { name: 'Violet', hex: '#7C3AED' },
  { name: 'Rose', hex: '#E11D48' },
  { name: 'Charcoal', hex: '#0F172A' },
] as const;

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export type ArtCommandNode =
  | (DrawingCommandInterface & { type: 'forward'; steps: number })
  | (DrawingCommandInterface & { type: 'backward'; steps: number })
  | (DrawingCommandInterface & { type: 'turnRight'; degrees: number })
  | (DrawingCommandInterface & { type: 'turnLeft'; degrees: number })
  | (DrawingCommandInterface & { type: 'penUp' })
  | (DrawingCommandInterface & { type: 'penDown' })
  | (DrawingCommandInterface & { type: 'setColor'; color: string })
  | (DrawingCommandInterface & { type: 'setWidth'; width: number })
  | (DrawingCommandInterface & { type: 'goto'; x: number; y: number })
  | (DrawingCommandInterface & { type: 'setHeading'; degrees: number })
  | (DrawingCommandInterface & { type: 'clear' })
  | (DrawingCommandInterface & { type: 'repeat'; times: number; body: ArtCommandNode[] });

export interface TurtleState {
  x: number;
  y: number;
  /** Heading in degrees: 0 = East (+x), 90 = North (+y), 180 = West, 270 = South (standard math orientation) */
  heading: number;
  penDown: boolean;
  color: string;
  width: number;
}

export interface ArtTraceStep extends ExecutionTraceEvent {
  stateAfter: TurtleState;
  segmentCountAfter: number;
}

export interface ArtExecutionResult {
  ok: boolean;
  error?: string;
  limitHit?: boolean;
  segments: DrawingSegment[];
  finalState: TurtleState;
  trace: ArtTraceStep[];
  visitedPoints: DrawingPoint[];
  distinctColors: string[];
  usedRepeat: boolean;
  executedSteps: number;
}

export interface ArtValidationResult {
  ok: boolean;
  errors: string[];
  totalNodes: number;
}

export interface ArtChallengeGoal {
  minSegments?: number;
  maxSegments?: number;
  requireRepeat?: boolean;
  minDistinctColors?: number;
  requireClosedShape?: boolean;
  closedTolerancePx?: number;
  minBoundingWidth?: number;
  minBoundingHeight?: number;
  targetPoints?: Array<{ x: number; y: number; tolerance?: number }>;
}

export interface ArtGradeResult {
  passed: boolean;
  checks: Array<{ label: string; passed: boolean; detail: string }>;
}

const VALID_TYPES = new Set<ArtCommandNode['type']>([
  'forward',
  'backward',
  'turnRight',
  'turnLeft',
  'penUp',
  'penDown',
  'setColor',
  'setWidth',
  'goto',
  'setHeading',
  'clear',
  'repeat',
]);

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round2(v: number): number {
  const r = Math.round(v * 100) / 100;
  return Object.is(r, -0) ? 0 : r;
}

function normalizeHeading(deg: number): number {
  const m = ((deg % 360) + 360) % 360;
  return round2(m === 360 ? 0 : m);
}

export function createInitialTurtleState(): TurtleState {
  return {
    x: 0,
    y: 0,
    heading: 0,
    penDown: true,
    color: '#4F46E5',
    width: 3,
  };
}

/**
 * Strictly validates an Art Studio JSON AST before execution.
 * Enforces allowlisted command types, numeric ranges, hex colour format, nesting depth, and node count.
 */
export function validateArtProgram(program: unknown): ArtValidationResult {
  const errors: string[] = [];
  if (!Array.isArray(program)) {
    return { ok: false, errors: ['Program must be an array of drawing commands.'], totalNodes: 0 };
  }

  let totalNodes = 0;

  function walk(nodes: unknown[], depth: number) {
    for (let i = 0; i < nodes.length; i++) {
      totalNodes++;
      if (totalNodes > ART_STUDIO_LIMITS.maxCommands) {
        errors.push(`Program exceeds maximum of ${ART_STUDIO_LIMITS.maxCommands} commands.`);
        return;
      }
      const raw = nodes[i];
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        errors.push(`Command #${totalNodes} must be an object.`);
        continue;
      }
      const node = raw as Record<string, unknown>;
      if (typeof node.id !== 'string' || !node.id.trim()) {
        errors.push(`Command #${totalNodes} is missing a valid string id.`);
      }
      if (typeof node.type !== 'string' || !VALID_TYPES.has(node.type as ArtCommandNode['type'])) {
        errors.push(`Command #${totalNodes} has unsupported type "${String(node.type)}".`);
        continue;
      }

      switch (node.type) {
        case 'forward':
        case 'backward':
          if (!isFiniteNum(node.steps) || Math.abs(node.steps) > ART_STUDIO_LIMITS.maxMoveSteps) {
            errors.push(`${node.type} steps must be a finite number between -${ART_STUDIO_LIMITS.maxMoveSteps} and ${ART_STUDIO_LIMITS.maxMoveSteps}.`);
          }
          break;
        case 'turnRight':
        case 'turnLeft':
        case 'setHeading':
          if (!isFiniteNum(node.degrees) || Math.abs(node.degrees) > ART_STUDIO_LIMITS.maxTurnDegrees) {
            errors.push(`${node.type} degrees must be a finite number between -${ART_STUDIO_LIMITS.maxTurnDegrees} and ${ART_STUDIO_LIMITS.maxTurnDegrees}.`);
          }
          break;
        case 'setColor':
          if (typeof node.color !== 'string' || !HEX_COLOR_RE.test(node.color)) {
            errors.push(`setColor requires a 6-digit hex colour like #4F46E5.`);
          }
          break;
        case 'setWidth':
          if (!isFiniteNum(node.width) || node.width < ART_STUDIO_LIMITS.minPenWidth || node.width > ART_STUDIO_LIMITS.maxPenWidth) {
            errors.push(`setWidth must be between ${ART_STUDIO_LIMITS.minPenWidth} and ${ART_STUDIO_LIMITS.maxPenWidth}.`);
          }
          break;
        case 'goto':
          if (
            !isFiniteNum(node.x) ||
            !isFiniteNum(node.y) ||
            node.x < ART_STUDIO_LIMITS.minCoordX ||
            node.x > ART_STUDIO_LIMITS.maxCoordX ||
            node.y < ART_STUDIO_LIMITS.minCoordY ||
            node.y > ART_STUDIO_LIMITS.maxCoordY
          ) {
            errors.push(`goto(x, y) must stay within x:[${ART_STUDIO_LIMITS.minCoordX},${ART_STUDIO_LIMITS.maxCoordX}], y:[${ART_STUDIO_LIMITS.minCoordY},${ART_STUDIO_LIMITS.maxCoordY}].`);
          }
          break;
        case 'repeat':
          if (depth >= ART_STUDIO_LIMITS.maxRepeatNesting) {
            errors.push(`Repeat nesting exceeds maximum depth of ${ART_STUDIO_LIMITS.maxRepeatNesting}.`);
            break;
          }
          if (!isFiniteNum(node.times) || !Number.isInteger(node.times) || node.times < 1 || node.times > ART_STUDIO_LIMITS.maxRepeatCount) {
            errors.push(`repeat times must be an integer between 1 and ${ART_STUDIO_LIMITS.maxRepeatCount}.`);
          }
          if (!Array.isArray(node.body)) {
            errors.push(`repeat body must be an array of commands.`);
          } else {
            walk(node.body, depth + 1);
          }
          break;
        case 'penUp':
        case 'penDown':
        case 'clear':
          break;
      }
    }
  }

  walk(program, 0);
  return { ok: errors.length === 0, errors, totalNodes };
}

/**
 * Deterministically executes a validated Art Studio AST program within strict resource caps.
 */
export function executeArtProgram(program: ArtCommandNode[]): ArtExecutionResult {
  const validation = validateArtProgram(program);
  const initialState = createInitialTurtleState();
  if (!validation.ok) {
    return {
      ok: false,
      error: validation.errors[0] || 'Invalid drawing program.',
      segments: [],
      finalState: initialState,
      trace: [],
      visitedPoints: [{ x: 0, y: 0 }],
      distinctColors: [],
      usedRepeat: false,
      executedSteps: 0,
    };
  }

  const state: TurtleState = { ...initialState };
  const segments: DrawingSegment[] = [];
  const trace: ArtTraceStep[] = [];
  const visitedPoints: DrawingPoint[] = [{ x: 0, y: 0 }];
  const colorSet = new Set<string>();
  let usedRepeat = false;
  let executedSteps = 0;
  let limitHit = false;
  let limitMessage: string | undefined;

  function recordTrace(commandId: string, label: string, detail?: string) {
    trace.push({
      stepIndex: executedSteps,
      commandId,
      label,
      detail,
      stateAfter: { ...state },
      segmentCountAfter: segments.length,
    });
  }

  function moveBy(commandId: string, distance: number, label: string) {
    const rad = (state.heading * Math.PI) / 180;
    const from = { x: state.x, y: state.y };
    const nextX = round2(clamp(state.x + Math.cos(rad) * distance, ART_STUDIO_LIMITS.minCoordX, ART_STUDIO_LIMITS.maxCoordX));
    const nextY = round2(clamp(state.y + Math.sin(rad) * distance, ART_STUDIO_LIMITS.minCoordY, ART_STUDIO_LIMITS.maxCoordY));
    state.x = nextX;
    state.y = nextY;
    visitedPoints.push({ x: nextX, y: nextY });

    if (state.penDown && (from.x !== nextX || from.y !== nextY)) {
      if (segments.length >= ART_STUDIO_LIMITS.maxSegments) {
        limitHit = true;
        limitMessage = `Reached the safe limit of ${ART_STUDIO_LIMITS.maxSegments} drawn lines.`;
        return;
      }
      segments.push({
        from,
        to: { x: nextX, y: nextY },
        color: state.color,
        width: state.width,
        stepIndex: executedSteps,
      });
      colorSet.add(state.color.toUpperCase());
    }
    recordTrace(commandId, label, `Position (${state.x}, ${state.y})`);
  }

  function runList(nodes: ArtCommandNode[]) {
    for (const node of nodes) {
      if (limitHit) return;

      if (node.type === 'repeat') {
        usedRepeat = true;
        for (let iter = 0; iter < node.times; iter++) {
          if (limitHit) return;
          runList(node.body);
        }
        continue;
      }

      executedSteps++;
      if (executedSteps > ART_STUDIO_LIMITS.maxExecutedSteps) {
        limitHit = true;
        limitMessage = `Stopped after ${ART_STUDIO_LIMITS.maxExecutedSteps} drawing steps to keep the browser responsive.`;
        return;
      }

      switch (node.type) {
        case 'forward':
          moveBy(node.id, node.steps, `Forward ${node.steps}`);
          break;
        case 'backward':
          moveBy(node.id, -node.steps, `Backward ${node.steps}`);
          break;
        case 'turnRight':
          state.heading = normalizeHeading(state.heading - node.degrees);
          recordTrace(node.id, `Turn Right ${node.degrees}°`, `Heading ${state.heading}°`);
          break;
        case 'turnLeft':
          state.heading = normalizeHeading(state.heading + node.degrees);
          recordTrace(node.id, `Turn Left ${node.degrees}°`, `Heading ${state.heading}°`);
          break;
        case 'setHeading':
          state.heading = normalizeHeading(node.degrees);
          recordTrace(node.id, `Face ${node.degrees}°`, `Heading ${state.heading}°`);
          break;
        case 'penUp':
          state.penDown = false;
          recordTrace(node.id, 'Pen Up', 'Moving without drawing');
          break;
        case 'penDown':
          state.penDown = true;
          recordTrace(node.id, 'Pen Down', 'Ready to draw');
          break;
        case 'setColor':
          state.color = node.color.toUpperCase();
          recordTrace(node.id, `Colour ${state.color}`);
          break;
        case 'setWidth':
          state.width = node.width;
          recordTrace(node.id, `Pen Width ${node.width}px`);
          break;
        case 'goto': {
          const from = { x: state.x, y: state.y };
          state.x = round2(node.x);
          state.y = round2(node.y);
          visitedPoints.push({ x: state.x, y: state.y });
          if (state.penDown && (from.x !== state.x || from.y !== state.y)) {
            if (segments.length >= ART_STUDIO_LIMITS.maxSegments) {
              limitHit = true;
              limitMessage = `Reached the safe limit of ${ART_STUDIO_LIMITS.maxSegments} drawn lines.`;
              return;
            }
            segments.push({
              from,
              to: { x: state.x, y: state.y },
              color: state.color,
              width: state.width,
              stepIndex: executedSteps,
            });
            colorSet.add(state.color.toUpperCase());
          }
          recordTrace(node.id, `Go to (${state.x}, ${state.y})`);
          break;
        }
        case 'clear':
          segments.length = 0;
          colorSet.clear();
          recordTrace(node.id, 'Clear Canvas');
          break;
      }
    }
  }

  runList(program);

  return {
    ok: !limitHit,
    error: limitMessage,
    limitHit,
    segments,
    finalState: { ...state },
    trace,
    visitedPoints,
    distinctColors: Array.from(colorSet),
    usedRepeat,
    executedSteps,
  };
}

/**
 * Generates semantically accurate, read-only Python `turtle` code corresponding to the visual blocks.
 */
export function emitPythonTurtleCode(program: ArtCommandNode[]): string {
  const lines: string[] = [
    '# Read-only Python correspondence (Art Studio)',
    'import turtle',
    't = turtle.Turtle()',
  ];

  function emit(nodes: ArtCommandNode[], indent: string) {
    for (const n of nodes) {
      switch (n.type) {
        case 'forward':
          lines.push(`${indent}t.forward(${n.steps})`);
          break;
        case 'backward':
          lines.push(`${indent}t.backward(${n.steps})`);
          break;
        case 'turnRight':
          lines.push(`${indent}t.right(${n.degrees})`);
          break;
        case 'turnLeft':
          lines.push(`${indent}t.left(${n.degrees})`);
          break;
        case 'setHeading':
          lines.push(`${indent}t.setheading(${n.degrees})`);
          break;
        case 'penUp':
          lines.push(`${indent}t.penup()`);
          break;
        case 'penDown':
          lines.push(`${indent}t.pendown()`);
          break;
        case 'setColor':
          lines.push(`${indent}t.pencolor("${n.color}")`);
          break;
        case 'setWidth':
          lines.push(`${indent}t.pensize(${n.width})`);
          break;
        case 'goto':
          lines.push(`${indent}t.goto(${n.x}, ${n.y})`);
          break;
        case 'clear':
          lines.push(`${indent}t.clear()`);
          break;
        case 'repeat':
          lines.push(`${indent}for _ in range(${n.times}):`);
          if (n.body.length === 0) {
            lines.push(`${indent}    pass`);
          } else {
            emit(n.body, `${indent}    `);
          }
          break;
      }
    }
  }

  emit(program, '');
  return lines.join('\n');
}

/**
 * Generates semantically accurate, read-only Cambridge 0478-style pseudocode from the visual blocks.
 */
export function emitPseudocodeTurtle(program: ArtCommandNode[]): string {
  const lines: string[] = ['// Read-only Cambridge 0478 Pseudocode correspondence'];
  let loopCounter = 0;

  function emit(nodes: ArtCommandNode[], indent: string) {
    for (const n of nodes) {
      switch (n.type) {
        case 'forward':
          lines.push(`${indent}CALL Forward(${n.steps})`);
          break;
        case 'backward':
          lines.push(`${indent}CALL Backward(${n.steps})`);
          break;
        case 'turnRight':
          lines.push(`${indent}CALL TurnRight(${n.degrees})`);
          break;
        case 'turnLeft':
          lines.push(`${indent}CALL TurnLeft(${n.degrees})`);
          break;
        case 'setHeading':
          lines.push(`${indent}CALL SetHeading(${n.degrees})`);
          break;
        case 'penUp':
          lines.push(`${indent}CALL PenUp()`);
          break;
        case 'penDown':
          lines.push(`${indent}CALL PenDown()`);
          break;
        case 'setColor':
          lines.push(`${indent}CALL SetColour("${n.color}")`);
          break;
        case 'setWidth':
          lines.push(`${indent}CALL SetPenWidth(${n.width})`);
          break;
        case 'goto':
          lines.push(`${indent}CALL GoTo(${n.x}, ${n.y})`);
          break;
        case 'clear':
          lines.push(`${indent}CALL ClearCanvas()`);
          break;
        case 'repeat': {
          const varName = loopCounter === 0 ? 'Count' : `Count${loopCounter + 1}`;
          loopCounter++;
          lines.push(`${indent}FOR ${varName} ← 1 TO ${n.times}`);
          emit(n.body, `${indent}  `);
          lines.push(`${indent}NEXT ${varName}`);
          break;
        }
      }
    }
  }

  emit(program, '');
  return lines.join('\n');
}

/**
 * Deterministic educational grader for Art Studio challenges (zero paid AI, zero Firestore writes).
 */
export function gradeArtProgram(result: ArtExecutionResult, goal: ArtChallengeGoal): ArtGradeResult {
  const checks: Array<{ label: string; passed: boolean; detail: string }> = [];

  if (!result.ok) {
    checks.push({
      label: 'Runs within safe limits',
      passed: false,
      detail: result.error ?? 'Program failed validation or hit a limit.',
    });
    return { passed: false, checks };
  }

  const segCount = result.segments.length;
  if (goal.minSegments !== undefined) {
    checks.push({
      label: `Draws at least ${goal.minSegments} line${goal.minSegments === 1 ? '' : 's'}`,
      passed: segCount >= goal.minSegments,
      detail: `Drew ${segCount} line${segCount === 1 ? '' : 's'}.`,
    });
  }
  if (goal.maxSegments !== undefined) {
    checks.push({
      label: `Uses at most ${goal.maxSegments} lines`,
      passed: segCount <= goal.maxSegments,
      detail: `Drew ${segCount} line${segCount === 1 ? '' : 's'}.`,
    });
  }
  if (goal.requireRepeat) {
    checks.push({
      label: 'Uses a Repeat loop',
      passed: result.usedRepeat,
      detail: result.usedRepeat ? 'Repeat loop detected.' : 'Add a Repeat block to avoid duplicating commands.',
    });
  }
  if (goal.minDistinctColors !== undefined) {
    checks.push({
      label: `Uses at least ${goal.minDistinctColors} distinct colour${goal.minDistinctColors === 1 ? '' : 's'}`,
      passed: result.distinctColors.length >= goal.minDistinctColors,
      detail: `Used ${result.distinctColors.length} colour${result.distinctColors.length === 1 ? '' : 's'}.`,
    });
  }
  if (goal.requireClosedShape) {
    const tol = goal.closedTolerancePx ?? 4;
    if (segCount < 3) {
      checks.push({
        label: 'Forms a closed shape',
        passed: false,
        detail: 'Need at least 3 drawn sides to close a polygon.',
      });
    } else {
      const start = result.segments[0].from;
      const end = result.segments[segCount - 1].to;
      const dist = Math.hypot(end.x - start.x, end.y - start.y);
      checks.push({
        label: 'Returns to start (closed shape)',
        passed: dist <= tol,
        detail: dist <= tol ? 'Shape closed cleanly.' : `Ended ${round2(dist)} px away from start.`,
      });
    }
  }
  if (goal.minBoundingWidth !== undefined || goal.minBoundingHeight !== undefined) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const s of result.segments) {
      minX = Math.min(minX, s.from.x, s.to.x);
      maxX = Math.max(maxX, s.from.x, s.to.x);
      minY = Math.min(minY, s.from.y, s.to.y);
      maxY = Math.max(maxY, s.from.y, s.to.y);
    }
    const w = segCount > 0 ? round2(maxX - minX) : 0;
    const h = segCount > 0 ? round2(maxY - minY) : 0;
    if (goal.minBoundingWidth !== undefined) {
      checks.push({
        label: `Shape width ≥ ${goal.minBoundingWidth} px`,
        passed: w >= goal.minBoundingWidth,
        detail: `Width is ${w} px.`,
      });
    }
    if (goal.minBoundingHeight !== undefined) {
      checks.push({
        label: `Shape height ≥ ${goal.minBoundingHeight} px`,
        passed: h >= goal.minBoundingHeight,
        detail: `Height is ${h} px.`,
      });
    }
  }
  if (goal.targetPoints && goal.targetPoints.length > 0) {
    for (const target of goal.targetPoints) {
      const tol = target.tolerance ?? 6;
      const hit = result.visitedPoints.some((pt) => Math.hypot(pt.x - target.x, pt.y - target.y) <= tol);
      checks.push({
        label: `Visits coordinate (${target.x}, ${target.y})`,
        passed: hit,
        detail: hit ? `Reached (${target.x}, ${target.y}).` : `Turtle did not pass near (${target.x}, ${target.y}).`,
      });
    }
  }

  return {
    passed: checks.length > 0 && checks.every((c) => c.passed),
    checks,
  };
}
