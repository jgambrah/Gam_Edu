# GAM EDU — Independent Finance Audit: Term Bill Refinements (A) and Student Billing Foundation (B1)

Auditor: Claude (Independent Auditor). Date: 2026-12-12. Synthetic data only; no production record read or written; no purge or remediation script run; nothing merged, deployed or pushed.

## 1. Candidate identities (verified with `git ls-remote origin` after `git fetch --prune`)

| Ref | Remote SHA | Base |
|---|---|---|
| `feat/term-bill-refinements` (A) | `7f07064a23ba1eb65ff5eaf725e9ab2d93d3b59c` (3 commits: 4a752e64, 527baa06, 7f07064a) | `cb86c1b0` |
| `feat/comprehensive-student-billing` (B) | `5a292eea4d1d2dc2efb65e6739f2098b3d0ad3a2` (1 commit) | `cb86c1b0` |
| `fixed-version` and `fix/pre-term-billing` | both `cb86c1b0fe95e6bfd038339f47d61c8e0b19129a` | — |

Note: `fix/pre-term-billing` has moved past the accepted `97c6e4dd` by two commits (`0569fa9e` BILL-33 separation, `cb86c1b0` docs), and `fixed-version` now equals it. Both candidates build on that tip, not on `97c6e4dd`. A and B merge without conflict (`git merge-tree` exit 0). Audit worktrees: `Gam_Edu_auditA` (detached 7f07064a), `Gam_Edu_auditB` (detached 5a292eea), `Gam_Edu_auditFix` (local branch `audit/finance-purge-containment`).

## 2. Defect register
See `FINANCE_AUDIT_DEFECT_REGISTER.csv` (20 findings: 5 High, 8 Medium, 7 Low; no Critical).

High findings, reported immediately:
- **AUD-FIN-01 (CLAUDE_FIX).** The Springfield purge is still live at `/dashboard/finance/purge-springfield`. It swaps its hard-coded school for the signed-in user's own school. It then deletes every canteen or transport bill in every term, paid bills included, with no audit entry. B1 removed only the dropdown item. This defect is already present on `fixed-version`. Fix prepared locally (`1e40bb59`, not pushed).
- **AUD-FIN-02.** None of B1's controls are wired into posting. The billing engine is used only by its own test and by the diagnostic script. Single billing and bulk billing are unchanged, so BILL-35, BILL-36 and BILL-37 are still open in production paths.
- **AUD-FIN-03 / 04.** The duplicate-detection model and the deterministic ids have gaps that let real money be double-billed (mixed full-term and instalment billing, free-text occurrence keys, archived terms). The ids can also collide between different students.
- **AUD-FIN-05 (A).** Bulk Term Bills read the payment instructions and contact from `schools/{id}`, which overrides `schoolSettings`. Single bills and the new card use `schoolSettings`. After an edit, bulk-printed bills keep the old payment instructions.

## 3. Workstream A — acceptance report

| Area | Result | Evidence |
|---|---|---|
| Financial calculation unchanged | PASS | `term-bill.ts` diff is wording only (DAILY_CHARGING_BASIS). |
| Independent reconciliation | PASS | Hand-built 12-record ledger: previous 338.67, net payable 1,231.52, reconciliation difference 0.00, later-term bill (1,300) excluded, archived record ignored. All checked in integer cents. |
| Summary ≡ Detailed | PASS | 2,000 randomised ledgers (1–40 records, cents-level amounts): 0 mismatches between summary categories, `previous.total`, and an independent integer-cent oracle. |
| Currency rounding | PASS | No drift across 2,000 ledgers. Mixed `r2` definitions (with and without EPSILON) only differ at exact half-cents, which cannot arise from sums of 2-dp values. |
| Attendance-based levy exclusion | PASS (text only) | The change is to printed wording. Exclusion is enforced at charging time (already accepted in WS-02), not by the bill. |
| PDF completeness | PASS | 150 earlier lines: 150/150 present in the Detailed PDF; "Page i of n" correct on every page; continuation header present. |
| PDF pagination, bulk boundaries | PASS | 3 students appended (1, multi-page, 1): each starts on a new page and is numbered on its own. Summary is shorter than Detailed for the same bill. |
| Anonymised samples | ARITHMETIC PASS / QUALITY FAIL | 1,450 + 183 + 170 = 1,803; 1,803 + 450 = 2,253.00 in both formats. Detailed: enquiries box alone on page 2. Levies dated Sat/Sun contradict the printed basis (AUD-FIN-17). |
| Historical class accuracy and disclosure | FAIL | AUD-FIN-06: helper correct in isolation; not wired; bulk ignores period records. |
| Billing contact and legacy `accountsContact` | FAIL | AUD-FIN-05 (two-document split; bulk stale). |
| Server-side authorisation (API) | PASS with gap | Token verified, admin role, merge write, audit entry. Gap AUD-FIN-08 is a pre-existing guard weakness. |
| Field-level rule | PASS by code reading; NOT emulator-verified | Accountant blocked from 9 protected fields via `diff().affectedKeys()`. Existing finance-settings writers (canteen, transport, budget at finance/settings/page.tsx:121/327/433; gradebook customMockSeries) touch none of them. No rules test was added (AUD-FIN-09). |
| Direct-write path and audit logging | FAIL | AUD-FIN-07: admin can bypass the API. |
| Tenant isolation | PASS for the change; pre-existing gaps AUD-FIN-08 and AUD-FIN-20 | Rule requires `getUserSchoolId() == docId`; API requires admin of `schoolId`. |
| Parent access | No change | Parents gain no new read or write; `schoolSettings` was already readable by all signed-in users (AUD-FIN-20). |
| Unrelated settings preserved | PASS | `{ merge: true }` writes only the billing fields. |
| Performance | See section 7 | Client-side compute + PDF only; no end-to-end browser timing was run. |

