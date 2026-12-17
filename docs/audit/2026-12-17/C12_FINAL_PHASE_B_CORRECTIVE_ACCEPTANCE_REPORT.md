# C-12 Final Report: Phase B Corrective Iteration 1, Independent Acceptance, and D-053 Continuation

Auditor: Claude (Independent Auditor and Corrective Engineer). Date: 2026-12-17 (home machine). Supersedes `C12_INTERIM_REPORT.md` for the verdict; C-11 (`82ffe19f`) and all its evidence stay unchanged.
Evidence labels: **[R]** reproduced by me on this machine; **[API]** read from the GitHub API; **[C]** developer- or coordinator-reported, not confirmed by me; **[U]** unverified or not executed.

## 0. Summary
**Phase B corrective candidate `b1195e21` is NOT ACCEPTED.** The correction is real and substantial: CI is green on the exact SHA (7/7), the TypeScript ratchet holds at 351, the prediction gate now holds against End, scrubber, Play and stepping in a real browser, Pseudocode now traces loop bodies, branches, calls and recursion with all values correct, dict order and long-value mutation are fixed, failing programs report `ok:false`, `sys.settrace(None)` is detected, sandbox isolation holds with tracing on, and the inspector is connected through the real narrated-lesson player for both Python and Pseudocode.

The candidate still fails the owner's 100% accuracy requirement and two learner-facing integration checks:
- Python frames for any line that calls a user function are emitted **before** the line runs.
- Every Python loop shows one extra iteration on exit, and nested loop counters (Python and Art Studio) run past their bounds.
- Branch outcomes are wrong whenever the body does not start on the next line.
- Learner code can erase or rewrite its own trace and still receive a `complete` (mastery-eligible) status.
- In Python Academy, any run with the Visual Trace tab open shows the raw sentinel and JSON trace in the console and rejects correct solutions.
- The kit's own example lesson credits a wrong answer in Python and crashes the real player as authored.

Seven consolidated blockers are listed in section 10. Phase C authorisation is **not** recommended yet.

## 1. Environment reconciliation (home machine) [R]
| Item | Result |
|---|---|
| Repository | `C:\Users\DELL\Documents\GitHub\Gam_Edu`, remote `https://github.com/jgambrah/Gam_Edu.git` |
| git | not on PATH; GitHub Desktop bundled git 3.5.12 used |
| Node / npm | v24.14.1 / 11.11.0 |
| Java / Firebase emulator | **absent** (no `java`, no `firebase` CLI). Emulator work (D-053 R2, local rules tests) cannot run here without an owner-approved JDK install |
| Playwright browsers | chromium-1255, firefox-1572, webkit-2388 cached; **only Chromium was executed** by me |
| Main checkout | branch `student-enrichment-step5h-art-coding-foundation`; owner's protected uncommitted files present (`pronunciation.ts`, `art-studio-undo.mjs`, `report-card-manager.tsx`, `content-logiclab-run.chromium.json`, plus report-card and firestore-sanitize work). **None touched or staged.** |
| Worktrees used | `Gam_Edu_c12` (this audit branch), `Gam_Edu_pbc1` (detached at `b1195e21`, `node_modules` junctioned to an identical-lockfile worktree). Audit-only specs, fixture and probe were deleted after use; the candidate worktree is clean |
| Fetch | `git fetch --prune` succeeded; no successor newer than `b1195e21` on the Phase B branch |

Identities verified [R]: `origin/feat/step5h-phase-b-corrective-1` = `b1195e21ce3ee325c6d13fda27695f49226e1cf8`, parent `8320530a9248cff880cdeb4a5698b54c477d9f77`; Gemini continuity `046595399c79e9473f33697b737919df03c56d7b` (`docs/g03-continuity-d053-design-phase-b-plan`, docs only, +26 lines); my C-12 interim `567e953a`; D-053 R1 `d6d6bb68`; R3/R4 `04467372`; finance Tier-1 `b511b7b4` (untouched by me).

