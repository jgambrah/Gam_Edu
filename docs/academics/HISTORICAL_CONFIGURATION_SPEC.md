# GAM EDU — Historical Academic Configuration Integrity Specification (ACAD-03)

**Status:** Checkpoint 3 Implemented Specification (incorporating Claude CP1 H1–H10)  
**Addresses:** `ACAD-03` (High — Historical Academic Configuration Integrity)  
**Implemented In:**
- `src/lib/academic-period-config.ts`
- `functions/src/academic-rollover.ts` (`executeAcademicClose`)
- `src/app/dashboard/reports/academics/page.tsx`
- `firestore.rules` & `src/firestore.rules`

---

## 1. Problem Statement (`ACAD-03`)

Historically, GAM EDU stored CA/Exam weights and grading scales only as mutable live fields on `schoolSettings/{schoolId}` and `classes/{classId}`. When a school updated its weighting policy (e.g., changing Primary from `50/50` to `30/70` or editing grading boundaries) for a new academic year or term, reopening an older academic period in the Master Score Sheet or Report Card Manager risked silently recalculating the historical term using the **new** current settings.

---

## 2. Canonical Period Identity & Immutable Revision Architecture (`H1`, `H2`, `H3`)

### 2.1 Canonical Period ID (`H1`)
All period configuration lookups normalise academic year and term variants via `buildCanonicalAcademicPeriodId(academicYear, term)`:
- `"2026/27"`, `"2026/2027"`, `"2026-2027"` → `"2026-2027"`
- `"First Term"`, `"Term 1"`, `"1st Term"`, `"T1"`, `"1"` → `"T1"` (likewise `T2`, `T3`)
- Canonical Period ID: `2026-2027_T1`
- Document ID: `${schoolId}__${canonicalPeriodId}` (e.g. `schoolA__2026-2027_T1`).

### 2.2 Stored State vs Resolution Outcome (`H3`)
Stored Firestore documents only ever hold valid lifecycle states:
```ts
export type AcademicConfigStoredState =
  | 'draft'              // Editable current-term configuration prior to approval/lock
  | 'approved_active'    // Approved configuration governing the active academic term
  | 'historical_locked'; // Immutable locked configuration for a closed/archived period
```
Allowed transitions (enforced by `canTransitionConfigState()` and `firestore.rules`):
- `draft` → `draft | approved_active | historical_locked`
- `approved_active` → `approved_active | historical_locked`
- `historical_locked` → **immutable** (cannot be mutated or deleted by any client)

Non-stored resolution outcomes (`AcademicConfigResolutionOutcome`) are returned by `resolveAcademicPeriodConfig()` and **never persisted** as document states:
- `'insufficient_historical_evidence'` — No locked config and no embedded provenance exist for a historical period.
- `'conflicting_embedded_provenance'` — Historical saved report cards carry conflicting embedded weights (`H7`).

### 2.3 Immutable Revision Subcollection (`H2`, `H9`)
Every approved/locked configuration snapshot is persisted as an immutable revision under:
- `academicPeriodConfigs/{schoolId}__{canonicalPeriodId}/revisions/rev_{version}` (`AcademicPeriodConfigRevisionDoc`)
- Parent document `academicPeriodConfigs/{schoolId}__{canonicalPeriodId}` stores the latest active/locked pointer (`configVersion`, `latestRevisionId`).
- When a term is closed via `executeAcademicClose()` in `functions/src/academic-rollover.ts`, the closing configuration is written to `revisions/rev_{version}` and `academicPeriodConfigs/{docId}` with `state: 'historical_locked'`, and each frozen `term_report_cards` document is stamped with `configDocId`, `configRevisionId`, and `configVersion`.
- `resolveAcademicPeriodConfig()` supports pinning resolution directly to a specific `pinnedRevision` document when reproducing a historical report card.

