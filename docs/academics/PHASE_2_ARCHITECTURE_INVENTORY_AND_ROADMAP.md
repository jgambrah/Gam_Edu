# GAM EDU — Phase 2 Academic Reporting Integrity: Architecture Inventory & Roadmap

**Programme:** Phase 2 Comprehensive Gradebook and Academic Reporting Integrity  
**Checkpoint:** Checkpoint 1 — Academic Foundation  
**Branch:** `feat/academic-integrity-phase-2`  
**Verified Baseline:** `origin/fixed-version` @ `3cefe0cb164c835cb305496efbc90a54966e3cb8`  
**Date:** 2026-12-15  

---

## 1. Executive Summary

Following the resolution of `ACAD-01` (Master Score Sheet summary-row contamination, `d9a6b6b5`) and `ACAD-02` (floating-point half-up rounding, `b078e211`), this document establishes the complete architecture inventory, duplicated-logic audit, defect register (`ACAD-03`–`ACAD-10`), and 4-checkpoint implementation roadmap for Phase 2.

---

## 2. Academic Subsystem Architecture & Data-Flow Inventory

### 2.1 Assessment Entry & Creation Interfaces
| Interface | File Path | Target Collection(s) | Current Scoring/Validation |
|---|---|---|---|
| Manual Gradebook Matrix (Primary) | `src/app/dashboard/academics/gradebook/manual-entry/page.tsx` | `assessments` (client `writeBatch`), `classes` (weight overrides) | Uses `resolveSeriesWeights` but still uses raw `Math.round()` in 4 inline preview/remark sites (`ACAD-04`); no shared assessment validator (`ACAD-08`). |
| Legacy Gradebook Manager | `src/app/dashboard/academics/gradebook/gradebook2-manager.tsx` | Reads `assessments`, `subjects`, `students` | Uses divergent un-unified CA/Exam sum (`ACAD-05`), does not call `computeUnifiedSubjectScore()` or `roundHalfUpScore()`. |
| Legacy HTML Report Card | `src/app/dashboard/academics/gradebook/HTMLReportCard.tsx` | Props from `gradebook2-manager.tsx` | Uses divergent raw sum (`ACAD-05`), no `roundHalfUpScore()`. |
| Individual Assessment Feedback Form | `src/app/dashboard/assessments/assessment-feedback-form.tsx` | `assessments` (`setDoc`) | Basic form validation only; lacks shared validator (`ACAD-08`). |
| Assessments Management List | `src/app/dashboard/assessments/page.tsx` | `assessments` (scoped by `schoolId`) | Read/list/count display. |
| Admin Bulk Migration Tool | `src/app/dashboard/admin/migration/page.tsx` | `assessments` (`batch.set`) | Writes legacy CA/Exam docs with `parseFloat(...) || 0` (conflates missing with `0`, `ACAD-08`). |
| Unmounted Legacy Relinker | `src/components/dashboard/academics/subject-relinker.tsx` | `assessments`, `subjects` | Unscoped query without `schoolId` (`ACAD-07`); confirmed unmounted anywhere in `src/`. |

### 2.2 Storage Collections & Legacy Formats
| Collection | Purpose | Security Rule Location | Notes |
|---|---|---|---|
| `assessments` | Authoritative raw per-student, per-subject assessment records | `firestore.rules:980` | Scoped by `schoolId`, `classId`, `subjectId`, `studentId`, `academicYear`, `term`, `assessmentType`, `assessmentName`, `reportScope`, `mockSeries`. |
| `grades` / `marks` | Legacy raw or pre-aggregated assessment records | Legacy compatibility | Read as secondary fallback in `reports/academics/page.tsx`; deduplicated against `assessments` by `academic-source-selection.ts`. |
| `report-cards` (and legacy `reportCards`, `term_report_cards`) | Generated/Draft/Published student report cards | `firestore.rules:1247` | Teachers may write `Draft` only (cannot overwrite `Published` or sign); Admins can publish/update. Lacks immutable published revision metadata (`ACAD-09`). |
| `academic_report_snapshots` | 1-read per-class Master Score Sheet cache | `firestore.rules:871` | `calcVersion: 4` (v2/v3 invalidated). Needs `configVersion`, `rosterVersion`, and `subjectAssignmentVersion` dependency tracking (`ACAD-10`). |
| `classAverages` | Server-maintained class subject averages & `lastMarkWriteAt`/`markVersion` | `firestore.rules:603` | Server-only writes (`onAssessmentWriteForSummary`); read-only for school users. |
| `classSeriesProfiles` | Server-maintained per-class CA component maxima (no PII) | `firestore.rules:612` | Used by `my-grades/page.tsx` for accurate student-side CA denominators without reading classmate marks. |
| `schoolSettings` / `classes` | Current school-wide & class-level `caWeight`/`examWeight`/`gradingSystem` | `firestore.rules:678` | Mutable current state only — **no historical period versioning yet (`ACAD-03`)**. |