## 2. Verdict 1: DB1-DB6 (against the implementation)
| ID | C-11 | C-12 verdict | Basis [R] |
|---|---|---|---|
| DB1 after-line semantics | NOT RESOLVED | **PARTIALLY RESOLVED** | Straight-line Python now matches my hand-derived frames exactly (L1 x=2, L2 y=6, L3 x=8, L4 output 8; no duplicate). But a line containing a user-function call is snapshotted *before* it runs: `r = dbl(4)` shows no `r`, and `r=8` first appears on the next line. In `r = fact(4)` as the last line, `r` is **never shown**. The raising line in an error case is shown as a completed after-line frame. Pseudocode and Art top-level timing are correct |
| DB2 identity / stale | PARTIAL | **PARTIAL (unchanged)** | Stale banner and credit block work. Identity is still learner-forgeable (DB5/B7 below) |
| DB3 safe values | PARTIAL | **RESOLVED for the C-11 items**, Low residuals | Insertion order kept (`{"b":1,"a":2,10:3,2:4}`); append beyond 120 chars flagged; hostile `__repr__` never called. Residuals: strings shown with JSON double quotes rather than Python's `'...'`; comprehension internals (`.0=range_iterator value`) and class bodies shown as calls |
| DB4 checkpoint gate | NOT RESOLVED | **RESOLVED** | Unit tests 4/4. Real browser through the lesson player: End from step 0 clamps to the checkpoint (step 4); scrubber `max=4`; variables hidden; answer absent from the DOM; reveal only after a correct answer. Low residuals: the iteration badge and call-stack arguments stay visible at the locked step |
| DB5 status honesty | PARTIAL | **PARTIAL** | Fixed: `ok:false` + error on failure; truncate-then-error keeps 500 frames with no leak in `output`; `settrace(None)` gives `tampered`. Open: restoring the tracer gives `complete` with missing lines; timeout still keeps 1 generic frame; legitimate large programs return `ok:false` / `failed` with no error; `consoleOutput` leaks the payload |
| DB6 scope / identity | PARTIAL | **PARTIAL** | Locals now belong to the top stack frame, with no spurious `x*` on return, and aliasing is correct. But a callee's mutation (`add(nums)`) and a call's assignment (`y = g()`) are attributed to the following line (consequence of DB1) |

## 3. Verdict 2: the 19-row C-12 matrix
Status vocabulary: VERIFIED CLOSED / PARTIALLY RESOLVED / STILL OPEN / NOT EXECUTED / DEFERRED (coordinator-approved). Gemini reports 14/14 of its own findings addressed [C].

