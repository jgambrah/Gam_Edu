/**
 * Step 5H Phase B — Shared Visual Execution Contract, Validator & Deterministic Replay Engine.
 *
 * Pure TypeScript, zero external dependencies, zero eval/new Function, zero Firestore/network/AI calls.
 * Backward-compatible additive extension to `ExecutionTraceEvent` (`execution-contract.ts`).
 */
import type { CodingLanguage, ExecutionTraceEvent } from './execution-contract';

/** Exact binary-unit resource limits enforced in runtimes AND validated on host receipt. */
export const VISUAL_EXECUTION_LIMITS = {
  MAX_TRACE_STEPS: 500,
  MAX_LOCALS_PER_FRAME: 24,
  MAX_VALUE_PREVIEW_CHARS: 120,
  MAX_CALL_STACK_DEPTH: 16,
  MAX_COLLECTION_ITEMS: 32,
  MAX_STDOUT_CHARS: 200_000,
  /** 512 KiB (512 * 1024 UTF-8 bytes). */
  MAX_TRACE_PAYLOAD_BYTES: 524_288,
} as const;

export const VALID_VISUAL_STATUSES = [
  'complete',
  'truncated',
  'failed',
  'timed-out',
  'cancelled',
  'tampered',
] as const;
export type VisualExecutionStatus = (typeof VALID_VISUAL_STATUSES)[number];

export const VALID_VISUAL_EVENT_KINDS = [
  'start',
  'line',
  'call',
  'return',
  'branch',
  'loop-iter',
  'output',
  'error',
  'truncated',
] as const;
export type VisualEventKind = (typeof VALID_VISUAL_EVENT_KINDS)[number];

export const VALID_VISUAL_TYPE_TAGS = [
  'int',
  'float',
  'str',
  'bool',
  'list',
  'dict',
  'tuple',
  'set',
  'None',
  'array',
  'turtle',
  'other',
] as const;
export type VisualTypeTag = (typeof VALID_VISUAL_TYPE_TAGS)[number];

export interface VisualLocalSnapshot {
  name: string;
  typeTag: VisualTypeTag;
  valuePreview: string;
  changed: boolean;
  /** Deterministic session-local alias (e.g., "ref#1") for shared mutable containers; NEVER a raw memory address. */
  refId?: string;
}

export interface VisualStackFrame {
  fnName: string;
  depth: number;
  argsPreview: string;
  returnPreview?: string;
}

export interface VisualControlFlow {
  loopLabel?: string;
  iteration?: number;
  maxIterationsHint?: number;
  branchCondition?: string;
  branchTaken?: boolean;
}

export interface VisualCollectionEntry {
  key: string;
  valuePreview: string;
  highlighted: boolean;
}

export interface VisualCollectionSnapshot {
  name: string;
  kind: 'list' | 'dict' | 'array';
  /** Explicitly signals learners that this panel is a value snapshot, not physical RAM layout. */
  displayMode: 'value-snapshot';
  refId?: string;
  entries: ReadonlyArray<VisualCollectionEntry>;
  totalLength: number;
  truncated: boolean;
}

export interface VisualExecutionFrame extends ExecutionTraceEvent {
  eventKind: VisualEventKind;
  locals: ReadonlyArray<VisualLocalSnapshot>;
  callStack: ReadonlyArray<VisualStackFrame>;
  controlFlow?: VisualControlFlow;
  collectionViews?: ReadonlyArray<VisualCollectionSnapshot>;
  stdoutDelta?: string;
}

export type VisualEvidenceTrust = 'formative-untrusted' | 'host-deterministic';

export interface VisualExecutionTrace {
  schemaVersion: 1;
  executionSessionId: string;
  language: CodingLanguage;
  sourceRevisionHash: string;
  inputRevisionHash: string;
  /** Consistent across Python, Pseudocode, and Art Studio: frame captures state immediately after executing `line`/`commandId`. */
  timingSemantics: 'after-line';
  status: VisualExecutionStatus;
  /**
   * Explicit trust boundary (Phase B Corrective Iteration 2 / PHASEB-C12-INTEGRITY):
   * - `'formative-untrusted'`: learner-executed same-process traces (e.g. Pyodide Python) are untrusted
   *   educational diagnostics and can NEVER independently establish verified summative mastery.
   * - `'host-deterministic'`: host-computed deterministic interpreter traces (Pseudocode, Art Studio blocks)
   *   where learner code cannot mutate host trace memory; still used strictly for formative practice in Phase B.
   */
  evidenceTrust?: VisualEvidenceTrust;
  truncatedReason?: string;
  nonDeterministicSources?: ReadonlyArray<string>;
  byteSize: number;
  frames: ReadonlyArray<VisualExecutionFrame>;
}

export type PredictionMatchMode =
  | 'auto'
  | 'exact-string'
  | 'exact-numeric'
  | 'numeric'
  | 'numeric-equivalence'
  | 'approximate-numeric'
  | 'boolean'
  | 'collection'
  | 'strict-type';

export interface PredictionCheckpoint {
  id: string;
  /** Zero-based stepIndex in `trace.frames` where the learner is prompted BEFORE revealing the frame's variables/output. */
  targetStepIndex: number;
  targetLine?: number;
  prompt: string;
  variableName?: string;
  expectedValue: string;
  hint: string;
  /** Defaults to `'deduction'` (withholds target value until submission). `'exploration'` allows guided observation. */
  interactionMode?: 'deduction' | 'exploration';
  /** Type-aware answer matching mode (defaults to `'auto'`: exact case-sensitive strings, exact numeric equivalence with no universal tolerance, explicit booleans, structured collections). */
  matchMode?: PredictionMatchMode;
  /** Explicit absolute tolerance required ONLY when `matchMode === 'approximate-numeric'`. Never applied implicitly. */
  numericTolerance?: number;
  /** Optional: allow error-as-lesson checkpoints on `'failed'` traces (never awards full concept mastery). */
  allowOnFailedTrace?: boolean;
  /** CX03-02: Optional revision hash of the authored starter source this checkpoint was written for. */
  expectedSourceHash?: string;
  /** CX03-02: Optional revision hash of the authored starter stdin this checkpoint was written for. */
  expectedInputHash?: string;
  /** H-04 (C13-05): Optional question/content version for durable assessment scoping (defaults to `'v1'`). */
  questionVersion?: string;
  /** H-04 (C13-05): Optional legitimate assessment opportunity identifier (defaults to `'initial'`). */
  opportunityId?: string;
  /** H-04 (Section 7): Optional misconception-specific feedback rules (never leaks `expectedValue`). */
  misconceptions?: ReadonlyArray<{ wrongValue: string; feedback: string }>;
}

export interface AssessmentOpportunityDescriptor {
  schoolId: string;
  learnerId: string;
  lessonId: string;
  activityId: string;
  runtime: string;
  checkpointId: string;
  questionVersion?: string;
  opportunityId?: string;
}

function sanitizeScopeSegment(raw: string | undefined | null, fallback: string): string {
  const cleaned = String(raw ?? '').trim().replace(/[:\s/\\]+/g, '_');
  return cleaned || fallback;
}

/**
 * H-04 (C13-05): Builds a stable, non-PII, learner-and-opportunity-scoped assessment key.
 * Uses opaque identifiers only (never learner names, emails, or raw answers).
 */
