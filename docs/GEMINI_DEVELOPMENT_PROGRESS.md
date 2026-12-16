# Gemini Development Progress (Primary Developer track)

> Maintained by Gemini (Primary Developer) and reconciled by ChatGPT. Claude records independent audit outcomes in `CLAUDE_AUDIT_PROGRESS.md` (Gemini never edits `CLAUDE_AUDIT_PROGRESS.md` or alters Claude's audit scores or `VERIFICATION_REQUIRED` states).

## Latest development commits (Step 5E Close-Out, Step 5F & PCV-1 Refinements 1–3 — 2026-11-28)
- **Last reported foundation development commit**: `512fca19` (`docs(enrichment): update Gemini progress, fix TS ratchet, and package Authoring Kit v2.5`).
- **PCV-1 discovery checkpoint**: `1bd9eaab`.
- **PCV-1 implementation checkpoint**: `a35a207b` (published via `--skip-media`, catalogue `v98`).
- **PCV-1 Refinement 1 checkpoint**: `5103e762` (`construction-lab 1.8.0` open-ended atomic playground, Periodic Table selector, 5-tier standard, live `Mr` & `s21` fixes at CDN `v100`).
- **PCV-1 Refinement 2 checkpoint**: `e6470751` (6 scientific fixes in `evaluateFreeAtomicExploration`, config-only live Hydrocarbons upgrades published at CDN `v101` hash `d81bff77545d`, 43-activity A–E audit & 16-engine Dynamic Capability Matrix).
- **Current assignment**: **PCV-1 Refinement 3 (Reusable Dynamic Chemistry Playgrounds — `construction-lab 1.9.0`)**:
  - Completed Section 3 atomic scientific validation hardening (`atom-bond-atomic.ts`, `ConstructionLabShell.tsx`, `AtomBondLab.tsx`): 3-tier `evaluationTier` (`'verified' | 'unverified-consistent' | 'incorrect'`), unsupported ions never certified as verified ground-state configs in `shells` or `subshells` mode, amber `"Unverified construction:"` UI banner (never green checkmark on unverified isotopes/ions), strict safe-integer/length/key validation in both `evaluateFreeAtomicExploration` and `evaluateAtomicConstruction`, simplified first-20 filling model clarification, and Helium Group 18 duet explanation.
  - Implemented single shared typed `examples` selector pattern across `atom-bond-builder` (`ionic-bonding`, `covalent-bonding`, `molecular-geometry`) and `equation-balancer` (strictly validated by reusing existing subtype validators — zero duplicate validators or lesson-specific React components), plus reusable ionic electron-transfer conservation UI and `maxCoefficientHardCap: 15` supporting genuine butane complete combustion (`2C₄H₁₀ + 13O₂ → 8CO₂ + 10H₂O`).
  - Added optional isolated `Explore Further` sandbox control inside `ConstructionLabShell` (Escape-to-close, focus restoration, isolated state, disabled when `isAssessment: true`, 0 Firestore writes).
  - Added lightweight capability-level production activation (`productionCapabilities`) inside `SUPPORTED_INTERACTIVE_ENGINES` (`interactive-schema.ts`), currently holding `atom-bond-builder` at `1.2.0` and `equation-balancer` at `1.1.0` until manual Vercel promotion.
  - Integrated dynamic playgrounds into both actual PCV-1 enriched pilot JSONs (`src/lib/narrated-lessons/__fixtures__/pcv1-refinement3/*.refinement3-v1.9.0.json`) with 0 non-interactive field changes; NOT published to live CDN prior to owner manual Vercel promotion.
  - **Refinement 3 Final Corrections & Controlled Publication (`bdb57e90`, `cd041363`, CDN `v103`):** Replaced hardcoded scratch test paths with portable repo-relative fixtures; strengthened ionic electron-transfer conservation & UI clamping; proved genuine valid Measurement `1.4.0` / Data Stats `1.5.0` / Geometry `1.6.0` / Number Manipulative `1.7.0` pilots stay blocked after scoped Chemistry activation; verified Explore Further isolation across all 4 interfaces + `isAssessment: true` protection; ran clean full repository Vitest (**Exit code 0 — `103/103` files, `3,889/3,889` tests passed, 0 worker errors**); reconciled cumulative **Authoring Kit v2.6** (165 entries, POSIX ZIP, zero duplicate source files, updated v2.6 single-file reference). Following owner manual Vercel promotion of `cd041363`, verified scoped `1.9.0` activation directly in live production JS chunks (`4736-aeb84a5c3dedf6f2.js`, `8171.9d37c0eb79cc600d.js`) and published both upgraded pilot lessons via `--skip-media` (0 paid media regenerated) to live CDN **`v103`** (`49` lessons): Basic 8 Atoms (`64fb68126435`) and Hydrocarbons (`5c82c89a794b`), preserving all prior/original rollback packages. Stopping here for owner practical testing; Step 5G, Step 5H, Step 6, remaining 6 pilot lessons, and Claude's paused Audit Checkpoint 3 remain preserved untouched.
- `f5150330` — **Step 5E-A (Shared Accessibility Improvements: D-038, D-039, D-040, D-042)**: Implemented; independent browser accessibility verification outstanding.
- `1e2ed1b9` — **Step 5E-B (Geometry Educational Close-Out: D-031)**: Geometry educational close-out implemented.
- `d9c64274` — **Step 5E-C (Simultaneous Linear Equations D-032 & Positional Quartiles D-011)**: Simultaneous equations and selectable quartile convention implemented.
- `d08f01f1` — **Step 5F (Primary Number Manipulatives — `construction-lab`, `labKind: 'number-manipulative'`, `engineVersion: '1.7.0'`, `productionVersion: '1.3.0'`)**: Primary Number Manipulatives implemented.
- **Step 5G (Dynamic Physics Workbench — `construction-lab`, `labKind: 'physics-workbench'`, `engineVersion: '1.10.0'`, shared `productionVersion: '1.3.0'`)**: Implemented on isolated branch `student-enrichment-step5g-physics-workbench` and integrated into `fixed-version` at `9472230f` (**production-inactive** until review & manual Vercel promotion). Covers all 6 bounded domains (Reflection, Refraction/Snell/TIR, Thin Lenses, Spherical Mirrors, Moments & Equilibrium, Simple Machines), 10-slide pilot (`public/preview-fixtures/step5g-physics-workbench-pilot.json`), gated preview route (`/narrated-lessons/physics-workbench-pilot-preview`), `Explore Further`, `isAssessment: true` protection, and cumulative **Authoring Kit v2.7** (POSIX ZIP).
- **Step 5G.1 & Final Closure (`cf1a4108` live verified; closure prepared on `student-enrichment-step5g-closure`)**: Verified Step 5G.1 live on `https://gam-it-service.app` (`4736-c04706eb4ed1d9cc.js`) and Linux CI Run `46174238435` (`verify`/`rules`/`e2e-python-sandbox` all `success`). Completed final schema hardening (mandatory goals for `independent-challenge`/`isAssessment`, metric-specific tolerance bounds, model/UI achievability validation), prepared scoped capability activation (`construction-lab:physics-workbench: '1.10.0'`, preserving shared `productionVersion: '1.3.0'`, Chemistry `1.9.0`, and all unrelated pending restrictions), added 6-mode Chromium E2E spec (`tests/e2e/engines/physics-workbench.spec.ts`) + full-repo Linux Vitest to `foundation-verification.yml`, and packaged cumulative **Authoring Kit v2.9**. Awaiting ChatGPT sign-off and manual Vercel promotion; Step 5H not commenced.
- **Step 5H**: Visual Programming, Art Studio and Game Zone remains the next planned foundation assignment (not commenced).
- **Step 6**: Final Foundation Integration remains planned.

## Engine state (verified from `src/lib/narrated-lessons/interactive-schema.ts`)
| Engine | engineVersion | productionVersion |
|---|---|---|
| code-playground | 1.0.0 | 1.0.0 |
| construction-lab | 1.10.0 | **1.3.0** (`productionCapabilities`: **`atom-bond-builder: 1.9.0`**, **`equation-balancer: 1.9.0`** LIVE; **`physics-workbench: 1.10.0`** scoped-active pending manual Vercel promotion; `measurement-lab 1.4.0`, `data-stats-lab 1.5.0`, `geometry 5E 1.6.0`, `number-manipulative 1.7.0` remain **NOT** production-activated) |
| rule-explorer, graph-slider, process-stepper, diagram-hotspots | 1.0.0 | 1.0.0 |
| math-evaluator | 1.1.0 | 1.1.0 (extended with exact `simultaneous-linear` 2×2/3×3 RREF) |
| sort-classify | 1.0.0 | **null** |

## Stage status
| Stage | Gemini status | Audit status (Claude) |
|---|---|---|
| 1–4F | Implemented | Sanitiser, registry, gate, boundaries verified; engine-by-engine render audit ongoing |
| 5A | Implemented | Math oracle reproduced; 37 adversarial cases pass; oracle fails CI on discrepancy |
| 5B | Implemented | Existing tests pass; independent verification **not yet done** |
| 5C | Implemented | Model code reviewed; rendered scales not yet inspected in a browser |
| 5D | Implemented (+ D-011 selectable positional quartiles) | Renderer defects fixed by audit (D-004..D-008, D-025); stats maths hand-verified |
| 5E | Close-out implemented (5E-A, 5E-B, 5E-C) | Awaiting independent audit re-verification (Claude's `VERIFICATION_REQUIRED` states preserved) |
| 5F | Implemented (1.7.0, production gate closed at 1.3.0) | Awaiting independent audit |
| 5G | Closed & scoped-active (`physics-workbench: 1.10.0`, awaiting manual Vercel promotion) | Chromium 6-mode E2E wired in CI; mobile/WebKit/axe & independent audit open (`D-046`) |
| 5H | Not started (planning audit preserved) | Python sandbox prerequisite met by audit |
| 6 | Not started | — |

## Next assignment
Await ChatGPT review of Step 5G Final Closure (Authoring Kit v2.9) and owner manual Vercel promotion before commencing Step 5H (Visual Programming, Art Studio and Game Zone).

## Changes made by the audit that touch Gemini-built code (preserved untouched)
- `data-stats-engine.ts`: "no mode" only when no value repeats ([3,3,3] has mode 3; [1,1,2,2] is bimodal).
- `DataStatsLab.tsx`: dot plot, pictogram, frequency polygon, numeric y-axes.
- `python-runner.ts`: sandboxed iframe execution; oversized input refusal; `strictInput` fix.
- `pseudocode-runner.ts`: ARRAY declarations capped at 100,000 cells.
- `/api/narrated-lessons/ask`: server-side authorisation and Firestore-backed shared daily cap.
- `scripts/math-oracle/run-independent-oracle.ts`: honest executed/distinct counts; non-zero exit on any discrepancy; `--no-write`.

---

## Phase 2 — Comprehensive Gradebook & Academic Reporting Integrity Programme
- **Branch:** `feat/academic-integrity-phase-2`
- **Baseline:** `origin/fixed-version` (`3cefe0cb164c835cb305496efbc90a54966e3cb8`, incorporating ACAD-01 `d9a6b6b5` and ACAD-02 `b078e211`)
- **Checkpoint 1 — Academic Foundation (Complete, 2026-12-15):**
  - Architecture & data-flow inventory + 4-checkpoint roadmap: `docs/academics/PHASE_2_ARCHITECTURE_INVENTORY_AND_ROADMAP.md`
  - Authoritative Academic Calculation Contract + 12 CI invariants: `docs/academics/ACADEMIC_CALCULATION_CONTRACT.md`
  - Historical Academic Configuration Specification (`ACAD-03`): `docs/academics/HISTORICAL_CONFIGURATION_SPEC.md`
  - Registered `ACAD-03`–`ACAD-10` in `docs/CONSOLIDATED_DEFECT_REGISTER.csv`.
  - Baseline academic regression & exact-rational oracle verified green (`44/44` tests across `academic-source-selection.test.ts` and `audit-academic-report-integrity.test.ts`).
- **Next:** Checkpoint 2 — Core Integrity (`ACAD-03`, `ACAD-04`, `ACAD-06`, `ACAD-08`, `ACAD-09`, `ACAD-10`).
- **Checkpoint 2 — Core Academic Integrity (Complete, 2026-12-15):**
  - Reconciled canonical defect register (`ACAD-01`–`ACAD-13`) with Claude CP0 (`0a8a0050`) cross-references.
  - `ACAD-03`: Implemented `src/lib/academic-period-config.ts` (versioned `academicPeriodConfigs`, 4 states, class/subject overrides, embedded provenance, non-fabrication warning) and preserved archived v4 snapshots in `isAcademicSnapshotUsable()`.
  - `ACAD-04`: Replaced all inline `Math.round()` weighted score calculations in `manual-entry/page.tsx` with `roundHalfUpScore()`.
  - `ACAD-06`: Replaced hardcoded `getGradeForScore()` in Subject Zoom (`reports/academics/page.tsx`) with `getSeriesGradeFromScore()` respecting `schoolProfile.gradingSystem`.
  - `ACAD-08`: Implemented `src/lib/assessment-validation.ts` (`validateAssessmentInput`, `isRawAssessmentRecordValid`), enforced defensive engine exclusion + `hasInvalidRecords` flagging in `academic-series.ts`, and wired validator into `admin/migration/page.tsx`.
  - `ACAD-09`: Implemented `src/lib/report-card-revision.ts` and wired mandatory correction reason, `revisionHistory`, and `AMEND_PUBLISHED_REPORT_CARD` audit logging into `report-card-manager.tsx`.
  - `ACAD-10`: Extended `isAcademicSnapshotUsable()` and snapshot writes with `configVersion`, `gradingSystemHash`, `rosterSignature`, and `subjectSignature`.
  - `ACAD-11`: Implemented shared `src/lib/academic-ranking.ts` (`compareAcademicStanding`, `rankAcademicStandings`, competition ranking `1,2,2,4`, provisional incomplete labelling respecting exemptions) and wired into `reports/academics/page.tsx`.
  - `ACAD-13`: Fixed `functions/src/term-management.ts` (`requestTermUnlock`) to scope disposable snapshot invalidation strictly to the unlocked `termId` and preserve official frozen `term_report_cards` via `term_report_cards_archive` + in-place unlock metadata instead of deleting them.
  - Integrated Claude's 21,253-case oracle (`audit-academic-oracle-p2.test.ts`), converting C10/C11 defect reproductions to passing acceptance tests, and added `src/lib/academic-phase2-integrity.test.ts` (15 tests).
- **Next:** Checkpoint 3 — Integration & Experience (`ACAD-05`, `ACAD-07`, UX calculation breakdown & warnings, cross-module export parity, rules/security & performance benchmarks) and Checkpoint 4 (`ACAD-12` CI gate).


## 2026-12-15 — Academic Integrity Phase 2: Checkpoint 3 Integration & Governance
- **Branch:** `feat/academic-integrity-phase-2` (built on verified Checkpoint 2 candidate `da553de3ae9169dffde0741a9b81419a7784233e`).
- **Incorporated Claude CP1 Review (`a64e1e85`):** Addressed all `H1`–`H10`, `C1`–`C5`, and `R1`–`R4` conditions across code, Firestore rules, and updated specifications (`HISTORICAL_CONFIGURATION_SPEC.md`, `ACADEMIC_CALCULATION_CONTRACT.md`, `PHASE_2_ARCHITECTURE_INVENTORY_AND_ROADMAP.md`).
- **Defect Register (`ACAD-01`–`ACAD-15`):** Reconciled `docs/CONSOLIDATED_DEFECT_REGISTER.csv`, adding `ACAD-14` (CSV genuine-zero & historical headers) and `ACAD-15` (incomplete-result ranking non-displacement); retained `FIXED_PENDING_AUDIT` (no premature `CLOSED`).
- **End-to-End Integration:**
  - `ACAD-03`: Canonical period IDs, immutable `academicPeriodConfigs/{id}/revisions/rev_{v}` persisted on term close (`executeAcademicClose`), consensus embedded provenance conflict detection, verified historical snapshot guard, and UI warning banners in Master Score Sheet.
  - `ACAD-08`: Wired `validateAssessmentInput()` across all 6 assessment-writing paths (Manual Gradebook Entry, Assessment Feedback Form, Assignment Grader, Server Quiz Submit, Offline Sync Quarantine, Admin Migration) + Firestore rules `isValidAssessmentPayload()`, plus end-to-end `recorded`/`missing`/`absent`/`exempt`/`deferred`/`not_conducted`, bonus marks, and `dataQualityFlags`.
  - `ACAD-11` & `ACAD-15`: Integrated shared `rankAcademicStandings()` with non-displacement completeness gate into Report Card Manager (single & batch) and Master Score Sheet.
  - `ACAD-09` & `ACAD-13`: Transactional published report card revisions (`report-cards/{id}/revisions/{revId}`) with full reproducible figures; hardened `requestTermUnlock()` with pre-commit archiving to `term_report_cards_archive`, abort-on-failure, idempotency, and authorised archive retrieval.
  - `ACAD-05`, `ACAD-07`, `ACAD-10`, `ACAD-14`: Reconciled legacy `gradebook2-manager.tsx` & `HTMLReportCard.tsx`; tenant-scoped `subject-relinker.tsx`; extended snapshot dependencies (`R3`); extracted genuine-zero preserving `buildMasterSheetCsv()`.
- **Next:** Checkpoint 4 — Permanent CI Academic Integrity Gate (`ACAD-12`), bounded read-only school impact & recovery assessment, and final independent acceptance.

## 2026-12-16 — Academic Integrity Phase 2: Checkpoint 4 Gate, Workstream L & Integrated Acceptance
- **Branch:** `feat/academic-integrity-phase-2-cp4` (isolated successor branch off exact Checkpoint 3 candidate `1637e096c811fb9b47dba79aa968873740882d4b`, preserving `feat/academic-integrity-phase-2` intact for Claude's independent Checkpoint 3 audit).
- **Reconciled `ACAD-16`, `ACAD-17`, `ACAD-18` (Claude CP2 audit `82c509d3`):**
  - Registered `ACAD-16`, `ACAD-17`, and `ACAD-18` as separately identifiable rows in `docs/CONSOLIDATED_DEFECT_REGISTER.csv` (`FIXED_PENDING_AUDIT`, not closed prior to Claude's independent acceptance).
  - `ACAD-16`: Hardened `functions/src/academic-rollover.ts` (`executeAcademicClose`) so re-closing a term automatically archives any unarchived existing frozen `term_report_cards` doc to `term_report_cards_archive` prior to overwrite (fail-closed read, non-destructive re-close).
  - `ACAD-17`: Removed loose `idLower.includes(normTermKey)` substring matching from both `functions/src/term-management.ts` and `functions/src/academic-rollover.ts`; scoped snapshot invalidation strictly to exact `termId` (or exact normalized `academicYear_term` when `termId` absent) and preserved archived snapshots of other terms.
  - `ACAD-18`: Passed `targetRosterSignature` and `targetSubjectSignature` into `isAcademicSnapshotUsable()` in `src/app/dashboard/reports/academics/page.tsx`, fixed `currentSchoolSettings` → `schoolSettings` prop typo, and wired atomic `academicConfigVersion: increment(1)` writes in `src/app/dashboard/admin/school-profile/page.tsx` and `src/app/dashboard/academics/academics-client.tsx`.
- **Completed `ACAD-12` (Permanent Academic Calculation Integrity Gate):**
  - Added `scripts/audit/academic-integrity-manifest.json`, `scripts/audit/academic-integrity-negative-controls.ts` (5 meaningful negative controls proving pre-fix/weakened mutants fail), and `scripts/audit/academic-integrity-gate.mjs` (static `.skip`/`.only`/`.todo`/`xit`/`fit`/`skipIf` safeguard, dual `firestore.rules` parity, Vitest JSON runtime floor `>= 90` with `0` failed/pending/todo, 5 negative controls, and optional `--with-rules` Firestore emulator suite).
  - Wired mandatory `academic-integrity-gate` job (`set -euo pipefail`, Java 21 Firestore emulator rules + Cloud Functions build) into `.github/workflows/foundation-verification.yml` without weakening or removing any existing Foundation Verification checks.
- **Completed Workstream L (Read-Only Impact Assessment & Controlled Recovery Guide):**
  - Authored `docs/academics/WORKSTREAM_L_SCHOOL_IMPACT_ASSESSMENT.md`, `docs/academics/ADMINISTRATOR_RECOVERY_GUIDE.md`, and pure read-only classifier `src/lib/academic-impact-assessment.ts` distinguishing Confirmed Discrepancies, Potential Discrepancies, Insufficient Historical Evidence, Previously Issued Official Records, and Unpublished/Provisional Calculations (zero live writes or migrations).
- **Integrated Desktop, Tablet & Mobile Browser Acceptance (`tests/e2e/academic-integrity-acceptance.spec.ts`):**
  - Executed authenticated synthetic Chromium Playwright acceptance across Desktop (`1280×800`), Tablet (`768×1024`), and Mobile (`390×844`): `3/3` passed, `0` axe WCAG 2.0/2.1 A/AA violations, `0` horizontal overflow, 6 screenshots + actual browser-downloaded CSV (`master-score-sheet-synthetic.csv`) and PDF (`report-card-official-synthetic.pdf`) saved in `docs/academics/evidence/cp4-browser-acceptance/`.
- **Clean Verification on Checkpoint 4 Worktree:**
  - `node scripts/audit/academic-integrity-gate.mjs`: PASS (`4/4` suites, `92/92` tests, `5/5` negative controls, exit `0`).
  - Full repository Vitest regression (`npx vitest run`): `171/171` files, `4,648/4,648` tests passed, exit `0`.
  - TypeScript ratchet (`node scripts/audit/tsc-report.mjs --ratchet`): PASS (`350 <= 351`, exit `0`).
  - Lockfile sync (`check-lockfile-sync.mjs`): PASS (`1,301` packages matched, exit `0`).
  - Cloud Functions build (`npm --prefix functions run build`): PASS (exit `0`).
- **Awaiting:** Claude's independent Checkpoint 3 & Checkpoint 4 audit sign-off and remote CI confirmation before any merge or promotion.

## 2026-12-16 — Academic Integrity Phase 2: Checkpoint 4 Final Consolidated Corrective Iteration
- **Branch:** `feat/academic-integrity-phase-2-cp4` (successor commit on `99546f7b720b4b21cbd69f53c57c91b85fede969`, preserving `1637e096` and `99546f7b` intact; Claude's `src/lib/__tests__/audit-*.test.ts` files untouched).
- **Reconciled Claude CP3 Audit (`acd9a8eb`) Findings (`ACAD-19`, `ACAD-20`, `ACAD-21`) & Strengthened `ACAD-03`, `ACAD-08`, `ACAD-13`, `ACAD-14`:**
  - **`ACAD-19` (High):** Stamped canonical `termId: buildTermId(selectedYear, selectedTerm)` on every snapshot write in `src/app/dashboard/reports/academics/page.tsx`. Updated both `functions/src/term-management.ts` (`requestTermUnlock`) and `functions/src/academic-rollover.ts` (`executeAcademicClose`) to resolve snapshots via canonical `buildTermId(academicYear, term)` when `termId` is absent, invalidating archived snapshots of the unlocked/re-closing term while preserving other terms and other schools. Verified with real `buildAcademicSnapshotDocId()` IDs without `termId` (`academic-phase2-integrity.test.ts`).
  - **`ACAD-20` (Medium):** Updated `executeAcademicClose` to derive closed period configuration from unanimous embedded provenance on frozen `report-cards` first, then prior `historical_locked` config, falling back to live `schoolSettings` only when neither exists; flags conflicting card weights (`hasProvenanceConflict: true`); preserves original `historical_locked` root weights on re-close while appending immutable `revisions/rev_XXXX`.
  - **`ACAD-21` (Medium):** Recorded `rankingPolicy: 'unspecified'` (never fabricating `'average'`) on closed periods without configured policy; exported shared `resolveEffectiveRankingPolicy()` (`src/lib/academic-ranking.ts`) with consistent backward-compatible default `'total_then_average'` and wired into both `report-card-manager.tsx` (single & batch) and `reports/academics/page.tsx`.
  - **`ACAD-03` (High):** Wired `resolveAcademicPeriodConfig()` into `report-card-manager.tsx` (single & batch) and `my-grades/page.tsx` (Student My Grades & Parent Ward Grades) in addition to Master Score Sheet & Subject Zoom.
  - **`ACAD-13` (High):** Added lightweight authorised **Version History & Preserved Archives** modal in `report-card-manager.tsx` (Director/Administrator/SuperAdmin only, tenant-scoped by `schoolId`), retrieving `report-cards/{id}/revisions` and `term_report_cards_archive`, clearly separating Current Official Version from superseded amendments and pre-unlock frozen archives, with print support.
  - **`ACAD-08` (Medium):** Strengthened `isValidAssessmentPayload()` in both `firestore.rules` and `src/firestore.rules` to enforce `score <= maxScore` (unless explicit `allowBonusMarks` / `bonusApproved` flag) and non-empty `schoolId`; tightened `academicPeriodConfigs` `get` rule against cross-school `resource == null` existence probes; added emulator tests in `tests/rules/academic-integrity.rules.test.ts`.
  - **`ACAD-14` (Production PDF Export Path):** Upgraded Playwright acceptance export to invoke production `createCaptureHost()` / `captureCard()` / `addCanvasToPdf()` from `src/app/dashboard/report-cards/report-card-pdf.ts`, generating a verified `420 KB` A4 PDF alongside the `buildMasterSheetCsv()` CSV export.
  - **Defect Register:** Reconciled `ACAD-01` through `ACAD-21` in `docs/CONSOLIDATED_DEFECT_REGISTER.csv` (`ACAD-19`..`ACAD-21` registered as `FIXED_PENDING_AUDIT`; none closed prior to Claude's independent acceptance).
