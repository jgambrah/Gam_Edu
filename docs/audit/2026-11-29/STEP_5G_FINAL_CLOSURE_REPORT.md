# GAM EDU — Step 5G Final Closure & Scoped Activation Preparation Report

**Date:** 2026-11-28  
**Track:** Track A — Gemini Primary Development  
**Previous Checkpoint:** `cf1a4108` (Step 5G.1, verified live on `https://gam-it-service.app` via chunk `4736-c04706eb4ed1d9cc.js`)  
**Working Branch:** `student-enrichment-step5g-closure`  
**Scoped Capability Prepared:** `construction-lab:physics-workbench` → **`1.10.0`** (shared `construction-lab` `productionVersion` preserved at **`1.3.0`**; `atom-bond-builder: 1.9.0` & `equation-balancer: 1.9.0` preserved; all unrelated capabilities remain production-inactive)

---

## 1. Baseline & Live Production Verification

- **Git reconciliation:** Reconciled concurrent Claude Audit Checkpoint 3 commits (`cf1a4108..cba86433`) cleanly into `fixed-version`, preserving all Claude audit findings (`CHECKPOINT_3_REPORT.md`, `CLAUDE_AUDIT_PROGRESS.md`, `D-046..D-058`, including `D-058` range-slider target height).
- **Live Vercel production verification (`https://gam-it-service.app`, beyond HTTP 200):**
  - Inspected live served bundle `/_next/static/chunks/4736-c04706eb4ed1d9cc.js`:
    - Confirmed Step 5G.1 validator markers (`is not valid for mode`, `must be a finite number for numeric metric`) → proves **`cf1a4108`** is deployed.
    - Confirmed `engineVersion: "1.10.0"`, `productionVersion: "1.3.0"`, `productionCapabilities: {"construction-lab:atom-bond-builder":"1.9.0","construction-lab:equation-balancer":"1.9.0"}` (`physics-workbench` not yet active prior to this closure commit).
    - Confirmed `weightless-light-beam` is absent from the shared registry chunk (`physics-workbench-engine.ts` remains lazy-loaded).
- **Prior Linux CI (`cf1a4108`, GitHub Actions Run `46174238435`):** `verify` (`success`), `rules` (`success`), `e2e-python-sandbox` (`success`).

---

## 2. Targeted Schema Hardening (`physics-workbench-schema-validator.ts`)

1. **Mandatory goals for challenges & formal assessments:**
   - Configurations with `interactionMode: 'independent-challenge'` or `isAssessment: true` now strictly require a valid `goal`.
   - `isAssessment: true` combined with `exploreFurther: true` is rejected at schema validation time.
2. **Metric-specific tolerance bounds (replacing generic `0.01–50`):**
   - `reflectedAngleDeg`: `0.01–5°`
   - `angleBetweenRaysDeg`: `0.01–10°`
   - `refractedAngleDeg`: `0.01–5°`
   - `imageDistanceCm`: `0.05–10 cm`
   - `actualEffortN`: `0.05–25 N`
   - `mechanicalAdvantage`: `0.01–1.0`
   - Boolean/qualitative metrics (`requireTIR`, `requireVirtualImage`, `requireImageAtInfinity`, `requireRotationalEquilibrium`) reject both `targetValue` and `tolerance`.
3. **Achievable target validation against model & UI bounds:**
   - `diverging-lens` / `convex-mirror`: `imageDistanceCm` must satisfy `-30 < v < 0 cm`; `requireImageAtInfinity` is rejected as physically impossible for a real object.
   - `converging-lens` / `concave-mirror`: finite `imageDistanceCm` must satisfy `1 <= |v| <= 500 cm`.
   - `simple-machines`: `mechanicalAdvantage` bounded to `0.1–6` (pulley), `0.001–100` (lever), `0.1–200` (inclined plane); `actualEffortN` bounded against `[loadN / maxVR, loadN / (minVR * 0.1)]`.
4. **Regression tests (`physics-workbench.test.tsx`):** Added assertions proving rejection of missing goals, assessment + `exploreFurther`, overly broad tolerances, impossible diverging-lens/convex-mirror targets, and impossible pulley MA/effort targets.

---

## 3. Scoped Physics Activation Prepared (`interactive-schema.ts`)

- Activated **`construction-lab:physics-workbench: '1.10.0'`** inside `SUPPORTED_INTERACTIVE_ENGINES['construction-lab'].productionCapabilities`.
- **Preserved unchanged:**
  - `construction-lab` shared `productionVersion: '1.3.0'`
  - `construction-lab:atom-bond-builder: '1.9.0'` and `construction-lab:equation-balancer: '1.9.0'`
  - All unrelated pending capabilities remain blocked (`measurement-lab 1.4.0`, `data-stats-lab 1.5.0`, `geometry-constructor` 5E `1.6.0`, `number-manipulative 1.7.0`, `sort-classify: null`)
  - Student Enrichment Under-Construction gate (`NEXT_PUBLIC_STUDENT_ENRICHMENT_RELEASED` unset)
  - Live CDN `v103` (`49` lessons, zero paid media regenerated)
- **Manual Vercel promotion required:** Pushing `fixed-version` does **not** auto-promote production. After Linux CI passes on the pushed merge commit, the owner must manually promote that commit in Vercel Production.

---

## 4. Verification & CI Infrastructure

