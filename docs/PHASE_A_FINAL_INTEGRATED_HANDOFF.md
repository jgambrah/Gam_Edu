# GAM EDU — Phase A Final Integrated Candidate Handoff

**Date:** 2026-12-08  
**Integrated Branch:** `phase-a/final-integrated-candidate`  
**Status:** Ready for Independent Verification & CI Dispatch (Non-Production; Student Enrichment Under Construction)  
**Scope Guardrails Preserved:** No production merge, deployment, seeding, publication, or promotion; Phase B not commenced; U3 not implemented; Claude's independent audit evidence and scoring sheets untouched; `pronunciation.ts` and `UniERP/` untouched.

---

## 1. Preserved Reference Checkpoints & Lineage

All earlier reviewable checkpoints remain intact and unmodified on `origin`:

| Checkpoint | Branch | Exact SHA | Role |
| :--- | :--- | :--- | :--- |
| Original Frozen Phase A Candidate | `student-enrichment-step5h-art-coding-foundation` | `5c9edb2a7b421a69fda7a707aaef0c2fc9dc09c2` | Baseline frozen candidate |
| Reconciled Curriculum Foundation | `docs/curriculum-alignment-foundation` | `38db99db6a08f98914213b9e87827803d55cdc98` | P2A-075 reconciled 9-project matrix, 3-tier coverage framework, v1.0.0 reference register, roadmap |
| Engineering Refinement Candidate | `perf-sec/p2a074-python-artstudio-refinement` | `e3a5e5a87d5523eb7afecabf101caccbd93c505f` | P2A-074 hybrid Python sandbox, P1 standby, P2 lazy shims, U1/U2 Art Studio perf, P2A-076 base validator, Chromium evidence |
| **Final Integrated Phase A Candidate** | **`phase-a/final-integrated-candidate`** | See `git rev-parse HEAD` (merges `e3a5e5a8` + `38db99db`, adds `676e3250`, `c2cbb345`, and this handoff) | **Unified non-production candidate for Claude acceptance & CI** |

### Integration Commit Sequence on `phase-a/final-integrated-candidate`
1. `2d3dc6d8` — Clean `--no-ff` merge of `docs/curriculum-alignment-foundation` (`38db99db`) onto `e3a5e5a8`.
2. `676e3250` — **P2A-076 final validation checks**: registered indicator membership, exact per-indicator `docPage`/`pdfPage` evidence validation, `multiPartSkills` full-coverage guard, `independentVerificationRef` guard, JSON Schema sync, and 6 negative regression cases.
3. `c2cbb345` — **P2A-077–083 educational corrections & 3-layer assessment**: turtle-engine `requirePenUpAtEnd`, pilot-projects educational fixes, persistent Hint 3 disclosure, signed+magnitude Net Turn display, Layer A/B/C deterministic assessment UI, and regenerated `docs/art-studio-phase-a-package.json` (`art-studio-phase-a/1.2`) with deterministic exporter `scripts/art-studio/export-phase-a-package.ts`.

---

## 2. Defect & Requirement Closure Matrix (P2A-071, P2A-074 – P2A-083)

