# GAM EDU — Consolidated finance corrective handover (final iteration)

**From:** Claude (Independent Auditor and Corrective Engineer)
**To:** Gemini (Primary Developer), via the Technical Coordinator
**Date:** 2026-12-13
**Candidate:** `origin/fixed-version` = `df21e30163ff456fc54182d1e439c2f403807c58` (re-fetched today, unchanged)
**Basis:** successor audit `audit/finance-final-2026-12-12` @ `7e7ad1c5` (`docs/audit/finance-successor-2026-12-13/`)

**Scope of this iteration:** AUD-FIN-40, AUD-FIN-41, AUD-FIN-39, AUD-FIN-42 and the UAT-04 residual. Nothing else.
- **UAT-05 is not raised.** The Term Bill period check passed (`TERM_BILL_ACADEMIC_PERIODS.md`).
- **Previously closed findings stay closed.** AUD-FIN-32, 24, 25, 33, 34, 35, 03, 28 and 21 (apart from the Pending Reversal part, which is AUD-FIN-40) need no rework; no new evidence reopens them.
- **Do not reopen the Term Bill presentation work.** The owner has accepted it.

Evidence labels used below:
- **EXEC**: I ran it.
- **CI-EXEC**: GitHub Actions ran it.
- **SRC**: source inspection only.
- **ASSUMPTION**: not verified.

## 0. Constraints for this iteration
- Work on a branch from `fixed-version` and hand over a commit SHA. Do not merge, deploy rules or functions, rebuild summaries, enable `GAM_EDU_ENABLE_BULK_BILLING_POST`, or touch production records.
- **Keep the existing gates green:**
  - lockfile sync;
  - TypeScript ratchet ≤ 351 (currently 350);
  - full unit suite;
  - math oracle;
  - rules emulator job;
  - identical rules copies.

  Report the new rules LF blob SHA-256.
- **Make CI run on every commit pushed to `fixed-version`.** `0d02599b` had no run (AUD-FIN-43).
- Every acceptance criterion below needs an automated test that fails on `df21e301` and passes on your commit. For rules behaviour that means emulator rules tests in `tests/rules/`, run by the `rules` job.
- My `DEFECT` tests in `docs/audit/finance-successor-2026-12-13/evidence/ws-successor-df21.test.ts.txt` must flip, that is fail as written, once fixed. I will invert and re-run them.

---

## 1. AUD-FIN-40 — Pending reversal must not change the recognised position (High)

**Current behaviour at `df21e301`.**
- Cashier "Request Reversal" (`src/app/dashboard/accounts/page.tsx:720-742`) is a request to reverse **receipts**. It sets the **bill's** `status` to `Pending Reversal` (SRC).
- Every ledger then treats the bill as inactive (EXEC: GH₵500 bill, GH₵200 paid → outstanding 0.00 instead of 300.00). The inactive sets that include `pending reversal` are:
  - `src/lib/term-bill.ts:131`
  - `src/lib/finance-summary.ts:128`
  - `src/lib/statement-ledger.ts:111`
  - `src/lib/credit-allocation.ts:47`
  - `src/lib/credit-allocation-server.ts:27`
  - `src/lib/financial-analytics.ts:345, 726`
  - `src/lib/financials.ts:65, 117`
  - `src/lib/billing-engine.ts:134`
  - `src/lib/billing-post-service.ts:264` (reconcile)
  - `functions/src/dashboard-aggregators.ts:74-91` (`isInactiveFinancialRecord`)
- Approval (`page.tsx:5282-5371`) runs in the browser, and the rules let **any finance role** record an `isReversal` receipt (`reversalRecorded`, `firestore.rules`) (SRC). The cashier "Immediate Reversal" in the same open till (`page.tsx:744-…`) needs no approval (SRC).

