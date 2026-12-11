# Advance billing, term lifecycle, flexible service charges and parent Term Bills

Branch `fix/pre-term-billing` (from `origin/fixed-version` at `7d185a0d`). Nothing here is merged, deployed or
applied to stored records. Sections are marked **Implemented**, **Proposed** or **Owner decision**.

## 1. Classification rule (Implemented)

A bill belongs to the academic year and term it was created for (`academicYear` + `term`, mirrored in `termId`).
The due date never moves a bill between terms:

- a next-term bill due before re-opening stays a next-term bill;
- an outgoing-term bill whose due date was extended past re-opening is still an outgoing-term bill;
- dates are only *evidence* for ambiguous records (no term stamp, or raised after the term ended). Those are listed
  for review in the dry run and the close waits for an authorised acknowledgement. The close never re-stamps them.

New bills choose **This term / Next term** (`BillForTermPicker`); after the term end date the default is Next term,
with the re-opening date as due date. The school's active term does not move until the close is run.

## 2. Term lifecycle (assessment)

| Stage | Existing support | Status |
|---|---|---|
| Upcoming-term preparation | `nextTermDate` on the profile; terms subcollection keeps closed terms' dates | Existing |
| Upcoming-term billing | Bill-for picker on single, bulk, termly transport and termly canteen forms | Implemented |
| Advance payments | Payments on next-term bills stay on those bills; the close does not touch them | Implemented, tested |
| Active term | `term`, `academicYear`, `currentTermId`, `termStartDate`, `termEndDate` | Existing |
| End-of-term processing | `executeTermFinancialRollover`: frozen plan, lease, resumable, review gate, drift reconcile | Implemented, tested |
| Closed historical term | Archived bills with `closedInTermId`; unlock window + `reconcileCorrectedTerm` | Existing; correction defect fixed (`8f8732ad`) |

No schema migration is needed for the above.

## 3. Rollover pathways and deployment order

| Pathway | Code | Runs from |
|---|---|---|
| Dry run + close from the dashboard | `src/app/api/terms/rollover/route.ts` → `functions/src/financial-rollover.ts` | Vercel (bundled from source) |
| Correction-window re-lock | `term-safety-net` (scheduled) → `reconcileCorrectedTerm` | Cloud Functions (`functions/lib`, committed JS) |
| `executeTermFinancialRollover` export in `functions/index.ts` | plain function, not a trigger | not invoked |

`functions/lib/financial-rollover.js` and `term-utils.js` are rebuilt and committed; `rollover-build-parity.test.ts`
fails if source and build drift. Suggested order once the owner approves:

1. Merge to `fixed-version`; CI (`foundation-verification.yml`) green, including the emulator rules job.
2. Deploy Cloud Functions (`term-safety-net` picks up the reconcile fix). New parameters are optional, so the
   currently deployed Vercel app keeps working with the new functions and vice versa.
3. Promote the Vercel build manually; verify on `https://gam-it-service.app` with a dry run only.
4. No term close should be run between steps 2 and 3 unless the dry run has been checked.

Separate finding: `functions/lib/dashboard-aggregators.js` is behind its source (nested `studentCount`/`staff`
objects instead of dotted keys). Not changed here; rebuild it in its own reviewed change.

## 4. Historical misclassified bill: correction proposal (READ-ONLY, Proposed)

No record has been read or changed. The specific bill is not known to this branch; the steps below identify it.

**Identify.** In the closed term (`closedInTermId = <T>`), records whose `createdAt` is after that term's end date,
or whose due date is on/after re-opening, excluding carried balances and daily levies — the same test the new dry
run applies (`classifyRecordForRollover`). For each, capture: id, student, type, description, billed/paid/waiver,
`termId`, `createdAt`, `dueDate`, `rolloverId`, and the `abf_<student>_<next term>` document it fed (its
`sourceRecords` and `itemizedArrears`). Also list payments recorded on the bill and on the Arrears B/F bill.

**Confirm intent** with the owner or accounts office (which term the bill was created for) before anything else.

**Correction entries** (admin, after separate approval):

1. On the original bill only: `termId/academicYear/term` → the intended term, `isArchived: false`,
   `status` → its pre-close status (`statusBeforeRollover`), `closedInTermId: null`,
   `correctedFromTermId: <T>`, plus an audit entry. Amounts and payments are not edited.