**Workstream A verdict: NOT ACCEPTED (conditional).** The financial figures are correct, so it is safe as a calculation. Acceptance requires AUD-FIN-05 (stale payment instructions on bulk bills), AUD-FIN-06, AUD-FIN-07 and AUD-FIN-09 to be resolved. AUD-FIN-16 and AUD-FIN-17 should be corrected before any sample goes to the owner.

## 4. Workstream B — Stage B1 audit

**What exists vs what is enforced**

| Item | Helper exists | Enforced in posting |
|---|---|---|
| BILL-34 classId "all" | `resolveAuthoritativeClassId` | Partly: BulkBillingForm now writes `student.classId \|\| ''`. The helper is not used, and unassigned students get `''` (AUD-FIN-15). |
| BILL-35 duplicates / idempotency | `buildBillingKey`, `detectDuplicateBilling` | No |
| BILL-36 server validation, audit | — | No (planned for B2/B3) |
| BILL-37 chunking | `planWriteChunks` | No (BulkBillingForm still one batch) |
| BILL-38 Springfield purge | — | **No: route still live** (AUD-FIN-01) |
| BILL-39 relabel | — | Yes ("Print / Download Term Bills (Bulk)") |
| BILL-40 batches, reversal | — | No (B3) |
| BILL-41 fee schedules | `resolveScheduledFeeAmount` | No (B2); helper gaps AUD-FIN-10/11 |
| BILL-42 aggregation | — | No (B3) |
| Diagnostic | read-only script | Accuracy gaps AUD-FIN-12. It is read-only (only `.get()`) and refuses to run without the emulator host unless the owner flag is given. |

**Concurrency and interrupted retries.** Nothing at B1 keeps financial uniqueness under concurrent posting. Detection is a pure function over records the caller already read, so two officers (or a retry) both read "no duplicate" and both write. The planned `billingLocks` would close this only if all of the following hold. The lock id is a fixed-length hash of a canonical key. The occurrence key is derived on the server. The lock is created with `create()` inside the same transaction as the bill. The transaction also reads legacy records for that student and term, because legacy bills have no locks. Finally, rules stop clients creating scheduled-fee bills directly. Today, any finance role can create `financialRecords` from the browser, so any server-side control is bypassable until rules change.

**Stage B1 verdict: foundation NOT ACCEPTED as delivered.** BILL-39 is done and BILL-34 is partly done. The helpers are a reasonable start, but AUD-FIN-03 and AUD-FIN-04 must be redesigned before B2/B3 build on them. AUD-FIN-01 contradicts the "purge contained" claim.

