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
import {
  VISUAL_EXECUTION_LIMITS,
  computeRevisionHash,
  createExecutionSessionId,
  measureUtf8Bytes,
  type VisualExecutionFrame,
  type VisualExecutionStatus,
  type VisualExecutionTrace,
  type VisualLocalSnapshot,
} from '@/lib/coding-platform/visual-execution';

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
  /** Require at least N distinct side lengths (e.g. 2 for a non-square rectangle transfer). */
  minDistinctSideLengths?: number;
  /** Require all consecutive segment exterior turns (including wrap-around) to be equal & same-sign — rejects rhombuses/right-triangles. */
  requireEqualTurns?: boolean;
  /** P2A-085: Verify N disconnected closed congruent polygon tiles (e.g. Kente Band 3 squares) — rejects non-square/open/extra-step tiles. */
  requireAllTilesClosedPolygons?: {
    tileCount: number;
    sidesPerTile: number;
    equalSides?: boolean;
    equalTurns?: boolean;
    uniformTileSize?: boolean;
    /** P2A-085: Reject overlapping or misaligned horizontal tile bands. */
    minGapPx?: number;
    maxGapPx?: number;
    requireHorizontalAlignment?: boolean;
  };
  /** P2A-085: Verify N rotated closed polygon petals (e.g. 12 squares at 30° or 12 triangles at 30°) — rejects outer Repeat+1 and non-closed/distorted inner petals. */
  requireRosettePetals?: {
    petalCount: number;
    sidesPerPetal: number;
    outerTurnDegrees: number;
    innerEqualSides?: boolean;
    innerEqualTurns?: boolean;
  };
  /** Require proper interior intersections between non-adjacent segments (e.g. 5-pointed star {5/2}). */
  requireStarCrossing?: boolean;
  /** Require a true rotated rosette pattern (many sharp >= 45° corners + crossing petals; rejects smooth n-gon circles). */
  requireRosettePattern?: boolean;
  /** Minimum number of distinct vertices (1px grid) — rejects overlapping/re-traced shapes. */
  minDistinctVertices?: number;
  /** P2A-085: Orientation-invariant exact bounding dimensions [majorDim, minorDim] within precision tolerance (default ±0.5 px). */
  expectedBoundingDims?: { major: number; minor: number; tolerancePx?: number };
  /** P2A-107: Orientation-independent exact side length (Euclidean segment length) for regular/equal-side polygons (default ±0.5 px). */
  expectedSideLengthPx?: { target: number; tolerancePx?: number };
  minBoundingWidth?: number;
  maxBoundingWidth?: number;
  minBoundingHeight?: number;
  maxBoundingHeight?: number;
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

