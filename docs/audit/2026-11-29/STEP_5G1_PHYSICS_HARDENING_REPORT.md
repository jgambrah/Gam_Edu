# GAM EDU — Step 5G.1: Physics Scientific Accuracy & Functional Hardening Report

**Date:** 2026-11-28  
**Track:** Track A — Gemini Primary Development  
**Baseline Integration Commit:** `9472230f` (Step 5G initial implementation)  
**Working Branch:** `student-enrichment-step5g1-physics-hardening`  
**Engine Capability:** `construction-lab`, `labKind: 'physics-workbench'`, `engineVersion: '1.10.0'` (**production-inactive**; shared `productionVersion` remains `'1.3.0'`, Chemistry capabilities remain at `'1.9.0'`)

---

## 1. Summary of Scientific & Functional Corrections

All targeted corrections requested by ChatGPT's review of Step 5G (Authoring Kit v2.7) have been implemented and verified:

### 1.1 Refraction & Total Internal Reflection (`physics-workbench-engine.ts`, `PhysicsWorkbenchLab.tsx`)
- **Full internal precision:** `computeRefraction` now performs all Snell's Law and critical-angle calculations in full IEEE-754 floating-point precision, rounding only display-formatted strings.
- **Exact critical-angle boundary:** Removed the excessively broad `0.05°` critical-angle tolerance and replaced it with a tight numerical epsilon (`1e-9`), cleanly distinguishing below-critical refraction, the exact critical boundary (`θ_r = 90°`), and above-critical total internal reflection (TIR).
- **Equal refractive indices (`n1 === n2`):** Added explicit `showReflectedRay: false` under the simplified ray model so no misleading reflected ray is drawn when optical media have identical refractive indices.
- **Precise learner controls:** Added custom `n1` and `n2` numeric inputs (synchronised with the media selector), a fine-grained `step="0.01"` incidence-angle numeric input alongside the slider, and an **`Exact θc`** preset button when `n1 > n2`.
- **Tests:** Verified immediately below (`θc - 0.01°`), exact (`θc`), and immediately above (`θc + 0.01°`) critical angles across multiple media pairs (Glass → Air, Water → Air, Diamond → Air), plus `n1 === n2` reflected-ray suppression.

### 1.2 Lens & Mirror Visualisations — Deterministic Optical Ray Geometry (`physics-optics-geometry.ts`, `PhysicsWorkbenchLab.tsx`)
- **New pure geometry helper:** Created `src/lib/construction-lab/physics-optics-geometry.ts` implementing deterministic principal ray construction and **Liang-Barsky viewport clipping**.
- **Slope preservation:** Rays are computed from exact object/image coordinates (`exactImageDistanceCm`, `exactImageHeightCm`) and clipped geometrically to the SVG viewport rather than independently clamping object or image coordinates.
- **Object at focal point (`u = f`):** Draws strictly parallel outgoing rays (verified in unit tests with `|slope1 - slope2| < 1e-6`).
- **Real vs virtual rays:** Draws solid actual outgoing rays and dashed virtual backward extensions for virtual images (magnifying-glass converging lens, diverging lens, concave mirror inside `F`, convex mirror).
- **Convex mirror focal geometry:** Corrected focal point `F` and centre of curvature `C` to render **behind** the convex mirror (`x = cx + fPx`, `x = cx + 2 * fPx`).
- **Visual distinction & directional markers:** Distinct SVG profiles for converging lens (biconvex), diverging lens (biconcave), concave mirror (inward curve + hatched reflective backing), and convex mirror (outward curve + hatched reflective backing), complete with directional arrowheads and focal labels.
- **Off-screen image indicator:** Explicitly detects and indicates off-screen images without distorting rendered magnification or ray slopes.

### 1.3 Moments & Static Equilibrium (`physics-workbench-engine.ts`, `PhysicsWorkbenchLab.tsx`)
- **Explicit light-beam assumption:** Engine output and UI explicitly state `beamAssumption: 'weightless-light-beam'` (light/weightless rigid beam; beam self-weight neglected).
- **Rotational vs complete static equilibrium:** Distinguishes rotational balance (`ΣM = 0`) from complete static equilibrium (`ΣM = 0` and balancing pivot reaction force).
- **Clamped/pinned pivot clarification:** Added `supportReactionType` (`'upward' | 'downward-requires-clamped-pivot' | 'zero'`) so any net upward load requiring a downward pivot reaction explicitly warns that a clamped/pinned pivot is required (a resting knife-edge support would lift off).
- **Input hardening:** Rejects duplicate force IDs and non-finite/out-of-bounds force magnitudes or positions.

### 1.4 Simple-Machine Visualisations (`physics-workbench-engine.ts`, `PhysicsWorkbenchLab.tsx`)
- **Live proportional SVG diagrams:**
  - **Lever:** Dynamically positions the fulcrum along the beam proportionally to `d_E / (d_E + d_L)`.
  - **Pulley:** Dynamically renders the exact configured number of supporting rope strands (`1` to `6`).
  - **Inclined Plane:** Dynamically updates ramp slope geometry as length and height change.
