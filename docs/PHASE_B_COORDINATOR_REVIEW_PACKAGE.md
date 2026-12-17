# GAM EDU — Step 5H Phase B Coordinator Review Package (Shared Visual Execution)

**Date:** `2026-12-17`  
**Author:** Gemini (Primary Developer)  
**Status:** **PLANNING & COORDINATOR REVIEW ONLY — ZERO PHASE B IMPLEMENTATION CODE WRITTEN.**  
**Commencement Gate:** Phase B implementation **MUST NOT** start until ChatGPT completes coordinator review of this package + `docs/audit/2026-12-17/G03_PHASE_B_SHARED_VISUAL_EXECUTION_PLAN.md` and the **owner issues explicit commencement approval**.

---

## 1. Authoritative Accepted Phase A Baseline & Independent Certificate

| Role | Remote Branch / Path | Exact SHA / Hash | Verification Status |
|---|---|---|---|
| **Accepted Application Foundation** | `origin/integration/foundation-successor-on-088b724c` | `b3c4d515ae193d6b471daeff18cf06d930c36a23` | Independently accepted by Claude C-07 (`49395550`) & C-08 (`1755dbc0`); Foundation Verification Run #155 (`50066643092`) **7/7 jobs PASS** (Chromium desktop/tablet/mobile-360) |
| **Accepted Docs & Tooling Successor** | `origin/docs/authoring-kit-v210r2-and-exporter` | `ef065a27ffeefa8b39414da4ec50d099c25fec05` | Independently accepted by Claude C-08 (`1755dbc0`); B1, ART-E1, KIT-M1 **CLOSED**; 0 app/rules/CI changes |
| **Independent Phase A Exit Certificate** | `origin/audit/office-c02-continuity-2026-12-17` | `1755dbc0cd4dfb9c99a423c61b03d2bf6f079aa0` | `docs/audit/2026-12-17/C08_FINAL_PHASE_A_EXIT_CERTIFICATE.md` — Phase A certified exit-complete for application foundation, accuracy (oracle 66/66), and authoring docs |
| **Accepted Art Studio Package (v1.10)** | `docs/art-studio-phase-a-package-v1.10.json` | Canonical LF SHA-256: `5858acbd7fbc57ff87db944e669a9f105d67409a4fd0522ad7c8da9f0f687a77` | P2A-087 **CLOSED**; v1.9 (`docs/art-studio-phase-a-package.json`) preserved unchanged |
| **Accepted Authoring Kit (v2.10r2)** | `docs/audit/2026-12-17/GAM-EDU-Interactive-Lesson-Authoring-Kit-v2.10r2.zip` | Raw SHA-256: `b1f46a254b13d2bc7a5c618ffb69b789bf9b537a6884becd9e1ecb2f11a5596b` (180 entries; `.sha256` sidecar committed) | B1 **CLOSED**; v2.9 & initial v2.10 preserved unchanged |
| **School Management Baseline** | `origin/fixed-version` | `088b724c86947ec22dcda29df55208a0207e6dc5` | Protected; untouched by Phase B |
| **Separate D-053 Security Track** | `origin/fix/d053-g2-workflow-verification` | `c6f6bd43569ceac091a9c5d89ea2449be93aa146` (child of `fdfa6fa9`) | Excluded from Phase A & Phase B; 1,393 emulator tests pass; G2 (page-level), G5, G6 remain separate open tracks |

### Carried Pilot-Stage & Deferred Items (Explicitly Acknowledged, Not Waived)
- **Pilot-Stage Requirements:** Teacher/learner/cultural-expert validation (`P2A-116`, `EDU-PCT`), Firefox/WebKit/physical Safari/iOS checks (`P2A-094`), longer-duration Chromium memory run (`P2A-123`), real-device touch use, and classroom use of guided-vs-independent labels.
- **Deferred Minor Items Folded Into Next Cumulative Kit (`v2.11`):**
  - `KIT-N1`: Document preview-mode caveat (`allowDevOnlyEngines: true`) for Step 5E geometry examples (`minEngineVersion: '1.6.0'` vs shared `productionVersion: '1.3.0'`).
  - `SCHEMA-IM1`: Add strict enum validation (`'deduction' | 'exploration'`) for `circleTheorem.interactionMode` in the next schema pass (currently fails safe to `'deduction'`) and document in `v2.11`.

---

## 2. Executive Summary of Bounded Phase B Scope

Phase B builds **one reusable Shared Visual Execution foundation** on top of the accepted `ExecutionTraceEvent` contract (`src/lib/coding-platform/execution-contract.ts`) — serving Python, Pseudocode, and Art Studio without duplicating UI components or weakening sandbox isolation. Full architectural specification is in `docs/audit/2026-12-17/G03_PHASE_B_SHARED_VISUAL_EXECUTION_PLAN.md`.

- **Educational Inspiration (Original Pedagogical Design — Zero Proprietary Copying):**
  - **Brilliant.org:** Predict → Step → Observe → Explain guided discovery, non-disclosing pre-submission checkpoints, clear separation of guided practice vs independent deduction.
  - **Log2Base2:** Animated step-by-step memory/variable boxes, explicit mutation indicators, loop iteration counters, and call-stack frame visualisations.
- **Strictly Bounded Scope:**
  - Reusable `VisualExecutionFrame` additive trace schema + deterministic client-side stepper/replay + variable/memory/loop/branch/call-stack inspector + synchronised code highlighting & non-disclosing prediction checkpoints.
  - **Explicitly OUT of Phase B:** Full block-based Scratch/Blockly IDE (Phase C), advanced algorithm/data-structure visualisers or game-engine canvas (Phases D–E), persistent cross-session mastery ledger (separate future track), AI-generated live trace commentary (0 AI credits), or any finance/school-management/D-053 changes.

---

## 3. Non-Negotiable Engineering, Security & Release Gates
1. **Isolated Python Sandbox (Permanent):** Python `sys.settrace` instrumentation runs exclusively inside the opaque-origin Pyodide iframe/worker (`src/lib/python-runner.ts`), preserving the 256 MiB WASM ceiling, restrictive CSP, validated messaging, and all V1–V24 adversarial controls.
2. **Modular-Monolith Protection:** Loaded strictly via `next/dynamic(..., { ssr: false })` inside student-enrichment coding routes; zero direct or transitive imports into core school management modules (`architecture-boundaries.test.ts`).
3. **Zero Paid / Cloud Side Effects:** `0` AI credits, `0` Firestore reads/writes during stepping/replay.
4. **Under Construction & Manual Promotion:** `NEXT_PUBLIC_STUDENT_ENRICHMENT_RELEASED` remains unset; no `fixed-version` merge, no production rules/index deployment, no content seeding, no paid narration, manual Vercel promotion only.

---

## 4. Requested Coordinator & Owner Decision
1. **Coordinator (ChatGPT):** Confirm that this review package and `docs/audit/2026-12-17/G03_PHASE_B_SHARED_VISUAL_EXECUTION_PLAN.md` satisfy all architectural, educational, security, and backward-compatibility requirements for Step 5H Phase B.
2. **Owner:** Issue explicit written authorisation before Gemini creates the isolated Phase B implementation branch from `ef065a27` (or `b3c4d515`).
