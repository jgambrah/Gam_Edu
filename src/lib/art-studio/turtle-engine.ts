/**
 * Deterministic, Bounded Turtle Graphics & Art Studio AST Interpreter (Step 5H-R1).
 *
 * Security & Mathematical Guarantees:
 * - Pure TypeScript JSON AST interpreter: ZERO eval(), ZERO new Function(), ZERO DOM/network access.
 * - Strict schema validation with explicit numeric bounds, hex colour allowlist, and nesting/node caps.
 * - Explicit loop-iteration budget (`maxLoopIterations`) charged on EVERY repeat iteration including empty
 *   bodies (P2A-001) + executed-step cap (`maxExecutedSteps`) + segment cap (`maxSegments`).
 * - Exact logical floating-point geometry (P2A-003): NO silent coordinate clamping; viewport clipping is
 *   purely visual at render time, while extreme coordinates (> maxLogicalCoord) terminate with ok=false.
 * - Connected closed-shape & total-turning grading (P2A-002 / P2A-013): rejects out-and-back lines,
 *   pen-up gaps, and wrong-winding polygons (e.g. 360° pentagon fails 720° pentagram).
 * - Semantically matching Python/Pseudocode preambles (P2A-016) & single command-type source (P2A-024).
 */

import {
  DRAWING_COMMAND_TYPES,
  type DrawingCommandInterface,
  type DrawingCommandType,
  type DrawingPoint,
  type DrawingSegment,
  type ExecutionTraceEvent,
} from '@/lib/coding-platform/execution-contract';

export const ART_STUDIO_LIMITS = {
  canvasWidth: 600,
  canvasHeight: 420,
  viewportMinX: -300,
  viewportMaxX: 300,
  viewportMinY: -210,
  viewportMaxY: 210,
  /** Hard computational coordinate ceiling; exceeding it terminates cleanly with ok=false (no silent clamp). */
  maxLogicalCoord: 10_000,
  maxMoveSteps: 400,
  maxTurnDegrees: 720,
  minPenWidth: 1,
  maxPenWidth: 16,
  maxCommands: 120,
  maxRepeatCount: 360,
  maxRepeatNesting: 4,
  maxLoopIterations: 20_000,
  maxExecutedSteps: 2_000,
  maxSegments: 2_000,
  maxTraceEvents: 2_000,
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
  loopIterations: number;
  /** Net signed turning while drawing (degrees). Positive = net left, negative = net right. */
  netTurnDegrees: number;
  /** Total absolute turning magnitude while drawing (degrees). */
  totalTurnDegrees: number;
  /** Count of drawn segments that extend beyond the visible +-300 / +-210 viewport (rendered clipped, never distorted). */
  offViewportSegments: number;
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
  /** Non-blocking programming-technique objective: encourages Repeat loop without rejecting valid unrolled geometry (P2A-028). */
  recommendedRepeat?: boolean;
  minDistinctColors?: number;
  requireClosedShape?: boolean;
  closedTolerancePx?: number;
  /** Expected absolute net turning in degrees (e.g. 360 for simple polygon, 720 for 5-pointed star {5/2}). */
  expectedNetTurnDegrees?: number;
  turnToleranceDegrees?: number;
  /** Require all drawn segments to have equal length (within 2% / 1.5px) — rejects rectangles/scalene/irregular polygons. */
  requireEqualSides?: boolean;
  /** Require all consecutive segment exterior turns (including wrap-around) to be equal & same-sign — rejects rhombuses/right-triangles. */
  requireEqualTurns?: boolean;
  /** Require proper interior intersections between non-adjacent segments (e.g. 5-pointed star {5/2}). */
  requireStarCrossing?: boolean;
  /** Require a true rotated rosette pattern (many sharp >= 45° corners + crossing petals; rejects smooth n-gon circles). */
  requireRosettePattern?: boolean;
  /** Minimum number of distinct vertices (1px grid) — rejects overlapping/re-traced shapes. */
  minDistinctVertices?: number;
  minBoundingWidth?: number;
  minBoundingHeight?: number;
  /** Require the turtle pen to be lifted (penDown === false) at program end (P2A-083 P4 Pen Up objective). */
  requirePenUpAtEnd?: boolean;
  targetPoints?: Array<{ x: number; y: number; tolerance?: number }>;
}

export interface ArtGradeResult {
  passed: boolean;
  checks: Array<{ label: string; passed: boolean; detail: string }>;
  /** Non-blocking programming-technique coaching hints evaluated separately from geometric correctness (P2A-028). */
  techniqueHints?: string[];
}

