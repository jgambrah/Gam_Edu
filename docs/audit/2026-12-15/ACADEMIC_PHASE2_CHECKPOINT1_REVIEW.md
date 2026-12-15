# Independent review of Gemini Checkpoint 1 (`be449b990b207dc7279dd0f2e65652bef2803530`)

Auditor: Claude. Audit baseline candidate: `0a8a0050` (checkpoint 0). Gemini branch: `origin/feat/academic-integrity-phase-2`, one commit on `3cefe0cb` (verified merge-base; no force, no other commits).
Changed-file inventory (5, all documentation, **no production code**): `docs/CONSOLIDATED_DEFECT_REGISTER.csv` (+8 rows ACAD-03..10), `docs/GEMINI_DEVELOPMENT_PROGRESS.md`, `docs/academics/ACADEMIC_CALCULATION_CONTRACT.md`, `docs/academics/HISTORICAL_CONFIGURATION_SPEC.md`, `docs/academics/PHASE_2_ARCHITECTURE_INVENTORY_AND_ROADMAP.md`.
Nothing of Gemini's branch was modified. Checkpoint 1 is a specification checkpoint, so there is no code to run; the review below tests the specifications against the code on the shared baseline.

## 1. Canonical defect mapping (audit reference preserved)

| Canonical | Audit ref (checkpoint 0) | Title | Severity | Class | Status |
|---|---|---|---|---|---|
| ACAD-03 | ACAD-03 | Historical configuration integrity | **High** (owner) | GEMINI_BUILD | OPEN |
| ACAD-05 | ACAD-04 | Duplicate legacy scorer (gradebook2-manager, HTMLReportCard) | Medium (Gemini) / Low (audit) | GEMINI_BUILD | OPEN |
| ACAD-08 | ACAD-05 | Invalid marks not rejected or neutralised | Medium | GEMINI_BUILD | OPEN |
| ACAD-09 | ACAD-08 | Published card overwritten without revision history or reason | Medium | GEMINI_BUILD / JOINT_REVIEW | OPEN |
| ACAD-11 | ACAD-06 | Ranking basis differs between Master Sheet and Report Card | Medium | OWNER_DECISION (answered: average default, standard competition) | OPEN |
| ACAD-12 | ACAD-07 | No Academic Calculation Integrity Gate | Medium | GEMINI_BUILD | OPEN |
| **ACAD-13** | (ACAD-06b in the audit narrative) | Term unlock destroys frozen official Report Cards | **High** (owner provisional) | GEMINI_BUILD | OPEN, new |
| ACAD-14 | new | Master Sheet CSV: genuine zero component marks exported blank; header shows current weights for any term | Low | GEMINI_BUILD | OPEN, new |
| ACAD-15 | new | Average-based ranking without a completeness gate; engine exposes no incomplete or data-quality flags | Medium | JOINT_REVIEW | OPEN, new |

Gemini-only findings I verified independently on the baseline: **ACAD-04 true** (`Math.round(caWeighted)` + `Math.round(examWeighted)` at manual-entry lines 1196, 2243, 2869, 3328, and the same at 1141 and 2266 for mid-term; float error makes 57/100 at 50% give 28 there and 29 on the card); **ACAD-06 true** (`getGradeForScore` hardcoded A to F at lines 36, 1557, 1578); **ACAD-07 true** (`subject-relinker.tsx` queries `assessments` and `subjects` unscoped, and nothing imports it; a rules read would deny, so exposure is low). ACAD-10 is correct as far as it goes (see section 3, S1).

## 2. ACAD-13: term unlock and official Report Cards (verified)

Lifecycle from the code (`functions/src/academic-rollover.ts`, `term-management.ts`, `firestore.rules`):

1. **Close:** every `report-cards` doc of the term (Draft or Published) is copied verbatim into `term_report_cards/term_report_card_{school}_{student}_{term}[__series]` with `isLocked`, `lockedAt`, `lockedBy`. The source stays in `report-cards`, stamped archived. Clients cannot write `term_report_cards` (`allow write: if false`), so the frozen copy is the only record that clients cannot alter.
2. **Unlock** (`requestTermUnlock`, always, not only with `updateRawRecords`): after the metadata commit it queries `term_report_cards` for the school and term and **deletes every frozen card**, and deletes **every `academic_report_snapshots` doc of the whole school**, whatever the term. Failures in that block are swallowed (`console.warn`), the queries use `.catch(() => null)`, so the unlock can succeed with the deletion silently half done.
3. **Correction window:** administrators can amend the source `report-cards` doc (rules allow administrators on archived docs). Parents and students read `term_report_cards` for issued results, so during the window they see nothing.
4. **Re-close:** the freeze runs again from the current source and writes the new frozen copy. The pre-correction frozen figures are gone for good.
5. **Trace left:** the audit entry `TERM_UNLOCK_FOR_CORRECTION` holds the reason, the requester and the duration. It holds no list or count of what was deleted and no figures.