export function buildDurableAssessmentKey(desc: AssessmentOpportunityDescriptor): string {
  const schoolSeg = sanitizeScopeSegment(desc.schoolId, 'independent');
  const learnerSeg = sanitizeScopeSegment(desc.learnerId, 'session');
  const lessonSeg = sanitizeScopeSegment(desc.lessonId, 'lesson');
  const activitySeg = sanitizeScopeSegment(desc.activityId, 'activity');
  const runtimeSeg = sanitizeScopeSegment(desc.runtime, 'default');
  const checkpointSeg = sanitizeScopeSegment(desc.checkpointId, 'cp');
  const versionSeg = sanitizeScopeSegment(desc.questionVersion, 'v1');
  const oppSeg = sanitizeScopeSegment(desc.opportunityId, 'initial');
  return `gam:assess-history:v1:${schoolSeg}:${learnerSeg}:${lessonSeg}:${activitySeg}:${runtimeSeg}:${checkpointSeg}:${versionSeg}:${oppSeg}`;
}

export interface CheckpointAlignmentResult {
  aligned: boolean;
  reason?: 'missing-trace' | 'source-modified' | 'input-modified' | 'missing-target-step' | 'target-line-shifted' | 'target-value-mismatch';
  message?: string;
}

export interface CheckpointAttemptHistory {
  wrongAttempts: number;
  hintsUsed: boolean;
  revealed: boolean;
  reassessmentGeneration: number;
  /** H-04 (C13-05): Explicit non-authoritative marker; client storage supports formative continuity only. */
  trustLevel?: 'client-formative-cache';
}

const ASSESS_HISTORY_STORAGE_PREFIX = 'gam:assess-history:v1:';
const checkpointHistoryStore = new Map<string, CheckpointAttemptHistory>();

function isAnonymousSessionKey(assessmentKey: string): boolean {
  return (
    assessmentKey.includes(':session:') ||
    assessmentKey.startsWith('session:') ||
    !assessmentKey.includes(':')
  );
}

function resolveHistoryWebStorage(assessmentKey: string): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return isAnonymousSessionKey(assessmentKey)
      ? window.sessionStorage
      : window.localStorage;
  } catch {
    return null;
  }
}

function toStorageKey(assessmentKey: string): string {
  return assessmentKey.startsWith(ASSESS_HISTORY_STORAGE_PREFIX)
    ? assessmentKey
    : `${ASSESS_HISTORY_STORAGE_PREFIX}${assessmentKey}`;
}