const VALID_TYPES = new Set<DrawingCommandType>(DRAWING_COMMAND_TYPES);

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function round2(v: number): number {
  const r = Math.round(v * 100) / 100;
  return Object.is(r, -0) ? 0 : r;
}

function round4(v: number): number {
  const r = Math.round(v * 10000) / 10000;
  return Object.is(r, -0) ? 0 : r;
}

function normalizeHeading(deg: number): number {
  const m = ((deg % 360) + 360) % 360;
  const r = round2(m === 360 ? 0 : m);
  return r === 360 ? 0 : r;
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
      if (typeof node.type !== 'string' || !VALID_TYPES.has(node.type as DrawingCommandType)) {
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
            Math.abs(node.x) > ART_STUDIO_LIMITS.maxLogicalCoord ||
            Math.abs(node.y) > ART_STUDIO_LIMITS.maxLogicalCoord
          ) {
            errors.push(`goto(x, y) must stay within ±${ART_STUDIO_LIMITS.maxLogicalCoord}.`);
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

function isOutsideViewport(pt: DrawingPoint): boolean {
  return (
    pt.x < ART_STUDIO_LIMITS.viewportMinX ||
    pt.x > ART_STUDIO_LIMITS.viewportMaxX ||
    pt.y < ART_STUDIO_LIMITS.viewportMinY ||
    pt.y > ART_STUDIO_LIMITS.viewportMaxY
  );
}

/**
 * Deterministically executes a validated Art Studio AST program within strict resource caps.
 * Uses exact IEEE-754 floating-point logical coordinates internally (no silent clamping!).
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
      loopIterations: 0,
      netTurnDegrees: 0,
      totalTurnDegrees: 0,
      offViewportSegments: 0,
    };
  }

  // Keep high-precision logical coordinates during execution; round only for display/snapshots.
  let logicalX = 0;
  let logicalY = 0;
  let logicalHeading = 0;
  let penDown = true;
  let color = '#4F46E5';
  let width = 3;

  const segments: DrawingSegment[] = [];
  const trace: ArtTraceStep[] = [];
  const visitedPoints: DrawingPoint[] = [{ x: 0, y: 0 }];
  const colorSet = new Set<string>();
  let usedRepeat = false;
  let executedSteps = 0;
  let loopIterations = 0;
  let netTurnDegrees = 0;
  let totalTurnDegrees = 0;
  let offViewportSegments = 0;
  let limitHit = false;
  let limitMessage: string | undefined;

  function snapshotState(): TurtleState {
    return {
      x: round2(logicalX),
      y: round2(logicalY),
      heading: normalizeHeading(logicalHeading),
      penDown,
      color,
      width,
    };
  }

  function recordTrace(commandId: string, label: string, detail?: string) {
    if (trace.length >= ART_STUDIO_LIMITS.maxTraceEvents) return;
    trace.push({
      stepIndex: executedSteps,
      commandId,
      label,
      detail,
      stateAfter: snapshotState(),
      segmentCountAfter: segments.length,
    });
  }

  function moveBy(commandId: string, distance: number, label: string) {
    const rad = (logicalHeading * Math.PI) / 180;
    const fromPt = { x: round4(logicalX), y: round4(logicalY) };
    const nextX = logicalX + Math.cos(rad) * distance;
    const nextY = logicalY + Math.sin(rad) * distance;

    if (
      !Number.isFinite(nextX) ||
      !Number.isFinite(nextY) ||
      Math.abs(nextX) > ART_STUDIO_LIMITS.maxLogicalCoord ||
      Math.abs(nextY) > ART_STUDIO_LIMITS.maxLogicalCoord
    ) {
      limitHit = true;
      limitMessage = `Turtle moved beyond the maximum logical boundary (±${ART_STUDIO_LIMITS.maxLogicalCoord}).`;
      return;
    }

    logicalX = nextX;
    logicalY = nextY;
    const toPt = { x: round4(logicalX), y: round4(logicalY) };
    const toDisplay = { x: round2(logicalX), y: round2(logicalY) };
    visitedPoints.push(toPt);

    if (penDown && (fromPt.x !== toPt.x || fromPt.y !== toPt.y)) {
      if (segments.length >= ART_STUDIO_LIMITS.maxSegments) {
        limitHit = true;
        limitMessage = `Reached the safe limit of ${ART_STUDIO_LIMITS.maxSegments} drawn lines.`;
        return;
      }
      if (isOutsideViewport(fromPt) || isOutsideViewport(toPt)) {
        offViewportSegments++;
      }
      segments.push({
        from: fromPt,
        to: toPt,
        color,
        width,
        stepIndex: executedSteps,
      });
      colorSet.add(color.toUpperCase());
    }
    recordTrace(commandId, label, `Position (${toDisplay.x}, ${toDisplay.y})`);
  }

  function runList(nodes: ArtCommandNode[]) {
    for (const node of nodes) {
      if (limitHit) return;

      if (node.type === 'repeat') {
        usedRepeat = true;
        for (let iter = 0; iter < node.times; iter++) {
          loopIterations++;
          if (loopIterations > ART_STUDIO_LIMITS.maxLoopIterations) {
            limitHit = true;
            limitMessage = `Stopped after ${ART_STUDIO_LIMITS.maxLoopIterations} loop iterations to keep the browser responsive.`;
            return;
          }
          runList(node.body);
          if (limitHit) return;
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
          logicalHeading -= node.degrees;
          if (penDown) {
            netTurnDegrees -= node.degrees;
            totalTurnDegrees += Math.abs(node.degrees);
          }
          recordTrace(node.id, `Turn Right ${node.degrees}°`, `Heading ${normalizeHeading(logicalHeading)}°`);
          break;
        case 'turnLeft':
          logicalHeading += node.degrees;
          if (penDown) {
            netTurnDegrees += node.degrees;
            totalTurnDegrees += Math.abs(node.degrees);
          }
          recordTrace(node.id, `Turn Left ${node.degrees}°`, `Heading ${normalizeHeading(logicalHeading)}°`);
          break;
        case 'setHeading':
          logicalHeading = node.degrees;
          recordTrace(node.id, `Face ${node.degrees}°`, `Heading ${normalizeHeading(logicalHeading)}°`);
          break;
        case 'penUp':
          penDown = false;
          recordTrace(node.id, 'Pen Up', 'Moving without drawing');
          break;
        case 'penDown':
          penDown = true;
          recordTrace(node.id, 'Pen Down', 'Ready to draw');
          break;
        case 'setColor':
          color = node.color.toUpperCase();
          recordTrace(node.id, `Colour ${color}`);
          break;
        case 'setWidth':
          width = node.width;
          recordTrace(node.id, `Pen Width ${width}px`);
          break;
        case 'goto': {
          const fromPt = { x: round4(logicalX), y: round4(logicalY) };
          logicalX = node.x;
          logicalY = node.y;
          const toPt = { x: round4(logicalX), y: round4(logicalY) };
          const toDisplay = { x: round2(logicalX), y: round2(logicalY) };
          visitedPoints.push(toPt);
          if (penDown && (fromPt.x !== toPt.x || fromPt.y !== toPt.y)) {
            if (segments.length >= ART_STUDIO_LIMITS.maxSegments) {
              limitHit = true;
              limitMessage = `Reached the safe limit of ${ART_STUDIO_LIMITS.maxSegments} drawn lines.`;
              return;
            }
            if (isOutsideViewport(fromPt) || isOutsideViewport(toPt)) {
              offViewportSegments++;
            }
            segments.push({
              from: fromPt,
              to: toPt,
              color,
              width,
              stepIndex: executedSteps,
            });
            colorSet.add(color.toUpperCase());
          }
          recordTrace(node.id, `Go to (${toDisplay.x}, ${toDisplay.y})`);
          break;
        }
        case 'clear':
          segments.length = 0;
          colorSet.clear();
          offViewportSegments = 0;
          netTurnDegrees = 0;
          totalTurnDegrees = 0;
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
    finalState: snapshotState(),
    trace,
    visitedPoints,
    distinctColors: Array.from(colorSet),
    usedRepeat,
    executedSteps,
    loopIterations,
    netTurnDegrees: round2(netTurnDegrees),
    totalTurnDegrees: round2(totalTurnDegrees),
    offViewportSegments,
  };
}

/**
 * Generates semantically accurate, read-only Python `turtle` code corresponding to the visual blocks.
 * Includes the initial indigo colour & width 3 preamble so Python matches the studio's initial state (P2A-016).
 */
export function emitPythonTurtleCode(program: ArtCommandNode[]): string {
  const init = createInitialTurtleState();
  const lines: string[] = [
    '# Read-only Python correspondence (Art Studio)',
    'import turtle',
    't = turtle.Turtle()',
    `t.pencolor("${init.color}")`,
    `t.pensize(${init.width})`,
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
 * Generates semantically accurate, read-only Cambridge 0478-style pseudocode using helper procedures (P2A-016).
 */
export function emitPseudocodeTurtle(program: ArtCommandNode[]): string {
  const init = createInitialTurtleState();
  const lines: string[] = [
    '// Read-only Cambridge 0478 Pseudocode (using Art Studio helper procedures)',
    `CALL SetColour("${init.color}")`,
    `CALL SetPenWidth(${init.width})`,
  ];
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
 * Verifies whether segments form a connected closed polygon with non-zero enclosed area (P2A-013).
 * Rejects out-and-back collinear lines (area ~ 0) and disconnected pen-up gaps.
 */
function checkConnectedClosedPolygon(segments: DrawingSegment[], tolPx?: number): { passed: boolean; detail: string } {
  if (segments.length < 3) {
    return { passed: false, detail: 'Need at least 3 connected lines to form a closed shape.' };
  }

  let perimeter = 0;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    perimeter += Math.hypot(seg.to.x - seg.from.x, seg.to.y - seg.from.y);
    if (i > 0) {
      const prev = segments[i - 1];
      const linkGap = Math.hypot(seg.from.x - prev.to.x, seg.from.y - prev.to.y);
      if (linkGap > 1.5) {
        return {
          passed: false,
          detail: `Path has a pen-up break (${round2(linkGap)} px) between line ${i} and line ${i + 1}.`,
        };
      }
    }
  }

  const start = segments[0].from;
  const end = segments[segments.length - 1].to;
  const closingGap = Math.hypot(end.x - start.x, end.y - start.y);
  const scaledTol = tolPx ?? Math.max(1.5, Math.min(4, perimeter * 0.015));

  if (closingGap > scaledTol) {
    return { passed: false, detail: `Ended ${round2(closingGap)} px away from start (must be ≤ ${round2(scaledTol)} px).` };
  }

  // Shoelace signed area check: collinear out-and-back paths have area ≈ 0 and MUST fail!
  let doubleArea = 0;
  for (const s of segments) {
    doubleArea += s.from.x * s.to.y - s.to.x * s.from.y;
  }
  const area = Math.abs(doubleArea) / 2;
  if (area < 50) {
    return { passed: false, detail: 'Path encloses zero area (looks like a flat out-and-back line, not a 2D shape).' };
  }

  return { passed: true, detail: `Closed connected shape (area ≈ ${Math.round(area)} px²).` };
}

function checkEqualSides(segments: DrawingSegment[]): { passed: boolean; detail: string } {
  if (segments.length < 3) {
    return { passed: false, detail: 'Need at least 3 sides to check equal side lengths.' };
  }
  const lengths = segments.map((s) => Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y));
  const avg = lengths.reduce((a, b) => a + b, 0) / lengths.length;
  if (avg < 5) {
    return { passed: false, detail: 'Sides are too tiny to form a visible polygon.' };
  }
  const tol = Math.max(1.5, avg * 0.02);
  const minL = Math.min(...lengths);
  const maxL = Math.max(...lengths);
  if (maxL - minL > tol * 2) {
    return {
      passed: false,
      detail: `Sides are not equal (shortest ${round2(minL)} px, longest ${round2(maxL)} px).`,
    };
  }
  return { passed: true, detail: `All ${segments.length} sides are equal (≈ ${round2(avg)} px).` };
}

function checkEqualTurns(segments: DrawingSegment[]): { passed: boolean; detail: string } {
  const n = segments.length;
  if (n < 3) {
    return { passed: false, detail: 'Need at least 3 sides to check corner angles.' };
  }
  const turns: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = segments[i];
    const b = segments[(i + 1) % n];
    const ax = a.to.x - a.from.x;
    const ay = a.to.y - a.from.y;
    const bx = b.to.x - b.from.x;
    const by = b.to.y - b.from.y;
    const lenA = Math.hypot(ax, ay);
    const lenB = Math.hypot(bx, by);
    if (lenA < 1e-3 || lenB < 1e-3) {
      return { passed: false, detail: 'Shape contains a zero-length segment.' };
    }
    const cross = ax * by - ay * bx;
    const dot = ax * bx + ay * by;
    const deg = (Math.atan2(cross, dot) * 180) / Math.PI;
    turns.push(deg);
  }
  const firstSign = Math.sign(turns[0]);
  if (firstSign === 0) {
    return { passed: false, detail: 'Consecutive sides must turn at each corner.' };
  }
  const mags = turns.map((t) => Math.abs(t));
  const avgMag = mags.reduce((a, b) => a + b, 0) / mags.length;
  for (let i = 0; i < n; i++) {
    if (Math.sign(turns[i]) !== firstSign) {
      return { passed: false, detail: 'All corners must turn consistently in the same direction.' };
    }
    if (Math.abs(mags[i] - avgMag) > 2.5) {
      return {
        passed: false,
        detail: `Corner angles are not equal (found ${round2(mags[i])}° vs average ${round2(avgMag)}°).`,
      };
    }
  }
  return { passed: true, detail: `All ${n} corners have equal exterior turns (≈ ${round2(avgMag)}°).` };
}

function segmentsProperlyCross(a: DrawingSegment, b: DrawingSegment): boolean {
  const orient = (p: DrawingPoint, q: DrawingPoint, r: DrawingPoint) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const o1 = orient(a.from, a.to, b.from);
  const o2 = orient(a.from, a.to, b.to);
  const o3 = orient(b.from, b.to, a.from);
  const o4 = orient(b.from, b.to, a.to);
  return ((o1 > 1e-3 && o2 < -1e-3) || (o1 < -1e-3 && o2 > 1e-3)) &&
    ((o3 > 1e-3 && o4 < -1e-3) || (o3 < -1e-3 && o4 > 1e-3));
}

function countStarCrossings(segments: DrawingSegment[]): number {
  let crossings = 0;
  const n = segments.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // adjacent wrap-around
      if (segmentsProperlyCross(segments[i], segments[j])) crossings++;
    }
  }
  return crossings;
}