2. Run `reconcileCorrectedTerm(<school>, <T>)`. It posts one **Credit Adjustment** (`adjustsRolloverId`) equal to
   the bill's balance in the current term, offsetting the Arrears B/F. The Arrears B/F document is never edited
   (it may already be part-paid).

**Before → after (worked example, matching the regression test):** bill 800 carried as arrears.
Before: Arrears B/F 800 open, original archived → family owes 800, shown as arrears.
After: Arrears B/F 800 + Credit Adjustment −800 + Second Term bill 800 → still owes 800, shown as current fees.
Reports: arrears falls by 800, current-term billed rises by 800; cash received unchanged; total receivable unchanged.

**Rollback:** delete the Credit Adjustment and its `payments/ADJ` entry, and restore the original bill's four fields
from the audit entry. Both steps are recorded in `auditLogs`.

**Other affected accounts:** run the identify query across every closed term; each hit gets the same review.

**Required before use:** the closed-term unlock (`term-management.ts`) un-archives bills but keeps
`closedInTermId`, so editing the term in Edit Bill during an unlock is **not enough** — the re-lock re-archives the
bill and nothing is corrected. A dedicated admin action ("Move to the term it was created for") that applies step 1
is needed. Until `8f8732ad`, `reconcileCorrectedTerm` also skipped a student whose only closed-term bill was moved
out; that is fixed and covered by a test.

### 4a. Read-only investigation procedure (improved; for owner approval)

Nothing below has been run against production. It is a procedure for the owner or an authorised administrator,
and it does not assume that the duplicate-charge defect fixed on this branch reached production.

1. **Access.** Use a read-only service account (Firestore Viewer role) or an export into an isolated project. Do not
   use the dashboard, because opening Edit Bill can trigger writes.
2. **Scope.** One school, one closed term `<T>` (the term the owner names). Queries:
   (a) `financialRecords` where `schoolId == S` and `closedInTermId == T`;
   (b) the same school's `abf_*` and `cbf_*` documents for the next term;
   (c) daily-levy ids (`canteen-*` and `transport-*`) for that term's dates.
3. **Classify each record offline** with the committed functions (`classifyRecordForRollover`, `termBillPlacement`)
   in a script that imports only pure modules and has no Firestore write client.
4. **Duplicate check.** Group daily levies by `(student, service, date)`. Group termly bills by `(student, service,
   termId)`, including the legacy spellings from `legacyTermlyServiceBillIds`. More than one non-voided record in a
   group is a suspected duplicate. List it; do not reverse it.
5. **Report.** Produce a CSV per record with id, student key (hashed), type, amounts, term fields, classification and
   reason. Totals per student must reconcile to the Arrears B/F document.
6. **Decision.** The owner reviews the report. Corrections, if any, follow §4 one account at a time. Each correction
   gets an audit entry, and rollback steps are recorded beforehand.

## 5. Canteen and transport: flexible configuration (Implemented `e0612e27`, extended since)

**Resolution order** (`functions/src/service-charging.ts`, one copy, re-exported to the dashboard by
`src/lib/service-charging.ts`; the committed `functions/lib` build is checked by `charging-build-parity.test.ts`):

1. An **approved** `serviceArrangements` record for the student, service and date:
   - `Daily` with its own rate, or with a discount percentage on the standard rate;
   - `Term` (fixed for the term);
   - `Exempt`.

   It has `effectiveFrom` and an optional `effectiveTo`. Two approved arrangements that overlap on a date are a
   conflict, and the student is not charged.
2. Otherwise the class rate (Class-Based canteen) or the route rate (transport).
3. Otherwise the school rate (Flat canteen). Class-Based pricing never falls back to the school rate.

No rate, a rate of 0, or a 100% discount means no charge. Pending, Rejected and Revoked arrangements are ignored.

**Approval.** Finance staff create Pending requests. The Director or Owner approves, rejects, ends (`effectiveTo`,
once) or revokes them. Records are never deleted, so the history stays. Firestore rules enforce the roles, the shape
and these transitions.

**Historical rates.** Bills are never repriced. Each new daily or termly bill records `rateSource`, `rateApplied`,
`baseRate`, `discountPercent` and `arrangementId`. A changed rate applies from its effective date.