### 2.3 Shared Scoring, Source-Selection, Grading & Ranking Modules
| Module | Responsibility | Status |
|---|---|---|
| `src/lib/academic-series.ts` | `resolveSeriesWeights`, `roundHalfUpScore`, `isSummaryOrPreAggregatedRecord`, `resolveEndOfTermSlot`, `computeMidTermSubjectScore`, `computeUnifiedSubjectScore`, `getSeriesGradeFromScore`, `computeBeceAggregate` | Authoritative shared engine (ACAD-01 & ACAD-02 fixed). |
| `src/lib/academic-source-selection.ts` | `ACADEMIC_SNAPSHOT_CALC_VERSION = 4`, `classifyAcademicRecordKind`, `deduplicateRawAssessments`, `selectClassRawAssessmentPool`, `scoreSubjectFromCandidateRecords`, `isAcademicSnapshotUsable` | Authoritative source-selection & snapshot freshness module (ACAD-01). |
| `src/lib/utils.ts` | `DEFAULT_GRADING_SYSTEM`, `getGradeFromScale` | Shared grading scale lookup. |
| `src/lib/academic-match.ts` | `isYearMatch`, `isTermMatch`, `academicYearVariants`, `termVariants` | Period string normalisation. |

### 2.4 Reporting, Analytics, Portal & Export Consumers
| Consumer | File Path | Calculation Path | Consistency Findings |
|---|---|---|---|
| Report Card Manager (Compile, Publish, Print, PDF) | `src/app/dashboard/report-cards/report-card-manager.tsx`, `ReportCardTemplate.tsx`, `report-card-pdf.ts` | `computeUnifiedSubjectScore` + `resolveSeriesWeights` | Consistent with Master Score Sheet on current term; lacks historical config pinning (`ACAD-03`) and published revision metadata (`ACAD-09`). |
| Master Score Sheet, Analytics, Subject Zoom, Print & CSV Export | `src/app/dashboard/reports/academics/page.tsx` | `scoreSubjectFromCandidateRecords` + `selectClassRawAssessmentPool` | Subject Zoom uses hardcoded `getGradeForScore` instead of school custom grading scale (`ACAD-06`); snapshot lacks config/roster dependency keys (`ACAD-10`). |
| My Grades / Ward Grades (Student & Parent) | `src/app/dashboard/my-grades/page.tsx` | Published `report-cards` first, else `computeUnifiedSubjectScore` + `classSeriesProfiles` | Clean separation of published cards vs live drafts. |
| My Reports / Student-Parent Report View | `src/app/dashboard/my-reports/page.tsx`, `src/app/dashboard/report-cards/student-parent-view.tsx` | Reads published `report-cards` only | Preserves official published records. |
| Academics Analytics & Executive Dashboard | `src/app/dashboard/academics/analytics/page.tsx`, `src/components/dashboard/AcademicPerformanceDashboardView.tsx` | Reads `assessments` directly | Summary visualisations; should be reconciled against `computeUnifiedSubjectScore` in Checkpoint 3. |

---

## 3. Consolidated Phase 2 Findings (Severity-Classified)

All findings below are registered in `docs/CONSOLIDATED_DEFECT_REGISTER.csv`:

| ID | Severity | Component | Summary | Target Checkpoint |
|---|---|---|---|---|
| **ACAD-03** | **High** | `schoolSettings`, `classes`, `academic-series.ts`, `report-card-manager.tsx`, `reports/academics/page.tsx` | No versioned historical academic configuration per `(schoolId, academicYear, term)`: changing current CA/Exam weights or grading scale silently alters recalculated historical terms. | Checkpoint 2 |
| **ACAD-04** | **Medium** | `manual-entry/page.tsx` | Four inline preview/remark calculations still use `Math.round()` instead of `roundHalfUpScore()`, causing 1-point `.5` discrepancies vs Report Card & Master Score Sheet (e.g., `57/100 @ 50%` → `28` vs `29`). | Checkpoint 2 |
| **ACAD-05** | **Medium** | `gradebook2-manager.tsx`, `HTMLReportCard.tsx` | Legacy gradebook sums raw CA docs directly instead of calling `computeUnifiedSubjectScore()` / `roundHalfUpScore()`, causing divergence on multi-test averaging, Mock/Mid-Term isolation, and half-up rounding. | Checkpoint 3 |
| **ACAD-06** | **Medium** | `reports/academics/page.tsx` (`getGradeForScore`) | Subject Zoom grade column and grade-distribution chart use hardcoded A–F thresholds instead of the school's configured `gradingSystem` via `getSeriesGradeFromScore()`. | Checkpoint 2 |
| **ACAD-07** | **Medium** | `subject-relinker.tsx` | Unmounted legacy component queries `assessments` and `subjects` without `where('schoolId', '==', schoolId)` filter. | Checkpoint 3 |
| **ACAD-08** | **Medium** | `manual-entry/page.tsx`, `assessment-feedback-form.tsx`, `admin/migration/page.tsx` | Assessment-writing paths lack a shared validation contract enforcing finite non-negative scores `<= maxScore`, positive `maxScore`, tenant/class/subject presence, and explicit status (`recorded` / `absent` / `exempt`). | Checkpoint 2 |
| **ACAD-09** | **Medium** | `report-card-manager.tsx` | Re-saving or regenerating an already `Published` report card overwrites it via `setDoc` without immutable revision metadata (`revisionNumber`, `previousTotal`, `correctionReason`, `revisedBy`, `revisedAt`, `configVersion`, `calcVersion`). | Checkpoint 2 |
| **ACAD-10** | **Medium** | `academic-source-selection.ts`, `reports/academics/page.tsx` | `isAcademicSnapshotUsable()` checks `calcVersion`, `builtAt`, `markVersion`, and `caWeight`/`examWeight`, but does not yet invalidate on grading-scale (`configVersion`), roster (`rosterHash`), or subject-assignment changes. | Checkpoint 2 |

