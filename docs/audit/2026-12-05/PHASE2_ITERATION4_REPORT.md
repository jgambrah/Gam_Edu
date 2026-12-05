# Phase II Step 5H — Independent Audit, Iteration 4 (commit f4ad3d72) — INTERIM, material findings

**Audited commit:** `f4ad3d7294e4de032e6d863809c2ed2646a3952d` (pristine `git archive` extract; descendant of 76f7aa94). The local working tree contains **uncommitted edits by Gemini** (python-runner.ts, turtle-engine.ts, ArtCodingStudio.tsx, pilot-projects.ts, arcade-games.tsx, nursery-bloom page, think-tank.ts): these were NOT audited and NOT touched. **Gemini's final R3 acceptance-candidate commit does not yet exist, so nothing here applies to it.** No approval of merge, deployment or promotion is given. No percentage scores are given.

## 1. Register
33 → 35 P2A rows, both CSVs parse, unique IDs, no duplicate rows. P2A-001…030 distribution after escalating P2A-009 to **High** (historical Medium recorded in its evidence): **6 High / 13 Medium / 11 Low**, matching ChatGPT's working figure. New findings P2A-031…035 add 0 High / 2 Medium (032, 034) / 3 Low (031, 033, 035) → all 35: 6 / 15 / 14. Reconciliation with Gemini's own copy is still outstanding (needs their file).
Correction: an earlier status pass failed to match already-quoted rows (P2A-003 carried a stale grader note); it was re-applied and re-verified by listing every row.

## 2. P2A-009 adversarial verification (Chromium 159 and WebKit 27.2; `python-sandbox-adv.mjs`, `python-sandbox-eval.*`)
BLOCKED: original `js.postMessage` forgery (ids 1–60); forged ready/started/crashed/failed/result with guessed tokens; `MessagePort.prototype.postMessage` hooking (the worker captures the intrinsic first); worker `self.postMessage`; a fresh sandbox after reset.
NOT blocked, by design: the `validation` expression runs in the learner's namespace, so a learner object with `__eq__` always true, or patched builtins, yields `passed:true` (V6, V7). `passed` is therefore **formative only**; the source comment says so, and I found no server-side grading path. Nothing authoritative may depend on it.
Residuals: **P2A-033** — the worker is reused, so JS-realm tampering (e.g. `Array.prototype.join`) alters that run's output and made the next run time out after 25 s; an `Object.prototype.sessionToken` setter leaks the session token to learner code (no outbound channel found, so not exploitable here, and it only breaks that run). "Blocked" for tested variants is not a proof of complete security.

## 3. Lifecycle (both browsers)
Queue ownership (A times out, queued B and C succeed), order of four queued runs, general stop clears active and queued, late output of a timed-out run does not leak, stalled package honours `preStartTimeoutMs` and recovers, strict EOF and invented-input flag, namespace isolation between runs: all as expected → P2A-008, 010, 023 (runner level), 029 verified. Not done: bounded WebKit memory and network-restriction re-checks on this commit (done only at 76f7aa9); runPython does not return its run id, so `stopPython(runId)` cannot be used by callers.

## 4. Geometry
Original 47-check oracle: **47/47** at f4ad3d7. Extended probes (P2A-028): rectangle, isosceles-right triangle, irregular hexagon now rejected; remaining 5 BAD rows: 48-gon accepted for the rosette; star via `turnLeft 216`, `turnRight -216` or five `goto` vertices rejected; the six-block hexagon is rejected only by the Repeat **method** objective. Whether feedback separates method from geometry was not verified. Status PARTIALLY_FIXED.

## 5. Coding pilots (three) in the real sandbox
Python solutions 2/2, 3/3, 3/3 and starters fail as intended. **P2A-034:** the pseudocode solutions of the first and third pilot do not run ("Unrecognised pseudocode statement" on the ← glyph). **P2A-035:** the JHS public tests accept the plausible wrong programs `score > 50` and `score >= 79`. (A mutant I first listed as wrong, `range(2, n+1)`, is equivalent and was discarded.)

## 6. Browser / accessibility (Playwright Chromium+WebKit, axe, emulated 360/768/1280 viewports only)
Nursery ArtStudio: canvas now named and focusable, label violation gone; contrast remains (5 nodes); tab-switch artwork preserved; stamp placement and export correct. ArtCodingStudio: unchanged — contrast 4.48/4.49, WebKit scrollable-region-focusable, 53/59 controls under 44 px, **no add-inside-Repeat control (P2A-015 stays open)**, Clear blocks has no confirm. Not done: undo/redo behaviour, off-canvas clipping, authenticated app, physical device, real Safari, screen reader.

## 7. Cambridge pseudocode (P2A-026) — auditor error corrected
I extracted text from the official 0478 syllabi (2023–25 and 2026–28 PDFs, cambridgeinternational.org). They list LENGTH, LCASE, UCASE, **SUBSTRING(id, start, length)**, ROUND, RANDOM(), MOD and DIV (also as functions) and **do not list LEFT/RIGHT/MID**. My earlier claim that SUBSTRING was non-Cambridge was **wrong and is withdrawn**. The f4ad3d7 runner reproduces every official example and keeps partial output before a runtime error. Residual Low: LEFT/RIGHT/MID are accepted although outside the 0478 guide. The guide's assignment arrow is what the runner rejects (P2A-034).

## 8. Game Zone (P2A-019/027) — static analysis only, nothing executed
**P2A-032:** the new "+N XP saved!" toast is untrue for students: `awardActivityXP` swallows failures and the server action refuses self-awards ("must be awarded through a verified activity"). **P2A-031:** per-round ids in Binary Code Breaker make rewards unlimited (arcadeScore is client-writable under `studentAllowedProgressFields`). P2A-019 trivia validation and P2A-020 not yet reviewed against Gemini's uncommitted edits.

## 9. Test suites (extract, vitest 3.2.7)
7 files / 31 tests pass, including svg-sanitizer, architecture-boundaries, python-lifecycle, turtle-engine, pseudocode-oracle. Passing tests are not used as proof of correctness here.

## 10. Content audit (separate)
Inventory started: Logic Lab `CURRICULUM` has **43** entries (count confirmed; fields id, title, task, expectedOutput, hint, availableBlocks). Python Academy 73 not yet counted. No mission has been executed against an oracle yet; no P2C rows exist.

## 11. Not done (honest list)
P2A-007 rules and emulator (Java unavailable), P2A-019/020/021 corrections (deferred to avoid colliding with Gemini's uncommitted work to the same files), LiveGraphWhiteboard review, route network transfer, remote CI, nested-Repeat editing proof beyond the absence of a control, undo/redo, off-canvas clipping, authenticated app, screen reader, physical device, real Safari, the content audit proper, and the 10-criterion assessment. **Verdict: no foundation closure can be certified**; open items include P2A-015, 028, 030, 031, 032, 034, 035 and the assigned corrections.