function countDistinctVertices(segments: DrawingSegment[]): number {
  const seen = new Set<string>();
  for (const s of segments) {
    seen.add(`${Math.round(s.from.x)},${Math.round(s.from.y)}`);
    seen.add(`${Math.round(s.to.x)},${Math.round(s.to.y)}`);
  }
  return seen.size;
}

/**
 * Computes the geometric net exterior turning angle (degrees) directly from consecutive drawn segments
 * (wrapping last -> first), invariant to turnLeft(216) vs turnRight(144) vs explicit goto vertices (P2A-028).
 */
function computeGeometricNetTurnDegrees(segments: DrawingSegment[]): number | null {
  const n = segments.length;
  if (n < 3) return null;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const a = segments[i];
    const b = segments[(i + 1) % n];
    const ax = a.to.x - a.from.x;
    const ay = a.to.y - a.from.y;
    const bx = b.to.x - b.from.x;
    const by = b.to.y - b.from.y;
    if (Math.hypot(ax, ay) < 1e-3 || Math.hypot(bx, by) < 1e-3) return null;
    const cross = ax * by - ay * bx;
    const dot = ax * bx + ay * by;
    sum += (Math.atan2(cross, dot) * 180) / Math.PI;
  }
  return Math.abs(sum);
}

/**
 * Verifies a rotated-polygon rosette pattern: rejects smooth n-gon circles (whose exterior turns are tiny
 * and non-crossing) while accepting rotated squares, pentagons, or hexagons (P2A-028).
 */