---

## 4. Four-Checkpoint Development Roadmap

### Checkpoint 1 — Academic Foundation *(Current — Complete)*
- Verified `origin/fixed-version` baseline (`3cefe0cb164c835cb305496efbc90a54966e3cb8`).
- Complete academic subsystem architecture & data-flow inventory (this document).
- Defect register updated (`ACAD-03`–`ACAD-10`).
- Authoritative Academic Calculation Contract (`docs/academics/ACADEMIC_CALCULATION_CONTRACT.md`).
- Historical Academic Configuration Specification (`docs/academics/HISTORICAL_CONFIGURATION_SPEC.md`).
- Baseline independent mathematical verification confirmed green (`44/44` tests across `academic-source-selection.test.ts` + `audit-academic-report-integrity.test.ts`, including 2,592-case exact-rational oracle).

### Checkpoint 2 — Core Integrity *(Next)*
- **Workstream A (`ACAD-03`):** Implement `src/lib/academic-period-config.ts` (versioned per-period config resolution, 4 configuration states, non-fabrication guard, historical warning payload, provenance snapshot builder).
- **Workstream B (`ACAD-04`):** Unify Manual Gradebook Entry inline calculations onto `roundHalfUpScore()` / shared calculation contract and add calculation breakdown helper (`explainSubjectScore`).
- **Workstream C (`ACAD-08`):** Implement `src/lib/assessment-validation.ts` (shared assessment write validator, duplicate-entry guard, explicit recorded-zero vs missing vs absent vs exempt distinction) and wire into `manual-entry/page.tsx` and `assessment-feedback-form.tsx`.
- **Workstream D (`ACAD-06`):** Replace hardcoded `getGradeForScore` in Master Score Sheet Subject Zoom with `getSeriesGradeFromScore` respecting custom school grading scales; verify ties, incomplete-result labelling, and pass/fail counts.
- **Workstream E (`ACAD-09`):** Add backward-compatible revision metadata on `report-cards` when an already-published card is revised.
- **Workstream G (`ACAD-10`):** Extend snapshot dependency validation (`configVersion`, `gradingSystemHash`, `rosterSignature`) with deterministic on-demand invalidation.

### Checkpoint 3 — Integration & Experience
- **Workstream F (`ACAD-05`, `ACAD-07`):** Reconcile legacy `gradebook2-manager.tsx` / `HTMLReportCard.tsx` onto `computeUnifiedSubjectScore()`; scope or remove unmounted `subject-relinker.tsx`; verify cross-module parity across Gradebook, Report Cards, Master Score Sheet, Subject Zoom, My Grades, Print, PDF, and CSV exports.
- **Workstream H:** Verify NaCCA, Cambridge, Early Years/KG (0/100), Primary (50/50), JHS (30/70 + BECE Mock), SHS, and custom school configurations.
- **Workstream I:** UX enhancements — clear active CA/Exam weight badges, calculation-breakdown inspection popover (driven directly by the authoritative scorer), historical-config warning banner, draft vs published distinction, missing-mark indicators.
- **Workstream K:** Permission verification in isolated synthetic rules tests + read/write and bundle-size benchmarks.

### Checkpoint 4 — Final Acceptance
- **Workstream J:** Expand Permanent Academic Calculation Integrity Gate to **10,000+** independent exact-rational mathematical comparisons + property-based invariant tests + negative controls, wired as a mandatory job in `.github/workflows/foundation-verification.yml`.
- **Workstream L:** Bounded anonymised read-only school impact & rounding (`ACAD-02`) assessment + controlled administrator recovery guide.
- Full regression, production build, exact-SHA CI, synthetic browser checks, and final handover to Claude and the owner.

---

## 5. Policy Decisions Flagged for Owner Confirmation (Non-Blocking for Checkpoint 2)

To avoid inventing universal academic rules without owner approval:
1. **Absence / Exemption Treatment:** When a student is explicitly marked `Absent` or `Exempt` for a component (e.g., missed Mid-Term or exempt from French), should schools be able to configure whether `Absent` counts as `0` vs `excluded from denominator` per school policy? *(Default proposal: keep existing `0` behaviour unless explicitly configured otherwise by the school.)*
2. **Incomplete-Result Class Ranking:** When a student has marks in fewer than half of the class's tested subjects, should they remain ranked with an `"Incomplete"` label or be excluded from ordinal class positions? *(Default proposal: preserve current ranking order and add a clear `"Partial"`/`"Incomplete"` badge until the owner approves exclusion.)*
