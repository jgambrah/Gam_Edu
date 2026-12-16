# GAM EDU — Phase 2 Academic Reporting Integrity: Architecture Inventory & Roadmap

**Programme:** Phase 2 Comprehensive Gradebook and Academic Reporting Integrity  
**Checkpoint:** Checkpoint 3 — End-to-End Integration, Governance & Verification  
**Branch:** `feat/academic-integrity-phase-2`  
**Verified Baseline:** `origin/fixed-version` @ `3cefe0cb164c835cb305496efbc90a54966e3cb8`  
**Date:** 2026-12-15  

---

## 1. Executive Summary

Checkpoint 3 completes end-to-end integration of all Checkpoint 2 foundational modules (`ACAD-03`–`ACAD-15`, excluding Checkpoint 4 CI wiring `ACAD-12`), incorporates every Claude Checkpoint 1 review condition (`H1`–`H10`, `C1`–`C5`, `R1`–`R4`), secures new collections in `firestore.rules` (verified in the isolated Firestore emulator), and delivers cross-module parity across Gradebook, Report Cards, Master Score Sheet, Subject Zoom, CSV/PDF exports, and Term Close/Unlock workflows.

---

## 2. Integrated Academic Subsystem Architecture

### 2.1 Assessment-Writing Paths (`ACAD-08` — All 6 Paths Validated)
| Interface / Writer | File Path | Target Collection | Validation & Status Enforcement |
|---|---|---|---|
| Manual Gradebook Entry (4 handlers: End-of-Term Matrix, Single Batch, Mid-Term Matrix, Mock Batch) | `src/app/dashboard/academics/gradebook/manual-entry/page.tsx` | `assessments` | `validateAssessmentInput()` + `roundHalfUpScore()` (`ACAD-04`, `ACAD-08`), respects `schoolSettings.allowBonusMarks`, stamps `status: 'recorded'`. |
| Individual Assessment Feedback Form | `src/app/dashboard/assessments/assessment-feedback-form.tsx` | `assessments` | `validateAssessmentInput()`, blocks negative/out-of-range marks, stamps `status: 'recorded'`. |
| Assignment Submission Grader | `src/app/dashboard/assignments/grade-submission-dialog.tsx` | `assessments` | `validateAssessmentInput()` before `setDoc`, stamps `status: 'recorded'`. |
| Server-Side Quiz Submission Action | `src/app/actions/quiz-submit.ts` | `assessments` | `validateAssessmentInput()`, `roundHalfUpScore()`, stamps `status: 'recorded'`. |
| Offline Grade Synchronisation Hook | `src/hooks/use-offline-sync.ts` | `assessments` | `validateAssessmentInput()` per queued entry; invalid entries quarantined to `gam_offline_grades_rejected_v1`. |
| Admin Bulk Migration Utility | `src/app/dashboard/admin/migration/page.tsx` | `assessments` | `validateAssessmentInput()`; rejects invalid/blank scores instead of coercing to `0`. |
| Firestore Rules Authoritative Guard | `firestore.rules` & `src/firestore.rules` | `assessments` | `isValidAssessmentPayload()` rejects `score < 0`, `maxScore <= 0`, and invalid `status` values. |

### 2.2 Reconciled Legacy Components (`ACAD-05`, `ACAD-07`)
| Component | File Path | Checkpoint 3 Status |
|---|---|---|
| Legacy Gradebook v2 Manager | `src/app/dashboard/academics/gradebook/gradebook2-manager.tsx` | Reconciled onto `computeUnifiedSubjectScore()` and marked `@deprecated`. |
| Legacy HTML Report Card | `src/app/dashboard/academics/gradebook/HTMLReportCard.tsx` | Reconciled onto `computeUnifiedSubjectScore()` and marked `@deprecated`. |
| Unmounted Subject Relinker | `src/components/dashboard/academics/subject-relinker.tsx` | Strictly tenant-scoped (`where('schoolId', '==', schoolId)` via `useCurrentSchool()`). |