**Fixed versus daily.** A daily charge is not made when a termly bill for the same service and term exists. Every
spelling of the id is checked (`fixedTermBillIdsFor`). Termly bills use the canonical id
`{service}-termly-{uid}-{termId}`, and the legacy ids are checked before creating.

**Deferred.** Monthly and other fixed periods, per the instruction.

## 6. Calendar, attendance and levy eligibility (Implemented)

| Day | Routine attendance | Daily levies |
|---|---|---|
| Normal teaching day inside the term | allowed | as configured |
| Weekend (outside `schoolWeekDays`, default Mon–Fri) | blocked | none |
| Public holiday, mid-term break, school closure | blocked | none |
| Before re-opening, after closing | blocked | none |
| Exceptional school day, vacation session | allowed, optionally only for named classes | only the services the administrator ticked |

- **Calendar** (`calendar-client.tsx`). It adds Mid-term Break, School Closure, Exceptional School Day and
  Vacation Session, with a last day (up to 120 days), class limits and service toggles. Each date is written to
  `schoolCalendarDays/{school}_{date}`. Deleting the event marks its days `Cleared` (kept for the audit trail).
  "Apply holidays" converts Holiday events entered before this change.
- **Write boundary** (`firestore.rules`):
  - Attendance create requires the same school, plus a valid academic date or an administrator's
    `eligibilityOverride` (reason of at least 5 characters, author equal to the signed-in user).
  - Updates that keep the date are allowed, so corrections to an existing register still work.
  - Daily-levy creates require a valid date, parsed from the bill id.
  - Weekday arithmetic uses epoch days.
- **Register** (`daily-attendance-sheet.tsx`, `useAcademicDay`):
  - Uses the same `academicDayStatus` decision as the rules.
  - Saving is disabled on blocked dates. Teachers are told to ask an administrator.
  - Administrators can enter a reason and save an **authorised correction**. It is recorded on each record and in
    the audit log as `STUDENT_ATTENDANCE_AUTHORISED_CORRECTION`.
- **Offline sync.** A register refused by the rules is moved to a kept-aside list on the device, with a
  notification. It is not retried for ever and not silently dropped.
- **Levies.** All three daily paths use `decideDailyServiceCharges`, with day services from the calendar record:
  - client batch and fallback;
  - server action (biometric);
  - Cloud Functions trigger and reconciliation.

  Retrospective billing (finance settings) now goes through `billMultipleStudents`, with the same decision, and
  skips days before the current term instead of stamping them with the current term.
- **Missing term dates.** The register shows a warning and the rules cannot check the term window; nothing is
  invented. Transition: before the rules are deployed, every school must have `termStartDate`/`termEndDate`
  current in School Profile. A school whose `termEndDate` is in the past will have new registers refused.
- **Unrecorded vs absent.**
  - Billing and reversal act only on recorded statuses, so an unrecorded day is never charged and never
    reversed.
  - Report cards count `studentPresentDays` from per-student records over class register days. A student missing
    from a day's register is therefore counted as not present, not as absent.
  - The attendance report counts only recorded statuses.
  - Not changed in this iteration (`JOINT_REVIEW`): showing "not recorded" separately on report cards changes a
    printed figure.
- **Enrolment dates.** Students carry only `enrollmentStatus`; there are no enrolment, transfer or withdrawal dates.
  Inactive students are never billed. Adding the dates is a schema change (`OWNER_DECISION`).

## 7. Term Bill: individual and bulk (Implemented)

- **One calculation.** `termBillForStudent` (`src/lib/term-bill-batch.ts`) is used by the individual dialog and by
  bulk generation.
  - Records are filtered to the student's identifiers and the school.
  - Daily rates come from `resolveServiceCharge`, so an individual rate, discount or exemption appears exactly as
    billing applies it.
- **Bulk** (`BulkTermBillDialog`, accounts page, finance staff only):
  - Scope: a class, selected students or the whole school (up to 1,500), for the current or next term.
  - Preview with totals, then one combined PDF (each bill starts on a new page and is numbered on its own) or a
    single student's PDF.
  - Reads are in groups of 25 students (`studentId in` 30 ids, always with `schoolId`). Nothing is written or stored.
- **Samples.** Six synthetic scenarios (daily/daily, fixed/daily, daily/fixed, fixed/fixed, exempt, individual
  rate) plus a combined file. Each bill reconciles with a ledger difference of 0. They are in the session notes
  folder `term-bill-samples/`.
