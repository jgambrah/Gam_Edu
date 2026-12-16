# GAM EDU — Controlled Administrator Recovery Guide (Academic Integrity Phase II)

**Audience:** School Directors, School Owners, Authorised Academic Administrators  
**Status:** Controlled Governance Runbook — **NO live recovery or bulk migration is authorised without explicit Owner approval.**  
**Related Spec:** `docs/academics/WORKSTREAM_L_SCHOOL_IMPACT_ASSESSMENT.md`, `docs/academics/HISTORICAL_CONFIGURATION_SPEC.md`

---

## 1. Core Principles

1. **Never silently recalculate issued records.** Previously issued official Report Cards (`Published` in `report-cards` or frozen in `term_report_cards`) are legal/academic records of what was communicated to families.
2. **Preserve before mutating.** Every correction to a closed term or published report card MUST preserve the prior issued figures in an immutable archive or revision subcollection BEFORE any new figure is written.
3. **Fail closed on missing historical evidence.** If a historical period lacks verified weights/grading configuration (`Insufficient Historical Evidence`), do NOT guess or apply today's weights.
4. **Full traceability.** Every correction requires a named actor, a mandatory written `correctionReason`, and an immutable audit trail entry.

---

## 2. Phase 1 — Evidence Review (Read-Only)

Before requesting any correction:

1. **Identify the exact scope:** School ID, Academic Year, Term (`termId`), Class, Report Series (`end_of_term`, `mid_term`, `mock_*`), and affected student(s).
2. **Verify historical configuration provenance:**
   - Check whether `academicPeriodConfigs/{schoolId}__{termId}` exists and is `historical_locked`.
   - If absent, check whether published report cards for that term carry unanimous embedded `caWeight`, `examWeight`, and `gradingSystem` provenance.
   - If neither exists (or if embedded provenance conflicts), classify the term as **Insufficient Historical Evidence**. Do **not** proceed to recalculation until the School Director supplies documentary confirmation (e.g., signed term syllabus/circular) of the original weights.
3. **Compare stored official figures against raw `assessments`:**
   - Classify each finding using the Workstream L taxonomy:
     - **Confirmed Discrepancy** (reproducible difference with verified inputs and verified historical config).
     - **Potential Discrepancy** (requires manual inspection of paper scripts / gradebook sheets).
     - **Insufficient Historical Evidence** (freeze; do not recalculate).
   - Separate **Previously Issued Official Records** from **Unpublished / Provisional Drafts**.
   - Unpublished `Draft` cards in an open term do **not** require a formal recovery procedure — simply recompile and verify before publishing.

---

## 3. Phase 2 — Authorisation

No recovery action on a closed term or `Published` report card may begin without:

1. **Role verification:** Only a **School Director** or **School Owner** (or explicitly delegated **Administrator** where permitted by school policy) may authorise a formal amendment or term unlock. Teachers cannot unlock terms or overwrite published cards.
2. **Written authorisation record:** Document:
   - Affected `termId`, class(es), and student count.
   - Root cause classification (e.g. `ACAD-02` half-up `.5` rounding boundary, verified mark entry error, missing subject entry).
   - Exact before/after figures verified against raw `assessments`.
   - Explicit confirmation of whether families must be issued an amended report card.

---

## 4. Phase 3 — Controlled Correction Procedure

### Case A: Correcting a `Published` Report Card in an Open Term (`ACAD-09`)

1. Open **Report Card Manager** and select the student's `Published` report card.
2. Review the **Official Published Record** warning banner.
3. Enter a clear, specific **Mandatory Correction Reason** (minimum substantive explanation referencing the verified evidence).
4. Apply the verified score/comment update and click **Amend & Re-Publish** (or Save).
5. **What the system guarantees atomically (Firestore transaction):**
   - Writes an immutable snapshot of the prior published card (full rows, grades, totals, positions, signatures, `digitalFingerprint`, config provenance, and `correctionReason`) to `report-cards/{cardId}/revisions/{revId}`.
   - Increments `revisionNumber` on `report-cards/{cardId}` and writes an `AMEND_PUBLISHED_REPORT_CARD` entry to `auditLogs`.
   - Prior revisions are append-only (`update, delete: if false` in `firestore.rules`).