| # | Row | Status | Evidence and residual |
|---|---|---|---|
| 1 | TS ratchet | **VERIFIED CLOSED** | `tsc-report.mjs --ratchet`: "Ratchet OK: 351 <= 351" [R]. `docs/tsc-baseline.json` unchanged in the diff; no `@ts-ignore` / `@ts-expect-error` / `as any` added [R]. CI `verify` ratchet step success [API] |
| 2 | DB4 gate | **VERIFIED CLOSED** | See DB4. Not applicable: URL/deep-link (the component reads no URL step). Mobile emulation: CI runs this spec on desktop-chromium only |
| 3 | DB1 Python semantics | **PARTIALLY RESOLVED** | Straight case exact. Call-containing lines are before-state in 7 of 30 programs (`func`, `call_line`, `scope`, `recursion`, `mutate_in_fn`, `branch_callcond`, `err_in_fn`) |
| 4 | DB6 scope / call stack | **PARTIALLY RESOLVED** | `f(4)` → 8 and `fact(4)` returns 1, 2, 6, 24 correct; stack and locals per frame correct. Assignment of a call's result is invisible on its own line |
| 5 | Python branch/loop/output | **PARTIALLY RESOLVED** | Output frames and `stdoutDelta` correct in every output case. Loops: all 5 looping programs that ran to completion (`loop`, `whileloop`, `nested`, `print_loop`, kit example) show an extra exit iteration ("iteration 4" for `range(3)`; `while` the same); nested inner counter runs to 8 instead of resetting. Branches: wrong `branchTaken` with a comment line inside the body, with a call in the condition, and a garbled condition for one-line `if` |
| 6 | Pseudocode loops/calls | **VERIFIED CLOSED** (Low residuals) | 12/12 programs: FOR/WHILE/REPEAT bodies per iteration (T=1,3,6), nested FOR counters reset, IF/ELSE branch frames, FUNCTION/PROCEDURE call and return, recursion → 1,2,6,24, arrays, error, and 500-cap truncation. Residuals: identifiers shown lower-case (`t` for `T`); return frames labelled at the header line; procedures say "returned None"; error frame has no line |
| 7 | Art loop/line | **PARTIALLY RESOLVED** | TS error fixed properly; Python line mapping **510/510** frames point at the emitted command. `loop-iter` 415 frames, but **224/415 captions say "iteration N of M" with N > M** (all 4 nested-repeat program instances: rosette mandala and adinkra sunburst, starter and solution), e.g. "Loop iteration 5 of 2". The first frame flags every turtle variable as changed |
| 8 | Answer matching | **PARTIALLY RESOLVED** | 23/26 of my independent table agree. Wrong: `0.3` accepted for `0.30000000000000004`; `10000000000000000` accepted for `10000000000000001`; Python-style `['a', 'b']` rejected for `["a", "b"]`. A numeric `expectedValue` (schema allows it) throws `expectedValue.trim is not a function` |
| 9 | B7 trace integrity | **STILL OPEN** | `settrace(None)` → `tampered` (fixed). But (a) `t=sys.gettrace(); sys.settrace(None); …; sys.settrace(t)` → status **`complete`**, two lines missing, and the hidden line's state attributed to the previous line; (b) `sys.gettrace().__closure__` exposes `_frames`: clearing it gives **`complete`** with the genuine frames erased. Both pass `canAwardMasteryEvidence`. The "isolated namespace / zero reference" claim is false (also reachable via `sys._getframe().f_back.f_back`) |
| 10 | Status honesty | **PARTIALLY RESOLVED** | See DB5. `consoleOutput` carries the sentinel + JSON in **every** traced run (5/5 measured). Timeout: 1 generic frame, partial frames lost. Cancel: not separately executed [U]; it shares the timeout fallback path in code. `lists1000` (correct program) → `ok:false`, `error:null`, `failed` |
| 11 | Dict order / mutation | **VERIFIED CLOSED** | Order and >120-char change detection [R] |
| 12 | Learner pathway | **PARTIALLY RESOLVED** | Narrated lesson: real `NarratedLessonPlayer` → engine registry → `InlineCodePlayground` → inspector works for Pseudocode and real-Pyodide Python, gate holds [R, engine harness, Chromium; not Next.js routing/auth]. Python Academy: wired, but traced runs drop `validation` (`passed` undefined → "Your variables do not match the goal yet" for correct code) and the page prints `consoleOutput` (raw JSON) [R runner behaviour + code path]. Art Studio: toggle wired, code-reviewed only [U in browser]. Next.js routes not executed [U]: they need Auth/Firestore emulators (no Java) |
| 13 | Real-Pyodide test in repo | **VERIFIED CLOSED** | New test in `tests/e2e/python-sandbox.spec.ts` runs `captureTrace:true` in real Pyodide; executed in CI job `e2e-python-sandbox` (success) [API]. Its assertions are narrow and miss the defects in rows 3, 5 and 9 |
| 14 | CI coverage | **VERIFIED CLOSED** | Run #157 (section 6) |
| 15 | Kit | **PARTIALLY RESOLVED** | Integrity PASS; content FAIL (section 8) |
| 16 | Sandbox isolation | **VERIFIED CLOSED** | CI sandbox (Chromium/Firefox/WebKit) and adversarial V1-V24 jobs success [API]. My traced run of the existing capability probe: **11/11 blocked, 0 attacker contacts**, status `complete` [R, Chromium] |
| 17 | Performance / resources | **PARTIALLY RESOLVED** | Measured (section 7). The "16 ms render" claim is not verified [U]. Gemini's < 200 ms End-key check ran in CI [API] |
| 18 | Educational assessment | **Not met** | Section 9 |
| 19 | Browsers / devices | Reported honestly | Me: Chromium only. CI: inspector spec desktop-chromium only; real-Pyodide trace test inside a job that ran Chromium, Firefox and WebKit engines with no browser skip in that test [API; job logs and artifacts need a token, unread]. No Safari, iOS or physical device |

