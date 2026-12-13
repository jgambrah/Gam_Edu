# GAM EDU — Final Independent Finance Acceptance Report

**Auditor:** Claude, Independent Auditor and Corrective Engineer. **Date:** 13 December 2026.
**Audited candidate:** `fixed-version` @ `a545bdb33032e9bc6616fd043da8d4a199a2e4fd`.
**Previous candidate:** `d27010f40dd5c33cab63e828b04f3a881b23afbe` (audit resumed, not restarted).
**Corrective successor (first round):** `a782970e7517ef96cff6bc95be760bf96f7b31f9` (parent a545bdb3).
**Final corrective successor (closeout):** `audit/finance-final-corrective-2026-12-13` @ `b73617bdec4b3ca3ae2ba3d4efb90ccf5f93425f` (parent a782970e; pushed under the owner's conditional authorisation).

---

## 0. Closeout addendum (supersedes the successor references in sections 1–21 where they differ)

### 0.1 Final candidate and changed files
`b73617bd` = a545bdb3 + a782970e + b73617bd. 7 files, +334/-60 against a545bdb3.

| File | Findings |
|---|---|
| `firestore.rules`, `src/firestore.rules` (identical) | AUD-FIN-44, AUD-FIN-47 |
| `tests/rules/billing-server-enforcement.rules.test.ts` | AUD-FIN-44 fixtures; AUD-FIN-47 tests |
| `src/app/api/finance/fee-schedules/route.ts` | AUD-FIN-45, AUD-FIN-49 |
| `src/components/dashboard/finance/FeeSchedulesCard.tsx` | AUD-FIN-45 |
| `src/lib/bill-correction-service.ts` | AUD-FIN-46 |
| `src/app/dashboard/accounts/page.tsx` | AUD-FIN-47 (dialog eligibility), AUD-FIN-48 |

**Final rules fingerprint:** both mirrors are identical blobs, LF SHA-256 `71d5ffa4a09ec25e38c278619f573c7e47a5a9ec5989bf12fc25a609b4a40c78`. This replaces e1b88784… (a545bdb3) and b6e7df70… (a782970e).

### 0.2 Closeout corrections
- **AUD-FIN-47: receipt, bill, payment and till consistency.** The rules now enforce the following.
  - A `-REV` record may be created only when, in the same save:
    - its receipt is marked Reversed;
    - its amount is exactly minus the receipt amount;
    - the bill's `amountPaid` falls by at least that amount;
    - the writer is Director/Admin, or the cashier on their own open till with the bill not in Pending Reversal.
  - A receipt may become Reversed only with such a record and a bill reduction.
  - **A Reversed receipt can never return to counting as money received.**
  - An own-till reversal must reverse a receipt taken on that same till: its `tillId` matches, or it has none and was paid after the till opened. The dialog's eligibility test now matches this.

  Unchanged:
  - submitted-till and historical reversals still need the Director/Admin;
  - no permission is broadened;
  - pending, rejected and approved-but-not-completed requests still do not move balances (re-verified);
  - no refund path is added.
- **AUD-FIN-48: reason for an immediate reversal.**
  - The existing dialog now requires a short reason (5+ characters) before "Execute Immediate Reversal".
  - The reason is written to the `-REV` note, which the Director's review entry shows, and to `reversalLogs` (with `approvedByUid`).
  - The original receipt and the `-REV` counter-entry are both kept.
- **AUD-FIN-49: fee schedule lifecycle.**
  - Only a Draft can be approved; only a Draft or the Approved version can be deactivated.
  - Both actions run in a transaction that re-reads the status, so a repeated or concurrent request returns 409 without touching history.
  - Superseded and Inactive versions cannot be re-opened.
  - The copied Draft that an edited version replaces is marked Superseded, so it no longer blocks later approvals.

### 0.3 Test results at b73617bd (counts reported separately; skipped ≠ passed)

| Check | Result | Type |
|---|---|---|
| Lockfile sync | OK | EXEC |
| TypeScript | 350 errors; ratchet 350 ≤ 351 (not error-free) | EXEC |
| Full vitest | **142/142 files, 4,328 passed, 0 failed, 0 skipped**. A clean full run. The earlier a782970e full run had 2 timing failures, which passed 56/56 on rerun; that run is not described as green. | EXEC |
| Math oracle | 0 false accepts, 0 false rejects, 0 discrepancies | EXEC |
| My acceptance suite (corrective) | 33 passed, 4 skipped. The skipped ones are the DEFECT reproductions of a545bdb3 behaviour; they are not counted as passes. | EXEC |
| Gemini finance suites (3 files) | all passed (with my suite: 65 passed, 4 skipped) | EXEC |
| Preserved: AUD-FIN-39/40/41/42 tests; AUD-FIN-44/45/46 FIXED tests; UAT-04 points 1–8 | all passed | EXEC |
| Firestore rules emulator, including new AUD-FIN-47 tests | **NOT RUN locally** (no Java). Needs the exact-candidate CI run in 0.4. | pending CI-EXEC |

Reconciliation: GH₵0.00 unexplained difference in every scenario tested.

The emulator fixtures now mirror the app's real records:
- tills carry `accountantId` and `status:'Open'`;
- receipts carry `tillId`, `amount` and `paidAt`;
- reversals are the real three-part batch (receipt marked Reversed, `-REV` with `reversedReceiptId`, `tillId` and a reason note, bill `amountPaid`/`status`/`lastPaymentId`).

### 0.4 Exact-candidate CI and Vercel
- **CI triggers:** `foundation-verification.yml` runs only on a push to `fixed-version`, a pull request into `fixed-version`, or a manual dispatch. Pushing the audit branch therefore does not run CI on its own.
- **How CI is obtained:** through a draft PR titled "FINANCE FINAL ACCEPTANCE — VERIFICATION ONLY — DO NOT MERGE" (owner-authorised, never merged).
- **CI run, tested SHA and per-job results:** `PENDING: the draft PR could not be opened from this session (no GitHub sign-in in the built-in browser, no gh CLI). It needs the owner to open it or sign in; this report will be updated with the run ID, tested SHA (head or merge revision) and per-job results`.
- **Vercel preview:** `PENDING (preview build expected on the PR or branch; never to be promoted)`.

### 0.5 AUD-FIN-36 deployment investigation (read-only)

| Question | Finding | Evidence |
|---|---|---|
| Which platform serves `gam-it-service.app`? | **Vercel.** `www` redirects (307) to the apex. | HTTP headers `Server: Vercel`, `X-Vercel-Id`, `X-Vercel-Cache` |
| Does Vercel build `fixed-version` pushes as Production? | **Yes.** Every `fixed-version` commit gets a Production-environment deployment (e.g. a545bdb3 at 09:34:35Z, df21e301 at 06:28:56Z) besides its preview. No audit-branch commit has one; those builds were "Canceled by Ignored Build Step". | GitHub deployments API (`environment=Production`, creator `vercel[bot]`) |
| Is the rejected a545bdb3 what schools use now? | **Not verifiable read-only.** Deployment URLs are behind Vercel deployment protection (every one returns the same sign-in page). The domain's page assets differ from that page, so no comparison was possible. A Production-environment build is not proof the domain was assigned to it; whether domains auto-assign is a Vercel project setting. | Asset fingerprinting |
| Firebase App Hosting | Backend `studio` rolled out d27010f4 and a545bdb3 automatically (check-run success). It does **not** serve the production domain. Its own `*.hosted.app` address may still be reachable. | check-runs API |
| Deployed Firestore rules and Cloud Functions | **Not verifiable** without the Firebase console. | — |
| Mixed-version condition | **Likely.** If the domain serves a545bdb3 or df21e301 while production rules and functions are older, the new app's Edit Bill works (server route), but dashboards built by older functions exclude Pending Reversal balances that the Accounts ledger now includes. If a545bdb3 is live, the UAT-04 "Resolve & Approve" button can still retire a class rate that exists (AUD-FIN-45), and Administrator corrections bypass Director review (AUD-FIN-46). | Analysis |

**Immediate risk and proportionate containment** (owner decisions; nothing was changed):
1. In the Vercel dashboard (project gam-edu, Production), read the commit currently assigned to `gam-it-service.app`.
   - If it is a545bdb3, until the corrective candidate is promoted, instruct Directors not to use **Copy fee schedules → Resolve & Approve**.
   - Note that Administrator bill corrections are not reaching the Director's review list.
   - No data correction is needed for the AUD-FIN-40 changes.
2. In Vercel project settings, confirm whether production domains auto-assign on `fixed-version` pushes. If they do, the manual-promotion policy is not in force: switch to manual promotion or accept it consciously.
3. In the Firebase console, App Hosting `studio`: disable automatic rollout for `fixed-version`, or restrict access to that backend. Record the live rules release and the functions versions.
4. Do **not** deploy the a545bdb3 rules (AUD-FIN-44). Deploy only the final rules (`71d5ffa4…`) after CI.

### 0.6 Final verdicts
- **A. Technical acceptance:** ACCEPTED, CONDITIONAL on the exact-candidate CI run (0.4) passing, including the rules emulator. All findings AUD-FIN-39 to AUD-FIN-49 are closed or corrected; no High remains open in code.
- **B. Operational acceptance:** NOT YET. Owner UAT (AUD-FIN-50, checklist 0.7) is not executed, and nothing unexecuted is counted as passed.
- **C. Production readiness:** NOT READY. Owner actions are still required:
  - AUD-FIN-36 configuration (0.5);
  - a dedicated `BILLING_PREVIEW_SIGNING_SECRET` in every serving environment (AUD-FIN-37);
  - `GAM_EDU_ENABLE_BULK_BILLING_POST` kept unset or false;
  - the deployment sequence in section 20, with the final rules fingerprint `71d5ffa4…` in step 3.

### 0.7 Owner UAT checklist (non-production school, synthetic pupils, final build and rules)
1. **Mavis own-till correction:**
   - the cashier takes GH₵200 on a GH₵500 bill;
   - Cancel & Reverse requires a reason, then succeeds;
   - the bill shows GH₵500 owed and the till balance falls by GH₵200;
   - the Director sees "reversed" with the reason.
2. **Submitted-till reversal:**
   - after till submission the cashier can only *request* (reason required), and the bill still shows GH₵300 owed;
   - the Director approves → GH₵500 owed, and the receipt shows [REVERSED] on the statement;
   - a second approval attempt does nothing.
3. **Director review visibility:**
   - an Accountant edit, an Administrator reduction of a paid bill, and a cashier reversal each appear as pending items;
   - opening an item does not clear it.
4. **Copied fee schedule resolution:**
   - copy a term where a class rate is keyed by class name;
   - "Resolve & Approve" shows the remap plan, and the class then bills the copied rate;
   - a deleted class with no pupils is retired.
5. **Fee schedule approval:**
   - approving an approved schedule again is refused;
   - a superseded version cannot be approved or deactivated.
6. **Professional Term Bills:** Summary and Detailed, individual and bulk print, for a pupil with arrears and a part payment. Totals match Accounts.
7. **Students without bills:**
   - an unbilled active pupil appears;
   - a fully exempt pupil and a withdrawn pupil do not.

### 0.8 Release and rollback sequence (final)
Use section 20 with these changes:
- the candidate is b73617bd (after CI, owner approval, and integration into `fixed-version` by the owner or coordinator);
- rules SHA-256 `71d5ffa4…`;
- functions are unchanged since d27010f4 (committed `functions/lib` equals the build).

Rollback, in order:
1. Re-promote the recorded previous Vercel deployment.
2. Redeploy the recorded previous rules release.
3. Redeploy the previous functions.

Reversals and corrections written under the new rules remain valid records under the old code.

**Evidence labels**
- **EXEC:** I ran it locally on the stated SHA.
- **CI-EXEC:** GitHub Actions on the exact SHA, read from the public API.
- **SRC:** source inspection only.
- **NOT RUN:** not executed.
- **DEV:** developer-reported by Gemini and not independently reproduced.

All tests use synthetic data. No production system, record, rules, functions or Vercel promotion was touched.

---

## 1. Executive verdict

| Dimension | Verdict at a545bdb3 | Verdict with corrective successor |
|---|---|---|
| Technical acceptance | **NOT ACCEPTED**: one High (AUD-FIN-44) and two Mediums (AUD-FIN-45, AUD-FIN-46) open | **ACCEPTABLE, CONDITIONAL**: the corrections pass all local tests; the rules emulator suite needs a CI run on the pushed successor; AUD-FIN-47 (Medium, JOINT_REVIEW) stays open with a mitigating Director alert |
| Operational acceptance | **NOT ACCEPTED**: the cashier immediate reversal is refused by rules once deployed; the UI "Resolve & Approve" silently removes the rate of a class that still exists | **PENDING OWNER UAT**: authenticated browser testing was not executed (AUD-FIN-50) |
| Production readiness | **NOT READY** | **NOT READY until** the owner completes the production configuration checklist (section 19), especially AUD-FIN-36 (App Hosting auto-rollout) and the dedicated signing secret |

**High finding: AUD-FIN-44 (cashier immediate reversal blocked).** The new rule `ownOpenTill` checks `tills.cashierId`, but every till the app creates or queries records its owner as `accountantId`. Once the a545bdb3 rules are deployed, every non-admin cashier's immediate reversal on their own open till is refused. The emulator test passed only because its fixture seeds `cashierId`. The fix is a one-field change on the corrective branch.

The mandatory corrections AUD-FIN-39, 40, 41 and 42 are **closed** and independently verified. UAT-04's acknowledgement-only approval is closed at a545bdb3. Three residual gaps in the new `resolve_exceptions` design are confirmed and corrected on the corrective branch.

## 2. Candidate and successor

- a545bdb3 is the single commit on top of d27010f4 (author jgambrah, 2026-12-13T09:12:29Z). `git merge-base --is-ancestor d27010f4 a545bdb3` = true. EXEC
- origin/fixed-version = a545bdb3 at audit time (not advanced). EXEC
- **Corrective successor `a782970e7517ef96cff6bc95be760bf96f7b31f9`** on `audit/finance-final-corrective-2026-12-13`, 6 files, +75/-11:
  - `firestore.rules`, `src/firestore.rules`: `ownOpenTill` reads `accountantId` (AUD-FIN-44).
  - `tests/rules/billing-server-enforcement.rules.test.ts`: the till fixture uses `accountantId`.
  - `src/lib/bill-correction-service.ts`: a Director review is created for every editor except Director/Owner (AUD-FIN-46).
  - `src/app/api/finance/fee-schedules/route.ts` (AUD-FIN-45):
    - `confirm_retired` is refused for a key that still names a class (by id or by normalised name) or active pupils;
    - a remap is refused if it would replace a different existing rate;
    - `approveImmediately` is refused while a copied Draft is unresolved.
  - `src/components/dashboard/finance/FeeSchedulesCard.tsx`: "Resolve & Approve" remaps class-named keys to that class at the copied rate and retires only keys that match no class. It shows the plan before the note prompt.
- Successor rules: both copies identical, LF SHA-256 `b6e7df7035711cc97266dbc26b5b5b53ceaa4468254163a116f9e6d58f6cd919`. This replaces e1b88784… for the rules deployment.

## 3. Scope and ancestry

- d27010f4 → a545bdb3 changes 5 files (+628/-59): the evidence document, the fee-schedules route, FeeSchedulesCard, a new test file and an updated test file. EXEC (`git diff --stat`)
- These are **unchanged** between d27010f4 and a545bdb3, so the d27010f4 evidence is reused for them:
  - `firestore.rules` and `src/firestore.rules` (blob 3f55ee0a, LF SHA-256 e1b88784…922ba, MATCH);
  - `functions/`, package files, `bill-correction-service.ts`, the accounts pages. EXEC
- df21e301 → d27010f4: 31 files, +1,822/-310 (matches Gemini's report). EXEC

## 4. AUD-FIN-40: pending receipt reversal (Closed)

Scenario: a GH₵500 bill with GH₵200 paid, so GH₵300 owed. The receivable was checked in eight places:
- client ledger (`computeLedgerFigures`);
- compiled functions `recordContribution` and `ledgerBalance`;
- `calculateBillingTotals`;
- `calculateAgingBuckets`;
- the credit allocator's target filter;
- Term Bill `summary.netPayable`;
- the statement ledger.

| State | Expected receivable | Result |
|---|---|---|
| Legacy `Pending Reversal` | 300 | 300 in all 8 (EXEC) |
| `receiptReversalRequest.status = pending` | 300 | 300 (EXEC) |
| Rejected (status restored) | 300 | 300 (EXEC) |
| Approved but not completed | 300 | 300 (EXEC) |
| Completed (receipt Reversed plus -REV) | 500 exactly once | 500; collections 200 → 0, never negative or doubled; statement billed 500, paid 0 (EXEC) |

Further checks:
- **Bill reversal vs receipt reversal:** a reversed or voided *bill* gives 0 in every ledger; a reversed *receipt* restores the debt. EXEC
- **Lifecycle parity:** the app and compiled functions lifecycle predicates agree on a mixed set. EXEC
- **Approval idempotency (SRC):** approval is one write batch. A repeat approval finds no reversible receipts and throws. A concurrent second approval is rejected by the rules, because `lastPaymentId` must change and the `amountPaid` delta must equal the new -REV document.
- **Previous tests:** the df21 DEFECT test for this behaviour flipped. EXEC

## 5. AUD-FIN-41: secure Edit Bill (Closed; visibility residual AUD-FIN-46)

The route `POST /api/finance/bills/correct` was tested with mocked auth and an in-memory database. EXEC
- **Accountant:**
  - unpaid manual bill amount change: 200, with history entry, `originalBilledAmount`, audit log and pending `financeReviews` written in one transaction;
  - schedule-generated bill: amount 403, description 200;
  - part-paid bill amount: 403;
  - fully paid bill: 403;
  - opening balance: 403.
- **Director:**
  - schedule override marks `pricingSource:'override'`;
  - opening balance needs `evidenceRef` (400 without it; recorded in history when given);
  - a new amount below the settled total needs `confirmCreateCredit`. With it, the status becomes Paid, the functions balance is -50 and the overpaid figure is 50.
- **Refused states:**
  - pending reversal (both forms), closed period, Reversed/Void/voided: 409;
  - cross-school: 403;
  - short reason, a forbidden field such as `amountPaid`, or no actual change: 400;
  - stale `expectedUpdatedAtMs`: 409.
- **Reconciliation:** a +50 correction moves the functions receivable by exactly +50.
- **Rules:** client writes to core and lifecycle fields remain denied. CI-EXEC (rules job)
- **AUD-FIN-46 residual:**
  - At a545bdb3, a correction by an Administrator, Principal or Headteacher (approvers who are not Director/Owner) creates no Director review. The route reviews only non-approvers, and the functions trigger skips server writes. EXEC
  - Corrected on the successor (EXEC FIXED test): a high-risk pending review is created.

## 6. AUD-FIN-39: status and void protection (Closed)

- **Rules** (SRC, plus CI-EXEC emulator suite green in runs 49088526515 and 49091327100):
  - `voided`, `voidReason`, `voidedAt`, `restoredAt`, `originalBilledAmount`, `originalWaiverAmount`, `createdBy`, `createdAt` and `schoolId` are frozen;
  - the status must agree with the post-write amounts;
  - daily void/restore must be exact;
  - entering `Pending Reversal` requires `amountPaid > 0`, and leaving it requires an admin.
- The existing open-till correction is preserved only after the AUD-FIN-44 fix.
- **Expression limits** (SRC): `ownOpenTill` adds one `exists` and repeated `get` calls on the same till document. Repeated access to one document counts once. The immediate-reversal batch stays within the 20-access batch limit for typical bills (one till plus N payment `getAfter` calls). CI-EXEC confirms the representative workflows in the emulator suite; large multi-receipt bills were not emulator-tested.
- **Ledgers:** `voided:true` on a Tuition bill gives 0 in every ledger, including the Term Bill. EXEC (the df21 DEFECT test flipped)
- **Rules mirror parity:** identical blobs. EXEC

## 7. AUD-FIN-42: conflicting pricing (Closed)

- KG/Nursery 500, default 450, 25% → 375 are preserved; single and bulk billing post identical amounts (df21 suite, EXEC).
- A section-vs-boarding conflict with no class rate gives `needs_review` and posts nothing. EXEC
- A class rate beats the section rate when there is no boarding conflict, and equal section/boarding rates do not flag. EXEC
- Existing Approved schedules are not re-validated or modified. SRC and EXEC (source schedule unchanged after copy)
- **Policy decision for the owner (not invented):** whether a class rate should outrank a *matching* boarding rate when the two differ. Currently that case flags for review, which is the conservative choice.

## 8. UAT-04: copied-schedule exceptions

| # | Requirement | a545bdb3 | Successor |
|---|---|---|---|
| 1 | Draft retains exceptions after save and reopen | PASS: `requiresReview`, `copyExceptions.droppedClassIds` and `droppedRates` persist (EXEC) | PASS |
| 2 | Approval verifies actual resolution | PASS for the approve route: 409 while `requiresReview` or invalid keys remain (EXEC) | PASS |
| 3 | Confirmation plus note alone is insufficient | **PARTIAL.** The approve route gives 409 (EXEC). But the edit path still approves with `approveImmediately + reviewConfirmed` (DEFECT R3, EXEC), and the UI "Resolve & Approve" turns one prompt into `confirm_retired` for every dropped key, so acknowledgement still resolves in practice (SRC) | PASS (FIXED R3; UI remaps) |
| 4 | Legitimate resolution allows approval | PASS: remap Nursery 2 → c_nur2 at 500, then approve gives 200; Nursery 2 bills 500 and KG/default/concession stay 500/450/375 (EXEC) | PASS |
| 5 | Resolution evidence is traceable | PASS: `exceptionResolution` records who, when, note and per-key action; history reads Copied → Exceptions Resolved → Approved (with a reference); audit log written (EXEC) | PASS |
| 6 | Original and historical versions unchanged | PASS: source schedule byte-identical; `copyExceptions` kept after resolution (EXEC) | PASS |
| 7 | Copying and resolving create zero bills | PASS (EXEC) | PASS |
| 8 | Duplicate protection | PASS: a repeated copy creates no second destination (EXEC) | PASS |
| — | Retirement must not remove obligations for continuing pupils | **FAIL**: `confirm_retired` accepted for "Nursery 2" (the class exists and has an active pupil); the pupil bills 450 instead of 500 (DEFECT R1, EXEC) | PASS: 409 for a class by id or name, or for active pupils still on the key; allowed once the pupil is withdrawn (EXEC) |
| — | Multiple remaps must not silently overwrite | **FAIL**: a remap onto c_kg1 at 600 replaced its 500 (DEFECT R2, EXEC) | PASS: 409; the same amount is accepted (EXEC) |
| — | Guards | PASS: Accountant 403; note under 10 characters 400; missing per-key resolution 400; non-existent target 400; non-Draft 409 (EXEC) | PASS |

Root cause of the Nursery 2 case: the source schedule (UAT-03 baseline) keys Nursery 2's rate by class *name*, which billing resolves, but copy keeps only class-*id* keys. This is recorded as a recommendation, not changed: copy could keep name keys that resolve to exactly one class.

## 9. Mavis Test (cashier)

**Authenticated browser testing was NOT RUN.** No authenticated non-production environment was available. The findings below are SRC unless marked otherwise.

- **Payment and receipt:** the flow is unchanged. Each payment writes a receipt plus `amountPaid` in one write; the rules require the receipt amount to equal the paid delta. CI-EXEC
- **Eligible correction before till submission:** `isEligibleForImmediate` requires that all receipts belong to the cashier's current Open till.
  - **Blocked by AUD-FIN-44 at a545bdb3** once the new rules are deployed; fixed on the successor.
  - Same-till reversal by the cashier was approved in the handover only "unless the owner explicitly decides otherwise". The current design permits it and alerts the Director.
- **Reasons:**
  - A Pending Reversal request requires a reason.
  - The immediate reversal records none (AUD-FIN-48, Low).
- **Originals traceable:**
  - the original receipt is kept and marked Reversed, with a -REV counter-entry and a `reversalLogs` entry;
  - nothing is deleted (the rules forbid deleting receipts).
- **Director visibility:** `onPaymentReversalForReview` creates a high-risk review for any non-Director reversal.
- **Submitted-till or historical reversals:**
  - these require Director/Admin to complete (rules `isAdmin()` branch);
  - an Accountant on a Submitted till is denied (CI-EXEC emulator test).
  - **Gap AUD-FIN-47 (Medium):** a receipt can be marked Reversed with only a -REV document and no bill change, bypassing this control by direct SDK write.
- **Till submission:** no new step is added to till submission.
- **Refund vs recording correction:** a reversal is a recording correction. No provider refund or cash-out path is added. Reducing collected cash adjusts the till's `currentBalance` with a negative till transaction, visible at till approval.
- **No new roles or approval layers** were introduced.

## 10. Director alerts and Fees Edit

- **Covered events** (SRC plus EXEC for the route):
  - bill edits (original and corrected amounts, officer, role, reason, evidence reference);
  - deletions;
  - payment reversals;
  - daily cancellations.

  Each produces a `financeReviews` entry with `status:'pending'`.
- **Viewing does not resolve:** the rules allow updates only by the Director, only to `status` / `directorNote` / `resolvedBy*`, and only to `ok` or `queried`. A read never changes the status. SRC
- **Interruption:** the correction route writes the review in the same transaction as the bill (EXEC), so an interrupted save leaves neither.
- **AUD-FIN-46:** corrected on the successor.
- No new dashboard was added.

## 11. Students without bills

The `evaluateUnbilledStudents` cases were tested (EXEC):
- active pupils without a current-term Tuition bill are flagged;
- `tuitionExempt` and approved 100% Tuition concessions are excluded;
- 25% and pending concessions are not exemptions;
- billed amounts above 0 count as billed;
- withdrawn and archived pupils are excluded;
- keys by uid and admission number are matched;
- a new pupil without an admission fee is flagged.

Period boundaries depend on the caller passing only current-term fees (`termFeesForCurrentTerm`). School isolation depends on the caller's school-scoped data. Panel integration was NOT RUN in a browser.

## 12. Calculation and reconciliation

- Every tested scenario reconciles with **GH₵0.00 unexplained difference** across client and functions ledgers: AUD-FIN-40 states, the +50 correction, below-settled credit, opening balances, voids and pricing. EXEC
- Math oracle: 0 false accepts, 0 false rejects, 0 discrepancies. EXEC on d27010f4; unchanged math files at a545bdb3.
- Gemini's report of 113/113 tests and seven surfaces is DEV; my own suites reproduce the same outcomes independently.

## 13. Security and isolation

- Server routes use `requireFinanceStaff`, which checks school membership and role. The correction route rejects cross-school records (403, EXEC).
- Admin-SDK routes bypass rules by design, so authorisation lives in the routes. That is verified for bills/correct and fee-schedules (EXEC).
- Rules: frozen fields; reversal completion by admin or by the cashier's own open till (after the AUD-FIN-44 fix).
- AUD-FIN-47 remains a rule-level gap (JOINT_REVIEW).
- No secrets appear in the code paths reviewed, and no secret values are in this report.

## 14. Operational compatibility

- Edit Bill is now usable for authorised staff through the route; with rules deployed, the old direct client edits are denied.
- **Deployment-window issue:** if rules deploy while browsers still run an older app build, Edit Bill fails in those sessions until they refresh.
- **A545bdb3 rules would break cashier same-till reversal (AUD-FIN-44).** Do not deploy the a545bdb3 rules; deploy the successor rules.
- The existing Pending Reversal request, approval and rejection flows are preserved (CI-EXEC emulator).

## 15. Rules and functions compatibility

- `functions/lib` is identical to a fresh `tsc` build at d27010f4 (18/18 files). Functions are unchanged at a545bdb3 and on the successor. EXEC
- `functions/src/financial-lifecycle.ts` is the single source of truth; `src/lib/financial-lifecycle.ts` re-exports it. Parity was tested on the compiled output. EXEC
- **Mixed-version risk:**
  - Old deployed functions still exclude `Pending Reversal` bills from receivables, while the new app includes them.
  - Until the functions deploy, dashboard summaries and the Accounts ledger can differ by exactly the balances of bills in Pending Reversal.
  - This is the reason for the deployment order in section 20.

## 16. CI and Vercel

| SHA | GitHub Actions (CI-EXEC) | Vercel | App Hosting |
|---|---|---|---|
| d27010f4 | Run 49088526515 success: verify, rules (emulator), e2e-python-sandbox, e2e-physics-workbench | Deployment success (preview; not promotion) | Rollout success (auto) |
| a545bdb3 | Run 49091327100 success: all 4 jobs | Deployment success 09:34Z (preview) | Rollout success (auto) |
| `a782970e7517ef96cff6bc95be760bf96f7b31f9` (successor) | **NOT RUN**: not pushed | NOT RUN | NOT RUN |

Local EXEC results:

| Check | a545bdb3 | Successor |
|---|---|---|
| Lockfile | OK | `OK` |
| TypeScript | 350 errors; ratchet 350 ≤ 351 (not error-free) | `350 errors; ratchet 350 ≤ 351 (rerun after the UI edit: 350)` |
| Vitest | 141/141 files, 4,322/4,322 (on d27010f4; a545bdb3 adds Gemini's file) | `142 files / 4,328 tests: 4,326 passed; 2 timing tests failed under load (pcv1-refinement3 5.5 s timeout, math-evaluator performance budget) and passed 56/56 when re-run alone` |
| Oracle | pass | `pass` |
| My suites | ws-acceptance 31/31; containment 18/18; Term periods 13/13; df21 47/51 (exactly the 4 DEFECT tests flipped) | ws-acceptance-fix 32 passed + 4 DEFECT tests skipped; Gemini's 3 finance suites pass |

**Rules emulator: NOT RUN locally** (no Java, without the owner's direct approval in this session). For the successor, the emulator suite must run in CI after push.

**Deployment status:**
- *Promotion:* none was done by me.
- *Rules deploy, functions deploy, activation:* none.

## 17. Outstanding findings and limitations

- **AUD-FIN-44 (High):** fixed on the successor. Emulator confirmation is needed in CI.
- **AUD-FIN-45, AUD-FIN-46 (Medium):** fixed on the successor (EXEC).
- **AUD-FIN-47 (Medium, JOINT_REVIEW):** the receipt-only reversal bypass. Mitigated by the Director alert; not changed.
- **AUD-FIN-48, AUD-FIN-49 (Low):** open.
- **AUD-FIN-50 (VERIFICATION_REQUIRED):** no authenticated browser UAT.
- **AUD-FIN-36 (owner):** App Hosting auto-rolls out every push to fixed-version.
- **AUD-FIN-37 (Low, owner):** a dedicated signing secret is required.
- **Limitations:**
  - the in-memory Firestore stand-in does not retry contended transactions;
  - large multi-receipt reversals were not emulator-tested against expression limits;
  - no production data was inspected.

## 18. Owner operational acceptance (UAT checklist, non-production school)

Use the successor build, the successor rules and synthetic pupils.
1. **Cashier (Accountant role, not admin):**
   - open a till and take GH₵200 on a GH₵500 bill; the receipt prints;
   - immediately reverse it from the same open till; it must succeed and the bill must show GH₵500 owed;
   - the Director sees a high-risk review.
2. **Submit the till.**
   - On a receipt from the submitted till, the cashier's "Request reversal" must require a reason and the bill must still show GH₵300 owed.
   - The Director approves; the bill shows GH₵500 and the receipt shows "[REVERSED]" on the statement.
   - Repeat with Reject: the bill shows GH₵300.
3. **Edit Bill:**
   - as Accountant, change an unpaid manual bill 450 → 500 with a reason; the Director sees "increased";
   - try a schedule-generated bill's amount (refused) and its description (allowed);
   - as Administrator, reduce a paid bill; the Director sees a high-risk review.
4. **Director's review list:** opening an item does not clear it; only OK or Query changes its status.
5. **Copy fee schedules** to the next term where a class rate is keyed by class name.
   - The Draft shows "Review Required".
   - "Resolve & Approve" shows the remap plan, and after approval that class bills the copied rate.
6. **Students without bills:**
   - a pupil with no Tuition bill appears;
   - a pupil with a full exemption does not;
   - a withdrawn pupil does not.
7. **Term Bill and statements:** Summary and Detailed Term Bills (individual and bulk print) are unchanged for a pupil with arrears.

## 19. Production configuration checklist (owner, no secret values in chat or Git)

1. **AUD-FIN-36:**
   - In the Firebase console (App Hosting, backend `studio`) and in Vercel, confirm which deployment serves `gam-it-service.app`.
   - Disable automatic rollout for `fixed-version`, or accept that every push goes live there.
   - Record the commit currently live.
2. Set a dedicated random `BILLING_PREVIEW_SIGNING_SECRET` (32+ bytes) in **every** serving environment (Vercel production and App Hosting). Do not reuse service-account material.
3. Keep `GAM_EDU_ENABLE_BULK_BILLING_POST` unset or `false`.
4. Before the rules deploy, record the currently deployed rules (console history) for rollback.
5. Confirm that no bill is in `Pending Reversal` at deploy time, or note their IDs for reconciliation.

## 20. Deployment sequence (assessment of Gemini's proposal)

Gemini's order (app → rules → functions) is **acceptable only with these conditions**:
- disabling bulk billing does not protect Edit Bill, reversals or dashboard figures;
- auto-rollout may already have changed the app (AUD-FIN-36).

1. **Out of hours, announce a short freeze:** no reversals, bill edits or fee-schedule approvals during the window. Payments may continue.
2. **Promote the accepted application commit** (the successor, once CI is green) with bulk billing disabled.
   - The new app writes Edit Bill through the route, so it works under both old and new rules.
3. **Deploy the successor Firestore rules** (verify LF SHA-256 `b6e7df7035711cc97266dbc26b5b5b53ceaa4468254163a116f9e6d58f6cd919`). **Do not deploy the a545bdb3 rules (AUD-FIN-44).**
   - Ask staff to refresh their browsers; old tabs lose direct Edit Bill.
4. **Deploy the Cloud Functions immediately afterwards**, in the same window, from the same commit (committed `functions/lib` equals the build).
   - Until this step, dashboard totals exclude Pending Reversal balances while Accounts includes them.
5. **Reconciliation check (read-only):**
   - for one school, compare the dashboard summary with Accounts → Student Billing totals;
   - the difference must be GH₵0.00 once the aggregators have recomputed.
   - Any full summary rebuild is an owner decision.
6. **Rollback:**
   - re-promote the previous Vercel deployment;
   - redeploy the recorded rules and the previous functions.

   Data written under the new version (corrections, reviews, resolutions) stays valid under the old code, and no migration is needed.

## 21. Release recommendation

- **Do not release a545bdb3** (AUD-FIN-44 High; AUD-FIN-45/46 Medium).
- **Recommend** the corrective successor `a782970e7517ef96cff6bc95be760bf96f7b31f9` for integration into `fixed-version` after:
  1. the owner approves pushing it;
  2. exact-SHA CI is green, including the rules emulator job;
  3. AUD-FIN-47 is scheduled for JOINT_REVIEW (it does not block, given the Director alert);
  4. owner UAT (section 18) and the configuration checklist (section 19) are completed.
- **Technical acceptance:** conditional on item 2.
- **Operational acceptance:** pending owner UAT.
- **Production readiness:** pending the owner's configuration.