### Case B: Correcting a Closed / Archived Term (`ACAD-13`, `ACAD-16`, `ACAD-17`)

1. **Request a time-bounded Term Unlock (`requestTermUnlock`):**
   - Supply `schoolId`, `termId`, bounded `requestedDurationHours` (1–72h, recommended 24h), mandatory `reason`, and a unique `idempotencyKey`.
   - **Fail-closed preservation:** Before unlocking, the server archives every frozen `term_report_cards` document for that `termId` into the immutable `term_report_cards_archive` collection. If archive preservation fails, the unlock aborts cleanly with zero state mutation.
   - Only disposable `academic_report_snapshots` matching the exact `termId` are invalidated; archived snapshots of all other closed terms remain untouched.
   - Parents/students continue to see the issued frozen card during the correction window (marked `unlockedForCorrection: true`, never deleted).
2. **Apply verified corrections** inside the unlock window (Manual Gradebook Entry / Report Card Manager with mandatory `correctionReason`).
3. **Re-close the term (`executeAcademicClose` / `relockAcademicTerm`):**
   - Locks a new immutable configuration revision (`academicPeriodConfigs/{id}/revisions/rev_XXXX`).
   - Non-destructively preserves any unarchived prior frozen card before updating `term_report_cards` with the newly approved official figures.
   - Records a `TERM_ACADEMIC_CLOSE` audit entry.

---

## 5. Phase 4 — Audit History Verification

Immediately after completing any recovery action, the Director MUST verify:

1. **Term Unlock Audit (`auditLogs`):** Confirm `action === 'TERM_UNLOCK_FOR_CORRECTION'`, `preservedFrozenCardsCount`, `preservedArchiveIds`, `invalidatedSnapshotIds`, `reason`, and `requestedBy`.
2. **Preserved Frozen Archives (`term_report_cards_archive`):** Confirm original issued figures are retrievable via `listPreservedTermReportCardArchives({ schoolId, termId })` (strictly tenant-scoped).
3. **Published Card Revisions (`report-cards/{cardId}/revisions`):** Confirm every amended card has an immutable prior revision document with complete before-figures and `correctionReason`, plus `AMEND_PUBLISHED_REPORT_CARD` in `auditLogs`.
4. **Period Configuration Revisions (`academicPeriodConfigs/{id}/revisions`):** Confirm locked weights and grading scale match the historical period's approved policy.

---

## 6. Phase 5 — Rollback Procedure

Because `term_report_cards_archive`, `report-cards/{id}/revisions`, and `academicPeriodConfigs/{id}/revisions` are **immutable and append-only**, rollback is ALWAYS executed as a **forward restoration**, never by deleting audit history:

1. Retrieve the authoritative prior snapshot from `term_report_cards_archive` (for a closed term) or `report-cards/{cardId}/revisions/{revId}` (for an amended published card).
2. If the term is closed, initiate a bounded `requestTermUnlock` with reason: `"Controlled rollback to preserved revision <revId/archiveId> per Director authorisation"`.
3. Restore the exact prior subject rows, totals, grades, and configuration provenance via the Report Card Manager amendment flow (which automatically preserves the superseded erroneous revision in history).
4. Re-close the term via `executeAcademicClose` and verify the restored figures against the original `digitalFingerprint` / archive record.

---

## 7. Phase 6 — Stakeholder Communication

Whenever a **Previously Issued Official Record** changes:

1. **Notify affected parents/guardians and students promptly** in writing (official school notice / portal message).
2. **State clearly and transparently:**
   - Which term and subject(s) were reviewed.
   - The previous figure and the corrected official figure (noting whether class position or grade letter changed).
   - That the original issued record remains preserved in the school's immutable academic archive for transparency.
   - How to download or collect the updated official Report Card (bearing the new revision number and timestamp).
3. **Do NOT notify families** for purely internal `Draft` recalculations or cache refreshes that never altered an issued official record.