**Two different things, kept apart.**
- **Receipt reversal.** One or more receipts on a bill are cancelled. The obligation stays; only `amountPaid` changes, and only on completion.
- **Bill reversal.** The obligation itself is withdrawn. Today this exists only as the server-side, Director-only, gated batch reversal (`executeControlledBatchReversal`). It refuses paid and part-paid bills (`billing-post-service.ts:799-855`) and sets `Reversed` immediately, with no pending state (SRC).

**Required treatment.** A pending request of either kind changes nothing in any total. The financial position changes only when an authorised user completes the action.

| Bill | Request | Outstanding before | Pending | Rejected | Completed |
|---|---|---|---|---|---|
| 500 billed, 0 paid | receipt reversal | 500 | **refused** (no receipts) | — | — |
| 500 billed, 200 paid | receipt reversal (200) | 300 | **300** | **300** | **500** |
| 500 billed, 500 paid | receipt reversal (500) | 0 | **0** (no credit, no debt change) | **0** | **500** |
| 500 billed, 0 paid | bill reversal | 500 | **500** if a pending state is introduced | 500 | **0** (Reversed) |
| 500 billed, 200 or 500 paid | bill reversal | — | refused (protected; reverse receipts first) | — | — |

**Acceptance criteria.**
1. **Same treatment in every ledger.** A bill with a pending receipt-reversal request is active at its current amounts in:
   - Term Bill (current and previous placement);
   - statement;
   - `computeLedgerFigures`;
   - student balances (`ledgerBalance`);
   - `recordContribution`, the full rebuild (`recalculateSchoolFinancials`) and `refreshOpenDebts`;
   - the trigger's incremental `parts()`;
   - analytics and `financials.ts`;
   - credit allocation (as a target, limited to its current balance);
   - reconcile.

   Every row of the table above gives identical figures in each of these, with the client ledger equal to the functions output (the parity test already exists in `src/lib/__tests__/finance-audit-remediation.test.ts`; extend it).
