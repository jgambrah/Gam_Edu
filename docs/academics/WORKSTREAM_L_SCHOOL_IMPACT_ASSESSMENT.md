# GAM EDU — Workstream L: Bounded Anonymised Read-Only School Impact Assessment

**Programme:** Academic Integrity Phase II (Workstream L)  
**Mode:** Strictly Read-Only · Anonymised · Synthetic/Analytical Baseline  
**Live Data Policy:** **NO live recovery, NO silent recalculation, NO historical record modification, NO migration is authorised.**  
**Date:** 2026-12-16

---

## 1. Purpose and Scope

This assessment evaluates the bounded, potential impact of historical academic calculation defects remediated during Academic Integrity Phase I & II (`ACAD-01` through `ACAD-18`) across school records, without executing any live database writes or silent recalculations.

Three root-cause classes are assessed:

1. **Historical Rounding Differences (`ACAD-02`, `ACAD-04`):** Prior to `roundHalfUpScore()`, JavaScript IEEE-754 floating-point multiplication (e.g. `(57 / 100) * 50 === 28.499999999999996`) caused exact `.5` weighted marks to round down (`28` instead of `29`, `14` instead of `15`) under `Math.round()`. Four inline sites in Manual Gradebook Entry also used `Math.round()`.
2. **Missing Historical Configurations (`ACAD-03`, `ACAD-10`, `ACAD-18`):** Prior to per-period `academicPeriodConfigs/{schoolId}__{termId}` locking, closed terms did not store immutable snapshots of CA/Exam weights, class weight overrides, grading scales, or ranking/absence policies. Viewing a closed term after a school changed its live weighting (e.g. `50/50 → 30/70`) could reject the cached snapshot and display recomputed figures under the newer weights.
3. **Inconsistent Calculation & Ranking Paths (`ACAD-01`, `ACAD-05`, `ACAD-06`, `ACAD-08`, `ACAD-11`, `ACAD-15`):**
   - `ACAD-01`: Saved `report-cards` summary rows previously entered the Master Score Sheet CA pool as synthetic marks out of 100, deflating CA totals whenever a student or classmate had a saved card.
   - `ACAD-06`: Subject Zoom grade badges and distribution charts used hardcoded A–F thresholds instead of `schoolProfile.gradingSystem`.
   - `ACAD-08`: Non-UI/migration writers could persist negative scores or `maxScore <= 0`.
   - `ACAD-11` / `ACAD-15`: Report Card Manager ranked by `total_marks` while Master Score Sheet ranked by `total_then_average`, and pupils with incomplete subjects could displace complete pupils under average-based ranking.

---

## 2. Mandatory Five-Category Evidence Taxonomy

Every reviewed record, class sheet, or historical term MUST be classified into one of the following mutually exclusive categories by the read-only classifier (`src/lib/academic-impact-assessment.ts`). Categories are never merged or auto-mutated.

| Category | Definition | Exposure Criteria | Action Permitted Without Owner Authorisation |
|---|---|---|---|
| **1. Confirmed Discrepancies** | Deterministic, reproducible difference proven from complete raw `assessments` + verified historical configuration (`academicPeriodConfigs` or consensus embedded report-card provenance) compared against the stored/displayed result. | Exact-rational recomputation differs from stored CA/Exam/Total/Grade/Rank (e.g. `57/100 @ 50%` stored as `28` instead of `29`; or `calcVersion < 4` Master Sheet snapshot contaminated by `report-cards` rows). | **Read-only logging only.** Flag for Director review; never auto-overwrite issued records. |
| **2. Potential Discrepancies** | Record shows structural indicators of exposure, but full raw corroboration is pending or partial. | E.g. Pre-`ACAD-02` report card containing odd integer exam/CA marks under `50/50` or `30/70` splits, or a Master Sheet snapshot with `calcVersion < 4` whose raw pool has not yet been re-read. | **Read-only flagging only.** Queue for bounded Director evidence review. |
| **3. Insufficient Historical Evidence** | Period configuration (`caWeight`/`examWeight`/`gradingSystem`) is absent from both `academicPeriodConfigs` and embedded report-card provenance, OR underlying raw `assessments` are missing/archived without component breakdown. | `historicalWeightsMissing === true`, `hasConflict === true`, or raw assessment records absent. | **STRICT FREEZE — DO NOT RECALCULATE.** Display explicit historical-configuration warning banner (`Unverified`); preserve stored figures verbatim. |
| **4. Previously Issued Official Records** | Frozen `term_report_cards` or `Published` `report-cards` already issued to parents/students. | `status === 'Published'` or `isLocked === true` or present in `term_report_cards`. | **IMMUTABLE.** Must NEVER be silently recalculated or overwritten. Any change requires formal Director authorisation, term unlock archiving (`term_report_cards_archive`), transactional revision (`report-cards/{id}/revisions/{revId}`), and stakeholder communication. |
| **5. Unpublished or Provisional Calculations** | `Draft` report cards, live active-term Master Score Sheet views, or disposable active `academic_report_snapshots` for the open term. | `status === 'Draft'` or `isArchived === false` on active session. | Safe for normal teacher/admin recompilation under the current approved period configuration once Phase II is promoted. |

