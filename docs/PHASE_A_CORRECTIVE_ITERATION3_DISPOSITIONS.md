# GAM EDU — Phase A Corrective Iteration 3: Final Refinement Dispositions & Acceptance Evidence

**Branch:** `phase-a/corrective-iteration-3`  
**Preceding Frozen Baseline:** `f347bdb4e895c1867c897e1b5603161bcdea5596` (earlier `e1e8e1f52080af2d8520ef1677af842dbe899189` / `7b9a951bf02e4e9b94b515a39a08e07a23ee8c8a`)  
**Date:** 2026-12-10  
**Author:** Gemini (Primary Developer) — prepared for Claude (Independent Auditor), ChatGPT (Technical Coordinator), and Owner review.

---

## 1. Joint Security Architecture & Threat-Model Disposition (P2A-093 & P2A-097)

| Layer | Mechanism | Enforceability | Residual Limitation |
| :--- | :--- | :--- | :--- |
| **Browser Origin & Network Boundary (Primary)** | Opaque-origin sandboxed `<iframe sandbox="allow-scripts">` (never `allow-same-origin`) + strict CSP (`default-src 'none'`, `connect-src https://cdn.jsdelivr.net/pyodide/`, `worker-src blob:`) | **Enforceable browser boundary** (Chromium, WebKit, Firefox) | Relies on browser engine sandbox integrity |
| **Result Authenticity & Lifecycle (Primary)** | Private `MessageChannel` port + per-session & per-run tokens inside private JS closure (`Object.create(null)` messages) + unconditional per-run worker/iframe destruction + hard `timeoutMs` | **Enforceable host-controlled boundary** (30/30 mandatory adversarial objectives incl. `NW1`, **v3.2 harness `3012d34c`**, LF SHA-256 `644323b8d00ac97341e1b1f7a21c5a1f753f226e70dbb950f3b8ebb4e50a90da`) | Formative practice `validation` remains non-authoritative for consequential exams |
| **Worker Resource Controls (Secondary)** | Aggregate 256 MiB `WebAssembly.Memory`/`.grow()` cap, 64/128 MiB `ArrayBuffer`/TypedArray caps, and **P2A-097** permanent non-configurable `undefined` on `Worker`, `SharedWorker`, `ServiceWorker`, `BroadcastChannel`, and `importScripts` | **Enforceable for guarded APIs & nested realms** (P2A-097 independently verified by Claude in Chromium & WebKit; Firefox pending Linux CI) | Plain JS heap objects/strings have no browser `RLIMIT_AS`; bounded by bridge block, `timeoutMs`, and per-run destruction |
| **Python Import Bridge Guard (Defence-in-Depth — P2A-093 G5 Fixed)** | Native-JS `Object.freeze({ find_spec })` on `sys.meta_path[0]` + native-JS `sys.addaudithook` callback + private JS-array module stashing (`js`, `pyodide_js`, `_pyodide_core`, `pyodide.ffi`) | **Defence-in-depth** — zero Python `__closure__` cells (`CLOSURES:0`), zero frame-local `_stashed` dicts, survives `sys.meta_path.clear()` | Treated explicitly as defence-in-depth, NOT as a standalone substitute for browser origin/channel isolation |

---

## 2. P2A-101 — Top-Level `await` Compatibility Disposition & Coding Platform Roadmap

- **Observed Behaviour:** Moving `_run` from `pyodide.code.eval_code_async` to pure CPython `exec(compile(_src, '<exec>', 'exec'), _ns)` eliminated `pyodide.code` internals from the learner execution frame, with the side effect that bare top-level `await` raises `SyntaxError: 'await' outside function`.
- **Learner-Facing Error Guidance (Implemented & Browser-Verified):** `friendlyError()` in `src/lib/python-runner.ts` intercepts `SyntaxError: 'await' outside (?:async )?function` and appends: `"Top-level 'await' is not supported in this synchronous Python sandbox; use standard synchronous Python functions instead."`
- **Compatibility Verification:** Zero lessons in `python-academy-data.ts` (63 core lessons) and zero missions in `python-ch8-missions.ts` (9 IGCSE Ch8 challenges) use top-level `await`. Real-browser Chromium 159 verification confirmed that `import asyncio; await asyncio.sleep(0)` returns the exact learner-facing guidance cleanly.
- **Coding Platform Roadmap Entry (Future Phase):** If a future Senior/Cambridge A-Level module introduces asynchronous Python (`asyncio` / `async` / `await`), design a dedicated opt-in async execution mode with bounded event-loop ticks and without exposing `pyodide_js`/`js` bridge objects to learner frames.