- **Local verification:**
  - Enrichment & construction-lab tests (`physics-workbench.test.tsx`, `pcv1-refinement3-playgrounds.test.tsx`, and all 28 files / 291 tests in `src/lib/construction-lab` + `src/lib/narrated-lessons`): **PASS (Exit `0`)**.
  - TypeScript ratchet (`tsc-report.mjs --ratchet`): **PASS (`351 <= 351`)**.
  - Lockfile sync (`check-lockfile-sync.mjs`): **PASS (`1,301` packages)**.
  - E2E esbuild harness (`node tests/e2e/harness/build.mjs`): **PASS (`45` files built)**.
  - Production build (`npm run build`): **PASS (Exit `0`, `156/156` static pages, shared First Load JS `103 kB`, `/narrated-lessons/physics-workbench-pilot-preview` `256 kB`, `/narrated-lessons/[lessonId]` `262 kB`)**.
- **Linux CI upgrades (`.github/workflows/foundation-verification.yml`):**
  - Added full-repository `npx vitest run` to the Linux `verify` job for authoritative exit-code-0 full-repository verification.
  - Added `e2e-physics-workbench` job running [physics-workbench.spec.ts](file:///C:/Users/DELL/Documents/GitHub/Gam_Edu/tests/e2e/engines/physics-workbench.spec.ts) in real **Chromium** across all 6 Physics modes (`p02`, `p03`, `p05`, `p07`, `p08`, `p09`, `p10`).
- **Remaining verification gaps recorded for Claude:**
  - Mobile (`360px`), tablet, WebKit, Firefox, and automated `axe` WCAG 2 A/AA sweep of `step5g-physics-workbench-pilot.json` (`D-046`).
  - Direct external NaCCA / Cambridge syllabus PDF verification (`D-034`).
  - Independent scientific audit of Physics Workbench models & optical ray geometry (Audit Checkpoint 3 remains preserved untouched).

---

## 5. Practical Testing Instructions (Owner / Staff Preview)

**Staff-authenticated Preview URL (after manual Vercel promotion):**  
`https://gam-it-service.app/narrated-lessons/physics-workbench-pilot-preview`

| Slide | Slide / Activity Title | Mode | Expected Learner Interactions & Verification |
|---|---|---|---|
| **p01** | 1. Plane Mirror Reflection — *Plane Mirror Reflection Playground* | Reflection | Answer prediction (`60°`), vary `θᵢ` from `0°` (normal incidence) to `85°`, verify `θᵣ = θᵢ` and total angle `2θᵢ`; open `Explore Further` and confirm Escape closes cleanly. |
| **p02** | 2. Plane Mirror Challenge — *Periscope Geometry: 90° Turn Challenge* | Reflection | Set `θᵢ = 45°` to achieve `90°` between incident and reflected rays and pass the independent challenge. |
| **p03** | 3. Refraction & Snell's Law — *Dynamic Refraction & Total Internal Reflection Workbench* | Refraction & TIR | Switch tabs (`Air → Crown Glass`, `Glass → Air`, `Water → Air`, `Diamond → Air`); click **`Exact θc`** on `Glass → Air` (`41.14°`, `θᵣ = 90°`); step `0.01°` above to trigger TIR; set `n₁ = n₂` and confirm reflected ray disappears. |
| **p04** | 4. Fibre-Optic TIR Challenge — *Trigger Total Internal Reflection in Glass* | Refraction & TIR | Increase `θᵢ` above `41.14°` in Crown Glass → Air to trigger TIR and satisfy the challenge. |
| **p05** | 5. Thin Lenses — *Dynamic Thin-Lens Image Formation Workbench* | Thin Lenses | Switch presets: `u = 2f` (real, inverted, same-size), `Magnifying Glass (u < f)` (virtual upright with dashed extensions), `Spotlight (u = f)` (strictly parallel outgoing rays, image at infinity), and `Diverging Lens` (biconcave SVG, virtual diminished image). |
| **p06** | 6. Magnifying Glass Challenge — *Construct a Virtual Magnified Image* | Thin Lenses | With `f = +15 cm`, move `u < 15 cm` to form a virtual upright magnified image and pass the challenge. |
| **p07** | 7. Spherical Mirrors — *Concave & Convex Mirror Workbench* | Spherical Mirrors | Compare `Concave (Real Image)`, `Concave (Virtual Magnified)`, and `Convex Wing Mirror` (verify `F` and `C` markers sit **behind** the convex mirror with dashed virtual extensions). |
| **p08** | 8. Moments & Equilibrium — *Balance the Beam & Inspect Pivot Reaction* | Moments | Move the `40 N` counterweight to `+3 m` (or adjust force to `60 N`) to balance `120 N·m` CW = ACW; verify explicit light-beam note and upward pivot reaction (`100 N`); test upward forces to observe clamped/pinned pivot warning. |
| **p09** | 9. Simple Machines — *Levers, Pulleys & Inclined Planes Workbench* | Simple Machines | Switch between `Lever (Crowbar)` (fulcrum moves with `dₑ`/`dₗ`), `4-Strand Pulley` (exact 4 rope strands drawn; vary 1–6 strands), and `Inclined Loading Ramp` (slope visibly changes with length/height); lower efficiency `< 100%` to compare ideal vs actual effort. |
| **p10** | 10. Simple Machines Assessment — *Mastery Check: Non-Ideal Pulley Effort* | Simple Machines (`isAssessment: true`) | Confirm **`Explore Further`** and **hints** are hidden; select `4` supporting strands (`400 N` load, `80%` efficiency → `125 N` actual effort) to pass. |

Stopping here for ChatGPT review and owner manual Vercel promotion. Step 5H has **not** commenced.
