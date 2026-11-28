# Foundation Master Status

Single status page for the Student Enrichment foundation. Detail lives in the linked documents; this page is reconciled at the end of every checkpoint.

## Release and production state
- **Student Enrichment: UNDER CONSTRUCTION and restricted** (`src/lib/student-enrichment-release.ts`; `NEXT_PUBLIC_STUDENT_ENRICHMENT_RELEASED` not set). No agent changes it.
- **Vercel promotion: manual (owner).** A push to `fixed-version` is not a deployment. No `productionVersion` was changed by the audit.
- Commit awaiting owner promotion: the head of `fixed-version` (recorded in each checkpoint report).

## Engines (registry)
| Engine | engineVersion | productionVersion | Notes |
|---|---|---|---|
| code-playground | 1.0.0 | 1.0.0 | Python now sandboxed (audit D-010) |
| construction-lab | 1.10.0 | 1.3.0 | `productionCapabilities`: **`atom-bond-builder: 1.9.0`**, **`equation-balancer: 1.9.0`** LIVE; measurement 1.4.0, stats 1.5.0, geometry 5E 1.6.0, number-manipulative 1.7.0, and **physics-workbench 1.10.0** remain **NOT** production-activated (D-013) |
| rule-explorer / graph-slider / process-stepper / diagram-hotspots | 1.0.0 | 1.0.0 | |
| math-evaluator | 1.1.0 | 1.1.0 | Oracle gate enforced in CI (10,200 executed / 9,448 distinct, 0 discrepancies; simultaneous-linear added in 5E-C) |
| sort-classify | 1.0.0 | null | Not activated |

## Roadmap position
- **Latest foundation development milestone**: **Step 5G.1 (Physics Scientific Accuracy & Functional Hardening — `construction-lab: physics-workbench 1.10.0`, gated/production-inactive)** implemented and integrated into `fixed-version` (cumulative **Authoring Kit v2.8**; deterministic optical ray geometry with Liang-Barsky clipping, exact `1e-9` TIR boundary, light-beam/clamped-pivot moments, live proportional simple-machine SVGs, decoupled validator reducing `/narrated-lessons/[lessonId]` First Load JS from `265 kB` → `261 kB`; browser/mobile/accessibility verification remains open under `D-046`).
- **Next foundation development assignment**: Step 5H (Visual Programming, Art Studio and Game Zone) and Step 6 (Final Foundation Integration) remain planned (not commenced).
- **Temporary assignment**: Practical Curriculum Validation — Pilot 1 (**PCV-1**): Discovery (`1bd9eaab`), Initial Implementation (`a35a207b`), Refinement 1 (`5103e762`), Refinement 2 (`e6470751`), and **Refinement 3 Scoped Production Activation & Publication** (`bdb57e90` → `cd041363` promoted & verified live in production JS chunks; live CDN **`v103`**, 49 lessons: Basic 8 Atoms `15080192a16a` → `379856075c2c` → **`64fb68126435`**; Hydrocarbons `739c1252e89e` → `d81bff77545d` → **`5c82c89a794b`** via `--skip-media`, 0 paid media regenerated, all prior/original rollback packages preserved; clean full repo Vitest `103/103` files / `3,889/3,889` tests Exit 0; reconciled Authoring Kit v2.6). Ready for owner practical testing; browser/mobile/accessibility/performance verification remains explicitly open.
- **Claude (audit)**: **Checkpoint 3 substantially complete** (branch `audit/cp3-resume`, report `docs/audit/2026-11-29/CHECKPOINT_3_REPORT.md`). PCV-1 chemistry independently verified (0 defects); Gemini's accessibility fix completed by the audit (automated WCAG A/AA clean); Step 5F input-validation fail-open fixed; capability gate verified including 5G. Open and owner-bound: **D-053** (vendors/purchase_orders Firestore tenant isolation, High), D-049 (lesson JSON in git). Gemini may resume Step 5G/5H planning under the conditions in report section 14. Step 5H, Step 6 and the final acceptance audit remain unstarted.

## Quality gates (all in `.github/workflows/foundation-verification.yml`)
Lockfile sync · enrichment + security + sandbox + execution + Ask Teacher tests · independent math oracle (fails on any discrepancy) · TypeScript ratchet (351) · Firestore/Storage emulator rules tests.

## Security posture (verified items)
SVG sanitiser (DOMPurify 3.5.0, 33 vectors + 1,500 fuzz) · Python sandbox (opaque origin + CSP; Chromium) · SQL/pseudocode interpreters bounded · Ask Teacher authorised + shared cap · admin/finance routes use `requireSchoolAdmin`/Bearer tokens · webhooks HMAC · SSRF guard on image proxy. Open: dependency advisories (D-025…D-027), image optimiser host pattern (D-029), emulator results (D-028).

## Verification posture
Executed: math (oracle + 37 adversarial), geometry cube nets (exhaustive), statistics, **chemistry (CP3 independent oracle: atomic, ionic, covalent, VSEPR, equation balancing, plus the published PCV-1 lesson targets)**, biology, DC circuits, SQL, pseudocode, sanitiser, **measuring instruments in real Chromium/WebKit (20/20)**, **real-browser engine sweep (184–194 slides; Chromium, 360px, WebKit) with 0 runtime errors and 0 automated WCAG A/AA violations**, chemistry learner workflows, capability-gate bypass attempts. **Not yet examined:** real screen reader, physical device / real Safari, performance/memory/cost measurement, NaCCA/Cambridge documents, publication/rollback lifecycle, jsPDF 4.x, payroll/attendance/billing end-to-end regression, Step 5G science, live deployment.

## Tests (checkpoint 2 end; detail in `docs/audit/2026-11-29/CHECKPOINT_2_EXECUTIVE_REPORT.md`)
Whole repository **3,823 / 3,823 passing** (92 files) · Student Enrichment scope 433 tests (39 files), 0 failing · TypeScript errors 351 (ratchet baseline) · production build exit 0 (156 static pages) · math oracle 10,000 executed / 9,248 structurally distinct, 0 discrepancies.

## Evidence-based quality assessment
**80 / 100** at checkpoint 3 (75 at checkpoint 2, 67 at checkpoint 1): qualitative and never adjusted to a target. The gap to 95 is mainly: no screen-reader or physical-device testing, curriculum documents unexamined (D-034), performance/cost unmeasured, publication/rollback unexamined, D-053 open, and Steps 5H/6 plus the final acceptance audit still to come. Justification: `CHECKPOINT_3_REPORT.md` section 12.

## Where things are
`docs/CONSOLIDATED_DEFECT_REGISTER.csv` (all findings, classified) · `docs/AGENT_COORDINATION_PROTOCOL.md` · `docs/GEMINI_DEVELOPMENT_ROADMAP.md` / `_PROGRESS.md` · `docs/CLAUDE_AUDIT_ROADMAP.md` / `_PROGRESS.md` · `docs/audit/2026-11-28/` (checkpoint 1) · `docs/audit/2026-11-29/` (checkpoint 2).
