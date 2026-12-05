/**
 * Pure helpers for the Game Zone offline trivia generator (P2A-020).
 *
 * Defects fixed (measured on a065368 with 200,000 generated quizzes per category, see
 * docs/audit/2026-12-05/evidence/trivia-probe.a065368.output.txt):
 *  - `sort(() => Math.random() - 0.5)` is not a uniform shuffle (the correct answer landed in the first or last slot
 *    about two thirds of the time);
 *  - de-duplicating distractors with a Set silently produced questions with only 2-3 options.
 */

export type Rng = () => number;

/** Unbiased Fisher-Yates shuffle (returns a new array). `rng` must return values in [0, 1). */
export function fisherYatesShuffle<T>(items: readonly T[], rng: Rng = Math.random): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rng() * (i + 1)));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Returns exactly `count` distinct options that always include `correct` exactly once.
 * Distractors are taken in order from `candidates`, then `fillers`; any candidate equal to `correct` or already used
 * is skipped. Throws if not enough distinct values exist, so a generator bug fails loudly in tests instead of
 * showing a learner a 3-option question.
 */
export function buildDistinctOptions(
  correct: string,
  candidates: readonly string[],
  fillers: readonly string[] = [],
  count = 4,
  rng: Rng = Math.random,
): string[] {
  const seen = new Set<string>([correct]);
  const picked: string[] = [correct];
  for (const c of [...candidates, ...fillers]) {
    if (picked.length >= count) break;
    if (seen.has(c)) continue;
    seen.add(c);
    picked.push(c);
  }
  if (picked.length < count) {
    throw new Error(`Cannot build ${count} distinct options for "${correct}".`);
  }
  return fisherYatesShuffle(picked, rng);
}
