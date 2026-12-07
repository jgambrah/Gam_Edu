# Gemini Development Roadmap (Primary Developer track)

Permanent roadmap: **5A → 5B → 5C → 5D → 5E → 5F → 5G → 5H → Step 6.** Maintained by ChatGPT; built by Gemini; independently audited by Claude (see `AGENT_COORDINATION_PROTOCOL.md`). Claude does not start any open stage below.

| Stage | Scope | Status (as of last audited commit `a3706446`, audit checkpoints through `01ed818a`+) |
|---|---|---|
| Steps 1–4F | SVG security, lazy loading, registry, graph/process/diagram engines, construction lab extensions, atom-bond, geometry constructor | Implemented; audited in part (see Claude progress) |
| 5A | Mathematical evaluator, working workspace, 10,000-case oracle | Implemented; `math-evaluator` 1.1.0 production version 1.1.0 |
| 5B | Sorting and classification | Implemented; `sort-classify` 1.0.0, **production version not activated** |
| 5C | Virtual measuring instruments | Implemented (`measurement-lab` 1.4.0), not production-activated |
| 5D | Probability and statistics | Implemented (`data-stats-lab` 1.5.0); renderer defects corrected by audit |
| 5E | Remaining geometry | Implemented (`geometry-constructor` 1.6.0), not production-activated |
| **5E close-out** | Learner-facing completeness of the geometry capabilities (see queue) | **OPEN — next assignment** |
| **5F** | Primary Number Manipulatives | **IMPLEMENTED (not production-activated)** — `number-manipulative-engine.ts`, schema validator, unit/audit tests (`number-manipulatives.test.tsx`, `number-manipulative-audit.test.ts`), preview route `/narrated-lessons/number-manipulatives-pilot-preview`. |
| **5G** | Physics Workbench | **IMPLEMENTED & CI E2E VERIFIED (not production-activated)** — 6-mode `physics-workbench-engine.ts`, schema validator, unit tests (`physics-workbench.test.tsx`), green CI `e2e-physics-workbench` Chromium job, preview route `/narrated-lessons/physics-workbench-pilot-preview`. |
| **5H** | Visual Programming Studio, Art Studio, Grid Navigator & Game Zone integration (see `STEP_5H_CREATIVE_COMPUTATIONAL_AUDIT.md`) | **ACTIVE (Phase A frozen at `45653336` for independent audit)** — Python sandbox isolation/output/network verified; Art Studio Phase A implemented; Nursery Bloom kept distinct as early-childhood freehand drawing (`src/app/dashboard/nursery-bloom`). |
| 6 | Final foundation integration and verification | PLANNED |

## Active assignment queue (from audit; class `GEMINI_BUILD` unless stated)
1. **Step 5E close-out.** For each advertised capability confirm there is a usable learner interface, not only a verification function: RHS construction, virtual-protractor interaction, reflected triangle solutions, similarity investigations, complete locus construction, feasible regions, finite-segment loci, circle-theorem visualisation, cube-net exploration. Where an interface is missing, add it or mark the capability *partial* in the schema description and the authoring guide. Acceptance: a Vitest UI test per capability that performs the learner action and asserts the assessed outcome, plus a screenshot in the audit browser pass.
2. **Bounded exact linear simultaneous equations (2×2, optionally 3×3)** as a new `equation-solution` class in `math-evaluator`. Feasible with the existing exact rational type (Gaussian elimination, unique / none / infinitely many solutions). Acceptance: oracle families added to `scripts/math-oracle` with independently derived answers; no general symbolic solver.
3. **(n+1)/4 positional quartile convention** for raw-data statistics, **only after** the applicable syllabus (Cambridge IGCSE 0580 / 0626, NaCCA) is consulted and recorded in the curriculum matrix. Acceptance: hand fixtures in `data-stats-independent.test.ts`.
4. **Step 5F — Primary Number Manipulatives** (counting, ten frames, number bonds, base-ten blocks, number lines, arrays, fractions, Ghanaian money in integer pesewas, analogue clocks). Prerequisites: large-touch-target and non-drag interaction pattern agreed in the Standard; independent models (exact rationals, integer pesewas) with hand fixtures; hour hand moves with minute hand.
5. **5G / 5H / 6** as in the table. Each stage must ship with: independent oracle or hand fixtures, UI tests that assess outcomes, Low-Data `fallbackText`, accessibility labels that do not leak answers, and an entry in `GEMINI_DEVELOPMENT_PROGRESS.md`.

