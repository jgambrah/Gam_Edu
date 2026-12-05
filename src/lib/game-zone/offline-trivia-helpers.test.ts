import { describe, it, expect } from 'vitest';
import { buildDistinctOptions, fisherYatesShuffle } from './offline-trivia-helpers';

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

describe('fisherYatesShuffle (P2A-020)', () => {
  it('is a permutation and does not mutate the input', () => {
    const src = [1, 2, 3, 4];
    const out = fisherYatesShuffle(src, lcg(1));
    expect([...out].sort()).toEqual([1, 2, 3, 4]);
    expect(src).toEqual([1, 2, 3, 4]);
  });

  it('places each item in each slot roughly uniformly (chi-square-style bound)', () => {
    const rng = lcg(42);
    const N = 100_000;
    const counts = [0, 0, 0, 0];
    for (let i = 0; i < N; i++) counts[fisherYatesShuffle(['a', 'b', 'c', 'd'], rng).indexOf('a')]++;
    for (const c of counts) expect(Math.abs(c / N - 0.25)).toBeLessThan(0.01);
  });

  it('reaches all 24 permutations of 4 items', () => {
    const rng = lcg(7);
    const seen = new Set<string>();
    for (let i = 0; i < 5000; i++) seen.add(fisherYatesShuffle([1, 2, 3, 4], rng).join(''));
    expect(seen.size).toBe(24);
  });
});

describe('buildDistinctOptions (P2A-020)', () => {
  it('always returns exactly 4 distinct options containing the correct answer once, even with colliding distractors', () => {
    const rng = lcg(3);
    for (let i = 0; i < 2000; i++) {
      const out = buildDistinctOptions('2', ['2', '2', '5', '5'], ['0', '1', '3', '4'], 4, rng);
      expect(out).toHaveLength(4);
      expect(new Set(out).size).toBe(4);
      expect(out.filter((o) => o === '2')).toHaveLength(1);
    }
  });

  it('throws instead of returning fewer than 4 options', () => {
    expect(() => buildDistinctOptions('a', ['a', 'b'], ['b'])).toThrow();
  });
});
