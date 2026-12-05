import { describe, expect, it } from 'vitest';
import { runPseudocode } from '@/lib/pseudocode-runner';
import { CODING_PLATFORM_PILOT_CHALLENGES } from '@/lib/coding-platform/pilot-challenges';
import { outputMatches } from '@/lib/python-runner';

describe('Cambridge 0478 / 9618 pseudocode library & boundary conditions (P2A-026)', () => {
  it('supports LEFT, RIGHT, and MID string library routines (Cambridge 9618 / 0478)', () => {
    const res = runPseudocode(
      [
        'S <- "Computer"',
        'OUTPUT LEFT(S, 3)',
        'OUTPUT RIGHT(S, 3)',
        'OUTPUT MID(S, 2, 3)',
      ].join('\n'),
    );
    expect(res.ok).toBe(true);
    expect(res.output).toEqual(['Com', 'ter', 'omp']);
  });

  it('handles boundary conditions for LEFT, RIGHT, and MID cleanly', () => {
    const res = runPseudocode(
      [
        'S <- "Cat"',
        'OUTPUT LEFT(S, 0)',
        'OUTPUT RIGHT(S, 0)',
        'OUTPUT LEFT(S, 99)',
        'OUTPUT RIGHT(S, 99)',
        'OUTPUT MID(S, 10, 3)',
        'OUTPUT MID(S, 2, 0)',
        'OUTPUT LENGTH("")',
      ].join('\n'),
    );
    expect(res.ok).toBe(true);
    expect(res.output).toEqual(['', '', 'Cat', 'Cat', '', '', '0']);
  });

  it('preserves partial output emitted before a runtime error or step limit', () => {
    const divErr = runPseudocode('OUTPUT "before"\nOUTPUT 1 / 0');
    expect(divErr.ok).toBe(false);
    expect(divErr.output).toEqual(['before']);
    expect(divErr.error).toMatch(/division by zero/i);

    const loopErr = runPseudocode('OUTPUT "started"\nWHILE TRUE DO\n  X <- 1\nENDWHILE');
    expect(loopErr.ok).toBe(false);
    expect(loopErr.output).toEqual(['started']);
    expect(loopErr.error).toMatch(/10,000 steps/i);
  });

  it('P2A-011: all 3 coding pilot pseudocode starters FAIL and reference solutions PASS all public tests', () => {
    for (const pilot of CODING_PLATFORM_PILOT_CHALLENGES) {
      let starterAllPassed = true;
      for (const tc of pilot.publicTests) {
        const sRes = runPseudocode(pilot.pseudocodeStarter, tc.stdin);
        if (!sRes.ok || !outputMatches(sRes.output.join('\n'), tc.expectedStdout)) {
          starterAllPassed = false;
        }
        const solRes = runPseudocode(pilot.pseudocodeSolution, tc.stdin);
        expect(solRes.ok, `${pilot.id} solution failed on ${tc.name}: ${solRes.error}`).toBe(true);
        expect(
          outputMatches(solRes.output.join('\n'), tc.expectedStdout),
          `${pilot.id} solution output "${solRes.output.join('\n')}" != "${tc.expectedStdout}"`,
        ).toBe(true);
      }
      expect(starterAllPassed, `${pilot.id} pseudocode starter must FAIL at least one test`).toBe(false);
    }
  });

  it('P2A-040: supports Cambridge 9618 RAND(x) returning a real in [0, x)', () => {
    const res = runPseudocode('X <- RAND(87)\nOUTPUT X');
    expect(res.ok).toBe(true);
    const val = Number(res.output[0]);
    expect(Number.isFinite(val)).toBe(true);
    expect(val).toBeGreaterThanOrEqual(0);
    expect(val).toBeLessThan(87);

    const bad = runPseudocode('OUTPUT RAND(-5)');
    expect(bad.ok).toBe(false);
    expect(bad.error).toMatch(/non-negative/i);
  });

  it('P2A-035: JHS classifier publicTests reject shifted-threshold and wrong-operator mutants', () => {
    const jhs = CODING_PLATFORM_PILOT_CHALLENGES.find((c) => c.id === 'code-jhs-grade-classifier')!;
    const mutants = [
      {
        name: 'score > 50 (misses exact 50)',
        src: 'DECLARE Score : INTEGER\nINPUT Score\nIF Score >= 80 THEN\n  OUTPUT "Distinction"\nELSE\n  IF Score > 50 THEN\n    OUTPUT "Pass"\n  ELSE\n    OUTPUT "Retry"\n  ENDIF\nENDIF\n',
      },
      {
        name: 'score >= 79 (misclassifies 79)',
        src: 'DECLARE Score : INTEGER\nINPUT Score\nIF Score >= 79 THEN\n  OUTPUT "Distinction"\nELSE\n  IF Score >= 50 THEN\n    OUTPUT "Pass"\n  ELSE\n    OUTPUT "Retry"\n  ENDIF\nENDIF\n',
      },
      {
        name: 'score > 80 (misses exact 80)',
        src: 'DECLARE Score : INTEGER\nINPUT Score\nIF Score > 80 THEN\n  OUTPUT "Distinction"\nELSE\n  IF Score >= 50 THEN\n    OUTPUT "Pass"\n  ELSE\n    OUTPUT "Retry"\n  ENDIF\nENDIF\n',
      },
      {
        name: 'score >= 49 (misclassifies 49)',
        src: 'DECLARE Score : INTEGER\nINPUT Score\nIF Score >= 80 THEN\n  OUTPUT "Distinction"\nELSE\n  IF Score >= 49 THEN\n    OUTPUT "Pass"\n  ELSE\n    OUTPUT "Retry"\n  ENDIF\nENDIF\n',
      },
    ];

    for (const m of mutants) {
      const allPass = jhs.publicTests.every((tc) => {
        const r = runPseudocode(m.src, tc.stdin);
        return r.ok && outputMatches(r.output.join('\n'), tc.expectedStdout);
      });
      expect(allPass, `Mutant "${m.name}" must be REJECTED by JHS publicTests`).toBe(false);
    }
  });
});