function readPersistedHistory(assessmentKey: string): CheckpointAttemptHistory | null {
  const storage = resolveHistoryWebStorage(assessmentKey);
  if (!storage) return null;
  try {
    const raw = storage.getItem(toStorageKey(assessmentKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const wrongAttempts =
      typeof parsed.wrongAttempts === 'number' && Number.isFinite(parsed.wrongAttempts) && parsed.wrongAttempts >= 0
        ? Math.floor(parsed.wrongAttempts)
        : 0;
    const reassessmentGeneration =
      typeof parsed.reassessmentGeneration === 'number' &&
      Number.isFinite(parsed.reassessmentGeneration) &&
      parsed.reassessmentGeneration >= 0
        ? Math.floor(parsed.reassessmentGeneration)
        : 0;
    return {
      wrongAttempts,
      hintsUsed: parsed.hintsUsed === true,
      revealed: parsed.revealed === true,
      reassessmentGeneration,
      trustLevel: 'client-formative-cache',
    };
  } catch {
    return null;
  }
}

function writePersistedHistory(assessmentKey: string, next: CheckpointAttemptHistory): void {
  checkpointHistoryStore.set(assessmentKey, { ...next, trustLevel: 'client-formative-cache' });
  const storage = resolveHistoryWebStorage(assessmentKey);
  if (!storage) return;
  try {
    // Store minimal non-PII formative counters only (never names, emails, source code, or verified mastery claims)
    const payload = JSON.stringify({
      schemaVersion: 1,
      wrongAttempts: next.wrongAttempts,
      hintsUsed: next.hintsUsed,
      revealed: next.revealed,
      reassessmentGeneration: next.reassessmentGeneration,
      trustLevel: 'client-formative-cache',
      updatedAtMs: Date.now(),
    });
    storage.setItem(toStorageKey(assessmentKey), payload);
  } catch {
    // Private browsing or quota full: in-memory fallback remains active
  }
}

/**
 * H-04 (C13-05): Reads durable learner-scoped formative attempt history.
 * - Authenticated learners persist across page reloads, navigation, and browser restarts via localStorage.
 * - Anonymous/preview sessions stay isolated to sessionStorage.
 * - Survives Reset, Replay, Rerun, Restore Starter, and component remounting.
 * - Never authoritative for verified summative mastery (`trustLevel: 'client-formative-cache'`).
 */
export function getCheckpointAttemptHistory(assessmentKey: string): CheckpointAttemptHistory {
  const persisted = readPersistedHistory(assessmentKey);
  if (persisted) {
    checkpointHistoryStore.set(assessmentKey, persisted);
    return { ...persisted };
  }
  const existing = checkpointHistoryStore.get(assessmentKey);
  if (existing) return { ...existing };
  return {
    wrongAttempts: 0,
    hintsUsed: false,
    revealed: false,
    reassessmentGeneration: 0,
    trustLevel: 'client-formative-cache',
  };
}

export function recordCheckpointWrongAttempt(assessmentKey: string): CheckpointAttemptHistory {
  const cur = getCheckpointAttemptHistory(assessmentKey);
  const next: CheckpointAttemptHistory = {
    ...cur,
    wrongAttempts: cur.wrongAttempts + 1,
    trustLevel: 'client-formative-cache',
  };
  writePersistedHistory(assessmentKey, next);
  return { ...next };
}

export function recordCheckpointHintUsed(assessmentKey: string): CheckpointAttemptHistory {
  const cur = getCheckpointAttemptHistory(assessmentKey);
  const next: CheckpointAttemptHistory = {
    ...cur,
    hintsUsed: true,
    trustLevel: 'client-formative-cache',
  };
  writePersistedHistory(assessmentKey, next);
  return { ...next };
}

export function recordCheckpointRevealed(assessmentKey: string): CheckpointAttemptHistory {
  const cur = getCheckpointAttemptHistory(assessmentKey);
  const next: CheckpointAttemptHistory = {
    ...cur,
    revealed: true,
    trustLevel: 'client-formative-cache',
  };
  writePersistedHistory(assessmentKey, next);
  return { ...next };
}

/**
 * Explicitly begins a legitimate fresh reassessment opportunity (e.g. a genuinely new problem or
 * teacher-assigned reassessment). MUST NOT be called by Reset, Replay, Rerun, view toggle, or Restore Starter.
 */
export function startFreshCheckpointReassessment(assessmentKey: string): CheckpointAttemptHistory {
  const cur = getCheckpointAttemptHistory(assessmentKey);
  const next: CheckpointAttemptHistory = {
    wrongAttempts: 0,
    hintsUsed: false,
    revealed: false,
    reassessmentGeneration: cur.reassessmentGeneration + 1,
    trustLevel: 'client-formative-cache',
  };
  writePersistedHistory(assessmentKey, next);
  return { ...next };
}

/** Clears only the in-memory cache (for simulating a full page reload in unit tests). */
export function clearInMemoryCheckpointHistoryCache(): void {
  checkpointHistoryStore.clear();
}

/**
 * CX03-02: Verifies that an authored prediction checkpoint still matches the executed trace's
 * source, input, target step/line, and (when `variableName` is declared) actual runtime target value.
 * Prevents obsolete answer keys from ever receiving credit on a modified program.
 */
export function checkPredictionCheckpointAlignment(
  checkpoint: PredictionCheckpoint,
  trace: VisualExecutionTrace | null | undefined,
): CheckpointAlignmentResult {
  if (!trace || trace.frames.length === 0) {
    return {
      aligned: false,
      reason: 'missing-trace',
      message: 'Run the program to inspect execution steps.',
    };
  }
  if (checkpoint.expectedSourceHash && trace.sourceRevisionHash !== checkpoint.expectedSourceHash) {
    return {
      aligned: false,
      reason: 'source-modified',
      message: 'Exploring modified program — starter code was edited, so the starter prediction checkpoint is paused. Explore freely or restore the starter code to answer this checkpoint.',
    };
  }
  if (checkpoint.expectedInputHash && trace.inputRevisionHash !== checkpoint.expectedInputHash) {
    return {
      aligned: false,
      reason: 'input-modified',
      message: 'Exploring modified input — program input was changed, so the starter prediction checkpoint is paused. Explore freely or restore the starter input to answer this checkpoint.',
    };
  }
  const targetFrame = trace.frames[checkpoint.targetStepIndex];
  if (!targetFrame) {
    return {
      aligned: false,
      reason: 'missing-target-step',
      message: 'This run did not reach the checkpoint step, so checkpoint grading is paused for this modified run.',
    };
  }
  if (checkpoint.targetLine !== undefined && targetFrame.line !== checkpoint.targetLine) {
    return {
      aligned: false,
      reason: 'target-line-shifted',
      message: 'The checkpoint line shifted in this run, so the starter prediction checkpoint is paused.',
    };
  }
  if (checkpoint.variableName && trace.status === 'complete') {
    const wanted = checkpoint.variableName.toLowerCase();
    const actualVar = targetFrame.locals.find((v) => v.name.toLowerCase() === wanted);
    if (
      !actualVar ||
      !matchPredictionAnswer(actualVar.valuePreview, checkpoint.expectedValue, checkpoint.matchMode ?? 'auto', {
        numericTolerance: checkpoint.numericTolerance,
      })
    ) {
      return {
        aligned: false,
        reason: 'target-value-mismatch',
        message: 'The executed program state differs from the authored starter checkpoint, so starter checkpoint grading is paused to prevent invalid credit.',
      };
    }
  }
  return { aligned: true };
}

export type PredictionOutcomeTier =
  | 'guided-exploration'
  | 'guided-completion'
  | 'formative-step-prediction'
  | 'independent-step-prediction'
  | 'needs-work'
  | 'blocked-invalid-trace'
  | 'unsupported-range';

export interface PredictionEvaluationResult {
  passed: boolean;
  outcomeTier: PredictionOutcomeTier;
  outcomeLabel: string;
  /** Never prints `expectedValue` on wrong answers. */
  feedback: string;
}

export interface NarrationSyncEvent {
  executionSessionId: string;
  stepIndex: number;
  line?: number;
  eventKind: VisualEventKind;
  caption: string;
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** Deterministic 64-bit FNV-1a hex hash over LF-normalized UTF-8 text (zero external/async deps). */
export function computeRevisionHash(text: string): string {
  const normalized = (text ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch ^ ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  return ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0'));
}

export function createExecutionSessionId(language: CodingLanguage, sourceHash: string, inputHash: string, seq = 0): string {
  return `vex-${language}-${sourceHash.slice(0, 8)}-${inputHash.slice(0, 6)}-${seq}`;
}

export function isTraceStale(
  trace: VisualExecutionTrace | null | undefined,
  currentSource: string,
  currentInput = '',
): boolean {
  if (!trace) return true;
  return (
    trace.sourceRevisionHash !== computeRevisionHash(currentSource) ||
    trace.inputRevisionHash !== computeRevisionHash(currentInput)
  );
}

/**
 * Determines whether a trace is eligible for verified assessment / mastery evidence.
 *
 * Trust Boundary (PHASEB-C12-INTEGRITY):
 * - Partial, truncated, failed, timed-out, cancelled, tampered, or stale traces NEVER qualify.
 * - Learner-executed same-process traces (`evidenceTrust === 'formative-untrusted'` or `language === 'python'`)
 *   are untrusted educational diagnostics and can NEVER independently establish verified summative mastery.
 */
export function canAwardMasteryEvidence(
  trace: VisualExecutionTrace | null | undefined,
  stale: boolean,
): boolean {
  if (!trace || stale) return false;
  if (trace.evidenceTrust === 'formative-untrusted' || trace.language === 'python') {
    return false;
  }
  return trace.status === 'complete' && trace.frames.length > 0;
}

/**
 * Determines whether a trace can be used for formative prediction practice (distinct from verified mastery).
 */
export function canEvaluateFormativePrediction(
  trace: VisualExecutionTrace | null | undefined,
  stale: boolean,
  allowOnFailedTrace = false,
): boolean {
  if (!trace || stale || trace.frames.length === 0) return false;
  return (
    trace.status === 'complete' ||
    (trace.status === 'failed' && allowOnFailedTrace)
  );
}

export function clampStepIndex(index: number, totalFrames: number): number {
  if (!Number.isFinite(index) || totalFrames <= 0) return 0;
  const floored = Math.floor(index);
  if (floored < 0) return 0;
  if (floored >= totalFrames) return totalFrames - 1;
  return floored;
}

export function truncatePreview(
  text: string,
  maxChars: number = VISUAL_EXECUTION_LIMITS.MAX_VALUE_PREVIEW_CHARS,
): string {
  if (text.length <= maxChars) return text;
  return text.slice(0, Math.max(0, maxChars - 1)) + '…';
}

/** Canonical value formatter — normalizes -0/NaN/Infinity, caps length, never leaks addresses. */
export function formatCanonicalValuePreview(value: unknown): { typeTag: VisualTypeTag; valuePreview: string } {
  if (value === null || value === undefined) {
    return { typeTag: 'None', valuePreview: 'None' };
  }
  if (typeof value === 'boolean') {
    return { typeTag: 'bool', valuePreview: value ? 'True' : 'False' };
  }
  if (typeof value === 'number') {
    if (Number.isNaN(value)) return { typeTag: 'float', valuePreview: 'NaN' };
    if (!Number.isFinite(value)) return { typeTag: 'float', valuePreview: value > 0 ? 'Infinity' : '-Infinity' };
    const normalized = Object.is(value, -0) ? 0 : value;
    return {
      typeTag: Number.isInteger(normalized) ? 'int' : 'float',
      valuePreview: truncatePreview(String(normalized)),
    };
  }
  if (typeof value === 'string') {
    return { typeTag: 'str', valuePreview: truncatePreview(JSON.stringify(value)) };
  }
  if (Array.isArray(value)) {
    const items = value
      .slice(0, VISUAL_EXECUTION_LIMITS.MAX_COLLECTION_ITEMS)
      .map((v) => formatCanonicalValuePreview(v).valuePreview);
    const suffix = value.length > VISUAL_EXECUTION_LIMITS.MAX_COLLECTION_ITEMS ? ', …' : '';
    return { typeTag: 'list', valuePreview: truncatePreview(`[${items.join(', ')}${suffix}]`) };
  }
  return { typeTag: 'other', valuePreview: '<object>' };
}

export function measureUtf8Bytes(value: unknown): number {
  const json = JSON.stringify(value);
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(json).byteLength;
  }
  return Buffer.byteLength(json, 'utf8');
}

function hasForbiddenKeysDeep(obj: unknown, depth = 0): boolean {
  if (depth > 12 || obj === null || typeof obj !== 'object') return false;
  if (Array.isArray(obj)) {
    return obj.some((item) => hasForbiddenKeysDeep(item, depth + 1));
  }
  for (const key of Object.keys(obj as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key)) return true;
    if (hasForbiddenKeysDeep((obj as Record<string, unknown>)[key], depth + 1)) return true;
  }
  return false;
}

const ALLOWED_TRACE_KEYS = new Set([
  'schemaVersion',
  'executionSessionId',
  'language',
  'sourceRevisionHash',
  'inputRevisionHash',
  'timingSemantics',
  'status',
  'evidenceTrust',
  'truncatedReason',
  'nonDeterministicSources',
  'byteSize',
  'frames',
]);

const ALLOWED_FRAME_KEYS = new Set([
  'stepIndex',
  'commandId',
  'line',
  'label',
  'detail',
  'eventKind',
  'locals',
  'callStack',
  'controlFlow',
  'collectionViews',
  'stdoutDelta',
]);

/**
 * Strict host-side validator & sanitizer for any `VisualExecutionTrace` crossing `postMessage` or runtime boundaries.
 * Rejects prototype pollution, extra fields, non-finite numbers, invalid enums, and over-cap payloads.
 */
export function sanitizeVisualExecutionTrace(
  raw: unknown,
): { ok: true; trace: VisualExecutionTrace } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Trace payload must be a plain object.' };
  }
  if (hasForbiddenKeysDeep(raw)) {
    return { ok: false, error: 'Trace payload contains forbidden prototype keys.' };
  }

  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (!ALLOWED_TRACE_KEYS.has(key)) {
      return { ok: false, error: `Unknown top-level trace field: "${key}".` };
    }
  }

  if (obj.schemaVersion !== 1) return { ok: false, error: 'Unsupported trace schemaVersion.' };
  if (typeof obj.executionSessionId !== 'string' || !obj.executionSessionId.trim()) {
    return { ok: false, error: 'Missing executionSessionId.' };
  }
  if (!['python', 'pseudocode', 'sql', 'art-blocks'].includes(String(obj.language))) {
    return { ok: false, error: 'Invalid trace language.' };
  }
  if (typeof obj.sourceRevisionHash !== 'string' || typeof obj.inputRevisionHash !== 'string') {
    return { ok: false, error: 'Missing revision hashes.' };
  }
  if (obj.timingSemantics !== 'after-line') {
    return { ok: false, error: 'Invalid timingSemantics; expected "after-line".' };
  }
  if (!VALID_VISUAL_STATUSES.includes(obj.status as VisualExecutionStatus)) {
    return { ok: false, error: `Invalid trace status: "${String(obj.status)}".` };
  }
  if (!Array.isArray(obj.frames)) {
    return { ok: false, error: 'Trace frames must be an array.' };
  }
  // Allow +1 slot exclusively for the explicit terminal truncation marker frame when status === 'truncated'
  const maxAllowedFrames =
    obj.status === 'truncated'
      ? VISUAL_EXECUTION_LIMITS.MAX_TRACE_STEPS + 1
      : VISUAL_EXECUTION_LIMITS.MAX_TRACE_STEPS;
  if (obj.frames.length > maxAllowedFrames) {
    return {
      ok: false,
      error: `Trace frame count ${obj.frames.length} exceeds limit ${maxAllowedFrames}.`,
    };
  }

  const bytes = measureUtf8Bytes(obj);
  if (bytes > VISUAL_EXECUTION_LIMITS.MAX_TRACE_PAYLOAD_BYTES) {
    return {
      ok: false,
      error: `Trace payload (${bytes} bytes) exceeds 512 KiB limit (${VISUAL_EXECUTION_LIMITS.MAX_TRACE_PAYLOAD_BYTES} bytes).`,
    };
  }

  const frames: VisualExecutionFrame[] = [];
  for (let i = 0; i < obj.frames.length; i++) {
    const f = obj.frames[i];
    if (!f || typeof f !== 'object' || Array.isArray(f)) {
      return { ok: false, error: `Frame ${i} is not an object.` };
    }
    const fObj = f as Record<string, unknown>;
    for (const k of Object.keys(fObj)) {
      if (!ALLOWED_FRAME_KEYS.has(k)) {
        return { ok: false, error: `Frame ${i} contains unknown field "${k}".` };
      }
    }
    if (typeof fObj.stepIndex !== 'number' || !Number.isFinite(fObj.stepIndex) || fObj.stepIndex !== i) {
      return { ok: false, error: `Frame ${i} has non-monotonic or invalid stepIndex (${String(fObj.stepIndex)}).` };
    }
    if (typeof fObj.label !== 'string') {
      return { ok: false, error: `Frame ${i} missing label.` };
    }
    if (!VALID_VISUAL_EVENT_KINDS.includes(fObj.eventKind as VisualEventKind)) {
      return { ok: false, error: `Frame ${i} has invalid eventKind "${String(fObj.eventKind)}".` };
    }
    if (fObj.line !== undefined && (typeof fObj.line !== 'number' || !Number.isFinite(fObj.line) || fObj.line < 0)) {
      return { ok: false, error: `Frame ${i} has invalid line number.` };
    }
    if (!Array.isArray(fObj.locals) || fObj.locals.length > VISUAL_EXECUTION_LIMITS.MAX_LOCALS_PER_FRAME) {
      return { ok: false, error: `Frame ${i} locals invalid or exceeds ${VISUAL_EXECUTION_LIMITS.MAX_LOCALS_PER_FRAME}.` };
    }
    const locals: VisualLocalSnapshot[] = [];
    for (const loc of fObj.locals) {
      if (!loc || typeof loc !== 'object') return { ok: false, error: `Frame ${i} has invalid local entry.` };
      const l = loc as Record<string, unknown>;
      if (typeof l.name !== 'string' || typeof l.valuePreview !== 'string' || typeof l.changed !== 'boolean') {
        return { ok: false, error: `Frame ${i} local missing required fields.` };
      }
      if (!VALID_VISUAL_TYPE_TAGS.includes(l.typeTag as VisualTypeTag)) {
        return { ok: false, error: `Frame ${i} local has invalid typeTag.` };
      }
      if (l.valuePreview.length > VISUAL_EXECUTION_LIMITS.MAX_VALUE_PREVIEW_CHARS) {
        return { ok: false, error: `Frame ${i} local valuePreview exceeds ${VISUAL_EXECUTION_LIMITS.MAX_VALUE_PREVIEW_CHARS} chars.` };
      }
      if (/0x[0-9a-f]{6,}/i.test(l.valuePreview)) {
        return { ok: false, error: `Frame ${i} local valuePreview leaked a raw memory address.` };
      }
      locals.push({
        name: l.name,
        typeTag: l.typeTag as VisualTypeTag,
        valuePreview: l.valuePreview,
        changed: l.changed,
        ...(typeof l.refId === 'string' ? { refId: l.refId } : {}),
      });
    }

    if (!Array.isArray(fObj.callStack) || fObj.callStack.length > VISUAL_EXECUTION_LIMITS.MAX_CALL_STACK_DEPTH) {
      return { ok: false, error: `Frame ${i} callStack invalid or exceeds depth ${VISUAL_EXECUTION_LIMITS.MAX_CALL_STACK_DEPTH}.` };
    }
    const callStack: VisualStackFrame[] = [];
    for (const sf of fObj.callStack) {
      if (!sf || typeof sf !== 'object') return { ok: false, error: `Frame ${i} has invalid stack frame.` };
      const s = sf as Record<string, unknown>;
      if (
        typeof s.fnName !== 'string' ||
        typeof s.depth !== 'number' ||
        !Number.isFinite(s.depth) ||
        typeof s.argsPreview !== 'string' ||
        s.argsPreview.length > VISUAL_EXECUTION_LIMITS.MAX_VALUE_PREVIEW_CHARS
      ) {
        return { ok: false, error: `Frame ${i} stack frame invalid.` };
      }
      callStack.push({
        fnName: s.fnName,
        depth: s.depth,
        argsPreview: s.argsPreview,
        ...(typeof s.returnPreview === 'string'
          ? { returnPreview: truncatePreview(s.returnPreview) }
          : {}),
      });
    }

    let collectionViews: VisualCollectionSnapshot[] | undefined;
    if (fObj.collectionViews !== undefined) {
      if (!Array.isArray(fObj.collectionViews)) {
        return { ok: false, error: `Frame ${i} collectionViews must be an array.` };
      }
      collectionViews = [];
      for (const cv of fObj.collectionViews) {
        if (!cv || typeof cv !== 'object') return { ok: false, error: `Frame ${i} invalid collectionView.` };
        const c = cv as Record<string, unknown>;
        if (
          typeof c.name !== 'string' ||
          !['list', 'dict', 'array'].includes(String(c.kind)) ||
          c.displayMode !== 'value-snapshot' ||
          !Array.isArray(c.entries) ||
          c.entries.length > VISUAL_EXECUTION_LIMITS.MAX_COLLECTION_ITEMS ||
          typeof c.totalLength !== 'number' ||
          !Number.isFinite(c.totalLength) ||
          typeof c.truncated !== 'boolean'
        ) {
          return { ok: false, error: `Frame ${i} collectionView failed schema or cap validation.` };
        }
        collectionViews.push({
          name: c.name,
          kind: c.kind as 'list' | 'dict' | 'array',
          displayMode: 'value-snapshot',
          ...(typeof c.refId === 'string' ? { refId: c.refId } : {}),
          entries: (c.entries as VisualCollectionEntry[]).map((e) => ({
            key: String(e.key),
            valuePreview: truncatePreview(String(e.valuePreview)),
            highlighted: Boolean(e.highlighted),
          })),
          totalLength: c.totalLength,
          truncated: c.truncated,
        });
      }
    }

    frames.push({
      stepIndex: fObj.stepIndex,
      ...(typeof fObj.commandId === 'string' ? { commandId: fObj.commandId } : {}),
      ...(typeof fObj.line === 'number' ? { line: fObj.line } : {}),
      label: fObj.label,
      ...(typeof fObj.detail === 'string' ? { detail: fObj.detail } : {}),
      eventKind: fObj.eventKind as VisualEventKind,
      locals,
      callStack,
      ...(fObj.controlFlow && typeof fObj.controlFlow === 'object'
        ? { controlFlow: fObj.controlFlow as VisualControlFlow }
        : {}),
      ...(collectionViews ? { collectionViews } : {}),
      ...(typeof fObj.stdoutDelta === 'string' ? { stdoutDelta: fObj.stdoutDelta } : {}),
    });
  }

  if (obj.status === 'truncated') {
    const last = frames[frames.length - 1];
    if (!last || last.eventKind !== 'truncated') {
      return { ok: false, error: 'Truncated trace must end with an explicit truncated marker frame.' };
    }
  }
  if (obj.status === 'complete' && frames.some((f) => f.eventKind === 'truncated' || f.eventKind === 'error')) {
    return { ok: false, error: 'Complete trace cannot contain error or truncated frames.' };
  }
  if (typeof obj.byteSize === 'number' && (!Number.isFinite(obj.byteSize) || obj.byteSize < 0)) {
    return { ok: false, error: 'Trace byteSize must be a non-negative finite number.' };
  }

  if (
    obj.evidenceTrust !== undefined &&
    obj.evidenceTrust !== 'formative-untrusted' &&
    obj.evidenceTrust !== 'host-deterministic'
  ) {
    return { ok: false, error: `Invalid evidenceTrust: "${String(obj.evidenceTrust)}".` };
  }
  // Enforce fail-closed trust boundary: Python traces are always formative-untrusted in Phase B.
  const resolvedEvidenceTrust: VisualEvidenceTrust =
    obj.language === 'python'
      ? 'formative-untrusted'
      : (obj.evidenceTrust as VisualEvidenceTrust | undefined) ?? 'host-deterministic';

  return {
    ok: true,
    trace: {
      schemaVersion: 1,
      executionSessionId: obj.executionSessionId,
      language: obj.language as CodingLanguage,
      sourceRevisionHash: obj.sourceRevisionHash,
      inputRevisionHash: obj.inputRevisionHash,
      timingSemantics: 'after-line',
      status: obj.status as VisualExecutionStatus,
      evidenceTrust: resolvedEvidenceTrust,
      ...(typeof obj.truncatedReason === 'string' ? { truncatedReason: obj.truncatedReason } : {}),
      ...(Array.isArray(obj.nonDeterministicSources)
        ? { nonDeterministicSources: obj.nonDeterministicSources.map(String) }
        : {}),
      byteSize: bytes,
      frames,
    },
  };
}

