# GAM EDU — Authoritative Academic Calculation Contract

**Status:** Checkpoint 3 Implemented Contract (incorporating Claude CP1 C1–C5)  
**Authoritative Implementation:**
- `src/lib/academic-series.ts`
- `src/lib/academic-source-selection.ts`
- `src/lib/academic-period-config.ts`
- `src/lib/academic-ranking.ts`
- `src/lib/assessment-validation.ts`
- `src/lib/academic-csv-export.ts`

---

## 1. Purpose

This document defines the **single authoritative mathematical, validation, ranking, and data-source contract** for GAM EDU academic score calculations across Gradebook, Manual Entry, Report Card Manager, Master Score Sheet, Subject Zoom, My Grades / Ward Grades, and Print/PDF/CSV exports.

All active and legacy components (including reconciled `@deprecated` `gradebook2-manager.tsx` and `HTMLReportCard.tsx`, `ACAD-05`) delegate to this contract.

---

## 2. Explicit Record Taxonomy & Source Precedence

Every academic record entering the reporting layer belongs to one of five explicit classes:
1. **`raw_assessment`** — Genuine raw assessment documents from `assessments` (precedence 1), `grades` with raw `score` (precedence 2), `marks` (precedence 3), or `student-embedded` (precedence 4).
2. **`nested_assessment`** — Genuine raw assessment records embedded inside legacy report cards (`sub.assessments[]`).
3. **`pre_aggregated_subject`** — Legacy subject rows lacking raw `score` but containing pre-weighted `caScore`, `examScore`, and/or `totalScore`.
4. **`report_card_summary`** — Saved Report Card subject rows from `report-cards`, `term_report_cards`, or `reportCards`.
5. **`calculated_snapshot`** — Disposable cached class rollups in `academic_report_snapshots`.

### Mandatory Source-Selection Invariants
- **Tenant Isolation:** Any record carrying a `schoolId` that does not match the target `schoolId` is rejected before scoring or denominator computation.
- **Class Denominator Pool Isolation:** `selectClassRawAssessmentPool()` admits **only** `raw_assessment` (or `nested_assessment` when zero `raw_assessment` records exist for the class+subject). `report_card_summary` and `pre_aggregated_subject` records are **strictly excluded** from both student scoring and class-wide denominator pools.
- **Per-Student Precedence:** Raw assessments take absolute precedence over summaries; summary records are never blended into partial raw assessments.

---

## 3. Input Validation & Explicit Status Semantics (`ACAD-08`, `C1`, `C2`)

### 3.1 Write-Boundary Validation (`validateAssessmentInput`)
Enforced across all six assessment-writing paths (`manual-entry/page.tsx`, `assessment-feedback-form.tsx`, `grade-submission-dialog.tsx`, `quiz-submit.ts`, `use-offline-sync.ts`, `admin/migration/page.tsx`) and at the Firestore rules boundary (`isValidAssessmentPayload()`):
- `score` must be finite and `>= 0` (when `status === 'recorded'`).
- `maxScore` must be finite and `> 0`.
- `score <= maxScore` unless the school's configuration explicitly enables `allowBonusMarks: true` (in which case weighted output is still capped at `caWeight` / `examWeight` and flagged with `score_exceeds_max`).
- `schoolId`, `classId`, `subjectId`, and `studentId` must be non-empty.

### 3.2 End-to-End Assessment Status Semantics
Every assessment record supports explicit `AssessmentStatus`:
- **`recorded`** — Valid numeric mark (including genuine `0`). Included in numerator and denominator.
- **`missing`** — No mark recorded; excluded from numerator (does not fabricate a zero).
- **`absent`** — Handled per configured `absencePolicy`:
  - `'zero'` (default): counts as `0` against the denominator.
  - `'exclude_from_denominator'`: excluded from the student's denominator so the student is not penalised.
  - `'deferred'`: marks the component/subject `isSubjectDeferred: true` and `isIncomplete: true`.
- **`exempt`** — Excluded from the student's denominator; if all components are exempt, `isSubjectExempt: true` and the student is NOT penalised in completeness ranking (`ACAD-15`). Requires traceable exemption authorisation metadata (`exemptionAuthorizedBy`, `exemptionReason`) at write time.
- **`deferred`** — Component/subject deferred; flags `isSubjectDeferred: true`, `isIncomplete: true`.
- **`not_conducted`** — Assessment was not held; excluded from denominator.

### 3.3 Legacy Invalid Record Handling
Invalid historical records (negative scores, `maxScore <= 0`, non-finite values) are excluded defensively by `isRawAssessmentRecordValid()`, raise visible `dataQualityFlags` (`'invalid_legacy_record'`, `'score_exceeds_max'`), and cannot silently generate negative or misleading totals.

---

## 4. Exact Mathematical Specification (`C3`, `C4`)

### 4.1 Weight Resolution (`resolveSeriesWeights` + `resolveAcademicPeriodConfig`)
- **Mock Series (`mock_*`):** Always `caWeight = 0`, `examWeight = 100`.
- **Mid-Term Series (`mid_term`):** Period Config → Class `midTermCaWeight/midTermExamWeight` → School `midTermCaWeight/midTermExamWeight` → Class/School `caWeight/examWeight` → default `30/70`. Automatically operates in 100% Exam mode when `caWeight === 0` or zero Mid-Term CA marks exist.
- **End-of-Term Series (`end_of_term`):** Period Config (`subjectOverrides` → `classOverrides` → `defaultWeights`) → Class → School → default `30/70`.
- **Constraint:** `0 <= caWeight <= 100`, `0 <= examWeight <= 100`, `caWeight + examWeight === 100`.

