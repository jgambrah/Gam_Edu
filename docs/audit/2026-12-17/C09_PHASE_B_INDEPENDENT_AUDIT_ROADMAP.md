# C-09 Phase B Independent Audit Roadmap (Step 5H Phase B: Shared Visual Execution)

Planning only. No Phase B code is written or authorised by this document. Reviewed against Gemini's plan `docs/audit/2026-12-17/G03_PHASE_B_SHARED_VISUAL_EXECUTION_PLAN.md` and `docs/PHASE_B_COORDINATOR_REVIEW_PACKAGE.md` (branch `docs/g03-continuity-d053-design-phase-b-plan`, `b4759152`). Baseline for all comparisons: `b3c4d515` (application) plus `ef065a27` (docs/tooling).

## 1. Gaps and ambiguities in Gemini's plan to settle before implementation (audit review of the plan)
1. **Determinism of Python tracing**: `sys.settrace` frames include memory addresses, set/dict ordering and float repr; the plan must define a canonical value-preview function and forbid `id()`/address leakage.
2. **Cap semantics**: `MAX_TRACE_STEPS=500` needs a stated truncation behaviour (marker frame, never silent) and equal behaviour in Python, pseudocode and Art Studio.
3. **Tracing inside the sandbox**: instrumentation must not widen the opaque-origin worker surface; the trace payload crosses `postMessage` and needs schema validation, size caps and structured-clone-only data on receipt.
4. **Replay state**: the stepper replays a captured trace; the plan must say whether learner edits invalidate it, and whether Predict checkpoints are stored (the plan says zero Firestore writes; keep it).
5. **Mastery semantics**: Predict Next State must use the v2.10 labels (guided vs independent) and must not count as independent mastery after a hint or reveal.
6. **Gate wording** requires Firefox/WebKit execution; I will record executed vs not executed per browser, never infer.
7. **Authoring kit**: the plan says "no downgrade of v2.9"; v2.10r2 is the current base, so the additive schema change must ship as v2.11 with an updated example validated by the runtime validator (the K4 lesson).

## 2. Audit dimensions, controls and acceptance criteria
Every dimension needs at least one **positive control** (a case that must pass) and one **negative control** (a case that must be rejected or must fail visibly). A gate with no failing negative control is not accepted.
| Dimension | Independent method | Positive control | Negative control | Acceptance criterion |
|---|---|---|---|---|
| Execution accuracy | My own reference tracer (separate implementation, not imported) over 100+ fixtures: loops, conditionals, list/dict mutation, functions, recursion, string ops, ZeroDivision, IndexError, KeyError; plus 400 seeded random programs | engine locals/stdout equal oracle at every step | mutated engine output (wrong value, off-by-one line) must be flagged by the oracle | 100% step/variable/line/stdout equality; 0 mismatches |
| Trace integrity | Schema validator on every emitted frame; checks on bounds (500 steps, 24 locals, 120 chars, depth 16, 32 diff items, 200,000 stdout) | in-bound frame accepted | frame exceeding each cap, wrong `eventKind`, non-finite numbers, extra fields rejected | 100% of caps enforced; truncation marker present, never silent |
| Deterministic replay | Run the same program 20 times, in Chromium and (if executable) WebKit/Firefox; compare canonical hashes of the trace | identical hash | program using `random`/time/`id()` must be handled per spec (seeded or flagged), never silently differ | 100% identical hashes for deterministic programs |
| State consistency | Step forward N, back N, jump, reset, play/pause; state at index k independent of path | same state at k from any path | corrupted index / out-of-range jump clamps without crash | 100% path independence on random walks (1000 per program class) |
| Pedagogical quality | Expert rubric (same D-dimension style as Art Studio) over every shipped example; Predict checkpoints do not disclose the answer before the learner commits | prediction hidden until commit | reveal-before-commit case must not credit mastery | >95% per applicable dimension on denominators I state; 100% answer accuracy; empirical validation kept separate |
| Accessibility | axe at 1280/768/360 in executable browsers; keyboard-only run; focus order; `aria-live` behaviour; colour-independent "updated" badge; reduced motion | all controls reachable, 0 axe A/AA violations | removing the badge text / label must fail the check (control) | 0 violations; targets at least 44x44 for the new controls (24px minimum is AA, 44 is stated by Gemini and will be measured); screen reader not performed unless a person does it (stated) |
| Performance | Throttled-CPU timing on a school-class device profile; bundle bytes of the lazy chunk; memory over 500-step traces | within stated budgets | an oversized trace must degrade gracefully, not freeze | Budgets set by Gemini before testing; no main-thread block over 200 ms; no change to core route bundles |
| Sandbox boundaries | Full V1-V24 adversarial suite plus manifest gate rerun; new probes: trace payload forging, huge `repr`, `__repr__` side effects/recursion, `settrace` escape attempts, `sys.modules` tampering | existing suite 30/30 | each new probe must be contained, and the harness self-test must still fail closed | 100% mandatory cases pass in all executed browsers; 256 MiB ceiling preserved; no cookies/IndexedDB/Cache/auth reachable |
| Backward compatibility | Existing `ExecutionTraceEvent` consumers; Art Studio, Python runner, pseudocode runner tests; golden comparison of the six original Art projects; v1.9/v1.10 package parity | existing suites unchanged | a consumer given a frame-less trace must still work | Zero regression in existing test suites; `ExecutionTraceEvent` type unchanged; package hashes unchanged |
| Authoring kit compatibility | Kit v2.11 candidate: examples validated by `assertValidLessonInteractives`; checksums, manifest, sidecar, canonical LF hash; exporter parity | valid example accepted | invalid shape rejected; unknown fields rejected | Every documented command, path and identifier exists; 100% examples schema-valid; v2.9/v2.10r2 archives unchanged |
| Architecture/security boundary | `architecture-boundaries.test.ts` and `svg-sanitizer.test.ts` (AGENTS.md); import scan for core school-management modules; release-flag untouched | tests pass | an injected import into `finance` must fail the test | 0 core-route imports; Student Enrichment still Under Construction |

