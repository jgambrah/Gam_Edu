# GAM EDU — Final Finance, Paystack and Consolidated Integration Acceptance Report

**Auditor:** Claude, Independent Auditor and Corrective Engineer. **Date:** 13 December 2026.
**Scope:** Part A (finance), Part B (Paystack), Part C (consolidated), Part D (production and pilot readiness) of the owner's final mandate.
**Evidence labels:** EXECUTED = I ran it myself. CI-EXECUTED = GitHub Actions conclusion read from the public API (job and step level; individual test counts are not exposed without a GitHub sign-in). SOURCE = read in the code. DEVELOPER-REPORTED = taken from Gemini's reports only. NOT VERIFIED = not checked. FAILED = checked and found wrong.
**Not done, by instruction:** no live Paystack call, no production data access, no deployment, no push to `fixed-version`, no merge, no force-push, no Java installed.

---

## 1. Executive summary

| Verdict | Result |
|---|---|
| **A. Finance technical acceptance** (`d60438df`) | **ACCEPTED**, with one Low note (FIN-51) |
| **B. Paystack technical acceptance** | Candidate `5ed5ed1c` / consolidated `e0219c27`: **NOT ACCEPTED** (1 High, 7 Medium defects). Corrective successor `ce8dee7c`: **CONDITIONALLY ACCEPTED**: its own GitHub CI, rules emulator included, is now green (PR #6); the remaining conditions are Gemini's review and the deployment items |
| **C. Consolidated integration acceptance** | `e0219c27`: **NOT ACCEPTED** as submitted. `ce8dee7c`: **CONDITIONALLY ACCEPTED** on the same condition |
| **D. Controlled Sunnyside live pilot** | **CONDITIONALLY ACCEPTED** on `ce8dee7c`, with the conditions in section 12 |
| **E. General production release (all schools)** | **NOT ACCEPTED** (section 14 lists the blockers) |

**What I found.** The finance work is sound. Gemini's rules optimisation (`199210db`) keeps every control I checked. The Paystack work is well built at its core: the posting engine is exactly-once, school-isolated and GHS-checked, and the full-principal credit invariant holds. But I found nine defects (one High, seven Medium, one Low) that were not in the developer reports. The five I consider the most important are:

- **PAY-F01 (High, release blocker).** Any Accountant or Cashier could change the school's Paystack charge policy and switch the Accountant-MoMo pilot on or off by writing straight to `schoolSettings`, bypassing the Director-only API and its audit log. The owner's rule that only Directors and Administrators change the policy was enforced only in the screen and the API, not in the database rules.
- **PAY-F04 (Medium).** Every MoMo receipt created within about 11 days got the same receipt number, because the number was cut from the first 12 characters of a reference that starts with `GAMMOMO_<time>`.
- **PAY-F06 (Medium).** My own AUD-FIN-47 till rule treated a Paystack receipt (no till, paid after the till opened) as the cashier's own, so a cashier could have reversed online money as a "till correction".
- **PAY-F07 (Medium).** The scheduled recovery function stops recovering after about 75 abandoned prompts, because closed requests stay "unposted" forever and crowd out live ones.
- **PAY-F08 (Medium).** Any Accountant could confirm a settlement as "received in the bank", and could name another school's payment references.

I fixed these on an isolated branch (section 4). Nothing was pushed, because that branch needs your approval.

---

## 2. Exact candidate and branch verification (EXECUTED, fetched from origin 13 Dec)

| Item | SHA | Status |
|---|---|---|
| Finance successor (PR #4) | `d60438df28543cf754f3d0a4fa6b03a7711bf3af` | matches the mandate; 2 commits (`199210db`, `d60438df`) on my `b73617bd` |
| Finance evidence branch | `ae33b040f83621e12c7d23c697f997c7ed128500` | matches |
| Standalone Paystack | `5ed5ed1cdf778e59689db9c834b211d76aabd471` | matches |
| Prospective Parent quote | `d80b4552ba45acfdaa4a80164547d5704d92789c` | matches; only its integration was checked |
| Consolidated (PR #5) | `e0219c27d9c2e1243cd6e2bc97ca668b04697f7b` | matches; 14 commits ahead of, and 0 behind, `fixed-version` |
| `fixed-version` | `a545bdb33032e9bc6616fd043da8d4a199a2e4fd` | unchanged |
| **My corrective successor** | `ce8dee7cc86757e88d6b363e16a5d8c4ae3afb29` on `audit/consolidated-corrective-2026-12-13` | pushed, draft PR #6 (verification only); 3 commits on `e0219c27` |

**GitHub CI evidence (CI-EXECUTED).** All four runs were triggered by `pull_request`; each tested the pull request's merge checkout, whose content equals the branch head because the base is `fixed-version`.

| Run | Workflow | Head SHA | Result |
|---|---|---|---|
| 49125826548 | Foundation verification | `d60438df` | success. Jobs: `verify` (lockfile, security tests, full suite, oracle, TypeScript ratchet), `rules`, `e2e-physics-workbench`, `e2e-python-sandbox` |
| 49125826434 | Security rules tests | `d60438df` | success. `rules` job ran the Firebase emulator suite and the rules-mirror check |
| 49133902811 | Foundation verification | `e0219c27` | success, same four jobs |
| 49133902779 | Security rules tests | `e0219c27` | success, `rules` job with emulator |

No mandatory step was skipped. I cannot see per-test counts or skipped tests inside the emulator step without a GitHub sign-in, so "no skipped mandatory acceptance check" is established at step level only. The unit tests skip nothing in my own runs.

**Corrective successor CI (CI-EXECUTED, draft PR #6, verification only, not merged).** Head SHA ce8dee7cc86757e88d6b363e16a5d8c4ae3afb29, event pull_request, merge checkout equals the branch head.

| Run | Workflow | Result |
|---|---|---|
| 49143073571 | Foundation verification | success: erify (lockfile, security tests, full suite, oracle, TypeScript ratchet), ules (emulator), e2e-physics-workbench, e2e-python-sandbox |
| 49143073479 | Security rules tests | success: unit/component tests, Firebase emulator rules tests, mirror-identity check |

No step failed or was skipped at step level. The emulator suite includes my new tests (PAY-F01 settings protection, PAY-F06 online-receipt reversal, AUD-FIN-47). Vercel again shows Canceled by Ignored Build Step (no preview built, nothing deployed).

---

## 3. Finance findings: dispositions

| ID | Disposition | Evidence |
|---|---|---|
| AUD-FIN-36 | **OPEN, owner action.** See section 11 | read-only investigation |
| AUD-FIN-39, 40, 41, 42 | **CLOSED, preserved** | `d60438df` CI green; my suites re-run on `b73617bd`: 4,328/4,328 passed |
| AUD-FIN-44 | **CLOSED** (`accountantId` till owner; real till shapes in tests) | EXECUTED + CI-EXECUTED |
| AUD-FIN-45 | **CLOSED** | EXECUTED |
| AUD-FIN-46 | **CLOSED** | EXECUTED |
| AUD-FIN-47 | **CLOSED at the rules level on `d60438df`, with one gap now closed on the corrective branch (PAY-F06).** Expression-budget failure of the 3-document reversal batch fixed by `199210db` | SOURCE + CI-EXECUTED |
| AUD-FIN-48 | **CLOSED** (reason required) | EXECUTED |
| AUD-FIN-49 | **CLOSED** | EXECUTED |
| AUD-FIN-50 | **OPEN, owner UAT** (checklist in the earlier report, section 0.7) | not executed; not counted as passed |
| FIN-51 (new, Low) | See below | SOURCE |

### 3.1 Is the `199210db` rules optimisation equivalent? (SOURCE, line by line)

I compared the old and new rules function by function. Rules fingerprint `f7b6728d6878279381cc7951792a4a3e380468385f352371ea2fcc9e23c6a4d6`, both mirrors identical (EXECUTED; matches the mandate).

**Preserved, with equivalent logic:**
- **Tenant isolation.** `newDocMatchesSchool`, `existingDocMatchesSchool` and `docMatchesSchool` give the same answers for every case except one stored-empty-string edge (below).
- **Roles.**
  - `isAdmin`: the two extra clauses (uid `7GVi…`, email `atampokaadongo@…`) were already inside `isSuperAdmin`, so dropping them changes nothing.
  - `isFinanceRole`: same set of roles.
  - All admin/finance role names that were listed are still covered.
- **Own-open-till rule.** Till must be Open, owned by the caller, and the receipt must be on that till (same `tillId`, or no `tillId` and paid after opening). Same checks as `b73617bd`.
- **Reversals.** Bill must not be in Pending Reversal for a cashier; the receipt must be marked Reversed in the same save; the amount must be exact; the bill must fall by at least that amount; a Reversed receipt cannot be un-reversed; a Director or Administrator is still required to leave Pending Reversal.
- **Bill edits.** `billCoreFieldsUnchanged`, `billStatusTransitionAllowed`, the waiver rule (Director only) and the archived-bill rule are unchanged. Receipts stay undeletable.
- **Fee schedules** are not in the rules; their lifecycle is server-side and unchanged.

**Differences (none weakens a control for ordinary users):**
1. **Role names are now case-insensitive** (`r.lower() in [...]`). Before, `Vice principal` or `DIRECTOR` did not match. This widens admin and finance rights only for oddly-cased role values; users cannot write their own role (checked in the `users` rule). Low, informational.
2. **FIN-51 (Low).** The super-admin identities (your own accounts) now skip the reversal-record consistency check when creating a payment document (`allow create: if isSuperAdmin() || …`). Before, even they had to satisfy it. The super admin could already edit a bill's `amountPaid` directly, so no new power is created, but it is a loss of a guard. Recommendation to Gemini: pass the super admin through the same check.
3. A stored empty `schoolId: ''` on an existing document is now treated as "legacy, no school" (as a missing field already was). Negligible.
4. `isSuperAdmin()` no longer wraps in `isSignedIn()`, so for a signed-out request it errors instead of returning false. A rules error denies the request, so the outcome is the same.

**Shared-helper blast radius.** `isSuperAdmin`, `isAdminRole`, `isFinanceRole` and the school-match helpers are used across other modules. I found no difference in the result for properly cased roles; the effect on other modules is limited to difference 1.

### 3.2 `d60438df` CI-infrastructure commit
- The change is exactly two lines: `NODE_OPTIONS: --max-old-space-size=4096` on the TypeScript ratchet step (EXECUTED diff).
- The ratchet baseline is unchanged at **351** (`docs/tsc-baseline.json`). No diagnostics are suppressed, and no source file is touched by that commit.
- The ratchet step is part of the green runs above.
- My local count on every candidate I built was **350** (ratchet OK).

### 3.3 Preservation checklist (finance), EXECUTED unless stated
| Control | Result |
|---|---|
| Professional Term Bills (Summary/Detailed, individual/bulk) | tests pass (unchanged files) |
| Historical arrears / opening balances; current-term separation | tests pass |
| Approved fee schedules, class-specific fees, concessions, exemptions, copying | tests pass |
| Single-student billing; duplicate-bill protection | tests pass |
| Director Alerts and Fees Edit; Students Without Bills | tests pass; **browser UAT = NOT VERIFIED** (AUD-FIN-50) |
| Till reconciliation | tests pass |
| Restricted bulk billing | unchanged; must stay disabled in production (owner check) |
| Accounts page after Paystack integration | additive-only diff vs the finance branch (new tab, button, dialogs); every finance correction intact (SOURCE) |
| **Accuracy** | 100% on all executed finance/Paystack tests; **GH₵0.00** unexplained difference in every reconciliation test |

**Finance verdict (A): ACCEPTED** for `d60438df`. FIN-51 and the case-insensitivity are non-blocking notes.

---

## 4. Paystack findings and what I corrected

Every finding below is **mine**, independent of Gemini's reports. IDs are new. "Fix" refers to my local corrective branch (section 7); fixes are **not** in `e0219c27`.

| ID | Severity | Finding | Invariant at risk | Fix |
|---|---|---|---|---|
| **PAY-F01** | **High, blocker** | `schoolSettings` rules let any finance role of the school write any field except billing-contact ones. Paystack policy (`paystackFeePolicy`, rate, "already charges customer", delay, threshold, holidays, SMS) and the pilot switch `enableAccountantMoMo` were editable by an Accountant or Cashier straight from the browser, and the screen also wrote them there directly. This bypasses the Director-only API and its audit log. A rogue or careless Accountant could switch the pilot on, or set a rate so parents are charged more than intended. | Only Directors/Administrators change policy; audited; pilot not enabled by accident | Rules refuse client writes of those fields (super admin and the server API excepted). School Profile no longer writes them to `schoolSettings` and now shows an error if the server refuses. Emulator tests added. |
| PAY-F02 | Medium | The Director's "Paystack already charges the customer" setting is saved as `paystackAlreadyChargesCustomer`, but all three initiators read `paystackCustomerBearsFee`, which nothing writes. The setting was ignored, so a parent could be charged the fee twice. | No duplicate fee charging | Initiators read the saved field. Unit tests. |
| PAY-F03 | Medium, open, non-blocking for the pilot | Parent-borne fee is `principal × rate` added on top. Paystack charges its rate on the whole amount paid, so the school nets slightly less than the principal (about 19 pesewas short on GH₵500 at 1.95%). The owner's Scenario B ("pay 510, fee 10, settlement 500") needs a gross-up: `gross = principal ÷ (1 − rate)`. The student is still credited the full principal. | School net = principal under parent-borne | **Not changed** (it alters disclosed amounts; the owner and Gemini must agree on rounding). Recorded as an expected-failure test. The default policy (school bears) is not affected. |
| **PAY-F04** | Medium | Receipt number = first 12 characters of the reference. All MoMo references start `GAMMOMO_1797…` for about 11 days, so every receipt got `ONLINE-GAMMOMO_1797`. Duplicate receipt numbers contradict "exactly one receipt" and collide on reversal ids. | One receipt, one number | Number taken from the random tail of the reference, in both the app and the scheduled function. Unit test. |
| PAY-F05 | Low | Saving the policy API with a missing field silently reset it to defaults (rate 1.95, school-borne). The pilot switch and SMS flag were not in the audit record. | Auditable policy changes | Missing fields keep stored values; audit now records the pilot switch and SMS flag. |
| **PAY-F06** | Medium | Cross-cut with my AUD-FIN-47 till rule: a receipt with no `tillId` and `paidAt` after the till opened counts as taken on that till. Paystack receipts have a `reference` and no till, so a cashier could have reversed an online receipt as an "own-till correction", disturbing a cash till for money that went to Paystack. | Online till separated from cash tills | Rules and dialog exclude any receipt carrying a provider `reference`. Emulator test. |
| **PAY-F07** | Medium | The scheduled recovery function reads the first 75 `unposted` requests and filters afterwards. Failed and expired requests stay `unposted` for ever, so after about 75 of them (many parents ignore prompts), recovery of genuine unposted payments silently stops. It also credits a bill without checking the bill belongs to the requested student, which the main engine does check. | Recovery of provider-successful unposted payments | Closed requests become `not_applicable` and leave the query; the function now uses the same receipt rule and student check. `functions/lib` rebuilt (3 compiled files changed). Unit test. |
| **PAY-F08** | Medium | `/settlements/confirm` was open to any finance role and wrote the references the caller listed without checking they belong to the caller's school: one school could alter another school's payment requests or create stray documents. The Accountant who raises requests could also sign off the bank receipt. | School isolation; separation of duties | Approver only; every reference must be an existing request of the caller's school (checked before any write); `canConfirmSettlements` reflects the role. Tests include 15,000.00 − 292.50 = 14,707.50, difference 0.00, idempotent. |
| PAY-F09 | Medium, open, non-blocking for a supervised pilot | In `initiateAccountantMoMoPayment`, the provider charge is sent **before** the `paymentRequests` record is written. If the write fails, the parent gets a real prompt that GAM EDU does not know about. The webhook still posts it, but with no request record, so a parent-borne fee would be credited to the student as principal. | Credit equals principal | **Not changed.** Gemini should write the request first and update it after the provider answers. |

**Also noted (not blocking):**
- Historical online receipts (PAY-V05): the Director's collections view reads only `paymentRequests`, so receipts made before this feature (Pay Now, old webhook) are **not listed**. This is a documented requirement that is **not implemented** (FAILED). Acceptable for a one-school pilot only if the Director knows; required before general release.
- The in-app recovery helper reads the whole `paymentRequests` collection; bound it before many schools use it.
- The scheduled function is a second copy of the posting logic. It still lacks the archived-bill carry-forward and the paid-versus-requested amount check. Keep them aligned (a shared module would remove this risk).
- `enablePaystack` and the public key are still client-writable by finance roles. They are not the secret key, but activation of Paystack should also move to the server.

---

## 5. PAY-001 to PAY-009 and PAY-V01 to PAY-V07

| ID | Status | Evidence |
|---|---|---|
| PAY-001 status and GHS validation | **EXECUTED AND VERIFIED** | `paystack-momo-collections` tests; source read of `postVerifiedPaystackPayment` |
| PAY-002 partial/full status | **EXECUTED AND VERIFIED** | same |
| PAY-003 provider verification, per-school secret | **EXECUTED AND VERIFIED** (webhook HMAC with the school's own key; verify API) | tests + source |
| PAY-004 school/student match, archived and voided bills to holding credit | **EXECUTED AND VERIFIED** | tests + source |
| PAY-005/009 signed expiring links, masked student name | **SOURCE VERIFIED** (HMAC-SHA256, constant-time compare, expiry). Browser check by Gemini: DEVELOPER-REPORTED. Signing secret falls back to other secrets when `BILLING_PREVIEW_SIGNING_SECRET` is unset, and finally to a **hard-coded dev key**: set the dedicated secret before use | source |
| PAY-006 no overlapping requests | **EXECUTED AND VERIFIED** (checks Paystack before any replacement) | tests |
| PAY-007 network behaviour (MTN, ATMoney direct prompt; Telecel hosted checkout; unexpected OTP/PIN refused) | **SOURCE VERIFIED + mocked tests only**. Actual provider behaviour: **NOT VERIFIED** (see V01) | source + tests |
| PAY-008 recovery | **FAILED as submitted** (PAY-F07), corrected on my branch | EXECUTED |
| PAY-V01 actual provider behaviour | **NOT VERIFIED.** No test-mode credentials were usable without seeing a secret; everything is mocked. Release implication: the first genuine payment is the first real provider test; do it supervised (section 12) | — |
| PAY-V02 merchant-specific charge | **NOT VERIFIED.** The 1.95% default is a configured assumption, not a Paystack tariff. The real fee is read from Paystack's verified `fees` field for settlement, which is correct. The disclosed parent-borne fee is an estimate (PAY-F03) | source |
| PAY-V03 settlement reconciliation | **EXECUTED AND VERIFIED** for the batch arithmetic (14,707.50, 0.00 difference, idempotent, no student account touched, no re-posting). Real settlement data: NOT VERIFIED | EXECUTED |
| PAY-V04 authenticated browser testing | **DEVELOPER-REPORTED** for button, dialog, Director tab and toggle. I did not run a signed-in browser session (no test credentials). Completion of the whole payment lifecycle in a browser: NOT VERIFIED | — |
| PAY-V05 historical collections | **FAILED** (not implemented, section 4) | source |
| PAY-V06 morning forecast | **SOURCE VERIFIED**: T+N Ghana working days, weekends, a 2026 holiday list (New Year, Constitution Day, Independence Day, Eids, Easter, May Day, Founders' Day, Nkrumah Day, Farmers' Day, Christmas, Boxing Day plus the observed Monday), school-added holidays. Eid dates depend on moon sighting and the gazette: **forecast only, not a bank guarantee**. The code labels forecast, provider-reported and bank-confirmed separately | source |
| PAY-V07 exact-candidate verification | **CI-EXECUTED** for `e0219c27` and `d60438df`; **CI-EXECUTED, success** for `ce8dee7c` (runs 49143073571 and 49143073479) | section 2 |

**Owner invariant (credit principal, EXECUTED).**
- Scenario A (school bears the charge): initiate 500, parent pays 500, provider fee 9.75, student credited 500, expected settlement 490.25. Verified.
- Scenario B (parent bears the charge): the student is credited the full principal (verified). The parent's amount and the school's net follow the estimate in PAY-F03.
- The Online Till is credited with the principal, and the cash drawer is untouched (verified).

---

## 6. Consolidated integration assessment (Part C)

- **Rules.** `e0219c27` adds only two read-only collections (`paymentRequests`, `paystackSettlements`: server-write-only, own-school finance staff read) on top of the finance rules. Fingerprint `39791b56fb101a2f5cd8a9f9caefb12de0cc7e84c3b809a2df625fcaaeee880b` (EXECUTED; matches the mandate); mirrors identical.
- **Finance corrections preserved** after integration (SOURCE: accounts page diff is additive; rules diff is the two collections).
- **Next.js bundle fix** (`e0219c27`): the oversight component now calls `/api/finance/paystack/collections` instead of importing server code. Architecturally right; the server route still validates the caller, the school and every figure. SOURCE VERIFIED. CI-EXECUTED: the `verify` job type-checked and built the tests; a production `next build` is checked by Vercel (below).
- **Prospective Parent Bill: non-posting confirmed** (SOURCE). The quotation library, route and dialog contain no Firestore write of any kind; the route requires finance staff.
- **Cloud Functions.** One new export, `recoverPendingPaystackPayments` (not `paystackRecoverySweep`, the name in the mandate). Compiled files are committed, and the committed file matches the source for this function.
- **Existing Parent Portal Pay Now** now uses the same server-authorised request, fee policy and recovery (SOURCE).
- **Webhook** delegates to the one posting engine for school fees; wallet top-ups keep their old path. The pilot switch is **not** checked in the webhook or recovery, so in-flight payments always post (SOURCE VERIFIED).
- **Next.js build.** Not verified by anyone remotely: Vercel reports "Canceled by Ignored Build Step" for both PR heads, so no preview was built, and the GitHub CI does not run 
ext build. The bundle fix is checked by source only: the oversight component imports only types and pure functions (paystack-settlement-service has type-only imports), so no server code reaches the browser. The local build on my corrective successor passed (section 8).

## 7. My corrective successor

Branch `audit/consolidated-corrective-2026-12-13` (pushed with the owner's approval), 3 commits on `e0219c27`:

| Commit | Content |
|---|---|
| `6ec42da4` | PAY-F01, F02, F04, F05, F06 |
| `aaf246e4` | PAY-F07 (+ rebuilt compiled recovery function) |
| `ce8dee7c` | PAY-F08 |

- **Files changed:** 17 (+501/−35), including both rules mirrors, the three Paystack initiators, the policy and confirm routes, the School Profile and Accounts pages, the posting service, the recovery function and its compiled output, and 3 test files.
- **Rules fingerprint:** LF SHA-256 `1d2d59d5f2138ed61d74eb39723e80439bb6a6250fc37ac5e0f7b3587f27ce4f`, both mirrors identical. It replaces `39791b56…` for the consolidated candidate.
- **Local results (EXECUTED):**
  - TypeScript: 350 errors; ratchet OK (351).
  - Paystack and quote suites: 100% of the tests I ran passed (25 original and audit tests, plus 3 confirm-route tests).
  - PAY-F03 is recorded as an expected-failure test, not as a pass.
  - Full Vitest: result in section 8.
  - New emulator tests (settings protection, online-receipt reversal) are not executed locally (no Java); **executed in the GitHub CI rules job on this SHA, success** (CI-EXECUTED).

## 8. Financial reconciliation evidence
- 500.00 paid, fee 9.75: credit 500.00, net 490.25; second delivery of the same event: no second credit (EXECUTED).
- Settlement 15,000.00 − 292.50 = 14,707.50: difference **GH₵0.00**, repeat confirmation does not double-count, no student account changed (EXECUTED).
- Full local Vitest on `ce8dee7c`: **148 files, 4,361 tests passed, 0 failed, 0 skipped files** (a clean run; the full-suite timing flakes seen earlier on another candidate did not recur).
- Local production build (
ext build) on ce8dee7c: **compiled successfully, 173/173 pages generated**, all Paystack API routes present (EXECUTED). This also shows the client bundle contains no server-only code.
- Unexplained financial differences in all executed tests: **GH₵0.00**.

## 9. Authenticated browser and usability evidence
- **Mavis workflow** (open Accounts, student, "Request MoMo Payment", number, network, amount, disclosure, consent, monitor, receipt): present in code and described by Gemini. I did not complete it in a browser. DEVELOPER-REPORTED / SOURCE.
- Parent never gives a PIN, OTP or voucher to the accountant: SOURCE VERIFIED (an unexpected OTP/PIN response is refused and sends the parent to the private checkout).
- Accessibility and mobile usability: **NOT VERIFIED**.

## 10. School-specific pilot protection (mandate section 14)
| Condition | Result |
|---|---|
| Existing schools not opted in (default off) | **SOURCE VERIFIED** (server refuses unless `enableAccountantMoMo === true`) |
| Only authorised roles can turn it on | **FAILED on `e0219c27`** (PAY-F01); **corrected** on `ce8dee7c`, with the API as the only writer (Director or Administrator) |
| Accountants cannot change the charge policy | **FAILED on `e0219c27`**; corrected |
| Teachers, parents, students cannot start Accountant requests | **SOURCE VERIFIED** (finance guard: role and school membership, fails closed) |
| UI restrictions backed by the server | verified for initiation; **failed** for policy until PAY-F01 |
| Turning it off stops new requests; in-flight payments still verify, post and recover | **SOURCE VERIFIED** |
| Pay Now, webhook and recovery unaffected by the toggle | **SOURCE VERIFIED** |

## 11. Production deployment compatibility (AUD-FIN-36 and mandate section 17)

**Read-only findings.**
1. `gam-it-service.app` is served by **Vercel** (response headers `Server: Vercel`, `X-Vercel-Id`; `www` redirects to the apex).
2. Vercel records a **Production-environment deployment for every push to `fixed-version`** (about 30 in the GitHub deployments list; the latest is `a545bdb3` at 09:34 UTC on 13 December). Whether the domain follows it automatically is a Vercel project setting that I cannot read. The deployment pages are behind Vercel sign-in, so I cannot compare what the domain serves to a specific commit. The "manual promotion" policy is **not demonstrated by the evidence**. Treat the rejected `a545bdb3` as possibly live.
3. Firebase App Hosting backend `studio` also rolled out `d27010f4` and `a545bdb3` automatically from `fixed-version`. It does not serve the production domain, but its own address may be reachable.
4. **Deployed Firestore rules and Cloud Functions: NOT VERIFIED** (needs the Firebase console). A mixed state (new app, older rules or functions) is **possible**: I will not assume otherwise.
5. `BILLING_PREVIEW_SIGNING_SECRET` and bulk billing off: owner confirmation required (I did not and will not look at secrets).

**Immediate risk and containment** (owner decisions; I changed nothing).
- In Vercel, read the commit assigned to the production domain and whether production auto-assigns on push. If it is `a545bdb3`, tell Directors not to use "Resolve & Approve" on copied fee schedules until the fixed version is promoted.
- In Firebase, turn off automatic App Hosting rollout from `fixed-version`, or accept it knowingly.
- Do not push the consolidated candidate into `fixed-version` unless you are ready for Vercel to build it as Production.

**Deployment compatibility rules.**
- **Rules and app must be deployed together.** The corrective rules refuse the `e0219c27` School Profile save (it writes the policy keys directly); the corrective app does not. Never deploy `1d2d59d5…` rules with the `e0219c27` app, or `39791b56…` rules at all (they contain PAY-F01).
- **Deploy all functions, not one.** The whole functions codebase in `functions/` goes together (the finance lifecycle and dashboard functions from the finance work plus the new recovery function). The absence of a function diff does not prove production already runs the earlier versions.
- **Recovery function prerequisites:** the Firebase project on the Blaze plan, the Cloud Scheduler API enabled, correct project and region, `Africa/Accra` schedule every 10 minutes, no new index needed (single-field query). Disable by deleting the scheduled job in Cloud Scheduler or the function; payments continue through webhook and manual verify.
- **Order for a maintenance window:** freeze reversals and edits, deploy the app, then the rules (same window), then functions; reconcile read-only afterwards. Never deploy the rules first.

## 12. Controlled Sunnyside pilot readiness (verdict D: CONDITIONALLY ACCEPTED)

**Conditions, all required:**
1. `ce8dee7c` has passed GitHub CI including the rules emulator (done, PR #6); Gemini still has to review my fixes.
2. The owner confirms the AUD-FIN-36 checklist and deploys app, rules and functions together as in section 11.
3. A dedicated `BILLING_PREVIEW_SIGNING_SECRET` is set; bulk billing stays disabled.
4. The school keeps the default policy **school-borne** for the first payment (parent-borne waits for PAY-F03).
5. The owner supervises the first payment and understands that provider behaviour (PAY-V01) is verified for the first time on it.
6. Historical online receipts will not appear in the Director's view (PAY-V05); this is disclosed to the Director.

**Pilot checklist (one small genuine outstanding payment, owner-initiated, above Paystack's minimum, with the parent's consent):**
- [ ] Director enables Paystack and Accountant MoMo and checks the policy. Check that the audit log has the entry. An Accountant must not be able to change either.
- [ ] Request MoMo from Accounts; the disclosure shows principal, parent amount (equal to principal under school-borne), and the student credit.
- [ ] Parent approves on the handset; the accountant is never given a PIN, OTP or voucher.
- [ ] Record the Paystack reference. The status moves to success, then posted.
- [ ] **Exactly one** credit on the bill and **exactly one** receipt with its own number (`ONLINE-` plus the reference tail); a second webhook or verify does nothing.
- [ ] Online Till shows the principal; the cash till is unchanged.
- [ ] The Director's Paystack tab shows the payment with gross, provider fee and expected net.
- [ ] Expected settlement date is a forecast: confirm the real bank or wallet receipt against Paystack, then the Director confirms the batch; difference **GH₵0.00**.

## 13. Rollback and incident response
- **Record before deploying:** the previous Vercel deployment, the current Firestore rules release id and the current functions versions.
- **Rollback order:** pilot off (Director switch), re-promote the previous app, redeploy the previous rules, then the previous functions. Rolling the app back alone is **not** safe: the rules and functions must be rolled together.
- **In-flight payments:** do not delete anything. Keep the webhook and recovery active, or use manual Verify, so provider-successful payments still post. Paystack retries webhooks, and posting is exactly-once by reference.
- **Pending or abandoned requests:** leave them; they close themselves after recovery (with the PAY-F07 fix).
- **Wrong post or duplicate:** never delete a receipt (rules forbid it). Correct through a Director-approved reversal; money returned to a parent is a Paystack refund handled outside GAM EDU and recorded as an adjustment.
- **Reconciliation after any incident:** read-only comparison of Paystack transactions (reference list) against `paymentRequests`, `paystackEvents`, receipts and the Online Till; any difference is investigated, not edited.

## 14. Outstanding owner actions
1. Done: both branches pushed and draft PR #6 opened (verification only). Keep #4, #5 and #6 unmerged until you authorise a release.
2. AUD-FIN-36 console checks (section 11).
3. Dedicated signing secret; bulk billing off.
4. Authenticated UAT (AUD-FIN-50) and a Paystack test-mode run if you can supply test keys to the app yourself (PAY-V01).
5. Decide the parent-borne rule (PAY-F03) before enabling it for any school.

**Blockers for general release (verdict E):** PAY-F03, PAY-F09, PAY-V05, PAY-V01/V02 not verified, historical collections, the AUD-FIN-36 deployment control, UAT, and an independent check of the corrective fixes.

## 15. Prioritised instructions for Gemini
1. **Review and adopt my corrective commits** (PAY-F01, F02, F04–F08). Do not edit the same files concurrently with me; tell me if you prefer to re-implement them.
2. **PAY-F09:** write the `paymentRequests` record before the provider charge, then update it.
3. **PAY-F03:** gross-up for parent-borne fees; agree rounding with the owner; flip my expected-failure test to a pass.
4. **PAY-V05:** list historical online receipts in the Director view (read `payments` receipts with a `reference`), labelling unknown fees "unknown".
5. **FIN-51:** keep the reversal consistency check for the super admin in `payments` create.
6. Move `enablePaystack` and the public key behind the same server API; bound the in-app recovery read.
7. Share the posting logic between the app and the scheduled function.

## 16. Final release recommendation
- Do **not** merge PR #4 or #5 into `fixed-version` as they stand. The finance successor is acceptable; the consolidated candidate has a High defect (PAY-F01).
- Use `ce8dee7c` (after CI and Gemini's review) as the integration candidate for the Sunnyside pilot, under the conditions in section 12.
- Resolve the deployment control question (AUD-FIN-36) before promoting anything: a push to `fixed-version` may reach schools without further action.
- Production for all schools waits for section 14's blockers.
