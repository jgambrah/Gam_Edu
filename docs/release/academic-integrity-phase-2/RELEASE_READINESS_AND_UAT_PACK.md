# GAM EDU — Academic Integrity Phase II: Release Readiness, UI Continuity, UAT & Deployment Pack

**Release Integration Branch:** `release/academic-integrity-phase-2-integration`  
**Base (`origin/fixed-version`):** `5d941673e4d30217f39c98ec516bcd57f739ead0`  
**Accepted Frozen Academic Candidate:** `d9b05a041b911fc3ed52a722d710e9df0441f55a` (`audit/academic-integrity-phase-2-final`)  
**Final Independent Audit Report:** `docs/audit/2026-12-15/ACADEMIC_PHASE2_FINAL_ACCEPTANCE.md` (`ba861ec4`)  
**Acceptance Ledger:** `docs/audit/2026-12-15/ACADEMIC_ACCEPTANCE_LEDGER.json` (`open: []`, 0 unresolved `it.fails`)

---

## 1. Protection of Existing Accepted GAM EDU Functionality

`origin/fixed-version` advanced by 2 commits after the Phase II merge-base (`3cefe0cb`):
1. `7b86040d` — Director/Administrator staff signature upload & management with auto-compression (6 files).
2. `5d941673` — Director Collection Rate card displaying waivers and net collectible target (`ExecutiveDirectorCockpit.tsx`).

**Merge Result:** Clean zero-conflict `--no-ff` merge (`021c3285d34a163d3cf15c985a4d8eb5b6c704e7`).
- **Zero overlap** with finance, billing, approved fee schedules, Term Bills, admission quotes, payment receipts, Paystack MoMo collections/settlements, staff signatures, Director Collection Rate card, Smart Bell, Teacher Observation, or Student Enrichment Under Construction status.
- **Zero modification** to any accepted academic product code, Firestore rules, Cloud Functions, or independent audit test file from `d9b05a04`.

---

## 2. UI Continuity Inventory (vs Current Production / `fixed-version` `5d941673`)

| # | Screen / Workflow | Class | Summary of Visible Difference |
|---|---|---|---|
| 1 | Dashboard & Navigation | **A — No visible change** | Unchanged. |
| 2 | Manual Assessment Entry | **B — Minor visual/wording** | Same matrix & controls; clearer validation error toasts for negative/over-max marks. |
| 3 | Master Score Sheet | **C — New control/info** | Adds slim Historical Period Configuration Banner (locked weights or amber Unverified notice) and `Provisional (Incomplete)` rank badges; genuine `0` renders as `0`. |
| 4 | Report Card Manager | **C — New control/info** | Adds single `Version History` footer button (Director/Owner/Administrator only). |
| 5 | Subject Zoom | **B — Minor visual/wording** | Same UI; grade badges & histogram buckets use `schoolProfile.gradingSystem`. |
| 6 | Academic Configuration Settings | **A — No visible change** | Same UI (`academicConfigVersion` increments silently; bonus-policy UI deferred). |
| 7 | Term Closing & Reopening | **A — No visible change** | Same controls; archive preservation & period-config locking happen server-side. |
| 8 | Report Correction & Reissue | **D — Changed workflow (safeguard)** | Amending an already `Published` card prompts for a mandatory written `correctionReason` before saving/re-signing. `Draft` cards unchanged. |
| 9 | Version History | **C — New control/info** | New modal in Report Card Manager (Director/Owner/Admin only) showing Current Official Version, Published Amendments, and Pre-Unlock Frozen Archives with Print & explicit error/retry states. |
| 10 | My Grades (Student) | **A — No visible change** | Same UI; honours historical period configuration behind the scenes. |
| 11 | Parent / Ward Academic Reports | **A — No visible change** | Same UI; frozen official cards remain visible during correction windows. |
| 12 | PDF & CSV Export Controls | **B — Minor visual/wording** | Same buttons; CSV preserves genuine `0` and stamps historical/unverified weight headers. |

**No Category E (Significant interface redesign) exists anywhere in this release.**

---

## 3. Safe Owner Preview & Isolated Local Emulator Testing

> **CRITICAL SAFETY WARNING:** Do **NOT** assume a Vercel Preview URL uses a separate database. Unless a dedicated staging Firebase project is explicitly configured in Vercel Preview environment variables, a Vercel Preview deployment points at the **LIVE production Firebase project** and could modify live school records!

**Recommended 100% Isolated Zero-Live-Data Preview (Firebase Emulators):**
1. Ensure Java 21+ and Node 20/22 are installed.
2. Check out the integration branch (`release/academic-integrity-phase-2-integration`) and run `npm ci`.
3. Build with emulator wiring enabled:
   ```bash
   NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-gam-edu npm run build
   ```
