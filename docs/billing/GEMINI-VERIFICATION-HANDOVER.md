# Billing and Academic Term Lifecycle — independent verification handover (for Gemini)

| | |
|---|---|
| Branch | `fix/pre-term-billing` (local; not pushed — the owner approves the push) |
| Base of the whole workstream | `fixed-version` at the branch point (`git merge-base fix/pre-term-billing origin/fixed-version`) |
| Previous frozen candidate | `bbfc213ecea45706fb71bbbb77f7a03c5fe2c6da` |
| Final candidate | the commit that adds this file (its SHA is reported in the submission and in `billing-final-freeze.md` in the session notes) |
| Design and history | `docs/billing/ADVANCE-BILLING-AND-TERM-LIFECYCLE.md` (§§5–14) |

You are asked to verify independently. **Work out expected financial results yourself** from the inputs in each
scenario (rates, attendance, calendar, payments): the developer values quoted here and in the tests are for
comparison only. Report every check as PASS, FAIL or NOT RUN, with evidence.

## 1. What changed

Everything since the branch point, by area:

| Area | Files |
|---|---|
| Shared charging decision | `functions/src/service-charging.ts` (+ `src/lib/service-charging.ts` re-export), `functions/src/daily-billing.ts`, `src/lib/billing.ts`, `src/lib/billing-server.ts`, `src/lib/termly-service-billing.ts`, `functions/lib/{daily-billing,service-charging,school-calendar}.js` |
| Academic calendar | `functions/src/school-calendar.ts` (+ re-export), `src/components/dashboard/calendar/calendar-client.tsx`, `CalendarReadinessPanel.tsx`, `src/lib/calendar-readiness.ts`, `scripts/calendar-readiness-report.ts` |
| Attendance | `src/app/dashboard/attendance/daily-attendance-sheet.tsx`, `school-day-notice.tsx`, `src/hooks/use-offline-sync.ts`, `src/lib/attendance-summary.ts`, report cards (`report-card-manager.tsx`, `ReportCardTemplate.tsx`) |
| Individual rates | `src/components/dashboard/finance/ServiceArrangementsDialog.tsx`, rules `serviceArrangements` |
| Term Bill | `src/lib/term-bill.ts`, `term-bill-pdf.ts`, `term-bill-batch.ts`, `TermBillDialog.tsx`, `BulkTermBillDialog.tsx`, School Profile payment fields |
| Rollover | `functions/src/financial-rollover.ts`, `term-utils.ts` (+ lib), `src/lib/term.ts`, `BillForTermPicker` |
| Security | `firestore.rules` (attendance date and school, daily-levy date, calendar days, arrangements, parent financial privacy, waiver requests) |
| Pages adjusted | `src/app/dashboard/accounts/page.tsx`, `finance/settings/page.tsx`, `my-bills/page.tsx`, `dashboard-client.tsx`, `admin/school-profile/page.tsx` |

Full list: `git diff --name-status $(git merge-base HEAD origin/fixed-version)..HEAD`.

**New collections:** `serviceArrangements`, `schoolCalendarDays`.

**New optional fields:**
- attendance: `eligibilityOverride`;
- bills: `rateSource`, `rateApplied`, `baseRate`, `discountPercent`, `arrangementId`, plus `termId` on termly bills;
- report cards: `attendance*` and `attendancePolicy`;
- school profile: `billPaymentInstructions`, `billNotes`, `accountsContact`, and `schoolWeekDays` (data only).

No data migration.

## 2. Developer results (what was and was not run)

