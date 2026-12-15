# GAM EDU — Authoritative Academic Calculation Contract

**Status:** Checkpoint 1 Foundation Specification  
**Authoritative Implementation:** `src/lib/academic-series.ts`, `src/lib/academic-source-selection.ts`  
**Verified Baseline SHA:** `3cefe0cb164c835cb305496efbc90a54966e3cb8`  

---

## 1. Purpose

This document defines the **single authoritative mathematical and data-source contract** for GAM EDU academic score calculations across Gradebook, Manual Entry, Report Card Manager, Master Score Sheet, Subject Zoom, My Grades / Ward Grades, and Print/PDF/CSV exports.

No UI component, export generator, or analytics card may re-implement a divergent scoring or rounding formula for an equivalent reporting scope.

---

## 2. Explicit Record Taxonomy & Source Precedence

Every academic record entering the reporting layer MUST belong to exactly one of five explicit classes:

1. **`raw_assessment`** — Genuine raw assessment documents from `assessments` (precedence 1), `grades` with raw `score` (precedence 2), `marks` (precedence 3), or `student-embedded` (precedence 4).
2. **`nested_assessment`** — Genuine raw assessment records embedded inside legacy report cards (`sub.assessments[]`).
3. **`pre_aggregated_subject`** — Legacy subject rows lacking raw `score` but containing pre-weighted `caScore`, `examScore`, and/or `totalScore`.
4. **`report_card_summary`** — Saved Report Card subject rows from `report-cards`, `term_report_cards`, or `reportCards`.
5. **`calculated_snapshot`** — Disposable cached class rollups in `academic_report_snapshots`.

### Mandatory Source-Selection Invariants
- **Tenant Isolation:** Any record carrying a `schoolId` that does not match the target `schoolId` is rejected before scoring or denominator computation.
- **Class Denominator Pool Isolation:** `selectClassRawAssessmentPool()` admits **only** `raw_assessment` (or `nested_assessment` when zero `raw_assessment` records exist for the class+subject). `report_card_summary` and `pre_aggregated_subject` records are **strictly excluded** from both student scoring and class-wide denominator pools.
- **Per-Student Precedence:**
  1. If `raw_assessment` records exist for `(student, subject, period, series)` → compute exclusively from deduplicated `raw_assessment` records. **Never** blend saved Report Card summaries into partial raw assessments.
  2. Else if `nested_assessment` records exist → compute from deduplicated `nested_assessment` records.
  3. Else if `report_card_summary` / `pre_aggregated_subject` records exist → preserve stored values deterministically without recalculating or inventing missing components.
- **Defensive Engine Guard:** `isSummaryOrPreAggregatedRecord()` is enforced inside `resolveEndOfTermSlot()`, `computeMidTermSubjectScore()`, and `computeUnifiedSubjectScore()` so summary records can never be misclassified as tests or exams even if passed directly.

---

## 3. Exact Mathematical Specification

### 3.1 Weight Resolution (`resolveSeriesWeights`)
- **Mock Series (`mock_*`):** Always `caWeight = 0`, `examWeight = 100`.
- **Mid-Term Series (`mid_term`):** Precedence: Period Config override → Class `midTermCaWeight/midTermExamWeight` → School `midTermCaWeight/midTermExamWeight` → Class `caWeight/examWeight` → School `caWeight/examWeight` → default `30/70`.
  - Automatically operates in 100% Exam mode when `caWeight === 0` OR when zero Mid-Term CA marks exist across the class for that subject.
- **End-of-Term Series (`end_of_term`):** Precedence: Period Config override → Class `caWeight/examWeight` → School `caWeight/examWeight` → default `30/70`.
- **Constraint:** `0 <= caWeight <= 100`, `0 <= examWeight <= 100`, `caWeight + examWeight = 100`.

