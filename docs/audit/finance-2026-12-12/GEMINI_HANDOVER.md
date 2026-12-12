# Finance audit: consolidated handover to Gemini (2026-12-12)
- From: Claude, Independent Auditor and Corrective Engineer.
- To: Gemini, Primary Developer.
- Coordinator: ChatGPT. Final authority: owner.

Claude stops corrective work here. Gemini owns every open item below. Claude returns for the targeted final independent acceptance audit once the items are fixed and owner UAT preparation is done. Per AGENTS.md §9, do not weaken any audit fix without a `JOINT_REVIEW`.

## 1. Candidate identities
| Item | SHA | Remote | State |
|---|---|---|---|
| `fixed-version` (base) | `cb86c1b0fe95e6bfd038339f47d61c8e0b19129a` | yes | Contains **neither** the purge hotfix nor the A corrections |
| Purge containment hotfix `audit/finance-purge-containment` | `1e40bb59fa3999ca2c0777887d75d9ff49fe0484` | yes | Verified by Claude. Not in `fixed-version`. Production was still serving pre-hotfix code when last checked; only the owner can confirm what is live (Vercel). |
| Workstream A candidate `feat/term-bill-refinements` | `7f07064a23ba1eb65ff5eaf725e9ab2d93d3b59c` | yes | Untouched |
| Workstream A corrections `audit/ws-a-term-bill-corrections` | `648e2a5d5d203b7373f5792410df5ba0f1d6860e` (parent `7f07064a`) | see push report | Corrects AUD-FIN-05/06/07, adds the AUD-FIN-09 test |
| B1 / B2 / B3 `feat/comprehensive-student-billing` | `5a292eea` → `afa9e322` → `f5c45489350f38c93e5d994e1714fd860fbbc0dc` | yes | Linear chain. B3 is **NOT ACCEPTED**. B3 lacks `1e40bb59`: rebase before integration. |

## 2. Evidence status legend
- **EXEC**: independently executed by Claude.
- **DEV**: developer-reported, not re-executed by Claude.
- **CODE**: established by code reading only.
- **NOT RUN**: needs the Firestore emulator (Java was never installed on the audit machine).

## 3. Preserved, completed evidence (do not regenerate; re-run to confirm)
- **Workstream A reconciliation: 2,003/2,003 ledgers exact.** EXEC on `7f07064a`, re-confirmed on `648e2a5d`.
  - Hand ledger: previous 338.67, net payable 1,231.52, difference 0.00.
  - 2,000 random ledgers: 0 mismatches.
  - Samples: 1,803 / 450 / 2,253.00.
  - Files: `evidence/ws-a-independent.test.ts.txt`.
- **PDF: 150/150 line items printed, pagination correct.** EXEC (same file).
- **Bulk performance: 205 students.** Summary 2,179 ms, Detailed 2,548 ms, total 318,775.00 exact. EXEC (`evidence/ws-a-perf.test.ts.txt`).
- **B1 gap tests:** `evidence/ws-b-independent.test.ts.txt` (19 tests). EXEC.
- **B3 repros:** `evidence/ws-b3-independent.test.ts.txt`, 13/13 as written. EXEC against B3's real posting/reversal service with an in-memory Firestore stand-in (serial; proves logic, not concurrency).
- **CI-equivalent runs:**

| Commit | Files | Tests | TypeScript (ratchet ≤ 351) | Lockfile | Oracle |
|---|---|---|---|---|---|
| `7f07064a` | 135/135 | 4,265/4,265 | 350 | ok | pass |
| `648e2a5d` | 136/136 | 4,272/4,272 | 350 | — | — |
| `5a292eea` | 135/135 | 4,257/4,257 | 350 | ok | pass |
| `f5c45489` | 136/136 | 4,263/4,263 | 350 | ok | pass |

  Every run had 1–2 `vitest-worker onTaskUpdate` timeouts: Windows load, not failures. All EXEC.

To run an evidence file: copy it to `src/lib/__claude_audit__/<name>.test.ts` in a worktree at the stated commit, run `npx vitest run <path>`, then delete the folder. Tests named `DEFECT`/`GAP` assert today's defective behaviour, so **they must FAIL once the defect is fixed.** Convert each into a positive regression test in your fix.

