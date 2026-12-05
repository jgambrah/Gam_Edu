import { describe, expect, it } from 'vitest';
import { runPseudocode } from '@/lib/pseudocode-runner';
import { CODING_PLATFORM_PILOT_CHALLENGES } from '@/lib/coding-platform/pilot-challenges';
import { outputMatches } from '@/lib/python-runner';

describe('Cambridge 0478/9618 pseudocode library & partial output preservation (P2A-026)', () => {
  it('supports LEFT, RIGHT, and MID string library routines', () => {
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

  it('preserves partial output emitted before a runtime error', () => {
    const res = runPseudocode('OUTPUT "before"\nOUTPUT 1 / 0');
    expect(res.ok).toBe(false);
    expect(res.output).toEqual(['before']);
    expect(res.error).toMatch(/division by zero/i);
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
});
