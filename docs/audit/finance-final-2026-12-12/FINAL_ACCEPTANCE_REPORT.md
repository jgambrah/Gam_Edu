# GAM EDU: Final Independent Finance Acceptance Audit
- Candidate: `fixed-version` at `3f91cc313dc7465825efb5179068a55135e0cdce`.
- Auditor: Claude (Independent Auditor and Corrective Engineer). Date: 2026-12-12.
- Synthetic data only. No production record was read or changed. Nothing was merged, deployed, promoted or enabled.

Evidence types:
- **EXEC**: executed independently by Claude.
- **CI**: executed by GitHub Actions on this SHA. Only conclusions are visible; logs need authentication.
- **DEV**: developer-reported.
- **CODE**: established by code reading.
- **NOT RUN**: needs the local Firestore emulator. Java is not installed.

## 0. Headline
**NOT ACCEPTED for live bulk billing activation.** Three High findings remain open:

| ID | Finding | Evidence |
|---|---|---|
| **AUD-FIN-32 (new)** | **The release gate can be bypassed.** `/api/finance/billing/post` gates only `mode: "bulk"`. A `mode: "single"` request with `targetScope: "school"` posted a whole-school batch with `GAM_EDU_ENABLE_BULK_BILLING_POST` unset. No preview confirmation was needed, and an Accountant role was enough. | EXEC (route-level test, 3/3 bills posted). Production exposure depends on which commit is live (AUD-FIN-36). |
| **AUD-FIN-02 (residual)** | **Client bill updates are unrestricted.** The rules still let any finance role change `billedAmount`, `type`, `status`, term fields and `isArchived` on any existing bill. The ledgers now drop `Reversed`/`Void`/`Cancelled` bills, so a status edit is an unaudited write-off. Approved scheduled amounts can be edited without authorisation or audit. | CODE; emulator probe NOT RUN |
| **AUD-FIN-21 (residual)** | **The cloud aggregator still counts reversed and voided bills.** `functions/src/dashboard-aggregators.ts` is unchanged, so the Director dashboard and the per-student balance index count these bills as billed and owed, while term bills and statements exclude them. | EXEC (client side), CODE (functions) |

The release gate itself defaults closed and works for bulk posting and reversal (EXEC). Most earlier B3 defects are fixed (section 3).

## 1. Identity and integrity
- **Commit identity verified:**
  - `origin/fixed-version` = `3f91cc31`;
  - its parent `adf1dd97` and `cb86c1b0` are ancestors;
  - `648e2a5d` (Workstream A corrections) and `f5c45489` (B3) are integrated;
  - the purge retirement is re-committed as `02e60634`;
  - `package-lock.json` is unchanged from `cb86c1b0`.
- **Rules identity verified (EXEC):**
  - both `firestore.rules` and `src/firestore.rules` are the same git blob `291d6a0c`;
  - SHA-256 of the committed (LF) content = **`79a7eeaf4946eb23a02b8f7e1a0bbc37578a82403958d4fe8c1765658a68d1a1`**, as required;
  - a Windows CRLF checkout hashes differently (`346ee0f9…`), so deploy rules from a LF checkout or from CI.
- **Production rules: UNVERIFIED.** There is no authorised read-only access.
- **Production commit: UNVERIFIED.** A public read-only GET shows production now serves the **retired** purge page, so the purge containment is live.
- **Deployment signals for this SHA** (GitHub public API):
  - Vercel: preview "success" at 19:23:08Z, then a further "Vercel" deployment "pending" at 19:30:48Z;
  - a Firebase **App Hosting rollout** check-run (`gamedu-69888475-f5783/us-central1/studio`) succeeded. It suggests `fixed-version` deploys automatically to an App Hosting backend. The owner must confirm whether that backend serves users (AUD-FIN-36).