- **Deferred.** Parent-portal delivery and a server-side zip of individual PDFs.

## 8. Execution pathways

| Pathway | Writes | Decision used | Idempotency |
|---|---|---|---|
| Attendance register, batch (`billMultipleStudents`) | client | shared decision | prefetch existing ids; rules stop a paid bill being reset |
| Attendance register, single/fallback (`billStudentForAttendance`) | client | shared decision | per-bill existence check |
| Retrospective billing (finance settings) | client | via `billMultipleStudents` | same |
| Biometric (`billing-server.ts`) | server action | shared decision | `create` (ALREADY_EXISTS = already billed) |
| Attendance trigger, reconciliation (Cloud Functions) | admin SDK | shared decision (`functions/lib`) | `batch.create`, per-op fallback |
| Termly forms (`createTermlyServiceBills`) | client | `planTermlyServiceBills` | canonical + legacy id check; `set` without merge |
| Manual "bill today" (accounts) | client | via `billMultipleStudents` | same |

Equivalence is shown by `daily-billing.parity.test.ts`, `charging-build-parity.test.ts` and
`daily-billing-integrity.test.ts`. The last covers concurrent runs, an interrupted run that is repeated, existing
paid bills never rewritten, and suppression by fixed-term cover, calendar and exemption.

**Deployment order (proposed, not done).**
1. Correct term dates in every school profile.
2. Merge after CI is green, including the emulator rules job.
3. Deploy the Firestore rules together with the Cloud Functions.
4. Promote Vercel manually.

The new functions read `serviceArrangements` and `schoolCalendarDays`. With no records present they behave exactly
as before, so functions-first is safe. The rules are the step that changes behaviour (refused registers on invalid
dates), so they go with an announcement to schools.

## 9. Security notes

- Fixed here: the attendance create rule had no school check.
- Pre-existing, HIGH, `JOINT_REVIEW`/`OWNER_DECISION`: the `financialRecords` read rule lets any signed-in member of
  a school, parents included, read every bill in that school. Proposal: restrict parents and students via
  `parentOwnsStudent`. This needs care because bills are keyed by several student-id forms.
- Pre-existing:
  - `canteen_headcounts` is writable by any signed-in user;
  - `schoolSettings` and `routes` are readable across schools;
  - teachers can read service-arrangement reasons.

## 10. Outstanding-work register (cumulative)

| # | Item | Class | State |
|---|---|---|---|
| 1 | Emulator run of `tests/rules/**` (17 billing/calendar tests) | VERIFICATION_REQUIRED | blocked: no Java locally |
| 2 | Running-app screenshots (desktop and mobile) of register, calendar, bulk bills | VERIFICATION_REQUIRED | blocked: emulator |
| 3 | `financialRecords` parent read scope | JOINT_REVIEW / OWNER_DECISION | proposed |
| 4 | Enrolment, transfer and withdrawal dates | OWNER_DECISION | not built (schema) |
| 5 | "Not recorded" on report cards | JOINT_REVIEW | assessed, not changed |
| 6 | `schoolWeekDays` setting in School Profile UI | CLAUDE_FIX | data-only today |
| 7 | Admin action "Move bill to the term it was created for" | OWNER_DECISION | proposed (§4) |
| 8 | Monthly and other periods; parent-portal delivery | deferred | — |
| 9 | `functions/lib/dashboard-aggregators.js` behind its source | CLAUDE_FIX | separate change |
| 10 | Client batch billing still uses `set` with merge (rules block money loss) | CLAUDE_FIX | low |

## 11. Verification record (this iteration)

| Check | Result |
|---|---|
| Full Vitest suite (`--maxWorkers=4`) | 125 files, 4,203 tests passed, exit 0 |
| Cloud Functions `tsc --noEmit` | exit 0 |
| Root TypeScript ratchet | 407 errors (baseline file says 351). This is environmental: the same count appears on an untouched base, and none of the errors is in a file changed on this branch |
| Firestore rules tests (`tests/rules/billing-calendar-arrangements.rules.test.ts`, 17) | **not executed**: no Java runtime for the emulator |
| Running-app verification (desktop and mobile) | **not executed**: needs the emulator |
| Term Bill PDFs | six scenarios plus a combined file, generated from synthetic data and viewed rendered |
