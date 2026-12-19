// C13-01, C13-05 & C13-07 regression: durable learner-scoped assessment history + unsupported-range handling.
import { describe, it, expect, beforeEach } from 'vitest';
import { resolveAssessmentScopeKey } from './InlineCodePlayground';
import {
  buildDurableAssessmentKey,
  clearInMemoryCheckpointHistoryCache,
  compareExactDecimalWithinTolerance,
  evaluatePredictionCheckpoint,
  getCheckpointAttemptHistory,
  recordCheckpointHintUsed,
  recordCheckpointWrongAttempt,
  startFreshCheckpointReassessment,
  type VisualExecutionTrace,
} from '@/lib/coding-platform/visual-execution';

describe('C13-01 & C13-05 assessment history is learner-scoped and durable across reload', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    clearInMemoryCheckpointHistoryCache();
  });

  it('two learners on the same lesson/activity/mode get different scope keys; same learner is stable', () => {
    const a = resolveAssessmentScopeKey('L1', 'act', 'python', { userId: 'learnerA', schoolId: 'S1' });
    const a2 = resolveAssessmentScopeKey('L1', 'act', 'python', { userId: 'learnerA', schoolId: 'S1' });
    const b = resolveAssessmentScopeKey('L1', 'act', 'python', { userId: 'learnerB', schoolId: 'S1' });
    const bOtherSchool = resolveAssessmentScopeKey('L1', 'act', 'python', { userId: 'learnerA', schoolId: 'S2' });
    expect(a).toBe(a2);
    expect(a).not.toBe(b);
    expect(a).not.toBe(bOtherSchool);
  });

  it("learner A's wrong attempts and hint exposure never reach learner B; A still sees own history", () => {
    const keyA = `${resolveAssessmentScopeKey('L1', 'act', 'python', { userId: 'A', schoolId: 'S1' })}::cp1`;
    const keyB = `${resolveAssessmentScopeKey('L1', 'act', 'python', { userId: 'B', schoolId: 'S1' })}::cp1`;
    recordCheckpointWrongAttempt(keyA);
    recordCheckpointWrongAttempt(keyA);
    recordCheckpointHintUsed(keyA);
    expect(getCheckpointAttemptHistory(keyB)).toMatchObject({ wrongAttempts: 0, hintsUsed: false });
    expect(getCheckpointAttemptHistory(keyA)).toMatchObject({ wrongAttempts: 2, hintsUsed: true });
  });

  it('follows the signed-in learner cached in sessionStorage (account switch in one tab) and logout (anonymous) is separate', () => {
    window.sessionStorage.setItem('gam_cached_uid', 'uidA');
    const asA = resolveAssessmentScopeKey('L1', 'act', 'pseudocode');
    window.sessionStorage.setItem('gam_cached_uid', 'uidB');
    const asB = resolveAssessmentScopeKey('L1', 'act', 'pseudocode');
    window.sessionStorage.removeItem('gam_cached_uid');
    const anon = resolveAssessmentScopeKey('L1', 'act', 'pseudocode');
    expect(new Set([asA, asB, anon]).size).toBe(3);
  });

  it('persists authenticated learner history across simulated page reload (localStorage) without storing PII', () => {
    const key = buildDurableAssessmentKey({
      schoolId: 'S1',
      learnerId: 'uid_learner_1',
      lessonId: 'L1',
      activityId: 'act1',
      runtime: 'pseudocode',
      checkpointId: 'cp1',
      questionVersion: 'v1',
      opportunityId: 'initial',
    });
    recordCheckpointWrongAttempt(key);
    recordCheckpointHintUsed(key);

    // Simulate full browser reload by wiping the in-memory Map
    clearInMemoryCheckpointHistoryCache();

    const reloaded = getCheckpointAttemptHistory(key);
    expect(reloaded).toMatchObject({
      wrongAttempts: 1,
      hintsUsed: true,
      trustLevel: 'client-formative-cache',
    });

    // Distinct authorized reassessment opportunity starts fresh without erasing initial opportunity
    const opp2 = buildDurableAssessmentKey({
      schoolId: 'S1',
      learnerId: 'uid_learner_1',
      lessonId: 'L1',
      activityId: 'act1',
      runtime: 'pseudocode',
      checkpointId: 'cp1',
      questionVersion: 'v1',
      opportunityId: 'reassessment-2',
    });
    expect(getCheckpointAttemptHistory(opp2)).toMatchObject({ wrongAttempts: 0, hintsUsed: false });
    expect(getCheckpointAttemptHistory(key)).toMatchObject({ wrongAttempts: 1, hintsUsed: true });

    // Explicit reassessment helper increments generation cleanly
    const fresh = startFreshCheckpointReassessment(opp2);
    expect(fresh.reassessmentGeneration).toBe(1);
    expect(fresh.wrongAttempts).toBe(0);
  });

  it('C13-07: classifies >500-decade approximate comparisons as unsupported-range instead of wrong', () => {
    expect(compareExactDecimalWithinTolerance('1e-600', '0.5', 1)).toBe('unsupported-range');

    const trace: VisualExecutionTrace = {
      schemaVersion: 1,
      executionSessionId: 'vex-test-1',
      language: 'pseudocode',
      sourceRevisionHash: 'h1',
      inputRevisionHash: 'h2',
      timingSemantics: 'after-line',
      status: 'complete',
      evidenceTrust: 'host-deterministic',
      byteSize: 100,
      frames: [
        {
          stepIndex: 0,
          line: 1,
          label: 'Assign x',
          eventKind: 'assign',
          locals: [{ name: 'x', typeName: 'float', valuePreview: '0.5', changed: true }],
          callStack: [{ fnName: '<module>', depth: 0, argsPreview: '' }],
        },
      ],
    };

    const res = evaluatePredictionCheckpoint(
      {
        id: 'cp-extreme',
        targetStepIndex: 0,
        prompt: 'Predict x',
        variableName: 'x',
        expectedValue: '0.5',
        hint: 'Check magnitude',
        matchMode: 'approximate-numeric',
        numericTolerance: 1,
      },
      '1e-600',
      { hintsUsed: false, revealed: false, trace, isStale: false },
    );

    expect(res.passed).toBe(false);
    expect(res.outcomeTier).toBe('unsupported-range');
    expect(res.outcomeLabel).toContain('Unsupported Numerical Range');
  });

  it('Section 7: returns authored misconception-specific feedback without leaking expectedValue', () => {
    const trace: VisualExecutionTrace = {
      schemaVersion: 1,
      executionSessionId: 'vex-test-2',
      language: 'pseudocode',
      sourceRevisionHash: 'h1',
      inputRevisionHash: 'h2',
      timingSemantics: 'after-line',
      status: 'complete',
      evidenceTrust: 'host-deterministic',
      byteSize: 100,
      frames: [
        {
          stepIndex: 0,
          line: 1,
          label: 'Update total',
          eventKind: 'assign',
          locals: [{ name: 'total', typeName: 'int', valuePreview: '15', changed: true }],
          callStack: [{ fnName: '<module>', depth: 0, argsPreview: '' }],
        },
      ],
    };

    const res = evaluatePredictionCheckpoint(
      {
        id: 'cp-canteen',
        targetStepIndex: 0,
        prompt: 'What is total after adding the second snack?',
        variableName: 'total',
        expectedValue: '15',
        hint: 'Add the previous total to the new price.',
        misconceptions: [
          {
            wrongValue: '8',
            feedback: 'It looks like you replaced total with the new item price instead of adding to the running total.',
          },
        ],
      },
      '8',
      { hintsUsed: false, revealed: false, trace, isStale: false },
    );

    expect(res.passed).toBe(false);
    expect(res.outcomeTier).toBe('needs-work');
    expect(res.feedback).toContain('replaced total with the new item price');
    expect(res.feedback).not.toContain('15');
  });
});