---

## 3. P2A-085 — Tightened Construction Grader Tolerances (`±0.5 px`)

- Added orientation-invariant `expectedBoundingDims?: { major: number; minor: number; tolerancePx?: number }` (default `±0.5 px`) to `ArtChallengeGoal` and `gradeArtProgram` in `src/lib/art-studio/turtle-engine.ts`.
- **P1 Transfer (`120 × 60` Rectangle):** Tightened from `[115..125] × [55..65]` to `expectedBoundingDims: { major: 120, minor: 60, tolerancePx: 0.5 }` — accepts valid `120×60` and rotated `60×120` (both CW and CCW winding) while rejecting `121×60` and `120×61`.
- **P5 Transfer (`120 × 100` Right Triangle Q2–Q4):** Tightened bounding box to `[119.5..120.5] × [99.5..100.5]`.
- **P6 Main (`3 × 70px` tiles, `10px` gaps):** Tightened gap tolerance to `9.5..10.5 px` and span to `229.5..230.5 × 69.5..70.5 px`.
- **P6 Transfer (`2 × 60px` tiles, `20px` gap):** Tightened gap tolerance to `19.5..20.5 px` and span to `139.5..140.5 × 59.5..60.5 px` (rejects `22px` gap mutant).
- **P2A-106 Disposition:** Closed at developer level by orientation-invariant `expectedBoundingDims` (P1 transfer accepts `120×60` and rotated `60×120`, rejects `121×60` & `120×61`) and tightened `±0.5 px` P6 gap windows matching learner-facing exact gaps (`10px` main, `20px` transfer).
- **P2A-107 Disposition (Orientation-Independent Side Length):** Closed at developer level — added `expectedSideLengthPx?: { target: number; tolerancePx?: number }` (Euclidean segment length, invariant to rotation) in `turtle-engine.ts` and applied `{ target: 75, tolerancePx: 0.5 }` to P2 transfer and `{ target: 55, tolerancePx: 0.5 }` to P4 transfer (replacing axis-aligned `expectedBoundingDims` on P4). Regression tests confirm rotated side-75 pentagons (27°) and rotated side-55 octagons (22.5°) PASS while wrong sizes (`65`/`85` on P2, `45`/`65` on P4) FAIL.
- **P2A-108 Disposition:** Adopted Claude's independently verified **v3.2 harness** (`docs/audit/2026-12-05/evidence/python-sandbox-adv.mjs`) and **manifest** (`scripts/audit/python-adversarial-manifest.json`) verbatim from `audit/phaseA-integration-preview-p2a097` (`3012d34c4c6cc7ba7eaa9d5839c6d217edc6ec6a`), verified LF SHA-256 `644323b8d00ac97341e1b1f7a21c5a1f753f226e70dbb950f3b8ebb4e50a90da`.
- **P2A-109 Disposition (`JOINT_REVIEW`):** Preserved `pending-verification` status; no local PDF substitution performed. Awaiting owner-supplied registered final curriculum PDFs for Claude's substantive verification.
- **P2A-110 Disposition:** Closed at developer level — removed the 9/9 second-longest MCQ pattern across BOTH primary (`conceptualCheck`) and reassessment (`reassessmentCheck`) pools. Verified length-rank distributions across ranks 1..4: Primary `[2, 2, 3, 2]`, Reassessment `[2, 1, 3, 3]` (completely uninformative to length-based guessing).
- **P2A-111 Disposition:** Closed at developer level — rewrote `explainPrompt` for P1, P2, P3, P5, and P9 so none can be answered by repeating visible `Understand`/`Key Takeaway` text; every prompt requires prediction, error diagnosis, comparison of alternatives, or coordinate/design transfer.
- **P2A-112 Disposition:** Closed at developer level & browser-verified (Chromium 159) — added explicit `friendlyError()` guidance for `RuntimeError: asyncio.run() cannot be called from a running event loop` alongside top-level `await`, accurately explaining the synchronous browser sandbox and future Coding Platform async roadmap.

