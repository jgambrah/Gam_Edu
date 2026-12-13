# GAM EDU — Final Independent Finance Successor Verification

**Auditor:** Claude (Independent Auditor and Corrective Engineer)
**Date:** 2026-12-13
**Revision audited:** `fixed-version` at `df21e30163ff456fc54182d1e439c2f403807c58`
**Emergency containment commit:** `0d02599b7c3bd258af4218c1f11ff024770b322e` (parent `1d7821e3`, UAT-03/04 development checkpoint)
**Previous audited checkpoint:** `3f91cc31` (verdict NOT ACCEPTED; evidence `audit/finance-final-2026-12-12` at `9dd9801b`)
**Scope rules observed:** no merge, no deployment, no rules or functions deployment, no production data read, no bulk-billing activation, no historical remediation. All mutation tests used synthetic records in an in-memory Firestore stand-in or Gemini's emulator tests as executed by GitHub Actions.

Evidence types used below:
- **EXEC**: I executed it myself on the named commit.
- **CI-EXEC**: GitHub Actions executed it (public API job and step conclusions). Not re-run by me (no Java runtime here).
- **SRC**: source inspection only.
- **DEV**: developer evidence (Gemini's reports or scripts that no CI job runs). Not used to close any finding.

---

## 1. Verdict summary

| # | Dimension | Verdict |
|---|---|---|
| 1 | Emergency containment (`0d02599b`) | **EFFECTIVE — suitable for immediate manual promotion, preferably as the `df21e301` app build** (conditions in §2.4) |
| 2 | Calculation accuracy | **PASS** for every tested amount (GH₵0.00 differences); one review-gate gap (AUD-FIN-42, Medium) |
| 3 | Classification and reconciliation | **NOT ACCEPTED** — Pending Reversal removes a valid receivable before authorisation (AUD-FIN-40, High); `voided` flag treated inconsistently (AUD-FIN-39) |
| 4 | Security and tenant isolation | **PARTIALLY ACCEPTED** — AUD-FIN-32, 24, 33, 35 closed; AUD-FIN-02 residual (`voided`, free-form `status`) |
| 5 | Operational compatibility and usability | **NOT ACCEPTED for the rules deployment** — the new rules block the existing Edit Bill correction workflow and no server correction route exists (AUD-FIN-41, High) |
| 6 | Production release readiness | **NOT READY** for rules, functions, rebuild or bulk activation. App-only containment promotion may proceed. |

Release blockers: AUD-FIN-40, AUD-FIN-41, AUD-FIN-39 (rules part), AUD-FIN-36 (production state unverified).

Against the owner's acceptance bar:
- **100% financial accuracy:** met. Every computed amount matched, with GH₵0.00 differences.
- **>95% in quality dimensions:** not met for classification and for operational compatibility.
- **No release blockers:** not met.

Of the ten mandated findings:
- 8 closed: 32, 21 (except Pending Reversal), 24, 25, 33, 34, 35, 03 and 28.
- 1 partially resolved: 02.
- UAT-03/04 safeguards are partially resolved.
- New: 2 High, 2 Medium, 1 Low (AUD-FIN-39 to 43).

---

## 2. Emergency containment — `0d02599b` (reported first, as requested)

### 2.1 What changed
- **Post route:** `mode` is `single` only when exactly `'single'`; anything else is bulk. Single mode calls `validateSingleModeScope` (400 for non-`selected` scope, ≠1 student id, duplicated id, any `classIds`, any `resumeBatchId`). Bulk returns 503 unless `GAM_EDU_ENABLE_BULK_BILLING_POST` is `true`. Request-level `isOpeningBalance` is no longer passed.
- **Service:** it re-validates single scope. It rejects a preview that resolves to more than one student uid. The signed preview token and the matching preview hash are now **mandatory for every fresh post**, single and bulk (AUD-FIN-24). Opening-balance flags are derived only from a validated `opening_balance` / `Arrears B/F` line without a schedule (AUD-FIN-33).
- **Single Student form:** obtains a server preview, and its token, before posting.

### 2.2 Independent executed tests (EXEC, real Next.js route handlers + real service, synthetic data)
`ws-successor-containment.test.ts`: **18/18 pass on `0d02599b` and 18/18 on `df21e301`**.

| Attack or flow (gate unset) | Result |
|---|---|
| single + school scope / class scope / 2 students / duplicated id / selected+classIds / resumeBatchId / empty id | 400, **0 records** each |
| `mode: 'SINGLE'` (case variant) | treated as bulk → 503, 0 records |
| bulk with a valid confirmed preview | 503, 0 records |
| batch reversal, Director | 503 |
| single without preview token | 409, 0 records |
| single with another user's token / tampered hash / forged expiry / token after 16 min | 409, 0 records |
| preview confirmed for student 1, posted for student 2 | 409, 0 records |
| request-level `isOpeningBalance: true` on a scheduled tuition charge | posted as `Tuition Fee`, `isOpeningBalance=false` |
| legitimate single post | 200, exactly 1 bill, GH₵400.00 (class rate) |
| repeat of the same single post | still 1 bill (duplicate lock) |
| legitimate opening balance via single mode | `Arrears B/F`, opening and carry-forward flags true, GH₵250.00 |
| gate `true` + confirmed bulk preview | 200, 3 bills (the control works in both directions) |

The previous executed repro of AUD-FIN-32 (3 bills posted with the gate off) now fails as required (see §6).

The only other server route that writes `financialRecords` is the Paystack webhook (`/api/webhooks/school-fees`). It records payments and does not create obligations. Client-side creation of scheduled or tuition bills is already denied by rules (CI-EXEC, unchanged ruleset at `0d02599b`).

### 2.3 Containment caveats
1. **`0d02599b` was never built by CI.** The GitHub API lists no workflow run for it. Locally the TypeScript ratchet **fails: 356 > 351** (EXEC). The five new errors are four in its own test file plus `billing-post-service.ts:384/386` (`preview.summary.totalTargetedStudents` does not exist). That makes the service's "resolved to >1 students" count check dead code. Containment is unaffected: `validateSingleModeScope` plus the unique-`studentUid` check still enforce one student (EXEC). `df21e301` fixes the property name and is CI-green.
2. On `0d02599b` the full unit suite passed 4,295 of 4,296 tests (EXEC). The single failure is a story-library UI test that timed out at 5.04 s while TypeScript ran in parallel. It is unrelated to finance; see §7 for the re-run.
3. **Promoting `0d02599b` also ships the UAT-03/04 features from `1d7821e3`**: the tier disclosure, and Copy Fee Schedules, which creates schedule documents only and never bills (EXEC, §4.2).
4. The ruleset at `0d02599b` equals `3f91cc31` (blob `291d6a0c`). Containment covers the server bulk path only. The client-side AUD-FIN-02 residual stays until a rules deployment.

### 2.4 Containment verdict and conditions
**Effective.** Server-side scope, authorisation, preview confirmation and the release control are enforced consistently. The disabled control prevents bulk posting and batch reversal. Legitimate single-student billing stays restricted and functional.

Recommendation: promote the **`df21e301` Vercel build** rather than `0d02599b`. It contains the same containment code, passes CI, and fixes the ratchet regression. Its other app-side changes are safe before rules and functions are deployed (§8).

Before and after promotion the owner should:
- (a) confirm in Vercel Production environment variables that `GAM_EDU_ENABLE_BULK_BILLING_POST` is absent or not `true`;
- (b) set a dedicated `BILLING_PREVIEW_SIGNING_SECRET` (AUD-FIN-37);
- (c) after promotion, perform one synthetic single-student charge on a test school and confirm that a bulk post attempt returns 503.

---

## 3. Financial record protection (rules) — `df21e301`

- **Hash and identity (EXEC):** `firestore.rules` and `src/firestore.rules` are the same git blob `644d7cd2`. The SHA-256 of the LF blob content is **`5ae2c0e9225e3aa198bd1d1b4eafa53cb430cb8ad959d85e777e2f07916c761b` — matches**. A Windows CRLF working copy hashes `a6cbd1d6…`; use the LF blob for any console comparison.
- **New controls:**
  - `billCoreFieldsUnchanged()` freezes billedAmount, grossAmount, discountAmount, type, studentId, academicYear, term, termId, isArchived, isOpeningBalance, isCarryForward, batchId, billingKey, scheduleId, scheduleVersion and occurrenceKey for finance roles.
  - `billStatusTransitionAllowed()` refuses client moves to Reversed, Void, Voided, Cancelled and Canceled.
  - Admin delete now also requires no `batchId` and no `billingKey` (AUD-FIN-35).
- **CI-EXEC** (run 49028944163, job `rules`: success; step "Security rules tests (emulators…)": success; step "The two firestore.rules copies must be identical": success). Gemini's `tests/rules/billing-server-enforcement.rules.test.ts` covers:
  - each frozen field and the four reversal statuses denied for Accountant and Director;
  - payment+receipt, Pending Reversal request, Director rejection, Director waiver, credit allocation and teacher daily void/restore allowed;
  - Director and Accountant cannot delete paid, part-paid or server-posted bills;
  - server-only feeSchedules, billingBatches and billingLocks.
- **Compatibility matrix (my assessment):**

| Workflow | Status | Evidence |
|---|---|---|
| Payments and receipts (cash, split) | compatible | CI-EXEC |
| Paystack | unaffected (Admin SDK) | SRC |
| Credit allocation | compatible | CI-EXEC |
| Director waivers | compatible | CI-EXEC |
| Payment-reversal request / rejection | compatible | CI-EXEC |
| Payment-reversal approval (`handleApproveReversal`: amountPaid down + `-REV` receipt + status from `standardStatus`) | compatible by source; never moves the *bill* to Reversed | SRC |
| Daily canteen/transport create, void, restore | compatible | CI-EXEC |
| Termly canteen/transport and library fines create | compatible | CI-EXEC |
| **Bill correction (Accounts → Edit Bill writes billedAmount/type/term/termId)** | **blocked for every non-daily bill; no server route replaces it** | SRC (`accounts/page.tsx` 495-560; `/api/finance/*` has no correction route) → **AUD-FIN-41** |
| Batch reversal of server-posted bills | server route, gated off | EXEC |

- **Remaining gaps (AUD-FIN-02 residual → AUD-FIN-39):**
  - `voided` is not in the frozen list. An Accountant can set `voided: true` on any Tuition bill through the general finance branch. The functions aggregator, Director dashboard ledger, credit allocation and reconcile then drop it, while the Term Bill still charges it (EXEC classification test; rules effect by SRC).
  - `status` is free-form apart from the four reversal values. An Accountant can mark an unpaid bill `Paid` without a payment, which hides it from `refreshOpenDebts` (`where('status','!=','Paid')`). They can also set `Pending Reversal` on a bill that has no receipts, which removes it from every receivable total (AUD-FIN-40).
- **Pre-existing, Low:** `dailyVoidOrRestoreOnly()` lets academic roles set any `billedAmount` on a daily levy, not only 0 or the saved original. Record it for Gemini; not a blocker.

---

## 4. Calculation accuracy and UAT-03/04 — `df21e301`

### 4.1 UAT-03 (EXEC, `ws-successor-df21.test.ts`, 14/14 as written)

| Scenario | Expected | Result |
|---|---|---|
| KG 1 by classId | 500.00 | 500.00 |
| Nursery 2 by class name | 500.00 | 500.00 |
| Primary 1 (default) | 450.00 | 450.00 |
| KG 1 with 25% approved concession | 500 − 125 = 375.00 | 375.00 |
| Student whose class document is deleted | needs review | needs_review |
| Class rate vs boarding rate differ | needs review | needs_review |
| **Section rate vs boarding rate differ (no class rate)** | needs review | **eligible at 900.00, silent** → AUD-FIN-42 |
| Single (×4) vs bulk totals | identical | identical; Σ 1,825.00, difference 0.00 |
| Bulk after singles | no duplicates | 4 bills total |

### 4.2 UAT-04 Copy Fee Schedules (EXEC)

- **History preserved:** the source schedule is byte-identical after the copy.
- **Destination record:** termId, term, effectiveDate (`2027-04-20`, as supplied), status Draft, `copiedFromScheduleId`, and an approval history entry "Copied as Draft".
- **Zero student obligations:** 0 `financialRecords`.
- **Duplicates:** a repeated copy creates 0 more destinations; a concurrent copy leaves exactly 1 destination. The deterministic id plus `tx.create` makes the loser fail; Firestore retries it and it then skips.
- **Copy & Approve controls:** Accountant 403; Director without confirmation 400; Director when a class rate would be dropped 400 and nothing written.
- **Defect (AUD-FIN-42 b):** a Draft copied with a dropped (deleted) class rate stores no trace of the dropped ids or of a pending review. A later ordinary **Approve** of that Draft succeeds with no gate (200, `classAmounts` reduced to the surviving class). The "drop invalid class" safeguard can therefore be lost in a two-step copy-then-approve. The warning is shown only in the copy dialog.
- **Note (Low):** when no effective date is supplied, the destination effective date defaults to the copy day rather than the destination term's start. The UI also defaults to today. This is acceptable only if staff set it deliberately; record it for Gemini.
- **Not CI-executed:** `scripts/verify-uat03-uat04-emulator.ts` is not run by any CI job. I treat it as DEV evidence and do not rely on it.

### 4.3 Math oracle and full suites
See §7.

---

## 5. Aggregation and accounting — `df21e301`

- **Shared definitions (SRC + EXEC via compiled lib):**
  - `functions/src/dashboard-aggregators.ts` now has `isInactiveFinancialRecord` (archived, `voided`, Pending Reversal, Reversed, Void/Voided, Cancelled/Canceled) and `isOpeningBalanceRecord` (flags or `Arrears B/F` / `Opening Balance` type).
  - Both are applied in the full rebuild (`recalculateSchoolFinancials`), the per-bill trigger (`onFinancialRecordWrite` `parts()`), `ledgerBalance`, `recordContribution` and `termBillingKey`.
  - **Compiled `functions/lib` matches the source:** I rebuilt it with `tsc`, and `dashboard-aggregators.js` and `index.js` are identical after LF normalisation (EXEC). This matters because `firebase.json` has no predeploy build, so the committed `lib` is what deploys.
- **Reversed / void / cancelled / archived:** excluded identically by the client ledger and the functions aggregator (EXEC, 400.00 = 400.00).
- **Opening balances (AUD-FIN-34):** counted in receivables (gross 750.00) and excluded from `performance.billed`, functions `billed`, per-year and per-category collection denominators (500.00) (EXEC). Collection ratios now use new-period billed and paid on both sides. Opening-balance payments are also excluded from the numerator in the functions aggregator (`billPaidTotal` skips opening records) (SRC). Consistent.
- **No competing writer (AUD-FIN-28):** `reconcileSchoolDashboardSummary` now writes only `lastBillingBatchId` and `lastBillingReconciledAt`. Totals set by the aggregator survive a billing post (EXEC).
  - Its computed totals are now unused (dead code). Cosmetic.
- **Full rebuild versus incremental:** both paths use the same two predicates and the same `ledgerBalance` (SRC). The functions run on the firebase-functions runtime and I did not execute them. **Not independently verified by execution.**
  - One known divergence path: `refreshOpenDebts` reads only `status != 'Paid'`, while the full rebuild reads amounts. A bill whose `status` is `Paid` but whose balance is positive (possible through AUD-FIN-39) is counted by one and not the other.
- **Pending reversal (AUD-FIN-40, High):** the client "Request Reversal" action is a request to reverse *receipts* on a bill. It sets the bill's status to `Pending Reversal` and leaves billedAmount and amountPaid unchanged. Every ledger then drops the bill: Term Bill, finance summary, statement, credit allocation, analytics, `financials.ts`, functions aggregator, reconcile.
  - On a GH₵500 bill with GH₵200 paid, the GH₵300 receivable disappears from the Director dashboard and the student balance until the Director acts (EXEC).
  - This contradicts the owner's requirement that a pending reversal must not remove a valid receivable before authorisation.
  - The correct treatment is to count the bill as Active at its current amounts until the Director approves. Approval then raises the balance by the reversed receipts.

**Classification verdict: NOT ACCEPTED** until AUD-FIN-40 is corrected and `voided` is protected or treated consistently (AUD-FIN-39).

---

## 6. Closure status of the mandated findings

| ID | Title (short) | Status @df21e301 | Evidence |
|---|---|---|---|
| AUD-FIN-32 | Release-gate bypass via single mode | **Closed** | EXEC 18/18 (both commits); old repro now fails as required |
| AUD-FIN-02 | Client updates of core bill fields | **Partially resolved** | CI-EXEC rules tests; SRC: `voided` and free-form `status` remain (AUD-FIN-39) |
| AUD-FIN-21 | Aggregator counts reversed/void | **Closed for reversed/void/cancelled/archived**; the Pending Reversal treatment is re-raised as AUD-FIN-40 | EXEC (compiled lib), rebuild parity EXEC |
| AUD-FIN-24 | Preview token optional | **Closed** | EXEC (missing, foreign, tampered, expired → 409) |
| AUD-FIN-25 | Custom-charge alias bypass | **Closed** (see §7 repro rerun) | EXEC |
| AUD-FIN-33 | Request-level opening-balance relabel | **Closed** | EXEC |
| AUD-FIN-34 | Opening balance in performance | **Closed** in client ledger and functions; functions not yet deployed | EXEC + SRC |
| AUD-FIN-35 | Admin delete of server-posted bills | **Closed** | CI-EXEC rules test; SRC |
| AUD-FIN-03 | Duplicate model (aliases, voided) | **Closed** (see §7) | EXEC |
| AUD-FIN-28 | Two dashboard writers | **Closed** | EXEC |
| UAT-03 safeguards | — | **Closed except section-vs-category review** (AUD-FIN-42 a) | EXEC |
| UAT-04 safeguards | — | **Partially resolved** (AUD-FIN-42 b) | EXEC |

---

## 7. Regression and CI evidence

### 7.1 Local CI-equivalent checks (EXEC)

| Check | `0d02599b` | `df21e301` |
|---|---|---|
| Lockfile sync | OK | OK |
| TypeScript (raw `tsc`, ratchet baseline 351) | **356 — ratchet FAILS** | **350 — pass** (same as `3f91cc31`) |
| Full unit suite | 4,295/4,296. One story-library UI timeout (5.04 s) under parallel load; that file re-run alone: 15/15 | **140/140 files, 4,304/4,304 tests**. Local process exit 1 is the known Windows `vitest-worker onTaskUpdate` teardown timeout; CI's Linux exit-code-0 step succeeded |
| Independent math oracle | ORACLE_PASSED (0/0/0/0) | ORACLE_PASSED (0/0/0/0) |
| Rules copies identical, LF SHA-256 | blob `291d6a0c` (unchanged from `3f91cc31`) | blob `644d7cd2`, **`5ae2c0e9…761b` matches** |
| Functions `lib` = `tsc` build of `functions/src` | — | identical |
| My containment tests | 18/18 | 18/18 |
| My successor tests (UAT-03/04, classification, reconcile, AUD-FIN-25/03 with valid tokens) | — | **20/20 as written**. 5 assert the defects in §4–§5 (they will fail once corrected); 15 assert required behaviour |

**AUD-FIN-25 and AUD-FIN-03 re-tests (EXEC, valid tokens).**
- An Accountant custom charge typed "Tuition", "School Fees", "Tuition Fees" or "tuition fee" for GH₵5,000, while an Approved "Tuition Fee" schedule exists, posts **0 records** in each case.
- A legacy same-term bill typed "Tuition" makes the scheduled "Tuition Fee" a `duplicate_conflict`. A `voided:true` zero legacy bill does not block.
- A Director can still post a genuinely different ad-hoc charge with justification (1 record, GH₵120.00), so the control is not over-blocking.

My earlier repro suites (ws-a, ws-b, ws-b3, ws-final) post without preview tokens. On `df21e301` they now stop at the mandatory-token 409 before reaching the condition they test, so they are no longer a valid probe. I replaced them with the token-valid tests above rather than counting their failures as closures.

### 7.2 GitHub Actions and deployments (CI-EXEC, public API, generic client)
- **`df21e301`:** workflow run **49028944163** "Foundation verification" (push), completed **success**.
  - Jobs `verify`, `rules`, `e2e-python-sandbox` and `e2e-physics-workbench` all succeeded.
  - Key steps: security/architecture/enrichment tests; full suite (Linux exit-code 0); math oracle; TypeScript ratchet; rules emulator tests; rules copies identical — all success.
  - Check-runs: the above plus "Vercel Preview Comments" success and "App Hosting - Rollout (gamedu-69888475-f5783/us-central1/studio)" success.
  - Commit statuses: Vercel success at 2026-12-12T21:34:27Z (an earlier build "Canceled by Ignored Build Step"); a further Vercel deployment **pending** at 2026-12-13T06:27:14Z.
- **`0d02599b`:** **no workflow run, no check-runs, no statuses.**
- **Production:** not verified. That is owner-only, through the Vercel and Firebase consoles (AUD-FIN-36).

---

## 8. Release and deployment

### 8.1 What is and is not deployed by a push
- **Vercel:** a push builds a preview; production requires manual promotion (repository policy).
- **Firebase App Hosting:** the check-run "App Hosting - Rollout (gamedu-69888475-f5783/us-central1/studio)" succeeded for `df21e301`, so `fixed-version` **auto-rolls out** to the `studio` backend. If that backend serves any real users, `df21e301` app code is already live there without manual promotion (AUD-FIN-36). `apphosting.yaml` sets no `GAM_EDU_ENABLE_BULK_BILLING_POST`, so bulk stays off there unless it is set in the console. The owner must confirm in the Firebase console whether `studio` serves production traffic, and its environment.
- **Firestore rules and Cloud Functions** are **not** deployed by a push. They need `firebase deploy --only firestore:rules` and `firebase deploy --only functions`. Functions deploy the committed `lib`, because there is no predeploy build; it is verified identical to the source.

### 8.2 Is the reported sequence safe?
Gemini's sequence is app → rules → functions → summary reconciliation → bulk activation. It is unsafe as given in one respect: **deploying rules before a server correction route exists breaks Edit Bill (AUD-FIN-41).** The safest actual sequence:

| Step | Action | Pre-condition | Rollback |
|---|---|---|---|
| 0 | Promote `df21e301` app build (containment) | Gate env absent; dedicated signing secret | Re-promote previous Vercel deployment |
| 1 | Gemini corrects AUD-FIN-39/40/41/42; Claude re-verifies; app release containing the server correction route and Pending Reversal treatment | CI green; independent re-verification | Re-promote previous deployment (old rules still allow client edits, so old UI keeps working) |
| 2 | Deploy rules. The hash will differ from `5ae2c0e9…` once G1/G3 change the rules; re-verify the new LF blob hash | Step 1 live, so the UI no longer writes core fields directly | Re-release prior ruleset in the Firebase console (keep blob `644d7cd2` / `291d6a0c` text) |
| 3 | Deploy functions | Step 2 done; functions build verified | Redeploy functions from the previous commit's `lib` |
| 4 | Controlled per-school recalculation of `dashboard_summaries` / `studentBalances` | Separate owner approval; export both collections first; compare old against new per school and explain each difference by the new rules (opening balance out of performance; inactive statuses out) before accepting | Restore the exported documents |
| 5 | Enable `GAM_EDU_ENABLE_BULK_BILLING_POST=true` | Steps 0-4 accepted; one synthetic bulk run on a test school; AUD-FIN-29 (non-transactional reversal) accepted or fixed | Unset the variable and redeploy (bulk returns 503 at once) |

Deploying the app first is safe:
- `reconcileSchoolDashboardSummary` no longer writes totals, so the deployed (old) functions remain the single writer.
- The client ledger's opening-balance treatment only affects on-screen performance figures.
- Until step 3, the dashboard figures from the old functions still include opening balances and count Reversed bills, so client and dashboard figures can differ in the meantime. Communicate this to the owner rather than rebuilding early.

---

## 9. Historical financial impact — strengthened diagnostic plan

Gemini's plan is not in the repository. The existing read-only tool is `scripts/billing-integrity-diagnostic.ts`. It covers `classId: "all"`, invalid classes, duplicates, termId and attribution, but **not pricing correctness**, and its `IGNORED_STATUSES` omits `void` and `pending reversal`. Requirements for a UAT-03 historical pricing diagnostic:

1. **Read-only, emulator by default.** Production only with `--owner-approved-production` *and* a fresh written owner approval naming the school(s). Write the output to a local file only, with no Firestore writes and no aggregate rebuild.
2. **Price each bill against what applied at billing time, never today's rates:**
   - schedule: the bill's `scheduleId` + `scheduleVersion` (superseded versions are kept with status `Superseded`/`Inactive`);
   - class: the bill's stamped `classId`, not the student's current class;
   - concessions: `serviceArrangements` approved and effective on the bill's `createdAt`;
   - overrides: `isOverride`/`overrideReason`/`pricingBasis` recorded on the bill.
3. **Classify every bill into exactly one bucket:**
   - **Confirmed discrepancy:** server-posted bill with schedule id and version present, schedule version found, class stamped, no override or concession explaining it, and a recomputed net different from `billedAmount` by more than 0.009.
   - **Potential discrepancy:** legacy or client-created bill without schedule reference whose amount differs from the schedule then in force for the term and stamped class; or the stamped class differs from the class at the time of billing as recorded in student history.
   - **Unavailable evidence:** schedule version missing, class not stamped, or concession effective dates unknown. Report it; draw no conclusion.
   - **Consistent:** reported as a count only.
4. **Exclude** archived, reversed, void, voided, cancelled and `voided:true` bills from discrepancy totals. List Pending Reversal bills separately (they are live receivables).
5. **Output per school:** counts and GH₵ totals per bucket and class, plus the list of record ids. Never present potential discrepancies as owed amounts.
6. **No remediation by script.** Any correction is a separate owner-approved change: an individual audited correction through the server correction route (AUD-FIN-41), never modify/delete/recreate in bulk. Rebuild aggregates only under §8.2 step 4.

---

## 10. Requirements for Gemini (narrowly scoped)

- **G1 (AUD-FIN-40, High):** treat `Pending Reversal` as an active receivable at current amounts in every ledger, including the functions aggregator, `ledgerBalance`, `term-bill`, `finance-summary`, statement, credit allocation, analytics, `financials.ts` and reconcile. Only Reversed, Void(ed), Cancelled, archived and `voided:true` are inactive. Rules: allow `Pending Reversal` only when the bill has `amountPaid > 0`. Add a parity test: client ledger = functions `recordContribution`.
- **G2 (AUD-FIN-41, High):** add an authenticated, audited server route for bill corrections (finance staff with reason; Director review entry; `editHistory`; recalculated status). Switch Edit Bill to it, then keep the frozen fields frozen in rules. An emulator rules test must show that the old client edit is denied and the route works.
- **G3 (AUD-FIN-39, Medium):** add `voided` (and `voidReason`, `originalBilledAmount`) to the frozen list outside the daily void/restore branch. Restrict client `status` to values consistent with amounts, at minimum refuse `Paid` when `amountPaid + waiverAmount < billedAmount`. Make `term-bill` honour `voided:true` the same way, or document why not.
- **G4 (AUD-FIN-42, Medium):**
  - (a) flag section-vs-category rate conflicts as needs review, like class-vs-category;
  - (b) persist `droppedClassIds` and `requiresReview: true` on a copied Draft, and refuse `approve` until a Director confirms the reviewed class rates (or re-copies);
  - (c) default the destination effective date to the destination term start.
- **G5 (AUD-FIN-37, Low):** fail closed when `BILLING_PREVIEW_SIGNING_SECRET` is absent in production.
- **G6:** make CI run on every commit pushed to `fixed-version` (`0d02599b` had no run and fails the ratchet), and run `scripts/verify-uat03-uat04-emulator.ts` in the `rules` job.
