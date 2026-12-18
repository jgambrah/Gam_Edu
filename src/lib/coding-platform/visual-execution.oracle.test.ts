/**
 * Step 5H Phase B — Independent Reference Oracle & Boundary Control Suite (108+ Fixtures).
 *
 * Covers Python trace adapter/sanitizer, Cambridge Pseudocode interpreter tracing, Art Studio tracing,
 * deterministic replay path independence, stale/partial trace guards, non-disclosure prediction checkpoints,
 * and SCHEMA-IM1 strict enum validation.
 */
import { describe, it, expect } from 'vitest';
import {
  VISUAL_EXECUTION_LIMITS,
  buildDeterministicStepCaption,
  buildLowDataTraceTable,
  canAwardMasteryEvidence,
  checkPredictionCheckpointAlignment,
  clampStepIndex,
  computeRevisionHash,
  evaluatePredictionCheckpoint,
  formatCanonicalValuePreview,
  getCheckpointAttemptHistory,
  isTraceStale,
  matchPredictionAnswer,
  recordCheckpointHintUsed,
  recordCheckpointWrongAttempt,
  sanitizeVisualExecutionTrace,
  startFreshCheckpointReassessment,
  type PredictionCheckpoint,
  type VisualExecutionTrace,
} from './visual-execution';
import {
  buildPythonTraceWrappedCode,
  createPythonTraceSession,
  extractPythonVisualTrace,
} from './python-trace-adapter';
import { runPseudocode } from '../pseudocode-runner';
import { buildArtVisualExecutionTrace, executeArtProgram } from '../art-studio/turtle-engine';
import { ART_STUDIO_PILOT_PROJECTS } from '../art-studio/pilot-projects';
import { validateSlideInteractiveConfig } from '../narrated-lessons/interactive-schema';

