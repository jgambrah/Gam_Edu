# C-11 Phase B Consolidated Independent Acceptance Report

Auditor: Claude (Independent Auditor and Corrective Engineer). Date: 2026-12-17.
Evidence labels: [R] reproduced by me, [API] GitHub API, [C] reported by others, [U] unverified.

## 1. Checkpoints examined
| Item | SHA / id |
|---|---|
| Branch | `origin/feat/step5h-phase-b-shared-visual-execution` |
| Design checkpoint | `cb3a03e61f0e45a3e54275cc93f6c80797448149` |
| Implementation candidate | `8320530a9248cff880cdeb4a5698b54c477d9f77` (16 files, +2806/-10) |
| Development continuity | `7bf8dba949748339ebf4c86b1626cceac28257a0` (on `docs/g03-continuity-d053-design-phase-b-plan`, not on the feat branch) |
| CI | Foundation Verification run #156, id `50091437774` |
| Preserved | Phase A foundation `b3c4d515`, docs/tooling `ef065a27`, all historical kits (hashes re-verified, section 7) |

## 2. Verdict
**Phase B implementation candidate `8320530a` is NOT ACCEPTED.** The design checkpoint (`cb3a03e6`) was a sound response to DB1-DB6 on paper, but the implementation does not deliver the declared behaviour in several places that matter for the user's stated 100% accuracy and no-premature-disclosure requirements. There are 7 blockers (section 9) and a set of refinements. Phase A is not reopened; nothing here touches the accepted Phase A scope.

Four layers kept distinct: (1) technical closure of Phase B: NOT achieved; (2) educational evidence: expert assessment below, empirical validation not performed; (3) pilot acceptance: not granted; (4) production release approval: not requested, remains the owner's.

## 3. Exact-SHA CI, run #156 [API]
| Job | Result |
|---|---|
| verify | **FAILURE** at step "TypeScript error ratchet (count may only go down)" |
| e2e-physics-workbench, rules, academic-integrity-gate, e2e-python-sandbox, e2e-academics-app-emulator, e2e-python-sandbox-adversarial | success |

Ratchet reproduced locally [R]: **356 errors against baseline 351**. The 5 new errors are Phase B's own:
- `src/lib/art-studio/turtle-engine.ts(1425,21)` TS2339 `eventKind` does not exist on `ArtTraceStep` (it is read unsafely; the Art trace therefore never emits `loop-iter` frames, section 5.3).
- `src/lib/coding-platform/visual-execution.ts(616,71)` and `src/lib/pseudocode-runner.ts(1086,67), (1092,96), (1103,41)`: literals 80/240/200 passed where the parameter type is the literal `120` (the preview limit constant is typed as the literal 120).

Coverage facts [API]/[R]:
- The Phase B browser spec `tests/e2e/engines/visual-execution-phase-b.spec.ts` is **not executed by any CI job**. The workflow only runs `physics-workbench.spec.ts` from the engines config. The "4/4 viewports passed" claim is [C] (developer-local), uncorroborated by CI. It is also pseudocode-only and Chromium-only.
- No Firefox or WebKit run of any Phase B code, and no real device. Local Playwright Firefox/WebKit would not launch here either, so I add no cross-browser evidence.
- CI artifacts need a token and are not readable by me [U].
- `e2e-python-sandbox` / adversarial jobs passing shows the existing sandbox suite is unharmed. It does not exercise the tracer (no trace spec exists).
- No cloud side effects or core school-management imports found [R]: the new modules import only coding-platform/art-studio libs; `architecture-boundaries.test.ts` passes.

Gemini unit tests, run locally on `8320530a` [R]: oracle test, Inspector test, svg-sanitizer, architecture-boundaries: 4 files, **61/61 pass**. Passing is not evidence of correctness here, see 5.1 and 5.4.

