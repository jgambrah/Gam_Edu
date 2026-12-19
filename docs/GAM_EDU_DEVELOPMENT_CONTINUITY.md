# GAM EDU — Development Continuity & Authoritative Programme Ledger

**Repository:** `jgambrah/Gam_Edu`  
**Last Updated:** 19 December 2026 (H-04 Phase B Final Consolidated Engineering & Educational Closure + Controlled Baseline Integration)  
**Purpose:** Machine-independent recovery and handoff ledger so any authorised workstation can resume GAM EDU development directly from GitHub without local session history, office paths, or stored credentials.

---

## 1. Governance & Programme Roles

- **Product Owner:** Retains exclusive authority over `fixed-version` merges, production deployments, Firebase rules/indexes/Functions deployments, and financial release gates (`GAM_EDU_ENABLE_BULK_BILLING_POST`).
- **Gemini:** Primary developer.
- **ChatGPT:** Technical and educational coordinator.
- **Claude & Codex:** Independent acceptance and security audit.

---

## 2. Authoritative Checkpoints & Active Workstreams

| Workstream | Branch | Authoritative SHA | Status | Notes |
|---|---|---|---|---|
| **Fixed-Version Baseline** | `origin/fixed-version` | `6ab238cc5a32894f69e099e50466ffad1258bf71` | **Accepted Baseline** | Includes accepted CX-02 Teacher Observation confidentiality correction. |
| **QG-01 Quick Guides** | `origin/feat/contextual-quick-guides` | `d59daa56d51b32b17af2be8d6afa72690296e6a9` | **Preserved Unchanged** | 61 topics across 6 modules; Foundation Verification Run #165 (`50337549545`) 6/6 jobs green. |
| **QG-02 Quick Guide Refinements** | `origin/feat/contextual-quick-guides-refinement` | `02368d0668f023a7b86aeb27de0fe7f0c1068eb7` | **CI Verified (6/6 Green)** | Foundation Verification Run #166 (`50368296481`) 6/6 jobs green (including `npm ci` + TypeScript ratchet). |
| **QG-02 Operational Usability Corrections** | `origin/fix/qg02-school-management-usability` | `fdfd478d0bb5884e463191373ea4cdb569297240` | **CI Verified (6/6 Green)** | Foundation Verification Run #167 (`50368350961`) 6/6 jobs green + independent emulator E2E verified. |
| **QG-03 Integrated Candidate** | `origin/integration/qg03-guides-and-school-usability` | `682d0242fb69c181a20023665967cc1af1db462f` | **CI Verified (6/6 Green)** | Foundation Verification Run #168 (`50374725748`) 6/6 jobs green. |
| **QG-04 Dark-Mode & Readability Preview** | `origin/fixed-version` | `37f9c56b418b83b6fbc4c60dd703eebffc3e12b3` | **Owner Preview Ready** | Resolved dark-mode drawer surface/contrast defect (WCAG AA `>= 4.5:1`), refined `13px`/`1.6` instructional readability, integrated into `origin/fixed-version` for owner Vercel Preview (CI #169 6/6 green, #170 5/5 active green). |
| **Student Enrichment H-03 (Historical)** | `origin/feat/step5h-phase-b-corrective-3` | `d33de95c0227c4a316065755f65751b6522fba24` | **Historical Checkpoint** | Audited by Codex CX-03 (`5783cd81`) and Claude C-13 (`audit/c13-final-acceptance-2026-12-19` @ `dbbe45d5`). |
| **C-13 Corrective Successor (Claude)** | `origin/fix/c13-phase-b-corrective-successor-2026-12-19` | `9393e7161bbc0a054b8ce407773a720c3d1bbf8d` | **Conditionally Accepted** | Fixed C13-01 (learner-scoped attempt history) & C13-02 (8-variant exception attribution); CI #171 7/7 green. |
| **H-04 Phase B Final Closure** | `origin/feat/step5h-phase-b-final-closure-h04` | `3e0421e62ed0b28e1b332cc433a2a95db44b951c` | **Engineering Closure Complete** | Resolves C13-01..C13-07: durable learner-scoped formative persistence (`localStorage`/`sessionStorage`, zero PII, `client-formative-cache`), locally served version-pinned Monaco + accessible `<textarea>` fallback + offline Pyodide notice, `__name__ == '__main__'` plain/traced consistency, `_gam_vex_br` hidden from `globals()`/`dir()`, explicit `unsupported-range` numerical tier, 6-stage School Canteen Transfer lesson, Authoring Kit `v2.11r5` (`SHA-256: 846f78407c8599f65fd451214451520a466a6546f388d0444f3af0e267bdfa1d`), and bounded classroom pilot protocol (`docs/audit/2026-12-19/H04_EDUCATIONAL_QUALITY_AND_PILOT_PROTOCOL.md`). |
| **H-04 Controlled Baseline Integration** | `origin/integration/phase-b-final-h04-on-current-baseline` | See `git rev-parse` of this branch | **CI Verification Active (Not Merged to `fixed-version`)** | Reconciles H-04 (`3e0421e6`) with current `origin/fixed-version` (`37f9c56b`), preserving Quick Guides, CX-02, ACAD-12, rules parity, and Student Enrichment Under Construction release gate. D-053 remains separate. |
| **D-053 Isolated Successor** | `origin/fix/d053-r3-minimal-portfolio-g5-proposal` | `3bdfa819c3e248b982d30f43ba4c1f3243e60502` | **Proposal / Pending Acceptance** | Minimal `public_student_portfolios` projection & G5 rules reconciliation proposal. Kept separate from H-04. |

---

## 3. Completed QG-02 Corrections

### A. Quick Guide Refinements (`feat/contextual-quick-guides-refinement`)
1. **Dark-mode contrast fix (`QuickGuideDrawer.tsx`):** Fixed white-on-white drawer header under `html.dark` by using explicit `bg-white dark:bg-slate-950` and `text-slate-900 dark:text-slate-100` surfaces.
2. **Header anti-wrap & print hygiene (`QuickGuideButton.tsx`, `QuickGuideInfoButton.tsx`, `accounts/page.tsx`):** Added `whitespace-nowrap print:hidden` and removed `ml-2` wrap indentation on Accounts header.
3. **Role-filter & search usability (`QuickGuideDrawer.tsx`):** Added strict `allowedActiveTopicId` guard, full role display (`Role: Teacher · HoD`), category topic counts, `Expand all` / `Collapse all` toggle, and `44px` mobile touch targets.
4. **Focus restoration (`QuickGuideProvider.tsx`):** Prevented overwriting `lastTriggerRef` when focus is already inside `#gam-edu-quick-guide-drawer`.
5. **E2E & Visual Review Package (`tests/e2e/quick-guides.spec.ts`, `docs/evidence/qg02-visual-review/`):** Verified all 6 modules across `1366px`, `768px`, `390px`, `360px`, dark mode, live search, contextual info-icon deep-links, and 0 extra Firestore reads.

### B. Operational Usability Corrections (`fix/qg02-school-management-usability`)
1. **Teacher Observation & Appraisal (`src/app/api/observations/route.ts`, `[id]/route.ts`, `observations/page.tsx`):**
   - Exposed `scope.canManageRubrics` from server `resolveSupervisionScope`; Rubric Settings is now strictly read-only for ineligible roles (e.g. HoD / un-elevated Deputy).
   - Auto-initialised Teachers to `self_reflection` + own `teacherId` on direct tab click, relabelled tab to `Self-Reflection` for Teachers, and enabled `Continue Draft` for own drafts.
   - Filtered Conduct Observation Teacher dropdown to `obsScope.supervisedTeacherIds` for scoped supervisors.
   - Wired optional `lessonDeliveryEvidence` UI inputs (matching `LessonDeliveryEvidence` server contract) into Conduct, Detail, `POST`, `save_draft`, and `PATCH release`.
   - CX-02 confidentiality restrictions 100% preserved (32/32 tests green).
2. **Gradebook (`manual-entry/page.tsx`):**
   - Added prominent top-of-workspace closed-term / locked-period banner (`gradebook-term-locked-banner`) visible before data entry and disabled all 4 Save buttons when `termLocked` is true.
   - Protected non-`recorded` status records (`absent`/`exempt`/`deferred`/`not_conducted`) from accidental deletion on blank cell save; suppressed contradictory `"Saved Successfully"` toast when a clear-only attempt fails.
   - Genuine `0` marks remain preserved.
3. **Master Sheet (`reports/academics/page.tsx`, `src/lib/academic-class-access.ts`):**
   - Fixed broken archived-state link (`/dashboard/report-cards/student-parent-view` 404 -> `/dashboard/report-cards`).
   - Reconciled Teacher class access using explicit class teacher, co-teacher, timetable, and scoped subject (`targetClasses` non-empty) assignments without widening to unscoped classes, plus added `?classId=` URL authorization guard.
4. **Report Card Manager & Signing (`report-card-manager.tsx`, `signing/page.tsx`, `HistoricalReportCardView.tsx`, `report-card-signature.ts`):**
   - Unified Headmaster signature resolution across Report Card Manager and Signing Portal (non-blocking in Report Card Manager; prevents Update & Re-Sign from overwriting an existing signature with `null`).
   - Replaced raw JSON `<pre>` in `Inspect / Print Preserved Version` with formatted, A4-printable `<HistoricalReportCardView />` using `<ReportCardTemplate>` for complete archives and an honest immutable historical transcript for amendments and incomplete legacy archives; fixed modal print CSS so live `#print-area` is hidden when printing preserved records.

---

## 4. Outstanding Defects & Owner Decisions Required

1. **Gradebook Non-Scored Statuses & Lock Policy:**
   - Whether Teachers may enter `absent` / `exempt` / `deferred` / `not_conducted` statuses in `manual-entry/page.tsx`, whether `exempt` requires admin approval, how `exempt`/`deferred` affect Master Sheet/Report Card denominators, and whether `termLocked` should read an explicit closed-term flag on `schoolSettings` + enforce on `allow create` in `firestore.rules`.
2. **Report Card Signature Enforcement Policy:**
   - `/dashboard/report-cards/signing` currently blocks signing without a Headmaster signature image, whereas `ReportCardManager` permits publishing without one. Owner confirmation is required before adding any new mandatory publish block or relaxing the Signing Portal gate.
3. **Finance Corrective Proposal (`docs/QG02_FINANCE_CORRECTIVE_PROPOSAL.md` — Finance Frozen):**
   - Confirm whether `Administrator` should be granted `/dashboard/accounts` UI access (matching `finance-guard.ts`) or removed from `FINANCE_ROLES`.
   - Separately authorise retiring legacy `"Batch Bill Class (General)"` (`BulkBillingForm` missing `previewToken`), gating Accountant custom-charge switch on `isApprover`, and adding proactive read-only posting banner on Step 4.
4. **Smart School Bell SB-1 Implementation Plan (`docs/QG03_SMART_BELL_SB1_IMPLEMENTATION_PLAN.md`):**
   - Bounded plan prepared covering weekday selection, per-bell volume controls, empty override schedule validation, UI/API permission alignment, and existing Windows Controller v1.1.0 runtime verification. SB-2 (Android, physical siren, custom audio uploads) remains deferred.

---

## 5. Portable Environment Discovery & Test Prerequisites

Never hard-code OS usernames or office paths. On any Windows or POSIX machine:

1. **Git:** Check `PATH`, or on Windows also check `$env:LOCALAPPDATA\GitHubDesktop\app-*\resources\app\git\cmd`.
2. **Node.js & npm:** Node 20–24 LTS (`node -v`, `npm -v`). Always run `npm ci --no-audit --no-fund` in a clean worktree when validating `scripts/audit/check-lockfile-sync.mjs` and the TypeScript ratchet.
3. **Java 21 (for Firebase Emulators):** Check `java -version` (`>= 21`), or user-scoped portable JDK directories (e.g. `$env:LOCALAPPDATA\ws02-jdk21\jdk-21*`, `$env:USERPROFILE\.jdks\`). If absent, install official portable Eclipse Temurin JDK 21 in the user directory with vendor SHA-256 verification and session-scoped `JAVA_HOME` / `PATH`.
4. **Firebase CLI:** Use `npx --yes firebase-tools@15.35.0`.
5. **Playwright Browsers:** `npx playwright install chromium`.

### Standard Verification Commands

```bash
# Quick Guides unit & component tests
npx vitest run src/lib/quick-guides/quick-guides.test.ts src/components/quick-guides/QuickGuideDrawer.test.tsx

# Operational & CX-02 confidentiality regression tests
npx vitest run src/lib/academic-class-access.test.ts src/lib/report-card-signature.test.ts src/app/dashboard/report-cards/components/HistoricalReportCardView.test.tsx src/lib/observations/qg02-usability.test.ts src/lib/observations/cx02-confidentiality.test.ts src/lib/observations/tobs-final.test.ts

# Permanent Academic Calculation Integrity Gate (ACAD-12)
node scripts/audit/academic-integrity-gate.mjs

# TypeScript ratchet (requires exact package-lock.json node_modules via npm ci)
NODE_OPTIONS=--max-old-space-size=4096 node scripts/audit/tsc-report.mjs --ratchet

# Production build wired to isolated emulators + Quick Guides E2E
NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-gam-edu npm run build
npx --yes firebase-tools@15.35.0 emulators:exec --only auth,firestore --project demo-gam-edu --config firebase.emulators.auth.json "E2E_BASE_URL=http://127.0.0.1:3000 npx playwright test -c playwright.academics-app.config.ts tests/e2e/quick-guides.spec.ts"
```

---

## 6. Independent Acceptance Requirements & Standing Restrictions

- **Independent Acceptance Outstanding:**
  - Claude independent acceptance on frozen Student Enrichment H-03 (`d33de95c`).
  - Claude / Codex independent acceptance on QG-02 Quick Guide Refinements (`feat/contextual-quick-guides-refinement`) and QG-02 Operational Usability Corrections (`fix/qg02-school-management-usability`).
  - Owner visual review of `docs/evidence/qg02-visual-review/QG02_VISUAL_REVIEW_PACKAGE.zip` and Vercel Preview deployments.
- **Standing Production Restrictions:**
  - No `fixed-version` merge without owner sign-off.
  - No production promotion, no Firebase rules/indexes/Functions deployment, no production school data access, no financial configuration changes, no Student Enrichment changes, and no Phase C implementation.
