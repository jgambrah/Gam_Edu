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

## 10. Outstanding-work register (cumulative; updated at the second iteration)

| # | Item | Class | State |
|---|---|---|---|
| 1 | Emulator run of every billing rules test: `billing-calendar-arrangements` (17) and `financial-privacy` (11) | VERIFICATION_REQUIRED (Gemini) | written, not executed |
| 2 | Running-app checks on desktop and mobile (register, calendar, readiness panel, individual and bulk Term Bill, My Bills as a parent) | VERIFICATION_REQUIRED (Gemini) | not executed |
| 3 | Independent financial reconciliation of the Term Bill scenarios and the rollover | VERIFICATION_REQUIRED (Gemini) | developer values only |
| 4 | `financialRecords` parent read scope | done (`abe19350`) | needs emulator verification |
| 5 | Teachers and other non-finance staff can read every bill in their school (`isFinanceStaff()` includes `isStaff()`) | JOINT_REVIEW | kept: attendance billing runs in teachers' sessions (§13) |
| 6 | Bills filed under an admission number are not visible to parents (cannot be linked safely) | OWNER_DECISION | proposed: backfill `studentUid` on such bills (§13) |
| 7 | Enrolment, withdrawal, transfer and transport dates | OWNER_DECISION | design proposed (§14), not built |
| 8 | Report-card "not recorded" | done (`b55fadb0`, provisional note) | needs running-app check |
| 9 | `schoolWeekDays` setting in the School Profile screen | CLAUDE_FIX (low) | data-only today; Mon–Fri default |
| 10 | Admin action "Move bill to the term it was created for" | OWNER_DECISION | proposed (§4) |
| 11 | `functions/lib/dashboard-aggregators.js` behind its source | CLAUDE_FIX | separate change |
| 12 | Client batch billing still uses `set` with merge (rules block money loss) | CLAUDE_FIX (low) | open |
| 13 | Hard-coded individual administrator overrides inside `isAdmin()` (one uid, one email) | JOINT_REVIEW | pre-existing; not changed |
| 14 | `canteen_headcounts` writable by any signed-in user; `schoolSettings` and `routes` readable across schools | JOINT_REVIEW | pre-existing |
| — | Monthly or other periods; parent-portal delivery; Paystack Online Payment Centre | deferred | separate workstreams |

**Production acceptance blockers:**
- items 1–3 (Gemini verification);
- every school's term dates correct before the rules deploy, confirmed with the readiness report (§12);
- owner approval to push, merge and deploy.

## 11. Verification record (this iteration)

| Check | Result |
|---|---|
| Full Vitest suite (`--maxWorkers=4`) | 125 files, 4,203 tests passed, exit 0 |
| Cloud Functions `tsc --noEmit` | exit 0 |
| Root TypeScript ratchet | 407 errors (baseline file says 351). This is environmental: the same count appears on an untouched base, and none of the errors is in a file changed on this branch |
| Firestore rules tests (`tests/rules/billing-calendar-arrangements.rules.test.ts`, 17) | **not executed**: no Java runtime for the emulator |
| Running-app verification (desktop and mobile) | **not executed**: needs the emulator |
| Term Bill PDFs | six scenarios plus a combined file, generated from synthetic data and viewed rendered |

## 12. Second iteration (since `bbfc213e`)

| Commit | Requirement | Implemented | Developer-tested | Unexecuted / needs Gemini |
|---|---|---|---|---|
| `abe19350` | A. Parent financial privacy | rules for bills, receipts (sub-collection and collection group), waiver requests; linked-parent read of approved arrangements; My Bills reads alternate ids one by one; dashboard waiver query only for finance | typecheck | `tests/rules/financial-privacy.rules.test.ts` (11) |
| `b55fadb0` | B. Attendance reporting policy | `src/lib/attendance-summary.ts`; report cards store rate, completeness and provisional status (`attendancePolicy: 'recorded-v1'`); provisional note printed | 7 unit tests | running-app check of generated cards |
| `d537914f` | C. Calendar readiness | `src/lib/calendar-readiness.ts`, admin panel (calendar page; attendance page when blocking), read-only `scripts/calendar-readiness-report.ts` | 6 unit tests | emulator run of the script on synthetic data |
| `77feaf23`, `c2d2664b` | D. Term Bill refinements | School Profile payment instructions, accounts contact and notes; balance as-at date; prominent payable or credit box; section D separates charges so far (in C) from future rates (not in C); per-service status (daily, fixed for the term, exempt, not used, no rate, under review, individual rate not confirmed) | 22 Term Bill tests; six sample PDFs regenerated, ledger difference 0, viewed rendered | print and share on a phone |
| (this document) | E. Lifecycle dates | design proposal (§14) | — | owner decision |

**Attendance definitions (B).**
- Present and Late count as presence. Absent counts as absence. Excused is counted separately.
- An unrecorded school day is not an absence.
- Non-school days and future days are excluded, using the same calendar decision as the register and the rules.
- Recorded attendance rate = presence ÷ recorded days, where recorded days include excused.
- Completeness = recorded days ÷ expected school days so far.
- A card is provisional when completeness is below 100%.
- Issued cards are not recomputed. Cards without `attendancePolicy` print exactly as before.
- The attendance report page counts recorded statuses only, which is consistent with this policy.
- End-of-term reporting reads the stored report-card fields.

**Calendar rollout (C).** The controls are unchanged. Safe order:
1. Release the dashboard, so the readiness panel is visible.
2. Ask schools to fix their dates.
3. Run the readiness report (read-only; owner approval needed for production).
4. Deploy the rules only when no school is `blocking` that is actually in session.

`term-ended` is blocking by design: when a school is on vacation, refusing registers is correct.

**Term Bill (D).**
- Future daily levies remain outside the amount payable. Daily charges already made stay in it ("charged so far").
- When individual arrangements cannot be read, no daily rate is printed: the standard rate is never substituted.
- Logo, brand colours, payment instructions, notes and the accounts contact come from School Profile.
- Viewing, printing, downloading or sharing a bill writes nothing.

## 13. Financial access: who can read what

> **Superseded by §19.1** (BILL-16 implemented). The table below is the state before this iteration.

School membership comes from the user's profile `schoolId`. Financial authorisation is a separate question, answered by role:

| Data | Read by | Notes |
|---|---|---|
| Bills (`financialRecords`) | super admin; staff of the same school (`isFinanceStaff()`: administrators, finance roles **and any staff role**, e.g. teachers, cooks, drivers); the student (own bills); a parent linked to the bill's `studentId` | Linkage: `parents/{uid}` id arrays, `users/{uid}` id arrays, or `students/{id}.parentId/parentUid/guardianId`. No link, or no `studentId`, means no parent access. |
| Receipts (`financialRecords/*/payments`, collection group) | same as bills, using the receipt's (or its bill's) `studentId` | The school-wide receipt feed is staff only. |
| Waiver requests | same as bills, within the school | Previously readable by any signed-in user of any school. |
| Individual rates (`serviceArrangements`) | finance roles, administrators, teachers, Director/Owner (approvers) of the school; a linked parent or the student for **Approved** records only | Pending, rejected and revoked records are staff only. |
| Writes | unchanged: finance staff create bills; receipts and waivers follow their existing rules; arrangements are approved by the Director or Owner | |