**Verdict: confirmed. Severity High.** The source Published card is not deleted, so a published result is not lost the moment a term is unlocked. What is lost is the immutable evidence of what the school issued, at exactly the moment a correction is about to change it, with no revision history (ACAD-09) and no record of the deletion. Together with ACAD-09 there is no way to show a parent or an inspector the card as originally issued. Also: unlock has no ordering or atomicity with the deletion and the school-wide snapshot deletion is out of proportion to a single-term correction (cost, not integrity).

Required (acceptance): unlock, correction and republication keep the original frozen copy (archive under a revision id, or write the corrected card as a new revision and never delete); the unlock audit lists what is affected; the delete is not swallowed; snapshot clearing is limited to the term. Regression tests: `audit-academic-p2-cp1.test.ts` group H (an `it.fails` states the requirement, a negative control proves it can fail, and characterisation tests pin the lifecycle). They run `requestTermUnlock` itself against an in-memory fake Firestore.

## 3. Targeted feedback on the three specifications

Sound and to be kept: non-fabrication of missing history; zero-migration, dry-run, one-school-at-a-time backfill; the five-class record taxonomy; the twelve invariants; a single shared engine; backward-compatible fallback to live settings for existing schools.

### Historical configuration specification
- **H1 Period identity is undefined.** `canonicalTermId` (`2026-2027_first_term`) has no builder in the code. Periods are matched by year and term strings with variants (`isYearMatch`, `isTermMatch`, `termVariants`); cards and rollover use `termId`. Two spellings of one term would create two configs, or miss the existing one. One canonical builder with an alias table is required before any config document is written.
- **H2 One document per period with an incrementing `configVersion` keeps no history.** The previous values are overwritten. Use an immutable revision record per approved change (version, approver, time, reason, full content); reports and snapshots must pin `(period, version)` and resolve that exact revision, never "latest".
- **H3 State model is inconsistent.** `insufficient_historical_evidence` is described as a result when no document exists, but typed as a stored state. A stored document with that state would itself be invented evidence. Make it a resolution outcome only. Define who may move draft to approved to locked, and that a locked revision is never edited (a correction is a new revision with a reason).
- **H4 Immutability is advisory without rules.** Nothing says Firestore rules reject update and delete of a locked config, or check that `schoolId` in the document equals the caller's school (a document id prefix is not a tenant check). Rules need owner approval to deploy, so say so now and design the tests for the emulator.
- **H5 Precedence is not a total order.** The contract lists period override, then class and school mid-term fields, then class and school weights. The spec adds subject overrides, class overrides and defaults inside the period document. State once where live class fields sit relative to period class overrides. `subjectOverrides` keys are ambiguous (`classId__subjectId` or `subjectId`).
- **H6 The ranking policy is a fixed literal.** `'competition_total_then_avg'` contradicts the owner direction (average default, configurable, tie method) and describes neither live surface (Report Card: total only; Master Sheet: total then average). Replace with a structured policy: basis, tie method, completeness threshold, absence treatment, assessment aggregation (equal weighting, combined raw marks, explicit weighting as three named policies), rounding. Existing schools default to a named `legacy` policy equal to current behaviour, with the two-surface disagreement resolved by the owner decision and flagged for each school.
- **H7 Legacy recovery from embedded card weights.** Cards store only `caWeight` and `examWeight`: no scale, no rounding era. A card issued before the ACAD-02 fix cannot be reproduced by recomputation. Legacy cards must be shown as stored; any recomputation is a labelled comparison, never a replacement. If cards of one period disagree, resolve to `hasConflict` instead of picking one. Never back-fill the grading scale from live settings.
- **H8 Snapshot provenance does not protect evidence.** The real defect is that a closed-term snapshot is rebuilt and overwritten with `setDoc` (executable test S, ACAD-03). State the rule: a snapshot of a closed or locked period is never overwritten; a rebuild writes elsewhere or not at all. Also define how a period is classed historical (active term, dates or closed flag).
- **H9 Published versus calculated is not stated for closed terms.** My Grades prefers the published card; the Master Sheet recalculates. For a closed term the official result must win everywhere, and a recalculation shown beside it must be labelled and diffed.
- **H10 Roster.** Say whether a closed term's ranking uses the roster as it was or the current class membership. Today the current membership is used; promotion or transfer changes a past ranking.

