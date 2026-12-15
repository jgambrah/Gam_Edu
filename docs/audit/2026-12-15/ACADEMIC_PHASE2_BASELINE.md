# Academic Calculation Integrity, Phase 2: independent baseline assessment (checkpoint 0)

Auditor: Claude (independent). Branch: `audit/academic-integrity-phase-2`. Verified baseline: `fixed-version` = `3cefe0cb164c835cb305496efbc90a54966e3cb8`.
Gemini's Phase 2 branch did not exist at the time of writing; nothing of Gemini's was read, modified or assumed.
ACAD-01 and ACAD-02 stay closed (no regression: the 44 tests from the d9a6b6b5 acceptance still pass on this baseline). ACAD-03 stays open and is now evidenced by an executable test.

## 1. Verdicts for this checkpoint

| Dimension | Verdict |
|---|---|
| Mathematical accuracy of the live scorer (`academic-series.ts`, shared by Master Sheet, Report Cards, My Grades) | **100%** over 21,253 independent comparisons; no discrepancy |
| Grade boundaries (default, custom, BECE) | **100%** over 570 probes |
| Weight resolution | **100%** over 192 combinations |
| Historical integrity | **Not accepted**: ACAD-03 (weights not stored per period; closed-term snapshots can be rebuilt with today's weights and overwritten) |
| Invalid-input robustness | **Not accepted**: ACAD-05 (negative marks and maximum 0 are not rejected or neutralised) |
| Cross-module consistency | **Not accepted yet**: ACAD-06 (rank policy differs between Master Sheet and Report Card), ACAD-04 (two duplicate scorers exist, currently unreachable) |
| Traceability of official corrections | **Not accepted**: ACAD-08 |
| Permanent CI gate | **Absent** (ACAD-07). Gemini is building it; to be accepted later |
| Security / tenant | No new finding at the application layer; full role matrix deferred to checkpoint 1 (see section 7) |

No High or Critical defect was found. The mandatory example (Basic 4A RME 46/32/78, grade B) and the Doayin correction are unaffected.

## 2. Inventory of academic calculation consumers

| Consumer | Scoring source | Notes |
|---|---|---|
| Master Score Sheet, Subject Zoom, Academic Analytics, CSV, print (`reports/academics/page.tsx`) | shared scorer via `scoreSubjectFromCandidateRecords` | snapshot cached in `academic_report_snapshots` |
| Report Card generation (`report-cards/report-card-manager.tsx`) | shared scorer (`computeUnifiedSubjectScore`) | writes `report-cards` (official); stores `caWeight`, `examWeight` per card |
| Parent and Student portals (`my-grades/page.tsx`, `my-reports/page.tsx`) | shared scorer for live view; **published card figures and the card's own weights** for issued results | correct preference for the official record |
| Student/parent card view, signing preview (`student-report-card.tsx`, `signing/page.tsx`, `ReportCardTemplate.tsx`) | the stored card | display only; weights come from the card |
| Gradebook screen (`gradebook2-manager.tsx`) and printed card template (`HTMLReportCard.tsx`) | **own formula**: pooled raw sums, no rounding, any type containing "term" is an exam | **unreachable today** (`gradebook/page.tsx` only redirects, nothing imports `gradebook2-manager`); ACAD-04 |
| Executive Director cockpit (`ExecutiveDirectorCockpit.tsx`) | own averages of percentages | analytics only; to be compared in checkpoint 1 |
| Cloud Function `academic-summary.ts` | CA profile maxima only | feeds the class CA profile, not scores |

The shared scorer is the single live calculation path. Ranking and class averages are still computed inline in the two pages (not exported), so they cannot be unit-tested without extraction (gap noted for Gemini).

## 3. Source precedence (reviewed independently)

Raw `assessments`, `grades`, `marks`, student-embedded records, then nested records inside legacy report cards, then legacy summaries only when no raw or nested record exists. Summaries and pre-aggregated rows never enter the denominator pool, and a summary shape (no raw `score` plus a total or component field) is rejected even when mislabelled. Property tests (300 random classes, 4,068 invariant checks) show results are independent of summary rows, record order and foreign-school rows. No defect.

## 4. Historical configuration (ACAD-03, still open)

- Weights come from the class, then the school, then 30/70, **at the time the page is opened**. No period stores its own weights or grading scale.
- Executable evidence: the same marks (14/20 test, 61/100 exam) give 35/31/66 under 50/50 and 21/43/64 under 30/70.
- A closed-term (archived) snapshot built under 50/50 is declared unusable once the school's weights are 30/70, the term is recomputed with 30/70 and the admin auto-save writes the new snapshot over it (`setDoc`, no merge, same document id). The closed-term evidence is lost. Test: `C11 historical` (marked `it.fails`; turns red when fixed).
- Issued Report Cards keep their weights and are not recalculated; the Parent and Student portals show those. This is the correct official record.
- Unlocking a closed term (`unlockTerm`) deletes that term's frozen `term_report_cards` without archiving them first.

Safeguards required for Phase 2: store weights and grading scale on each period when it is closed; archived snapshots are never rebuilt or overwritten under different current weights (show a "recalculated under current weights" banner instead, kept in memory only); surface `historicalWeightsMissing` and `hasConflict` in the UI; archive instead of delete on unlock.

## 5. Grading and ranking policy review

- Grade = highest band whose minimum is at or below the **rounded** total. Verified for the default scale, a 5-band scale, a numeric 1-7 scale and BECE 1-9 (WAEC table), including both sides of every boundary.
- **Rank policy differs (ACAD-06, OWNER_DECISION):** the Report Card ranks by total marks only (ties share a place). The Master Sheet ranks by total marks and then by average, so two pupils with equal totals but a different number of subjects tie on the card and split on the sheet. Test: `C9`. The owner must decide whether total marks, or average, is the ranking basis for pupils with different subject counts.
- Rounding of the overall average on the card uses an exact division and is not affected by the ACAD-02 defect.

## 6. Official versus calculated records

- Published cards are protected from regeneration (`report-card-manager.tsx` lines 1309 and 1463) and by the rules for teachers; only an Administrator or Director can overwrite a published card.
- **ACAD-08:** that overwrite keeps no prior figures and no reason, and the audit entry is written as `SAVE_REPORT_CARD_DRAFT` ("Saved draft report card") even when a Published card was updated. Corrections to an issued result are therefore neither attributable to a reason nor reversible from the log.

## 7. Snapshot invalidation dependencies

`isAcademicSnapshotUsable` checks: calculation version (4), series, class, weights, build time against the last mark write, and mark version. Version 4 rejection of v1 to v3 caches is verified. It does **not** consider: the class grading scale, term dates, the active-student roster, or the BECE flag. A change to the school grading scale therefore leaves a fresh-looking snapshot showing old grades until a mark changes (to be tested in checkpoint 1; recorded as an open question under ACAD-03).

## 8. Independent mathematical oracle: reference and policy per category

File: `src/lib/__tests__/audit-academic-oracle-p2.test.ts`. Expected values come only from exact BigInt rational arithmetic and the written policies below; the production engine is the system under test.

| Category | Reference formula / policy | Cases |
|---|---|---:|
| C1 Exam component | `rhu(o x W / M)`, total `min(100, CA+Exam)`; 8 weightings x 8 maxima x every mark | 6,464 |
| C2 CA component (one test) | `rhu(t x W / T)`; 8 weightings x 7 maxima x every mark | 1,576 |
| C3 0/100 mode | `rhu(100 x o / M)`; 4 maxima x every mark | 474 |
| C4 Mock series | `rhu(100 x o / M)`; 4 maxima x every mark | 394 |
| C5 CA aggregation | P-CA-1: mean(tests) + homework + project + mid-term over sum of maxima; seeded random | 4,000 |
| C6 Grade scales / BECE | highest band with min <= score; WAEC table on half-up rounded score | 369 / 201 |
| C7 Weight resolution | class pair, then school pair, then 30/70; mock 0/100; invalid ignored; sum not 100 normalised | 192 |
| C8 Invariants | independence from summaries, order, foreign tenants; 0 <= total <= 100; monotonic in every mark | 7,068 |
| C9 Ranking / ties | competition ranking (1 + number strictly better) | 501 |
| C10 to C12 | boundary (perfect = 100, zero), invalid input, historical, legacy differential | 14 |
| **Total** | | **21,253** |

Rounding policy P-ROUND is half-up to a whole mark. Policy P-CA-1 is the paper rule stated above.

**Policy gaps flagged for owner determination (no expected answer invented):**
1. P-CA-2: when tests in one subject have different maxima (for example 10 and 20), the live scorer uses the mean of the maxima as the denominator. The owner should confirm this, or a pooled-marks rule.
2. P-MISS: a pupil who missed a test counts as 0 for it, and a pupil with no exam shows a CA-only total. Confirm whether "absent" should be excluded or zero.
3. P-RANK: total marks versus average (ACAD-06).
4. P-OVER: a mark above the maximum is capped at the weighting. Confirm that capping, not rejection, is intended for imported legacy data.

## 9. Defects found

| ID | Severity | Class | Summary |
|---|---|---|---|
| ACAD-03 | Medium (High for a school that has changed weights) | GEMINI_BUILD / OWNER_DECISION | Historical configuration is not stored per period; closed-term snapshots can be rebuilt and overwritten with current weights |
| ACAD-04 | Low | GEMINI_BUILD | `gradebook2-manager.tsx` and `HTMLReportCard.tsx` hold a second scorer (pooled sums, unrounded, "term" counted as exam); different grade in 825 of the tried mark combinations; unreachable today, a latent hazard. Delete or route through the shared scorer |
| ACAD-05 | Medium | GEMINI_BUILD | Negative marks give negative totals (exam -40/100 at 30/70 gives total -13); maximum 0 is scored out of 100; the rules do not bound `score` or `maxScore`, and the migration page writes `parseFloat(...) \|\| 0` unbounded. The UI blocks negatives, so exposure is non-UI writers (import, offline sync, migration, direct API) |
| ACAD-06 | Medium | OWNER_DECISION | Rank basis differs between Master Sheet and Report Card (section 5) |
| ACAD-07 | Medium | GEMINI_BUILD | No Academic Calculation Integrity Gate in CI. The existing "independent oracle" step contains no academic scoring; academic tests run only inside the generic full suite; no guard against skipped or `.only` tests; no negative control |
| ACAD-08 | Medium | JOINT_REVIEW | Overwriting a published Report Card keeps no prior figures or reason, and is logged as a draft save |

## 10. Acceptance matrix (status at this checkpoint)

| Requirement | Status |
|---|---|
| 100% mathematical accuracy | Met for the live scorer (21,253 / 21,253) |
| 100% grading accuracy | Met (570 / 570) |
| 100% supported schema accuracy | Pending: legacy shapes beyond report-card rows and nested assessments to be fixture-tested (checkpoint 1) |
| Consistency across equivalent scopes | Not met: ACAD-06; generated PDF/CSV content not yet compared |
| Zero known High/Critical | Met |
| Zero unauthorised historical modification | Not demonstrated: ACAD-03, ACAD-08 open |
| Zero tenant isolation failures | Met in tests so far (foreign-school rows excluded); rules emulator matrix pending |
| No new TypeScript errors | Met (audit adds only a test file) |
| Full regression and production build | See progress record |
| Exact-SHA mandatory CI | Pending |

## 11. Planned checkpoints

1. Cross-module fixtures with generated PDF and CSV content; legacy schema fixtures; snapshot invalidation after grading-scale and roster changes; role and tenant matrix against the rules emulator.
2. Gemini's Phase 2 candidates, one report per SHA, plus acceptance of the Academic Calculation Integrity Gate with negative controls.