**Excessive permissions, for review (not changed here):**
- Every staff role can read every bill in its school. This is needed today because attendance billing runs in teachers' sessions; narrowing it requires moving that billing server-side.
- Teachers can read arrangement reasons.
- Hard-coded individual administrator overrides exist in `isAdmin()`.

**Query pathways:**
- My Bills: `studentId ==` the child's uid, plus one query per alternate id.
- Term Bill dialog: the student's bills as loaded by the page, plus `serviceArrangements` by `studentId ==` each id with `status == Approved`.
- Bulk Term Bills: staff only; `studentId in` groups of 30, always with `schoolId`.

## 14. Proposal: student lifecycle dates (design only; not implemented)

**Goal.** Know from which day a student is expected at school, in which class, and on which bus route, without
inventing past dates.

**New optional fields and records (backward-compatible).**
- On `students/{id}`:
  - `enrolledOn` (yyyy-MM-dd): first school day;
  - `withdrawnOn`: last day, when `enrollmentStatus` becomes Withdrawn or Transferred out;
  - `lifecycleSource`: `recorded` | `migrated-unknown`.
- `studentClassHistory/{id}` (one record per change): `schoolId`, `studentId`, `classId`, `fromDate`, `toDate|null`, `reason` (Admission, Promotion, Transfer, Correction), `recordedBy`, `recordedAt`. The current class stays on the student document as today.
- `transportAssignments/{id}`: `schoolId`, `studentId`, `routeId`, `stopId`, `fromDate`, `toDate|null`, `recordedBy`. Route stop arrays stay as they are and are kept in step.

**No invented history.** Existing students get no dates (`lifecycleSource: 'migrated-unknown'`), and every check
treats a missing date as "no limit", which is today's behaviour. Dates are recorded from the day the feature is
used: admission sets `enrolledOn`, withdrawal sets `withdrawnOn`, and promotion or transfer closes one history
record and opens the next. An administrator may enter a known past date with a reason; it is audited.

**Effects.**
- **Attendance:**
  - The register lists a student only between `enrolledOn` and `withdrawnOn`.
  - The rules can additionally refuse a record outside that window (optional and later; it needs a student read per record).
  - `summariseAttendance` already accepts `enrolledFrom` and `enrolledTo`.
- **Charging:**
  - Daily levies use the same window.
  - Termly bills for a student who joins mid-term remain a manual decision. Pro-rating is not proposed.
  - Transport daily charges use the route assignment effective on the day, instead of the current route.
- **Reporting:** report cards and attendance use the class in force on each date (from the history). Issued cards are unchanged.

**Migration.**
- Fields only: no change to existing documents is needed.
- The history collections start empty and fill as changes happen.
- New rules are needed for the two collections: admin write, school read.
- Cost: one extra read per student where the date checks are used.

**Decision needed:** owner approval before implementation.

**Developer checks at the final candidate:**
- 15 targeted test files: 143 tests passed.
- Root TypeScript: 407, unchanged; none in changed files.
- No Cloud Functions source changed, so there was no lib rebuild.
- Not run: rules tests (17 + 11 + 3), the running app, and the full suite. These are assigned to Gemini; see `docs/billing/GEMINI-VERIFICATION-HANDOVER.md`.

## 15. Third iteration: corrective (baseline `872fd5a5`)

Gemini's emulator run at `872fd5a5` found 7 failures in 2 suites (1,152 passed). No failure log was handed
over and no emulator was available here, so the causes below come from analysing the rules and tests. Gemini
confirms them by re-running.

| ID | Commit | Correction |
|---|---|---|
| BILL-23 | `87a49685` | **Linked parents could be refused because the request went over Firestore's per-request lookup limit.** For a parent or a student, the old order ran every staff check first (`isAdmin`, the finance-role list, `isStaff`), and each check repeated the identity lookups. `parentOwnsStudent` also fetched the parent record up to seven times. Now: each linkage source is read once; the student's and linked parent's path runs before the staff checks (bills, receipts, waivers, approved arrangements); `isFinanceStaff()` checks `isStaff()` first; receipts read their bill once. The same sources, fields and alternatives apply, so nobody gains access. Both linkage methods (parent record, student record) and the user-profile list are tested. |
| BILL-24 | `130dbabe` | The arrangements test still expected a linked parent to be refused, which predates the approved policy in `abe19350`. Positive case: linked parent, approved arrangement. Negative cases: linked parent with a pending arrangement, unlinked parent, parent listing the whole school. |
| BILL-22 | `d1539d8d` | **Attendance updates and deletes had no school check, and sub-documents accepted writes from any staff member of any school.** Now: updates need the record's own school and cannot change it; a change of date **or class** is checked like a new record; deletes need the record's own school; attendance sub-documents accept no client writes. The app and Cloud Functions use none (checked: the only attendance writes are `attendance/att-…` and the aggregated `attendance/{school}_{class}_{date}`, plus Admin SDK triggers). Unchanged: create rules (school, calendar, administrator override with reason), correcting an existing record on its own day, offline replay (re-checked as creates) and attendance billing. |

The changes are compatible with existing data. Legacy attendance records without `schoolId` keep the existing
`docInMySchool` treatment, which counts a missing school as the writer's own, as bills already do.

**BILL-18.** No change was needed. The readiness script and panel are untouched. Calendar enforcement on
creation is unchanged and now also applies to class moves. Advance billing (termly and next-term bills) is not
calendar-checked, as before.

**Rules fingerprints at the successor** (SHA-256 of the committed LF content; both files identical):
`cf2536bafb915734faf49b89f2f5d7cc80d0d92584d877290c7770603882dd2a`. A Windows checkout with `core.autocrlf=true` gives a different value for the same content.

**Rules test inventory:** 32 emulator tests (Gemini counted 30 before; 2 tests added, and assertions added to existing tests).

## 16. BILL-16: staff financial confidentiality (assessment; proposal for approval, not implemented)

**Actual permissions today** (bills, receipts, waiver requests, approved arrangements):
- `isFinanceStaff()` includes `isStaff()`. That is any staff role or any `staff/{uid}` record: teachers, librarians, cooks, cleaners, drivers, security, nurses, secretaries, HR.
- So every staff member can read **all** bills, receipts and waiver requests of their school. They can also create bills, and update them within the money-safety rules.

**What each role actually needs:**

| Role | Operational need | Today |
|---|---|---|
| Teachers taking the register | Read the deterministic daily-levy ids (`canteen-/transport-{uid}-{date}`); check whether the termly canteen or transport bill exists (`documentId in` chunks in `src/lib/billing.ts` lines 62 and 443); create daily levies; delete an **unpaid** daily levy when a student is re-marked absent; read Approved arrangements (rates). | All of that, plus every tuition bill, receipt and waiver |
| Teachers (gradebook) | The fee-history panel in `gradebook2-manager.tsx` reads every bill of the class. It is a convenience, not an operational need. | Allowed |
| Librarians | Create library-fine bills | Allowed (plus read everything) |
| Finance roles, administrators, Director | Everything finance | Allowed |
| Other staff (cook, driver, cleaner, security, nurse, secretary, HR…) | None | Read everything |