---

## 4. Second-Rater Findings Reconciliation (SR-01 through SR-10)

| ID | Finding | Status | Exact Evidence (`art-studio-phase-a/1.5`) |
| :--- | :--- | :--- | :--- |
| **SR-01** | P2 pentagon worked-example & transfer duplication | **Developer-tested** | P2 `workedExample` replaced with Square (90°/90°) & Regular Octagon (135°/45°); zero pentagon or `120°` mention; asserted in `pilot-projects-educational.test.ts`. |
| **SR-02** | P6 Hint 2 premature numerical answer disclosure (`x = 40`) | **Developer-tested** | P6 `progressiveHints[1]` rewritten to guide `left edge + tile width + gap` without stating `x = 40`; asserted in `pilot-projects-educational.test.ts`. |
| **SR-03** | P2 starter-specific turn-count inconsistency | **Developer-tested** | P2 `progressiveHints[0]` accurately notes 2 starter 60° turns = 120° across 3 sides (not 3 turns). |
| **SR-04** | P3 rotational vs reflection symmetry | **Developer-tested** | P3 `understand`, `conceptualCheck`, and `reassessmentCheck` explicitly distinguish 4-way spin + 4 mirror lines (outline) vs 1 full 360° spin + 1 diagonal fold line (2-colour adjacent arms), while keeping Primary FK < 6.0. |
| **SR-05** | P3 conditional Forward/Backward explanation | **Developer-tested** | P3 `understand` & `workedExample.takeaway` qualify Forward followed **immediately** by Backward (**with no turn in between**). |
| **SR-06** | Mathematical qualifications for polygon turning statements | **Developer-tested** | P4 `understand` & `workedExample` specify **simple convex regular polygons**. |
| **SR-07** | Outer-loop rotation vs total accumulated turning | **Developer-tested** | P7 & P9 explicitly distinguish outer-loop rotation (`360°` across outer repeats) from inner closed-shape accumulated turning (`360°` per inner shape). |
| **SR-08** | Age-appropriate explanation of `gcd` | **Developer-tested** | P8 `masterExtension` defines `gcd(n, k)` plainly as the greatest common factor (largest whole number dividing both `n` and `k` evenly). |
| **SR-09** | Cross-resource transfer-answer duplication | **Developer-tested** | Audited all 9 projects across `understand`, `workedExample`, `progressiveHints[0..1]`, `debugTip`, `conceptualCheck`, `reassessmentCheck`, `explainPrompt`, and `independentChallenge`; zero transfer answers duplicated. |
| **SR-10** | Official curriculum verification | **Implemented / Pending independent verification** | Resolvable in-tree `docs/curriculum/CURRICULUM_VERIFICATION_RECORD_V1.md` with official NaCCA Sept 2020 JHS Computing & Math citations, page references, and explicit enrichment separation; learner UI remains `pending-verification` until independent sign-off. |

---

## 5. Educational Package `art-studio-phase-a/1.9` (Superseding `1.8` After P2A-119 MCQ Closure, C1–C8 Curriculum Reconciliation & F1–F4 Firefox CI Enablement)

