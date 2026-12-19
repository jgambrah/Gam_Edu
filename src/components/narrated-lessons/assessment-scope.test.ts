// C13-01 regression (CX03-03 shared school computers): checkpoint attempt history must be scoped to school + learner.
import { describe, it, expect, beforeEach } from 'vitest';
import { resolveAssessmentScopeKey } from './InlineCodePlayground';
import {
  getCheckpointAttemptHistory,
  recordCheckpointHintUsed,
  recordCheckpointWrongAttempt,
} from '@/lib/coding-platform/visual-execution';

describe('C13-01 assessment history is learner-scoped', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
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
});
