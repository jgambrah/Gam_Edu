# Phase II Step 5H — Independent Audit, Iteration 3 (interim)

**Commit audited:** `76f7aa9471e767ed8b11b3f0c2a6f4317fe92f30` (pristine `git archive` extract; parent `eec685b`). The live working tree was not used for any result below.
**Auditor:** Claude (Independent Auditor / Corrective Engineer). **No approval of merge, deployment or production promotion is given or implied.** No percentage scores are given: none is supportable from this evidence.

## 1. Evidence index (all under `docs/audit/2026-12-05/evidence/`)
| File | What it shows |
|---|---|
| `art-oracle-suite.76f7aa9.output.txt` | original 47-check suite: 46 pass, 1 fail (Triangle) |
| `art-hang-probe` run | 360^4 empty Repeat: returns `ok=false` in 3 ms |
| `art-oracle-suite-2.76f7aa9.output.txt` | extended grader/engine probes: 33 grader rows (5 false-accept, 4 false-reject), 10 engine rows all OK |
| `python-sandbox.76f7aa9.{chromium,webkit}.output.txt` | sandbox tests T1–T10 incl. forgery, stop, stall, memory |
| `art-studio.76f7aa9.{chromium,webkit}.output.txt` | Art Studio D1–D6, axe (1280/768/360), target sizes, keyboard, perf |
| `nursery-art.76f7aa9.{chromium,webkit}.output.txt` | Nursery Bloom ArtStudio N1–N4 |

Method notes: the first run of the extended suite contained five *auditor* probe errors (repeat counts above the 360 limit, wrong expectation for 20^4 = 160,000 iterations vs a 20,000 cap, goto 5,000 inside the ±10,000 limit). They were corrected and re-run; only the corrected output is kept. The browser harnesses are esbuild-bundled real components in Chromium 159 and WebKit 27.2 (Playwright), not the authenticated app. The Nursery harness had to be rebuilt because the component now uses `RotateCcw`.

## 2. Key results
* **P2A-001 fixed, verified** (empty/nested Repeat budget; 20x10x10 allowed, 20^4 and 360^4 rejected, 2,000-step cap honoured at 20x100 / rejected at 10x201).
* **P2A-002 / P2A-003 fixed, verified**: starters fail, six projects load as "In Progress", clamp removed, logical coordinates reach 1200 and are limited to ±10,000. Numerical precision: 360 x 0.004 px steps accumulate to 1.44 px and a 100-gon closes to 0.
* **P2A-009 NOT fixed; exploit reproduced at 76f7aa9** in Chromium and WebKit: learner code posting `{type:'result', id:N, ok:true, passed:true, output:'FORGED'}` receives `passed:true` with `validation:'False'`. The runner diff (+23/−2) adds only the pre-start watchdog and `stoppedByUser`; there is still no per-run secret. **Proposed escalation: Medium → High** (assessment integrity, future XP). Historical severity left unchanged until ChatGPT/owner decide.
* **P2A-008 fixed** (stalled package download resolves after ~30 s with a clear message; the 30 s default is not shortened by `timeoutMs`). **P2A-010 fixed** (stop mid-run, during load, double stop, recovery in both browsers).
* **P2A-005 fixed, verified**: Nursery artwork survives tab switches in both browsers. **P2A-014 fixed** (negative input works). **P2A-017 fixed** (text status). **P2A-015 still open**.
* **New P2A-028 (Medium):** grader accepts a 120x95 and 200x100 rectangle for the square, a right-isosceles triangle, an equilateral-but-irregular hexagon (turns 40/80) and a 48-gon for the rosette; it rejects a valid star written with `turnLeft 216` / `turnRight -216` and a star built from five `goto` vertices, and rejects a hexagon of six explicit blocks only because Repeat is a hard check. Closure/area/net-turn checks therefore still permit incorrect shapes.
* **New P2A-029 (Low):** a timeout in one concurrent run returns "Stopped." to an unrelated concurrent run.
* **New P2A-030 (Medium):** axe still reports colour-contrast (4.48/4.49), WebKit `scrollable-region-focusable`, an unlabeled control and an unnamed, non-focusable canvas in Nursery ArtStudio; 53/59 Art Studio controls are under 44 px.
* Sandbox facts unchanged: opaque origin, no document/localStorage/caches/parent, CSP blocks fetches (WebKit variant shows a CSP console refusal and the program timed out), output flood truncated at ~200 kB, bytearray exhaustion gives `MemoryError` without crashing either browser, and later runs recover.

## 3. Register reconciliation
Both registers parse; the 30 P2A IDs (P2A-001…030) are unique with no duplicates, P2A-001…027 preserved. Severity totals: 5 High / 14 Medium / 11 Low. Statuses updated in place (not appended). Reconciliation with Gemini's standalone register has **not** been done: it requires their copy.

## 4. NOT done in this iteration (stated plainly)
* Adversarial protocol variants beyond the original forgery (id guessing, spoofing ready/started/crashed, late messages after timeout, forgery during a concurrent run, message flood) — not run because the base exploit already succeeds; a nonce fix must be tested against them.
* P2A-007 (rules fix, emulator needs Java — not available), P2A-019, P2A-020, P2A-021, P2A-026 (official Cambridge guide not supplied), P2A-027, the `LiveGraphWhiteboard.tsx` review, the Firestore/emulator evidence.
* Undo/redo behaviour, nested block editing, off-canvas clipping, bounded memory beyond the one Python allocation test, authenticated-app testing, physical-device, real Safari, and screen-reader checks. Only automated axe, emulated viewports (360/768/1280) and Playwright Chromium/WebKit were used.
* The Logic Lab / Python Academy content audit (43 / 73 entries, unverified counts).
* The 10-criterion assessment cannot be completed: P2A-009 remains exploitable, P2A-028 means grader accuracy is not 100%, and the content audit is outstanding.

## 5. Recommended next actions
1. Gemini: per-run nonce held in the worker closure (P2A-009), then Claude re-tests the original exploit and the variants above.
2. Gemini: tighten goals (edge-length equality, winding-normalised net turn, Repeat as hint) and re-run `art-oracle-suite-2`.
3. Gemini: accessibility fixes in P2A-030.
4. Owner/ChatGPT: decide on the proposed High escalation of P2A-009 and supply the Cambridge pseudocode guide.