## 4. Real versus mock coverage
- The oracle test's Python case uses a **mock trace**; no Gemini test executes the Python tracer. The "108+ fixtures" are adapter/sanitizer/pseudocode/Art/UI checks. **No unit or e2e test exercises real Pyodide tracing** [R: grep and reading].
- I therefore built an audit-only harness (not committed to the product) and ran 20 Python programs through `runPython(code, {captureTrace:true})` in real Pyodide 0.25.1 under Chromium, using the existing sandbox harness. Output is saved as `evidence/c11-python-real-pyodide-trace.8320530a.json`. Pseudocode (9 programs) and Art Studio (all pilot projects, starter and solution) were run against real engine code and compared to hand-derived expectations and an independent turtle simulator (`evidence/c11-pseudocode-art-trace.8320530a.json`).

## 5. Runtime findings
### 5.1 Python (real Pyodide) [R]
Expectations derived by hand for `x=2; y=x*3; x=x+y; print(x)`: after-line frames are L1 x=2, L2 y=6, L3 x=8, L4 output 8.
Observed: `L2{x=2}`, `L3{y=6}`, `L4{x=8}`, `L4{x=8}` (duplicate). **The line pointer is the NEXT line to execute and the state is the state after the previous line.** That is before-line labelling, not the declared `after-line`. Same pattern in every Python case (loop, branch, function). Pseudocode and Art use true after-line labelling, so the three runtimes now disagree on what a frame means, and a checkpoint "after line N" cannot mean the same thing across them. DB1 is not met for Python.

Other Python defects (all [R]):
- **Locals/stack mismatch on calls.** For `def f(n)... r=f(4)` step 2 lists callStack `<module> > f(n=4)` but shows module locals (`f=<function>`), while step 3 shows `n=4`. Locals do not belong to the frame at the top of the displayed stack. Recursion (`fact(4)`) shows the same on every call. Scope flags are also wrong: on return to module scope `x=1*` is flagged changed although `x` never changed (global `_prev_locals` shared across scopes).
- **Dict order.** `{"b":1,"a":2,10:3,2:4}` is shown as `{10: 3, 2: 4, "a": 2, "b": 1}`: sorted by `str(key)`, not insertion order. Misrepresents Python semantics. Learners predicting dict order get the right answer marked against a wrong picture.
- **Missed mutation.** For a list whose preview exceeds 120 chars, `.append("y")` is not flagged changed and not visible (change detection runs on the truncated preview).
- **No Python branch/loop/output/controlFlow frames.** All Python frames are `line`/`call`/`return`/`error`/`truncated`. No `stdoutDelta`, no `loop-iter`, no branch marker. The kit addendum and design claim "branches, loops, OUTPUT" for Python and Pseudocode; for Python this is not implemented.
- **Failed program reported as success.** With `captureTrace`, a program raising `ZeroDivisionError` returns `ok:true, error:""` (the plain run correctly returns `ok:false`). Any caller using `result.ok` misreports. The trace itself says `failed`.
- **Truncate-then-error loses the trace and leaks raw payload.** 1000-iteration loop followed by `raise`: trace collapses to a single generic error frame (the 500 collected frames are lost) and the learner-visible `output` contains the raw sentinel plus ~137 KB of JSON (sentinel not stripped).
- **Timeout / cancel** return a single generic error frame; partial state is lost (status `timed-out` is correct, DB5 partly met: the five states exist and are distinguished; partial frames are not preserved).
- **Trace forgery and silent incompleteness.** (a) `sys.settrace(None)` mid-program yields a 2-frame trace of a 6-line program with `status:"complete"`, so `canAwardMasteryEvidence` is true. (b) A learner program reading `sys._getframe(0).f_back.f_locals` to obtain sentinel, session id and hashes can emit a forged trace; the forged "complete" trace was accepted and replaced the real one. Learner-only impact (no persistent ledger exists in Phase B) but it defeats "no credit from unverified traces".
- Good: hostile `__repr__` was never called (`REPR-CALLED` absent); aliasing is correct (`a`/`b` share `ref#1`, a distinct equal list gets `ref#2`, both marked changed on mutation); 500-step and depth-16 truncation end in a truncated marker frame; stdin, plain-output parity and import behaviour are unchanged; recursion return values (`->1, ->2, ->6, ->24`) and call stack depth are correct. Per-run tracing cost not separately measured (each of my cases ran traced plus plain in about 4 s total, mostly Pyodide start/exec).
- Static validation: the wrapper passes `validation: undefined` to the inner run. I did not run the V1-V24 adversarial suite against a traced run [U].