| ID | Scope | Resolution on `phase-a/final-integrated-candidate` | Primary Files & Tests |
| :--- | :--- | :--- | :--- |
| **P2A-071** | Warm Python execution & Art Studio project-switch latency | Retained P1 single-slot clean standby sandbox (`20–39 ms` standby-ready Run-click in Chromium), P2 `sys.meta_path` lazy educational shims, U1 synchronous execution-result derivation, and U2 active-tab lazy code generation (`32.0 ms p50 / 46.5 ms p95` Art Studio 4× CPU mobile switch paint; `-40.6% p50 / -56.9% p95`). **U3 deliberately not implemented.** | `src/lib/coding-platform/python-standby.ts`, `src/lib/python-runner.ts`, `src/components/art-studio/ArtCodingStudio.tsx`, `src/lib/coding-platform/python-standby.test.ts` (4/4) |
| **P2A-074** | Python sandbox hybrid memory & JS-bridge isolation | Retained `_GamBridgeBlocker` (`sys.meta_path`) + `sys.addaudithook` + `sys.modules` stashing + aggregate `WebAssembly.Memory`/`.grow()` cap + resizable/transferable `ArrayBuffer` cap. Verified in real Chromium (`9/9` security probes, `10/10` V8 probes, `4/4` NumPy/Matplotlib/shims/files, `63/63` Core Academy + `9/9` IGCSE Ch8). | `src/lib/python-runner.ts`, `src/lib/python-runner.sandbox.test.ts` (9/9), `src/lib/execution-adversarial.test.ts` (28/28) |
| **P2A-075** | Curriculum coverage reclassification & 3-tier framework | Integrated reconciled 9-project matrix (`B8.4.2.1.2`, `B7.4.2.1.1`, `2.3.1.LI.3` P7/P9, `B7.2.1.1.4` → `partial`; `1.3.1.LI.3` → `foundational` with page evidence; 0 `direct` overstatements) and activity/module/platform-wide 3-tier coverage framework. | `docs/CURRICULUM_ALIGNMENT_MATRIX_ART_STUDIO.md`, `docs/CURRICULUM_REFERENCE_REGISTER.md` |
| **P2A-076** | Complete `CurriculumMetadataV1` validation & CI/publish integration | Added `REGISTERED_INDICATORS` membership check, exact per-indicator `docPage`/`pdfPage` lookup, `multiPartSkills` full-coverage guard, `independentVerificationRef` guard, JSON Schema parity, and 6 negative regression cases. Backward-compatible with legacy lessons without `curriculumMetadata`. | `src/lib/narrated-lessons/curriculum-metadata.ts`, `docs/schemas/curriculum-metadata-v1.schema.json`, `src/lib/narrated-lessons/curriculum-metadata.test.ts` (8/8) |
| **P2A-077** | P2 Triangle angle leak & misleading worked example | Replaced P2 Debug Tip with half-a-regular-hexagon geometry reasoning and Worked Example with Square & Pentagon exterior-angle patterns; zero `120°` leak in starter, debug tip, or worked example. | `src/lib/art-studio/pilot-projects.ts`, `src/lib/art-studio/pilot-projects-educational.test.ts` (9/9) |
| **P2A-078** | Hint 3 disclosure persistence & zero exact fix values | Removed exact fix values from Debug Tips and Worked Examples across all 9 projects. `ArtCodingStudio` tracks `disclosedProjectIds` persistently so clicking Restore Starter / Reset on the same project does **not** clear Hint 3 disclosure (`Guided completion (Solution viewed)` persists). | `src/lib/art-studio/pilot-projects.ts`, `src/components/art-studio/ArtCodingStudio.tsx`, `src/components/art-studio/ArtCodingStudio.test.tsx` (5/5) |
| **P2A-079** | P5 Diamond quadrant accuracy & project-name prerequisites | Updated P5 Diamond wording so each slanted side's interior lies in one quadrant while vertices lie on the axes; prerequisites reference human-readable project names rather than raw IDs. | `src/lib/art-studio/pilot-projects.ts`, `src/lib/art-studio/pilot-projects-educational.test.ts` |
| **P2A-080** | P8 Star Net Turn sign & magnitude clarity | Updated P8 Debug Tip and live UI Net Turn display (`formatSignedNetTurn`) to show both signed turn (`−720°`) and magnitude (`720°`). | `src/lib/art-studio/pilot-projects.ts`, `src/components/art-studio/ArtCodingStudio.tsx` |
| **P2A-081** | 3-layer deterministic assessment (A: Construction, B: Conceptual, C: Transfer) | Added `conceptualCheck` (Layer B) and `transferChallenge` (Layer C, e.g. P9 9-Fold Triangle Sunburst `40°` outer turn / `27` segments) to all 9 projects; rendered separate Layer A/B/C status badges in UI (`data-conceptual-status`, `data-transfer-status`), hid Hint 3 during Transfer Challenges, and labelled Explain & Reflect explicitly as `Formative Reflection (Self-Check / Teacher Discussion — Not Auto-Scored)`. | `src/lib/art-studio/pilot-projects.ts`, `src/components/art-studio/ArtCodingStudio.tsx`, `src/components/art-studio/ArtCodingStudio.test.tsx` |
| **P2A-082** | Primary-band accessible wording | Introduced concrete Primary wording ("back to the start spot", "face the same way again") before formal terms (origin, closed loop, exterior angle) in Primary-band projects. | `src/lib/art-studio/pilot-projects.ts`, `src/lib/art-studio/pilot-projects-educational.test.ts` |
| **P2A-083** | Objective/prereq parity, P4 Pen Up grading & Blank Canvas | Added `requirePenUpAtEnd?: boolean` to `ArtChallengeGoal` & `gradeArtProgram` (enforced on P4); removed nested-loops prereq from P7 and unassessed scaling from P9; P3 Explain no longer restates the answer; Free Draw `Blank Canvas` now has `program: []` (`0` segments). | `src/lib/art-studio/turtle-engine.ts`, `src/lib/art-studio/turtle-engine.test.ts` (7/7), `src/lib/art-studio/pilot-projects.ts` |

---

## 3. Complete Educational Package (`art-studio-phase-a/1.2`)

- **Package File:** `docs/art-studio-phase-a-package.json` (`schemaVersion: "art-studio-phase-a/1.2"`)
- **Deterministic Generator:** `scripts/art-studio/export-phase-a-package.ts`
- **Parity Guarantee:** Exported directly from `src/lib/art-studio/pilot-projects.ts`, achieving 1:1 parity with the live UI source across all 9 guided projects and 3 Free Draw templates, including `culturalNote` (P3, P6, P9, Free Draw templates), `objectiveAssessmentMap`, `disclosurePolicy`, `conceptualCheck`, and `transferChallenge`.

---

## 4. Local Verification Evidence on `phase-a/final-integrated-candidate`