function checkAllTilesClosedPolygons(
  segments: DrawingSegment[],
  spec: NonNullable<ArtChallengeGoal['requireAllTilesClosedPolygons']>,
): { passed: boolean; detail: string } {
  // Split into connected pen-down components (pen-up jump > 1.5px starts a new tile)
  const tiles: DrawingSegment[][] = [];
  let current: DrawingSegment[] = [];
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (current.length > 0) {
      const prev = current[current.length - 1];
      const gap = Math.hypot(seg.from.x - prev.to.x, seg.from.y - prev.to.y);
      if (gap > 1.5) {
        tiles.push(current);
        current = [];
      }
    }
    current.push(seg);
  }
  if (current.length > 0) tiles.push(current);

  if (tiles.length !== spec.tileCount) {
    return {
      passed: false,
      detail: `Found ${tiles.length} separate tile${tiles.length === 1 ? '' : 's'} (expected ${spec.tileCount} distinct tiles separated by Pen Up).`,
    };
  }

  const tileSideAvgs: number[] = [];
  for (let t = 0; t < tiles.length; t++) {
    const tile = tiles[t];
    if (tile.length !== spec.sidesPerTile) {
      return {
        passed: false,
        detail: `Tile ${t + 1} has ${tile.length} lines (expected ${spec.sidesPerTile} sides).`,
      };
    }
    const closed = checkConnectedClosedPolygon(tile);
    if (!closed.passed) {
      return { passed: false, detail: `Tile ${t + 1} is not closed properly: ${closed.detail}` };
    }
    if (spec.equalSides) {
      const eqS = checkEqualSides(tile);
      if (!eqS.passed) {
        return { passed: false, detail: `Tile ${t + 1} sides are uneven: ${eqS.detail}` };
      }
    }
    if (spec.equalTurns) {
      const eqT = checkEqualTurns(tile);
      if (!eqT.passed) {
        return { passed: false, detail: `Tile ${t + 1} corners are uneven: ${eqT.detail}` };
      }
    }
    const avgLen =
      tile.reduce((sum, s) => sum + Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y), 0) / tile.length;
    tileSideAvgs.push(avgLen);
  }

  if (spec.uniformTileSize && tileSideAvgs.length > 1) {
    const minAvg = Math.min(...tileSideAvgs);
    const maxAvg = Math.max(...tileSideAvgs);
    const tol = Math.max(2, minAvg * 0.03);
    if (maxAvg - minAvg > tol) {
      return {
        passed: false,
        detail: `Tiles are not the same size (side lengths range from ${round2(minAvg)} px to ${round2(maxAvg)} px).`,
      };
    }
  }

  // P2A-085: Horizontal row alignment and non-overlapping gap verification across tiles
  if (spec.requireHorizontalAlignment || spec.minGapPx !== undefined || spec.maxGapPx !== undefined) {
    const boxes = tiles.map((tile) => {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const s of tile) {
        minX = Math.min(minX, s.from.x, s.to.x);
        maxX = Math.max(maxX, s.from.x, s.to.x);
        minY = Math.min(minY, s.from.y, s.to.y);
        maxY = Math.max(maxY, s.from.y, s.to.y);
      }
      return { minX, maxX, minY, maxY };
    }).sort((a, b) => a.minX - b.minX);

    if (spec.requireHorizontalAlignment) {
      for (let i = 1; i < boxes.length; i++) {
        if (Math.abs(boxes[i].minY - boxes[0].minY) > 3 || Math.abs(boxes[i].maxY - boxes[0].maxY) > 3) {
          return {
            passed: false,
            detail: `Tiles are not aligned along the same horizontal row (vertical shift detected between tiles).`,
          };
        }
      }
    }

    for (let i = 1; i < boxes.length; i++) {
      const gap = boxes[i].minX - boxes[i - 1].maxX;
      if (spec.minGapPx !== undefined && gap < spec.minGapPx) {
        return {
          passed: false,
          detail: `Gap between tile ${i} and tile ${i + 1} is ${round2(gap)} px (expected at least ${spec.minGapPx} px without overlapping).`,
        };
      }
      if (spec.maxGapPx !== undefined && gap > spec.maxGapPx) {
        return {
          passed: false,
          detail: `Gap between tile ${i} and tile ${i + 1} is ${round2(gap)} px (expected at most ${spec.maxGapPx} px).`,
        };
      }
    }
  }

  return {
    passed: true,
    detail: `All ${spec.tileCount} tiles are closed ${spec.sidesPerTile}-sided polygons.`,
  };
}

