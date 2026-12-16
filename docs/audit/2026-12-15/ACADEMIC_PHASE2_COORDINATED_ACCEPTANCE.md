# Academic Integrity Phase II: Coordinated Final Acceptance (candidate e739fd85)

Candidate `e739fd859ffcc2beaa0c0637310b5dbef175eade`, parent `ba13dff7` verified; 14 files. CI #120 all green is ChatGPT's report; I did not read the logs. Targeted verification only.

## Verdict: NOT YET ACCEPTED. Two requirements are independently proven fixed; ACAD-22 is unchanged in the rules.

| Item | Verdict | Basis |
|---|---|---|
| ACAD-20 | **FIXED, behaviourally verified** | Real `executeAcademicClose` on a fault-injecting store: deliberate 40/60 re-issue updates the root; `initialLockedWeights` and `rev_0001` stay 50/50; latest revision pointer advances; conflicting cards never overwrite the root; a re-close with unchanged cards leaves the root. Converted to positive tests. |
| ACAD-03 | PARTIAL (source-verified) | Master Sheet, My Grades and Report Card Manager (single and batch) no longer gate historical weights on end-of-term; mock handled explicitly. Mid-term and mock are single-exam series, so the practical effect is small; no behavioural or signed-in proof. |
| ACAD-13 | PARTIAL (source-verified) | `loadVersionHistory` reports permission-denied and error states with a retry; silent catches removed. Open: UI gate `isAdminOrDirector` vs rule `isSchoolRoleManager`; no signed-in retrieval/print proof. |
| ACAD-18 | PARTIAL (source-verified) | Class override and `academicConfigVersion` bump now commit in one batch, so a stale version cannot follow a weight change. Open: write/read signature parity, school-profile bump. |
| ACAD-22 | **OPEN** | Neither rules file changed (confirmed by diff). `schoolSettings` update is still allowed for `isFinanceRole()` (accountant, bursar, cashier, finance officer...), and `allowBonusMarks` is not a protected field, so a finance-named user can enable bonus marks school-wide. New emulator cases prove only that a Teacher is denied, that a self-asserted flag is ignored and that a cross-school policy reference fails. No finance-role case; no configuration-version bump on policy change. |
| ACAD-08 | PARTIAL | Server-side mark freshness not enforced yet. |
| ACAD-14 | PARTIAL | The spec now signs up real Auth-emulator users and calls Firestore REST with their ID tokens (mark persists; negative and spoofed-bonus writes 403; Director revision allowed, Teacher denied; student/teacher denied on archives); seeding uses an admin bearer token. It does not drive a signed-in browser through the dashboard, and no export is downloaded. Classified as authenticated rules-level workflow evidence plus route smoke, not interactive acceptance. |
| ACAD-12 | PARTIAL | Manifest has floors (96), a ledger entry and reference suites, but still lists the cp5 suite as pending rather than `audit-academic-p2-acceptance.test.ts`. |

## Independent suite state
Acceptance suite against `e739fd85`: first run 40 pass, 10 red; all 10 reds were reviewed: 3 were flips of fixed requirements (ACAD-20, 13, 18), 1 ACAD-03 flip, 3 stale characterisations, and 3 loose-regex flips (ACAD-22 emulator, ACAD-14, ACAD-12 manifest), which did not meet the real requirement and were tightened rather than converted. Now **48 tests, 48 pass; 43 positive, 5 `it.fails`** (ACAD-08 freshness, ACAD-22 rules guard, ACAD-22 finance emulator matrix, ACAD-14 interactive browser, ACAD-12 mandatory). Ledger updated (`ACADEMIC_ACCEPTANCE_LEDGER.json`). CP1 to CP5 are retained unmodified as history.

## Handover for Gemini (to finish)
1. ACAD-22: add `allowBonusMarks` (plus a version-bump/audit field) to the protected-field guard in `schoolSettings` update, permitting only Director/Administrator/Headteacher; emulator cases for accountant, bursar, teacher, administrator, other school; bump `academicConfigVersion` on change. Edit both rules copies identically.
2. ACAD-08: enforce mark freshness in rules (write stamp checked server-side) with emulator cases.
3. ACAD-12: replace the cp5 entry with `src/lib/__tests__/audit-academic-p2-acceptance.test.ts` (mandatory; floor 48 passing; 5 expected failures per the ledger, and the ledger test must be in the suite); the file lives on the audit branch and must be copied by the integration commit, not edited.
4. ACAD-14: Playwright test that signs in through the page (storageState from the emulator Auth token or a UI login), issues and corrects a report, opens Version History and downloads the actual CSV/PDF, with assertions on the downloaded content.
5. ACAD-13: prove UI role gate equals rule role, with a signed-in negative test.
6. ACAD-18: show write/read signature parity and the school-profile bump.
