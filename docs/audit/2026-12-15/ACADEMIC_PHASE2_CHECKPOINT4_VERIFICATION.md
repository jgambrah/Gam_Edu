# Academic Integrity Phase II: Checkpoint 4 Concurrent Verification

Candidate `feat/academic-integrity-phase-2-cp4` @ `99546f7b720b4b21cbd69f53c57c91b85fede969` (parent `1637e096`, verified; 31 files). This is a targeted delta verification, not a full re-audit. Synthetic data only; Gemini's branch untouched.

## Verdict: NOT YET ACCEPTABLE. Checkpoint 4 is a gate-and-evidence submission, not a corrective one. Gemini's final corrective iteration is still required.

CP4 changed no code for ACAD-19, 20, 21, 03 (Report Card consumption), 08 (rules) or 13 (retrieval). The three High/Medium defects found at CP3 are unchanged.

## 1. Delta since CP3 and outcome

| Requirement | CP4 change | Independent result |
|---|---|---|
| ACAD-17 snapshot preservation | removed loose id-substring match; never touches other-term archived snapshots | **Preservation half VERIFIED** with production-shaped ids: other terms, years and schools survive unlock and close. **Invalidation half NOT met** (below). |
| ACAD-19 production snapshot identity | none | **UNRESOLVED.** Snapshots written by the page have no `termId`; id is `{school}_{2026-2027}_{first_term}_{class}`; unlock and close match only on `termId` or a normalised `academicYear_term` key and delete nothing (`invalidatedSnapshotIds: []`). Four `it.fails` proofs (unlock and close, two year spellings) still fail. The match is now stricter, so the CP3 characterisation of "finds nothing" remains true. |
| ACAD-18 signatures | page now passes `targetRosterSignature` and `targetSubjectSignature`; `academicConfigVersion` bumped on school-profile save and class weight overrides | **Supplied: VERIFIED statically.** Residual: class-weight bump uses `.catch(() => undefined)`; no function writes `rosterSignature`, so the read side recomputes from client data; freshness fails open on a missing signature. Write-side and read-side signature sets are built from different student lists (`effectiveStudents` vs class-filtered `rawStudents`); equality not proven, a mismatch would cause permanent cache misses (performance, not correctness). |
| ACAD-16 hardening | re-close archives a prior frozen card lacking `preservedArchiveId` before overwrite | **VERIFIED behaviourally** (archive holds total 99, `originalCardId` recorded). Re-close archive id uses `Date.now()`, so repeated re-closes in different ms duplicate (storage, not loss). |
| ACAD-20 / 21 / 03 / 08 rules / 13 retrieval | none | **Unchanged**; seven `it.fails` proofs still fail. |
| ACAD-12 gate | manifest, runner, 5 negative controls, new CI job | see section 2 |

## 2. Permanent gate inspection (ACAD-12)

Ran `node scripts/audit/academic-integrity-gate.mjs` on a clean checkout: **exit 0**; safeguard scan clean over 5 files, rules parity OK, **92 tests passed (floor 90)**, 5/5 negative controls pass; emulator step skipped locally (no Java).

What is sound: fails closed on spawn error, non-zero exit, failed/pending/todo tests, a missing mandatory file, a suite that did not execute, or a rules-copy mismatch; the CI job installs Java, runs with `--with-rules`, and builds Functions.

Gaps (independent assertions added in group G of the CP4 suite, three as `it.fails`):
1. **Ownership drift.** The mandatory `audit-academic-oracle-p2.test.ts` in the candidate is Gemini's converted copy of my audit file (three `it.fails` rewritten as `it`). The gate therefore runs a modified file, and **my original oracle fails on the candidate by design**. My CP1/CP2/CP3 suites are only listed as `coordinatedAuditSuitesPendingReconciliation`, never executed by the gate. Proposed inventory below.
2. The floor is global (90) with 92 executed, so only two deleted tests are tolerated, yet there is no per-suite minimum: deleting 30 tests in one suite while adding trivial ones elsewhere passes.
3. Nothing prevents `it.fails` from being converted to plain `it` or removed; the `forbiddenTestTokens` list does not cover `it.fails`, `it.runIf` or `describe.runIf`.
4. Comment stripping is regex based and can mis-strip a `//` inside a string, so a forbidden token after such a string on the same line would be hidden.
5. The negative controls are five in-memory mutants. None covers ACAD-16, 17, 19, 20, 21, 09 or 13, which is why the gate is green while ACAD-19 is open.
6. The emulator suite (`tests/rules/academic-integrity.rules.test.ts`) has not been run by anyone I can verify.
7. The Playwright acceptance suite is not part of any CI job.

Proposed reconciled mandatory inventory: oracle (audit original), report-integrity, source-selection, phase2-integrity, plus audit CP2, CP3 and CP4 suites, with per-suite minimum counts and an expected `it.fails` ledger that may only decrease with a recorded register id.

## 3. Browser and export evidence

