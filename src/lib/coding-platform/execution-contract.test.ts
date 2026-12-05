import { describe, expect, it } from 'vitest';
import { formatFriendlyCodingError } from './execution-contract';
import { CODING_PLATFORM_PILOT_CHALLENGES, toCodePlaygroundConfig } from './pilot-challenges';
import { validateSlideInteractiveConfig } from '@/lib/narrated-lessons/interactive-schema';
import { runPseudocode } from '@/lib/pseudocode-runner';
import { outputMatches } from '@/lib/python-runner';

describe('Shared Coding Platform execution contract & pilot challenges (Step 5H-R1)', () => {
  it('translates common Python & sandbox errors into student-friendly diagnostics', () => {
    const syn = formatFriendlyCodingError('SyntaxError: invalid syntax (line 3)');
    expect(syn?.category).toBe('syntax');
    expect(syn?.line).toBe(3);

    const ind = formatFriendlyCodingError('IndentationError: expected an indented block (line 2)');
    expect(ind?.category).toBe('indentation');

    const name = formatFriendlyCodingError("NameError: name 'totl' is not defined (line 4)");
    expect(name?.category).toBe('name');
    expect(name?.headline).toContain("'totl'");

    expect(formatFriendlyCodingError('ZeroDivisionError: division by zero (line 5)')?.category).toBe('math');
    expect(formatFriendlyCodingError('EOFError: EOF when reading a line (line 1)')?.category).toBe('input');
    expect(formatFriendlyCodingError('Program stopped by user.')?.headline).toBe('Program stopped');
    expect(formatFriendlyCodingError('Python took too long to load packages and was stopped.')?.category).toBe('timeout');
    expect(formatFriendlyCodingError('')).toBeNull();
  });

  it('P2A-011: validates all 3 pilot challenges against code-playground schema and verifies starter fails / solution passes in Pseudocode runner', () => {
    expect(CODING_PLATFORM_PILOT_CHALLENGES).toHaveLength(3);
    const tiers = new Set(CODING_PLATFORM_PILOT_CHALLENGES.map((c) => c.tier));
    expect(tiers).toEqual(new Set(['primary', 'jhs', 'advanced']));

    for (const ch of CODING_PLATFORM_PILOT_CHALLENGES) {
      // 1. Must pass repository schema validator (expectedStdout, minEngineVersion, etc.)
      const cfg = toCodePlaygroundConfig(ch);
      const validation = validateSlideInteractiveConfig(cfg);
      expect(validation.ok, `Schema validation failed for ${ch.id}: ${validation.errors.join('; ')}`).toBe(true);

      // 2. Starter pseudocode MUST FAIL at least one public test
      let starterFailedAtLeastOne = false;
      for (const tc of ch.publicTests) {
        const res = runPseudocode(ch.pseudocodeStarter, tc.stdin);
        if (!res.ok || !outputMatches(res.output.join('\n'), tc.expectedStdout)) {
          starterFailedAtLeastOne = true;
        }
      }
      expect(starterFailedAtLeastOne, `Pseudocode starter for ${ch.id} should fail >= 1 test`).toBe(true);

      // 3. Solution pseudocode MUST PASS 100% of public tests
      for (const tc of ch.publicTests) {
        const res = runPseudocode(ch.pseudocodeSolution, tc.stdin);
        expect(res.ok, `Pseudocode solution errored on ${ch.id}/${tc.name}: ${res.error}`).toBe(true);
        expect(
          outputMatches(res.output.join('\n'), tc.expectedStdout),
          `Pseudocode solution output mismatch on ${ch.id}/${tc.name}: got "${res.output.join('\n')}", expected "${tc.expectedStdout}"`,
        ).toBe(true);
      }
    }
  });
});