function stripOuterQuotes(s: string): { unquoted: string; wasQuoted: boolean } {
  const t = s.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return { unquoted: t.slice(1, -1), wasQuoted: true };
  }
  return { unquoted: t, wasQuoted: false };
}

const MAX_DECIMAL_INPUT_CHARS = 128;
const BIGINT_ZERO = BigInt(0);
const BIGINT_ONE = BigInt(1);
const BIGINT_TEN = BigInt(10);
const MAX_APPROX_SCALE_SPAN = BigInt(500);

interface ExactDecimal {
  /** Signed canonical mantissa (0 for zero, no trailing base-10 zeros when non-zero). */
  mantissa: bigint;
  /** Exact base-10 exponent (BigInt so exponents beyond Number.MAX_SAFE_INTEGER never collide). */
  scale: bigint;
  /** Canonical string representation for exact equality. */
  canonical: string;
}

/**
 * Bounded exact BigInt decimal parser (CX03-04).
 * - Never uses IEEE-754 `Number` or `parseInt` for exponents, so integers > 2^53, tiny values (`1e-400`),
 *   and adjacent unsafe exponents (`1e9007199254740993` vs `1e9007199254740992`) never collide or underflow.
 * - Rejects oversized inputs (> 128 chars) safely without excessive memory or CPU.
 */