### 3.2 Exact Half-Up Rounding Policy (`roundHalfUpScore`)
- All weighted component scores and single-exam percentage scores are rounded **half-up** (`.5` always rounds away from zero to the next integer), immune to IEEE-754 binary floating-point representation error (e.g., `(57 / 100) * 50 = 28.499999999999996` normalises to `28.5` → **`29`**; `(29 / 100) * 50` → **`15`**).
- **Rounding Order (Component-Level Rounding, Then Exact Sum):**
  1. Compute exact unrounded weighted CA: $\text{rawCA} = \min\!\left(\frac{\text{caObt}}{\text{activeCaMax}} \times W_{\text{CA}},\; W_{\text{CA}}\right)$.
  2. Round CA half-up: $\text{CA} = \operatorname{roundHalfUp}(\text{rawCA})$.
  3. Compute exact unrounded weighted Exam: $\text{rawExam} = \min\!\left(\frac{\text{exObt}}{\text{exMax}} \times W_{\text{Exam}},\; W_{\text{Exam}}\right)$.
  4. Round Exam half-up: $\text{Exam} = \operatorname{roundHalfUp}(\text{rawExam})$.
  5. Compute Final Total: $\text{Total} = \min(100,\; \text{CA} + \text{Exam})$.
  - This guarantees that on every printed Report Card and Master Score Sheet, the displayed integers satisfy $\text{CA} + \text{Exam} = \text{Total}$ with zero 1-mark "off-by-one" confusion for parents and teachers.

### 3.3 CA Denominator & Component Aggregation (End-of-Term)
- Across the class's `raw_assessment` pool for the subject:
  - Distinct Class Exercise / Test columns are keyed by normalised `assessmentName` (default `'test 1'`). Each column's max is the maximum `maxScore` observed across the class; `classTestMax` is the mean of those distinct test maxima, and `classTestCount` is the count of distinct test columns.
  - `classHwMax`, `classProjMax`, `classMidMax` are the maximum `maxScore` observed in each active slot (0 if unused across the class, so unused slots never penalise students).
  - $\text{activeCaMax} = \text{classTestMax} + \text{classHwMax} + \text{classProjMax} + \text{classMidMax}$.
- For an individual student:
  - $\text{testObt} = \frac{\sum \text{student test scores}}{\max(\text{classTestCount},\; \text{student test count},\; 1)}$.
  - Each single-slot component (`hw`, `project`, `mid`) uses its obtained score (or proportional average if multiple entries exist in that slot).
  - $\text{caObt} = \text{testObt} + \text{hwObt} + \text{projObt} + \text{midObt}$.

### 3.4 Genuine Zero vs Missing vs Unavailable
- **Genuine Zero (`score === 0`):** Valid recorded mark. `hasCa` / `hasExam` is `true`, `ca`/`exam`/`total` is `0`, rendered as `0` in UI and CSV (never silently converted to `—` or blank).
- **Missing Mark (no assessment record):** Not scored; student has no subject score (`null` / excluded from subject tested count).
- **Unavailable Component (legacy total-only summary):** `total` is preserved as stored; `ca: null`, `exam: null`, `hasCa: false`, `hasExam: false` (rendered as `—` in UI and `""` in CSV — never invented from `total`).

### 3.5 Grading & Ranking
- **Grading:** Always resolved via `getSeriesGradeFromScore(total, { isMock, className, schoolGradingSystem })` — honours JHS WAEC BECE 1–9 scale on Mock exams and the school's configured `gradingSystem` (falling back to `DEFAULT_GRADING_SYSTEM`) on all other reports.
- **Ranking & Ties:** Standard competition ranking (`1, 1, 3`) ordered by:
  - JHS Mock series: complete-6 BECE aggregate ascending, then total marks descending, then average descending.
  - All other series: total marks descending, then overall average descending.
  - Students with 0 tested subjects receive rank `'-'`.

---

## 4. Twelve Permanent Mathematical Invariants (Workstream J Gate)

Every CI run of the Academic Calculation Integrity Gate MUST verify:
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
12. Exports accurately represent their authoritative source results.