function checkRosettePetals(
  segments: DrawingSegment[],
  spec: NonNullable<ArtChallengeGoal['requireRosettePetals']>,
): { passed: boolean; detail: string } {
  const expectedTotal = spec.petalCount * spec.sidesPerPetal;
  if (segments.length !== expectedTotal) {
    return {
      passed: false,
      detail: `Drew ${segments.length} lines (expected exactly ${expectedTotal} = ${spec.petalCount} petals × ${spec.sidesPerPetal} sides).`,
    };
  }

  const petalHeadings: number[] = [];
  const petalAvgLengths: number[] = [];
  for (let p = 0; p < spec.petalCount; p++) {
    const petal = segments.slice(p * spec.sidesPerPetal, (p + 1) * spec.sidesPerPetal);
    const closed = checkConnectedClosedPolygon(petal);
    if (!closed.passed) {
      return { passed: false, detail: `Petal ${p + 1} did not close into a ${spec.sidesPerPetal}-sided shape: ${closed.detail}` };
    }
    if (spec.innerEqualSides) {
      const eqS = checkEqualSides(petal);
      if (!eqS.passed) {
        return { passed: false, detail: `Petal ${p + 1} sides are not equal: ${eqS.detail}` };
      }
    }
    if (spec.innerEqualTurns) {
      const eqT = checkEqualTurns(petal);
      if (!eqT.passed) {
        return { passed: false, detail: `Petal ${p + 1} corner angles are not equal: ${eqT.detail}` };
      }
    }
    const firstSeg = petal[0];
    const h = (Math.atan2(firstSeg.to.y - firstSeg.from.y, firstSeg.to.x - firstSeg.from.x) * 180) / Math.PI;
    petalHeadings.push(h);
    const avgLen =
      petal.reduce((sum, s) => sum + Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y), 0) / petal.length;
    petalAvgLengths.push(avgLen);
  }

  // Verify uniform petal size
  const minAvg = Math.min(...petalAvgLengths);
  const maxAvg = Math.max(...petalAvgLengths);
  if (maxAvg - minAvg > Math.max(2, minAvg * 0.03)) {
    return {
      passed: false,
      detail: `Petals are not uniform in size (${round2(minAvg)} px vs ${round2(maxAvg)} px).`,
    };
  }

  // Verify consecutive petals rotate by exact outerTurnDegrees in a consistent direction
  let firstDeltaSign = 0;
  let totalOuterDelta = 0;
  for (let p = 0; p < spec.petalCount; p++) {
    const h1 = petalHeadings[p];
    const h2 = petalHeadings[(p + 1) % spec.petalCount];
    let diff = ((h2 - h1 + 540) % 360) - 180;
    if (Math.abs(Math.abs(diff) - 180) < 0.01 && firstDeltaSign !== 0) {
      diff = firstDeltaSign * 180;
    }
    const mag = Math.abs(diff);
    if (Math.abs(mag - spec.outerTurnDegrees) > 2.5) {
      return {
        passed: false,
        detail: `Outer rotation between petal ${p + 1} and petal ${((p + 1) % spec.petalCount) + 1} is ${round2(mag)}° (expected ${spec.outerTurnDegrees}°).`,
      };
    }
    const sign = Math.sign(diff);
    if (firstDeltaSign === 0) firstDeltaSign = sign;
    else if (sign !== firstDeltaSign) {
      return { passed: false, detail: 'Outer rosette turns must all rotate in the same direction.' };
    }
    totalOuterDelta += mag;
  }

  const expectedTotalOuter = spec.petalCount * spec.outerTurnDegrees;
  if (Math.abs(totalOuterDelta - expectedTotalOuter) > 3) {
    return {
      passed: false,
      detail: `Total outer rotation is ${round2(totalOuterDelta)}° (expected ${expectedTotalOuter}°).`,
    };
  }

  return {
    passed: true,
    detail: `Verified ${spec.petalCount} congruent ${spec.sidesPerPetal}-sided petals rotated by ${spec.outerTurnDegrees}° each (${round2(totalOuterDelta)}° total).`,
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
  if (goal.minDistinctSideLengths !== undefined) {
    const buckets: number[] = [];
    for (const s of result.segments) {
      const len = Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y);
      if (len < 1) continue;
      if (!buckets.some((b) => Math.abs(b - len) <= Math.max(2, b * 0.05))) {
        buckets.push(len);
      }
    }
    const ok = buckets.length >= goal.minDistinctSideLengths;
    checks.push({
      label: `Uses at least ${goal.minDistinctSideLengths} different side lengths`,
      passed: ok,
      detail: ok
        ? `Detected ${buckets.length} distinct side lengths (${buckets.map((b) => `${Math.round(b)} px`).join(', ')}).`
        : `Only ${buckets.length} side length found (expected at least ${goal.minDistinctSideLengths} distinct lengths).`,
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
  if (goal.requireAllTilesClosedPolygons) {
    const tilesRes = checkAllTilesClosedPolygons(result.segments, goal.requireAllTilesClosedPolygons);
    checks.push({
      label: `Draws ${goal.requireAllTilesClosedPolygons.tileCount} closed ${goal.requireAllTilesClosedPolygons.sidesPerTile}-sided tiles`,
      passed: tilesRes.passed,
      detail: tilesRes.detail,
    });
  }
  if (goal.requireRosettePetals) {
    const petalsRes = checkRosettePetals(result.segments, goal.requireRosettePetals);
    checks.push({
      label: `Draws ${goal.requireRosettePetals.petalCount} congruent rotated petals`,
      passed: petalsRes.passed,
      detail: petalsRes.detail,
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
  if (goal.expectedSideLengthPx !== undefined) {
    const target = goal.expectedSideLengthPx.target;
    const tol = goal.expectedSideLengthPx.tolerancePx ?? 0.5;
    const lengths = result.segments.map((s) => Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y));
    const ok =
      lengths.length > 0 &&
      lengths.every((len) => Math.abs(len - target) <= tol);
    const minL = lengths.length > 0 ? round2(Math.min(...lengths)) : 0;
    const maxL = lengths.length > 0 ? round2(Math.max(...lengths)) : 0;
    checks.push({
      label: `Exact side length ${target} units`,
      passed: ok,
      detail: ok
        ? `All ${lengths.length} sides measure ${target} units (within ±${tol}).`
        : lengths.length === 0
          ? `No lines drawn yet (expected side length ${target} units).`
          : `Measured side lengths range from ${minL} to ${maxL} units (expected ${target} ±${tol} units).`,
    });
  }

  if (
    goal.expectedBoundingDims !== undefined ||
    goal.minBoundingWidth !== undefined ||
    goal.maxBoundingWidth !== undefined ||
    goal.minBoundingHeight !== undefined ||
    goal.maxBoundingHeight !== undefined
  ) {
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
    if (goal.expectedBoundingDims !== undefined) {
      const tol = goal.expectedBoundingDims.tolerancePx ?? 0.5;
      const actualMajor = Math.max(w, h);
      const actualMinor = Math.min(w, h);
      const ok =
        Math.abs(actualMajor - goal.expectedBoundingDims.major) <= tol &&
        Math.abs(actualMinor - goal.expectedBoundingDims.minor) <= tol;
      checks.push({
        label: `Exact shape dimensions ${goal.expectedBoundingDims.major} × ${goal.expectedBoundingDims.minor} px`,
        passed: ok,
        detail: ok
          ? `Dimensions are ${w} × ${h} px (matches ${goal.expectedBoundingDims.major} × ${goal.expectedBoundingDims.minor} px).`
          : `Dimensions are ${w} × ${h} px (expected ${goal.expectedBoundingDims.major} × ${goal.expectedBoundingDims.minor} px within ±${tol} px).`,
      });
    }
    if (goal.minBoundingWidth !== undefined) {
      checks.push({
        label: `Shape width ≥ ${goal.minBoundingWidth} px`,
        passed: w >= goal.minBoundingWidth,
        detail: `Width is ${w} px.`,
      });
    }
    if (goal.maxBoundingWidth !== undefined) {
      checks.push({
        label: `Shape width ≤ ${goal.maxBoundingWidth} px`,
        passed: w <= goal.maxBoundingWidth,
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
    if (goal.maxBoundingHeight !== undefined) {
      checks.push({
        label: `Shape height ≤ ${goal.maxBoundingHeight} px`,
        passed: h <= goal.maxBoundingHeight,
        detail: `Height is ${h} px.`,
      });
    }
  }
  if (goal.requirePenUpAtEnd) {
    // P2A-087: non-vacuous Pen Up check — requires at least one drawn segment AND pen lifted at program end
    const ok = result.segments.length > 0 && result.finalState.penDown === false;
    checks.push({
      label: 'Pen lifted cleanly at end (Pen Up)',
      passed: ok,
      detail: ok
        ? 'Pen is lifted (Pen Up) after drawing at the end of the program.'
        : result.segments.length === 0
          ? 'Draw the required shape first, then add Pen Up at the end.'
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

/**
 * Maps each `ArtCommandNode.id` to its 1-based line number in `emitPythonTurtleCode(program)`
 * and records whether it executes inside a `Repeat` block (for accurate Phase B `line` & `loop-iter` tracing).
 */
export function mapArtCommandsToPythonLines(
  program: ArtCommandNode[],
): Map<string, { line: number; repeatTimes?: number }> {
  const map = new Map<string, { line: number; repeatTimes?: number }>();
  // emitPythonTurtleCode emits 5 preamble lines before the first user command (line 6)
  let currentLine = 5;
  function walk(nodes: ArtCommandNode[], enclosingRepeat?: number) {
    for (const n of nodes) {
      currentLine += 1;
      if (n.type === 'repeat') {
        map.set(n.id, { line: currentLine, repeatTimes: n.times });
        if (n.body.length === 0) {
          currentLine += 1; // `pass`
        } else {
          walk(n.body, n.times);
        }
      } else {
        map.set(n.id, { line: currentLine, ...(enclosingRepeat !== undefined ? { repeatTimes: enclosingRepeat } : {}) });
      }
    }
  }
  walk(program);
  return map;
}

/**
 * Phase B — Builds a bounded, deterministic `VisualExecutionTrace` ('after-line' semantics)
 * from an existing `ArtExecutionResult` without altering `executeArtProgram` or `gradeArtProgram`.
 */
export function buildArtVisualExecutionTrace(
  program: ArtCommandNode[],
  result: ArtExecutionResult,
  opts?: { maxSteps?: number; sessionSeq?: number },
): VisualExecutionTrace {
  const maxSteps = Math.max(
    1,
    Math.min(opts?.maxSteps ?? VISUAL_EXECUTION_LIMITS.MAX_TRACE_STEPS, VISUAL_EXECUTION_LIMITS.MAX_TRACE_STEPS),
  );
  const sourceCode = emitPythonTurtleCode(program);
  const cmdMeta = mapArtCommandsToPythonLines(program);
  const sourceRevisionHash = computeRevisionHash(sourceCode);
  const inputRevisionHash = computeRevisionHash('');
  const executionSessionId = createExecutionSessionId('art-blocks', sourceRevisionHash, inputRevisionHash, opts?.sessionSeq ?? 0);

  const frames: VisualExecutionFrame[] = [];
  const initSt = createInitialTurtleState();
  let prevVars: Record<string, string> = {
    x: String(initSt.x),
    y: String(initSt.y),
    heading: `${initSt.heading}°`,
    penDown: initSt.penDown ? 'True' : 'False',
    color: JSON.stringify(initSt.color),
    width: String(initSt.width),
  };
  const cmdRunCounts = new Map<string, number>();
  const totalTraceSteps = result.trace.length;
  const hitCap = totalTraceSteps > maxSteps || Boolean(result.limitHit);
  const takeCount = Math.min(totalTraceSteps, maxSteps);

  for (let i = 0; i < takeCount; i++) {
    const ev = result.trace[i];
    const st = ev.stateAfter;
    const meta = ev.commandId ? cmdMeta.get(ev.commandId) : undefined;
    const count = ev.commandId ? (cmdRunCounts.get(ev.commandId) ?? 0) + 1 : 1;
    if (ev.commandId) cmdRunCounts.set(ev.commandId, count);

    const curVars: Record<string, string> = {
      x: String(st.x),
      y: String(st.y),
      heading: `${st.heading}°`,
      penDown: st.penDown ? 'True' : 'False',
      color: JSON.stringify(st.color),
      width: String(st.width),
    };
    const locals: VisualLocalSnapshot[] = [
      { name: 'x', typeTag: Number.isInteger(st.x) ? 'int' : 'float', valuePreview: curVars.x, changed: prevVars.x !== curVars.x },
      { name: 'y', typeTag: Number.isInteger(st.y) ? 'int' : 'float', valuePreview: curVars.y, changed: prevVars.y !== curVars.y },
      { name: 'heading', typeTag: 'turtle', valuePreview: curVars.heading, changed: prevVars.heading !== curVars.heading },
      { name: 'penDown', typeTag: 'bool', valuePreview: curVars.penDown, changed: prevVars.penDown !== curVars.penDown },
      { name: 'color', typeTag: 'str', valuePreview: curVars.color, changed: prevVars.color !== curVars.color },
      { name: 'width', typeTag: 'int', valuePreview: curVars.width, changed: prevVars.width !== curVars.width },
    ];
    prevVars = curVars;

    const isLoopIter = meta?.repeatTimes !== undefined && meta.repeatTimes > 0;
    const scopedIteration = isLoopIter ? ((count - 1) % meta.repeatTimes!) + 1 : count;
    frames.push({
      stepIndex: i,
      ...(ev.commandId ? { commandId: ev.commandId } : {}),
      ...(meta?.line !== undefined ? { line: meta.line } : {}),
      label: ev.label,
      ...(ev.detail ? { detail: ev.detail } : {}),
      eventKind: isLoopIter ? 'loop-iter' : 'line',
      locals,
      callStack: [{ fnName: '<art-studio>', depth: 0, argsPreview: '' }],
      ...(isLoopIter
        ? {
            controlFlow: {
              loopLabel: `Repeat ${meta.repeatTimes}`,
              iteration: scopedIteration,
              maxIterationsHint: meta.repeatTimes,
            },
          }
        : {}),
    });
  }

  let status: VisualExecutionStatus = result.ok ? 'complete' : 'failed';
  let truncatedReason: string | undefined;

  if (!result.ok && !result.limitHit) {
    frames.push({
      stepIndex: frames.length,
      label: 'Art Studio runtime error',
      detail: result.error ?? 'Execution failed.',
      eventKind: 'error',
      locals: frames.length > 0 ? frames[frames.length - 1].locals : [],
      callStack: [{ fnName: '<art-studio>', depth: 0, argsPreview: '' }],
    });
  } else if (hitCap) {
    status = 'truncated';
    truncatedReason = result.limitHit
      ? (result.error ?? 'Art Studio execution limit reached.')
      : `Trace cap reached (${maxSteps} steps of ${totalTraceSteps}).`;
    frames.push({
      stepIndex: frames.length,
      label: 'Trace truncated',
      detail: truncatedReason,
      eventKind: 'truncated',
      locals: frames.length > 0 ? frames[frames.length - 1].locals : [],
      callStack: [{ fnName: '<art-studio>', depth: 0, argsPreview: '' }],
    });
  }

  const baseTrace: VisualExecutionTrace = {
    schemaVersion: 1,
    executionSessionId,
    language: 'art-blocks',
    sourceRevisionHash,
    inputRevisionHash,
    timingSemantics: 'after-line',
    status,
    evidenceTrust: 'host-deterministic',
    ...(truncatedReason ? { truncatedReason } : {}),
    byteSize: 0,
    frames,
  };
  return {
    ...baseTrace,
    byteSize: measureUtf8Bytes(baseTrace),
  };
}