function parseExactDecimal(s: string): ExactDecimal | null {
  const t = s.trim();
  if (!t || t.length > MAX_DECIMAL_INPUT_CHARS) return null;
  const m = /^([+-])?(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:[eE]([+-]?\d+))?$/.exec(t);
  if (!m) return null;
  const neg = m[1] === '-';
  const intPart = m[2] ?? '';
  const fracPart = m[3] ?? m[4] ?? '';
  let expPart = BIGINT_ZERO;
  if (m[5]) {
    try {
      expPart = BigInt(m[5]);
    } catch {
      return null;
    }
  }
  let digits = (intPart + fracPart).replace(/^0+/, '');
  if (!digits) {
    return { mantissa: BIGINT_ZERO, scale: BIGINT_ZERO, canonical: '0' };
  }
  let scale = expPart - BigInt(fracPart.length);
  while (digits.endsWith('0')) {
    digits = digits.slice(0, -1);
    scale += BIGINT_ONE;
  }
  const absMantissa = BigInt(digits);
  const mantissa = neg ? -absMantissa : absMantissa;
  const canonical = `${neg ? '-' : ''}${digits}e${scale.toString()}`;
  return { mantissa, scale, canonical };
}

function canonicalizeExactDecimal(s: string): string | null {
  return parseExactDecimal(s)?.canonical ?? null;
}