| Check | Result |
|---|---|
| Full Vitest suite at `bbfc213e` | 125 files, 4,203 passed |
| Targeted suites at the final candidate (15 files: Term Bill, bulk, attendance, calendar, readiness, charging, parity, integrity, rollover) | 143 passed |
| Cloud Functions `tsc` | exit 0 at `bbfc213e`; no functions source changed since |
| Root TypeScript | 407 errors, the same as the untouched base; none in changed files (ratchet baseline file says 351, environmental) |
| **Rules tests: NOT RUN** | `tests/rules/billing-calendar-arrangements.rules.test.ts` (17 cases), `tests/rules/financial-privacy.rules.test.ts` (11), and the existing `daily-billing-batch.rules.test.ts` (3) |
| **Running app: NOT RUN** | desktop and mobile |
| **Full suite at the final candidate: NOT RUN** | (run it) |

## 3. Environment

- **Java:** Temurin **21**, the same as `.github/workflows/foundation-verification.yml`.
- **Rules tests:** `npm run test:rules`. It uses firebase-tools 15.35.0, `firebase.emulators.json` (Firestore 127.0.0.1:8080, Storage 9199) and the project id `demo-gam-edu`. Without the emulator the files skip; a skip is not a pass.
- **Regression:** `npm ci`, then `npx vitest run --maxWorkers=4` (a few heavy files can time out under load; re-run with fewer workers before reporting a failure), `cd functions && npx tsc --noEmit`, and the TypeScript ratchet.
- **Cloud Functions build parity:** `npx vitest run src/lib/charging-build-parity.test.ts src/lib/rollover-build-parity.test.ts src/lib/daily-billing.parity.test.ts`. Rebuild with `cd functions && npx tsc` and confirm that `git status functions/lib` shows only line-ending noise.
- **Running the app:** the web app has **no emulator connection**. Use an isolated, non-production Firebase project: copy `.env.example` to `.env.local` with that project's keys, then `npm run dev`. Never point it at production. Deploy this branch's `firestore.rules` to that test project only.
- **Release flag:** keep `NEXT_PUBLIC_STUDENT_ENRICHMENT_RELEASED` unset (not relevant to billing).

## 4. Synthetic data (create in the emulator or the test project)

- **Schools:** two, A and B.
- **School A profile:** current term `2026-2027_T2`, `termStartDate` 2027-01-11, `termEndDate` 2027-04-09, `nextTermDate` 2027-04-27.
- **Canteen:** Class-Based (`classRates` b4 = 12, `classTermlyRates` b4 = 650) for one run, and Flat (`dailyRate` 10) for another.
- **Route:** `kasoa` with daily rate 10 and termly rate 600.
- **Students:** at least six in class b4, one per Term Bill scenario:
  1. daily canteen and daily transport;
  2. termly canteen and daily transport;
  3. daily canteen and termly transport;
  4. termly canteen and termly transport;
  5. approved exemption for both services;
  6. approved individual canteen rate 8 and a 20% transport discount.
- **Bills:**
  - previous-term tuition partly paid, so it carries into this term;
  - this term's tuition and an ICT fee;
  - one bill with a waiver;
  - one advance payment (a credit balance);
  - a few daily levies, some paid.
- **School B:** one student whose uid equals a School A student's, plus bills (cross-school test).
- **Parents:**
  - P1 linked by `parents/{uid}.studentIds`;
  - P2 linked by `students/{id}.parentId`;
  - P3 with no links;
  - P4 linked to two children of A (family test);
  - PB in school B.
- **Staff:** Accountant, Director, Administrator and Teacher in A; Accountant in B.
- **Calendar:** a public holiday (Mon 2027-03-08), a mid-term break (2027-02-25 to 2027-02-28), an exceptional Saturday (2027-01-16, b4 only, canteen only) and a vacation session (2027-04-20, jhs3).

## 5. Mandatory acceptance checks

### 5.1 Parent financial privacy and tenant isolation
1. Run `financial-privacy.rules.test.ts`: all 11 pass.
2. In the running app, signed in as each parent, open My Bills:
   - P1 sees only the linked child's bills, receipts and Term Bill.
   - P4 sees each own child separately, and never another family's child.
   - P3 sees no bills and gets no error page.
   - PB sees nothing from school A.
