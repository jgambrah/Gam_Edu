# GAM EDU — Historical Academic Configuration Integrity Specification (ACAD-03)

**Status:** Checkpoint 1 Foundation Specification  
**Addresses:** `ACAD-03` (High — Historical Academic Configuration Integrity)  
**Target Implementation:** Checkpoint 2 (`src/lib/academic-period-config.ts`)  

---

## 1. Problem Statement (`ACAD-03`)

Currently, GAM EDU stores CA/Exam weights and grading scales as mutable live fields on `schoolSettings/{schoolId}` and `classes/{classId}`. When a school updates its weighting policy (e.g., changing Primary from `50/50` to `30/70` or editing its grading boundaries) for a new academic year or term, reopening an older academic period in the Master Score Sheet, Gradebook, or Report Card Manager silently recalculates the historical term using the **new** current settings.

---

## 2. Backward-Compatible Versioned Configuration Architecture

### 2.1 Period Configuration Collection: `academicPeriodConfigs`
Document ID: `${schoolId}__${canonicalTermId}` (e.g., `4Md6HrL4GAJcQsIaN6qN__2026-2027_first_term`).

```ts
export type AcademicConfigState =
  | 'draft'                            // Editable current-term configuration prior to approval/lock
  | 'approved_active'                  // Approved configuration governing the active academic term
  | 'historical_locked'                // Immutable locked configuration for a closed/archived period
  | 'insufficient_historical_evidence'; // Legacy historical period with no recorded config snapshot

export interface AcademicWeightRule {
  caWeight: number;
  examWeight: number;
  midTermCaWeight?: number;
  midTermExamWeight?: number;
}

export interface AcademicPeriodConfigDoc {
  id: string;
  schoolId: string;
  academicYear: string;
  term: string;
  termId: string;
  configVersion: number;               // Monotonically incremented on approved config change
  state: AcademicConfigState;
  roundingPolicy: 'half_up_component'; // Matches ACAD-02 roundHalfUpScore
  rankingPolicy: 'competition_total_then_avg';
  defaultWeights: AcademicWeightRule;
  classOverrides?: Record<string, AcademicWeightRule>;    // keyed by classId
  subjectOverrides?: Record<string, AcademicWeightRule>;  // keyed by `${classId}__${subjectId}` or `subjectId`
  gradingSystem: Array<{ minScore: number; maxScore: number; grade: string; remark: string }>;
  approvedBy?: string | null;
  approvedAt?: string | null;
  lockedAt?: string | null;
  updatedAt: string;
  updatedBy?: string | null;
}
```

### 2.2 Embedded Configuration Provenance on Official Reports & Snapshots
Every newly generated `report-cards` document and `academic_report_snapshots` document embeds a lightweight, self-contained provenance block:

```ts
export interface AcademicConfigProvenance {
  configDocId: string | null;
  configVersion: number | null;
  configState: AcademicConfigState;
  caWeight: number;
  examWeight: number;
  roundingPolicy: 'half_up_component';
  gradingSystemHash: string;
  resolvedFrom: 'period_config' | 'embedded_report_provenance' | 'live_current_settings' | 'unknown_historical';
  historicalWarning?: string | null;
}
```

---

## 3. Deterministic Resolution Precedence

When resolving the configuration for `(schoolId, academicYear, term, classId, subjectId, series)`:

1. **Historical / Non-Current Period:**
   - **Step 1:** Look up `academicPeriodConfigs/${schoolId}__${termId}`. If found, resolve `subjectOverrides` → `classOverrides` → `defaultWeights` and `gradingSystem` with `state: 'historical_locked'` (or stored state).
   - **Step 2:** If no period config exists, check embedded provenance (`caWeight`, `examWeight`, `gradingSystem`) on existing saved `report-cards` for that class/period. If consistent across saved cards, preserve those exact historical values with `resolvedFrom: 'embedded_report_provenance'`.
   - **Step 3:** If neither exists:
     - **DO NOT fabricate historical configuration.**
     - **DO NOT silently apply current settings as if verified.**
     - Mark `configState: 'insufficient_historical_evidence'`, `historicalWeightsMissing: true`, and surface an explicit UI warning banner:
       > *"Historical grading configuration was not recorded for [Term, Year]. Official saved Report Cards are preserved unchanged; live recalculation cannot confirm the original term's weighting without administrator confirmation."*
     - Preserve existing official saved Report Cards untouched.
2. **Current Active Period:**
   - Use `academicPeriodConfigs/${schoolId}__${termId}` if present (`draft` or `approved_active`); otherwise fall back seamlessly to `classes/{classId}` + `schoolSettings/{schoolId}` (100% backward-compatible with all existing schools).
   - When an administrator approves weights or closes/rolls over a term, automatically snapshot the active configuration into `academicPeriodConfigs/${schoolId}__${termId}` as `historical_locked` so future term changes can never retroactively mutate it.

---

## 4. Zero-Migration & Tenant-Scoped Backfill Policy

- **No unrestricted production-wide migration** will be executed.
- Existing schools continue working immediately with zero breaking changes.
- Any future backfill for historical periods must be:
  1. Dry-run first (read-only verification report).
  2. Tenant-scoped (one explicitly authorised school at a time).
  3. Auditable (recording the confirming administrator, timestamp, and evidence source).
  4. Separately authorised by the owner.