### A. Targeted Regression Suite (Vitest)
Command:
```powershell
npx vitest run src/lib/narrated-lessons src/lib/art-studio src/lib/coding-platform src/components/art-studio src/lib/python-runner.sandbox.test.ts src/lib/python-runner.stdin.test.ts src/lib/execution-adversarial.test.ts src/lib/ask-teacher-guard.test.ts
```
- **Result:** **31 test files passed (31/31), 299 tests passed (299/299)** in `35.36s`.
- Includes `architecture-boundaries.test.ts` (3/3), `svg-sanitizer.test.ts` (4/4), `svg-sanitizer-adversarial.test.ts` (22/22), `curriculum-metadata.test.ts` (8/8), `turtle-engine.test.ts` (7/7), `pilot-projects-educational.test.ts` (9/9), `ArtCodingStudio.test.tsx` (5/5), `python-standby.test.ts` (4/4), `python-lifecycle.test.ts` (11/11), `python-runner.sandbox.test.ts` (9/9), `execution-adversarial.test.ts` (28/28), and `ask-teacher-guard.test.ts` (7/7).

### B. TypeScript Verification
- **Ratchet Baseline:** `351` (recorded in `scripts/audit/tsc-ratchet-baseline.json`).
- **Local `tsc --noEmit` Total:** `417` (`351` baseline + `66` `TS2307`/type errors in unmodified `tests/e2e/*` and `playwright.config.ts` because local `node_modules` does not include `@playwright/test`).
- **Errors in Added / Modified Files:** **`0`** (`art-studio`, `curriculum-metadata`, `python-runner`, `python-standby`, `export-phase-a-package`).
- **CI Requirement:** Final ratchet confirmation (`<= 351`) must be confirmed under GitHub Actions `npm ci` where `@playwright/test` is installed.

### C. Next.js Production Build (`npm run build`)
- **Result:** **PASS** (exit code `0`, `✓ Compiled successfully in 2.1min`, `✓ Generating static pages (157/157)`).
- `/narrated-lessons/art-studio-pilot-preview`: `2.79 kB` page / `110 kB` First Load JS.

---

## 5. Remote CI Dispatch Status & Owner Action Required

The GitHub CLI (`gh`) is **not installed** on this local Windows machine (checked PATH, `C:\Program Files\GitHub CLI\gh.exe`, and `%LOCALAPPDATA%\Programs\GitHub CLI\gh.exe`). Therefore, `gh workflow run foundation-verification.yml` could not be executed from this terminal.

### Exact Commands / UI Steps for Owner Dispatch
All 5 jobs in `.github/workflows/foundation-verification.yml` — (1) Foundation verification (lockfile sync, unit/security tests, independent math oracle, TypeScript ratchet, production build), (2) Physics Workbench E2E, (3) Firestore rules verification, (4) Python sandbox E2E across Chromium/Firefox/WebKit, and (5) Independent Python sandbox adversarial verification — execute on `workflow_dispatch`:

1. **Engineering refinement checkpoint (`e3a5e5a87d5523eb7afecabf101caccbd93c505f`):**
   ```bash
   gh workflow run foundation-verification.yml --ref perf-sec/p2a074-python-artstudio-refinement
   ```
2. **Final integrated Phase A candidate:**
   ```bash
   gh workflow run foundation-verification.yml --ref phase-a/final-integrated-candidate
   ```
*(Alternatively, open **GitHub → Actions → Foundation Verification → Run workflow**, select the target branch, and verify the triggered run SHA matches the exact branch tip.)*

---

## 6. Completed Browser Evidence vs. Outstanding Verification Items

### Completed Locally (Real Chromium 159 on `e3a5e5a8`, preserved in `phase-a/final-integrated-candidate`)
- Security probes: `9/9` blocked in real Chromium (`10/10` V8 engine probes).
- Educational compatibility: `4/4` (NumPy, Matplotlib, shims, virtual files), `63/63` Core Academy exercises, `9/9` IGCSE Ch8 exercises, `43/43` Logic Lab block sets (`0` MemoryErrors, `0` bridgeErrors).
- Performance: `20–39 ms` standby-ready Python Run-click; Art Studio 4× CPU mobile project-switch paint `32.0 ms p50 / 46.5 ms p95` (`-40.6% p50 / -56.9% p95` vs baseline).

### Explicitly Outstanding (Open Until CI / Independent Verification Completes)
1. **Firefox & WebKit Python sandbox E2E:** WebKit 27.2 timed out at `20s` on the local ES-module test page; Firefox is not installed locally. Both must be verified in CI job `e2e-python-sandbox`.
2. **Independent Python sandbox adversarial CI job:** Must run via `workflow_dispatch` (`e2e-python-sandbox-adversarial`).
3. **Wire-byte transfer & total process memory profiling:** Not yet measured under CI browser telemetry.
4. **CI TypeScript ratchet (`<= 351`) & Firestore rules emulator suite:** Must be confirmed under CI `npm ci` + Firebase emulator.
5. **Claude Independent Acceptance:** Final educational scoring pass on `docs/art-studio-phase-a-package.json` (`v1.2`) and `phase-a/final-integrated-candidate` before any owner decision on Phase B or release.
