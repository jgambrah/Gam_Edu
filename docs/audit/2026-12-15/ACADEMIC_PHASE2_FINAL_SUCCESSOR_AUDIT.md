# Academic Integrity Phase II: Final Corrective Successor Audit

Candidate `feat/academic-integrity-phase-2-cp4` @ `bade6348b473a3c6d4337dce51f73edb9c6cc2ea`, parent `99546f7b` verified, 21 files. Targeted successor verification only. Synthetic data; Gemini's branch untouched; nothing deployed or merged.

## Verdict: NOT YET ACCEPTED, but materially closer. No unresolved High defect remains that I can demonstrate. Acceptance is blocked by one new Medium security defect (ACAD-22), two partial items, and verification that cannot be accepted from code inspection (emulator and authenticated application browser evidence).

## 1. Independent evidence

| Check | Result |
|---|---|
| My CP1-CP4 suites against `bade6348` | 166 tests: 103 pass, 63 flipped. All CP4 `it.fails` for ACAD-19 (4), ACAD-21 (2), ACAD-03, ACAD-13 and the ACAD-20 card provenance flipped red, which is the evidence those fixes work. None of my CP1-CP3 characterisations of defects that were fixed earlier changed back. |
| New suite `audit-academic-p2-cp5.test.ts` (overlay) | **34 tests, 34 pass** (3 `it.fails` open-requirement proofs plus the passing positive assertions below). It runs the real `requestTermUnlock` and `executeAcademicClose` against a fault-injecting in-memory Firestore using snapshot documents built with `buildAcademicSnapshotDocId` and the page payload shape (no artificial fields). |
| Permanent gate (`academic-integrity-gate.mjs`) | exit 0 locally: 95 tests (floor 94), 5/5 negative controls, rules parity; emulator step skipped locally. ChatGPT reports the remote job (Foundation Verification #118) passed 95/95 and 5/5 but failed at `firebase emulators:exec` (`could not determine executable to run`); I did not verify that run myself. |
| Full vitest, clean checkout | 171 files, **4,651 tests passed, 0 failed, process exit 1** (the same unexplained exit as on every earlier candidate; the log contains no error text). Not called green. |
| Functions | `tsc -p functions` exit 0; compiled `lib/academic-rollover.js` and `term-management.js` are in sync with the source. |
| TypeScript ratchet | 411 errors (unchanged from CP4; baseline 351; `fixed-version` itself measures 406 in my environment). The extra 5 are the Playwright files whose packages are not installed in my local `node_modules`. Not resolvable without CI. |
| Firestore emulator | **Not run by me; not accepted.** |

## 2. Defect verdicts

| ID | Verdict | Independent basis |
|---|---|---|
| **ACAD-19** (High) | **FIXED, verified** | Page now stamps `termId`; unlock and close derive `buildTermId(academicYear, term)` and remove this term's snapshots including archived ones, for year spellings `2026/2027`, `2026-2027`, `2026 / 2027`. Other terms, years and schools survive. A post-correction re-close can no longer serve an old archived snapshot. Residual: snapshots whose term label does not parse (free text) are left in place (characterised). |
| **ACAD-17** | **FIXED, verified** | Preservation and invalidation both proven with production-shaped documents. |
| **ACAD-20** | **PARTIAL** | Fixed: cards issued 50/50 under live 30/70 now record 50/50 (root and revision, source `frozen_cards`); conflicting card weights are flagged `hasProvenanceConflict`; re-close after a live change leaves the root at 50/50 and advances `latestRevisionId`; no evidence falls back to live settings and is labelled. **Open:** after a deliberate correction to different weights (unlock, re-issue at 40/60, re-close) the new revision records 40/60 but the root the Master Sheet reads stays 50/50, so the Master Sheet shows old weights for re-issued cards. Proven by an `it.fails` requirement plus a characterisation. |
| **ACAD-21** | **FIXED, verified** | One `resolveEffectiveRankingPolicy` is used by the Master Sheet and Report Card Manager (single and batch); default `total_then_average` preserved; the closed configuration records `unspecified` instead of an invented `average`. |
| **ACAD-03** | **PARTIAL** | Period configuration now consumed by Master Sheet, Report Card Manager (single and batch) and My Grades/Ward Grades. Historical weights apply only to end-of-term reports; mid-term and mock use live weights (characterised). Authenticated application proof outstanding. |
| **ACAD-08** | **PARTIAL** | Rules now enforce `score <= maxScore`, a present `schoolId`, non-negative score, positive maximum and the status set; client validator on all six write paths. **But the bonus permission is read from the mark document itself, so the writer can approve their own bonus (ACAD-22). Mark freshness is not enforced server-side. Emulator not run.** |
| **ACAD-22 (new, Medium)** | **OPEN** | `isValidAssessmentPayload` accepts `allowBonusMarks`/`bonusApproved` from `request.resource.data`; the candidate's own rules test has a teacher writing `score 25, maxScore 20, allowBonusMarks: true` successfully. Any academic staff member can bypass the upper bound. |
| **ACAD-13** | **PARTIAL** | Version History modal wired: revisions subcollection, tenant-scoped archive query (`schoolId` + `studentId`), inspect and print. Not exercised in a real authenticated app. Archive query errors are swallowed, so a denied query reads as "no archives". UI gate `isAdminOrDirector` and rule gate `isSchoolRoleManager` are different definitions; must be proven equal by emulator and browser. No lease against concurrent unlocks (loss-free, duplicate archives). |
| **ACAD-18** | **PARTIAL** | Signatures are supplied and versions bumped on school-profile save and class overrides, but the class-override bump swallows its failure, write-side and read-side signature sets are not proven identical, and freshness fails open when a signature is missing. |
| **ACAD-14** | **PARTIAL** | Harness now calls the production `captureCard`/`addCanvasToPdf` and `buildMasterSheetCsv`. It is still a standalone esbuild harness with a role dropdown and simulated access denial. **Not authenticated application acceptance.** PDF grew from 3.7 KB to 420 KB (an image capture); text legibility/pagination of the real route not verified. |
| **ACAD-12** | **PARTIAL** | Gate is real and fails closed; floor raised to 94; my CP2/CP3 suites are listed as "coordinated, pending reconciliation" but still not executed. No per-suite minimum, no `it.fails` ledger. Emulator step is red in CI for an infrastructure reason. |
| ACAD-16 | FIXED, verified (CP3, unchanged) | |
| ACAD-01, 02, 04-07, 09-11, 15 | unchanged; no regression found by my suites and the oracle | ACAD-09/11/15 not re-verified in a browser. |

## 3. Reconciled independent tests

`audit-academic-p2-cp1..cp4` are preserved unchanged as the evidence trail and are read against the candidate where they flip. `cp5` carries the permanent positive assertions for ACAD-17, 19, 20 (base), 21, 03 and the rules/ranking parity, with three remaining `it.fails` (override root mismatch, self-asserted bonus, mark freshness). Proposed gate inventory for Gemini: make `cp5` the single mandatory Claude suite, replace the three older audit files in the gate with a reference list, keep the original oracle file as authored (the candidate's copy is Gemini-modified), and add per-suite floors plus an `it.fails` ledger so conversions are recorded against a register id. I convert an `it.fails` only when its requirement is met; none was converted without a flip.

## 4. Remaining blockers

1. ACAD-22: make bonus permission authoritative, with an emulator test that a writer-supplied flag is ignored.
2. ACAD-20: keep the root configuration consistent with deliberately re-issued cards (root must follow the latest legitimate revision, or the Master Sheet must read the revision pointed to by `latestRevisionId`).
3. Emulator-backed rules execution: correct the CI command (for example invoke the `firebase-tools` binary via `npx --yes firebase-tools` or add it as a dev dependency) and show the green job on the exact SHA.
4. Authenticated Next.js dashboard routes with emulator Auth (desktop, tablet, mobile) for Master Sheet, Report Card Manager Version History/print, My Grades and Ward Grades.
5. Make the archive-query failure visible and prove role parity between UI and rules.
6. Explain the non-zero vitest exit with no failing test, and settle the TypeScript ratchet baseline in CI.
7. Gate reconciliation as in section 3.

Do not modify audit test files; propose changes through review.