Findings (group B of the CP4 suite, all pass as characterisations except one `it.fails`):
- The Playwright suite builds a standalone esbuild harness (`tests/e2e/academics-harness`) and serves it from a local `http` server. It does **not** start the Next.js application, never visits `/dashboard/...`, and does not use Firebase Auth or the emulator.
- Roles are a `<select>` in the harness (`useState<Role>('Director')`); "Access Denied" is a React boolean. This demonstrates nothing about authentication or Firestore authorisation.
- The PDF (`report-card-official-synthetic.pdf`) is made in the harness with `jsPDF` directly, not by `report-card-pdf.tsx` or Report Card Manager. The CSV uses the production `buildMasterSheetCsv` with harness-built inputs.
- Accepted narrowly: the shared libraries (`rankAcademicStandings`, `validateAssessmentInput`, `buildMasterSheetCsv`, revision builder) behave correctly when rendered in a browser at three viewports, and the axe checks cover the harness markup. Not accepted: any claim about real routes, real roles, production PDF layout or end-to-end archive/unlock behaviour.
- Playwright and axe are declared in `package.json` but not installed in the shared local `node_modules`, so I could not run the suite locally; the five TypeScript errors in section 4 stem from that.

## 4. Verification discrepancies

| Item | Result |
|---|---|
| Full vitest, clean checkout of `99546f7b` | 171 files, 4,648 tests: first run 4,644 passed, **4 failed** (timeouts reported as `STACK_TRACE_ERROR`: story-library, atom-bond-lab, observations oracle, and my academic oracle's 300-class random test) with process exit 1. The same four files re-run alone: **58 passed, exit 0**. Classified as load-induced timeouts, not regressions; CI must still confirm. |
| TypeScript ratchet | Baseline 351. `fixed-version` @ `3cefe0cb` measures **406** in my environment, CP3 candidate 407, CP4 **411**. CP4 adds exactly 5 errors, all in the new e2e files (`@playwright/test` and `@axe-core/playwright` not installed locally, plus two implicit-any). The 406 versus 351 gap exists on `fixed-version` itself, so it is an environment difference (my shared `node_modules` is not a lockfile install) or a pre-existing red, not a candidate defect. **Unresolvable without exact-SHA CI.** |
| Cloud Functions | `tsc -p functions` exit 0 on CP4; compiled `lib` for rollover and term-management is updated in the commit. |
| Firestore emulator | **Not run** (Java absent). Not accepted from code inspection. |
| Exact-SHA remote CI | The workflow triggers only on pushes to `fixed-version` and the CP4 branch name Gemini added. **I could not verify a run.** Owner action: confirm the Foundation Verification and Security rules runs on `99546f7b`. |

## 5. Independent suite (permanent assertions)

New file `src/lib/__tests__/audit-academic-p2-cp4.test.ts` (30 tests, overlay on the candidate, all pass): 9 `it.fails` ledger proofs of open defects (ACAD-19 x4, ACAD-20 x2, ACAD-21 x2, ACAD-03, ACAD-13, ACAD-08 rules, gate x3, browser x1 counted in groups), plus positive assertions for the CP4 corrections (ACAD-17 preservation, ACAD-16 re-close archive, ACAD-18 signatures and version bumps). My CP1, CP2 and CP3 files are unchanged. Overlay run of all four audit files against CP4: 159 tests, 125 pass, 34 flipped; every flip is a CP1/CP2 defect that was fixed at CP2 or CP3 and is listed in the CP2 and CP3 reports. The CP3 suite shows no flips at all, so no CP3 defect was closed by CP4. Note the CP3 `it.fails` that demanded signatures uses a regex for `key:`; CP4 uses shorthand properties, so that CP3 assertion is stale on CP4 and was re-asserted correctly in group Z.

Owner-directed conversion plan: when ACAD-19/20/21/03/13/08 are fixed, the corresponding `it.fails` go red and I convert them to plain `it()` with the original requirement text, in the same change that closes the register row.

## 6. Handover to Gemini for the final corrective iteration

1. ACAD-19: add `termId` (and a normalised year/term) to the snapshot payload; make unlock and close match on `schoolId` plus that key; the test must write the snapshot with `buildAcademicSnapshotDocId` and the page payload shape, never a hand-built `termId`. Delete the unlocked term's archived snapshots.
2. ACAD-20: build the closed configuration from the frozen cards and the prior locked revision; never rewrite a locked root.
3. ACAD-21: single shared default ranking policy resolver used by Report Card Manager, Master Sheet and close; never stamp an unconfigured policy as `average`.
4. ACAD-03: Report Card Manager and My Grades must resolve the period configuration.
5. ACAD-13: add an authorised retrieval workflow for archived versions through the application.
6. ACAD-08: `score <= maxScore` unless an explicit bonus flag; school identity checks in the rules.
7. Gate: restore my original oracle file, add my CP2/CP3/CP4 suites to the mandatory list with per-suite floors and an `it.fails` ledger; do not edit audit files.
8. Browser evidence must run the real Next.js routes against the Firebase emulator (Auth and Firestore), and produce PDFs through the production export path. Add the Playwright run to CI.
9. Raise the ratchet question with the owner: determine the true baseline from a lockfile install in CI.