## 2. Verification runs
| Run | Result | Type |
|---|---|---|
| Lockfile sync | ok | EXEC |
| TypeScript | tsc exit 2 (errors exist), **350 ≤ 351**, no new diagnostics vs `cb86c1b0` (350) | EXEC |
| Full vitest | **138/138 files, 4,285/4,285 tests**; 2 `vitest-worker onTaskUpdate` timeouts (Windows load, seen on every earlier run) | EXEC |
| Math oracle | passed, 0 discrepancies | EXEC |
| Rules copies identical | yes | EXEC |
| Ratchet false-pass (AUD-FIN-31) | **Fixed.** With `npx` unavailable the ratchet exits 2 ("INCONCLUSIVE"). Residual Low: `--input` of an empty file still passes, but CI uses live mode. | EXEC |
| Prior audit repros on `3f91cc31` (ws-a, ws-b, ws-b3: 44 tests) | 14 former DEFECT/GAP tests now fail = **fixed**; the rest are mapped in section 3 | EXEC |
| Final repros `ws-final-independent` | **16/16 as written** (route-level gate, UAT-02, expiry, closed term, legacy coexistence) | EXEC |
| GitHub Actions run 49015595601 (push, `fixed-version`) | success. Jobs: verify, rules (Java + emulator: "Security rules tests" success; "rules copies identical" success), e2e-python-sandbox, e2e-physics-workbench | CI |
| Local emulator rules tests, mutation probes | **NOT RUN** (no Java) | — |

## 3. Prior findings at `3f91cc31`
The full detail is in `FINAL_DEFECT_REGISTER.csv`: one row per ID, with no duplicates.

| Status | IDs |
|---|---|
| **Closed** | 04, 05, 06, 07, 09, 22, 23, 26, 27, 31 |
| **Partially corrected** | 01, 03, 10, 20, 24, 25, 30 |
| **Open** | 02 (High), 21 (High), 08, 11, 12, 13, 14, 18, 19, 28, 29 |
| **Not verified** | 15 (developer only), 16, 17 |
| **Regressed** | none. The fix to 21 widened the impact of 02 (status edits now hide debt). |

## 4. New findings
| ID | Sev | Finding | Evidence |
|---|---|---|---|
| AUD-FIN-32 | **High** | Release-gate bypass through single mode | EXEC |
| AUD-FIN-33 | Medium | Request-level `isOpeningBalance` re-labels scheduled tuition as opening balance / carry-forward | EXEC |
| AUD-FIN-34 | Medium | Opening balances counted as current-year billed (collection-rate denominator) | EXEC (client), CODE (aggregator) |
| AUD-FIN-35 | Medium | Admin may hard-delete unpaid server-posted bills: no reversal, no audit, the lock is orphaned | CODE |
| AUD-FIN-36 | Medium | Production rules and commit unverified; App Hosting auto-rollout observed | public API |
| AUD-FIN-37 | Low | Preview signing key falls back to credential material or a constant | CODE |
| AUD-FIN-38 | Low | Fee-schedule list reads every version per request | CODE |

## 5. UAT-01: Fee Schedule Management (CODE + CI; not exercised in a browser)
| Requirement | Result |
|---|---|
| Approved and Draft shown by default | Met: API `includeHistory=false` returns only these, and the card filters them too. |
| Inactive and Superseded hidden | Met. |
| Year, term and status filters | Present (client-side). |
| History count and lazy loading | The count comes from the server (`historyCount`). History loads only when opened. **However, the server reads every version on each call (AUD-FIN-38).** |
| History accessible and immutable | Read-only in the UI. Rules deny client writes (CI). The API has no edit or delete path. Re-approving a Superseded or Inactive version is possible (Low; posted bills unaffected). |
| No retrospective change to approved obligations | Schedules: met. **Bills: not met. Posted bills stay client-editable (AUD-FIN-02).** |
| Role and school access | API: finance staff of the school; approve/deactivate approvers only. Rules: reads limited to school finance roles (CI). Self-approval still allowed (AUD-FIN-30). |

