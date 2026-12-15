# Checkpoint 2 independent acceptance audit: Gemini `da553de3ae9169dffde0741a9b81419a7784233e`

Auditor: Claude (independent). Evidence branch: `audit/academic-integrity-phase-2` (on top of `a64e1e85`).
Nothing of Gemini's branch was modified. The candidate was checked out read-only in a separate worktree; the audit test file was added there only to run it and is committed on the audit branch, not on Gemini's.

## 1. Candidate identity and changed files

| Check | Result |
|---|---|
| Branch `origin/feat/academic-integrity-phase-2` | `da553de3ae9169dffde0741a9b81419a7784233e` (exact) |
| Parent | `be449b990b207dc7279dd0f2e65652bef2803530` (exact; 0 behind, 1 ahead; no force, one commit) |
| Changed files | **17** (+1,933 / -83), matching the owner's inventory |
| Production code | `functions/src/term-management.ts` (+ compiled `functions/lib/term-management.js` and map, in step with the source), `academic-series.ts`, `academic-source-selection.ts`, 3 pages, 4 new libraries |
| Rules, indexes, config, deployments | **none changed** (no `firestore.rules` change: relevant to H4 and ACAD-13/09 below) |
| Tests added by Gemini | `academic-phase2-integrity.test.ts` (15), converted 3 `it.fails` in the oracle |

## 2. Verdict (headline)

**Checkpoint 2 is NOT ACCEPTED as complete.** Four of the nine in-scope workstreams are genuinely improved and verified (details in section 4), but ACAD-03 (High) is not implemented end to end, ACAD-13 (High) has a residual silent-loss failure path, and ACAD-08, ACAD-09, ACAD-10, ACAD-11/15 and ACAD-04/06 are each only partly integrated. No mathematical regression was found.

### High findings (reported immediately)

1. **ACAD-03 remains OPEN (High): the historical-configuration library has no production caller.** `resolveAcademicPeriodConfig`, `buildLockedPeriodConfigSnapshot` and `buildAcademicPeriodConfigDocId` appear in no page, no Cloud Function and no rule (test: WIRING). Nothing creates, approves, revises, persists or locks a period configuration at term close; there is no `academic_period_configs` rules block; `academicConfigVersion` is read in four places and **written nowhere**, so config-version freshness is permanently `null`. A standalone resolver is exactly what the mandate said not to accept as proof. Gemini's progress note ("Implemented `academic-period-config.ts`") is true of the file and not of the behaviour.
2. **ACAD-13 residual (new ACAD-16, High): archive failures are swallowed, and re-close then destroys the only copy.** `requestTermUnlock` keeps `try { ... } catch { console.warn }` around the archive batch, and the frozen-card query still uses `.catch(() => null)`. With an injected archive-write failure the unlock **succeeds**, no archive exists, the administrator corrects the card, and the re-close (`academic-rollover.ts`, plain `set()` with no merge) overwrites the frozen copy: the issued figures (78) then exist nowhere (tests: three CHARACTERISATION cases plus `it.fails REQUIRED: unlock must fail`). The deletion itself is fixed, but my Checkpoint 1 condition "the delete is not swallowed" is not met for the preservation step.

### What is fixed and accepted

- ACAD-13 core: frozen `term_report_cards` are no longer deleted at unlock; an archive copy with the original figures, fingerprint, reason, actor and unlock audit id is written; in-place flags added; other schools, other terms and other students are untouched; repeated close-unlock-correct-re-close cycles keep every superseded version (78, 83 then live 90); snapshot clearing is limited to the unlocked term. Parent portal continuity: the frozen card stays `Published` and readable during the window.
- ACAD-04 (end-of-term manual entry), ACAD-06 (Master Sheet grade column) and the three oracle conversions (section 8).
- Mathematical accuracy: unchanged and exact (section 6).

## 3. H1 to H10 implementation matrix