## 3. Stage gates
1. **G-B0 plan review**: Gemini answers section 1; I confirm. No code before owner authorisation.
2. **G-B1 contract and schema**: frame type, validator, caps, truncation marker; contract tests with negative controls.
3. **G-B2 tracer** (Python in sandbox, pseudocode, Art Studio): oracle and replay determinism.
4. **G-B3 stepper and inspector UI**: state consistency, accessibility, mobile.
5. **G-B4 feedback and mastery labelling**: pedagogy and non-disclosure.
6. **G-B5 integration**: CI (7-job foundation workflow plus new jobs), kit v2.11, exit audit.
Each stage is audited at a frozen exact SHA; no stage depends on an unreleased D-053 change.

## 4. Evidence rules
Exact SHA and CI run recorded; browsers executed vs not executed listed; artifacts unreadable stated; denominators given for every score; no score invented; empirical validation (teacher, learner, cultural) tracked apart from expert assessment.

## 5. Preconditions
Coordinator review of C-08/C-09, explicit owner authorisation to start Phase B, and no change to production restrictions.

## 6. Status at C-12 final (2026-12-17)
- G-B1 contract/schema: trace contract and sanitizer accepted; **lesson schema keys (`predictionCheckpoint`, `enableVisualTrace`) not validated** and the preview gate is bypassable without `minEngineVersion`. Open.
- G-B2 tracer: Pseudocode accepted (12/12). Python **not accepted**: call-line timing, loop-exit count, branch outcome, exception presentation, learner-editable trace. Art: line mapping accepted (510/510); nested-repeat iteration captions wrong (224/415).
- G-B3 inspector UI: DB4 gate accepted in a real browser for both languages through the lesson player.
- G-B4 feedback/mastery: labels honest; retry-to-independent and forged-complete credit open.
- G-B5 integration: CI 7/7 accepted (run #157). Kit v2.11r2 integrity accepted, content not. Python Academy traced mode regression open. Art Studio browser verification and Next.js-route verification not executed.
- Next gate: one corrective iteration closing C-12 blockers 1-7 and the High items, then a re-run of `evidence/harness/c12-*` on the exact SHA. Phase C remains unauthorised until that passes.