### 4.2 Exact Half-Up Rounding Policy (`roundHalfUpScore`)
- All weighted component scores and single-exam percentage scores are rounded **half-up** (`.5` rounds away from zero for non-negative scores), immune to IEEE-754 representation error (e.g., `(57 / 100) * 50 = 28.499999999999996` → **`29`**; `(29 / 100) * 50` → **`15`**).
- **Rounding Order (Component-Level Rounding, Then Exact Sum):**
  1. $\text{CA} = \operatorname{roundHalfUp}\!\left(\min\!\left(\frac{\text{caObt}}{\text{activeCaMax}} \times W_{\text{CA}},\; W_{\text{CA}}\right)\right)$
  2. $\text{Exam} = \operatorname{roundHalfUp}\!\left(\min\!\left(\frac{\text{exObt}}{\text{exMax}} \times W_{\text{Exam}},\; W_{\text{Exam}}\right)\right)$
  3. $\text{Total} = \min(100,\; \text{CA} + \text{Exam})$
- Every calculation returns a structured `SubjectScoreBreakdown` (`breakdown`) directly from the authoritative scorer for UI inspection without duplicating math.

### 4.3 CA Denominator & Component Aggregation (`aggregationPolicy: 'legacy_hybrid'`)
- Across the class's `raw_assessment` pool for the subject:
  - Distinct Class Exercise / Test columns are keyed by normalised `assessmentName` (default `'test 1'`). `classTestMax` is the mean of distinct test column maxima; `classTestCount` is the count of distinct test columns.
  - `classHwMax`, `classProjMax`, `classMidMax` are the maximum `maxScore` observed in each active slot (`0` if unused across the class).
  - $\text{activeCaMax} = \text{classTestMax} + \text{classHwMax} + \text{classProjMax} + \text{classMidMax}$.
- For an individual student:
  - $\text{testObt} = \frac{\sum \text{student test scores}}{\max(\text{classTestCount},\; \text{student test count},\; 1)}$.
  - Each single-slot component (`hw`, `project`, `mid`) uses its obtained score (or average if multiple entries exist in that slot).
  - $\text{caObt} = \text{testObt} + \text{hwObt} + \text{projObt} + \text{midObt}$.

### 4.4 Genuine Zero vs Missing vs Unavailable (`ACAD-14`)
- **Genuine Zero (`score === 0`):** `hasCa`/`hasExam` (and sub-slot `hasClassEx`/`hasHw`/`hasMidSem`/`hasProj`) is `true`; rendered as `0` in UI and `"0"` in CSV exports.
- **Missing Mark:** Excluded from subject tested count; rendered as `—` in UI and `""` in CSV.
- **Unavailable Component (legacy total-only summary):** `total` preserved; `ca: null`, `exam: null`, `hasCa: false`, `hasExam: false`.

### 4.5 Grading, Ranking & Non-Displacement Completeness Gate (`ACAD-11`, `ACAD-15`, `C5`)
- **Grading:** Resolved via `getSeriesGradeFromScore()` using the period's resolved `gradingSystem` (or WAEC BECE 1–9 on JHS Mocks).
- **Ranking (`rankAcademicStandings`):**
  - Supports `'average'` (recommended default for new configurations), `'total_marks'`, `'total_then_average'`, and `'bece_aggregate'`.
  - Standard competition ranking (`1, 1, 3`) for ties.
  - **Non-Displacement Completeness Gate (`ACAD-15`):** A student's effective subject coverage is `(totalTestedSubjects + exemptSubjectsCount) / expectedClassSubjectsCount`. Students meeting `completenessThresholdRatio` (default `0.5`) receive official positions `1..K` first. Materially incomplete students are placed **after** all complete students with `rank: '-'`, `officialRank: null`, `isProvisionalRank: true`, and `rankLabel: 'Provisional #N (Incomplete)'`, ensuring incomplete records never displace complete students.

---

## 5. Twelve Permanent Mathematical Invariants (Workstream J Gate)

Every CI run of the Academic Calculation Integrity Gate verifies:
1. Saving a Report Card does not change raw academic results.
2. Adding a summary record cannot change a genuine assessment denominator.
3. Reordering equivalent assessment records does not change results.
4. Repeated calculation produces identical results (idempotence).
5. Increasing a valid score cannot reduce the student's calculated total when all other inputs and configuration remain unchanged (monotonicity).
6. Perfect marks produce the exact maximum result (`100` total, `caWeight` CA, `examWeight` Exam).
7. A genuine zero is never converted into an unavailable mark.
8. An unavailable mark is never silently converted into a genuine zero.
9. Current configuration changes cannot silently alter an official historical result.
10. Equivalent academic report scopes produce identical results across Gradebook, Report Cards, Master Score Sheet, Subject Zoom, My Grades, and Exports.
11. Cross-school data cannot influence academic results.
12. Exports accurately represent their authoritative source results (including genuine zeros and historical/unverified headers).