| # | Condition | Status on `da553de3` |
|---|---|---|
| H1 | One canonical period identity | **Partly.** `buildAcademicPeriodConfigDocId` uses `buildTermId` (case variants map to one id, tested), but it is used by nothing in production. |
| H2 | Immutable revision per approved change | **Not met.** One document per period; a new version gets the same id (tested) so the previous revision is overwritten. |
| H3 | States; "insufficient evidence" is an outcome only | **Partly.** Resolver returns it as an outcome with a warning (tested), but the type still lists it as a stored state and a **draft** configuration is treated as authoritative (`it.fails`). |
| H4 | Rules: locked immutable, school scoped | **Not met.** No rules, no collection, no emulator test. Owner approval for any rules deployment is still needed. |
| H5 | Total precedence order | **Partly.** Subject, class, then defaults inside one document; both key forms allowed; live class fields vs period overrides still not stated. |
| H6 | Structured ranking policy | **Partly.** `AcademicRankingPolicy` union exists; no tie method, completeness threshold or absence treatment stored; Master Sheet defaults an unconfigured school to `total_then_average` (owner default is average). |
| H7 | Legacy cards shown as stored, never back-filled | **Partly.** Embedded card weights beat live settings in both directions (tested); grading scale is back-filled from live settings when a card lacks one, which H7 forbids. |
| H8 | Closed snapshot never overwritten | **Partly.** Archived snapshots are now always accepted so they are not rebuilt, **but** the close path (`academic-rollover.ts:297`) still deletes **every** snapshot of the school, archived closed terms included (new ACAD-17), and an archived snapshot is trusted with no provenance cross-check (tested). |
| H9 | Official result wins for a closed term, with a labelled diff | **Not met** (no UI change). |
| H10 | Roster basis for closed terms | **Not met.** The new roster signature is stored but the read path does not pass it (section 5). |

Explicit warnings where evidence is insufficient exist only inside the unused resolver; no screen can show them today.

## 4. ACAD-01 to ACAD-15 status

| ID | Sev | Status after this audit |
|---|---|---|
| ACAD-01, 02 | | Closed. No regression (oracle and 44-test baseline pass). |
| ACAD-03 | High | **OPEN** (library only; H1 to H10 above). |
| ACAD-04 | Medium | **Partly fixed.** End-of-term manual-entry totals use half-up. Mid-term totals (lines 1142, 2267) and the percentage conversions (1138, 1988, 2263, 3629) still use `Math.round`. Gemini's "all inline `Math.round` replaced" is inaccurate. |
| ACAD-05 | Medium | Not in Checkpoint 2 (legacy scorers; Checkpoint 3). |
| ACAD-06 | Medium | **Partly fixed.** Grade column follows the school scale. The distribution chart still counts only A to F by first letter and falls back to the fixed table, so a numeric or 5-band scale is mis-bucketed. |
| ACAD-07 | Medium | Checkpoint 3. |
| ACAD-08 | Medium | **Partly.** Shared validator is correct (test), but only the Admin Migration import calls it. The Manual Gradebook Entry page, Assessment Feedback form and Assignment grading dialog do not. `absent` is not a non-scored status in the engine. No screen consumes the new invalid-record flags. |
| ACAD-09 | Medium | **Partly.** Mandatory reason and accurate audit event in both paths (tested). See section 7. |
| ACAD-10 | Medium | **Partly.** See section 5. |
| ACAD-11 | Medium | **Partly.** Shared comparator and ranker correct for every policy; only the Master Sheet uses the comparator; Report Card Manager does not import it. |
| ACAD-12 | Medium | Checkpoint 4 (unchanged). |
| ACAD-13 | High | **Core fixed; residual ACAD-16 High.** |
| ACAD-14 | Low | Not addressed (CSV zero export; Checkpoint 3). Not re-verified here. |
| ACAD-15 | Medium | **Not fixed in production** (section 6). |
| ACAD-16 | **High** | New: swallowed archive failure then re-close loses the issued card. |
| ACAD-17 | Medium | New: term close deletes every school snapshot including archived closed terms; unlock snapshot match also uses an id substring. |
| ACAD-18 | Medium | New: snapshot roster and subject signatures are dead code in production; `academicConfigVersion` is never written. |

## 5. Snapshot freshness (ACAD-10), tested with real mark changes