### 5.2 Pseudocode [R]
Hand-derived finals match for all 9 programs (outputs and variable values correct). But:
- **Loop bodies are not traced.** `FOR I<-1 TO 3: T<-T+I` yields 4 frames: DECLARE, `T<-0`, **one** `loop-iter` frame with `T=6, I=3`, then OUTPUT. The learner cannot see iteration state (T=1, 3, 6). WHILE the same (`N=0` straight away). IF/ELSE emits no branch frame. This is a statement-level top-level tracer, not a visual loop tracer.
- **FUNCTION calls are not traced**: `R <- Dbl(4)` is one frame; no call/return/call-stack entries.
- Array: collection view exists (`collectionViews`), locals list empty for arrays.
- Errors and the 10,000-step guard produce a `failed` trace with an error frame (good); the cap case here finished in 4 frames so the 500-frame truncation path is not reached by loops (body not traced).
- After-line timing is correct for top-level statements.

### 5.3 Art Studio [R]
510 frames across all pilot projects (starter and solution): every frame's x, y, heading agree with my independent turtle simulation to display precision (0 mismatches; rounding at 2 decimals). However `eventKind` for `repeat` is read through the TS error above, `loop-iter` frames are 0 of 510, and `line` is undefined on all 510 (no source-line highlight pathway: commandId only). Repeat blocks are flattened. Accuracy of the data: 100% of 510. Capability "loop" in the trace: not delivered.

### 5.4 Inspector gate, DB4 [R, real component test]
Pseudocode trace with a checkpoint at step 4 (answer 12):
- Arrow stepping and `End` at the checkpoint are blocked (good). 
- **`End` from step 0 jumps to the last step (5); the checkpoint is skipped and the DOM shows the answer `12`.**
- **The scrubber from step 0 to the last step does the same.** The lock applies only while the active frame IS the checkpoint step.
- `Home` clears the prediction state; navigating away and back does not re-lock after credit is decided.
- Tier labelling works (hint then correct gives `guided-completion`).
- Stale: edited source sets stale banner and `mastery-eligible=false` (DB2 met in the component), but stepping stays possible (acceptable).
- Prediction matching: `expected "abc"` is credited for `ABC` (case-folded string comparison, 100% accuracy violated); `12` vs `12.0` and `5.0` vs `5` are rejected (numeric equivalence not handled); `012` rejected. A `failed` trace can never earn credit so error-as-lesson prediction is impossible (refinement).

### 5.5 Application connection [R, grep]
`VisualExecutionInspector` is imported only by the e2e harness and its own test/spec. `captureTrace` is called only from the harness. **No learner-facing page (Coding Club, Python Academy, Art Studio preview) uses the inspector, for any of the three runtimes.** The user's requirement, connection to representative learner-facing pathways for all three, is unmet. Full Python Academy conversion was not required; a connected representative pathway was.

## 6. DB1-DB6 verdicts (verified against implementation)
| ID | Blocker | Verdict | Basis |
|---|---|---|---|
| DB1 | before/after semantics | **NOT RESOLVED** | Declared everywhere; Python implements next-line/before-state; Pseudocode correct; Art has no line. Cross-runtime inconsistency |
| DB2 | source/input/session identity, stale invalidation | **RESOLVED in code, partly** | `isTraceStale` and banner/credit block work in the component [R]; hash is 2x32-bit FNV (collision-prone, called a hash not an integrity proof); identity can be forged by learner code (5.1) so it is not integrity |
| DB3 | safe value representation | **PARTIALLY RESOLVED** | No user `__repr__`, no `id()` leak, previews capped; dict order wrong, mutation beyond 120 chars invisible, trace forgeable |
| DB4 | prediction checkpoint across all navigation | **NOT RESOLVED** | Scrubber and End bypass the gate and expose the answer; string case-folding wrong |
| DB5 | complete/truncated/failed/timed-out/cancelled | **PARTIALLY RESOLVED** | Five states exist, truncation marker works for Python/Pseudocode/Art; timeout/cancel/truncated-then-error lose partial frames; Python error reports `ok:true`; `settrace(None)` yields falsely `complete` |
| DB6 | scope, reference identity, collection mutation | **PARTIALLY RESOLVED** | Alias identity correct; scope/changed flags and locals-versus-stack wrong across calls; truncated-preview change detection; dict order |