### Calculation contract
- **C1 Section 3.4 states rules the code does not follow.** It says a missing mark excludes the subject from the pupil's tested count and that zeros are never blank in CSV. Measured: a missing exam gives a CA-only total counted as tested (probe: total equals CA), and the Master Sheet CSV writes a recorded zero in class exercise, homework, mid-term and project as blank (`> 0 ? value : ""`, ACAD-14). Fix the text or the code, and add the incomplete label required by the owner policy.
- **C2 Section 3.2 caps silently.** `min(raw, weight)` hides out-of-range marks. Owner policy: new invalid marks rejected, historical ones flagged. The engine output needs `dataQualityFlags`; negative, non-finite and maximum-zero inputs must be excluded and flagged, not capped or scored (probe: exam -40/100 at 30/70 gives total -13).
- **C3 Section 3.3 names no policy.** Tests are averaged among themselves and the other slots are added by raw marks over the sum of maxima: a hybrid that is none of equal weighting, combined raw marks or explicit weighting. Name it (`legacy_hybrid`), keep it as the default for existing schools, and decide how tests with different maxima are treated (still an owner question).
- **C4 Section 3.5 ranking** needs the owner's decisions (average default, standard competition), the incomplete-result rule, and a single exported ranking function used by both surfaces; today the ranking code is inline in two pages and cannot be tested.
- **C5 Invariants 9 and 10 are not testable as written.** Give each a fixture (50/50 then 30/70; same class through every surface). Add invariants for official record preservation (ACAD-13) and invalid-input rejection. Invariant 5 needs its precondition stated (other pupils' marks and the class column set unchanged).

### Roadmap
- **R1 ACAD-13 is missing** from the register and every checkpoint. Add it to Checkpoint 2 next to ACAD-03 and ACAD-09; they share one design (revisioned official records).
- **R2 Checkpoint 2 is too large** (seven workstreams). Order by risk: ACAD-13, ACAD-03, ACAD-09, ACAD-08, ACAD-10, then ACAD-04 and ACAD-06.
- **R3 Snapshot dependencies (ACAD-10)** also need the ranking, absence and aggregation policy, config revision, and the roster basis (H10). Snapshots without recorded weights currently match any weights (characterised in test S); they must be treated as unusable for a closed period.
- **R4 Workstream L** (impact assessment) must be bounded and tenant-scoped, as the owner restrictions require.

## 4. Policy direction: implementation audit

| Direction | Live state |
|---|---|
| Genuine zero distinct from missing | **Met for CA and exam components** (tests M, 100% of cases); CSV breaks it for the four sub-slots (ACAD-14) |
| Missing never silently zero | Met in the engine; the CA-only total of a missing exam is not labelled (ACAD-15) |
| Absent, exempt, deferred, school-configurable | **Not implemented**: no status field anywhere in the engine or write paths |
| Incomplete results get no unqualified position | **Not implemented**; average ranking would make it worse (test R, one-subject pupil outranks a five-subject pupil) |
| Average default, competition ties, legacy policies supported | **Not implemented**; two surfaces disagree today |
| Invalid new marks rejected, historical flagged | **Not implemented** (ACAD-08) |
| Historical configuration reproducible | **Not implemented** (ACAD-03) |

## 5. Verdicts for this candidate

| | |
|---|---|
| Baseline verified | `3cefe0cb` (merge-base) |
| Mathematical | Not applicable (no code); contract formulas confirmed equal to the live engine by the 21,253-case oracle, except 3.4 (C1) and 3.2 (C2) |
| Historical | Specification direction accepted with H1 to H10 as conditions |
| Security | No code; H4 is a precondition for any immutability claim |
| Blockers for Checkpoint 2 acceptance | H1, H2, H3, H4, H6, ACAD-13 in scope |
| Recommended action | Update the specification for H1 to H10 and C1 to C5 before coding; add ACAD-13 to Checkpoint 2 |