## 5. Architecture findings for B2/B3 (give to Gemini before building)
1. **Single enforcement point.** Post only through the server API. Once it exists, change rules so clients cannot create non-daily, scheduled-fee `financialRecords`. Otherwise every B2/B3 control can be bypassed.
2. **Uniqueness.** Lock id = sha256(schoolId | termId | feeFamily | occurrence | canonicalStudentUid), where canonicalStudentUid comes from the BILL-17 resolver. Create the lock with `tx.create` in the same transaction as the bill. The lock stores activeRecordId and generation. A reversal advances the generation in the same transaction.
3. **Occurrences.** Occurrences are derived from the approved schedule's instalment plan (`inst_1..n`). Free-text occurrence keys are never accepted from the client. Check the plan's total against what was already billed for the fee family, including legacy full-term bills.
4. **Legacy coexistence.** Inside the server transaction, query the student's records for the term (the Admin SDK allows queries in transactions). Apply a type-alias map, and never ignore archived same-term records.
5. **Authoritative preview.** `previewHash` must bind: schedule version ids, student ids with classId and category, concession ids and versions, per-line amounts, a snapshot marker for existing records, and an expiry. The post step recomputes and rejects on mismatch, which covers stale previews.
6. **Batches and recovery.** The client sends an idempotency key per batch. `billingBatches` runs a status machine with a lease (owner + expiry) and a cursor, so a crash resumes without double-posting. Locks make each chunk idempotent.
7. **Aggregation (BILL-42).** The server marks batch-created records (a field clients cannot set). The aggregator skips them, and the batch reconciles `dashboard_summaries` at the end in one write. Record any failure to reconcile as a recoverable state.
8. **Reversal.** Allow only unpaid, unarchived records, Director only, with a `reversalLogs` entry. Mark records `status: 'Reversed'` and never delete them. A paid bill requires its receipt to be reversed first. Partial reversal requires explicit confirmation.
9. **Fee schedules.** An Approved schedule is immutable, and changes create a new version. Separate creator and approver. Posting records the schedule version id per line.
10. **Tenant and authorisation.** Take schoolId from the server-side membership, never from the body. Read students on the server and check `student.schoolId`. Mirror the Student Enrichment pattern: role plus school membership, fail closed.
11. **Term lifecycle.** Refuse posting into closed or archived terms (BILL-33 area).
12. **Money.** Compute in integer pesewas on the server, and round once per line.

## 6. Independent acceptance test roadmap (none of these has been run against the emulator yet)
Emulator suites to add (`npm run test:rules` plus Admin-SDK integration):
1. Financial correctness: one schedule across 205 students (×3 fees) posts amounts identical to the preview, to the pesewa.
2. Duplicates: double-click, retry, two concurrent posters (`Promise.all` of 2–5 posts) give exactly one bill per key. Legacy random-id bill + new post is refused. Instalments 1..n are accepted, and n+1 is refused.
3. Concurrency: 2 officers post overlapping class sets at once, so the union is billed once.
4. Unauthorised: Teacher, Parent, Student, Secretary and cross-school Admin get 403. A forged schoolId, studentId or amount in the body gets 400/403. Direct client create of a scheduled fee is denied by rules.
5. Stale preview: a schedule edit, concession change or student class change after preview gets the post rejected.
6. Partial failure: kill after chunk k, resume, and the totals equal the preview with 0 duplicates. A summary mismatch between `billingBatches` and the sum of records is 0.00.
7. Reversals: unpaid reversal succeeds. Paid reversal is refused until the receipt is reversed. Archived reversal is refused. Re-billing after reversal works (generation).
8. Legacy preservation: rollover, Missing Bill Detector, Term Bill and the WS-02 reference figures (S1 1,292/12/1,304; six students 10,158/10,170; advance 700; combined 10,870; reconciliation 0.00) are unchanged.
9. Workstream A rules: the field-level rule matrix (AUD-FIN-09).
10. Scale: 500, 550, 1,000 and 5,000 synthetic students, with time, write count and aggregator lag.

## 7. Financial reconciliation evidence (measured here)
- Test files: `ws-a-independent.test.ts` (12 tests), `ws-b-independent.test.ts` (19 tests), `ws-a-perf.test.ts`, all in this folder. They were run inside the candidate worktrees under `src/lib/__claude_audit__/` and then removed.
- Workstream A reconciliation: 1 hand ledger (12 records) exact; 2,000 random ledgers with 0 mismatches.
- Workstream A samples: 2/2 sample PDFs arithmetically consistent (1,803.00 / 450.00 / 2,253.00).
- Performance (jsdom, Windows, measured while another job was running, so these are upper bounds): 205 synthetic students (22 records each), compute + combined PDF. Summary: 2,179 ms, 205 pages, 538 KiB. Detailed: 2,548 ms, 205 pages, 638 KiB. Total net payable 318,775.00 = 205 × 1,555.00, exact to the pesewa. Firestore read time was not measured.
- CI-equivalent runs (`npm ci` from each branch lockfile, clean detached worktrees, Windows):

