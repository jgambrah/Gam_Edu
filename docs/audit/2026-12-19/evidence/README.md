# C-13 reproducible evidence

All runs used Windows 11, Node 24, Playwright 1.65.1, Pyodide 0.25.1 from the CDN the application uses, Chromium 1255 unless stated. Worktrees were isolated: H-03 at `d33de95c` (then the successor branch on top of it) and a separate scratch merge. A clean `npm ci` from the branch lockfile was used for every number. No emulators, no production data, no secrets, no Java.

## Files

| File | What it is |
|---|---|
| `c13-python-probes.spec.ts` | 15 branch programs with hand-derived outcomes; 15 traced-vs-untraced behaviour programs; 7 error programs plus caught recovery; 3 tamper programs. Copy to `tests/e2e/` and run `npx playwright test tests/e2e/c13-python-probes.spec.ts --project=chromium` with `C13_OUT` set |
| `python-results.json`, `python-results-after-fix.json` | Raw output on `d33de95c` and on the successor. In both, probe `e05` records `pass:false` because my expected line was 9; CPython and the trace both say 8. The spec in this folder was corrected to 8. The raw JSON was not edited |
| `c13-exception-variants.spec.ts`, `exception-variants.json`, `exception-variants-after-fix.json` | Eight exception variants before and after the successor correction |
| `c13-numeric.probe.test.ts`, `numeric-results.json` | 65 decimal cases plus three pathological-input timing cases. Copy to `src/lib/coding-platform/` and run with vitest, `C13_NUM_OUT` set |
| `c13-player.spec.ts`, `player-results.json`, `player-results-after-fix.json` | Real NarratedLessonPlayer driving the Kit v2.11r4 example (copy `v2.11/examples/phase-b-visual-execution-lesson.json` to `public/preview-fixtures/c13-phase-b-example.json`). Run with `-c playwright.engines.config.ts --project=desktop-chromium --workers=1` and `C13_PLAYER_OUT` set |
| `c13-monaco-cdn-probe.cjs`, `monaco-results.json` | Loads the Monaco loader and editor from the CDN URL the application's dependency uses, once open and once blocked |
| `ci-run-164.txt` | Run 50328871112 job and step conclusions from the public GitHub API |

## Limits

- Chromium for every probe. Firefox and WebKit were used only for the inspector layout spec.
- The player runs without a signed-in learner, so history is keyed to the anonymous session scope. The cross-learner fix is covered by unit tests, not by an authenticated browser run.
- The Next.js Python Academy route was not exercised.
- The repository's own `tests/e2e/python-sandbox.spec.ts` was executed by me (13/13 on `d33de95c`, 14/14 on the successor). Its expectations were written by the developer, so I count it as executed developer evidence, not as independent derivation.