---

## 3. Bounded Analytical Impact Matrix (Anonymised)

Because live production Firestore access is explicitly excluded from this development checkpoint, the table below quantifies the deterministic mathematical boundaries established from the 21,253-case exact-rational oracle (`audit-academic-oracle-p2.test.ts`) and architecture inventory:

| Defect Vector | Mathematical / Structural Exposure Bound | Maximum Per-Subject Magnitude | Affects Previously Issued Official Records? | Affects Unpublished / Provisional Views? |
|---|---|---|---|---|
| `ACAD-02` Half-up `.5` float loss | Exact `.5` boundary scores on weighted splits (e.g. `57/100` & `29/100` at `50%` weight; 2,592 tested combinations). | **±1 mark** per affected component (potentially shifting a grade boundary, e.g. `79 → 80`). | **Yes (Potential → Confirmed upon raw-mark check)** for cards generated prior to `b078e211`. | Automatically resolved upon recompilation. |
| `ACAD-01` Summary row CA contamination | Master Score Sheet snapshots with `calcVersion < 4` where at least one `report-cards` document existed in the same term/class. | **High** (up to -20 to -30 CA marks on affected Master Sheet views; e.g. `46 → 19`). | Only if an administrator copied Master Sheet figures manually; Report Card Manager itself read raw assessments. | Eliminated immediately (`calcVersion: 4` invalidates v2/v3 caches). |
| `ACAD-03` Missing historical weights | Any closed term prior to Phase II close-path locking where the school subsequently changed live `caWeight`/`examWeight` or `gradingSystem`. | **Variable** (e.g. `66` under `50/50` vs `64` under `30/70` on identical marks). | **Frozen cards retain their issued figures**; historical Master Sheet views without locked config are classified as **Insufficient Historical Evidence** and must not be silently recalculated. | N/A (closed periods only). |
| `ACAD-06` Subject Zoom custom grading | Schools using custom `schoolProfile.gradingSystem` thresholds different from default A–F. | Display-only grade badge & histogram bucket mismatch in Subject Zoom. | No (did not alter stored report cards). | Eliminated immediately in UI. |
| `ACAD-08` Invalid/negative marks | Only non-UI/migration imports (UI already blocked negatives). | Bounded to imported records with `score < 0` or `maxScore <= 0`. | Only if bad migration rows were published. | Neutralised and flagged via `dataQualityFlags`. |
| `ACAD-11` / `ACAD-15` Ranking basis & completeness | Classes with unequal subject counts or incomplete pupils ranked under average basis. | Ordinal class position shift (`#1`, `#2`, etc.) without changing raw subject scores. | **Yes (Potential)** if class positions were printed on issued cards while incomplete pupils were present. | Resolved via shared `rankAcademicStandings()` with Official vs Provisional separation. |

---

## 4. Anonymised Read-Only Diagnostic Protocol

When the Owner later authorises a read-only school audit (post-promotion), the bounded diagnostic classifier (`src/lib/academic-impact-assessment.ts`) operates strictly on anonymised tenant IDs (`schoolHash`, `classHash`, `studentHash`) and outputs aggregate counts per category:

- **Zero PII** in reports (no student names, admission numbers, or parent contacts).
- **Zero Firestore writes** (the module has no Firebase write imports and is pure functional TypeScript).
- **Explicit separation** of `previouslyIssuedOfficial` vs `unpublishedProvisional` counts alongside `confirmedDiscrepancy`, `potentialDiscrepancy`, and `insufficientHistoricalEvidence`.

---

## 5. Governance Boundaries

- **No silent recalculation:** Historical official records (`term_report_cards`, `Published` `report-cards`) remain untouched unless an authorised School Director executes the controlled workflow in `docs/academics/ADMINISTRATOR_RECOVERY_GUIDE.md`.
- **No live migration authorised:** This document and its pure classifier establish readiness only.