## 6. UAT-02: Single Student Billing
| Requirement | Result |
|---|---|
| Three modes; approved schedule the default | The form offers Approved Fee Schedule, One-Off Custom Charge, and Opening Balance (CODE). |
| Same engine for single and bulk | Met. Both call `computeAuthoritativeBulkPreview` through `executeAuthoritativeBillingPost`. |
| Identical figures for identical inputs | **EXEC: 3/3 students identical** in gross, discount, net and status between single and bulk, covering class amounts, a 25% concession and a fixed 33.33 discount (400 → 366.67 exact). The boarding-category result follows the unchanged precedence (AUD-FIN-11, OWNER_DECISION). |
| Scheduled amounts need authorisation and audit | At posting: overrides are approver-only with a reason. **After posting: not met** (AUD-FIN-02). |
| Custom charges cannot bypass schedules | Exact fee type refused (EXEC). **Alias bypass** ("Tuition", "School Fees"), and an Accountant may post any amount (EXEC, AUD-FIN-25). |
| Opening balance needs a reference, no duplicate, correct classification | Reference required (EXEC). Second posting in the same term blocked (EXEC). Stamped `Arrears B/F` + `isOpeningBalance`/`isCarryForward`, and placed in "previous balance" on the Term Bill (EXEC). **Counted as current-year billed** in performance figures (AUD-FIN-34). **Any scheduled charge can be forced into this classification** (AUD-FIN-33). |
| Closed terms | Refused when listed in `schoolSettings.closedTermIds` / `rolledOverTermIds` (EXEC). |

## 7. Section 5 integrity requirements
| Requirement | Status |
|---|---|
| Purge containment | Effective; live on production (public GET). |
| Paid/partially-paid delete protection | Effective (CI rules test, CODE). Unpaid scheduled bills still deletable by Admin (AUD-FIN-35). |
| Tenant isolation | `finance-guard` membership fails closed. Rules for batches, locks and schedules are tenant-scoped (CI). `schoolSettings` root still readable cross-school (AUD-FIN-20). `admin-guard` gap open (AUD-FIN-08). |
| Server-controlled scheduled billing | Create: effective (CI). Update: **not effective** (AUD-FIN-02). Gate: **bypassable** (AUD-FIN-32). |
| Fee schedule approval and versioning | Effective (CI, CODE). |
| Transactional duplicate prevention | Locks + `tx.create` + hashed ids (EXEC). Legacy aliases not blocked (AUD-FIN-03). |
| Closed-term and instalment controls | Effective (EXEC). |
| Preview integrity and expiry | Hash effective. Expiry optional (AUD-FIN-24). |
| Concurrent posting / interrupted recovery | Code unchanged since B3. Developer emulator results only (DEV). Serial logic EXEC. |
| Immutable reversal and rebilling history | Effective (EXEC). |
| Exclusion of reversed obligations | Client ledgers: effective (EXEC). Aggregator: **not effective** (AUD-FIN-21). |
| Reconciliation and dashboard summaries | Two writers, two formulas (AUD-FIN-28). |
| Audited billing contact changes | Effective (CI rules test, EXEC unit). |
| Summary vs Detailed Term Bill | 2,000 randomised ledgers + hand ledger re-run on `3f91cc31`: 0 differences (EXEC). |

## 8. Production release protection
- **The gate is closed by default.** It is enabled only by the exact value `true`, case-insensitive (EXEC: "1", "yes", "false" stay closed).
- **Bulk posting and batch reversal return 503 while the gate is closed** (EXEC).
- **Single billing is not confined to one student** (AUD-FIN-32). It is therefore an unintended path to unrestricted bulk posting.

**Recommended deployment sequence:**
1. Fix AUD-FIN-32 and AUD-FIN-02, and add their tests. The CI rules job must show them green.
2. Promote that app commit to production with the gate **off**. The app must go first: under the new rules, old app versions that write scheduled bills or billing fields from the client would fail. Under the old rules, the new app works unchanged, because all its posting is server-side.
3. Deploy the Firestore rules from a LF checkout of the same commit. The rules hash must equal the committed hash.
4. Confirm the rules in the Firebase console, run a smoke test on a synthetic school, and confirm App Hosting's role (AUD-FIN-36).
5. Fix AUD-FIN-21 in the functions and deploy them.
6. Only then consider enabling the gate.