- A mark written after the build (`lastMarkWriteAt`) or a higher `markVersion` invalidates a snapshot, a weight change does, a grading-scale hash change does, and decisions are deterministic (tests).
- **But freshness is still entirely a function of writer-side stamps**: with no stamp, a changed mark is invisible (characterised). That mechanism is unchanged and not a dependency on the mark values themselves; I could not verify that every assessment write path bumps the stamp (VERIFICATION_REQUIRED, see section 10).
- **Dead dependencies in production:** the page's freshness call passes `targetConfigVersion` (always null) and `targetGradingSystemHash` only. It does not pass `targetRosterSignature` or `targetSubjectSignature`, so a roster or subject change never invalidates a cached snapshot, although the unit tests (which pass them) show green. Passing unit tests do not prove the integration (new ACAD-18).
- Archived snapshots ignore every mark change by design; this is safe only because unlock deletes that term's snapshots (and close deletes all of them).

## 6. Ranking, completeness and independent mathematics

- Independent exact-rational oracle: the three supported policies (`total_marks`, `average`, `total_then_average`) match standard competition ranking over **400 random complete cohorts**, with ties; untested pupils get "-"; exemptions do not make a pupil provisional; a genuine shortfall does.
- **Incomplete pupils still distort official positions (ACAD-15 open).** Fixture: A 5 subjects 400, B 5 subjects 350, C 1 subject 99. Under the average policy C is **1st (Provisional)** and the best complete pupil A is shown **2nd**. The label is correct, the position is not. The owner direction is that incomplete pupils must not distort positions of complete pupils (`it.fails REQUIRED`).
- Provisional labelling never fires in production: the Master Sheet passes no `expectedClassSubjectsCount` or exemption count, and no production file calls `rankAcademicStandings`.
- Report Card Manager still computes its own `classPosition` (total only) and does not import the shared contract, so the two surfaces can still disagree.
- The oracle itself: all 21,256 comparisons pass (21,253 + the 3 converted assertions now ticking). The 21,253 originals are intact.

## 7. ACAD-09 published Report Card revisions

Verified in both Update & Re-Sign and Save Progress: mandatory reason, a stored-card read before overwrite, accurate `AMEND_PUBLISHED_REPORT_CARD` audit text, correct sequential numbering (1, 2, 3). Remaining:

- **Concurrent amendments lose a revision**: two administrators amending from the same stored card both produce revision 2, and the later `setDoc(merge)` replaces the whole `revisionHistory` array (tested). No transaction and no append-only rule (`firestore.rules` does not mention `revisionHistory` for `report-cards`), so an administrator can also rewrite or erase history.
- The stored prior evidence is averages, position, weights, rows and comments only; it omits the fingerprint, signature time, attendance, status and promotion fields ("complete official evidence" not met).
- Growing in-document history is bounded only by the 1 MiB document limit.

## 8. Oracle and regression integrity

- The 21,253-case oracle and the 31-test Checkpoint 1 suite were run against the candidate. Oracle: all pass. Checkpoint 1 suite: 24 pass, 7 turn red **exactly where the defects were fixed** (the `it.fails` requirement for ACAD-13, the four snapshot dependencies, the snapshot over-breadth characterisation and its negative control). These flips are the expected proof of change and are re-asserted as permanent tests in the Checkpoint 2 file.
- Gemini's three conversions of `it.fails` to `it` are legitimate and preserve the original requirement (negative exam never gives a negative total; maximum 0 not scored out of 100; archived 50/50 snapshot not treated as stale after a move to 30/70). The third passes through an unconditional archived bypass, so its truth is "not rebuilt", not "correct provenance" (section 3, H8).
- Negative controls were not weakened; mine live in the Checkpoint 1 file and are unchanged.
- **Gemini's 15 tests are largely unit tests of the new library functions** and prove those functions behave, not that the product calls them.
- **Process exit status (accurate):** see section 9. No unresolved mandatory defect is hidden by an expected-failure test: every `it.fails` in the Checkpoint 2 file is listed as a required behaviour in the table below.

## 9. Verification run (exact candidate, Windows)

