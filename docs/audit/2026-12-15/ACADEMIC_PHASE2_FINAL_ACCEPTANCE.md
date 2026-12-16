# Academic Calculation Integrity Phase 2 — Final Acceptance Report

**Auditor:** Claude (independent auditor and corrective engineer). **Date:** 2026-12-16.

## 1. Verdict

**ACCEPTED, with the limitations in section 9.** Every mandatory requirement in the final-integration brief is verified, and one exact SHA is green in all six CI jobs.

Frozen candidate: **`d9b05a041b911fc3ed52a722d710e9df0441f55a`**, branch `audit/academic-integrity-phase-2-final`.
Exact-SHA CI: Foundation Verification run #133 (https://github.com/jgambrah/Gam_Edu/actions/runs/49804180487). All six jobs succeeded: `verify`, `academic-integrity-gate` (with emulator rules), `rules`, `e2e-academics-app-emulator`, `e2e-physics-workbench`, `e2e-python-sandbox`.

Nothing was merged to `fixed-version`, nothing was promoted in Vercel, nothing was deployed to Firebase, no live data was touched, and Student Enrichment was not activated. Production promotion stays manual (AGENTS.md rule 6). This acceptance does not make anything live.

## 2. Lineage

`...e739fd85` → Gemini candidate `d83b8e45` (ChatGPT reported #121 green) → my 15 commits on `audit/academic-integrity-phase-2-final`, ending at `d9b05a04`. Gemini's branch `feat/academic-integrity-phase-2-cp4` was not modified.

Implementation (product code) and audit/test commits are separate:

| Commit | Kind | Content |
|---|---|---|
| `7aa7475c` | implementation | ACAD-22 rule `bonusPolicyChangeAdvancesVersion`; ACAD-08 freshness stamps first, not swallowed, trigger `retry:true` |
| `311cfeef` | implementation | ACAD-13 Version History role parity; ACAD-18 one shared roster/subject signature |
| `3d1de00f` | implementation | ACAD-23 Master Sheet ranked-rows crash (`flattenRankedStandings`) |
| `40f0e03d` | implementation | ACAD-24 revision-list query lacked the `schoolId` constraint the rules require |
| `d9b05a04` (part) | implementation | Version History modal gated by the same rule-parity predicate as its button |
| `27988b07`, `4989a251`, `17b57124` and the e2e/diagnostic commits | audit/test | acceptance suite, freshness suite, ranked-rows suite, bonus-policy emulator suite, hardened gate, signed-in Playwright workflow |

## 3. Two defects that only the signed-in browser run exposed (reopened nothing; both new)

- **ACAD-23 (High).** The Master Sheet spread the ranker's wrapper object instead of the student. Every ranked row lost `studentName` and `subjectScores`, and the page crashed ("Cannot read properties of undefined (reading 'sub_math')"). Fixed with one shape contract, `flattenRankedStandings()`, and a mandatory regression suite.
- **ACAD-24 (High).** The Version History revision list was an unconstrained collection query. The rules authorise the list by `revision.schoolId`, so a Director always got "Access Denied", and the stale modal then intercepted the PDF button. The query now carries `where('schoolId','==',schoolId)`.

Neither would have been caught by unit tests, source-text tests or REST-only rules tests. This is the case for keeping the real-UI test.

## 4. ACAD-01–22 reconciliation

All rows are in `docs/CONSOLIDATED_DEFECT_REGISTER.csv` as `FIXED_VERIFIED_FINAL` with the evidence above. The original numbering skipped four IDs in the register: ACAD-04 is the duplicate-scorer item recorded as ACAD-05, ACAD-06 is the rank-basis item recorded as ACAD-11, ACAD-07 is the gate recorded as ACAD-12, and ACAD-10 was folded into ACAD-09. ACAD-23 and ACAD-24 are new.

| ID | Closing evidence |
|---|---|
| 01, 02, 05, 11, 15 | Mandatory oracle/report-integrity/source-selection/ranking suites; negative controls NC-1, NC-2, NC-5; ranked-rows suite |
| 03 | Archived snapshot stays usable after a weight change (NC-4); historical config resolved from the locked configuration; browser figures match the synthetic records |
| 08 | 10 behavioural tests on the real `processAssessmentWriteEvent` (stamp first; failure propagates; retry; stale snapshot not selected); rules deny client-written freshness fields |
| 09, 16, 17, 19, 20, 21 | Unchanged from the accepted checkpoints; remain in the mandatory suites |
| 12 | Gate: 7 hard-coded vitest suites, floor 145, 2 rules suites, floor 28, `.fails(` forbidden, ledger `open: []` and its test must execute, 9/9 negative controls |
| 13 | Role parity test against the rules; browser: Director sees Version History with no error state, Teacher is not offered it |
| 14 | Real UI login, real CSV and PDF downloads (section 6) |
| 18 | `computeClassRosterSignature`/`computeRegisteredSubjectSignature` used at write and read |
| 22 | Section 5 |

## 5. ACAD-22 (bonus-policy)

Rule: `allowBonusMarks` may be changed only by director, owner, administrator or admin, and every change must strictly advance a numeric `academicConfigVersion` for every writer. On create, `allowBonusMarks` requires a numeric version ≥ 1. No in-app control writes the field today, so no screen can break.

Emulator evidence (CI `rules` and gate jobs, suite `tests/rules/academic-bonus-policy.rules.test.ts`): the four manager roles succeed with a bump. They fail without a bump, with an equal or lower version, and with a non-numeric version. Accountant/finance roles, Principal, Registrar, Teacher, Parent and Student fail, as does a cross-school manager. The accountant keeps `smsSenderId` writes, and smuggling a bonus change inside an unrelated edit fails.

The owner deferred the bonus-policy configuration interface as a separate enhancement.

## 6. ACAD-14 — authenticated browser and export evidence

Playwright runs the real Next.js build against isolated Auth and Firestore emulators (`NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true`). The test fails if login controls are missing, sign-in fails, the dashboard is not reached, a control is unavailable, or a download is not produced. Each step reports a GitHub annotation on failure.

- **Master Sheet CSV:** downloaded and parsed. Ama Mensah CA 15, exam 56, total 71. Kofi Boateng CA 30, exam 35, total 65. Rank order matches. Both match the exact-rational values for the synthetic records.
- **Report Card:** compiled, shows 71, Version History opened with no error. The real PDF was downloaded: `%PDF-` magic, more than 10 kB, page markers present.
- **Roles:** Student blocked from the Master Sheet; Teacher not offered Version History.
- **PDF performance:** 359 ms for one card, asserted under a 40 s budget. The 120 s wait is only a diagnostic ceiling. The earlier timeouts were not slowness. They were ACAD-24, a modal intercepting the click.
- The REST rules tests are retained as supplementary evidence.

## 7. Test inventory (frozen SHA)

| Suite | Count |
|---|---|
| Mandatory vitest gate | **7 suites, 170 tests, 0 failed, 0 skipped/todo, 0 `it.fails`** (floor 145; original 96 preserved) |
| Negative controls | 9/9 |
| Mandatory rules suites | 2, run in the emulator in CI (floor 28), green |
| Full vitest, TypeScript ratchet, independent oracle | `verify` job green on the SHA |
| Browser | `e2e-academics-app-emulator` green on the SHA |

The inventory is larger than Gemini's expected 144 because I added the freshness (10), ranked-rows (4) and extra acceptance tests.

## 8. Expected-failure proofs

Zero unresolved. The five `it.fails` in the acceptance suite are now positive assertions. The one remaining `it.fails` (legacy scorer in the oracle P2 suite) was converted, because the legacy arithmetic no longer exists. The gate rejects any new `.fails(`, and I demonstrated that an added `it.fails` or a dropped suite fails the gate.

## 9. Remaining limitations (none blocks acceptance)

1. The emulator rules tests and Playwright run only in CI, because Java isn't available locally. The evidence is the exact-SHA CI run.
2. Freshness: a poison event retries until Eventarc drops it. `isNoOpForProfileAndVersion` ignores status/studentId-only changes. Records without a resolvable term are not stamped.
3. Snapshot roster/subject signature checks still fail open when no signature is available (ACAD-18 residual).
4. The Master Sheet logs permission-denied for `grades`, `reportCards` and `marks` list queries (non-blocking console noise, outside this scope).
5. No UI to change `allowBonusMarks` (owner deferred).
6. Not claimed: production behaviour. Promotion is manual and not performed.

## 10. For ChatGPT's review

Product-code corrections to Gemini's candidate are the four implementation commits in section 2, and nothing else outside tests and the gate. Gemini needs no corrective instruction. The branch is ready for a normal pull request to `fixed-version` at the owner's decision.
