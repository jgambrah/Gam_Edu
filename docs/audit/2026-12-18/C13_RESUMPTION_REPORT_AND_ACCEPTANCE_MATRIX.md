# C-13 Machine-Independent Audit Resumption Report and Pre-Registered Acceptance Matrix

Auditor: Claude (Independent Auditor and Corrective Engineer). Date: 2026-12-18. Basis: committed GitHub evidence only (branch `audit/office-c02-continuity-2026-12-17` @ `4401db61`).
Labels: **[R]** reproduced here; **[G]** read from the committed Git tree; **[U]** not executed. **No final C-13 verdict is issued: no corrective successor exists.**

## 1. Environment (this computer) [R]
Windows 11 Pro 10.0.26300; host `369FWN3810A2112`; user profile `C:\Users\LENOVO` (no `DELL` profile). Repo `Gam_Edu` is an OneDrive-synced checkout; remote `https://github.com/jgambrah/Gam_Edu.git`. Node v24.13.0 / npm 11.6.2; Windows PowerShell 5.1; Firebase CLI 15.5.1 (npm global shim); no `gh`. Playwright cache: chromium-1255, firefox-1572, webkit-2388 (only Chromium has ever been executed in C-12). Firestore emulator v1.22.0 and storage-rules runtime jars cached under `~/.cache/firebase/emulators`.
**Java:** not on PATH, but **Temurin 21.0.13.1 is installed at `C:\Users\LENOVO\tools\temurin21\jdk-21.0.13.1+2`** (portable, user-level; no system change). Prepending `…\bin` to `PATH` for one shell makes the Firestore emulator run **[R]** (examples only; the path is a local example, not a prerequisite). No download was needed or made.
Local state: main checkout on `maint/pronunciation-whole-word-matching` (88308421) with untracked `UniERP/`, `debug.log` (untouched); ~70 other worktrees exist (Gemini/other sessions); none altered. Audit worktrees created: `wt-c13` (branch `audit/c13-resumption-2026-12-18` from `4401db61`) and a detached `wt-d053r3` at `e81f0429` with `node_modules` junctioned to the main checkout (lockfile differs; adequate for rules tests only; remove the junction with `cmd /c rmdir`).

## 2. Recovered C-12 evidence [G]
All present on the audit branch: C09 roadmap, C10 verdict, C11 report, `C12_ACCEPTANCE_MATRIX.md`, `C12_INTERIM_REPORT.md`, `C12_FINAL_PHASE_B_CORRECTIVE_ACCEPTANCE_REPORT.md`, `REGISTER_ADDENDUM_C04..C12.csv`, `REGISTER_AUTHORITATIVE_CURRENT_2026-12-17.csv`, `docs/audit/AUDIT_CONTINUITY.md`, evidence JSON `evidence/c12-*.b1195e21.json`, `c11-*.8320530a.json`, static rules inventories, and 8 harness sources under `evidence/harness/` (`c12-python-trace(2)`, `c12-pathway`, `c12-payload`, `c12-probe-traced`, `c12-unit-audit`, `c12-rules-inventory`, `c11-python-trace`). The 30-program Python corpus is embedded in `c12-python-trace.spec.ts.txt`.
All checkpoint SHAs exist locally after fetch: `b3c4d515`, `ef065a27`, `cb3a03e6`, `8320530a`, `b1195e21`, `4401db61`, `dfbc6564`, `e81f0429`, `b511b7b4`, `fdfa6fa9`, `c6f6bd43`, `d6d6bb68`, `04467372`.

## 3. Genuinely missing artifacts
1. Pathway fixture `public/preview-fixtures/zz-c12-kit-example.json` (kit example plus `lessonId` plus a slide `visual`): not committed; reconstructable from kit v2.11r2 (zip is on `feat/step5h-phase-b-corrective-1`, not on the audit branch).
2. C-12 CI artifacts (4) and job logs: need a GitHub token; unread [U].
3. Art Studio browser verification and non-Chromium inspector execution were never done [U].
Nothing else needed was found missing.

## 4. Gemini corrective status [R]
`git fetch --prune` + `git ls-remote`: `feat/step5h-phase-b-corrective-1` is still `b1195e21`; no `corrective-2` or other Phase B branch exists on origin. Newest branches (all 2026-12-17): `docs/h01-home-resumption-continuity` `dfbc6564`, `fix/d053-r3-public-exposure-proposal` `e81f0429`. No second corrective delivery is pushed. (A local-only worktree `wt-phaseb-c2` at `b1195e21` has no commits beyond it.)
CI: with no `gh`, no workflow runs after #157 can be observed; none are expected because no new Phase B SHA exists. When a successor is pushed, the owner (or the browser pane, with approval) must read the Actions run for the **exact** SHA; all seven mandatory jobs: `verify`, `academic-integrity-gate`, `rules`, `e2e-academics-app-emulator`, `e2e-physics-workbench`, `e2e-python-sandbox`, `e2e-python-sandbox-adversarial`. Local results never substitute for them.