function absBigInt(n: bigint): bigint {
  return n < BIGINT_ZERO ? -n : n;
}

function pow10BigInt(exp: bigint): bigint {
  let result = BIGINT_ONE;
  let base = BIGINT_TEN;
  let e = exp;
  while (e > BIGINT_ZERO) {
    if (e % BigInt(2) === BIGINT_ONE) {
      result *= base;
    }
    e = e / BigInt(2);
    if (e > BIGINT_ZERO) {
      base *= base;
    }
  }
  return result;
}

export type ExactComparisonOutcome = 'match' | 'mismatch' | 'unsupported-range';

/**
 * Exact magnitude comparison `|x| <= tol` for non-negative `tol` without allocating huge BigInts
 * when `x` and `tol` have widely separated exponents (e.g., `1e-400` vs `0.1`).
 */
function exactAbsLessOrEqual(x: ExactDecimal, tol: ExactDecimal): ExactComparisonOutcome {
  if (x.mantissa === BIGINT_ZERO) return 'match';
  if (tol.mantissa === BIGINT_ZERO) return 'mismatch';
  const xAbs = absBigInt(x.mantissa);
  const xDigitsLen = BigInt(xAbs.toString().length);
  const tolDigitsLen = BigInt(tol.mantissa.toString().length);
  const xOrder = xDigitsLen + x.scale;
  const tolOrder = tolDigitsLen + tol.scale;
  if (xOrder < tolOrder) return 'match';
  if (xOrder > tolOrder) return 'mismatch';
  const minScale = x.scale < tol.scale ? x.scale : tol.scale;
  const span = (x.scale > tol.scale ? x.scale : tol.scale) - minScale;
  if (span > MAX_APPROX_SCALE_SPAN) return 'unsupported-range';
  return xAbs * pow10BigInt(x.scale - minScale) <= tol.mantissa * pow10BigInt(tol.scale - minScale)
    ? 'match'
    : 'mismatch';
}

/**
 * Exact, bounded decimal tolerance comparison: `|a - b| <= tol` (inclusive, CX03-04 + C13-07).
 * - Zero tolerance (`tol == 0`) requires exact canonical decimal equality.
 * - `0.4` vs `0.3` with `tol = 0.1` evaluates `|4 - 3| <= 1` -> `'match'` (no IEEE-754 drift).
 * - Returns `'unsupported-range'` (never misrepresenting as mathematically incorrect) when scales
 *   span more than `MAX_APPROX_SCALE_SPAN` (500) orders of magnitude.
 */
export function compareExactDecimalWithinTolerance(
  aRaw: string,
  bRaw: string,
  tolInput: number | string,
): ExactComparisonOutcome {
  const a = parseExactDecimal(aRaw);
  const b = parseExactDecimal(bRaw);
  if (!a || !b) return 'mismatch';
  const tolStr = typeof tolInput === 'number'
    ? (Number.isFinite(tolInput) && tolInput >= 0 ? String(tolInput) : '')
    : String(tolInput);
  const tol = parseExactDecimal(tolStr);
  if (!tol || tol.mantissa < BIGINT_ZERO) return 'mismatch';

  if (tol.mantissa === BIGINT_ZERO) {
    return a.canonical === b.canonical ? 'match' : 'mismatch';
  }
  if (a.canonical === b.canonical) return 'match';
  if (a.mantissa === BIGINT_ZERO) return exactAbsLessOrEqual(b, tol);
  if (b.mantissa === BIGINT_ZERO) return exactAbsLessOrEqual(a, tol);

  const minScale = a.scale < b.scale ? (a.scale < tol.scale ? a.scale : tol.scale) : (b.scale < tol.scale ? b.scale : tol.scale);
  const maxScale = a.scale > b.scale ? (a.scale > tol.scale ? a.scale : tol.scale) : (b.scale > tol.scale ? b.scale : tol.scale);
  if (maxScale - minScale > MAX_APPROX_SCALE_SPAN) {
    // Explicit unsupported-range outcome: bounded resource guard without misclassifying as wrong
    return 'unsupported-range';
  }
  const aScaled = a.mantissa * pow10BigInt(a.scale - minScale);
  const bScaled = b.mantissa * pow10BigInt(b.scale - minScale);
  const tolScaled = tol.mantissa * pow10BigInt(tol.scale - minScale);
  return absBigInt(aScaled - bScaled) <= tolScaled ? 'match' : 'mismatch';
}

function exactDecimalWithinTolerance(aRaw: string, bRaw: string, tolInput: number | string): boolean {
  return compareExactDecimalWithinTolerance(aRaw, bRaw, tolInput) === 'match';
}

/**
 * Normalizes a structured collection literal (`[...]`, `{...}`, `(...)`) while preserving exact case and element order.
 * Converts Python single-quoted string literals inside collections to double-quoted equivalents so `['a', 'b']` matches `["a", "b"]`.
 */
