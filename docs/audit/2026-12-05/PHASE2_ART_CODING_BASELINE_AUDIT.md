# Phase II — Independent Art Studio and Coding Platform Baseline Audit

Auditor: Claude (Independent Auditor). Date: 2026-12-05. Branch inspected: `student-enrichment-step5h-art-coding-foundation` (working tree as found; `git` was not available in this shell, so commit SHAs were not recorded — **ChatGPT/Gemini must supply the SHA this baseline applies to**).
Addressed to: ChatGPT (Technical Coordinator). Register: [`PHASE2_DEFECT_REGISTER.csv`](PHASE2_DEFECT_REGISTER.csv) (25 findings, IDs `P2A-001…025`, each classified under the coordination protocol; not yet merged into `docs/CONSOLIDATED_DEFECT_REGISTER.csv` to avoid a write conflict with Gemini — merge on ChatGPT's instruction).
Evidence script: [`evidence/art-engine-probe.ts`](evidence/art-engine-probe.ts) (`npx tsx docs/audit/2026-12-05/evidence/art-engine-probe.ts`).

**No repository source file was modified. No deployment, promotion or release was approved or performed.**

## 1. Headline

Gemini's Step 5H foundation (turtle engine, execution contract, pilot projects, `ArtCodingStudio`) is **already in the working tree** and is architecturally sound (pure-TypeScript AST interpreter, no `eval`/`new Function`, no Firestore or network access, lazy-loaded). But it **does not meet the 100 % mathematical / answer / schema accuracy bar or the >95 % educational-quality bar** in its current state:

| Gate | Result |
|---|---|
| Interpreter resource limits | **Fail** — empty nested Repeat bypasses the step cap (P2A-001, High) |
| Mathematical accuracy of drawing | **Fail** — silent coordinate clamping distorts shapes while reporting success (P2A-003, High) |
| Educational correctness of pilot content | **Fail** — 4 of 6 projects are solved before the learner acts; the star grader accepts a pentagon (P2A-002, High) |
| Schema accuracy | **Fail** — pilot coding challenges use `expectedOutput`, schema requires `expectedStdout` (P2A-011) |
| Automated test coverage of new code | **Fail** — zero tests, nothing in CI (P2A-012) |

I will not state an educational-quality percentage: the evidence needed to justify one (browser, mobile, screen reader, learner-facing walkthrough) does not exist yet. The gate is **not met**.

## 2. What exists and must not be rebuilt (verified)

| Asset | Verified |
|---|---|
| Python sandbox (`src/lib/python-runner.ts`): `sandbox="allow-scripts"` without `allow-same-origin`, CSP `default-src 'none'`, `connect-src` only Pyodide path, worker refuses to start unless `self.origin === 'null'`, parent accepts only messages from its own frame, output/image/size caps, destroy-the-iframe cancellation | Read in full; `python-runner.sandbox.test.ts` + `stdin.test.ts` pass |
| SQL practice engine | `igcse-sql-engine.test.ts` passes (6) |
| SVG sanitiser and architecture boundaries (core school routes import no enrichment engines) | `svg-sanitizer.test.ts`, `architecture-boundaries.test.ts` pass (5) |
| Coding Club gate | `coding-club/layout.tsx` wraps all tabs in `StudentEnrichmentGate` (client gate; the real boundary is Firestore/server) |
| Credit spending | `checkAndSpendCredits` enforces `requireSchoolMember(schoolId)` — tenant authorisation is real |
| Art & Turtle Studio design | Editor/engine separation, Play/Step/Stop/Reset, reduced-motion handling, lazy load via `next/dynamic`, zero Firestore writes — **keep and fix, do not rewrite** |

Test run: 5 files, 23 tests, all passing (vitest 3.2.7).
Not verified: the claimed 43 Logic Lab missions and 73 Python Academy entries (counts and answer keys were **not** audited this pass).

## 3. Defects by objective (full detail in the register)

**3.1 Execution security and sandbox (objective 3).** No exploitable escape found by reading. Weaknesses: result forgery through the worker global (P2A-009, Medium, needs browser PoC), no pre-start timeout so a stalled package load hangs a run (P2A-008), Pyodide loaded without integrity check (P2A-022). `BlocklyEditor.tsx` with `new Function` remains orphaned and unreachable (P2A-021, Low) — correctly not revived.

**3.2 Tenant isolation / authorisation (objective 4).** `junior_art_quests` is readable by every signed-in user and filtered in the browser (P2A-007, Medium, `CLAUDE_FIX`). Game Zone / think-tank AI flows verify school membership but not role, release restriction, input size, or a shared cap (P2A-019). Game Zone XP/score is written by the browser. `student_progress` self-writes are field-restricted (good) but unvalidated, so completion arrays are self-assertable.

**3.3 Drawing correctness and determinism (objective 5).** The engine is deterministic (no randomness, same input → same trace). Correctness defects: silent clamp (P2A-003), closure grader (P2A-013), preview mismatch (P2A-016). Verified correct: heading convention (0° = East, left = +), 2-decimal rounding keeps a hexagon closed, pilot Square/Hexagon/Diamond/Rosette solutions produce the intended geometry, Python/pseudocode emitters map every command.

**3.4 Cancellation and limits (objective 6).** Engine: P2A-001. Python: no user Stop, shared single worker (P2A-010). Unmeasured: memory exhaustion inside Pyodide (OOM behaviour of the sandboxed frame needs a browser test).

**3.5 Mobile, accessibility, keyboard (objective 7).** Not browser-tested. Code-level defects: negative numbers cannot be typed (P2A-014), no add-inside-Repeat/undo (P2A-015), colour-only pass/fail and contradictory "Mastered" after Reset (P2A-017), Nursery Bloom canvas has no keyboard path and unnamed swatches. Positive: Step/Play controls are real buttons with labelled inputs and move-up/move-down alternatives to drag.

**3.6 Performance and cost (objective 8).** Turtle code adds no Firestore traffic. Hub imports three lab pages statically and may boot Pyodide for unvisited tabs (P2A-025, unmeasured). Whole-collection read of `junior_art_quests` (P2A-007). **No compressed-transfer measurement was taken** — required by the Step 5H policy.

**3.7 Educational suitability and originality (objective 9).** Pilot content is original and well structured (Understand → Predict → Experiment → Explain → Master) and the three coding-challenge solutions/expected outputs are arithmetically correct (hand-checked: 24, 36, Distinction/Pass/Retry boundaries, 12, 30, 0). But P2A-002 (pre-solved projects), P2A-015 (impossible extensions), P2A-011 (schema/consumer). NaCCA/Cambridge mapping is claimed by tier label only; **no indicator-level matrix exists** — do not claim coverage.

**3.8 Regression risk of the proposed upgrade (objective 10).**
1. Touching `python-runner.ts` for Stop/cancel (P2A-010) risks the security gate and Python Academy/Logic Lab/InlineCodePlayground — requires `JOINT_REVIEW` and re-running the sandbox tests.
2. Nursery Bloom is a 522 KB monolith: any edit risks unrelated tabs; use a separate extracted canvas module, not in-place surgery.
3. Removing Blockly/p5 packages changes the lockfile — `npm ci` gate must stay green.
4. Changing clamp/limit behaviour changes learner-visible results — log it in the progress file (protocol §3.4).
5. Game Zone XP integration must not add per-run Firestore writes (policy 7).

**3.9 Compatibility with the future visual-programming strategy (objective 11).** Compatible: JSON AST + validator + interpreter + trace event contract is the right shape for Grid Navigator and Blocks. Required before building on it: fix P2A-001/003/013 (the contract's safety and correctness guarantees), unify the command-type source (P2A-024), supply a Stop contract (P2A-010), and add per-run loop budgets that apply to all interpreters.

## 4. Positive findings

No `eval` in new code; per-command validation of types, ranges, colour format; node and nesting caps; deterministic execution with rich trace; reduced-motion respected; no AI or Firestore in the drawing path; `ArtCodingStudio` has accessible control names and live status; solution programs for Square, Hexagon, Diamond, Rosette, Star all draw the intended shape.

## 5. Not examined (explicit)

Browser/mobile/real-device behaviour of either Art Studio; screen reader; bundle and network measurement; Pyodide result-forgery PoC; memory-exhaustion behaviour; Logic Lab/Python Academy mission content and answer keys; `InlineCodePlayground`; the Pseudocode runner; `generateBooleanPuzzle` hard-mode types 2–4 and BinaryCodeBreaker; Firestore emulator for `junior_art_quests`; whether the new files are committed/untracked; Game Zone "orphaned lobby" reachability (only `start-game-dialog.tsx` was seen).

## 6. Proposed acceptance criteria for auditing Gemini's implementation

An item passes only with evidence recorded in the register.

1. **Engine safety:** P2A-001 repro finishes in < 100 ms with a clear limit message; fuzz (≥ 10,000 random ASTs incl. deep/empty/huge) never exceeds 250 ms, never throws.
2. **Mathematical accuracy 100 %:** independent trigonometric oracle (not calling the engine) for regular n-gons n = 3…12, star polygons {5/2},{7/3}, spiral and rosette vertices to ±0.01; no silent clamp; out-of-bounds is explicit.
3. **Grader accuracy 100 %:** for every project the starter fails and the intended solution passes, and a set of ≥ 5 plausible wrong answers per project all fail (out-and-back, pentagon-for-star, wrong colour count, open polygon).
4. **Schema accuracy 100 %:** every pilot challenge/project validates through the repository validators; every challenge solution passes all public tests in the real sandbox and every starter fails at least one.
5. **Educational quality > 95 %:** rubric scores (≥ 6 dimensions: curriculum alignment, correctness, progression, misconception targeting, feedback quality, originality) by two reviewers with a written curriculum mapping to NaCCA/Cambridge indicators; any dimension < 95 % blocks.
6. **Accessibility:** axe clean (Chromium, WebKit, 360 px), keyboard-only completion of one project per tier, text (not colour-only) pass/fail, touch targets ≥ 24 px, screen-reader walkthrough recorded.
7. **Art Studio (Nursery Bloom):** truthful save, correct coordinates at 3 CSS scales and DPR 1/2, no wipe on tab change, undo/redo, school-scoped storage if persisted, emulator rules tests.
8. **Python runner (if touched):** sandbox tests unchanged and green; new tests for pre-start timeout, per-run cancel, forged-result rejection.
9. **Cost/perf:** measured compressed JS per route recorded; zero new Firestore reads/writes per run/step; zero paid AI calls.
10. **Gates:** `foundation-verification.yml` green, TypeScript ratchet not worsened, architecture-boundaries test green.

## 7. Seven-section checkpoint summary (protocol §6)

1. **Gemini status:** foundation files present and unreviewed by tests; next assignment unchanged (finish 5H foundation) but fix P2A-001/002/003/011/012 first.
2. **Claude status:** baseline complete as scoped above; next = audit Gemini's SHA against section 6, plus the browser/mobile/a11y/forgery verifications listed in section 5.
3. **Defects corrected by Claude:** none (baseline only; no files edited).
4. **Transferred to Gemini:** P2A-001…006, 011…018 (specs in the register).
5. **Outstanding verification:** section 5.
6. **Git integration:** nothing committed or pushed by this audit; new files are under `docs/audit/2026-12-05/` only.
7. **Production:** no deployment, promotion or release approval given; Student Enrichment remains Under Construction; promotion is the owner's manual action.