3. A bill filed under an admission number is **not** shown to the parent. This is expected (ambiguous link); note it.
4. Query pathways to confirm (browser network tab, or rules logs): My Bills uses `studentId ==` per identifier; the Term Bill reads `serviceArrangements` with `studentId ==` and `status == Approved`.
5. Staff: Accountant, Director and Administrator of A read all of A's bills, receipts and waiver requests; Teacher reads bills (expected: §13 of the report); Accountant B reads none of A's.

### 5.2 Daily and fixed-term charging (work out the amounts yourself)
1. Record attendance for b4 on a normal day. Each daily student is charged exactly once per service at the expected rate:
   - class or route rate;
   - the individual rate 8;
   - the transport discount applied to the route rate, rounded to 2 decimals.
2. Students on a termly service get no daily charge for it once the termly bill exists. Exempt students get none.
3. Re-save the same register, run "Sync Daily Bills", and let the Cloud Functions reconciliation run in the emulator if possible: no duplicate bills.
4. Mark a present student absent: the unpaid daily bill is reversed. Mark them present again: it is restored at its original amount.
5. On the holiday, the mid-term break and a Sunday:
   - a teacher cannot save a new register (refused in the UI and by the rules);
   - no levy can be created;
   - an administrator can save an authorised correction with a reason (audited).
6. Exceptional Saturday: b4 can record attendance and only canteen is charged; another class is refused.
7. Run the termly canteen and transport forms twice: no duplicate termly bills. Bills use the canonical id `{service}-termly-{uid}-{termId}`.
8. Approve, end and revoke an arrangement; check effective dates. A rate change never reprices existing bills.

### 5.3 Term Bills
1. For each of the six students, compute A (previous balance), B (term fees after discounts), C (net payable, including daily charges so far) and D (future rates) yourself, and compare with the bill. The ledger difference must be 0.
2. Check that:
   - the advance payment shows as a credit;
   - future daily levies are not in the amount payable;
   - exempt and not-used appear as different lines;
   - the "balance as at" date and the due date are shown;
   - the logo, colours and School Profile payment instructions appear.
3. Block reads of `serviceArrangements` for a test user (or simulate a failure): the bill shows "individual rate not confirmed", never a standard rate.
4. Bulk: class, selected students and whole school, for the current and next term.
   - Totals equal the sum of the individual bills.
   - The combined PDF has each student on separate pages, numbered per student.
   - A single student's PDF matches their individual bill.
5. Print, download and share (phone share sheet) from the individual dialog: **no Firestore writes** (check the emulator or network log).

### 5.4 Attendance reporting
1. Generate a report card with gaps in the register. It shows present / recorded days and "Provisional: N of M school days not recorded". Non-school and future days are not counted.
2. A complete register prints "All M school days recorded".
3. A report card issued before this change still prints its stored figures unchanged.

### 5.5 Calendar readiness and rollout
1. On the calendar page as Administrator, check each condition:
   - expired `termEndDate` gives blocking;
   - reversed dates give blocking;
   - dates only in `schoolSettings` (with a `schools` document present) give a warning;
   - an unapplied Holiday event gives a warning;
   - correct dates give ready.
2. Run `npx tsx scripts/calendar-readiness-report.ts --today=2027-02-01` against the **emulator only**: its output matches the panel. Do not run it against production.

### 5.6 End-of-term rollover and closed-term correction
1. Dry run, then close term T2 in the test project:
   - each student's closing balance carries as Arrears or Credit B/F;
   - bills already prepared for T3 (advance billing) stay open in T3 and are not swept into arrears;
   - advance payments are preserved.
2. Unlock the closed term, move a misfiled bill to T3, and let the safety net re-lock (or call `reconcileCorrectedTerm`). Exactly one Credit Adjustment offsets it, and totals reconcile. Compare with `src/lib/term-rollover-integrity.test.ts`.