4. Start the isolated Auth + Firestore emulators alongside the local Next.js server:
   ```bash
   npx --yes firebase-tools@15.35.0 emulators:exec --only auth,firestore --project demo-gam-edu --config firebase.emulators.auth.json "npx next start -H 127.0.0.1 -p 3000"
   ```
5. Open `http://127.0.0.1:3000`. All reads/writes stay strictly in local ephemeral emulator memory — **guaranteed zero connection to live school records**.

---

## 4. Practical Owner UAT Checklist (Synthetic Records Only)

- [ ] **Early Childhood (0/100 exam-only):** Enter exam marks (`0` and `85`); confirm CA is omitted/null and total equals exact exam percentage.
- [ ] **Primary (50/50 split):** Enter `15/15` CA + `57/100` Exam; confirm exact half-up rounding (`CA 50`, `Exam 29`, `Total 79`).
- [ ] **JHS (30/70 + BECE Mock):** Confirm 30/70 end-of-term split, 0/100 Mock series isolation, and BECE aggregate ranking.
- [ ] **Manual Gradebook Validation:** Attempt `-5` and `110/100` -> blocked with clear message; enter genuine `0` -> saved and shown as `0` (not blank).
- [ ] **Master Sheet & Provisional Ranking:** Leave 1 pupil with only 1 of 5 subjects scored at `98%`; confirm complete pupils hold Official `#1..#K` and incomplete pupil shows `Provisional (Incomplete)` after complete pupils.
- [ ] **Report Card Manager Consistency:** Verify scores, grades, and class positions match Master Score Sheet identically for both single compile and bulk compile.
- [ ] **Individual & Bulk Print / PDF & CSV Downloads:** Download Report Card PDF (verify layout, pagination, figures) and Master Sheet CSV (verify genuine `0` as `0`, missing as blank, and weighting header).
- [ ] **Historical Term Protection:** Close a 50/50 term, change live school settings to 30/70, reopen past term -> confirm historical banner shows locked `50/50` and figures remain unchanged.
- [ ] **Published Amendment & Version History:** Click **Update & Re-Sign** on a `Published` card -> confirm blank reason is blocked, valid reason creates immutable revision, and **Version History** clearly distinguishes Current Official Version vs prior revision with Print working.
- [ ] **Term Unlock & Re-Close:** Unlock closed term -> confirm frozen card preserved in `Version History` archives and still readable by Parent/Student; edit & re-close -> confirm updated official card replaces live view while original remains in archive.
- [ ] **Role Restrictions:** Confirm Teacher cannot see `Version History` or change `schoolSettings.allowBonusMarks`; Accountant cannot change `allowBonusMarks` (but can still save unrelated finance settings); Student/Parent see only published reports and cannot access Master Sheet.
- [ ] **Finance & Paystack Smoke Regression:** Open Executive Director Cockpit (confirm waivers & net collectible target card), Term Bills, Fee Schedules, Payment Recording, and Paystack MoMo Settings -> confirm all render and function unchanged.

---

## 5. Deployment Readiness, Auto-Deploy Risk & Rollback Plan

### Components Requiring Coordinated Deployment
| Component | Changed? | Deployment Action Required |
|---|---|---|
| **1. Firestore Security Rules** (`firestore.rules`) | **YES** | Deploy via `firebase deploy --only firestore:rules` **FIRST** (strictly backward-compatible with existing production app; adds immutable rules for new collections + authoritative `allowBonusMarks` guard). |
| **2. Cloud Functions** (`functions/`) | **YES (4 of 21 functions)** | Deploy **only** the 4 affected functions via `firebase deploy --only functions:onAssessmentWriteForSummary,functions:flushDirtyClassSeriesProfiles,functions:requestTermUnlock,functions:enforceTermRolloverSafetyNet` **SECOND** (strictly backward-compatible; finance, Paystack, daily billing, and auth-claims functions are untouched). |
| **3. Firestore Indexes** (`firestore.indexes.json`) | **No file diff** | All new queries use single-field equality (`where('schoolId','==',...)`) or two-field equality (`schoolId` + `studentId`). Verify during post-deploy smoke test that `term_report_cards_archive` query succeeds; if Firestore requests a composite index on `(schoolId ASC, studentId ASC)`, create it cleanly via console link. |
| **4. Vercel Application** (Next.js) | **YES** | Promote manually in Vercel **LAST** after rules and functions are live, then verify on `https://gam-it-service.app`. |

### Live Production SHA & Auto-Deploy Risk Check (MUST VERIFY BEFORE MERGING TO `fixed-version`)
- **Live Production SHA:** Probing `https://gam-it-service.app` confirms `Server: Vercel` (`200 OK`), but Vercel/Next.js does not expose the deployed Git commit SHA publicly. **Do not assume `5d941673` is already live** — the Owner MUST record the actual currently serving production SHA from Vercel Dashboard → Production Deployment before merging or promoting (for exact rollback reference).
- **Vercel Auto-Deploy:** No `vercel.json` exists in the repo; per `AGENTS.md` rule 6, production promotion is manual. Confirm in Vercel Dashboard → Project Settings → Git that `fixed-version` does **not** auto-promote to production before merging the PR.
- **Firebase App Hosting (`apphosting.yaml`):** `apphosting.yaml` exists in the repo root. Confirm in Firebase Console → App Hosting that no backend is bound to `fixed-version` with automatic rollouts enabled before merging.
- **GitHub Actions:** None of the 3 workflows (`foundation-verification.yml`, `rules-tests.yml`, `unit-tests.yml`) deploy to Vercel or Firebase (`permissions: contents: read`, zero deploy secrets).

