import { describe, expect, it } from 'vitest';
import { formatFriendlyCodingError } from './execution-contract';
import { CODING_PLATFORM_PILOT_CHALLENGES } from './pilot-challenges';

describe('Shared Coding Platform execution contract & pilot challenges (Step 5H)', () => {
  it('translates common Python & sandbox errors into student-friendly diagnostics', () => {
    const syn = formatFriendlyCodingError('SyntaxError: invalid syntax (line 3)');
    expect(syn?.category).toBe('syntax');
    expect(syn?.line).toBe(3);
    expect(syn?.fixHint).toMatch(/colon|quote|bracket/i);

    const ind = formatFriendlyCodingError('IndentationError: expected an indented block (line 2)');
    expect(ind?.category).toBe('indentation');
    expect(ind?.line).toBe(2);

    const name = formatFriendlyCodingError("NameError: name 'totl' is not defined (line 4)");
    expect(name?.category).toBe('name');
    expect(name?.headline).toContain("'totl'");

    const zdiv = formatFriendlyCodingError('ZeroDivisionError: division by zero (line 5)');
    expect(zdiv?.category).toBe('math');

    const eof = formatFriendlyCodingError('EOFError: EOF when reading a line (line 1)');
    expect(eof?.category).toBe('input');

    const stop = formatFriendlyCodingError('Program stopped by user.');
    expect(stop?.headline).toBe('Program stopped');

    const timeout = formatFriendlyCodingError('Your program ran for too long and was stopped.');
    expect(timeout?.category).toBe('timeout');

    expect(formatFriendlyCodingError('')).toBeNull();
  });

  it('includes differentiated Primary, JHS, and Advanced original coding challenges with tests', () => {
    expect(CODING_PLATFORM_PILOT_CHALLENGES).toHaveLength(3);
    const tiers = new Set(CODING_PLATFORM_PILOT_CHALLENGES.map((c) => c.tier));
    expect(tiers).toEqual(new Set(['primary', 'jhs', 'advanced']));

    for (const ch of CODING_PLATFORM_PILOT_CHALLENGES) {
      expect(ch.understand.length).toBeGreaterThan(10);
      expect(ch.predictPrompt.length).toBeGreaterThan(10);
      expect(ch.publicTests.length).toBeGreaterThanOrEqual(2);
      expect(ch.pythonStarter.length).toBeGreaterThan(10);
      expect(ch.pythonSolution.length).toBeGreaterThan(10);
      expect(ch.pseudocodeStarter.length).toBeGreaterThan(10);
    }
  });
});