function checkRosettePattern(segments: DrawingSegment[]): { passed: boolean; detail: string } {
  const n = segments.length;
  if (n < 12) {
    return { passed: false, detail: 'Need at least 12 segments to form a geometric rosette.' };
  }
  let sharpCorners = 0;
  for (let i = 0; i < n - 1; i++) {
    const a = segments[i];
    const b = segments[i + 1];
    const ax = a.to.x - a.from.x;
    const ay = a.to.y - a.from.y;
    const bx = b.to.x - b.from.x;
    const by = b.to.y - b.from.y;
    if (Math.hypot(ax, ay) < 1e-3 || Math.hypot(bx, by) < 1e-3) continue;
    const deg = Math.abs((Math.atan2(ax * by - ay * bx, ax * bx + ay * by) * 180) / Math.PI);
    if (deg >= 45) sharpCorners++;
  }
  if (sharpCorners < 24) {
    return {
      passed: false,
      detail: `Only ${sharpCorners} sharp polygon corners (≥ 45°) found — looks like a smooth circle rather than a rotated-polygon rosette.`,
    };
  }
  const crossings = countStarCrossings(segments);
  if (crossings < 6) {
    return {
      passed: false,
      detail: `Only ${crossings} overlapping petal intersections detected — rotate your inner shape around the centre to form a rosette.`,
    };
  }
  return {
    passed: true,
    detail: `Rosette pattern verified (${sharpCorners} sharp corners, ${crossings} petal crossings).`,
  };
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
    const closure = checkConnectedClosedPolygon(result.segments, goal.closedTolerancePx);
    checks.push({
      label: 'Forms a connected closed 2D shape',
      passed: closure.passed,
      detail: closure.detail,
    });
  }
  if (goal.expectedNetTurnDegrees !== undefined) {
    const tol = goal.turnToleranceDegrees ?? 5;
    // Prefer winding-normalised geometric turn computed from segment vectors so equivalent turns
    // (e.g. turnLeft 216° vs turnRight 144°, or explicit goto vertices) are accepted accurately (P2A-028).
    const geomTurn = computeGeometricNetTurnDegrees(result.segments);
    const actualAbsTurn = geomTurn !== null ? round2(geomTurn) : Math.abs(result.netTurnDegrees);
    const ok = Math.abs(actualAbsTurn - goal.expectedNetTurnDegrees) <= tol;
    checks.push({
      label: `Total turning angle is ${goal.expectedNetTurnDegrees}°`,
      passed: ok,
      detail: ok
        ? `Turned ${actualAbsTurn}° total.`
        : `Turned ${actualAbsTurn}° total (expected ${goal.expectedNetTurnDegrees}°).`,
    });
  }
  if (goal.requireEqualSides) {
    const eq = checkEqualSides(result.segments);
    checks.push({
      label: 'All sides have equal length',
      passed: eq.passed,
      detail: eq.detail,
    });
  }
  if (goal.requireEqualTurns) {
    const eqT = checkEqualTurns(result.segments);
    checks.push({
      label: 'All corner angles are equal',
      passed: eqT.passed,
      detail: eqT.detail,
    });
  }
  if (goal.requireStarCrossing) {
    const crossings = countStarCrossings(result.segments);
    const ok = crossings >= 5;
    checks.push({
      label: 'Star edges cross to form 5 star points',
      passed: ok,
      detail: ok
        ? `Detected ${crossings} interior star crossings.`
        : `Found ${crossings} edge crossings (a 5-pointed star requires 5 crossing edges).`,
    });
  }
  if (goal.requireRosettePattern) {
    const ros = checkRosettePattern(result.segments);
    checks.push({
      label: 'Forms a rotated-polygon rosette pattern',
      passed: ros.passed,
      detail: ros.detail,
    });
  }
  if (goal.minDistinctVertices !== undefined) {
    const count = countDistinctVertices(result.segments);
    const ok = count >= goal.minDistinctVertices;
    checks.push({
      label: `Creates at least ${goal.minDistinctVertices} distinct vertices`,
      passed: ok,
      detail: ok
        ? `Plotted ${count} distinct vertices.`
        : `Only ${count} distinct vertices (shapes may be overlapping without rotating).`,
    });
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
  if (goal.requirePenUpAtEnd) {
    const ok = result.finalState.penDown === false;
    checks.push({
      label: 'Pen lifted cleanly at end (Pen Up)',
      passed: ok,
      detail: ok
        ? 'Pen is lifted (Pen Up) at the end of the program.'
        : 'Pen is still down at the end; add a Pen Up block after finishing the shape.',
    });
  }
  if (goal.targetPoints && goal.targetPoints.length > 0) {
    for (const target of goal.targetPoints) {
      const tol = target.tolerance ?? 4;
      const hit = result.visitedPoints.some((pt) => Math.hypot(pt.x - target.x, pt.y - target.y) <= tol);
      checks.push({
        label: `Visits coordinate (${target.x}, ${target.y})`,
        passed: hit,
        detail: hit ? `Reached (${target.x}, ${target.y}).` : `Turtle did not pass near (${target.x}, ${target.y}).`,
      });
    }
  }

  const techniqueHints: string[] = [];
  if (goal.recommendedRepeat && !result.usedRepeat) {
    techniqueHints.push('Programming technique tip: your shape geometry is evaluated independently, and you can make your code shorter and more elegant by using a Repeat loop!');
  }

  return {
    passed: checks.length > 0 && checks.every((c) => c.passed),
    checks,
    ...(techniqueHints.length > 0 ? { techniqueHints } : {}),
  };
}