### Rollback Plan (Previous Known-Good Versions)
- **Previous known-good Git SHA on `fixed-version`:** `5d941673e4d30217f39c98ec516bcd57f739ead0` (or the actual currently serving production SHA confirmed in Vercel Dashboard).
- **Vercel rollback (Step 1):** Instant 1-click re-promote of the previous production deployment in Vercel Dashboard.
- **Cloud Functions rollback (Step 2):** Re-deploy only the 4 affected functions from the previous known-good SHA (`git checkout <prev-sha> -- functions && firebase deploy --only functions:onAssessmentWriteForSummary,functions:flushDirtyClassSeriesProfiles,functions:requestTermUnlock,functions:enforceTermRolloverSafetyNet`).
- **Firestore Rules rollback (Step 3):** Re-deploy `firestore.rules` from the previous known-good SHA (do **not** delete any newly created `academicPeriodConfigs`, `term_report_cards_archive`, or `report-cards/*/revisions` documents — they are additive and safely ignored by older app builds).
- **Live Data Policy:** Zero production migration, zero historical recalculation, zero live data modification is authorised. Any future school impact assessment must start strictly read-only (`docs/academics/WORKSTREAM_L_SCHOOL_IMPACT_ASSESSMENT.md`).

---

## 6. Residual Limitations & Pre-Release Verification Status

1. **Assessment status-only transitions & student reassignment (B.1 & B.2) — RESOLVED PRE-RELEASE:** `isNoOpForProfileAndVersion` in `functions/src/academic-summary.ts` now compares `status` (`recorded`/`absent`/`exempt`/`missing`/`deferred`/`not_conducted`) and `studentId` so status-only edits and student reassignments advance `classAverages.markVersion`/`lastMarkWriteAt` immediately while keeping pure term-close archival flag toggles 0-scan no-ops.
2. **Asynchronous assessment freshness & failed-event recovery (B.4):** `onAssessmentWriteForSummary` uses `retry: true` and applies monotonic freshness stamps *before* aggregate writes (no double-counting on retry). Malformed docs missing `schoolId`/`classId`/resolvable `termId` exit cleanly without throwing (no infinite retry loop). If Eventarc ever drops a permanently failing event, clicking **Refresh / Recompile Snapshot** on the Master Score Sheet immediately bypasses the cache and recomputes from authoritative `assessments`. Official closed-term reports are unaffected.
3. **Legacy snapshots without roster/subject signatures (B.3):** All pre-Phase-II snapshots (`calcVersion < 4`) are unconditionally rejected by `isAcademicSnapshotUsable`, and historical periods require `isVerifiedHistoricalSnapshot` (unverified historical snapshots are never accepted as verified official results). Active v4 snapshots written by the app always include `rosterSignature` and `subjectSignature`; clicking **Refresh** regenerates any legacy snapshot cleanly.
4. **Master Sheet `permission-denied` queries (`grades`, `reportCards`, `marks`) — RESOLVED PRE-RELEASE:** Confirmed zero production writers and no Firestore rules for the 3 speculative legacy aliases; removed all 3 redundant queries from `src/app/dashboard/reports/academics/page.tsx` (reducing live-compile collection queries from 6 to 3 authoritative ruled collections: `assessments`, `report-cards`, `term_report_cards`), added explicit retrieval-failure surfacing (`Academic Data Retrieval Failed` + retry + snapshot-save guard so failures can never render as zero/empty scores), and added zero-`permission-denied` assertions to the authenticated Master Sheet Playwright E2E suite. No Firestore security rules were weakened.
5. **Deferred bonus-policy UI:** `schoolSettings.allowBonusMarks` is protected in Firestore rules (Director/Owner/Administrator only, requiring `academicConfigVersion` advance), with no in-app toggle yet (owner-deferred as a separate future enhancement).
6. **School Orientation Package:** Accessible 1-page quick-reference PDF generated at `docs/release/academic-integrity-phase-2/GAM_EDU_SCHOOL_QUICK_REFERENCE_GUIDE.pdf`, accompanied by `SCHOOL_ORIENTATION_KIT.md` and live authenticated application screenshots in CI artifact `academics-app-e2e-results`.
7. **Live production verification:** Promotion is manual and not yet performed; verify live behaviour on `https://gam-it-service.app` only after explicit owner promotion.