- **Energy-loss phrasing:** Generalised non-ideal efficiency explanations to reference friction, air resistance, and mechanical losses/heat rather than attributing all losses solely to friction.

### 1.5 Schema, Assessment & Bundle Hardening (`physics-workbench-schema-validator.ts`)
- **Decoupled validator (bundle-size reduction):** Converted `physics-workbench-schema-validator.ts` to use **type-only** imports from `physics-workbench-engine.ts` (zero runtime dependency on the physics engine). This removed the physics engine from the shared `InteractiveEngineRegistry` client bundle:
  - `/narrated-lessons/[lessonId]` First Load JS: **`265 kB` → `261 kB`** (`-4 kB`).
  - `/narrated-lessons/physics-workbench-pilot-preview` First Load JS: **`260 kB` → `256 kB`** (`-4 kB`, matching all other pilot preview routes).
  - `+ First Load JS shared by all`: **`103 kB`** (unchanged).
  - Lazy-loaded Physics Workbench chunk (`9381.833b3f7de9a8bee7.js`): **`50.2 kB` raw**, loaded strictly on demand when a Physics Workbench slide renders.
- **Strict challenge validation:** Added per-mode `MODE_ALLOWED_METRICS`, mandatory finite `targetValue` for numeric metrics, bounded `tolerance`, achievability checks, and `isAssessment: true` protection (disabling hints and `Explore Further` during formal assessment).

---

## 2. Curriculum Alignment Posture (Honest Scope)

The six Physics Workbench modes (Reflection, Refraction/TIR, Thin Lenses, Spherical Mirrors, Moments & Equilibrium, Simple Machines) are aligned against the repository's internal `docs/CURRICULUM_CAPABILITY_MATRIX.md` (covering NaCCA JHS/SHS Integrated Science & Physics and Cambridge IGCSE Physics topics). Direct external NaCCA and Cambridge syllabus PDF verification has **not** yet been performed and remains explicitly open under `D-034`.

---

## 3. Verification Evidence

| Check | Command / Scope | Result |
|---|---|---|
| **Step 5G.1 Physics & Boundary Tests** | `npx vitest run src/lib/construction-lab/physics-workbench.test.tsx src/lib/narrated-lessons/architecture-boundaries.test.ts` | **PASS** — `2/2` files, `12/12` tests (Exit `0`) |
| **Full Repository Vitest Suite** | `npx vitest run --maxWorkers=2` and `--no-file-parallelism --maxWorkers=1` | **`104/104` test files, `3,898/3,898` tests passed (`0` test failures)**; note: Windows Vitest worker RPC `onTaskUpdate` timeout on the long-running `story-library/seeder.test.ts` caused 1 unhandled worker-RPC error locally (authoritative clean Linux CI run pending push) |
| **TypeScript Ratchet** | `node scripts/audit/tsc-report.mjs --ratchet` | **PASS** — `351 <= 351` (0 new errors, Exit `0`) |
| **Lockfile Sync** | `node scripts/audit/check-lockfile-sync.mjs` | **PASS** — `1,301` installed packages match `package-lock.json` (Exit `0`) |
| **Production Build** | `npm run build` | **PASS** — Exit `0`, `156/156` static pages, shared First Load JS `103 kB`, `/narrated-lessons/[lessonId]` `261 kB`, lazy chunk `9381.833b3f7de9a8bee7.js` (`50.2 kB` raw) |
| **Browser / Mobile / Axe Verification** | Local Playwright Chromium headless shell | **OPEN (`D-046`)** — local `chromium_headless_shell-1255` remains unavailable on this workstation; requires CI / Playwright verification prior to production activation |

---

## 4. Production & Governance Boundaries Preserved

- `construction-lab` shared `productionVersion` remains **`1.3.0`**; Chemistry capabilities (`atom-bond-builder: 1.9.0`, `equation-balancer: 1.9.0`) remain untouched; **`physics-workbench 1.10.0` remains production-inactive**.
- `NEXT_PUBLIC_STUDENT_ENRICHMENT_RELEASED` remains unset; live CDN **`v103`** untouched; zero paid media generated.
- Claude's `CLAUDE_AUDIT_PROGRESS.md`, audit rows in `CONSOLIDATED_DEFECT_REGISTER.csv`, and owner's uncommitted `src/lib/narrated-lessons/pronunciation.ts` remain completely untouched.
- Cumulative **Authoring Kit v2.8** packaged with POSIX `/` paths, zero duplicate source files, updated `CHATGPT-SINGLE-FILE-REFERENCE-v2.8.md`, `MANIFEST.json`, and `CHECKSUMS.sha256`.
- Stopping cleanly here for ChatGPT review before any production activation or Step 5H work.