| Run | Result |
|---|---|
| New file `audit-academic-p2-cp2.test.ts` | **64/64 pass**: 42 acceptance or characterisation assertions plus 22 `it.fails` that each confirm a defect |
| Checkpoint 1 file, oracle, Gemini's 15, d9a6b6b5 baseline (4 files) | 81 pass, 7 expected flips (above); process exit 1 for those 7 |
| Full suite on the candidate (with my CP1 and CP2 files present) | 172 files, 4,702 tests: **4,691 pass, 11 fail**. 7 failures are the expected Checkpoint 1 flips above. The other 4 are unrelated to the candidate (teacher-observation acceptance, observation scoring oracle, 2 story-library dashboard tests); they hit the default timeouts while the machine was loaded (one test took 89 s) and **all 41 tests of those 3 files pass when re-run alone**. None touches academic code. Process exit status was non-zero (1) because of the 11 failures; I do not call the run green. |

Required behaviours still red (each an `it.fails`): archive failure not swallowed (ACAD-16), audit lists archived count, close clears only its term, rules protect the archive collection, period config persisted at close, period config rules, `academicConfigVersion` written, draft not authoritative, amend as transaction, full prior evidence, append-only history rule, manual entry / feedback form / assignment dialog use the validator, `absent` status, visible invalid-data warning, incomplete pupils do not displace complete ones, Report Card Manager uses shared ranking, remaining `Math.round` in manual entry, Subject Zoom distribution.

## 10. Security, tenant isolation and outstanding integration

- **Security / tenant:** unlock queries and archives are `schoolId` and `termId` scoped (tested, including the other school's cards and snapshots). The archive copy keeps `schoolId`. The archive collection has **no explicit rule** (default deny keeps clients out, but it is unstated and unreadable to administrators from the app). No new endpoint was added. Full role and tenant matrices for the new write paths are deferred until validation is wired (nothing to test in the Manual Entry path yet).
- **Outstanding integration requirements for Gemini before re-audit:** wire period-config creation at term close (and a rules block with owner approval); do not swallow archive failures and make unlock fail closed; scope the close-path snapshot deletion to the term and keep archived snapshots; pass roster and subject signatures on read and write `academicConfigVersion`; call the shared validator from the Manual Entry, Feedback and Assignment write paths and treat `absent` as non-scored; surface invalid-record warnings; move Report Card Manager onto the shared ranking contract with an expected-subjects input and make provisional pupils not occupy positions of complete pupils; transactional or append-only revision history with fuller prior evidence; finish the mid-term and percentage rounding and the grade distribution.
- **VERIFICATION_REQUIRED:** that every assessment write path stamps `lastMarkWriteAt` and `markVersion`; the compiled `functions/lib` against a clean build (compared to source: archive path present); browser and device behaviour (not executed, no authenticated session); PDF and CSV content (Checkpoint 3 preparation, not started in this audit); legacy fixtures; performance and cost of the snapshot and archive writes.

## 11. Final Checkpoint 2 verdict

| Dimension | Verdict |
|---|---|
| Candidate identity and 17-file inventory | Verified |
| Mathematical accuracy | **ACCEPTED** (exact; 21,256 oracle comparisons; no regression) |
| Historical record preservation (ACAD-13) | **CONDITIONALLY ACCEPTED** (core fixed; ACAD-16 High must be closed) |
| Historical configuration (ACAD-03) | **NOT ACCEPTED** (High, no production wiring) |
| Invalid-input robustness (ACAD-08) | **NOT ACCEPTED** (one of four write paths; no visible warnings; `absent`) |
| Published revisions (ACAD-09) | **CONDITIONALLY ACCEPTED** (reason and audit correct; concurrency and evidence gaps) |
| Snapshot freshness (ACAD-10) | **NOT ACCEPTED as integrated** (roster, subject, config version dead in production) |
| Ranking and completeness (ACAD-11/15) | **NOT ACCEPTED** (policy engine correct, not integrated, distortion remains) |
| Rounding and custom scales (ACAD-04/06) | **CONDITIONALLY ACCEPTED** (end-of-term and grade column yes; mid-term and chart no) |
| **Checkpoint 2 overall** | **NOT ACCEPTED**: re-submit after the integration requirements above; Checkpoint 3 work may proceed in parallel on files that do not overlap (`ACAD-05`, `ACAD-07`, exports, UX) |

No production deployment, live record change, rules or functions deployment, migration or Student Enrichment work was performed.