### 2.3 Collections & Immutable Governance (`H2`, `H4`, `ACAD-03`, `ACAD-09`, `ACAD-13`)
| Collection | Purpose | Security Rule Enforcement |
|---|---|---|
| `academicPeriodConfigs/{schoolId}__{periodId}` | Per-period active/locked academic configuration | Director/Owner/Admin only; `historical_locked` immutable; `delete: if false`. |
| `academicPeriodConfigs/{id}/revisions/{revId}` | Immutable configuration revision history | Append-only by Director/Owner/Admin; `update, delete: if false`. |
| `report-cards/{cardId}/revisions/{revId}` | Immutable published report card amendment history | Transactional write on `Published` edits with mandatory `correctionReason` + full prior figures; `update, delete: if false`. |
| `term_report_cards_archive/{archiveId}` | Immutable archive of frozen term report cards preserved before term unlock | Readable only by Director/Owner/Admin (tenant-scoped) or SuperAdmin; `write: if false` (server Admin SDK only). |
| `academic_report_snapshots/{snapshotId}` | Disposable class Master Score Sheet cache (`calcVersion: 4`) | Client overwrite/delete blocked when `isArchived == true` (`H8`). Full dependency checks (`R3`: `markVersion`, `configVersion`, `configRevisionId`, `gradingSystemHash`, `rosterSignature`, `subjectSignature`, `rankingPolicy`, `absencePolicy`, `aggregationPolicy`, `rosterBasis`). |

### 2.4 Shared Authoritative Modules
- `src/lib/academic-series.ts` — Unified scorer, `roundHalfUpScore()`, status semantics (`recorded | missing | absent | exempt | deferred | not_conducted`), `dataQualityFlags`, `SubjectScoreBreakdown`.
- `src/lib/academic-source-selection.ts` — Record taxonomy, tenant-isolated class pool selection, snapshot usability validator (`R3`).
- `src/lib/academic-period-config.ts` — Canonical period IDs (`H1`), immutable revisions (`H2`), stored state vs resolution outcomes (`H3`), policy struct (`H5/H6/H10`), consensus embedded provenance conflict detection (`H7`), verified historical snapshot guard (`H8`).
- `src/lib/academic-ranking.ts` — Shared `compareAcademicStanding()` & `rankAcademicStandings()` with non-displacement completeness gate (`ACAD-11`, `ACAD-15`), integrated into both Report Card Manager and Master Score Sheet.
- `src/lib/report-card-revision.ts` — Reproducible `PublishedReportCardRevisionEntry` snapshot builder (`ACAD-09`).
- `src/lib/academic-csv-export.ts` — Genuine-zero preserving CSV generator with historical/unverified weight headers (`ACAD-14`).

---

## 3. Defect Register Summary (`ACAD-01`–`ACAD-15`)

All defects are tracked in `docs/CONSOLIDATED_DEFECT_REGISTER.csv` (none marked `CLOSED` prior to independent acceptance):
- `ACAD-01`, `ACAD-02`: Accepted / Fixed pending CI.
- `ACAD-03`–`ACAD-11`, `ACAD-13`, `ACAD-14`, `ACAD-15`: `FIXED_PENDING_AUDIT` in Checkpoint 3.
- `ACAD-12`: `OPEN` — Scheduled for Checkpoint 4 mandatory CI workflow wiring.

---

## 4. Remaining Checkpoint 4 Scope

1. **Workstream J (`ACAD-12`):** Wire the Permanent Academic Calculation Integrity Gate (21,253+ exact-rational oracle comparisons, property invariants, `.skip`/`.only` detection, negative controls, and Firestore rules emulator suite) as a mandatory job in `.github/workflows/foundation-verification.yml`.
2. **Workstream L:** Bounded anonymised read-only school impact & rounding (`ACAD-02`) assessment + controlled administrator recovery runbook (no live data writes).
3. **Final Independent Acceptance:** Exact-SHA CI execution, Claude independent audit sign-off, and owner UAT preview prior to any manual promotion.
