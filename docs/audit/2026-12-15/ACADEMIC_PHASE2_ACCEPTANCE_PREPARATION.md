# Academic Integrity Phase II: Final Acceptance Preparation (candidate ba13dff7)

Candidate `ba13dff7944b49e62b8292afb043f140987a080f`, parent `bade6348` verified; 9 files (rules, gate, manifest, negative controls, rules test, CI workflow, one route spec, one Playwright config). Targeted; unchanged accepted work not repeated.

## 1. ACAD-22 verdict: mechanism FIXED, finding NOT closed

Verified in the rules source and the candidate's rules test: `isValidAssessmentPayload` no longer reads `allowBonusMarks`/`bonusApproved` from the mark. The upper bound is waived only when `schoolSettings/{data.schoolId}.allowBonusMarks == true`. The writer cannot choose the school (create must match the user's school, update cannot change `schoolId`), a spoofed flag is rejected, and a settings-authorised bonus succeeds. The validator, Manual Entry and the period configuration all read the same `allowBonusMarks` setting, so the engine and the boundary agree. CI #119 reports the emulator suite 6/6 (reported by ChatGPT; I have not run the emulator).

Why I am not closing it: the brief requires the policy to be protected from unauthorised modification. `schoolSettings` is writable by `isFinanceRole()`, which includes `accountant`, `finance`, `bursar`, `cashier`, `accounts officer`, `finance officer`. The protected-field guard (`paystackPolicyFieldsUnchanged`, billing contact) does not list `allowBonusMarks`, so a bursar can enable bonus marks for the whole school; no emulator test establishes who may change it; there is no UI path or audit entry, and a policy change does not bump `academicConfigVersion`. Two `it.fails` requirements record this. Fix: either guard the field to academic managers (Director/Administrator/Headteacher) in the schoolSettings update rule, and add emulator cases for teacher, accountant, administrator, other school.

## 2. Reconciled independent suite

New `audit-academic-p2-acceptance.test.ts`: **50 tests, 50 pass on the candidate: 41 permanent positive assertions and 9 `it.fails`** (ledger: `ACADEMIC_ACCEPTANCE_LEDGER.json`; a ledger test fails if the count of `it.fails` changes without a ledger update). It converts into permanent positive tests everything independently satisfied: unlock/close archive lifecycle with fault injection (ACAD-13/16), snapshot identity with production-shaped documents (ACAD-17/19), provenance from frozen cards, conflict flag, root stability on re-close, `unspecified` ranking policy, shared ranking resolver (ACAD-20 base, ACAD-21), period-config consumption by Master Sheet, Report Card Manager and My Grades (ACAD-03), Version History wiring, rules boundary and authoritative bonus mechanism (ACAD-08/22), per-suite floors (ACAD-12). Nothing unresolved was converted.

Authoritative inventory:
- **Mandatory (Claude):** `audit-academic-p2-acceptance.test.ts`, expected 50 passing at freeze, 9 `it.fails` as per ledger (to be integrated into the gate by Gemini; the ledger-check test must run in the gate).
- **Retained mandatory (Gemini):** oracle (the candidate's copy is accepted: its three converted requirements, negative exam, maximum 0, archived snapshot, are independently satisfied), report-integrity (floor 19), source-selection (25), phase2-integrity (28).
- **Historical evidence, not mandatory:** CP1 to CP5, unmodified. Against `ba13dff7` the five files give 200 tests, 132 pass, 68 flip; every flip is a fixed requirement (list in the earlier reports). They deliberately encode pre-fix state and would make the gate red if mandated.
- **Negative controls:** keep Gemini's 9; add controls for ACAD-16 (archive failure swallowed), ACAD-19 (unlock matching without `termId`) and ACAD-22 (self-asserted bonus) as mutants of the real functions.

## 3. Remaining acceptance requirements (it.fails ledger)

| ID | Requirement | State |
|---|---|---|
| ACAD-20 | root configuration follows the latest legitimate re-issue | open (unchanged) |
| ACAD-08 | authoritative server-side mark freshness | open |
| ACAD-22 | bonus policy field protected; emulator proof of who may change it | open |
| ACAD-03 | historical mid-term and mock use the locked configuration | open (still end-of-term only) |
| ACAD-18 | config-version bump must not swallow failure; signature parity | open |
| ACAD-13 | archive retrieval errors visible; UI role = rule role | open |
| ACAD-14 | authenticated application workflow and export parity | open |
| ACAD-12 | acceptance suite and ledger check mandatory in gate | open |

## 4. Browser evidence classification

The new `academics-app-routes.spec.ts` builds and starts the real Next.js application against the Firestore emulator at desktop, tablet and mobile widths and visits `/`, Manual Entry, Report Cards, Master Sheet and My Grades. It asserts status below 500, a non-blank body, no horizontal overflow and no uncaught page error. It performs **no sign-in**, so protected routes most likely render a login or redirect; it proves the build, routing and absence of crashes, **not** role enforcement, persistent writes, issuance, correction, historical retrieval or export. The job runs only on the candidate branch name or manual dispatch. ChatGPT reports 3/3 passes; I did not see the logs. Classified as application smoke evidence, not authenticated acceptance.

## 5. CI facts (reported, not independently re-run)

Foundation Verification #119 all six jobs green per ChatGPT: 4,651/4,651 tests, 171 files, TypeScript 350 <= 351, academic gate 95/95, negative controls 9/9, emulator 6/6, route tests 3/3. This supersedes my local vitest exit-1 and TypeScript 411 observations for this SHA (clean CI install), which I record as environmental. I did not re-run those locally for `ba13dff7`.

## 6. Final verdict at this point

Not yet accepted. Closed with independent evidence: ACAD-16, 17, 19, 21. Open: the eight items above. Final acceptance still requires the frozen integrated candidate, green exact-SHA CI, the reconciled suite in the gate, and authenticated emulator workflows.
