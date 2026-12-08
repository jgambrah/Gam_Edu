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
| **5H** | Visual Programming Studio, Art Studio, Grid Navigator & Game Zone integration (see `STEP_5H_CREATIVE_COMPUTATIONAL_AUDIT.md`) | **ACTIVE (Phase A Final Targeted Refinement)** — Python sandbox isolation/output/network + 256 MiB WASM ceiling + P2A-074 JS-bridge buffer caps; P2A-071 least-privilege TurboWarp fullscreen; Art Studio Phase A (9 refined projects); Nursery Bloom kept distinct as early-childhood freehand drawing (`src/app/dashboard/nursery-bloom`). Phases B–D require separate explicit owner approval per phase. |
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
| **Phase A** | **Art Studio Creative Coding** | 9 differentiated guided projects (Primary/JHS/Advanced) using Predict → Execute → Observe → Modify → Explain, progressive 3-level hints, distinct worked examples, independent creative challenges, Free Draw mode, synchronized command/canvas trace highlighting, specific deterministic diagnostics, staff/owner preview route (`/narrated-lessons/art-studio-pilot-preview`), `P2A-060`/`P2A-065` scoped Python status/cancel UI, `P2A-061` Scratch hardening, and `P2A-062` 256 MiB WASM ceiling. | **IN PROGRESS (Educational Refinement Candidate)** |
| **Phase B** | **Shared Visual Execution Foundation (Owner Approval Gate)** | Reusable, client-side deterministic Step Tracer & Variable/Memory Inspector (call stack, loop counters, list/dict diffs, recursion tree) consumable via `InteractiveEngineRegistry` with zero AI/Firestore cost. **Requires explicit owner approval before implementation begins.** | GATED / PLANNED |
| **Phase C** | **Python Academy Guided Discovery (Owner Approval Gate)** | Apply 5-role differentiated lesson model across all 72 built-in lessons (`63` core + `9` Ch8) with worked examples, prediction prompts, specific failure diagnostics, and verified NaCCA + Cambridge 0478 IGCSE / Cambridge 9618 AS & A Level alignment once official syllabus documents are supplied. **Requires explicit owner approval before implementation begins.** | GATED / PLANNED |
| **Phase D** | **Logic Lab Visual Computational Reasoning & Grid Navigator (Owner Approval Gate)** | Upgrade 43 Logic Lab missions to multi-concept visual computational reasoning, scaffolded scope/recursion/file I/O, live trace linkage, and restore **Grid Navigator** (deterministic visual grid-stepping / pathfinding / loop-reasoning engine for Primary & JHS; owner may reorder Grid Navigator earlier ahead of Phases B/C if desired). **Requires explicit owner approval before implementation begins.** | GATED / PLANNED |
| **Phase E** | **Scratch-Style Game Zone Transformation (Feasibility + Owner Approval Gate)** | Bounded, deterministic sprite/event block-to-Python creative game studio informed by the Scratch/TurboWarp benchmark & `P2A-061` hardening. **Requires separate technical feasibility sign-off and explicit owner approval before implementation.** | GATED / PLANNED |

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

### Scratch / TurboWarp Hardening Reconciliation (`P2A-061` & `P2A-071`)
- **Current hardened integration (`src/app/dashboard/coding-club/page.tsx` + `src/lib/coding-platform/scratch-embed-policy.ts` + `next.config.ts`):** Uses `sandbox="allow-scripts allow-same-origin"`, explicit `allow` denying camera/microphone/midi/geolocation/payment/usb, `referrerPolicy="no-referrer"`, route-scoped `Permissions-Policy`, and a curated 3-project allowlist for students.
- **Fullscreen disposition (`P2A-071`):** Restored safely via the verified least-privilege variant (`allow="fullscreen; camera 'none'; microphone 'none'; midi 'none'; geolocation 'none'; payment 'none'; usb 'none'"` + `allowFullScreen`), keeping camera, microphone, MIDI, geolocation, payment, USB, popups, and top-navigation blocked. The Coding Club custom-ID role gate (`canPreviewCustomScratchProject`) is explicitly documented as a **client-side UI role gate**, not server-side authorization.
- **Client-side role gate disclosure:** The `useRole()` restriction on custom project IDs is explicitly documented as a UI guard for a public third-party embed (not a server-side security boundary, since a user can alter iframe attributes in browser devtools). Browser-enforced `CSP frame-src` allowlisting is tracked for future hardening / Phase E.
- **Phase E recommendation:** Keep the optional external Scratch link clearly labeled as external, while building an internal, bounded, deterministic Gam_Edu Sprite & Event Studio that shares `execution-contract` and `InteractiveEngineRegistry` (subject to Phase E feasibility & owner approval).

### Separate Register of Outstanding Release Verification Requirements (Not Waived)
- Remote CI confirmation & case-level artifact archival for every frozen candidate.
- Firestore emulator execution of list-query security rules (`tests/rules/firestore.junior-art-quests.list.rules.test.ts`) and Nursery queries.
- Authenticated end-to-end app workflows, manual screen-reader testing, physical mobile/tablet device checks, and real Safari verification.
- Measured Ghanaian school-network performance (distinct from simulated `0.8 Mbps` profiles) and worker memory telemetry.
- Owner-supplied NaCCA Computing curriculum documents (Primary 4–6, JHS 1–3, SHS Core/Elective ICT) for strand-level alignment.
- Separate financial integrity workstream (`P2A-036`: 63 legacy credit sites across 28 files; read-only `P2A-039` historical exposure assessment).
- Dependency cleanup decision (`P2A-021`: unused `blockly`/`react-blockly`/`p5` packages).
- `P2A-057` real-library fidelity verification beyond the taught `colliderect`/`Topic.objects` subset.