## 9. Verdicts
| Dimension | Evidence | Score | Remaining | Verdict |
|---|---|---|---|---|
| 1. Financial calculation accuracy | Reconciliation 2,003/2,003 re-run (0.00 difference); PDF 150/150; single = bulk 3/3; concession math exact; posting delta 0.00; oracle pass | **100%** of executed cases | none | **ACCEPTED** |
| 2. Accounting classification and reconciliation | Client ledgers exclude reversed (3/3 EXEC); opening balance placement correct | Reversed excluded in client ledgers and opening-balance placement pass; aggregator exclusion, single dashboard formula and opening-balance income classification fail | 21 (High), 28, 33, 34 | **NOT ACCEPTED** |
| 3. Financial security and tenant isolation | CI rules job green; guard fails closed | Not scored (rules probes NOT RUN locally) | 32 (High), 02 (High), 08, 20, 35, 37 | **NOT ACCEPTED** |
| 4. Billing integrity and authorisation | 14 earlier DEFECT/GAP repros now fixed (EXEC) | AUD-FIN-21..30: closed 4/10 (40%), partial 4, open 2 | 02, 03, 24, 25, 29, 32 | **NOT ACCEPTED** |
| 5. UX and operational usability | UAT-01/02 behaviour confirmed in code and service tests; not exercised in a browser | Not objectively scorable | 38, history re-approval (Low) | **Conditionally acceptable for owner UAT on synthetic data** |
| 6. Regression and release readiness | CI all green on SHA; local 4,285/4,285; ratchet 350; Student Enrichment, Python sandbox and physics e2e green in CI; Paystack / UniERP / payments / credit-allocation suites inside the full green run | Tests 100% | 36 (production unverified), Vercel deployment pending | **Conditional** |

**Final owner approval for live bulk billing activation is NOT recommended yet.**

## 10. Narrow corrective requirements (blockers)
- **C1 (AUD-FIN-32).** In `post/route.ts` or the service, `mode: "single"` must require all of:
  - `targetScope === "selected"`;
  - exactly one `studentId`;
  - no `resumeBatchId`.

  Otherwise return 400. Also ignore request-level `isOpeningBalance` (AUD-FIN-33).

  Acceptance: a route test with the gate unset, where `single`+`school`, `single`+two students and `single`+resume each return 400 and create 0 records.
- **C2 (AUD-FIN-02).** Rules: for bills that are not daily/termly service bills, deny client changes to:
  - `billedAmount`, `type`, `studentId`, `academicYear`, `term`, `termId`;
  - `isArchived`, `isOpeningBalance`, `isCarryForward`, `batchId`, `billingKey`, `scheduleId`;
  - `status` into `Reversed`/`Void`/`Voided`/`Cancelled`/`Canceled`.

  Keep the existing payment, credit, waiver and Pending-Reversal flows; Gemini must list them and test each. Corrections go through a server route that writes an audit entry.

  Acceptance: rules tests in CI for each denied field and each preserved flow.
- **C3 (AUD-FIN-21).** `functions/src/dashboard-aggregators.ts` must exclude the same inactive statuses as the client ledgers, in three places:
  - the full rebuild;
  - `recordContribution`;
  - the student balance index.

  Acceptance: a unit test showing the dashboard total equals the finance-summary figure for a ledger containing reversed and void bills.

Before activation (not blockers for promotion with the gate off): AUD-FIN-24 (make the token mandatory), 25 (owner policy + alias map), 28, 29, 34, 35, 36.

## 11. Explicitly not executed
- Local emulator rules tests and mutation probes: client update of `billedAmount`/`status` (AUD-FIN-02), Admin delete of an unpaid posted bill (35). There is no Java; the owner's direct approval is needed to install it.
- Gemini's `scripts/verify-uat01-uat02-emulator.ts` and `verify-stage-b3-emulator.ts`: concurrency, resume and scale 550 / 1,000 / 5,000. Developer-reported only.
- Browser walk-through of UAT-01/UAT-02 screens.
- Production rules state and production commit.