function normalizeCollectionToken(s: string): string | null {
  const t = s.trim();
  if (
    !(t.startsWith('[') && t.endsWith(']')) &&
    !(t.startsWith('{') && t.endsWith('}')) &&
    !(t.startsWith('(') && t.endsWith(')'))
  ) {
    return null;
  }
  // Tokenize respecting single- and double-quoted strings so whitespace/quote normalization never corrupts string contents
  let out = '';
  let i = 0;
  while (i < t.length) {
    const ch = t[i];
    if (ch === "'" || ch === '"') {
      const quote = ch;
      let inner = '';
      i += 1;
      let closed = false;
      while (i < t.length) {
        const c = t[i];
        if (c === '\\' && i + 1 < t.length) {
          const next = t[i + 1];
          if (quote === "'" && next === "'") {
            inner += "'";
          } else if (quote === '"' && next === '"') {
            inner += '"';
          } else {
            inner += c + next;
          }
          i += 2;
          continue;
        }
        if (c === quote) {
          closed = true;
          i += 1;
          break;
        }
        inner += c;
        i += 1;
      }
      if (!closed) return null;
      // Canonicalize string token with double quotes
      out += '"' + inner.replace(/"/g, '\\"') + '"';
    } else if (ch === ',' || ch === ':') {
      // Remove any trailing space before comma/colon, emit single space after
      out = out.replace(/ +$/, '');
      out += ch + ' ';
      i += 1;
      while (i < t.length && /\s/.test(t[i])) i += 1;
    } else if (ch === '[' || ch === '{' || ch === '(') {
      out += ch;
      i += 1;
      while (i < t.length && /\s/.test(t[i])) i += 1;
    } else if (ch === ']' || ch === '}' || ch === ')') {
      out = out.replace(/ +$/, '');
      out += ch;
      i += 1;
    } else if (/\s/.test(ch)) {
      if (!out.endsWith(' ') && !out.endsWith('[') && !out.endsWith('{') && !out.endsWith('(')) {
        out += ' ';
      }
      i += 1;
    } else {
      out += ch;
      i += 1;
    }
  }
  return out.trim();
}

/**
 * Explicit, policy-driven prediction comparison (PHASEB-C12-MATCH):
 * - `'strict-type'`: exact trimmed string match (`12` !== `12.0`, `"12"` !== `12`, `"abc"` !== `"ABC"`).
 * - `'exact-string'`: exact case-sensitive string match (optional outer quote stripping).
 * - `'exact-numeric'`: exact numeric representation match (`12` === `12`, `12.0` !== `12`, must be valid number).
 * - `'numeric'` / `'numeric-equivalence'`: lossless exact mathematical value equivalence (`12` == `12.0` == `1.2e1`, `-0` == `0`;
 *   NO universal float tolerance and NO float64 precision loss for integers > 2^53).
 * - `'approximate-numeric'`: explicit approximate numeric comparison requiring a caller-supplied non-negative `tolerance`.
 * - `'boolean'`: explicit boolean match (`True`/`False` or `true`/`false`, never accepts `1`/`0`).
 * - `'collection'`: structured collection comparison preserving element order & case, accepting Python `'...'` and `"..."` quotes.
 * - `'auto'` (default): infers policy from `expectedValue` without ever case-folding strings or applying silent float tolerances.
 */
export function matchPredictionAnswer(
  learnerAnswer: string,
  expectedValue: string,
  matchMode: PredictionMatchMode = 'auto',
  opts?: { numericTolerance?: number },
): boolean {
  if (typeof learnerAnswer !== 'string' || typeof expectedValue !== 'string') {
    return false;
  }
  const rawLearner = learnerAnswer.trim();
  const rawExpected = expectedValue.trim();
  if (!rawLearner || !rawExpected) return false;

  if (matchMode === 'strict-type') {
    return rawLearner === rawExpected;
  }
  if (matchMode === 'exact-string') {
    return stripOuterQuotes(rawLearner).unquoted === stripOuterQuotes(rawExpected).unquoted;
  }
  if (matchMode === 'exact-numeric') {
    return canonicalizeExactDecimal(rawLearner) !== null && rawLearner === rawExpected;
  }
  if (matchMode === 'numeric' || matchMode === 'numeric-equivalence') {
    const a = canonicalizeExactDecimal(rawLearner);
    const b = canonicalizeExactDecimal(rawExpected);
    return a !== null && b !== null && a === b;
  }
  if (matchMode === 'approximate-numeric') {
    const tol = opts?.numericTolerance;
    if (typeof tol !== 'number' || !Number.isFinite(tol) || tol < 0) {
      return false;
    }
    return exactDecimalWithinTolerance(rawLearner, rawExpected, tol);
  }
  if (matchMode === 'boolean') {
    const normBool = (s: string) =>
      s === 'True' || s === 'true' ? 'true' : s === 'False' || s === 'false' ? 'false' : null;
    const a = normBool(rawLearner);
    const b = normBool(rawExpected);
    return a !== null && b !== null && a === b;
  }
  if (matchMode === 'collection') {
    const a = normalizeCollectionToken(rawLearner);
    const b = normalizeCollectionToken(rawExpected);
    return a !== null && b !== null && a === b;
  }

  // 'auto' mode: infer type from expectedValue without ever case-folding strings or applying silent float tolerance
  const expQuoted = stripOuterQuotes(rawExpected);
  if (expQuoted.wasQuoted) {
    return stripOuterQuotes(rawLearner).unquoted === expQuoted.unquoted;
  }
  if (rawExpected === 'True' || rawExpected === 'False' || rawExpected === 'true' || rawExpected === 'false') {
    return matchPredictionAnswer(rawLearner, rawExpected, 'boolean');
  }
  if (canonicalizeExactDecimal(rawExpected) !== null) {
    return matchPredictionAnswer(rawLearner, rawExpected, 'numeric-equivalence');
  }
  if (normalizeCollectionToken(rawExpected) !== null) {
    return matchPredictionAnswer(rawLearner, rawExpected, 'collection');
  }
  // Plain unquoted string: case-sensitive exact match
  return stripOuterQuotes(rawLearner).unquoted === rawExpected;
}

/**
 * Evaluates a Predict-Next-State checkpoint.
 * - Blocks credit when trace is stale or non-complete (unless `allowOnFailedTrace` for error-as-lesson).
 * - Never prints `expectedValue` in wrong-answer feedback.
 * - Uses explicit comparison policies (`matchPredictionAnswer`) — never case-folds strings or applies silent tolerances.
 * - Distinguishes first-try deduction vs retry/hint-assisted guided completion (PHASEB-C12-TIER).
 * - Distinguishes formative learner-executed traces from verified mastery evidence (PHASEB-C12-INTEGRITY).
 */
export function evaluatePredictionCheckpoint(
  checkpoint: PredictionCheckpoint,
  learnerAnswer: string,
  opts: {
    hintsUsed: boolean;
    revealed: boolean;
    trace: VisualExecutionTrace | null;
    isStale: boolean;
    /** Number of prior incorrect attempts on this checkpoint (PHASEB-C12-TIER). */
    priorWrongAttempts?: number;
  },
): PredictionEvaluationResult {
  const mode = checkpoint.interactionMode ?? 'deduction';
  if (!opts.trace || opts.isStale) {
    return {
      passed: false,
      outcomeTier: 'blocked-invalid-trace',
      outcomeLabel: '[Stale Trace — re-run before checking prediction]',
      feedback: 'The source code or input changed. Run the program again so the trace matches your current code.',
    };
  }
  const traceAllowed = canEvaluateFormativePrediction(
    opts.trace,
    opts.isStale,
    Boolean(checkpoint.allowOnFailedTrace),
  );
  if (!traceAllowed) {
    return {
      passed: false,
      outcomeTier: 'blocked-invalid-trace',
      outcomeLabel: '[Partial or Unverified Trace — cannot evaluate prediction]',
      feedback: `This trace ended with status "${opts.trace.status}". Fix or bound the program so it completes cleanly.`,
    };
  }

  const alignment = checkPredictionCheckpointAlignment(checkpoint, opts.trace);
  if (!alignment.aligned) {
    return {
      passed: false,
      outcomeTier: 'blocked-invalid-trace',
      outcomeLabel: '[Modified Program — starter checkpoint paused]',
      feedback:
        alignment.message ||
        'This run no longer matches the authored starter checkpoint. Explore freely or restore the starter code to answer this checkpoint.',
    };
  }

  // H-04 (C13-07): Check for unsupported extreme numerical scale spans before marking wrong
  if (
    (checkpoint.matchMode ?? 'auto') === 'approximate-numeric' &&
    typeof checkpoint.numericTolerance === 'number' &&
    Number.isFinite(checkpoint.numericTolerance) &&
    checkpoint.numericTolerance >= 0
  ) {
    const cmp = compareExactDecimalWithinTolerance(
      learnerAnswer,
      checkpoint.expectedValue,
      checkpoint.numericTolerance,
    );
    if (cmp === 'unsupported-range') {
      return {
        passed: false,
        outcomeTier: 'unsupported-range',
        outcomeLabel: '[Unsupported Numerical Range — cannot assess automatically]',
        feedback:
          'These values span more than 500 orders of magnitude, outside the bounded exact comparison limit. No mastery credit is granted or unfairly penalised.',
      };
    }
  }

  const isCorrect = matchPredictionAnswer(
    learnerAnswer,
    checkpoint.expectedValue,
    checkpoint.matchMode ?? 'auto',
    { numericTolerance: checkpoint.numericTolerance },
  );

  const priorWrong = Math.max(0, Math.floor(opts.priorWrongAttempts ?? 0));

  if (!isCorrect) {
    // Diagnostic misconception hint (never leaks expectedValue!)
    let misconceptionNote = '';
    const trimmedL = typeof learnerAnswer === 'string' ? learnerAnswer.trim() : '';
    const trimmedE = typeof checkpoint.expectedValue === 'string' ? checkpoint.expectedValue.trim() : '';

    // H-04 (Section 7): Check authored misconception-specific feedback first
    const matchedMisconception = (checkpoint.misconceptions || []).find((m) =>
      matchPredictionAnswer(trimmedL, m.wrongValue, checkpoint.matchMode ?? 'auto', {
        numericTolerance: checkpoint.numericTolerance,
      }),
    );
    if (matchedMisconception) {
      misconceptionNote = ` ${matchedMisconception.feedback}`;
    } else if (trimmedL && trimmedE) {
      if (trimmedL.toLowerCase() === trimmedE.toLowerCase() && trimmedL !== trimmedE) {
        misconceptionNote = ' Check your exact letter capitalisation (upper-case vs lower-case).';
      } else if (
        stripOuterQuotes(trimmedL).wasQuoted !== stripOuterQuotes(trimmedE).wasQuoted &&
        stripOuterQuotes(trimmedL).unquoted === stripOuterQuotes(trimmedE).unquoted
      ) {
        misconceptionNote = ' Check whether this value is a quoted text string or an unquoted number/value.';
      } else if (
        canonicalizeExactDecimal(trimmedL) !== null &&
        canonicalizeExactDecimal(trimmedE) !== null &&
        trimmedL.startsWith('-') !== trimmedE.startsWith('-')
      ) {
        misconceptionNote = ' Double-check the positive/negative sign of your calculation.';
      }
    }
    const escalated =
      priorWrong >= 1 && checkpoint.hint
        ? `Still not quite.${misconceptionNote} Hint to guide your trace: ${checkpoint.hint}`
        : `Not quite yet.${misconceptionNote} Trace the previous line carefully using the variables shown before this step and try again.`;
    return {
      passed: false,
      outcomeTier: 'needs-work',
      outcomeLabel:
        priorWrong >= 1
          ? `[Not Yet (Attempt ${priorWrong + 1}) — review the hint and previous step state]`
          : '[Not Yet — check the previous step state and try again]',
      feedback: escalated,
    };
  }

  if (mode === 'exploration') {
    return {
      passed: true,
      outcomeTier: 'guided-exploration',
      outcomeLabel: '[Guided Exploration — formative observation, not independent mastery]',
      feedback: 'Good observation! You confirmed how this step updates program state.',
    };
  }

  if (opts.hintsUsed || opts.revealed || priorWrong > 0) {
    const reason = opts.hintsUsed || opts.revealed ? 'hints used' : 'after retry';
    return {
      passed: true,
      outcomeTier: 'guided-completion',
      outcomeLabel: `[Guided Completion (${reason}) — formative practice, not independent mastery]`,
      feedback:
        priorWrong > 0 && !opts.hintsUsed
          ? 'Correct on retry! Reviewing the earlier steps helped — try predicting the next checkpoint on your first attempt.'
          : 'Correct after reviewing guidance. Try predicting the next step independently without hints.',
    };
  }

  // Honest formative classification when trace is learner-executed / untrusted (PHASEB-C12-INTEGRITY)
  const isFormativeUntrusted =
    opts.trace.evidenceTrust === 'formative-untrusted' || opts.trace.language === 'python';
  if (isFormativeUntrusted) {
    return {
      passed: true,
      outcomeTier: 'formative-step-prediction',
      outcomeLabel: '[Formative Step Prediction — practice check only, not verified summative mastery]',
      feedback: 'Spot on! You accurately predicted this step on your first attempt (formative practice).',
    };
  }

  return {
    passed: true,
    outcomeTier: 'independent-step-prediction',
    outcomeLabel: '[Independent Step Prediction — formative step evidence only, not full concept mastery]',
    feedback: 'Spot on! You accurately predicted this step without hints.',
  };
}

export function buildDeterministicStepCaption(frame: VisualExecutionFrame): string {
  const linePrefix = frame.line ? `Line ${frame.line}: ` : '';
  if (frame.eventKind === 'truncated') {
    return frame.detail || 'Trace limit reached — remaining execution steps were not captured.';
  }
  if (frame.eventKind === 'error') {
    return `${linePrefix}${frame.detail || frame.label}`;
  }
  const changedVars = frame.locals.filter((v) => v.changed);
  if (frame.eventKind === 'branch' && frame.controlFlow?.branchCondition) {
    const taken = frame.controlFlow.branchTaken ? 'True (enters branch)' : 'False (skips branch)';
    return `${linePrefix}Checked condition (${frame.controlFlow.branchCondition}) → ${taken}.`;
  }
  if (frame.eventKind === 'loop-iter' && frame.controlFlow?.iteration !== undefined) {
    const bound = frame.controlFlow.maxIterationsHint ? ` of ${frame.controlFlow.maxIterationsHint}` : '';
    const updates = changedVars.length > 0 ? ` (${changedVars.map((v) => `${v.name}=${v.valuePreview}`).join(', ')})` : '';
    return `${linePrefix}Loop iteration ${frame.controlFlow.iteration}${bound}${updates}.`;
  }
  if (frame.eventKind === 'call' && frame.callStack.length > 0) {
    const top = frame.callStack[frame.callStack.length - 1];
    return `${linePrefix}Called ${top.fnName}(${top.argsPreview}).`;
  }
  if (frame.eventKind === 'return' && frame.callStack.length > 0) {
    const top = frame.callStack[frame.callStack.length - 1];
    return `${linePrefix}${top.fnName} returned ${top.returnPreview ?? 'None'}.`;
  }
  if (frame.eventKind === 'output' && frame.stdoutDelta !== undefined) {
    return `${linePrefix}Printed ${truncatePreview(frame.stdoutDelta, 80)}.`;
  }
  if (changedVars.length > 0) {
    const summary = changedVars.slice(0, 3).map((v) => `${v.name} = ${v.valuePreview} (${v.typeTag})`).join(', ');
    return `${linePrefix}Updated ${summary}.`;
  }
  return `${linePrefix}${frame.label}`;
}

export function buildLowDataTraceTable(trace: VisualExecutionTrace): string {
  const header = `Step | Line | Event | Variables | Output\n---- | ---- | ----- | --------- | ------`;
  const rows = trace.frames.map((f) => {
    const vars = f.locals.map((v) => `${v.name}=${v.valuePreview}${v.changed ? '*' : ''}`).join(', ') || '—';
    const out = f.stdoutDelta ? f.stdoutDelta.replace(/\n/g, '\\n') : '—';
    return `${f.stepIndex} | ${f.line ?? '—'} | ${f.eventKind} | ${vars} | ${out}`;
  });
  return `${header}\n${rows.join('\n')}`;
}