| Check | Base `cb86c1b0` + fix `1e40bb59` | A `7f07064a` | B `5a292eea` |
|---|---|---|---|
| Lockfile sync | (shares A's install) | pass | pass |
| TypeScript ratchet (baseline 351) | 350, pass | 350, pass | 350, pass |
| Full vitest | 134/134 files, 4,253/4,253 tests | 135/135 files, 4,265/4,265 tests | 135/135 files, 4,257/4,257 tests |
| Unhandled errors (vitest exit 1) | 2: `[vitest-worker]: Timeout calling "onTaskUpdate"` | 1, text not captured | 2, text not captured |
| Math oracle | not run | ORACLE_PASSED | ORACLE_PASSED |
| Rules copies identical | n/a | identical | unchanged |
| Rules emulator tests | not run (no Java) | not run | not run |

The base has the same worker-RPC timeouts under Windows load. Treat the A/B exit codes as unconfirmed until Linux CI shows exit 0. A adds exactly 12 tests (1 file) and B adds 4 (1 file) to the base count, so no tests were lost.
- Targeted Workstream A presentation tests: 4 files, 43/43 pass (31 existing term-bill/presentation/batch tests, including Gemini's new ones, plus Claude's 12). Gemini's B1 tests: 4/4 pass.

## 8. Outstanding blockers
- Java is not installed, so the Firestore emulator and the rules tests were **not run**. Every rules statement here is from reading the code.
- No running-app or browser end-to-end check of either workstream.
- Owner decision required: push the purge-containment fix (AUD-FIN-01); fee precedence (AUD-FIN-11); `schoolSettings` read scope (AUD-FIN-20).
- WS-02 reference figures were not re-run against the candidates (they need the emulator fixtures).

## 9. Quality scores (measured items only; denominators explicit)
| Dimension | Workstream A | Workstream B1 | Meets >95%? |
|---|---|---|---|
| Financial / reconciliation accuracy (ledgers reconciled exactly / ledgers tested) | 2,003 / 2,003 = 100% (1 hand ledger, 2,000 random ledgers, 2 sample PDFs agree) | n/a: B1 posts nothing new | A: yes |
| Unexplained differences | 0.00 | n/a | yes |
| Review areas passed / areas assessed | 12 / 16 = 75% (field-level rule and performance excluded as unverified or partial) | — | no |
| Defect items enforced in posting / items claimed (BILL-34..42) | — | 1 fully (BILL-39) + 1 partly (BILL-34) / 9 = 11% full, 22% any | no |
| Auditor requirements met by helpers / targeted probes | 7 / 12 audit probes behave as required (5 confirm gaps) | 4 / 19 audit probes (15 confirm gaps); targeted at suspected weaknesses, not a random sample | no |
| Existing test suite (tests passed / tests run) | 4,265 / 4,265 = 100% | 4,257 / 4,257 = 100% | yes (exit-code caveat above) |
| TypeScript ratchet (errors ≤ baseline) | 350 ≤ 351 | 350 ≤ 351 | yes |
| Rules / emulator tests executed | 0 / required (not run) | 0 / required (not run) | not measured |

No test that was not executed is counted as passed.

## 10. Recommended corrective actions (priority order)
1. Owner: approve pushing `audit/finance-purge-containment` (`1e40bb59`). It retires the purge route and its Accounts mount; no records are touched.
2. Gemini (A): unify billing-field storage (AUD-FIN-05); wire class disclosure (AUD-FIN-06); add the rules tests (AUD-FIN-09); fix the strip and samples (AUD-FIN-16/17).
3. Joint (A): close the direct-write path for the protected fields, and write the audit entry atomically (AUD-FIN-07).
4. Joint (B): redesign occurrence keys and ids per section 5 (items 2–4) before B2. Correct the B1 plan's "complete" claims for BILL-35/37/38.
5. Gemini (B): fee-resolution guards (AUD-FIN-10) and diagnostic accuracy (AUD-FIN-12).
6. Verification: confirm the BILL-37 premise (AUD-FIN-13) and the admin-guard membership gap (AUD-FIN-08).