### 2.4 Structured Policy Configuration (`H5`, `H6`, `H10`)
Each `AcademicPeriodConfigDoc` / `AcademicPeriodConfigRevisionDoc` stores:
- **Weights (`H5`):** `defaultWeights`, `classOverrides[classId]`, `subjectOverrides[classId__subjectId | subjectId]` with exact `caWeight + examWeight === 100`.
- **Grading System:** Versioned `gradingSystem` table + deterministic `gradingSystemHash`.
- **Policies (`H6`, `H10`):**
  - `roundingPolicy`: `'half_up_component'` (aligned with `ACAD-02` `roundHalfUpScore()`)
  - `rankingPolicy`: `'average' | 'total_marks' | 'total_then_average' | 'bece_aggregate'`
  - `tieMethod`: `'competition'` (`1, 1, 3`)
  - `completenessThresholdRatio`: default `0.5` (non-displacement completeness gate, `ACAD-15`)
  - `absencePolicy`: `'zero' | 'exclude_from_denominator' | 'deferred'`
  - `aggregationPolicy`: `'legacy_hybrid'` (explicitly documented class-pool test-averaging + single-slot CA contract)
  - `allowBonusMarks`: `boolean` (default `false`)
  - `rosterBasis`: `'active_and_assessed' | 'enrolled_snapshot'`

---

## 3. Deterministic Resolution Precedence (`H7`, `H8`)

1. **Historical / Non-Current Period:**
   - **Step 1:** If a `pinnedRevision` or `academicPeriodConfigs/{schoolId}__{canonicalPeriodId}` exists, resolve `subjectOverrides` → `classOverrides` → `defaultWeights`, `gradingSystem`, and `policy`.
   - **Step 2:** Otherwise inspect embedded provenance across saved report cards via `extractConsensusEmbeddedProvenance(cards)` (`H7`):
     - If cards carry **conflicting** embedded weights, return `source: 'conflicting_embedded_provenance'` with an explicit administrator warning (never silently pick one card's weights).
     - If cards agree on weights, return `source: 'embedded_provenance'` and mark `gradingSystemVerified: false` if the grading scale was not embedded.
   - **Step 3:** If neither exists:
     - **DO NOT fabricate historical configuration.**
     - **DO NOT silently recalculate with today's live settings** (`allowLiveFallbackForHistorical` defaults to `false`).
     - Return `source: 'insufficient_historical_evidence'` with a visible UI warning banner (`reports/academics/page.tsx`) and unverified CSV headers (`ACAD-14`).
2. **Legacy Archived Snapshots (`H8`):**
   - `isVerifiedHistoricalSnapshot(snapshot)` distinguishes snapshots carrying verified historical provenance (`configRevisionId` or `configVersion > 0`) from unverified legacy v4 snapshots so legacy snapshots are never mistaken for verified historical configs.
3. **Current Active Period:**
   - Uses `academicPeriodConfigs/{schoolId}__{canonicalPeriodId}` if present; otherwise falls back seamlessly to `classes/{classId}` + `schoolSettings/{schoolId}` with full backward compatibility.

---

## 4. Security Rules & Governance (`H4`)

Enforced in both `firestore.rules` and `src/firestore.rules` (verified in `tests/rules/academic-integrity.rules.test.ts`):
- `academicPeriodConfigs/{configId}`: Readable by authenticated school members (`inMySchool()`); writable only by Director/Owner/Administrator (`isSchoolRoleManager() && inMySchool()`); updates blocked once `state == 'historical_locked'`; `delete: if false`.
- `academicPeriodConfigs/{configId}/revisions/{revId}`: Append-only by Director/Owner/Administrator; `update: if false`, `delete: if false`.
- Excluded from the catch-all SuperAdmin wildcard write rule so immutability cannot be bypassed.

---

## 5. Zero-Migration & Tenant-Scoped Backfill Policy

- **No unrestricted production-wide migration or backfill** is executed.
- Existing schools continue working seamlessly with zero breaking changes.
- Any future historical backfill must be dry-run first, tenant-scoped, auditable, and separately authorised by the owner.