## 7. Authoring Kit v2.11 [R]
- Archive: raw SHA-256 `157458d3f89d7f4ba93caf83cfd6191ca1a401d92cf63ed1521c86ea6f93a7ed` matches the report and the sidecar; 183 entries (181 manifest files + manifest + checksum file); internal `CHECKSUMS.sha256`: 182 checked, 0 mismatched, 0 missing.
- Preservation: v2.9 `14cbb7ae...`, v2.10 `f5b4b17b...`, v2.10r2 `b1f46a25...` re-hashed from the branch and unchanged; manifest records v2.9 and v2.10r2 hashes. Packaging note (refinement): `unzip` warns the archive uses backslash path separators (Windows-style); extraction works but this is a portability defect to fix at the exporter.
- The addendum is accurate on limits and tiers but **over-claims capabilities**: "Python ... flags random/time/uuid", "branches, loops, OUTPUT, PROCEDURE/FUNCTION calls" for Pseudocode, "zero widening", and "Python/Pseudocode/Art standardized `after-line`". Python is not after-line, Python has no branch/loop/output frames, Pseudocode does not trace loop bodies or function calls, Art has no loop-iter.
- The "lesson JSON example" `v2.11/examples/phase-b-visual-execution-example.json` is **not a lesson and not schema-validated**: it is a bespoke object (`schemaVersion: authoring-kit/2.11-phase-b-example`). There is no lesson-interactive type for visual execution in `interactive-schema.ts` (grep: none), so no lesson can reach the inspector through the lesson pathway and the example is not supported by a rendering pathway. Its `sourceRevisionHash` is the placeholder `0000000000000000`.
- Test commands in the addendum run, and the third (`playwright ... visual-execution-phase-b.spec.ts`) is local-only (not in CI).
- KIT-N1: disposition text is accurate (geometry minEngineVersion requires `allowDevOnlyEngines` in preview). SCHEMA-IM1: the enum guard is present and its oracle test passes; I accept it as resolved for the geometry schema. Reproducibility of the kit build beyond hash/manifest [U].
- Verdict: archive integrity PASS; content accuracy FAIL (over-claims, unsupported example).

## 8. Educational expert assessment (fresh; not inherited from Phase A)
Method: expert reading of the actual frames, captions, hints and outcome tiers produced by the implementation. This is **expert assessment, not empirical pilot validation** (none performed). Denominators are the runs I executed: Python 20 programs, Pseudocode 9, Art 24 programs (510 frames), one checkpoint scenario, 4 outcome tiers.