**Existing server-side capability.** `onAttendanceWrittenBill`, plus three reconciliation schedules in `functions/src/daily-billing.ts`.
- They create daily levies with the Admin SDK, per school, in `serverDailyBillingMode` off, dry-run or live.
- v1 deliberately does **no server deletes**: absence reversal stays on the client.
- So the server can already create levies. Reversal still needs the teacher's session.

**Minimum safe remediation (Option A, narrow, backward-compatible; about 1 day of development plus Gemini re-verification):**
1. Rules: a staff member who is not a finance role or administrator may read only canteen and transport bills, daily or termly (by `type`), plus lookups of bills that do not exist. Receipts and waiver requests become finance roles and administrators only (plus the linked parent and the student). Bill creation by non-finance staff is limited to daily levies and library fines. The existing unpaid-daily-levy delete stays.
2. `src/lib/billing.ts`: replace the two `documentId in` termly-bill queries with per-id `getDoc`. A query cannot prove the `type` condition; the read count is unchanged.
3. Gradebook fee history: show it only to finance roles and administrators.
4. Tests: a rules matrix by role, plus the existing billing parity and integrity suites.

Compatibility: attendance billing, absence reversal, offline replay and server billing are unchanged. Teachers lose visibility of tuition and receipts, which is the intent.

**Option B (later; 2–4 days plus rollout):** move absence reversal server-side, switch `serverDailyBillingMode` to live per school, and remove client bill access for teachers entirely. Not proposed before vacation.

**Interim safeguard until A is approved:** give staff accounts only to people who need the dashboard, and review staff roles per school.

## 17. BILL-17: bills filed under an admission or student number (assessment; proposal for approval, not implemented)

**Affected pathways:**
- **My Bills (parent and student):** the primary query is `studentId ==` the child's uid. The alternates (doc id, the `studentId` school number, `admissionNo`, `admissionNumber`) are queried one by one. The rules refuse the admission-number and school-number keys (no linkage can be proven), and the page drops refused queries **silently**. The total, and the parent Term Bill's previous balance, can therefore be **understated**.
- **Student debt lock-out** (`dashboard/layout.tsx`): uses the uid only, so it is understated the same way.
- **Staff views:** unaffected.

**Do new records still use legacy identifiers?** The automated paths all write `student.uid`: `billing.ts`, `billing-server.ts`, `termly-service-billing.ts`, `functions/src/daily-billing.ts`, and migration-created bills. Legacy keys come from older imports and manual entries; the accounts page copies an existing record's `studentId`. New legacy-keyed bills arise only from copies of old ones.

**Options:**
1. **Recommended short term (no data change, no rule widening):** a server action using the existing Admin SDK pattern in `src/app/actions`.
   - It verifies on the server that the caller is a linked parent (the same three linkage sources) or the student.
   - It resolves the child's legacy identifiers from `students/{id}` within the same school.
   - It refuses if an identifier matches more than one student in that school.
   - It returns those bills (or their totals) to My Bills and the Term Bill.
   - Scope: about 1 day plus tests.
2. **Long term:** stamp a canonical `studentUid` on legacy bills (a backfill, needing owner approval and a dry run), then let the rules check `studentUid`.
3. **Identification:** a read-only report script, like `calendar-readiness-report.ts`. For each school it lists bills whose `studentId` matches no student doc id or uid, maps them uniquely through `studentId`/`admissionNumber`, and outputs counts and totals only. Run it on the emulator, or in production only with approval.

**Parent-facing treatment of unresolved balances:** never hide them silently. When the server cannot match a bill uniquely, show: "Some earlier records are being confirmed by the accounts office; please contact them for your full balance." Never show another child's records.

**Financial and privacy implications:**
- Payment allocation is unaffected: receipts sit under their bill.
- Admission numbers can repeat across schools, so every lookup is scoped by `schoolId`.
- Duplicates within a school are refused, never guessed.
- No production backfill without approval.

## 18. Billing defect register (current)

| ID | Item | Status |
|---|---|---|
| BILL-16 | Staff financial confidentiality | Implemented, Option A interim (§19.1); emulator verification pending; permanent fix = server-side charging (§19.8) |
| BILL-17 | Financial identity resolution across ten pathways | Implemented (§19.2); fixtures reconcile (1,292/1,304; 10,158/10,170); verification pending |
| BILL-18 | Calendar readiness and safe rollout | Unchanged and preserved; enforcement extended to class moves (BILL-22) |
| BILL-19 | Rules compilation | CLOSED (Gemini) |
| BILL-20 | Running-app verification | Gemini preparing the isolated environment |
| BILL-21 | Rules mirror consistency | CLOSED (Gemini); mirror kept identical |
| BILL-22 | Attendance school isolation | Corrected (`d1539d8d`); emulator verification pending |
| BILL-23 | Linked-parent rules evaluation | Corrected (`87a49685`); emulator verification pending |
| BILL-24 | Outdated arrangements test | Corrected (`130dbabe`); emulator verification pending |
| BILL-25 | Expression limits on denied attendance operations | Narrow reduction (§19.5); keep monitoring |
| BILL-26 | Parent linkage via the student record | Implemented (§19.3); verification pending |
| BILL-27 | Legacy attendance without schoolId | Implemented (§19.4); ownership from student/class, else super admin only; verification pending |
| BILL-28 | Evaluation limits on legitimate teacher charging (4 emulator failures) | Corrected (§20.1): teacher check first, same permissions; emulator re-verification pending |
| BILL-29 | Non-teacher attendance charging continuity | Corrected (§20.2): attendance writers = charging roles; offline registers charged; reconciliation via shared decision; honest pending messages; verification pending |
| BILL-29 (final) | Stale daily levies after failed absence corrections | Corrected (§21.1, `fd20ab30`): finance-controlled absence recovery in the Missing Bill Detector; verification pending |
| BILL-30 | Term lifecycle management not reachable from finance | Assessed (§21.2); read-only lifecycle panel (`577a8557`); financial reopening not built (proposal §21.3, owner decision) |
| BILL-31 | Parent Paystack button not rendered in the synthetic portal | Diagnosed (§21.4): fixture configuration, no regression; no production change; re-verification with the documented fixture |

## 19. Final substantive iteration (baseline `1dd93345`): role-scoped access, identity resolution, parent linkage, legacy attendance

### 19.1 BILL-16: role-access matrix (as implemented, Option A, interim)

The rules (`firestore.rules`, mirrored byte-for-byte in `src/firestore.rules`) are the control; the app only stops running queries the rules would refuse. Finance access is `isFinanceRole()`: the administrator roles (`isAdminRole`: Director, Administrator, Principal, Headmaster/Headmistress, Head Teacher, Registrar, Admissions, Owner, Deputy Head, Vice Principal) and Accountant, Finance, Bursar, Cashier, Accounts Officer, Finance Officer. `isFinanceStaff()` itself is not changed (it has 37 other uses); the financial collections no longer use it.

