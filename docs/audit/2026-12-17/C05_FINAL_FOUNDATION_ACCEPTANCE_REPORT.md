# C-05 Consolidated Independent Acceptance Report (Claude, Independent Auditor)

Date 2026-12-17. Evidence labels: [R] reproduced this iteration, [A] earlier audit, [C] reported by others, [U] unverified.
No production access, deployment, merge to `fixed-version`, seeding, paid narration or Student Enrichment activation took place.

## 0. Candidates verified
| Item | SHA | Branch | Exact-SHA CI |
|---|---|---|---|
| D-031 | `0b9070c8` | fix/d031-geometry-learner-completeness | 0 runs |
| D-058 | `7f59e6cd` | fix/d058-physics-touch-targets | 0 runs |
| D-053 | `82c42f41` | fix/d053-least-privilege-finance-remediation | 0 runs |
| Gemini continuity | `1f203f8d` | docs/g03-continuity-d053-design-phase-b-plan | docs only |
| Baseline | `deb40ed8` (CI #152 success) | fixed-version | success |
| Frozen Phase A | `f96c1250` | phase-a/corrective-iteration-3 | 0 runs |
| Integrated Phase A | `9c6ef790` | integration/... | #148 only (academic emulator job skipped) |
Earlier frozen candidates preserved. No candidate branch is in the CI push list, so a workflow dispatch is required for each.

## 1. Java (item 1)
Temurin 21.0.13.1+2, SHA-256 matched the Adoptium API checksum. Installed under a user directory; no admin, no system PATH change. See AUDIT_CONTINUITY section 14 for the procedure.

## 2. D-031 `0b9070c8`: ACCEPTED WITH ONE MINOR RESIDUAL, one correction recommended
Capability inventory is `G04_STEP5E_CAPABILITY_INVENTORY.md` (Gemini, 9 rows); I used it as the authoritative list.
[R] construction-lab vitest 17 files / 283 tests pass. [R] `geometry-d031.spec.ts` 3/3 pass on desktop-chromium, tablet, mobile-360, mobile-landscape.
[R] Independent probe (my own tests, not committed) over all 8 theorem slides, 4 marker positions each, default and exploration:
- Default (deduction) mode: no expected answer appears in the readout before submission for any pilot slide. Wrong answers return `needs-work` with zero numeric leakage (0 leaks in 32 trials). Correct answers pass. The engine rejects a wrong value.
- Exploration mode shows the live derived angle by design (labelled "exploration"), as the coordinator decided.
- Earlier suspicion (alternate-segment clue "intercepts a N° arc", twice the answer): [R] not exposed in the pilot, the clue did not surface the answer at any position. Residual: the clue text is only produced for configs lacking `fixedAnglesDeg`-based givens; recommend Gemini add a unit assertion for arbitrary configs (minor, not blocking).
- Fixture finding F5 (minor, content): `step4f` slide geo-s10 and geo-s11 prompts state the related angle in the instructions (the given quantity: ∠AOB = 120°, ∠ACB = 60°). This is the legitimate given, not the answer. However geo-s11 `tangent-radius` instructions and prompt say "always 90°", i.e. it states the answer in the question text. Educational: this slide is a recall item, so I classify it as accepted exploratory content, flagged so the author decides whether it counts as assessment evidence.
- Domain: cyclic-quadrilateral marker positions outside the valid arc report `validDomain=false` and cannot be passed (correct).
- Compatibility: pre-existing fixtures carry no `interactionMode`, so they default to deduction. Result: the step4f exploratory slides lose live readouts. Educational regression risk is real but intentional per the coordinator decision. OWNER/COORDINATOR to confirm; fixtures wanting exploration must set `interactionMode: 'exploration'`. Recommend an explicit setting on geo-s10/s11 (JOINT_REVIEW).
- Loci [R]: independent engine tests pass: intersecting-lines accepts all four bisector rays (axis and non-axis lines), rejects off-bisector points; parallel midline y=3 accepted, y=0/1/2/4.5/6/9/-3 rejected; a 4000-point random sweep matched |x|=|y| with zero disagreements outside the tolerance band. Feasible-region and finite-segment cases covered by the shipped tests.
- Reset: the Playwright spec clears input and readout and re-asserts no disclosure after Reset. Reassessment of a passed item is tested in-spec; a persistent mastery record is out of scope for this engine.
- Mobile: spec checks zero horizontal overflow at 360/tablet/desktop for g5e slides [R]. The 42x44 "-5°" button exceeds the 24px AA minimum (SC 2.5.8) and misses only the AAA 44px (SC 2.5.5) by 2px width. Recommendation: DEFER, low priority, one-line fix whenever Gemini next touches the file.
- Guided versus independent mastery: [U] not separately labelled in the learner UI; the passed state does not record whether hints were used. Carry as a pilot-stage validation.
Verdict: D-031 accepted for Phase A on the verified scope; F5 and the guided/independent distinction remain open minor items.

## 3. D-058 `7f59e6cd`: ACCEPTED, pending exact-SHA CI
Diff vs `ab9bd752` is the E2E spec only (mount wait + a new shared-shell 360px test for two geometry consumers). [R] physics spec 8/8 on desktop-chromium three consecutive runs, 8/8 mobile-360; construction-lab unit tests 284/284. Touch-target improvements, keyboard test and timing correction preserved [A][R]. Shared-shell measurement (174 combinations): controls <44px fell 136 to 46, overflow 0, none <24px [A]. Remaining sub-44px items sit in geometry/measurement (AAA only). D058b deferred. Firefox/WebKit not runnable locally; supported-browser evidence must come from CI (dispatch required) [U].

## 4. D-053 `82c42f41`: VERIFIED SCOPE ONLY; D-053 is NOT closed
[R] Full emulator suite with Java 21: 24 files, 1372 passed, 1 skipped (pre-existing), exit 0. Includes Storage rules (714 + 68 tests), the Tier 1 suite (114) and the new d053 suite. [R] root and `src/firestore.rules` identical. [R] `82c42f41`, `9c6ef790`, `0b9070c8`, `7f59e6cd` all merge cleanly with `deb40ed8` (merge-tree, no conflicts); `deb40ed8` does not touch rules.
Verified: finance/procurement collections limited to finance roles plus exact same-school; teachers/parents/students denied; unstamped legacy documents unreadable, unclaimable, undeletable; POS create limited to shop staff; shop orders limited to staff or owning parent; payroll runs limited to finance or own staff; `budget_items` schoolId+budgetId query with composite index; public bundles remain readable. My grep found no client/function use of `accountsReceivable` or `pos_transactions`, so narrowing carries low compatibility risk.
Gaps (all open):
- G1 The new d053 suite has only 5 tests, written by the same author as the rules. It does not exercise each collection x role cell of the access matrix (e.g. every shop-staff role name, storekeeper vs procurement, cross-school update/delete per collection). Request a generated matrix test.
- G2 Client queries other than `budget_items` were not each exercised against the stricter rules; I did not run the finance pages against the emulator. Legitimate-workflow regression is [U]. Required before promotion.
- G3 Sub-collections (e.g. inventory `transactions`) and the catch-all `match /{document=**}` rules were not fully mapped for school scope.
- G4 Role names: Cook, Mess Manager and similar roles appear in app code but not in `isShopStaff()`; confirm intended access.
- G5 Wider personal-data, unrestricted-write and operational findings remain tracked separately and open (see register addendum).
- G6 Legacy `schoolId` completeness is unmeasured; until it is, legitimately owned unstamped records are inaccessible to their own school (availability risk).
Aggregate script review (not run): safe by construction (dry-run default, double confirmation, count() only, no document reads). Finding S1: it lumps absent, null, empty-string and non-string `schoolId` into one `missing_or_invalid` figure. Required fix: separate counts for `==null`, `==''`, string range, and `exists` minus strings; label `school_academic_bundles` as intentionally global; add a note that valid-format is not proof the school exists. Subcollections not covered.

## 5. Phase A blockers (unchanged, none waived)
- P2A-092 OPEN: no CI run exists on the frozen candidate `f96c1250`, and the academic browser emulator job was skipped on `9c6ef790`. Needs dispatch of both workflows on exact SHAs. Run #148 artifacts were unreadable without a token [U].
- Exact-SHA CI for `0b9070c8`, `7f59e6cd`, `82c42f41` required.
- Re-integration of Phase A and each correction onto `deb40ed8` and re-verification with the exact successor SHA (clean merge confirmed, tests not yet rerun on the merge result).

## 6. Pilot-stage validations
Teacher confirmation (P2A-116, owner-deferred to controlled pilot); guided vs independent mastery signal in geometry; Safari/iOS behaviour; real-device touch use; step4f exploratory-versus-deduction authoring choice.

## 7. Owner decisions: concise recommendations (nothing waived)
- **P2A-087 (Medium)**: one Pen Up MCQ is credited toward several objectives; `requirePenUpAtEnd` is vacuous in P4. Risk: formative evidence overstated; not a safety issue. Recommend: accept as a documented limitation for the pilot only, with the objective-crediting relabelled before wider release. Evidence needed: author fix or owner written acceptance.
- **P2A-123 (Low)**: Chromium memory grows about 0.37 MB per run, no plateau in 100 runs; not a confirmed leak; no unlimited-execution claim. Recommend: accept for pilot with a stated run-count guidance and re-measure with a longer run; revisit if lessons chain many runs.
- **P2A-094 (Low)**: Windows WebKit bounded at 586-697 MB and released at idle; Safari/iOS unverified. Recommend: accept for pilot on desktop; require a device check on a representative school iPad/phone before iOS use.
Owner also still decides: D-031 default-mode change for existing lessons, D-053 production steps (rules deploy, legacy-id measurement with exact project/collections/read cost), and release.

## 8. Production restrictions (unchanged)
Student Enrichment Under Construction; no rules deployment, no production data change, no fixed-version merge, manual Vercel promotion only. D-053 may not be deployed until G1-G3, G6 and the finance workflow regression are closed and the owner approves separately.