## 5. C-13 acceptance matrix (pre-registered; one exact frozen candidate)
Gate: 100% accuracy for supported capabilities; > 95% in every applicable expert educational dimension (denominators stated, expert-assessment only unless a second rater exists); 7/7 CI jobs on the exact SHA; ratchet <= 351; no regression in accepted items (DB4 gate, dict order, mutation, sandbox isolation 11/11, Pseudocode 12/12, Art positions 510/510, line mapping 510/510, kit archive integrity).

| # | C-12 blocker | Independent acceptance expectations | Method (committed harness) |
|---|---|---|---|
| B1 PY-CALLLINE | Call-line timing, assignment | For `r = f(4)`, `r = fact(4)` (last line), `y = g()`, `add(nums)` mutation, comprehension and class body: the frame for the caller line is emitted **after** it completes and shows `r`/`y`/mutation on that line; no frame precedes execution; raising line is not shown completed; raising function is not "returned None" | `c12-python-trace*.txt` 30 programs; hand-derived frames; need 30/30 (was 12/30) |
| B2 LOOPCOUNT | Loop accounting | `range(3)` shows iterations 1..3 only, `while` likewise, nested inner counter resets per outer iteration and never exceeds its bound; Art captions never "N of M" with N>M | 5 looping Python programs + nested; Art pilot sweep 415 loop frames, need 415/415 (was 191/415) |
| B3 BRANCH | Branch outcome | `branchTaken` correct with comment line in body, call in condition, one-line `if`, `elif`, `else`, nested; caption never "skips" before a taken branch | AST-derived oracle over branch programs; 100% |
| B4 INTEGRITY | Formative vs verified | Learner code cannot erase/rewrite trace (`sys.gettrace().__closure__`, `_getframe().f_back`, tracer restore); either out-of-reach collection with completeness attestation or Python traces **never mastery-eligible**; `canAwardMasteryEvidence` false for every forged/edited/hidden-line case | forge probes in `c12-python-trace2`; 0 forged `complete` credited |
| B5 ACADEMY | Python Academy integration | Traced run: `consoleOutput` has no sentinel/JSON; lesson `validation` evaluated so correct code passes and wrong code fails; large correct program (1000-iteration list build) keeps `ok:true` or truncates honestly with execution `ok`; timeout/cancel keep partial frames | Academy code path + real Pyodide; need browser test of Academy page with trace tab open |
| B6 KIT | Authoring Kit schema/render/answers | Example is a complete NarratedLesson that renders through the real player unmodified; per-language checkpoints (or line+occurrence) so the correct Python answer is accepted and a wrong one is not credited; `predictionCheckpoint`/`enableVisualTrace` type-validated (reject `expectedValue:12`, `targetStepIndex:"x"`, bad `interactionMode`, unknown key); Phase B keys require `minEngineVersion >= 1.1.0`; over-claims removed; archive SHA/entries/182-checksum integrity re-verified | `c12-pathway`, `c12-unit-audit`; kit zip integrity script |
| B7 MATCH | Numeric comparison policy | Written explicit policy per question type: exact for integers (no float coercion beyond 2^53), documented tolerance only where declared; `0.3` rejects `0.30000000000000004` unless tolerance declared; `10000000000000000` rejects `10000000000000001`; Python-style `['a','b']` accepted; numeric `expectedValue` handled or rejected at schema | 26-case table + new boundary cases; 100% |
| H TIER/PARTIAL/EXC/TESTS | High items | Retry-aware tier (correct after wrong attempt is not "independent"); partial frames kept on timeout/cancel; exception frames carry line; oracle cases for all above inside real-Pyodide CI test | unit + CI |

Educational dimensions to be scored on the frozen SHA (each > 95%, denominator stated): trace-state accuracy, answer accuracy, schema accuracy, predict/execute/observe, explain captions, feedback, guided/independent/mastery tiers, unreliable-evidence rejection, age-appropriateness of displays. Preserved as accepted: everything listed in the gate line above; Phase A is not reopened.
Procedure when a successor appears: fetch; freeze one SHA; copy harnesses to the paths named in each file header; run; compare with `evidence/c12-*.b1195e21.json`; read exact-SHA CI; delete the copies; write C-13 verdict.

## 6. Readiness
C-13 **prepared, not started on a candidate**. Tooling is ready (Node, Playwright Chromium/Firefox/WebKit cached, harnesses committed, Java available for emulators). Blocked only by the absence of a Gemini corrective successor.