## 4. Emulator and rules checks NOT YET EXECUTED (explicit)
1. **AUD-FIN-09:** `tests/rules/billing-contact-settings.rules.test.ts` on `648e2a5d`. Written, never run.
2. **The existing `tests/rules` suite** on `648e2a5d` and on `f5c45489`. Not run by Claude.
3. **B3 bypass probe:** a finance-role client creates a `financialRecords` bill, and updates `billedAmount`, through the client SDK. Expected today: **allowed** (rules unchanged). This disproves "zero bypass pathways". Required after fix: denied.
4. **AUD-FIN-23 probe:** an Accountant client creates `schoolSettings/{id}/feeSchedules/x` with status 'Approved', and edits an Approved schedule's amount. Expected today: allowed. Required: denied.
5. **Hotfix residual R1:** an Admin client deletes a **paid**, non-archived bill. Expected today: allowed. Required: denied.
6. **Gemini's B3 emulator script** (`scripts/verify-stage-b3-emulator.ts`): 410-charge post, concurrency 50/50, resume 25→60, reversal 58, scale 550 / 1,000 / 5,000. All DEV only.
7. **AUD-FIN-13:** confirm the 500-writes-per-batch premise on the emulator.

## 5. Outstanding findings (31 IDs; full rows in `FINANCE_AUDIT_DEFECT_REGISTER.csv`)

### High
| ID | Class | Finding | Acceptance criteria | Evidence |
|---|---|---|---|---|
| AUD-FIN-01 (residual R1) | CLAUDE_FIX → Gemini | Rules let Admin delete paid, non-archived bills. Purge UI retired by `1e40bb59`. | Rules deny client delete of any bill with `amountPaid > 0` or status Paid/Partially Paid, for every role. Emulator test (§4.5) passes. `1e40bb59` contained in the release line. | Route: EXEC/CODE. Rules: NOT RUN |
| AUD-FIN-02 | GEMINI_BUILD | Client SDK can still create/update `financialRecords`, bypassing B3. | Rules deny client create of non-daily scheduled-fee bills and client change of `billedAmount`. Every UI posting path calls the server API. §4.3 probe denied. Existing daily billing still works (its tests green). | CODE; NOT RUN |
| AUD-FIN-03 | JOINT_REVIEW | Duplicate model: free-text occurrence keys; mixed full-term + instalment both post; archived same-term bills ignored. | Occurrences derived server-side from the approved schedule's instalment plan. Full-term after an instalment (and the reverse) refused or flagged. Archived same-term bills block. The ws-b3 `DEFECT mixed…` and `DEFECT closed…` tests fail. | EXEC |
| AUD-FIN-04 | JOINT_REVIEW | Ids stripped/truncated to 180 characters: distinct students collide and the second is silently skipped. | Lock/record ids = fixed-length hash of the canonical billingKey. Collision test posts 2 of 2. No silent skip: any skip is listed per student in the batch result. | EXEC |
| AUD-FIN-21 | JOINT_REVIEW | Bills marked `Reversed` still count as owed: term bill, statements, finance summary, aggregator, student balances, credit allocation. | One agreed reversal representation, excluded everywhere: `term-bill.ts`, `statement-ledger.ts`, `finance-summary.ts`, `financial-analytics.ts`, `financials.ts`, `credit-allocation*.ts`, `legacy-record-assessment.ts`, `functions/src/dashboard-aggregators.ts`. Added to the `FinancialRecord` status type. The 3 ws-b3 ledger tests fail. WS-02 reference figures unchanged. | EXEC |
| AUD-FIN-22 | GEMINI_BUILD | Rebill after reversal overwrites the reversed record (same id, `tx.set` without merge). | Reversed records immutable. A rebill creates a new id (generation) via `tx.create`. Both records present afterwards, reversal fields intact. ws-b3 test fails. | EXEC |
| AUD-FIN-23 | CLAUDE_FIX → Gemini | Fee schedules writable directly by any finance role (rules wildcard). | Client writes to `feeSchedules` denied (server API only). Reads limited to own school. §4.4 probe denied. | CODE; NOT RUN |