- **Raw JSON Export:** `docs/art-studio-phase-a-package.json` (`schemaVersion: "art-studio-phase-a/1.9"`)
- **JSON SHA-256 (LF UTF-8):** `baf1d195f069b084445c93835d7e7069444b1d144cbc722c7ab507ca82781c85`
- **Standalone Markdown Second-Rater Package:** `docs/ART_STUDIO_SECOND_RATER_PACKAGE_V1_9.md` (1:1 parity with JSON export; `v1.8` preserved at `f347bdb4`, `v1.7` at `4de9f378`, `v1.6` at `fc934048`, `v1.5` at `98869b00`).
- **Changes `v1.8 → v1.9` (Targeted Final Consolidated Corrective Implementation):**
  - **Workstream A — P2A-119 (4 Deficient MCQs Replaced Verbatim per Claude's Handoff):**
    - P2 primary (`art-primary-colourful-triangle`): replaced implausible "skip turning" distractor (option 3, key=1) with realistic total-turn vs corner-turn misconception (`"The turn stays the same, since every shape turns 360° in total."`).
    - P3 primary (`art-primary-adinkra-cross`): replaced implausible distractor (option 1: `"Both diagonal folds still match colours, so only the 2 straight folds are lost."`) and corrected key (option 3, key=3: `"Most folds put amber onto green; just 1 diagonal fold matches."`) to directly explain reflection symmetry across a mirror line rather than 90° rotational movement.
    - P3 reassessment (`art-primary-adinkra-cross`): replaced "four different colours" distractor (option 3, key=2) with a plausible rotational-symmetry misconception (`"It matches colours only after a full 360° turn."`).
    - P9 primary (`art-advanced-adinkra-sunburst`): replaced invented loop-squaring distractor (option 3, key=0) with a realistic shape-count vs line-segment misconception (`"8 segments, because each outer repeat draws one pentagon as one shape."`).
    - Preserved the other 14 satisfactory MCQs, exact key-index distributions, exact length-rank distributions (Primary `[2, 2, 3, 2]`, Reassessment `[2, 1, 3, 3]`), and accepted `v1.8` mastery architecture (`ArtCodingStudio.tsx` untouched; P2A-120 remains closed as intended formative behaviour).
  - **Workstream B — Curriculum Reconciliation C1–C8 (`CURRICULUM_VERIFICATION_RECORD_V1.md` v1.1, `ART_STUDIO_CURRICULUM_ALIGNMENT_MATRIX.md`, `curriculum-metadata.ts`):**
    - Updated `CURRICULUM_VERIFICATION_RECORD_V1.md` to v1.1 with authoritative owner-supplied PDF filenames, exact `JHS1 (B7) – JHS3 (B9)` titles, exact SHA-256 digests (`4d157e4e...` 95 pp., `220a7c1d...` 259 pp., `6c0b53dc...` 385 pp., supplementary manual `223f140b...` 128 pp. / 127 content pp.), and an explicit "Superseded registration — provenance unresolved" footnote for the three earlier v1.0 digests.
    - Fixed `B7.2.1.1.4` page reference to `doc p.31 / pdf p.61`.
    - Removed unsupported SHS alignment `1.3.1.CS.1 / 1.3.1.LI.3` (`doc p.93 / pdf p.95`, exterior angle theorem of a triangle) from P9, the verification record, and `REGISTERED_INDICATORS` (enforced by unit test).
    - Reclassified `B7.4.2.1.1` / `B8.4.2.1.2` as `prerequisite` for Primary (P1–P3) and SHS (P7–P9), retaining `partial` for JHS (P4–P6).
    - Preserved learner-facing `pending-verification` across all 9 projects and explicit bibliographic-accuracy scope boundary.
  - **Workstream C — Mandatory Firefox Adversarial CI (F1–F4, P2A-122):**
    - `.github/workflows/foundation-verification.yml` (`e2e-python-sandbox-adversarial` job only): installed `firefox` alongside `chromium` and `webkit`, expanded the adversarial loop to `for BR in chromium webkit firefox; do`, and raised `timeout-minutes` from `25` to `45` (all other jobs untouched).
    - `scripts/audit/python-adversarial-manifest.json`: updated `"requiredBrowsers": ["chromium", "webkit", "firefox"]`; preserved v3.2 harness LF SHA-256 (`644323b8d00ac97341e1b1f7a21c5a1f753f226e70dbb950f3b8ebb4e50a90da`), all 30 mandatory case IDs, and fail-closed verification gate.
- **P2A-116 — P3 Teacher-Validation Checklist (No Teacher or Learner Validation Has Occurred Yet):**
  - Independent *expert* review only (FK readability within Primary tier; mathematics verified). Classroom validation remains pending until a named Basic 4–6 mathematics/ICT teacher completes the 8-item checklist in Claude's handoff (`PHASE_A_CORRECTIVE_HANDOFF_f347bdb4_2026-12-10.md` §5: symmetry explanation clarity, Basic 6 vocabulary suitability, colour-pattern reasoning, 3-amber/1-green reflection stretch, concept-check readability, autonomous instructions, age-appropriateness/grade fit, and signed-off record appended to `CURRICULUM_VERIFICATION_RECORD_V1.md`).
- **P2A-123 & P2A-094 — Documented Memory & Browser Limitations (Not Claiming Complete Stability):**
  - **P2A-123:** Independent 100-run profiling (`mem8`, `f347bdb4`) measured bounded memory in WebKit and ~0.37 MB/run Chromium RSS growth without an observed plateau over 100 runs. This is documented as a conditional performance limitation (subject to owner acceptance and ongoing monitoring) — neither a confirmed memory leak nor claimed as complete memory stability. `src/lib/python-runner.ts` was NOT modified in this iteration.
  - **P2A-094:** Real Safari/iOS device memory remains unverified and documented as a platform limitation.
- **Remote Rendered UI Screenshots (Desktop 1280×900 & Mobile 360×640):** `docs/evidence/phase-a-corr3/ui-shots-v1-8/*.png`.
- **Earlier Changes `v1.7 → v1.8`:**
  - **D14b Per-Project Conceptual State Map (`ArtCodingStudio.tsx`):** Replaced flat single-project conceptual state with `conceptStateByProject: Record<string, ProjectConceptState>` (in-memory browser-session scope; zero Firestore writes or AI calls). Explanation disclosure (`primaryDisclosed` / `reassessDisclosed`) is recorded immediately on the 2nd wrong attempt and survives project switching, Restore Starter, and Transfer mode transitions.
  - **6-Tier Approved Mastery Terminology (`ArtCodingStudio.tsx` & `export-phase-a-package.ts`):** `Guided Practice Completed`, `Assisted Completion`, `Concept Understood`, `Reassessment Passed`, `Independent Transfer`, and composite `Independent Mastery` (awarded ONLY when both conceptual mastery and `Independent Transfer` are earned).
  - **Reflection Cross-Disclosure Closure (`pilot-projects.ts`):** Replaced P2 reflection (pentagon `108°` → decagon `144°`), P3 reflection (opposite arms → 3 amber + 1 green arm), P7 reflection (`6 × 60°` → `8 × 45°`), and P8 reflection (`{7/2}`/`{7/3}` → `{11/2}`/`{11/4}`) so zero reflections duplicate any MCQ, reassessment, or transfer scenario.
- **Changes `v1.3` → `v1.4` → `v1.5`:**
  - `v1.3 → v1.4`: P2A-102 P5 Q2–Q4 triangle `(-80,40), (-80,-60), (40,-60)`; P2A-103 P7 10-fold & P8 `{9/2}` transfers; P2A-105 initial MCQ anti-length-bias & 2-try `assisted-review` lock.
  - `v1.4 → v1.5`: P2A-085 `±0.5 px` tolerances & orientation-invariant `expectedBoundingDims`; SR-01..SR-09 textual & mathematical refinements; **Section 7** P4 Objective 2 (`for _ in range(6):` ↔ `Repeat 6`) deterministically assessed via `conceptualCheck` + `reassessmentCheck` (no longer reflection-only); **Section 8** fresh equivalent `reassessmentCheck` for all 9 projects with mastery recovery (`data-conceptual-status="mastered"` while retaining `data-concept-assisted-history="true"`) and balanced MCQ option lengths (`0/9` longest & `0/9` shortest on primary `conceptualCheck`; `1/9` longest & `0/9` shortest on `reassessmentCheck`; key counts `[2,2,3,2]` and `[2,3,2,2]`).
- **D3 (Pedagogical Scaffolding & Mastery Integrity) & D10 (Assessment Validity & Alignment) Evidence:**
  - Every objective across P1–P9 now has deterministic assessment coverage in Layer A/B/C (`objectiveAssessmentMap` verified by unit tests); zero objectives rely solely on ungraded reflection.
  - Layer A construction mastery cannot award Layer B conceptual or Layer C transfer mastery; Hint 3 disclosure persists across Restore Starter; exhausting 2 primary MCQ attempts yields `assisted-review`, and independent mastery recovery requires passing the unseen `reassessmentCheck` within 2 tries.

---

## 6. Chromium 159 `N = 20` Performance & Memory Evidence (`perf-n20-benchmark.mjs`)

**Environment:** Chromium `159.0.8154.6`, Windows x64 (`win32`, office machine). WebKit memory verification (`P2A-094`) and Firefox execution remain **mandatory on clean Linux CI**.

| Workload | `N` | Min | Median (`p50`) | `p95` | Max | Provisional Budget | Status |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **Standby-ready plain Python** | 20 | 5 ms | 7 ms | **15 ms** | 15 ms | `p95 <= 500 ms` | **Met (developer-tested)** |
| **Immediate consecutive plain Python** | 20 | 1,401 ms | 2,163 ms | **2,565 ms** | 2,640 ms | `p95 <= 4,500 ms` | **Met (developer-tested)** |
| **Warm-cache fresh startup (standby off)** | 5 | 2,310 ms | 2,507 ms | **2,605 ms** | 2,605 ms | `p95 <= 5,000 ms` | **Met (developer-tested)** |
| **NumPy baseline (`import numpy`)** | 3 | 3,400 ms | 3,657 ms | **3,985 ms** | 3,985 ms | Separate baseline | **Recorded** |
| **Matplotlib baseline (`import matplotlib`)** | 3 | 7,051 ms | 7,234 ms | **7,661 ms** | 7,661 ms | Separate baseline | **Recorded** |

- **Repeated-Run OS Working-Set Stability (`WorkingSet64`, 20 consecutive fresh Pyodide workers):**
  - Baseline (pre-Pyodide): `169.6 MB` → Run 1: `245.8 MB` → Run 10: `257.8 MB` → Run 20: `262.2 MB` (min `243.7 MB`, max `262.2 MB`, total drift Run 1 → Run 20: **`+16.4 MB`**, plateaued between `255–262 MB` over Runs 10–20).
  - Post-disposal (`disposePythonStandby()`): `0s = 261.2 MB`, `10s = 332.6 MB`, `20s = 332.6 MB`. Reported as an observed post-disposal OS working-set increase requiring bounded verification (do not assert a conclusive root cause such as allocator retention without supporting heap/OS-level attribution).
- **Remote Evidence Artifacts:** `docs/evidence/phase-a-corr3/perf-n20-benchmark.mjs` and `docs/evidence/phase-a-corr3/perf-n20-results.json`.

---

## 7. Vercel Cost-Control Posture (No Settings Modified by Agent)

- **Active Configuration:** Owner confirmed Vercel Project Settings → Build and Deployment set to **Only build production** (saved). Zero preview builds are triggered by non-production branch pushes, while manual owner promotion on `fixed-version` remains intact.
- **Controlled Final Preview Proposal:** Continue all development, auditing, and verification locally + via GitHub Actions CI. Only if explicit stakeholder visual sign-off requires a cloud preview at final Phase A acceptance, trigger a single owner-approved preview or rely on local/CI artifacts; do not claim guaranteed \$0 spend without checking actual Vercel Usage telemetry.
- **Phase A Footprint:** Art Studio, Python Academy sandbox, and Curriculum Metadata run 100% client-side / build-time (0 Vercel serverless calls, 0 Firestore reads/writes, +0.0 kB core-route bundle overhead).
