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

## 5. Canteen and transport: inventory and flexible configuration (Proposed)

**Exists today.** Canteen rates `schoolSettings/{id}/rates/canteen` (`pricingModel` Flat/Class-Based, `dailyRate`,
`classRates`, `termlyRate`, `classTermlyRates`); transport `routes` (`dailyRate`, `termlyRate`, assigned students per
stop); per-student `canteenBillingMode` (Daily/Termly/None), `usesCanteen`, `transportBillingModel` (Daily/Termly),
`usesBusService`; director billing pauses; client/server billing predicates kept in parity
(`billing-predicates.ts` ↔ `functions/src/daily-billing.ts`). This already covers daily vs fixed-term per service and
class/route rates.

**Gaps.**

1. No student-specific approved rate (discounted or negotiated) with effective dates.
2. No "other fixed period" (e.g. monthly or half-term).
3. Termly bill ids use raw year/term strings (`canteen-termly-<uid>-<year>-<term>`), so two spellings of the
   same term can create two bills. They should use the canonical `termId`.
4. Switching a student from Termly to Daily mid-term is not guarded, so both a termly and a daily charge can
   exist for the same day.
5. Rate changes overwrite the current value, with no effective date.

**Proposal.**

- `serviceArrangements/{schoolId}__{studentId}__{service}`: `method` (Daily | Term | Period | Exempt), optional
  `rate`, `periodStart/periodEnd`, `effectiveFrom/effectiveTo`, `approvedBy/approvedAt`, `reason`.
- Resolver `resolveServiceCharge(student, service, date)`, applied in this order:
  1. an approved arrangement effective on that date;
  2. otherwise the class or route rate;
  3. otherwise the school default.

  No valid rate means no charge. Mirror the resolver in `daily-billing.ts` and extend the parity test.
- Overlap guard: a daily charge is skipped when a fixed-term or fixed-period charge for the same service covers that
  date. Existing bills are never repriced; new rates apply from `effectiveFrom`.
- Migration: none required to start. When no arrangement exists, the student's current fields map to today's behaviour.
  The termly id change applies to new bills only, with a duplicate check on the old id.

This needs a Firestore rules addition: admins and finance staff write, and reads are restricted to the school.

## 6. Calendar, attendance and levy eligibility

**Implemented (`c9054bc2`).** `schoolDayEligibility`: term window, weekends, calendar Holidays and approved
exceptional days, using school-time date keys. The attendance sheet shows an advisory banner on non-school days. It does
not block saving or change billing.

**Gaps found.**

1. `school_calendar` holidays are single dates; there are no ranges for mid-term breaks or closures, and no
   "exceptional school day" type.
2. Attendance can be saved for any date.
3. Daily billing runs for any date. Only director pauses stop it.
4. The finance-settings retro billing stamps the *current* term on whatever date it bills.
5. Enrolment, transfer and withdrawal dates are not checked against the attendance date.

**Proposed.**

- Add `Closure` and `School Day` event types with an end date.
- On non-school days, skip daily levies, the same way a pause skips them, unless the day is an approved exceptional day.
- Stamp retro bills with the term the service date falls in.
- Ignore students outside their enrolment window.

**Owner decision:** whether non-school days should block attendance or only warn, and whether to skip levies automatically.

## 7. Parent Term Bill (Implemented)

Preview, print, PDF and share from Student Billing and My Bills. It is read-only, creates no charges, and reconciles to the
ledger: any difference is shown on the bill. Daily levies are listed separately and are not in the total. Bulk
generation and parent-portal delivery are not built. Bulk generation would reuse `buildTermBill` per student and
zip the PDFs client-side.

## 8. Security note (pre-existing)

`schoolSettings`, its subcollections and `routes` can be read by any signed-in user of any school. This exposes
rates, contacts and route assignments across schools. Tighten the rules to school membership in a separate reviewed change.