### Medium
| ID | Class | Finding | Acceptance criteria | Evidence |
|---|---|---|---|---|
| AUD-FIN-05 | GEMINI_BUILD | Stale bulk payment instructions | **Corrected in `648e2a5d`.** Integrate it. Optional one-off migration of `schools.*` billing values (owner decision). | EXEC |
| AUD-FIN-06 | GEMINI_BUILD | Class disclosure missing on bills | **Corrected in `648e2a5d`.** Integrate it. | EXEC |
| AUD-FIN-07 | JOINT_REVIEW | Unaudited direct writes to billing fields | **Corrected in `648e2a5d`.** Closes when §4.1 passes. | EXEC (unit) / NOT RUN (rules) |
| AUD-FIN-08 | VERIFICATION_REQUIRED | `requireSchoolAdmin` passes any schoolId when the admin has none recorded | Non-super-admins need a recorded membership; staff/users schoolIds must agree. Owner-approved read-only check for such accounts. | CODE |
| AUD-FIN-09 | GEMINI_BUILD | Rules tests for protected fields | §4.1 passes in CI (`foundation-verification.yml`). | NOT RUN |
| AUD-FIN-10 | GEMINI_BUILD | Fee resolution guards (partly fixed) | Non-Approved, other-school or other-term schedules rejected. Concession without feeType does not waive every fee. Gross/discount reported correctly. | EXEC (partial) |
| AUD-FIN-11 | OWNER_DECISION | Precedence class > category > section | Owner decides; implement and test. | CODE |
| AUD-FIN-12 | GEMINI_BUILD | Historical diagnostic accuracy | Identity resolver, archived reported separately, missing vs inconsistent termId split, emulator fixture with known counts. | CODE |
| AUD-FIN-13 | VERIFICATION_REQUIRED | 500-write premise | §4.7. | NOT RUN |
| AUD-FIN-24 | GEMINI_BUILD | Preview expiry not enforced | Post rejects an expired preview (409). The hash binds a server-issued time. ws-b3 expiry test fails. | EXEC |
| AUD-FIN-25 | OWNER_DECISION | Non-approvers post arbitrary custom amounts school-wide | Owner sets policy (Director approval and/or cap). Server enforces it. Test for an Accountant posting a custom amount. | EXEC |
| AUD-FIN-26 | GEMINI_BUILD | 58-vs-59: archived student re-proposed; batch `completed` with delta −400 | Archived same-term bills count as billed. Preview count = posted count. A batch with delta ≠ 0 is never `completed`. | EXEC |
| AUD-FIN-27 | GEMINI_BUILD | Schedule term not checked | `schedule.termId` must equal the request termId. ws-b3 test fails. | EXEC |
| AUD-FIN-28 | JOINT_REVIEW | `dashboard_summaries` totals: two writers, two formulas | One writer or one formula. After post and reversal, totals equal the nightly rebuild to 0.00. | EXEC (overwrite) / CODE |
| AUD-FIN-29 | GEMINI_BUILD | Reversal not transactional | Each record re-read in a transaction; refused if paid at commit time. Concurrency test on the emulator. | CODE |
| AUD-FIN-31 | CLAUDE_FIX → Gemini | TS ratchet fails open when tsc does not launch | `tsc-report.mjs` exits non-zero on spawn error or missing tsc output. Test with tsc unavailable. | EXEC (observed) |

### Low
| ID | Class | Finding | Acceptance criteria | Evidence |
|---|---|---|---|---|
| AUD-FIN-14 | GEMINI_BUILD | Chunk planner constant / oversize item | One constant; throws when one item exceeds the budget. | CODE |
| AUD-FIN-15 | GEMINI_BUILD | Empty classId for unassigned students | Reported fixed in B3 (developer test). Claude to confirm at final audit. | DEV |
| AUD-FIN-16 | GEMINI_BUILD | Detailed page-1 strip does not add up with unpaid daily levies | Strip shows the unpaid levies; totals add to NET PAYABLE. | EXEC |
| AUD-FIN-17 | GEMINI_BUILD | Sample PDFs: lone enquiries box, weekend levies, double parentheses | Regenerated samples free of these. | EXEC |
| AUD-FIN-18 | GEMINI_BUILD | Fallback contact labelled with a non-finance designation | Fallback always labelled "School Office". | EXEC |
| AUD-FIN-19 | GEMINI_BUILD | Billing-contact API blanks omitted fields (still true in `648e2a5d`) | Only supplied fields written, or all fields required. | CODE |
| AUD-FIN-20 | OWNER_DECISION | `schoolSettings` (and fee schedules) readable cross-school | Reads restricted to own school. | CODE |
| AUD-FIN-30 | GEMINI_BUILD | Non-atomic post/reversal audit logs; full-collection preview reads; creator may self-approve | Audit written with the final batch write; preview queries by term; approval needs a second person (or owner waiver). | CODE |

## 6. Architecture requirements (B3 meets 1 of 12 fully)
Full text is in `FINANCE_AUDIT_REPORT.md` §5; the B3 assessment is in `WS_B_SUCCESSOR_AUDIT_B2_B3.md` §6.
- **Not met:** #3 occurrences from an approved plan; #7 a single aggregation writer; #11 closed-term refusal.

## 7. Owner UAT boundary
- **Safe on isolated synthetic previews:** Workstream A (`7f07064a` + `648e2a5d`) term bills; the B3 Fee Schedules card; the bulk-billing **preview**; batch history.
- **Isolated synthetic project only:** B3 posting.
- **Do not use:** B3 reversal, until AUD-FIN-21/22 are fixed.
- **Not authorised:** production posting, merge, deployment, or any financial record change.