| Dimension | Result |
|---|---|
| Programming/trace-state accuracy | Python: values correct but line/scope/dict-order defects in 11 of 20 programs (any with a call, dict, class, or mutation after truncation); Pseudocode: finals 9/9 but loop/function steps not shown; Art 510/510 positions. Requirement 100%: **not met** |
| Mathematical accuracy | Art positions and headings 510/510; factorial values 4 of 4 correct; **met for what is shown** |
| Answer accuracy | Checkpoint matching wrong for case (`ABC` accepted for `abc`) and number forms: **not met** |
| Schema accuracy | Trace schema validates produced traces; example JSON not a lesson schema: **not met for the lesson pathway** |
| Predict-Execute-Observe-Explain-Apply | Predict/Execute/Observe supported in the harness; Explain captions are generic ("Line 3 (line)"); Apply absent; and the predict gate is bypassable: **not met** |
| Premature disclosure | Bypass through End/scrubber reveals answers; hint text itself ("Add the values currently stored...") is acceptable: **not met** |
| Guided versus independent versus mastery | Labels are honest and well worded; tier logic works when the gate holds; no mastery ledger exists: **met as labelling** |
| Incomplete/unverified trace credit | Stale and non-complete traces blocked; but forged/untraced `complete` traces are credited: **not met** |
| Age-appropriateness / explanation clarity | Pseudocode and Art labels clear; Python labels like "Line 1 (call)" and `<function object>` are not age-appropriate: below 95% |
No dimension is certifiable at greater than 95% on the evidence; denominators are small and Gemini supplied no educational scoring of its own for Phase B.

## 9. Findings by severity
**Blockers (must fix before acceptance):**
1. B1 TypeScript ratchet failure on the exact SHA (356 > 351); CI `verify` red.
2. B2 DB4 gate bypass via scrubber and End key, with answer disclosure.
3. B3 DB1 Python semantics: next-line/before-state, inconsistent with declared after-line and with Pseudocode.
4. B4 Python locals/scope mismatch on calls plus spurious `changed` flags (DB6).
5. B5 No learner-facing pathway connects the inspector for any runtime; no real-Pyodide trace test exists (verification gap, not just code gap).
6. B6 Prediction matching accuracy (case-folded strings credited; numeric forms).
7. B7 Trace integrity: forgery and `settrace(None)` produce credited "complete" traces; `captureTrace` returns `ok:true` for a failing program; truncated-then-error loses the trace and leaks raw sentinel JSON to learner output.

**High:** Pseudocode does not trace loop bodies, branches or function calls though documented; Python has no branch/loop/output frames; Art `loop-iter`/line never emitted; kit over-claims; example JSON unsupported; Phase B browser spec not in CI.
**Medium:** Dict order wrong; truncated-preview change blindness; partial frames lost on timeout/cancel; 2x32-bit FNV hash described as identity; kit zip backslash separators; Python captions not age-appropriate.
**Refinements:** failed-trace prediction (error-as-lesson); `byteSize`, step sequence and status/frame consistency checks in the sanitizer; hardcoded literal-120 typing; V1-V24 against traced runs [U].

## 10. Required corrections (for Gemini, GEMINI_BUILD unless noted)
Fix the five type errors and restore ratchet green; gate all navigation (scrubber, End, Play, URL) by `highestRevealedStep < checkpoint` and re-lock on reset; make Python emit true after-line frames with per-frame locals and independent scope baselines, `output`/branch/loop frames or remove the claim; preserve insertion order for dicts; detect change on full value; fix prediction normalisation (type-aware); integrity: detect tracer removal (verify frame count/last line against source or a tamper-resistant channel) and never credit a trace the sandbox cannot attest; report error status honestly; trace Pseudocode loop bodies and calls or narrow the documentation; wire the inspector to one representative pathway per runtime; add a real-Pyodide trace test and add the Phase B spec to CI; correct the kit and example. `7bf8dba9` needs merging into the feature line or an explicit statement of why it is separate.

## 11. D-053 continuation (separate)
- R1 (`d6d6bb68`, 10/10 emulator tests) accepted within its verified scope. Lifecycle implications recorded: conflicting-profile precedence is staff > users > students > parents with no fall-through; a surviving `users/{uid}` document restores access after `staff/{uid}` removal, so offboarding must remove all profile documents and claims.
- R2 (authenticated page workflows), R3 (remaining collections) and R4 (aggregate-only legacy script preparation) are **not started** in this cycle; time was spent on the Phase B runtime verification. G2, G5, G6 remain open. No production data, rules deployment or ownership assessment was performed.

## 12. Constraints respected
No Phase C work, no fixed-version merge, no promotion, no seeding, no narration spend, no production access, no new downloads. Audit harnesses were temporary and removed; nothing from them is committed except the two evidence JSON files.