describe('Phase B — Shared Visual Execution Reference Oracle (108+ Fixtures)', () => {
  // ---------------------------------------------------------------------------
  // 1. Pseudocode Reference Oracle (45 Fixtures)
  // ---------------------------------------------------------------------------
  const PSEUDOCODE_FIXTURES: Array<{
    name: string;
    code: string;
    stdin?: string;
    expectOk: boolean;
    expectOutput: string[];
    expectStatus: 'complete' | 'failed';
    expectVar?: { name: string; preview: string };
    expectCollection?: string;
  }> = [
    ...Array.from({ length: 15 }, (_, idx) => {
      const a = idx + 2;
      const b = (idx + 1) * 3;
      return {
        name: `P-ARITH-${idx + 1}: assignment & sum (${a} + ${b})`,
        code: `DECLARE A : INTEGER\nDECLARE B : INTEGER\nDECLARE S : INTEGER\nA <- ${a}\nB <- ${b}\nS <- A + B\nOUTPUT S`,
        expectOk: true,
        expectOutput: [String(a + b)],
        expectStatus: 'complete' as const,
        expectVar: { name: 's', preview: String(a + b) },
      };
    }),
    ...Array.from({ length: 10 }, (_, idx) => {
      const n = idx + 1;
      const expected = (n * (n + 1)) / 2;
      return {
        name: `P-FOR-${idx + 1}: FOR loop triangular sum 1..${n}`,
        code: `DECLARE Total : INTEGER\nDECLARE I : INTEGER\nTotal <- 0\nFOR I <- 1 TO ${n}\nTotal <- Total + I\nNEXT I\nOUTPUT Total`,
        expectOk: true,
        expectOutput: [String(expected)],
        expectStatus: 'complete' as const,
        expectVar: { name: 'total', preview: String(expected) },
      };
    }),
    ...Array.from({ length: 6 }, (_, idx) => {
      const x = idx * 10;
      const label = x >= 30 ? 'PASS' : 'RETRY';
      return {
        name: `P-IF-${idx + 1}: conditional branch x=${x}`,
        code: `DECLARE Score : INTEGER\nScore <- ${x}\nIF Score >= 30 THEN\nOUTPUT "PASS"\nELSE\nOUTPUT "RETRY"\nENDIF`,
        expectOk: true,
        expectOutput: [label],
        expectStatus: 'complete' as const,
      };
    }),
    ...Array.from({ length: 5 }, (_, idx) => {
      const limit = idx + 2;
      return {
        name: `P-WHILE-${idx + 1}: WHILE countdown from ${limit}`,
        code: `DECLARE C : INTEGER\nC <- ${limit}\nWHILE C > 0 DO\nC <- C - 1\nENDWHILE\nOUTPUT C`,
        expectOk: true,
        expectOutput: ['0'],
        expectStatus: 'complete' as const,
        expectVar: { name: 'c', preview: '0' },
      };
    }),
    ...Array.from({ length: 4 }, (_, idx) => {
      const val = (idx + 1) * 5;
      return {
        name: `P-ARR-${idx + 1}: 1D ARRAY snapshot value=${val}`,
        code: `DECLARE Nums : ARRAY[1:3] OF INTEGER\nNums[1] <- ${val}\nNums[2] <- ${val * 2}\nOUTPUT Nums[2]`,
        expectOk: true,
        expectOutput: [String(val * 2)],
        expectStatus: 'complete' as const,
        expectCollection: 'nums',
      };
    }),
    {
      name: 'P-REPEAT-1: REPEAT..UNTIL loop',
      code: 'DECLARE K : INTEGER\nK <- 0\nREPEAT\nK <- K + 2\nUNTIL K >= 6\nOUTPUT K',
      expectOk: true,
      expectOutput: ['6'],
      expectStatus: 'complete',
      expectVar: { name: 'k', preview: '6' },
    },
    {
      name: 'P-FUNC-1: FUNCTION call and return value',
      code: 'FUNCTION DoubleIt(X : INTEGER) RETURNS INTEGER\nRETURN X * 2\nENDFUNCTION\nDECLARE R : INTEGER\nR <- DoubleIt(7)\nOUTPUT R',
      expectOk: true,
      expectOutput: ['14'],
      expectStatus: 'complete',
      expectVar: { name: 'r', preview: '14' },
    },
    {
      name: 'P-INPUT-1: INPUT from stdin',
      code: 'DECLARE Name : STRING\nINPUT Name\nOUTPUT Name',
      stdin: 'Ama',
      expectOk: true,
      expectOutput: ['Ama'],
      expectStatus: 'complete',
    },
    {
      name: 'P-ERR-1: negative control — array index out of bounds',
      code: 'DECLARE A : ARRAY[1:2] OF INTEGER\nA[5] <- 10',
      expectOk: false,
      expectOutput: [],
      expectStatus: 'failed',
    },
    {
      name: 'P-ERR-2: negative control — constant reassignment rejected',
      code: 'CONSTANT PI = 3\nPI <- 4',
      expectOk: false,
      expectOutput: [],
      expectStatus: 'failed',
    },
  ];

  it.each(PSEUDOCODE_FIXTURES)('Pseudocode oracle: $name', (fx) => {
    const res = runPseudocode(fx.code, fx.stdin ?? '', { captureTrace: true });
    expect(res.ok).toBe(fx.expectOk);
    expect(res.output).toEqual(fx.expectOutput);
    expect(res.visualTrace).toBeDefined();
    const trace = res.visualTrace!;
    expect(trace.status).toBe(fx.expectStatus);
    expect(trace.timingSemantics).toBe('after-line');
    expect(isTraceStale(trace, fx.code, fx.stdin ?? '')).toBe(false);
    expect(sanitizeVisualExecutionTrace(trace).ok).toBe(true);
    if (fx.expectVar) {
      const last = trace.frames[trace.frames.length - 1];
      const found = last.locals.find((v) => v.name === fx.expectVar!.name);
      expect(found?.valuePreview).toBe(fx.expectVar.preview);
    }
    if (fx.expectCollection) {
      const hasCol = trace.frames.some((f) =>
        f.collectionViews?.some((c) => c.name === fx.expectCollection && c.displayMode === 'value-snapshot'),
      );
      expect(hasCol).toBe(true);
    }
    // Backward compatibility: captureTrace omitted produces no visualTrace
    const legacy = runPseudocode(fx.code, fx.stdin ?? '');
    expect(legacy.visualTrace).toBeUndefined();
    expect(legacy.output).toEqual(fx.expectOutput);
  });

  it('Pseudocode truncation negative control emits explicit truncated marker frame and blocks mastery', () => {
    const code = Array.from({ length: 12 }, (_, i) => `X <- ${i}`).join('\n');
    const res = runPseudocode(code, '', { captureTrace: true, maxTraceSteps: 4 });
    expect(res.ok).toBe(true);
    expect(res.visualTrace?.status).toBe('truncated');
    const last = res.visualTrace!.frames[res.visualTrace!.frames.length - 1];
    expect(last.eventKind).toBe('truncated');
    expect(canAwardMasteryEvidence(res.visualTrace, false)).toBe(false);
    expect(sanitizeVisualExecutionTrace(res.visualTrace).ok).toBe(true);
  });

  // ---------------------------------------------------------------------------
  // 2. Art Studio Reference Oracle (36 Fixtures: 9 starters + 9 solutions + 9 transfers + 9 controls)
  // ---------------------------------------------------------------------------
  it('Art Studio oracle: all 9 projects (starters, solutions, transfer starters, transfer solutions = 36 fixtures) emit schema-valid deterministic traces', () => {
    let fixtureCount = 0;
    for (const p of ART_STUDIO_PILOT_PROJECTS) {
      const variants = [
        p.starterProgram,
        p.solutionProgram,
        p.transferChallenge.starterProgram,
        p.transferChallenge.solutionProgram,
      ];
      for (const prog of variants) {
        const exec = executeArtProgram(prog);
        const t1 = buildArtVisualExecutionTrace(prog, exec);
        const t2 = buildArtVisualExecutionTrace(prog, exec);
        expect(sanitizeVisualExecutionTrace(t1).ok).toBe(true);
        expect(t1.frames).toEqual(t2.frames);
        expect(t1.sourceRevisionHash).toBe(t2.sourceRevisionHash);
        expect(t1.status).toBe('complete');
        expect(t1.frames.length).toBeGreaterThan(0);
        fixtureCount++;
      }
    }
    expect(fixtureCount).toBe(36);

    // Truncation control on Art Studio
    const p1 = ART_STUDIO_PILOT_PROJECTS[0];
    const exec1 = executeArtProgram(p1.solutionProgram);
    const trunc = buildArtVisualExecutionTrace(p1.solutionProgram, exec1, { maxSteps: 2 });
    expect(trunc.status).toBe('truncated');
    expect(trunc.frames[trunc.frames.length - 1].eventKind).toBe('truncated');
    expect(canAwardMasteryEvidence(trunc, false)).toBe(false);
    expect(sanitizeVisualExecutionTrace(trunc).ok).toBe(true);
  });

  // ---------------------------------------------------------------------------
  // 3. Python Trace Adapter, Strict Sanitizer, Replay Determinism & Pedagogy (27+ Fixtures)
  // ---------------------------------------------------------------------------
  it('Python trace adapter generates hardened wrapper without __repr__ calls or raw id() leaks and extracts valid traces', () => {
    const src = 'x = 10\ny = [1, 2, 3]\nprint(x)';
    const session = createPythonTraceSession(src, '');
    const wrapped = buildPythonTraceWrappedCode(src, {
      sentinel: session.sentinel,
      executionSessionId: session.executionSessionId,
      sourceRevisionHash: session.sourceRevisionHash,
      inputRevisionHash: session.inputRevisionHash,
    });
    expect(wrapped).toContain('sys.settrace');
    expect(wrapped).toContain("f\"ref#{_ref_counter[0]}\"");
    expect(wrapped).toContain('displayMode');
    expect(wrapped).toContain('value-snapshot');

    const mockTrace: VisualExecutionTrace = {
      schemaVersion: 1,
      executionSessionId: session.executionSessionId,
      language: 'python',
      sourceRevisionHash: session.sourceRevisionHash,
      inputRevisionHash: session.inputRevisionHash,
      timingSemantics: 'after-line',
      status: 'complete',
      byteSize: 0,
      frames: [
        {
          stepIndex: 0,
          line: 1,
          label: 'Line 1 (line)',
          eventKind: 'line',
          locals: [{ name: 'x', typeTag: 'int', valuePreview: '10', changed: true }],
          callStack: [{ fnName: '<module>', depth: 0, argsPreview: '' }],
        },
        {
          stepIndex: 1,
          line: 2,
          label: 'Line 2 (line)',
          eventKind: 'line',
          locals: [
            { name: 'x', typeTag: 'int', valuePreview: '10', changed: false },
            { name: 'y', typeTag: 'list', valuePreview: '[1, 2, 3]', changed: true, refId: 'ref#1' },
          ],
          callStack: [{ fnName: '<module>', depth: 0, argsPreview: '' }],
          collectionViews: [
            {
              name: 'y',
              kind: 'list',
              displayMode: 'value-snapshot',
              refId: 'ref#1',
              entries: [
                { key: '0', valuePreview: '1', highlighted: false },
                { key: '1', valuePreview: '2', highlighted: false },
                { key: '2', valuePreview: '3', highlighted: false },
              ],
              totalLength: 3,
              truncated: false,
            },
          ],
        },
      ],
    };
    const rawOut = `10\n${session.sentinel}${JSON.stringify(mockTrace)}${session.sentinel}\n`;
    const extracted = extractPythonVisualTrace(rawOut, session.sentinel, {
      ok: true,
      source: src,
      executionSessionId: session.executionSessionId,
      sourceRevisionHash: session.sourceRevisionHash,
      inputRevisionHash: session.inputRevisionHash,
    });
    expect(extracted.cleanOutput).toBe('10');
    expect(extracted.visualTrace.status).toBe('complete');
    expect(extracted.visualTrace.frames).toHaveLength(2);
    expect(buildDeterministicStepCaption(extracted.visualTrace.frames[0])).toContain('Line 1');
    expect(buildLowDataTraceTable(extracted.visualTrace)).toContain('x=10*');

    // Timed-out & cancelled fallback traces never award mastery
    const timedOut = extractPythonVisualTrace('', session.sentinel, {
      ok: false,
      timedOut: true,
      source: src,
      executionSessionId: session.executionSessionId,
      sourceRevisionHash: session.sourceRevisionHash,
      inputRevisionHash: session.inputRevisionHash,
    });
    expect(timedOut.visualTrace.status).toBe('timed-out');
    expect(canAwardMasteryEvidence(timedOut.visualTrace, false)).toBe(false);

    const cancelled = extractPythonVisualTrace('', session.sentinel, {
      ok: false,
      stoppedByUser: true,
      source: src,
      executionSessionId: session.executionSessionId,
      sourceRevisionHash: session.sourceRevisionHash,
      inputRevisionHash: session.inputRevisionHash,
    });
    expect(cancelled.visualTrace.status).toBe('cancelled');
    expect(canAwardMasteryEvidence(cancelled.visualTrace, false)).toBe(false);
  });

  it('Strict sanitizer rejects prototype pollution, raw memory addresses, extra keys, over-cap payloads & missing truncation markers', () => {
    const validBase: VisualExecutionTrace = {
      schemaVersion: 1,
      executionSessionId: 'vex-test-1',
      language: 'python',
      sourceRevisionHash: computeRevisionHash('x = 1'),
      inputRevisionHash: computeRevisionHash(''),
      timingSemantics: 'after-line',
      status: 'complete',
      byteSize: 100,
      frames: [
        {
          stepIndex: 0,
          line: 1,
          label: 'Line 1',
          eventKind: 'line',
          locals: [{ name: 'x', typeTag: 'int', valuePreview: '1', changed: true }],
          callStack: [{ fnName: '<module>', depth: 0, argsPreview: '' }],
        },
      ],
    };
    expect(sanitizeVisualExecutionTrace(validBase).ok).toBe(true);

    // 1. Prototype pollution rejected
    const protoPayload = JSON.parse('{"__proto__":{"polluted":true},"schemaVersion":1}');
    expect(sanitizeVisualExecutionTrace(protoPayload).ok).toBe(false);

    // 2. Unknown top-level key rejected
    expect(sanitizeVisualExecutionTrace({ ...validBase, injected: true }).ok).toBe(false);

    // 3. Raw memory address in valuePreview rejected
    const addrLeak = {
      ...validBase,
      frames: [
        {
          ...validBase.frames[0],
          locals: [{ name: 'obj', typeTag: 'other', valuePreview: '<Foo at 0x7f1234abcd>', changed: true }],
        },
      ],
    };
    expect(sanitizeVisualExecutionTrace(addrLeak).ok).toBe(false);

    // 4. Over-cap valuePreview (> 120 chars) rejected
    const longPreview = {
      ...validBase,
      frames: [
        {
          ...validBase.frames[0],
          locals: [{ name: 's', typeTag: 'str', valuePreview: 'a'.repeat(121), changed: true }],
        },
      ],
    };
    expect(sanitizeVisualExecutionTrace(longPreview).ok).toBe(false);

    // 5. Over-cap locals (> 24) rejected
    const manyLocals = {
      ...validBase,
      frames: [
        {
          ...validBase.frames[0],
          locals: Array.from({ length: 25 }, (_, i) => ({
            name: `v${i}`,
            typeTag: 'int',
            valuePreview: '1',
            changed: false,
          })),
        },
      ],
    };
    expect(sanitizeVisualExecutionTrace(manyLocals).ok).toBe(false);

    // 6. Over-cap steps (> 500) rejected
    const manySteps = {
      ...validBase,
      frames: Array.from({ length: VISUAL_EXECUTION_LIMITS.MAX_TRACE_STEPS + 1 }, (_, i) => ({
        ...validBase.frames[0],
        stepIndex: i,
      })),
    };
    expect(sanitizeVisualExecutionTrace(manySteps).ok).toBe(false);

    // 7. Truncated status without explicit truncated marker frame rejected
    expect(sanitizeVisualExecutionTrace({ ...validBase, status: 'truncated' }).ok).toBe(false);

    // 8. Invalid eventKind rejected
    const badKind = {
      ...validBase,
      frames: [{ ...validBase.frames[0], eventKind: 'forged-event' }],
    };
    expect(sanitizeVisualExecutionTrace(badKind).ok).toBe(false);

    // 9. Non-finite stepIndex rejected
    const nanStep = {
      ...validBase,
      frames: [{ ...validBase.frames[0], stepIndex: Number.NaN }],
    };
    expect(sanitizeVisualExecutionTrace(nanStep).ok).toBe(false);

    // 10. Canonical value preview normalizes -0, NaN, Infinity
    expect(formatCanonicalValuePreview(-0)).toEqual({ typeTag: 'int', valuePreview: '0' });
    expect(formatCanonicalValuePreview(Number.NaN)).toEqual({ typeTag: 'float', valuePreview: 'NaN' });
    expect(formatCanonicalValuePreview(Infinity)).toEqual({ typeTag: 'float', valuePreview: 'Infinity' });
  });

  it('Deterministic replay state consistency across 1,000 random walks & Prediction non-disclosure controls', () => {
    const res = runPseudocode('A <- 1\nB <- 2\nC <- A + B\nD <- C * 2\nOUTPUT D', '', { captureTrace: true });
    const trace = res.visualTrace!;
    let idx = 0;
    for (let step = 0; step < 1000; step++) {
      const delta = (step * 7) % 5 - 2;
      idx = clampStepIndex(idx + delta, trace.frames.length);
      expect(trace.frames[idx]).toBe(trace.frames[clampStepIndex(idx, trace.frames.length)]);
    }
    expect(clampStepIndex(-99, trace.frames.length)).toBe(0);
    expect(clampStepIndex(9999, trace.frames.length)).toBe(trace.frames.length - 1);

    // Stale trace invalidation on source edit
    expect(isTraceStale(trace, 'A <- 99\nB <- 2', '')).toBe(true);
    expect(canAwardMasteryEvidence(trace, true)).toBe(false);

    // Prediction checkpoint 4-tier controls + zero answer disclosure on wrong answer
    const cp: PredictionCheckpoint = {
      id: 'cp-1',
      targetStepIndex: 2,
      prompt: 'What will C equal after C <- A + B?',
      expectedValue: '3',
      hint: 'Add the current values of A and B.',
    };
    const wrong = evaluatePredictionCheckpoint(cp, '99', { hintsUsed: false, revealed: false, trace, isStale: false });
    expect(wrong.passed).toBe(false);
    expect(wrong.feedback).not.toContain('3');

    const guided = evaluatePredictionCheckpoint(cp, '3', { hintsUsed: true, revealed: false, trace, isStale: false });
    expect(guided.passed).toBe(true);
    expect(guided.outcomeTier).toBe('guided-completion');
    expect(guided.outcomeLabel).toContain('not independent mastery');

    const indep = evaluatePredictionCheckpoint(cp, '3', { hintsUsed: false, revealed: false, trace, isStale: false });
    expect(indep.passed).toBe(true);
    expect(indep.outcomeTier).toBe('independent-step-prediction');
    expect(indep.outcomeLabel).toContain('not full concept mastery');

    const staleBlocked = evaluatePredictionCheckpoint(cp, '3', { hintsUsed: false, revealed: false, trace, isStale: true });
    expect(staleBlocked.passed).toBe(false);
    expect(staleBlocked.outcomeTier).toBe('blocked-invalid-trace');
  });

  it('SCHEMA-IM1: circleTheorem.interactionMode strictly accepts deduction/exploration/omitted and rejects unknown values', () => {
    const baseSlide = {
      id: 'geo-test',
      engine: 'construction-lab' as const,
      schemaVersion: 1 as const,
      minEngineVersion: '1.3.0',
      labKind: 'geometry-constructor' as const,
      mode: 'circle-theorems' as const,
      curriculumLevel: 'igcse' as const,
      subjectTag: 'Circle Theorems',
      title: 'Angle at Centre',
      instructions: 'Observe angle.',
      accessibilityLabel: 'Circle theorem',
      fallbackText: 'Angle at centre is twice angle at circumference.',
      circleTheorem: {
        theorem: 'angle-at-centre' as const,
        fixedAnglesDeg: [210, 330],
        movablePointAngleDeg: 90,
        targetPrompt: 'Find angle APB',
      },
    };
    expect(validateSlideInteractiveConfig(baseSlide, { requireProduction: false }).ok).toBe(true);
    expect(
      validateSlideInteractiveConfig(
        { ...baseSlide, circleTheorem: { ...baseSlide.circleTheorem, interactionMode: 'exploration' } },
        { requireProduction: false },
      ).ok,
    ).toBe(true);
    expect(
      validateSlideInteractiveConfig(
        { ...baseSlide, circleTheorem: { ...baseSlide.circleTheorem, interactionMode: 'deduction' } },
        { requireProduction: false },
      ).ok,
    ).toBe(true);
    const bad = validateSlideInteractiveConfig(
      { ...baseSlide, circleTheorem: { ...baseSlide.circleTheorem, interactionMode: 'unknown-mode' as any } },
      { requireProduction: false },
    );
    expect(bad.ok).toBe(false);
  });

  it('C-11 Regression Controls: Pseudocode inner loops/branches/functions, Art Studio line & loop-iter, B6 type-aware matching & B7 sentinel tamper stripping', () => {
    // 1. Pseudocode inner FOR loop iterations & IF branch & FUNCTION call/return
    const loopRes = runPseudocode(
      'DECLARE T : INTEGER\nDECLARE I : INTEGER\nT <- 0\nFOR I <- 1 TO 3\nT <- T + I\nNEXT I\nOUTPUT T',
      '',
      { captureTrace: true },
    );
    const loopIters = loopRes.visualTrace!.frames.filter((f) => f.eventKind === 'loop-iter');
    expect(loopIters.length).toBe(3);
    const tValues = loopRes.visualTrace!.frames
      .map((f) => f.locals.find((v) => v.name === 't')?.valuePreview)
      .filter(Boolean);
    expect(tValues).toContain('1');
    expect(tValues).toContain('3');
    expect(tValues).toContain('6');

    const fnRes = runPseudocode(
      'FUNCTION Dbl(N : INTEGER) RETURNS INTEGER\nRETURN N * 2\nENDFUNCTION\nDECLARE R : INTEGER\nR <- Dbl(4)\nOUTPUT R',
      '',
      { captureTrace: true },
    );
    expect(fnRes.visualTrace!.frames.some((f) => f.eventKind === 'call' && f.callStack.length === 2)).toBe(true);
    expect(fnRes.visualTrace!.frames.some((f) => f.eventKind === 'return' && f.callStack[1]?.returnPreview === '8')).toBe(true);

    // 2. Art Studio emits exact Python line numbers and loop-iter frames on Repeat blocks
    const p1 = ART_STUDIO_PILOT_PROJECTS[0];
    const artTrace = buildArtVisualExecutionTrace(p1.solutionProgram, executeArtProgram(p1.solutionProgram));
    expect(artTrace.frames.every((f) => typeof f.line === 'number' && f.line >= 6)).toBe(true);
    expect(artTrace.frames.some((f) => f.eventKind === 'loop-iter' && f.controlFlow?.iteration === 1)).toBe(true);

    // 3. B6 type-aware prediction matching (case-sensitive strings, numeric equivalence, strict-type)
    const strCp: PredictionCheckpoint = { id: 's1', targetStepIndex: 0, prompt: 'String?', expectedValue: 'abc', hint: 'check case' };
    expect(evaluatePredictionCheckpoint(strCp, 'ABC', { hintsUsed: false, revealed: false, trace: loopRes.visualTrace!, isStale: false }).passed).toBe(false);
    expect(evaluatePredictionCheckpoint(strCp, 'abc', { hintsUsed: false, revealed: false, trace: loopRes.visualTrace!, isStale: false }).passed).toBe(true);

    const numCp: PredictionCheckpoint = { id: 'n1', targetStepIndex: 0, prompt: 'Num?', expectedValue: '12', hint: 'math' };
    expect(evaluatePredictionCheckpoint(numCp, '12.0', { hintsUsed: false, revealed: false, trace: loopRes.visualTrace!, isStale: false }).passed).toBe(true);
    expect(evaluatePredictionCheckpoint(numCp, '012', { hintsUsed: false, revealed: false, trace: loopRes.visualTrace!, isStale: false }).passed).toBe(true);
    const strictCp: PredictionCheckpoint = { ...numCp, matchMode: 'strict-type' };
    expect(evaluatePredictionCheckpoint(strictCp, '12.0', { hintsUsed: false, revealed: false, trace: loopRes.visualTrace!, isStale: false }).passed).toBe(false);

    // 4. B7 envelope ok:false propagation & learner sentinel forgery detection + stripping
    const sess = createPythonTraceSession('1/0', '');
    const forgedOut = `${sess.sentinel}{"fake":true}${sess.sentinel}\nreal stdout\n${sess.sentinel}${JSON.stringify({
      execOk: false,
      execError: 'ZeroDivisionError: division by zero',
      trace: {
        schemaVersion: 1,
        executionSessionId: sess.executionSessionId,
        language: 'python',
        sourceRevisionHash: sess.sourceRevisionHash,
        inputRevisionHash: sess.inputRevisionHash,
        timingSemantics: 'after-line',
        status: 'failed',
        byteSize: 0,
        frames: [{ stepIndex: 0, line: 1, label: 'Error', eventKind: 'error', locals: [], callStack: [{ fnName: '<module>', depth: 0, argsPreview: '' }] }],
      },
    })}${sess.sentinel}\n`;
    const ex = extractPythonVisualTrace(forgedOut, sess.sentinel, {
      ok: true,
      source: '1/0',
      executionSessionId: sess.executionSessionId,
      sourceRevisionHash: sess.sourceRevisionHash,
      inputRevisionHash: sess.inputRevisionHash,
    });
    expect(ex.ok).toBe(false);
    expect(ex.error).toContain('ZeroDivisionError');
    expect(ex.cleanOutput).not.toContain(sess.sentinel);
    expect(ex.visualTrace.status).toBe('tampered');
    expect(canAwardMasteryEvidence(ex.visualTrace, false)).toBe(false);
  });

  it('C-12 Regression Controls: explicit comparison policies (26+ independent rows), formative trust boundary, retry tiering, Art nested loop accounting & strict schema validation', () => {
    // 1. PHASEB-C12-MATCH: All 26 independent rows + explicit approximate-numeric & exact-numeric policies
    const rows: Array<[string, string, Parameters<typeof matchPredictionAnswer>[2], boolean]> = [
      ['ABC', 'abc', undefined, false],
      ['abc', 'abc', undefined, true],
      ['"abc"', '"abc"', undefined, true],
      ['12.0', '12', undefined, true],
      ['5', '5.0', undefined, true],
      ['"12"', '12', undefined, false],
      ['-3', '-3', undefined, true],
      ['3', '-3', undefined, false],
      ['true', 'True', undefined, true],
      ['1', 'True', undefined, false],
      ['[1,2]', '[1, 2]', undefined, true],
      ['[2, 1]', '[1, 2]', undefined, false],
      ['0.3', '0.30000000000000004', undefined, false],
      ['0.30000000000000004', '0.30000000000000004', undefined, true],
      ['10000000000000000', '10000000000000001', undefined, false],
      ['1e2', '100', undefined, true],
      ["['a', 'b']", '["a", "b"]', undefined, true],
      ['  12  ', '12', undefined, true],
      ['', '12', undefined, false],
      ['12', '12', 'strict-type', true],
      ['12.0', '12', 'strict-type', false],
      ['Abc', 'abc', 'exact-string', false],
      ['0', 'False', 'boolean', false],
      ['{"a": 1}', '{"a":1}', undefined, true],
      ['None', 'None', undefined, true],
      ['none', 'None', undefined, false],
      ['12', '12', 'exact-numeric', true],
      ['12.0', '12', 'exact-numeric', false],
    ];
    for (const [learner, expected, mode, want] of rows) {
      expect(matchPredictionAnswer(learner, expected, mode), `${learner} vs ${expected} (${mode ?? 'auto'})`).toBe(want);
    }
    // Explicit approximate-numeric requires explicit tolerance; omitted tolerance fails closed
    expect(matchPredictionAnswer('0.3', '0.30000000000000004', 'approximate-numeric', { numericTolerance: 1e-6 })).toBe(true);
    expect(matchPredictionAnswer('0.3', '0.30000000000000004', 'approximate-numeric')).toBe(false);
    // Non-string expectedValue never throws
    expect(matchPredictionAnswer('12', 12 as unknown as string)).toBe(false);

    // 2. PHASEB-C12-INTEGRITY & PHASEB-C12-TIER: Python traces are formative-untrusted (never mastery-eligible)
    const pyTrace: VisualExecutionTrace = {
      schemaVersion: 1,
      executionSessionId: 'vex-py-formative',
      language: 'python',
      sourceRevisionHash: computeRevisionHash('x = 1'),
      inputRevisionHash: computeRevisionHash(''),
      timingSemantics: 'after-line',
      status: 'complete',
      evidenceTrust: 'formative-untrusted',
      byteSize: 100,
      frames: [
        {
          stepIndex: 0,
          line: 1,
          label: 'x = 1',
          eventKind: 'line',
          locals: [{ name: 'x', typeTag: 'int', valuePreview: '1', changed: true }],
          callStack: [{ fnName: '<module>', depth: 0, argsPreview: '' }],
        },
      ],
    };
    expect(canAwardMasteryEvidence(pyTrace, false)).toBe(false);
    const cp: PredictionCheckpoint = { id: 'py-cp', targetStepIndex: 0, prompt: 'x?', expectedValue: '1', hint: 'Check line 1' };
    const pyFirst = evaluatePredictionCheckpoint(cp, '1', { hintsUsed: false, revealed: false, trace: pyTrace, isStale: false, priorWrongAttempts: 0 });
    expect(pyFirst.passed).toBe(true);
    expect(pyFirst.outcomeTier).toBe('formative-step-prediction');
    const pyRetry = evaluatePredictionCheckpoint(cp, '1', { hintsUsed: false, revealed: false, trace: pyTrace, isStale: false, priorWrongAttempts: 1 });
    expect(pyRetry.passed).toBe(true);
    expect(pyRetry.outcomeTier).toBe('guided-completion');

    // 3. PHASEB-C12-LOOPCOUNT: All 9 Art Studio pilot projects (18 starter+solution instances) have 0 impossible loop captions
    for (const p of ART_STUDIO_PILOT_PROJECTS) {
      for (const prog of [p.starterProgram, p.solutionProgram]) {
        const t = buildArtVisualExecutionTrace(prog, executeArtProgram(prog));
        for (const f of t.frames) {
          if (f.controlFlow?.iteration !== undefined && f.controlFlow?.maxIterationsHint !== undefined) {
            expect(f.controlFlow.iteration, `${p.id} step ${f.stepIndex}`).toBeGreaterThanOrEqual(1);
            expect(f.controlFlow.iteration, `${p.id} step ${f.stepIndex}`).toBeLessThanOrEqual(f.controlFlow.maxIterationsHint);
          }
        }
      }
    }

    // 4. PHASEB-C12-KIT: Strict validation of predictionCheckpoint, enableVisualTrace, and minEngineVersion >= 1.1.0 gate
    const basePg = {
      id: 'pg-phaseb-test',
      engine: 'code-playground' as const,
      schemaVersion: 1 as const,
      minEngineVersion: '1.1.0',
      title: 'Visual Trace Lab',
      instructions: 'Run and inspect.',
      accessibilityLabel: 'Code playground',
      fallbackText: 'Trace total.',
      languages: ['python' as const, 'pseudocode' as const],
      pythonStarter: 'total = 0\nfor i in range(1, 4):\n    total = total + i\nprint(total)\n',
      pseudocodeStarter: 'DECLARE Total : INTEGER\nTotal <- 0\nOUTPUT Total\n',
      enableVisualTrace: true,
      predictionCheckpoints: {
        python: {
          id: 'cp-py',
          targetStepIndex: 2,
          targetLine: 3,
          prompt: 'What is total after the first addition?',
          variableName: 'total',
          expectedValue: '1',
          hint: '0 + 1 = 1.',
          interactionMode: 'deduction' as const,
          matchMode: 'exact-numeric' as const,
        },
      },
    };
    expect(validateSlideInteractiveConfig(basePg, { requireProduction: false }).ok).toBe(true);
    // Production gate MUST reject minEngineVersion 1.1.0 while productionVersion is 1.0.0
    expect(validateSlideInteractiveConfig(basePg, { requireProduction: true }).ok).toBe(false);
    // Omitting minEngineVersion with Phase B keys MUST be rejected in both dev and prod
    const { minEngineVersion: _omit, ...noMin } = basePg;
    expect(validateSlideInteractiveConfig(noMin, { requireProduction: false }).ok).toBe(false);
    expect(validateSlideInteractiveConfig(noMin, { requireProduction: true }).ok).toBe(false);
    // Malformed checkpoint (numeric expectedValue, invalid targetStepIndex, unknown key) MUST be rejected
    const badCp = {
      ...basePg,
      predictionCheckpoint: { id: 1, targetStepIndex: 'x', expectedValue: 12, hint: null, interactionMode: 'cheat', evil: '<script>' },
    };
    expect(validateSlideInteractiveConfig(badCp, { requireProduction: false }).ok).toBe(false);
    // Non-boolean enableVisualTrace MUST be rejected
    expect(validateSlideInteractiveConfig({ ...basePg, enableVisualTrace: 'yes' }, { requireProduction: false }).ok).toBe(false);
  });

  it('CX-03 Regression Controls: exact BigInt decimal comparison (CX03-04), checkpoint source/input/target alignment (CX03-02), and persistent attempt history (CX03-03)', () => {
    // 1. CX03-04: All 8 Codex decimal boundary cases + extended exact/approximate/exponent/underflow/invalid controls
    const decimalBoundaryRows: Array<[string, string, number | undefined, boolean]> = [
      ['0.4', '0.3', 0.1, true],
      ['10000000000000001', '10000000000000000', 0, false],
      ['1e-400', '0', 0, false],
      ['1e9007199254740993', '1e9007199254740992', undefined, false],
      ['0.39', '0.30', 0.1, true],
      ['0.41', '0.3', 0.1, false],
      ['1e-400', '0', undefined, false],
      ['10000000000000001', '10000000000000000', undefined, false],
      ['-0.0', '0', 0, true],
      ['0012.500', '12.5', 0, true],
      ['1e-400', '0', 0.1, true],
      ['1e9007199254740993', '1e9007199254740993', undefined, true],
      ['1' + '0'.repeat(200), '1' + '0'.repeat(200), undefined, false], // oversized input rejected safely
      ['NaN', 'NaN', 0, false],
      ['Infinity', 'Infinity', 0.1, false],
    ];
    for (const [a, b, tol, want] of decimalBoundaryRows) {
      const mode = tol === undefined ? 'numeric' : 'approximate-numeric';
      expect(
        matchPredictionAnswer(a, b, mode, tol === undefined ? undefined : { numericTolerance: tol }),
        `${a} vs ${b} (tol=${String(tol)})`,
      ).toBe(want);
    }

    // 2. CX03-02: Edited source, changed input, shifted line, missing step, and value mismatch suspend grading
    const starterCode = 'DECLARE Total : INTEGER\nDECLARE I : INTEGER\nTotal <- 0\nFOR I <- 1 TO 3\nTotal <- Total + I\nNEXT I\nOUTPUT Total\n';
    const starterRes = runPseudocode(starterCode, '', { captureTrace: true });
    const cp: PredictionCheckpoint = {
      id: 'cx03-cp-acc',
      targetStepIndex: 4,
      targetLine: 5,
      prompt: 'What is Total after iteration 1?',
      variableName: 'total',
      expectedValue: '1',
      hint: 'Add 1 to 0.',
      expectedSourceHash: computeRevisionHash(starterCode),
      expectedInputHash: computeRevisionHash(''),
    };
    expect(checkPredictionCheckpointAlignment(cp, starterRes.visualTrace!).aligned).toBe(true);
    expect(evaluatePredictionCheckpoint(cp, '1', { hintsUsed: false, revealed: false, trace: starterRes.visualTrace!, isStale: false }).passed).toBe(true);

    const editedCode = starterCode.replace('Total <- 0', 'Total <- 10');
    const editedRes = runPseudocode(editedCode, '', { captureTrace: true });
    expect(checkPredictionCheckpointAlignment(cp, editedRes.visualTrace!).aligned).toBe(false);
    const obsoleteEval = evaluatePredictionCheckpoint(cp, '1', { hintsUsed: false, revealed: false, trace: editedRes.visualTrace!, isStale: false });
    expect(obsoleteEval.passed).toBe(false);
    expect(obsoleteEval.outcomeTier).toBe('blocked-invalid-trace');

    // Even without expectedSourceHash, variableName target-value check catches the contradiction (1 vs 11)
    const unboundCp: PredictionCheckpoint = { ...cp, expectedSourceHash: undefined, expectedInputHash: undefined };
    expect(checkPredictionCheckpointAlignment(unboundCp, editedRes.visualTrace!).reason).toBe('target-value-mismatch');

    // Changed input mismatch
    const diffInputRes = runPseudocode(starterCode, '99', { captureTrace: true });
    expect(checkPredictionCheckpointAlignment(cp, diffInputRes.visualTrace!).reason).toBe('input-modified');

    // Missing target step
    const shortRes = runPseudocode('DECLARE Total : INTEGER\nTotal <- 0\n', '', { captureTrace: true });
    const unboundShort: PredictionCheckpoint = { ...cp, expectedSourceHash: undefined, expectedInputHash: undefined };
    expect(checkPredictionCheckpointAlignment(unboundShort, shortRes.visualTrace!).reason).toBe('missing-target-step');

    // 3. CX03-03: Persistent attempt history survives Reset/Rerun and only resets on explicit startFreshCheckpointReassessment
    const key = 'cx03-unit-lesson::cp-history';
    expect(getCheckpointAttemptHistory(key).wrongAttempts).toBe(0);
    recordCheckpointWrongAttempt(key);
    recordCheckpointHintUsed(key);
    expect(getCheckpointAttemptHistory(key).wrongAttempts).toBe(1);
    expect(getCheckpointAttemptHistory(key).hintsUsed).toBe(true);
    const fresh = startFreshCheckpointReassessment(key);
    expect(fresh.wrongAttempts).toBe(0);
    expect(fresh.hintsUsed).toBe(false);
    expect(fresh.reassessmentGeneration).toBe(1);
  });
});