## Rules for every Gemini stage
- No lesson-specific components; reuse the registry; CDN-first lessons.
- Do not raise `productionVersion` until the owner has promoted and the capability is verified live.
- Do not weaken audit fixes (Python sandbox, Ask Teacher guard, pictogram/dot-plot fidelity, mode convention) without `JOINT_REVIEW`.
- Run `npx vitest run` and the CI gates before pushing; report the commit SHA in the progress file.

---

## Step 5H Educational Transformation Roadmap (Reconciled — Post-Iteration 12 Foundation)

Following conditional acceptance of the Step 5H foundation (`edcb211edf622d9943db2d7ac9cdea2ec86d1f15` / Claude audit `0a74a190`), Step 5H transitions into five sequential visible educational phases while preserving the permanent `5A -> 5B -> 5C -> 5D -> 5E -> 5F -> 5G -> 5H -> Step 6` programme:

| Phase | Scope | Baseline & Core Deliverables | Status |
|---|---|---|---|
| **Phase A** | **Art Studio Creative Coding** | Expand verified 6-project pilot set to 9 projects (adding Ghanaian Adinkra symmetry, Ashanti Kente band, and Golden Sunburst octagram), add Free Draw creative mode, synchronized command-block & canvas trace highlighting, Predict->Run->Observe->Modify->Experiment workflow, specific geometric diagnostic feedback, owner preview route (`/narrated-lessons/art-studio-pilot-preview`), and `P2A-060` Python loading/retry/cancel status UI. | **IN PROGRESS (Current)** |
| **Phase B** | **Shared Visual Execution Foundation** | Reusable, client-side deterministic Step Tracer & Variable/Memory Inspector (call stack, loop counters, list/dict diffs, recursion tree) consumable via `InteractiveEngineRegistry` with zero AI/Firestore cost. | PLANNED |
| **Phase C** | **Python Academy Guided Discovery** | Apply 5-role differentiated lesson model (Demonstration / Guided Practice / Debugging / Independent Challenge / Mastery Assessment) across all 72 built-in lessons (`63` core + `9` IGCSE Ch8); upgrade one-sentence theories with worked examples, prediction prompts, specific failure diagnostics, and NaCCA + Cambridge 0478/9618 alignment once NaCCA documents are provided. | PLANNED |
| **Phase D** | **Logic Lab Visual Computational Reasoning & Grid Navigator** | Upgrade 43 Logic Lab missions from placeholder hints and single-task quizzes to multi-concept visual computational reasoning, scaffolded scope/recursion/file I/O, live trace linkage, and restore **Grid Navigator** (deterministic visual grid-stepping / pathfinding / loop-reasoning engine for Primary & JHS). | PLANNED |
| **Phase E** | **Scratch-Style Game Zone Transformation (Gated)** | Bounded, deterministic sprite/event block-to-Python creative game studio informed by the Scratch/TurboWarp benchmark & `P2A-061` hardening, **subject to a separate technical feasibility and explicit owner approval gate** before implementation. | GATED / PLANNED |