### 5.7 Consistency and regression
1. The full Vitest suite passes. Functions `tsc` passes. The ratchet does not rise in changed files.
2. The build parity tests pass, and the rebuilt `functions/lib` matches its source.
3. Existing payments still work: cash and MoMo receipts, the parent-portal Paystack button on My Bills, receipts and statements.

## 6. Optional exploratory checks
- Mobile layout (375 px) of the register banner, calendar form, Term Bill dialog and bulk dialog.
- An offline register on a blocked date: it is kept on the device with a notice and not retried for ever.
- Performance: bulk Term Bills for about 500 students (time; reads ≈ 3 + students × ids ÷ 30); an attendance save for a 40-student class (extra reads ≈ 1 arrangements query + 1 calendar read + about 6 per daily-billed student).
- `schoolWeekDays` set to Mon–Sat in the profile data: Saturday is accepted.

## 7. Known limitations (not defects unless stated otherwise)
- Teachers and other staff can read every bill of their school (attendance billing depends on it). Flagged for review.
- Parents do not see bills filed under an admission number.
- There are no enrolment, withdrawal or transfer dates (design proposed).
- Term dates must be correct before the rules deploy; registers on dates outside the term are refused.
- Monthly periods, parent-portal delivery and the Paystack Online Payment Centre are out of scope.

## 8. Acceptance criteria
All of §5 PASS. Every rules test is executed and passing. No cross-school or cross-family read is possible. Every
Term Bill figure matches your independent calculation and the ledger. No bill generation writes anything.
Rollover totals reconcile. Report any FAIL with steps, data and evidence to Claude (billing corrective engineer)
and the coordinator.

## 9. Corrective iteration (successor of `872fd5a5`)
Re-run the rules suites (`npm run test:rules`), which now have 32 billing rules tests. Check specifically:
- **BILL-23.** As linked parents, all of these must PASS:
  - parent record (`parent-1`), student record (`parent-2`, get and query), user profile (`parent-u`);
  - the student's own bill, receipts and waiver;
  - the approved arrangement.

  Unlinked, other-school, admission-number and no-studentId cases must still be refused. If a "maximum number of document lookups" or evaluation error persists, report the exact test and message.
- **BILL-22.** Other-school staff cannot update, delete or re-home attendance. A class change on a closed day is refused. Sub-document writes are refused. Same-school correction and deletion still work. Re-check a register save, a correction and an offline replay in the running app.
- **BILL-24.** The linked parent's approved arrangement is readable; pending, unlinked and school-wide parent queries are refused.
- **Rules fingerprint:** both files `cf2536bafb915734faf49b89f2f5d7cc80d0d92584d877290c7770603882dd2a` (LF).

BILL-16 and BILL-17 are proposals only (report §§16–17). Nothing to verify there yet.

## 10. Final substantive iteration (successor of `1dd93345`)

Developer results (no emulator here): 152 targeted unit tests passed (identity resolver and fixtures, parent finance server, assessment, rollover parity and integrity, Term Bill, bulk, attendance and billing-adjacent suites). The rules suites parse and skip without the emulator. Root `tsc`: 407 errors, the same as the baseline; none in changed files. The functions build is clean.

Mandatory checks (emulator and running app):
- **BILL-16 rules** (`tests/rules/financial-privacy.rules.test.ts`, "BILL-16: role-scoped access"):
  - Teachers: tuition bills, lists, receipts and waivers are refused. Service bills by id, void/restore and unpaid delete succeed. A termly bill cannot be voided.
  - Librarian: may create a fine only.
  - Cook, driver, nurse, secretary and HR: refused everything.
  - Bursar: full ledger.
  - `daily-billing-batch.rules.test.ts`: a teacher's 70-bill batch must still pass. **Report any lookup or expression limit error.**
