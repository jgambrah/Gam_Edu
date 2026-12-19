# P2A-020 — wiring patch for `src/app/dashboard/game-zone/page.tsx` (NOT applied by the auditor)

The auditor delivered `src/lib/game-zone/offline-trivia-helpers.ts` and its 5 passing tests (`fisherYatesShuffle`, `buildDistinctOptions`). `page.tsx` is Gemini-owned and was not edited. Gemini should apply the following in R4, then the auditor (or ChatGPT) re-runs `evidence/trivia-probe.ts` against the new generator.

1. `import { fisherYatesShuffle, buildDistinctOptions } from '@/lib/game-zone/offline-trivia-helpers';`
2. Replace the local `shuffle` (`[...array].sort(() => Math.random() - 0.5)`) with `fisherYatesShuffle`.
3. Python Q1 (string index): `options: buildDistinctOptions(correctChar, [incorrect1, incorrect2, 'Error'], ['None', '0', '1'])`.
4. Python Q2 (`//` and `%`): `buildDistinctOptions(ans.toString(), [floatAns, modAns.toString(), (xVal + yVal).toString()], ['0','1','2','3'])` (and the equivalent for the `%` branch; e.g. 10 % 4 and 10 // 4 are both 2, which collapsed the old list to 3 options).
5. Python Q4: replace the `Set` plus `slice` with `buildDistinctOptions(ans4.toString(), incorrectOps.map(String), ['1','2','3'])`.
6. Math Riddles Q1 (discount): build the options with `buildDistinctOptions` (a 50% discount on 100 made `$50` appear twice, and 25% on 100 gave a distractor equal to the answer); use cedis (GH₵) rather than `$` for a Ghanaian school.
7. Acceptance test: `trivia-probe.ts` must report `fewerThan4Distinct: 0` for every category over 200,000 quizzes and a roughly uniform answer position (about 25% per slot).