### Explicit Module Distinctions, Trace Contract & Dependency Audit
- **Execution Trace Contract Preserved:** Phase A explicitly preserves the existing `ExecutionTraceEvent` contract in `src/lib/coding-platform/execution-contract.ts` unchanged (no breaking schema drift; Phase B will extend consumers on top of this verified contract).
- **Nursery Bloom vs Art Studio:** **Nursery Bloom** (`src/app/dashboard/nursery-bloom`) is an early-childhood freehand touch/keyboard drawing canvas for Nursery/KG; **Art Studio** (`src/components/art-studio/ArtCodingStudio.tsx`) is a deterministic AST turtle-based creative coding studio for Primary/JHS/SHS. They remain distinct modules serving different age groups.
- **Unused Dependency Cleanup (`P2A-021`):** Verified `0` imports across `src/`, `scripts/`, and `tests/` for `@blockly/field-colour`, `@blockly/field-multilineinput`, `blockly`, `react-blockly`, `p5`, and `@types/p5`; removed in a separately identifiable, reversible commit.
- **Performance Budgets:** Measurable budgets are defined in `docs/PERFORMANCE_BUDGETS.md` prior to acceptance measurement.
- **Python Memory Protection (`P2A-062`):** Design & feasibility report documented in `docs/PYTHON_MEMORY_PROTECTION_FEASIBILITY.md` prior to any runtime change.

### Continuous Cross-Cutting Requirements (All Phases A–E)
- **Selective loading & module isolation:** All coding/art studios remain `next/dynamic(..., { ssr: false })` on coding routes only; zero enrichment dependencies imported on core school-management routes.
- **Security & isolation:** Preserve opaque-origin CSP iframe, private `MessageChannel`, unconditional worker recycling (`P2A-033`), manifest-driven CI gate (`P2A-044`), and strict tenant isolation.
- **Cost & performance budgets:** Zero AI credits and zero Firestore reads/writes for client-side execution; bounded memory/steps/output (`200_000` chars); measurable bundle-size and latency budgets.
- **Authoring kit compatibility:** Every engine and schema extension stays backward-compatible with `INTERACTIVE_LESSON_AUTHORING_GUIDE.md`.

### Scratch / TurboWarp Benchmark (Baseline for Future Phase E — Not Built in Phase A)
- **Current integration (`src/app/dashboard/coding-club/page.tsx:175-183`):** Embeds `https://turbowarp.org/<projectId>/embed` in an `<iframe>` with 3 curated starter project IDs and an external link to `scratch.mit.edu/projects/editor/`.
- **Measured strengths:** Zero local JS bundle impact on Gam_Edu; zero AI or Firestore cost; immediate playability for public Scratch projects.
- **Measured limitations (informing Phase E design):**
  1. Depends on external third-party origin (`turbowarp.org` / `scratch.mit.edu`), creating offline/school-firewall availability risk.
  2. Current iframe sets `allow="microphone; camera; midi"` without sandbox restriction or Gam_Edu project-save/grading integration.
  3. No tenant-isolated student project persistence, no programmatic concept assessment, and no visual-to-Python correspondence.
  4. **Phase E recommendation:** Keep the optional external Scratch link clearly labeled as external, while building an internal, bounded, deterministic Gam_Edu Sprite & Event Studio that shares the `execution-contract` and `InteractiveEngineRegistry`.

### Separate Register of Outstanding Release Verification Requirements (Not Waived)
- Remote CI confirmation & case-level artifact archival for every frozen candidate.
- Firestore emulator execution of list-query security rules (`tests/rules/firestore.junior-art-quests.list.rules.test.ts`) and Nursery queries.
- Authenticated end-to-end app workflows, manual screen-reader testing, physical mobile/tablet device checks, and real Safari verification.
- Measured Ghanaian school-network performance (distinct from simulated `0.8 Mbps` profiles) and worker memory telemetry.
- Owner-supplied NaCCA Computing curriculum documents (Primary 4–6, JHS 1–3, SHS Core/Elective ICT) for strand-level alignment.
- Separate financial integrity workstream (`P2A-036`: 63 legacy credit sites across 28 files; read-only `P2A-039` historical exposure assessment).
- Dependency cleanup decision (`P2A-021`: unused `blockly`/`react-blockly`/`p5` packages).
- `P2A-057` real-library fidelity verification beyond the taught `colliderect`/`Topic.objects` subset.