- **BILL-27 rules** (`billing-calendar-arrangements.rules.test.ts`): legacy records owned via the student or class are correctable by their school only. Unowned ones are refused even to administrators.
- **Running app, teacher:** save a register, mark a student absent and then present again. The levy is created, voided and restored, and the console shows no `permission-denied` apart from the expected fall-back of the `documentId in` query. The gradebook shows no Fee History tab and no fee badge.
- **Running app, cook/secretary:** dashboards load without financial data. The SMS page shows no fee-reminder audience.
- **Running app, parent linked only through `students/{id}.parentUid`:** the child appears in My Bills.
- **Running app, parent with a legacy GH₵12 bill under the child's admission number (unique):** My Bills, the Term Bill and the debt lock include it, and its receipt is listed.
- **Running app, two students sharing an admission number:** neither parent sees the shared bill. Both see the "may be incomplete" banner. Staff Accounts shows the unattributed-records banner.
- **Fixtures:** the six-student synthetic school reconciles to GH₵10,158 canonical and GH₵10,170 complete in Accounts, bulk Term Bills and the rollover preview.
- **Paystack:** the parent-portal button still opens for a linked child's unpaid bill (test keys only).
- **Rules fingerprint:** see the freeze report. Both files must be identical.

## 11. Surgical correction (successor of `2932d09a`): BILL-28, BILL-29

Developer results: 113 targeted unit tests passed (17 files), including the new `register-charging` tests and the identity fixtures (1,292 / 1,304 / 10,158 / 10,170 unchanged). The rules suites parse and skip without the emulator; there are 41 rules tests in the three billing files. Root `tsc`: 407 errors, the same as the baseline.

**Mandatory emulator checks:**
- **BILL-28:** the four failures from your run on `2932d09a` must now pass. These include the teacher's 70-levy batch (`daily-billing-batch.rules.test.ts`) and the teacher service-bill operations: get, void, restore, unpaid delete and approved-arrangement reads. **If any still fails, send the exact test name and the full emulator message.** The developer did not have your log and derived the cause from the BILL-16 change.
- All BILL-16 confidentiality cases must still pass unchanged.
- **BILL-29** (`billing-calendar-arrangements.rules.test.ts`):
  - a Class Teacher and an Accountant may write attendance;
  - a cook, a secretary and a librarian may not create, update or delete it;
  - all BILL-22 and BILL-27 cases unchanged.

**Mandatory running-app checks:**
- Teacher saves a register online: levies are created. Marking a student absent removes the unpaid levy; marking them present again restores it.
- Teacher saves a register offline, then reconnects: the replay creates the same levies (no duplicates if saved again) and corrects absences.
- Accountant uses the Missing Bill Detector for a day with a student on an approved individual rate and one covered by a termly bill: the individual rate is charged, the covered student is not charged, and running it twice creates nothing new.
- When charging fails (for example, block the network after the attendance commit), the toast says the charges are pending with the accounts office. It must not claim automatic completion.
- Server billing modes are not changed.

## 12. Final operational corrective iteration (successor of `9eed6358`): BILL-29 absence recovery, BILL-30, BILL-31, deployment

Commits: `fd20ab30` (BILL-29 absence recovery), `577a8557` (BILL-30 lifecycle panel), then the documentation commit.
The report is in billing doc §21. **No Firestore rules or Cloud Functions source changed**, so the rules
fingerprint and the functions build are those of `9eed6358`.

**Developer results:**
- 132 targeted tests passed (20 files), including the new `billing-recovery` (10) and `term-lifecycle` (3) suites and the identity fixtures (1,292 / 1,304 / 10,158 / 10,170).
- Root `tsc`: 356 errors at `9eed6358` and 356 at the candidate, with no new error files.
- Functions `tsc`: exit 0.
- **Not run:** rules emulator tests, the running app, and the full suite.

**Work the figures out yourself.** Rates: canteen class b4 GH₵12; route GH₵10 a day.