## 4. Verdict 3: runtime accuracy (requirement: 100% for supported capabilities)
Denominators [R]:
- **Python, 30 programs** run traced and plain in real Pyodide 0.25 / Chromium. Integrity, tamper and forgery probes are excluded. Values that are displayed are never wrong, and plain-run outputs equal traced outputs in all 30. **Fully accurate traces: 12/30 (40%).** Inaccurate: loop exit (5), call-line timing (7), branch outcome (3), exception presentation (3: `error`, `raise_through`, `err_in_fn`, where a raising function is captioned "returned None"), class body / comprehension shown as calls (2), with overlaps.
- **Pseudocode, 12 programs:** 12/12 state-accurate (Low wording residuals).
- **Art Studio, 18 pilot program instances, 510 frames:** positions 510/510 (engine unchanged since C-11's independent simulator), line mapping 510/510, loop captions **191/415** correct.

**Verdict: NOT MET** (Python and Art loop captions).

## 5. Verdict 4: learner-facing integration
**PARTIALLY ACCEPTED.**
- The narrated-lesson pathway works end to end in a real browser for both languages (`evidence/c12-pathway.b1195e21.json`).
- The kit example only renders after I added a `visual` block (audit-side, documented). As authored it crashes the player with `Cannot read properties of undefined (reading 'type')`.
- Existing lessons: the architecture-boundary and SVG sanitizer tests pass, and `code-playground` keeps `productionVersion 1.0.0`. No existing lesson uses the new keys (grep).
- Python Academy traced mode is a regression (B5).
- Art Studio is unexecuted in a browser.

## 6. Verdict 7: exact-SHA CI, run #157, id `50100737656` [API]
- Event `push`, branch `feat/step5h-phase-b-corrective-1`, `head_sha` `b1195e21ce3ee325c6d13fda27695f49226e1cf8`, conclusion success.
- Jobs and every step, all success: `verify` (security/boundary/enrichment tests, full suite, math oracle, TS ratchet); `academic-integrity-gate`; `rules`; `e2e-academics-app-emulator` (Next.js build + emulator routes, executed); `e2e-physics-workbench` (now runs `physics-workbench.spec.ts` **and** `visual-execution-phase-b.spec.ts`, desktop-chromium); `e2e-python-sandbox` (Chromium, Firefox, WebKit); `e2e-python-sandbox-adversarial` (developer suite + V1-V24 + manifest gate).
- **7/7 executed and passed.**
- Artifacts exist (4), unread (token needed).
- Local [R]: Gemini's 6 files, **83/83**; AGENTS.md sanitizer and boundary tests pass.

**Verdict: PASS** (green CI does not cover the defects above).

## 7. Measurements (Chromium via Playwright, Windows desktop; not a device study) [R]
| Measure | Result |
|---|---|
| Traced vs plain run latency (warm sandbox) | traced 3.4-9.3 s, plain 3.4-8.5 s per run; the difference is within run-to-run noise. The cost is dominated by per-run sandbox overhead |
| First Pyodide boot | one 60 s run timed out on this network (both traced and plain); with a 180 s warm-up it booted |
| Trace payload, 501 int frames | 155,643 bytes JSON |
| Trace payload, 501 print frames | 129,254 bytes |
| 300 `append` loop | 512 KiB fallback keeps **21 frames** (honest `truncated`) |
| 1000-iteration list-building loop | **`ok:false`, `failed`, no error** (plain run fine) |

## 8. Verdict 8: Authoring Kit v2.11r2
**Integrity PASS** [R]:
- Raw SHA-256 `aae8ad72615b0b8155ec17281d5056639a6bdb8757a62f336aa37f4146feb8ba` matches the sidecar.
- 183 entries; 0 backslash, absolute or `..` paths.
- `CHECKSUMS.sha256`: 182/182 match.
- Historical archives unchanged: v2.4 `2a8ef5e0`, v2.5 `78bcc617`, v2.6 `f5d501b9`, v2.7 `2c922ac8`, v2.8 `3d6c905e`, v2.9 `14cbb7ae`, v2.10 `f5b4b17b`, v2.10r2 `b1f46a25`, v2.11 `157458d3`.
- KIT-N1 and SCHEMA-IM1 remain closed (oracle suite 52/52; geometry validator not changed by this commit).

**Content FAIL** [R]:
1. **Example credits a wrong answer in Python.** One `predictionCheckpoint` (`targetStepIndex 4`, expected `1`, "after the first loop addition") is shared by both languages. In Python, step 4 is the *second* addition (`total = 3`): through the real player, typing `1` earned **`independent-step-prediction`**, and the frame then revealed `total=3`. A learner answering correctly with `3` would be marked wrong. `targetLine 3` is also wrong for Pseudocode (line 5).
2. **The example is not a NarratedLesson.** It has no `lessonId`, `meta`, `checkpoints`, `masteryCheck`, `summary`, `coverageMatrix`, or slide `visual`, and it crashes the player. It passes only the interactive-only validator (with `lessonId` undefined).
3. **Schema gaps.** `predictionCheckpoint` and `enableVisualTrace` are allowed keys but not type-validated: a checkpoint with `expectedValue: 12`, `targetStepIndex: "x"`, `interactionMode: "cheat"` and an unknown key is accepted, then crashes at runtime.
4. **Preview gate bypass.** Omitting `minEngineVersion` lets a lesson with the Phase B keys pass the production publish gate (dev-only status not enforced by key).
5. **Over-claims.** "Every frame represents program state immediately after executing `frame.line` across all three runtimes", "tamper detection", "exact … loop-iter" for Art: rows 3, 5, 7, 9 refute these.

Verification commands in the addendum exist and run (the ones I executed passed). Reproducibility of the zip build itself [U].

## 9. Verdict 5: educational quality (expert assessment, fresh, not inherited)
This is an expert assessment, **not** empirical teacher or learner validation, which was not performed; there is no second rater.

| Requirement / dimension | Denominator | Result |
|---|---|---|
| Programming accuracy (program results) | 30 Python + 12 Pseudocode + 18 Art | 60/60 outputs and final values correct |
| Trace-state accuracy | Python 30 programs; Art 415 loop frames | **12/30; 191/415**: not met |
| Answer accuracy | 26 matching cases; 2 example checkpoints | **23/26; 1/2**: not met |
| Schema accuracy | kit example + 4 negative schema probes | **not met** (example invalid as a lesson; malformed checkpoint accepted) |
| Predict / Execute / Observe | gate in 2 runtimes through the player | met |
| Explain (captions) | Python frames in 30 programs | below 95%: captions inherit the timing, loop and branch errors ("Loop iteration 4" for `range(3)`, "False (skips branch)" before a taken branch) |
| Feedback | 1 wrong-answer path | generic ("Not quite yet…"), no hint escalation: below 95% |
| Guided vs independent vs mastery | tier logic, 4 probes | labels honest, but a correct answer after unlimited wrong attempts (no hint) is labelled **independent**, so a 2-option question can be guessed to "independent": not met |
| Unreliable evidence never credited | 6 integrity probes | `tampered`, `failed`, `truncated`, `timed-out` blocked; **forged/edited `complete` credited**: not met |
| Independent reasoning / transfer | Phase B adds no transfer task | not assessable; Phase C content |
| Age-appropriateness | Python displays | improved (source-text labels), but `.0=range_iterator value`, `Enter <listcomp>()`, `Enter A()` for a class body, `module value`: below 95% |

No dimension is certified above 95% on this evidence.

## 10. Consolidated defect list (one list, materiality-ranked)
**Blockers** (GEMINI_BUILD unless marked):
1. **PHASEB-C12-PY-CALLLINE**: Python lines containing user-function calls, comprehensions or class bodies are snapshotted before execution. Emit the after-line frame for the caller line when control returns to that line, or when the next caller line event arrives with the caller's pending line intact. Branch frames must be emitted after the condition is evaluated.
2. **PHASEB-C12-LOOPCOUNT**: Python loop headers must not count the exit evaluation as an iteration; nested counters must reset per entry. Art Studio must compute the iteration per enclosing repeat instance (no "5 of 2").
3. **PHASEB-C12-BRANCH**: derive `branchTaken` from the AST block range (or the next executed line being inside the `if` body), not `lineno + 1`.
4. **PHASEB-C12-INTEGRITY** (GEMINI_BUILD + JOINT_REVIEW on approach): tracer state is reachable from learner code (`sys.gettrace().__closure__`, `f_back` frames), and tracer restoration yields `complete`. Either move collection out of reach and verify completeness independently, or, as an interim acceptable to me, make Python traces **never mastery-eligible** (practice only) until attestation exists. Document the limit.
5. **PHASEB-C12-ACADEMY**: traced runs must strip the sentinel from `consoleOutput`, keep lesson `validation` working (evaluate it in the learner namespace), and must not turn a large but correct program into `ok:false` with no error (keep stdout within cap or fall back to truncation with `ok` from execution).
6. **PHASEB-C12-KIT**: per-language checkpoints (or a line + occurrence target), a complete schema-valid NarratedLesson example that renders through the player, type validation of `predictionCheckpoint` / `enableVisualTrace`, Phase B keys gated to `minEngineVersion >= 1.1.0`, and over-claims corrected.
7. **PHASEB-C12-MATCH**: exact numeric comparison (no `1e-9` absolute tolerance; no float coercion of integers beyond 2^53); accept Python quote style for collections; reject non-string `expectedValue` at schema level.

**High** (fix in the same iteration):
- **PHASEB-C12-TIER**: count attempts; a correct answer after a wrong attempt should be "guided" or a distinct "after-retry" tier.
- **PHASEB-C12-PARTIAL**: keep partial frames on timeout and cancel (DB5).
- **PHASEB-C12-EXC**: raising line not shown as completed; a raising function is not "returned None"; error frame carries its line.
- **PHASEB-C12-TESTS**: add oracle cases for every case above to the real-Pyodide test (current assertions are too narrow).

**Medium:**
- 512 KiB fallback to 20 frames.
- JSON-quoted strings in Python view.
- Comprehension and class internals displayed.
- Art first-frame all-changed.
- Badge and call-stack arguments visible at a locked step.
- Pseudocode identifier case.
- Art Studio browser verification.

**Low:**
- Pseudocode "returned None" for procedures; return frame line.

**Unchanged and accepted:** DB4 gate, dict order, mutation detection, sandbox isolation, ratchet, CI wiring.

## 11. Verdict 6: technical and security acceptance
- **Security: no regression found.** Traced runs remain inside the opaque-origin sandbox (11/11 probes blocked), CI adversarial jobs are green, no core school-management imports were added (boundary test pass), and no rules changed in the Phase B diff.
- **Assessment authenticity: not met.** Trace data is learner-controllable, which is an assessment-integrity issue, not a sandbox escape (blocker 4).
- **Technical: not accepted.** Blockers 1-3, 5 and 7.

## 12. Verdict 9: Phase B exit readiness
**NOT READY.** One corrective iteration on blockers 1-7 plus the High items is needed. After that I re-run the same harness (`evidence/harness/c12-*.txt`): 30 Python, 12 Pseudocode, the Art pilot sweep, the pathway spec and the matching table. Expected effort is narrow: blockers 1-3 are in `python-trace-adapter.ts`, blocker 2 (Art) in `buildArtVisualExecutionTrace`, blocker 5 in `python-runner.ts` / Academy, and blockers 6-7 in schema, kit and matcher. **Phase C authorisation is not recommended to the coordinator at this time.** No cosmetic item is holding acceptance.

## 13. Verdict 10: D-053 continuation (separate; synthetic and static only)
- **Preserved:** R1 `d6d6bb68` (10/10 emulator, reproduced in C-10); R3/R4 `04467372` (R3 9/9, R4 2/2). Finance Tier-1 `b511b7b4` not modified. Offboarding lifecycle requirement retained: atomic claim revocation plus removal or neutralisation of `staff`, `users`, `students` and `parents` profile documents.
- **New, R3 static inventory of G5** [R static, not emulator-verified]: `evidence/c12-d053-static-rules-inventory.*.tsv`; script `evidence/harness/c12-rules-inventory.mjs.txt`.
  - On `fixed-version` `088b724c` `firestore.rules`: **9** allow statements whose whole condition is `true`, and **124** whose whole condition is "signed in". Firestore ORs allow statements, so each grants that access to **any authenticated account of any school**.
  - Tier-1 `b511b7b4` removes 14 (vendors, sponsors, accountsReceivable, inventory, suppliers, purchase_orders, vendor_bills, products, categories, pos_transactions, school_shop_items/orders, depreciation_logs, payroll_settings). **110 remain.**
  - Cross-tenant private-data candidates, pending emulator confirmation: `users` read/list; `staff` get/list; `parents` read/list; `direct_messages` **list** (read is participant-scoped but list is not); `report_card_remarks` read/list; `hostel_allocations`; `gate_logs`; `vehicle_logs` (including collection group); `notification_queue` read/write; `canteen_headcounts` write; `liveSessions` write/delete (including collection group); `class_stories` update/delete; `forumThreads` update; `spot_checks` update.
  - Finance residue **not** in Tier-1: `budget_items`, `tills/{**}` read, `canteen_transactions`.
  - Plausibly legitimate shared content (keep signed-in or public): curriculum and practice banks (`junior_*`, `senior_*`, `curriculum`, `logic_lab_*`, `science_problems`, `daily_facts`, `coding_curriculum`, `library`), `publicSites` / `publicDomains` get.
- **Least-privilege proposal for Gemini** (JOINT_REVIEW; nothing implemented, nothing deployed):
  - (a) Same-school scoping (`resource.data.schoolId == getUserSchoolId()`) for staff, parents, users-list, report remarks, hostel, gate/vehicle logs, canteen and notification queues, `budget_items`, `tills`, `canteen_transactions`.
  - (b) Participant-scoped list for `direct_messages`.
  - (c) Author- or role-scoped writes for `liveSessions`, `class_stories`, `forumThreads`, `spot_checks`.
  - (d) `users/{uid}` get for self and same-school admin; keep the login lookup working.
  - (e) The R3 items (campus_tours write; public pupil document field minimisation) need the owner's decision on public-page needs.
  - Each change needs emulator positive and negative controls and the authorised workflows re-run (R2).
- **R2** (authenticated synthetic page workflows): **NOT EXECUTED.** No Java or Firebase emulator on this machine; installing a JDK needs the owner's approval. **G2, G5, G6 remain OPEN.** R4 stays emulator-only. No production census, assessment, access or deployment.

## 14. Constraints respected
No Phase C work, no product code change, no fixed-version merge, no promotion, no rules/functions/index deployment, no production data access, no seeding, no paid narration. Audit harnesses were temporary and removed from the candidate worktree; their sources are preserved as `.txt` under `evidence/harness/`.

## 15. Evidence files (this commit)
- `evidence/c12-python-trace.b1195e21.json`: 36 cases, including 1 boot-timeout (re-run in trace2).
- `evidence/c12-python-trace2.b1195e21.json`: straight re-run, kit example Python, Academy validation/console, forge.
- `evidence/c12-payload.b1195e21.json`: sizes and latency.
- `evidence/c12-probe-traced.b1195e21.json`: sandbox probe with tracing.
- `evidence/c12-pathway.b1195e21.json`: player pathway, both languages.
- `evidence/c12-unit.b1195e21.json`: matching table, tiering, Pseudocode 12, Art 3 + pilot sweep, kit schema probes.
- `evidence/c12-d053-static-rules-inventory.fixed-version-088b724c.tsv` and `…tier1-b511b7b4.tsv`.
- `evidence/harness/c12-*.txt`: sources of every audit-only harness.