2. **No bill-status side effect.** The pending state is either recorded so that no ledger reads it as a status (preferred: a separate `receiptReversalRequest` object or subcollection document, with the bill's `status` untouched), or `pending reversal` is removed from every inactive set. Decide in one place: export one shared `isInactiveFinancialRecord` and `isOpeningBalanceRecord` and use them in both the app and functions (the app already re-exports `functions/src/term-utils.ts`; do the same).
3. **Rules for the request.** A receipt-reversal request is accepted only when the bill has `amountPaid > 0` and the named receipts exist and are not already reversed. Otherwise it is denied (emulator test).
4. **Rules for completion.** Only Director or Administrator (`isApprover`) may complete or reject a receipt reversal. Completion writes:
   - the `-REV` receipt;
   - `amountPaid` reduced by exactly the reversed amount;
   - status recalculated from amounts;
   - a `reversalLogs` entry with the approver's uid (not the text "Director").

   Accountant completion must be denied (emulator test). If the owner wants cashier same-till immediate reversal to continue, it must be an explicit, recorded owner decision: limited to receipts of the cashier's own open till, logged, and shown in the Director's review list. Otherwise route it through the same approval.
5. **Dashboard deltas.** After the functions trigger runs, the `dashboard_summaries` and `studentBalances` deltas are 0.00 for request and rejection, and +200.00 / +500.00 outstanding for completion in the two receipt rows. A synthetic aggregator test calls the compiled `recordContribution` on before/after pairs; an emulator test is preferred if feasible.

---

## 2. AUD-FIN-41 — Secure bill correction workflow (High; blocker for the rules deployment)

**Current behaviour.**
- Edit Bill (`accounts/page.tsx:470-560`) writes `billedAmount`, `type`, `academicYear`, `term` and `termId` from the browser.
- The `df21e301` rules (`billCoreFieldsUnchanged`) deny that for every non-daily bill.
- There is no server correction route (`src/app/api/finance/*` has none) (SRC).
- Do **not** re-open browser writes of core fields.

**Required: an authenticated server route**, e.g. `POST /api/finance/bills/correct`, built like `billing/post`:
- `requireFinanceStaff`;
- school match;
- bounded body;
- Firestore transaction;
- audit entry.

Edit Bill must call this route.

**Request fields:**
- `recordId`
- `changes` (only `billedAmount`, `description`, `dueDate`)
- `reason` (≥ 10 characters)
- optional `evidenceRef` (receipt or voucher number)

**Decision matrix (the route enforces it, re-reading the bill inside the transaction):**

| Bill state | Accountant / Bursar | Director / Admin | Always refused |
|---|---|---|---|
| Manual bill (no `scheduleId`/`billingKey`), unpaid | amount, description, due date; entry in the Director's "Fee changes to review" | same; recorded as reviewed by the approver | — |
| Schedule-generated (`scheduleId` or `billingKey`), unpaid | description and due date only | amount change as an override with reason; `pricingSource: 'override'`; `scheduleId`/`scheduleVersion`/`billingKey` kept | changing type, student, term or occurrence (use batch reversal and re-bill) |
| Partially paid | description and due date only | amount ≥ `amountPaid + waiverAmount`; below that only with an explicit "create credit" confirmation recorded in the history | — |
| Fully paid | — | as partially paid | — |
| Opening balance (`isOpeningBalance`) | — | amount with a reference (same rule as posting) | removing the opening-balance classification |
| Pending reversal (AUD-FIN-40) | — | — | any correction until resolved |
| Closed period (`isArchived`, or `termId` in `rolledOverTermIds`/`closedTermIds`) | — | — | any correction (use the existing unlock / `reconcileCorrectedTerm` path) |
| Reversed / void / cancelled / `voided` | — | — | any correction |

**Each accepted correction, in one transaction:**
- keeps `originalBilledAmount` (first value only);
- appends `editHistory {correctionId, before, after, reason, evidenceRef, byUid, byRole, at}`;
- recalculates `status` from amounts;
- writes an `auditLogs` entry;
- creates the Director review entry when the caller is not the approver;
- returns before and after balances.

`type`, `studentId`, `termId`, `academicYear`, `term`, `scheduleId`, `scheduleVersion`, `billingKey`, `batchId`, `occurrenceKey` and the opening-balance flags never change through this route.

**Acceptance criteria.**
1. **Rules unchanged by this work:** a browser write of `billedAmount`/`type`/`term` is still denied for Accountant and Director (existing emulator tests stay).
2. **Route tests (EXEC-able with vitest; follow `src/lib/__tests__/emergency-release-protection.test.ts`):** one test per row of the matrix, plus:
   - unauthenticated → 401;
   - another school → 403;
   - missing or short reason → 400;
   - stale concurrent edit → no lost update.
3. **Reconciliation:** after an amount correction of +50.00 on an unpaid bill, `computeLedgerFigures` and the functions `recordContribution` both move by exactly +50.00; Term Bill and statement show the corrected amount and history.
4. **The UI no longer writes core fields directly:** a test checks that Edit Bill calls the route and makes no `updateDoc` on `financialRecords`.
5. **Deployment order:** the app release containing the route ships **before** the rules deployment (successor report §8.2).

---

## 3. AUD-FIN-39 — Authoritative status and lifecycle protection (Medium)

**Current gaps at `df21e301` (SRC; ledger effect EXEC):**
- `voided` is not frozen outside the daily void/restore branch.
- Client `status` is free-form apart from the four reversal values: `Paid` can be set with nothing paid, and `Pending Reversal` can be set on a bill with no receipts.
- `refreshOpenDebts` queries `status != 'Paid'`, while the full rebuild reads amounts.
- `term-bill` counts a `voided:true` bill that has an amount.

**Acceptance criteria.**
1. **Freeze these fields** for finance roles outside `dailyVoidOrRestoreOnly()`: `voided`, `voidReason`, `voidedAt`, `restoredAt`, `originalBilledAmount`, `originalWaiverAmount`, `statusBeforeReversal`, `createdBy`, `createdAt`, `schoolId`. Add them to `billCoreFieldsUnchanged` or an equivalent list.
2. **Client status changes must agree with the amounts after the write.**
   - `Paid` only if `amountPaid + waiverAmount ≥ billedAmount − 0.009`.
   - `Partially Paid` only if `0 < amountPaid + waiverAmount < billedAmount`.
   - `Unpaid` / `Overdue` only if `amountPaid + waiverAmount == 0`. `Overdue` is allowed when the due date has passed.
   - Leaving the pending-reversal state is allowed only by rejection (status restored to `statusBeforeReversal`) or by completion (AUD-FIN-40 §4).
   - If AUD-FIN-40 keeps the bill `status` untouched, this rule only needs the four standard values.
3. **Daily void/restore remains possible for academic and finance roles, but only as void or restore:**
   - void: `billedAmount` 0, `originalBilledAmount` = previous `billedAmount`, `voided: true`;
   - restore: `billedAmount` = `originalBilledAmount`, `voided: false`.

   No other `billedAmount` value is accepted (this closes the pre-existing Low gap that daily bills can be set to any amount).
4. **One shared inactive predicate in every ledger,** with `voided:true` treated the same everywhere, including `term-bill.ts` (`termBillPlacement`), statement and credit allocation. `refreshOpenDebts` must not rely on `status` to exclude debt; filter by amounts.
5. **Emulator tests:**
   - each frozen field denied;
   - `Paid` with an unpaid balance denied;
   - Pending Reversal without receipts denied;
   - the existing legitimate-flow test (payment, waiver, credit allocation, reversal request/rejection, daily void/restore) still passes.

   Unit test: a `voided:true` GH₵500 bill gives the same figure (0.00) in Term Bill, statement, ledger and functions.

---

## 4. AUD-FIN-42 — Pricing conflicts (Medium)

**Current resolution** (`resolveScheduledFeeAmount`, `src/lib/billing-engine.ts:432-506`): class > category (boarding/day) > section > default. Only class-vs-category disagreement is flagged for review. EXEC findings:
- KG 1 500, Nursery 2 500 (by name), default 450, 25% concession 375 are correct.
- Class vs boarding conflict: needs review (correct).
- **Section 500 vs Boarding 900 with no class rate: billed 900 silently.**

**Approved precedence to document in the code and the Fee Schedule screen:** class > category > section > default, with review wherever the outcome is uncertain.

**Acceptance criteria.** A table-driven test over every combination of matched tiers, with tiers present-and-equal and present-and-different:

| Matched tiers | Outcome |
|---|---|
| none | default, eligible |
| one tier | that tier, eligible |
| class + section | class, eligible (class is more specific; no review) |
| class + category, equal | eligible |
| class + category, different | needs review (unchanged) |
| **category + section, different** | **needs review** (new) |
| category + section, equal | eligible |
| class + category + section | review if class ≠ category; otherwise class |

Also:
- **Name fallback:** a class-name match is accepted only when exactly one class of the school has that normalised name; otherwise needs review.
- **Boarding status:** a boarding status that matches no category key uses the next tier, eligible (no silent guess).
- **Concessions:** two or more matching concessions stay needs review (unchanged); a concession applies to the resolved net, not to a review line.
- **Single and bulk parity:** single and bulk give identical lines for every combination.
- **Existing test:** `src/lib/__tests__/finance-audit-remediation.test.ts` "Section 6" stays.

---

## 5. UAT-04 residual — Review requirement must survive copy-then-approve (Medium)

**Current behaviour** (EXEC):
- Copy as Draft drops deleted class ids and reports them only in the copy result.
- The Draft document stores no trace of this: no `droppedClassIds` or `requiresReview` (`src/lib/fee-schedule-copy.ts:284-324`).
- An ordinary Approve (`src/app/api/finance/fee-schedules/route.ts:105-160`) then succeeds with no review step.

**Acceptance criteria.**
1. **Record the exceptions on the Draft.** Every copied schedule stores `copyExceptions: { droppedClassIds: string[], droppedRates: Record<string, number>, sourceScheduleId, sourceVersion }` and `requiresReview: true` whenever any exception exists. Other exceptions are recorded the same way: invalid amounts, a category key not used by the school, or a source schedule superseded during the copy.
2. **Show it everywhere.** The Fee Schedules list and the schedule detail show a visible "Review required" badge and the dropped rates (`FeeSchedulesCard.tsx`).
3. **Approval is gated.** `approve` on a schedule with `requiresReview: true` returns 409 unless the Director or Admin sends `reviewConfirmed: true` and a note. The route also re-validates `classAmounts` against the school's current classes at approval time, for any schedule, copied or not. Approval records `reviewedBy`, `reviewNote` and `reviewedAt` in `approvalHistory`.
4. **Editing does not clear it.** Editing a Draft (new version) keeps the flag until it is confirmed as reviewed.
5. **Existing safeguards stay:**
   - source schedule byte-identical;
   - deterministic destination id;
   - repeated or concurrent copies create one destination;
   - zero `financialRecords`;
   - Copy & Approve refused for Accountant (403), without confirmation (400) and when exceptions exist (400).
6. **Effective date.** When the caller sends none, the destination effective date defaults to the destination term start from School Profile (`nextTermDate` when copying into the next term), not "today". The UI shows that default.
7. **Tests:** route-level vitest using the same mocks as `emergency-release-protection.test.ts`:
   - copy with a deleted class → Draft has `requiresReview` and `copyExceptions`;
   - approve → 409;
   - approve with `reviewConfirmed` → 200, with history recorded;
   - copy with no exceptions → approve 200 without the flag.

   Add the emulator variant to `scripts/verify-uat03-uat04-emulator.ts` **and run that script in the `rules` CI job** (it is DEV evidence until CI runs it).

---

## 6. Regression set to keep green (no rework expected)

| Area | Tests |
|---|---|
| Containment and release gate | `src/lib/__tests__/emergency-release-protection.test.ts`; my `evidence/ws-successor-containment.test.ts.txt` (18 cases, EXEC 18/18 at `df21e301`) |
| Rules | `tests/rules/billing-server-enforcement.rules.test.ts` (CI-EXEC); add the AUD-FIN-39/40/41 cases there |
| Classification and opening balance | `src/lib/__tests__/finance-audit-remediation.test.ts` |
| Pricing, preview, posting | `src/lib/bulk-billing-preview.test.ts`; my `ws-successor-df21.test.ts.txt` |
| Term Bill | `src/lib/term-bill.test.ts`, `term-bill-corrections.test.ts`, `term-bill-batch.test.ts`, `term-bill-presentation.test.ts`, `TermBillPreview.test.tsx`, `BulkTermBillDialog.test.tsx`; my `ws-term-bill-periods.test.ts.txt` (13/13 EXEC) |
| Oracle and ratchet | `scripts/math-oracle/run-independent-oracle.ts`, `scripts/audit/tsc-report.mjs --ratchet` |

---

## 7. What I will verify on your commit (final acceptance)
- My `DEFECT` tests for 39, 40 and 42 fail as written, and their inverted forms pass.
- The new route, rules and UAT-04 tests pass locally (EXEC), and in CI for the emulator cases (CI-EXEC).
- Ledger parity across client and functions, for the full AUD-FIN-40 table, with GH₵0.00 difference.
- Lockfile, ratchet, full suite, oracle, rules identity and the new rules hash.
- The deployment order and rollback in the successor report §8.2 still hold.

## 8. Out of scope (remain open in the register, not part of this iteration)
- AUD-FIN-29 (non-transactional batch reversal; gated off)
- AUD-FIN-36 (owner console verification, including the auto-rolling App Hosting backend `studio`)
- AUD-FIN-37 (dedicated signing secret)
- AUD-FIN-12 (historical pricing diagnostic; plan in successor report §9)
- Earlier Low items

Their status does not change here.