### 12.1 BILL-29: absence recovery (Finance Settings → Missing Bill Detector), as Accountant
1. Day D, class b4. Save a register online with student A Present (daily canteen and bus). Turn the network off; mark A Absent and save offline. Close the tab before it syncs. Alternatively, as a teacher, block the levy delete (for example by revoking the role briefly in the test project) so the correction fails. Expected: A's levies (12 + 10) still stand while A is recorded Absent.
2. Pay A's canteen levy GH₵12 in full (cash receipt). Pay student B's transport levy GH₵4 of 10, then leave B recorded Excused with its levy standing, the same way.
3. Scan D. Expected:
   - A transport (unpaid): **remove**.
   - A canteen (paid 12): **void, credit 12**.
   - B transport (paid 4): **void, credit 4**.
   - Students with no attendance record are not listed.
   - A termly canteen bill of an absent student is not listed and is untouched.
4. Without ticking "I have reviewed", Apply is disabled. Tick it and apply. Expected:
   - transport removed;
   - canteen billed 0 with paid 12 kept and its receipt unchanged;
   - B billed 0 with paid 4 kept;
   - `hasAccountCredit: true` on A and B, and their credit (12 and 4) shown in Accounts;
   - the credit is **not** moved by the recovery. Apply it from Accounts (overpayment repair) and check the allocation.
   - One `auditLogs` entry `ABSENCE_LEVY_RECOVERY`.
5. Apply the same scan again (or re-scan). Expected: nothing changed, nothing new listed, no second credit.
6. Changed attendance: scan; then, as a teacher, re-mark a listed student Present; then apply. Expected: that levy is **skipped**, not removed.
7. Interrupted: start an apply with several levies and cut the network part-way. Expected: failed items are reported; re-scan and apply complete the rest; the final state equals one clean run.
8. Missing charges on the same day: students covered by a termly bill, exempt, on a zero individual rate, or with transport paused appear only in the "Not listed" summary, not as exceptions. A levy voided by absence for a student now recorded Present is listed as *restore* at its original amount.
9. Isolation: an Accountant of school B scanning D sees none of A's levies. A teacher cannot open Finance Settings, and the rules refuse their direct deletes of paid levies and their updates other than void/restore.
10. Server billing mode is unchanged for every school.

### 12.2 BILL-30: term lifecycle panel (Finance Settings, top)
1. Before closing T2: the panel shows Second Term active, its dates and the next re-opening date. With `termEndDate` in the past, it shows "ended … has not been closed".
2. Run End of Term from the panel (dry run, then close). Expected: the panel shows Third Term **active**, with the banner "Second Term … was closed … and Third Term became the active term in the same step". There is no activation button. A warning asks for the new term's closing date (the rollover clears it). T2 is listed under Closed terms as "Closed, read-only".
3. Advance bills for T3 (GH₵700 in your fixture) are still open, and the combined obligations and reconciliation are unchanged from your accepted run (GH₵10,870; difference GH₵0.00).
4. There is no reopen control anywhere in Finance Settings. An academic correction window opened from Academic Reports shows as "Academic correction window until …" on that closed term only.
5. The proposal in billing doc §21.3 is for the owner. Nothing to test.

### 12.3 BILL-31: Paystack button (test keys only)
Seed exactly the configuration in billing doc §21.4:
- `schoolSettings/{A}`: `enablePaystack: true` **and** `paystackPubKey: pk_test_…`;
- parent with role `Parent`, linked to the child;
- an unpaid, non-archived bill.

Open My Bills → child → **Ledger**. Expected: **Pay Online** on the unpaid row; none on paid or archived rows; none for a Student account. Then remove `enablePaystack` and check the button disappears. This confirms the earlier non-render was the fixture. If it still does not render with this configuration, report the exact documents, the role, and the console output: that would be a real defect. Do not complete live payments.

### 12.4 Deployment guidance
Review billing doc §21.5, which replaces §19.7. Please verify on the emulator, if you can, that the **new app works under the old (`7d185a0d`) rules**. This is a developer analysis only, and the corrected order depends on it.