| Role | Bills (`financialRecords`) | Receipts | Waiver requests | Individual rates | Payment vouchers |
|---|---|---|---|---|---|
| Finance roles and administrators (same school) | read, list, create, update, delete (existing integrity rules unchanged) | read, create, update | read; create (finance); approve (Director) | read; create/approve as before | read, write |
| Teachers and other academic roles (`isAcademicStaff`) | **service bills only**: `get` by id of `Canteen/Transport Fee (Daily)` and `Canteen/Transport Fee (Termly)`; create a daily levy (calendar-checked, nothing paid or waived); void/restore a daily levy (only the void/restore fields); delete an unpaid daily levy. No lists; no tuition, ICT, arrears or other bills. | none | none | read (attendance charging needs the approved rate) | none |
| Librarian | create an `Library Overdue Fine` bill (no `type`, nothing paid or waived, own school); nothing else | none | none | none | none |
| Cook, transport staff/driver, cleaner, security, nurse, secretary, receptionist, HR and any other staff role | none | none | none | none | none |
| Parent linked to the student (any of the three linkages) | the child's bills | the child's receipts | the child's requests | the child's **Approved** arrangements | none |
| Student | own bills | own receipts | own requests | own **Approved** arrangements | none |
| Staff of another school | none | none | none | none | none |

Knowing a bill's id is not entitlement: a `get` of an existing non-service bill is refused to everyone but finance roles and the child's family; a `get` of a service bill is refused to non-academic staff and to other schools. A `get` of an id that does not exist yet stays allowed (attendance charging checks before creating).

App changes: the gradebook Fee History tab, its query and the "Owes / Fees Paid" badge are shown only to finance roles (`src/lib/finance-access.ts`, which mirrors `isFinanceRole()`); the SMS page loads unpaid bills only for finance roles (fee-reminder audiences are empty for other staff); attendance charging reads service bills through `serviceBillsByIds` (`src/lib/billing.ts`): one `documentId() in` query per 30 ids where the caller may list, otherwise one `get` per id (teachers). Reversal logs and payment vouchers: finance roles only.

Limitations of the interim fix:
- Teachers can still read the service bills (canteen/transport amounts) of the students of their school, by id. Reading them by id needs the student's uid and the date. They cannot list them.
- A non-academic register-taker (e.g. a secretary who takes a register) can still save attendance, but the client charging in that session is refused. The day's levies then come from the server reconciliation (`serverDailyBillingMode`) or from a teacher/finance re-run.
- For teachers, the fixed-term check makes one read per candidate id (up to 14 per student for legacy termly ids) instead of one query per 30 ids. This costs more reads per register but is still small.
- `isAcademicStaff()` includes administrator roles, which already have finance access.

The smallest safe alternative, and the permanent fix (post-vacation roadmap), is server-side charging. The attendance write (already observed by `onAttendanceWrittenBill`) becomes the only input; bills are created, voided and restored by the server. Teachers then need no bill access at all, and the service-bill exception above is removed.

### 19.2 BILL-17: financial identity resolution policy

One resolver (`functions/src/student-identity.ts`, re-exported as `src/lib/student-identity.ts`) decides which student a record belongs to:

1. **School scope.** Only students and records of the same school are considered; a record of another school is `other-school` and never attributed.
2. **Canonical identifiers first.** The record's `studentUid`, `studentId` and `uid` are matched against each student's uid and document id. One owner → resolved (canonical). Two different owners named on one record → ambiguous.
3. **Legacy identifiers, verified.** Only when no canonical identifier matches, the record's `studentId`, `admissionNumber` and `admissionNo` are matched against the students' `studentId`, `admissionNumber` and `admissionNo`. A number carried by exactly one student of the school → resolved (legacy). A number carried by two or more → ambiguous.
4. **Unmatched** records (no student of the school carries the identifier) are listed, not attributed.

Every record is attributed to at most one student, once (records are de-duplicated by id). Ambiguous and unmatched records are **never silently attributed and never silently dropped**. They appear in the staff Accounts banner ("unattributed records", `data-testid="unattributed-records"`) and in the rollover plan (`plan.identity`). A student whose numbers they carry has their balance marked **not final**: the Term Bill and preview notice, the ledger note, and the parent My Bills banner. The parent sees only the notice, never the other record's amount.

Pathways:

| # | Pathway | Implementation |
|---|---|---|
| 1 | Staff Accounts (debtors, advisories, index, class performance, letters, ledger) | `identityIndex` of all students; owner-based grouping; ledger via `ownRecords`/`unresolvedFor`; banner of unattributed records |
| 2 | Individual Term Bill | `TermBillDialog` gets the ledger's attributed records and the `incomplete` notice |
| 3 | Bulk Term Bills | `ctx.identity` from all students of the school (withdrawn included) |
| 4 | Parent My Bills | server action `getLinkedFinanceAction` (ID token verified): verified legacy records merged by id; banner when incomplete |
| 5 | Parent Term Bill | My Bills passes the verified records and `incomplete` |
| 6 | Receipts | receipts of legacy-numbered bills are returned by the server action (the client cannot read them); canonical ones are read as before |
| 7 | Payment allocation | the surplus goes only to bills under `verifiedFinancialKeys` (a shared number is excluded); an unidentifiable bill's surplus is not allocated to other bills |
| 8 | Student debt restriction | the uid total plus the verified legacy bills from the server action, each bill counted once |
| 9 | Advance billing (held credit after billing) | `verifiedFinancialKeys`, client and server |
| 10 | Term closure and rollover | `computePlan` groups by resolved owner; ambiguous/unmatched balances carry on their own line as before and are listed in `plan.identity` |

Amounts and the ledger are unchanged. Nothing is rewritten, re-filed or migrated.

Reconciliation fixture (synthetic, `src/lib/student-identity.test.ts`). S1 canonical balance GH₵1,292, and GH₵1,304 with the GH₵12 legacy admission-number obligation. Six students: canonical GH₵10,158, complete GH₵10,170. The individual Term Bill, bulk total, attribution and rollover all agree, and a record passed twice is counted once.

### 19.3 BILL-26: parent linkage

My Bills and the parent dashboard discover children from all approved linkages. These are the same three the rules accept:
- the parent's own record (`parents/{uid}` id lists);
- the user profile (`users/{uid}` id lists);
- the student's record (`students/{id}.parentId | parentUid | guardianId == uid`).

Discovery runs on the server (`src/lib/parent-finance-server.ts`), within the caller's school only. A child found through several linkages is listed once. Nothing is written, so no duplicate relationship records are created. Unknown ids, other schools' students and two students sharing one uid are skipped. A caller who is neither a parent nor a student is refused. Paystack in the parent portal is unchanged.

### 19.4 BILL-27: legacy attendance ownership

An attendance record without `schoolId` is no longer treated as belonging to the requester's school. `attendanceOwnedByMySchool()` decides ownership in this order:
1. the record's `schoolId`;
2. otherwise its student's record (`students/{studentId}.schoolId`);
3. otherwise its class's record (`classes/{classId}.schoolId`).

If none of these establishes ownership, only the super administrator may update or delete the record; an administrator role alone is not enough. A legacy record may be given its verified school (`schoolId` set to the owner's school) in a correction, but never another. Corrections and offline sync of owned records are unchanged. Reads were already school-scoped (a record without `schoolId` is readable only by its student and the super administrator). No historical record is modified.

**Resolution pathway:** run the read-only assessment (19.6) to find unowned records, then have the super administrator correct or attach them after owner approval.

### 19.5 BILL-25: expression complexity

The attendance create/update/delete rules evaluated `isTeacher() || isStaff() || isAdmin()`, and `isStaff()` is already part of `isTeacher()`. On a denied request every alternative is evaluated, so `isStaff()` ran twice. It is now `isTeacher() || isAdmin()`: the same people are allowed, with fewer expressions per denial. The financial rules use `isFinanceRole()` (role-list only) instead of `isFinanceStaff()` (staff-document lookups too), which also reduces work. No other change was narrow enough to be semantics-preserving. Keep monitoring the emulator for limit errors (Gemini).

### 19.6 Read-only assessment

`scripts/legacy-record-assessment.ts` (logic in `src/lib/legacy-record-assessment.ts`, unit-tested) reports counts and totals only:
- **Bills per school:** canonical, legacy-unique, ambiguous and unmatched, each with a count and outstanding total, plus the number of students affected.
- **Attendance:** records with `schoolId`; legacy records owned via the student or via the class; conflicting; unowned; and per owning school.

It refuses to run without `FIRESTORE_EMULATOR_HOST` unless `--owner-approved-production` is given. It was **not** run against production.

### 19.7 Deployment implications

> **Superseded by §21.5** (final operational iteration). "Deploy the rules and the app in the same release" could
> break the older app's teacher charging; §21.5 gives the corrected order.

- **Rules and app together.** Deploy the rules and the app in the same release. Older app builds still use the `documentId() in` service-bill query from teachers' sessions; once the rules are live it is refused, which would stop their client charging until the new build is loaded. The server reconciliation covers the gap.
- **Server action.** The parent server action needs the Admin SDK credentials already used by other server actions (`FIREBASE_CLIENT_EMAIL`/`FIREBASE_PRIVATE_KEY`). Without them parents still see their uid-keyed bills, with the "not final" banner.
- **Cloud Functions.** `functions/lib/financial-rollover.js` and the new `functions/lib/student-identity.js` change. The rollover plan gains `identity` (optional, non-blocking); deploy the functions for the server rollover to use it.
- **Before deploying the rules,** run the assessment on a synthetic copy and, with owner approval, on production. Unowned legacy attendance records become super-admin-only.

### 19.8 Post-vacation roadmap (server-side)

1. Server-side attendance charging (create, void and restore levies on the attendance trigger), then remove the teacher service-bill exception.
2. Re-file legacy-numbered bills under canonical ids, after owner approval and with an audit trail. Ambiguous ones are resolved by finance staff.
3. Attach verified `schoolId` to legacy attendance records, after owner approval.
4. Move the remaining client-side financial aggregation (dashboard totals) to server summaries.

## 20. Surgical correction (baseline `2932d09a`): BILL-28 and BILL-29

### 20.1 BILL-28: evaluation limits on legitimate teacher charging (corrected)

**Cause.** BILL-16 placed `isFinanceRole()` before the academic check in every attendance-charging rule:
- service-bill `get`;
- daily-levy `create`;
- void/restore `update`;
- unpaid `delete`;
- approved-arrangement reads.

A teacher evaluates that check in full (the admin and super-admin checks plus two role look-ups) and fails it before reaching their own branch. That added the work to every document of a 70-levy batch and to each single operation. Before BILL-16, a teacher was admitted by `isStaff()` after one staff-document check.

**Fix.** A new `isAcademicByRole()` (`isSignedIn() && isAcademicRole(getUserRole())`) is evaluated **first** in those five places; `isFinanceRole()` runs only when it fails. A teacher's evaluation is now about as cheap as before BILL-16.

The permissions are identical. `isAcademicByRole()` differs from `isAcademicStaff()` only for the super administrator, who is allowed by `isFinanceRole()` (or `canReadBill()`) in each of these rules. No branch was added and no condition removed. The calendar, integrity, tenant and parent checks are untouched, and both rules files are identical.

**Evidence available to the developer.** Gemini's exact failure log was not available in the shared notes or on the remote. The correction is derived from the difference between `1dd93345` (where these operations passed) and `2932d09a`. Gemini must confirm on the emulator that the four failures are cleared (handover §11).

**Cost.** No new document lookups and no new reads or writes. Fewer expressions per teacher operation.

### 20.2 BILL-29: non-teacher attendance charging continuity (assessment and disposition)

| Question | Finding (at `2932d09a`) | After this correction |
|---|---|---|
| 1. Who may take attendance | **App:** the register page admits Teacher, Administrator, Director, Admin and Accountant; the teacher dashboard admits Teacher. **Rules:** any staff role (`isTeacher()` includes `isStaff()`): cooks, drivers, librarians, nurses, secretaries and others. | **Rules** now admit academic staff and finance roles only (`isAcademicByRole() \|\| isFinanceRole()`). These are the same people who may record levies, a superset of the app's register roles. |
| 2. How levies are recorded per role | Teachers/academic staff: client charging (service-bill exception). Administrators/Accountant: client charging (finance). Other staff: attendance saved, charging refused. **Offline registers (every role): never charged when replayed.** | Every role that can save a register can charge it. Offline registers are charged when replayed (`chargeSavedRegister`, same decision as the register page). |
| 3. Are all eligible charges eventually recorded? | Only where server billing is `live`, or when finance ran the Missing Bill Detector. That tool billed a raw rate, ignoring approved individual rates, fixed-term cover and pauses, and it silently skipped students whose document id is not their uid. | Online and offline registers are charged by the taker's device. Anything left (device failure) is recorded by finance with the Missing Bill Detector, which now uses the shared decision and finds every student. In `live` schools the server also completes it. |
| 4. How pending charging is communicated | The register page said billing "is being completed automatically in the background" even where server billing is off. | The register page and the offline sync say plainly that charges could not be recorded from this device and are completed by automatic billing where it is on, otherwise by the accounts office (Missing Bill Detector). |
| 5. Attendance corrections and unpaid levies | Client only (`reverseDailyBillsForAbsence`, run by the register page). The server (v1) never deletes and counts `wouldDelete` only. Offline corrections were not applied. | Same client correction, also on offline replay. A teacher's absence correction on an already **paid** levy voids it and keeps the money as credit. The credit can no longer be moved onto other bills from a teacher's session (BILL-16), so the student is flagged `hasAccountCredit` and finance applies it (Bulk Daily Receipts / Accounts). |
| 6. Repeated reconciliation and duplicates | Deterministic bill ids (`canteen-{uid}-{date}`, `transport-{uid}-{date}`). Existing bills are never overwritten, a voided one is restored, and server and client share the ids. | Unchanged. Every new path goes through `billMultipleStudents`, so a register charged twice, or by device then server then finance, produces one bill per service and day. |
| 7. Server mode `off` / `dry-run` / `live` | `off`: no server charging. `dry-run`: logs only. `live`: the trigger (20 s after the save) and three daily reconciliations create missing levies; no deletes. | Unchanged; **no school's mode is changed**. With the client paths above, `off` and `dry-run` schools no longer depend on the server for registers saved in the app. |
| 8. Safe interim workflow without wider staff access | — | Yes, as implemented. No staff role gained financial access. Non-academic staff lost the ability to write student attendance, which the app never offered them. |

**Disposition:** implemented as a small, backward-compatible correction (BILL-29). It reuses the existing, tested charging code and adds no new charging logic.

**Limitations that remain:**
- If charging fails on the device (network, a rules refusal) in an `off` or `dry-run` school, it needs finance to run the Missing Bill Detector for that date. Nothing is lost, but it is not automatic.
- The Missing Bill Detector does not apply absence corrections. It lists students marked present with no levy. Students covered for the term, or on a zero individual rate, are listed but correctly not charged, so they reappear on a re-scan. These are false positives, not charges.
- A teacher's absence correction of a **paid** levy leaves the credit for finance to apply (flag set).
- Charging an offline register adds one students-of-the-class query per replayed register. Its levy reads are those of an online save.
- **Owner decision:** non-academic staff can no longer write student attendance in the rules. If any school relies on, for example, a secretary taking registers through the API, give that person an academic role or record the register as an administrator.

### 20.3 Deployment dependencies added

None beyond §19.7. The rules and app must still be deployed together. The narrower attendance writers take effect with the rules, and the app's register page already matched them.

## 21. Final operational corrective iteration (baseline `9eed6358`): BILL-29 absence recovery, BILL-30, BILL-31, deployment

Accepted and not reopened: advance billing via the UI; individual, class and school-wide Term Bills; PDF, print and
share; no writes during Term Bill generation; financial close and rollover; preservation of incoming-term advance
bills; reconciliation with zero difference; Paystack webhook posting and idempotency; finance application of held
credit; mobile layout. The shared identity resolver, Term Bill calculations, payment allocation and rollover logic
are unchanged. No Firestore rules change in this iteration, so the rules fingerprint is the one at `9eed6358`.

### 21.1 BILL-29: finance-controlled absence recovery (`fd20ab30`)

**Gap.** The Missing Bill Detector found students recorded Present/Late with no levy. It did not find the opposite:
a daily levy still standing for a student recorded Absent/Excused because the absence correction never ran or
failed (offline device, rules refusal, a crash). In `off` and `dry-run` server modes nothing else corrects it, and
the server never deletes in any mode.

**What was added** (Finance Settings → Billing Reconciliation → Missing Bill Detector, a separate section
"Absence corrections not applied"):

| # | Requirement | How |
|---|---|---|
| 1 | Identify applicable levies of students explicitly recorded absent | Attendance for the date is deduplicated to one status per student (`deduplicateAttendanceForDate`, as the reports do). Only `Absent` and `Excused` count, which are the statuses the register's own correction acts on. For each such student only the two deterministic ids `canteen-{uid}-{date}` and `transport-{uid}-{date}` are read. |
| 2 | Shared decisions | Missing charges: `dailyDecisionFor` → `decideDailyServiceCharges` (register, offline replay and server use the same decision). Reversal: `absenceReversalFor`, now the single decision behind `reverseDailyBillsForAbsence` as well. Its behaviour is unchanged; the extraction is mechanical. |
| 3 | School, student, date, service and period boundaries | A levy is eligible only if its `schoolId` is the school's, its `type` is the daily type of that service, its `studentId` is the student's uid, it is not archived or `closedInTermId`, and its `termId` (when present) is the current term. Otherwise it is listed as *unresolved* and not changed. The date and service are fixed by the id. |
| 4 | Missing attendance is never absence | A student with no record that day is never considered. If the record is removed between preview and apply, the levy is *skipped*. |
| 5 | No fixed-term or unrelated charges | Only the two daily-levy ids are ever read or written. Termly bills, tuition and all other charges are out of reach. |
| 6 | Preview before authorised action | A table of eligible levies with billed and paid amounts and the intended correction, plus a list of unresolved ones. "Apply corrections" is enabled only after the reviewer ticks "I have reviewed these levies". The page is limited to Administrator, Director and Accountant, and the Firestore rules allow these writes to finance roles only. |
| 7 | Unpaid levies reversed by the established pathway | Deleted, exactly as the register's correction does (rules: `isUnpaidDailyBill`). |
| 8 | Paid levies: payment kept, credit recognised | Voided (billed 0, `originalBilledAmount` kept, waiver cleared and kept in `originalWaiverAmount`, `voided`, `voidReason`). `amountPaid` is never touched, so the payment and its receipt stay. The surplus on the voided levy is the student's credit. A waiver-only levy is voided with no credit. |
| 9 | Finance-controlled application of held credit | The recovery does **not** move the credit. It sets the existing `hasAccountCredit` marker; finance applies it from Accounts (overpayment repair) or Bulk Daily Receipts, as before. |
| 10 | No duplicate corrections or credits | Each levy is re-read in a Firestore transaction. Voided means *already corrected*; missing means *already removed*. No credit document is created (the credit is the payment kept on the levy), so nothing can be credited twice. |
| 11 | Revalidation before applying | Attendance is re-read immediately before applying. Each levy is compared with its preview fingerprint (amounts, payment, waiver, void/archive, term, school, student, type) inside the transaction. Any difference means *skipped, scan again*. |
| 12 | Clear results | Each levy reports `applied`, `already-corrected`, `skipped`, `unresolved` or `failed`, with a reason. Totals cover amount removed and credit held. One `auditLogs` entry (`ABSENCE_LEVY_RECOVERY`) lists every item, and the page says if the audit entry could not be written. |
| 13 | Interrupted operations recoverable | Each levy is its own transaction, so nothing is half-done. A re-scan shows exactly what is left and applying it ends in the same state as one uninterrupted run (tested). |
| 14 | Authorisation and tenant isolation | It runs in the finance user's session under the existing rules; no rules change and no new permission. Reads are `schoolId`-scoped, and other-school levies are refused by the plan as well. |

**Missing-charge list.** It now asks the shared decision for each present student. Students covered by a termly
bill, exempt, on a zero individual rate, with no rate, paused or on a non-service day are counted in a one-line
summary and are no longer listed as exceptions. A levy voided by an earlier absence correction for a student now
recorded present is listed as *restore*. The existing Fix path (`billMultipleStudents`) already restores such
levies at their original amount.

**Not changed:** server billing modes (no school's mode is changed), rules, the register's own correction, the
rollover, Term Bills and payment allocation.

**Evidence** (`src/lib/billing-recovery.test.ts`, 10 tests; the expected figures are worked out by hand in the test
comments). The rates are canteen b4 GH₵12 and route GH₵10.
- *Missing charges:* s1 12 + 10, s2 transport 10 (canteen covered by the termly bill), and a voided s6 levy restored
  at 12, giving 44. Exempt, no-rate and covered students are counted, not listed. When transport is paused, only
  canteen is listed. A repeat scan after charging lists nothing.
- *Unpaid absence reversals:* a1 canteen 12 and transport 10 are removed.
- *Paid absence reversals:* a2 is voided and keeps its 12 paid as credit; a3 (Excused) is voided and keeps its
  4 paid as credit; a4 (waived only) is voided with no credit. Removed in total: 56; credit held: 16. The
  `hasAccountCredit` marker is set once each for a2 and a3.
- *Untouched:* the student with no attendance, the present student, the closed-term, other-term, other-school,
  non-daily and unknown-student levies, and the termly bill.
- *Repeated reconciliation:* applying the same preview again changes nothing, raises no new credit, and a re-scan
  finds nothing.
- *Changed attendance:* a1 re-marked present, a4's record removed, and a2 receiving another payment are all
  skipped and left unchanged.
- *Interrupted processing:* if a write is lost mid-run, or the run stops after two levies, a re-scan and apply
  ends identical to an uninterrupted run, with no duplicate credit.
- *Attendance cannot be re-read:* nothing changes.

**Limitations.** A payment recorded in the instant between the attendance re-read and the transaction is still
caught, because the levy is re-checked inside the transaction. An attendance change in that same instant is not
caught: attendance is a query and cannot be read inside a client transaction. The window is milliseconds, and a
later re-scan shows it. The recovery is per date, run by finance; it is not automatic.

### 21.2 BILL-30: term lifecycle — what the existing mechanisms do

| Stage | Mechanism | What it actually does |
|---|---|---|
| Preparing the incoming term | School Profile `nextTermDate`; `BillForTermPicker` ("Bill for: Next term") on single, bulk and termly forms | Advance bills are stamped with the next `termId` and stay open through the close (accepted). |
| Closing the outgoing term | Finance Settings / Accounts → End of Term (`TermRolloverModal` → `/api/terms/rollover`, administrators only by `requireSchoolAdmin`) | Dry run, review gate, then `executeTermFinancialRollover`: frozen plan, lease, resumable, drift reconcile. Bills of the term are archived with `closedInTermId`. |
| Financial rollover | Same call | Balances carried as `abf_`/`cbf_` documents. Duplicate rollover is prevented by `rolledOverTermIds` and the run record. |
| Activating the incoming term | **Same call** | Sets `currentTermId`, `term`, `academicYear`, `termStatus: 'Active'` and `termStartDate` (= `nextTermDate`), clears `termEndDate`/`nextTermDate`, and records `lastRolledOverTermId`. It stores the closed term's dates and `rolloverId` in `schoolSettings/{school}/terms/{termId}`. No second activation step exists or is needed. |
| Correcting a closed term | `TermManagementModal` → `/api/terms/unlock` → `requestTermUnlock` (Academic Reports only); the scheduled `term-safety-net` re-lock → `relockAcademicTerm` + `reconcileCorrectedTerm` | An **academic** correction window (1–72 h): it marks the term document unlocked, deletes report snapshots, and optionally (`updateRawRecords`, not sent by the modal) un-archives that term's records, bills included. On expiry it re-archives and posts any balance change as a Credit Adjustment in the current term. |
| Reopening a closed term | none | Not available. |

**Why `TermManagementModal` is not mounted in Finance Settings.** Its semantics do not fit financial correction:
- It is passed a `currentTermId`. From finance after rollover, that would be the **active** term, not the closed one.
- `requestTermUnlock` does not check that the term is closed.
- It deletes **all** of the school's `academic_report_snapshots`, not only that term's.
- As used, it does not un-archive bills, so financially it does nothing. With `updateRawRecords` it would un-archive the closed term's bills while the carried Arrears B/F still stands, until the re-lock reconciles.
- It keeps `closedInTermId`, so editing a bill's term during the window is undone by the re-lock (§4).

These are recorded as `JOINT_REVIEW` (academic owner), not changed here.

**Implemented (`577a8557`), minimum and read-only.** A *Term lifecycle* panel at the top of Finance Settings shows:
- the active term and its dates, and the next re-opening date;
- after a rollover, the message "*X* was closed on *date* and *Y* became the active term in the same step. No separate activation is needed";
- warnings: no current term; a term marked closed that is still current; no closing date (the rollover clears it); dates reversed; a term past its end date and not closed; no re-opening date;
- the five-step workflow in plain words;
- the closed terms (dates, close date), marked "Closed, read-only" or "Academic correction window until …";
- the existing End of Term action (dry run first), re-used unchanged.

It writes nothing. Tests: `src/lib/term-lifecycle.test.ts` (3), using the profile exactly as the rollover leaves it.

### 21.3 BILL-30: proposal — controlled correction of a closed term (not implemented; owner decision)

Full financial reopening (un-archiving a closed term's bills and re-running or reversing its rollover) would need
new architecture. A reopened term would have to:
- reverse or re-plan carried Arrears/Credit B/F documents that may already be part-paid;
- re-point receipts;
- keep incoming-term advance bills out;
- and protect duplicate-rollover markers.

It is therefore **not** proposed. The safe alternative keeps the closed term closed and corrects through the
current term:

1. **Finance correction entry (most cases).** An authorised finance user posts the correction in the **active**
   term: a Credit Adjustment for an over-charge, or a new bill for an under-charge. It references the closed
   record (`correctsRecordId`, `correctsTermId`) and needs a reason and an audit entry. Arrears B/F, receipts,
   advance bills and the closed ledger stay untouched. This uses existing bill and adjustment shapes and needs no
   rules change if done by finance roles. Effort: about 1 day plus tests.
2. **Misfiled bill (§4).** An owner-approved administrator action, "Move to the term it was created for". It applies
   §4 step 1 on one bill, then runs `reconcileCorrectedTerm` immediately (one Credit Adjustment, idempotent, already
   tested in `term-rollover-integrity.test.ts`). It does not depend on the academic unlock window. It is
   server-side (Admin SDK route with `requireSchoolAdmin`), one bill at a time, with an audit entry and recorded
   rollback. Effort: 1–2 days plus emulator verification.
3. **Academic unlock hardening (`JOINT_REVIEW`).** Refuse to unlock a term that is not in `rolledOverTermIds`. Scope
   the snapshot deletion to the term. Keep `updateRawRecords` off for `financialRecords` unless item 2's
   reconciliation runs in the same request.

Each preserves ledger integrity, payments and receipts, carried arrears, advance bills, the audit history,
authorised access and duplicate-rollover prevention. Decision needed: whether to build items 1 and 2.

### 21.4 BILL-31: parent Paystack button — diagnosis and disposition

**Expected configuration** (unchanged since `fixed-version` at `7d185a0d`; the button code on this branch is
identical to the base, checked with `git diff 7d185a0d..9eed6358 -- src/app/dashboard/my-bills/page.tsx`):

| Item | Value |
|---|---|
| Public-key field | `paystackPubKey` (a Paystack public key `pk_test_…`/`pk_live_…`) |
| Document read by My Bills | **`schoolSettings/{schoolId}`** (not `schools/{schoolId}`). School Profile writes both copies; a seed must write `schoolSettings`. |
| Required switch | `enablePaystack: true` on the same document. **Both** fields are required. |
| Secret key (webhook only, not the button) | `schoolSecrets/{schoolId}.paystackSecKey` (fallback: `schoolSettings`/`schools`). Needed for the payment to post, not for the button to render. |

**Visibility conditions** (all must hold):
1. The signed-in role is exactly `Parent`. Students and staff never see it.
2. The parent's school (from `parents/{uid}`/`users/{uid}`.`schoolId`) is the school of the settings document.
3. `enablePaystack` and `paystackPubKey` are both truthy on `schoolSettings/{schoolId}`.
4. The bill row's balance is more than GH₵0.01.
5. The bill is not archived (a closed term's bill has no button).
6. The button is per bill row in the **Ledger** tab. The Insights tab shows a "Pay online" button that switches to the Ledger, filtered to unpaid. That one is not the Paystack button.

**Finding.** No code path renders it from `paystackPubKey` alone, and nothing on this branch changed those
conditions. The only Paystack seeding script in the repository (`scratch/test-webhook.js`) writes `paystackPubKey`
**without** `enablePaystack`. A fixture seeded the same way would hide the button. Gemini's fixture itself was not
available to the developer, so this is the most likely cause, not a proven one. Other fixture causes that produce
the same symptom:
- the key is on `schools/{id}` only;
- the role context does not resolve the account as `Parent` (check `users/{uid}.role`);
- the bill is fully paid or archived;
- the parent looked at the Insights tab.

**Disposition:** fixture-only, so there is no production change. The Paystack Online Payment Centre stays deferred.

**Correct synthetic configuration** (test project or emulator only; never live keys):

```
schoolSettings/{schoolA}: { enablePaystack: true, paystackPubKey: "pk_test_<test-mode public key>" }
users/{parentUid}:        { role: "Parent", schoolId: "schoolA" }
parents/{parentUid}:      { schoolId: "schoolA", studentIds: ["<child uid>"] }
financialRecords/{id}:    { schoolId: "schoolA", studentId: "<child uid>", billedAmount: 100, amountPaid: 0, waiverAmount: 0, isArchived: false, ... }
```

Then: sign in as the parent, open My Bills, choose the child, open **Ledger**, and the row shows **Pay Online**.
Opening the Paystack inline window needs network access to `js.paystack.co`. Completing a test payment and the
webhook also needs `schoolSecrets/{schoolA}.paystackSecKey = "sk_test_…"` and the test-mode webhook URL. No live
payment.

### 21.5 Deployment guidance (corrected; nothing deployed)

**What was wrong.** §19.7 said to deploy the rules and the app "in the same release". A Vercel promotion is
manual, and open browser tabs, installed PWAs and offline devices keep running the **older app** for hours or days.
Under the new rules those older clients lose operations that are still legitimate:
- the teacher's `documentId() in` service-bill lookup is refused. The older app (`fixed-version` `7d185a0d`,
  `src/lib/billing.ts`) has no fallback to per-id reads for this refusal, so its client charging stops or degrades
  (§19.7);
- the older app's non-academic register takers are refused attendance writes;
- older parent clients' alternate-identifier queries are refused. They are silently dropped, as before, so balances may be understated until the new app loads.

§8 also put the rules before the Vercel promotion, which makes this worse.

**Mixed-version compatibility (kept as requirements):**

| Combination | Expected | Basis |
|---|---|---|
| New app + old rules | works | New reads fall back when refused (arrangements, calendar days, `serviceBillsByIds` per-id fallback). Every write the new app makes is allowed by the wider old rules. Exception: calendar days (`schoolCalendarDays`) and individual-rate requests cannot be saved until the new rules are live. Developer analysis, **not** emulator-verified against the old rules. |
| Old app + new rules | **degraded** (see above) | Rules analysis (§19.1, §20) |
| New functions + old or new app | works | New parameters and reads are optional; no records means the old behaviour (§8) |
| Old functions + new app | works | The app does not depend on new functions output; the rollover plan's `identity` is optional |

**Dependencies:**
- **App version.** Must be live **before** the rules.
- **Firestore rules.** Change behaviour: financial confidentiality, attendance writers, calendar enforcement, legacy attendance ownership.
- **Cloud Functions.** `functions/lib` is committed. Deploy before or with the app; they are independent of the rules.
- **Parent server action.** Needs `FIREBASE_CLIENT_EMAIL`/`FIREBASE_PRIVATE_KEY` in Vercel. Without them parents see uid-keyed bills with the "not final" banner.
- **Academic calendar readiness.** Every school's `termStartDate`/`termEndDate` must be correct (readiness report, §12), or registers are refused once the rules are live.
- **Server billing modes.** Unchanged. In `off`/`dry-run` schools, levies missed while older clients run under the new rules must be recorded by finance with the Missing Bill Detector. Absences not corrected are recovered with §21.1.
- **Legacy financial record assessment** (§19.6). Run it on a synthetic copy, then with owner approval read-only on production, **before** the rules. Unowned legacy attendance becomes super-admin-only.

**Corrected order (owner approval at each step):**
1. CI green on the merged branch, including the emulator rules job; Gemini acceptance.
2. Readiness report and legacy assessment (read-only) show no blocking school, or the owner accepts the listed ones.
3. Deploy Cloud Functions.
4. Promote the Vercel build manually. Verify on `https://gam-it-service.app` with dry runs and read-only checks only. Confirm the parent server-action credentials.
5. Wait until older clients have refreshed. Prefer a non-teaching day or the vacation, and ask schools to reload or reinstall. Then deploy the Firestore rules (both files are identical; record the fingerprint).
6. For school days between steps 4 and 5 and the first day after step 5, finance runs the Missing Bill Detector (charges and absence recovery) for `off`/`dry-run` schools.
7. Re-verify live behaviour on the production URL.

**Rollback.**
- Order: roll back the rules **first**, then the app. An older app under the new rules is the degraded combination.
- Rolled-back rules re-widen staff financial access until redeployed.
- **Rolling back code does not reverse financial transactions.** Rollovers, carried balances, archived bills, levies created, voided or removed, credits held, receipts and audit entries stay as they are. Any correction to them is a separate, approved financial correction (§4, §21.3).

### 21.6 Verification record (this iteration; developer, Windows, no emulator)

| Check | Result |
|---|---|
| Targeted Vitest (20 files: new `billing-recovery` and `term-lifecycle`; `register-charging`, identity fixtures, daily-billing parity and integrity, charging and rollover build parity, rollover integrity, Term Bill, bulk, preview, parent finance server, legacy assessment, attendance summary, calendar readiness, school calendar, svg-sanitizer, architecture boundaries) | **132 passed**, 0 failed |
| Protected figures asserted in those tests | S1 1,292 / 1,304 and six-student 10,158 / 10,170 (`student-identity.test.ts`): passed |
| Advance bills GH₵700, combined post-rollover GH₵10,870, reconciliation difference GH₵0.00 | **Not re-measured here.** These are Gemini's running-app figures. No file in their path changed: `git diff 9eed6358..HEAD` touches no `functions/`, rules, identity, Term Bill, credit-allocation or rollover file. |
| Root TypeScript | 356 errors at `9eed6358` and 356 at the candidate; no file has new errors |
| Cloud Functions `tsc --noEmit` | exit 0 (no functions source changed; no lib rebuild) |
| Firestore rules | unchanged, so the rules fingerprint is that of `9eed6358`. **Rules emulator tests: NOT RUN** (no Java runtime) |
| Running app (desktop and mobile) | **NOT RUN** |
| Full Vitest suite | **NOT RUN** at this candidate |
