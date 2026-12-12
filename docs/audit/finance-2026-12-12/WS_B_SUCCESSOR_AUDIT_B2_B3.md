# Workstream B successor audit: B2 `afa9e322`, B3 `f5c45489`
Auditor: Claude (Independent Auditor and Corrective Engineer). Date: 2026-12-12. Synthetic data only. Nothing pushed, merged or deployed.

## 1. Identities and ancestry (verified with git)
| Stage | SHA | Parent | Date | Subject |
|---|---|---|---|---|
| B1 | `5a292eea4d1d2dc2efb65e6739f2098b3d0ad3a2` | `cb86c1b0` | 2026-12-12 | Stage B1 |
| B2 | `afa9e322fe31cbb8290fc83000028c092abcc402` | `5a292eea` | 2026-12-12 11:56 | Stage B2 |
| B3 | `f5c45489350f38c93e5d994e1714fd860fbbc0dc` | `afa9e322` | 2026-12-12 12:13 | Stage B3 |

- The chain is linear: B1 → B2 → B3. B2's parent is `5a292eea`, which is the B1 commit I audited and the SHA on the remote. Any other SHA reported for B1 is not an ancestor of B3, so B2 and B3 were built on the audited B1.
- Diff from B1 to B3: 15 files, +3,822 / −65 lines. **`firestore.rules` is unchanged.**
- B3 does not contain the purge hotfix `1e40bb59`, because it is based on `cb86c1b0`. B must be rebased before integration, or the purge route comes back.

## 2. High findings (reported immediately)
| ID | Finding | Evidence |
|---|---|---|
| AUD-FIN-21 | **A bill that B3 marks `Reversed` is still treated as owed by every existing ledger:** term bill, finance figures, statements, the dashboard aggregator, the per-student balance index, and credit allocation. A student's credit can be allocated to a cancelled charge. | Executed: 3 tests (`termBillPlacement` → 'current'; `computeLedgerFigures.gross` = 400; `orderAllocationTargets` includes the reversed bill). Code: `term-bill.ts:133`, `finance-summary.ts:127`, `statement-ledger.ts:110`, `credit-allocation.ts:46`, `functions/src/dashboard-aggregators.ts:306,873,939` all exclude only archived / 'Pending Reversal'. The `FinancialRecord` status type (`types.ts:704`) has no 'Reversed'. |
| AUD-FIN-22 | **Re-billing after a reversal overwrites the reversed record.** The reversal deletes the lock. The rebill then `tx.set`s, without merge, on the same deterministic id. `reversedAt`, `reversedBy` and `reversalReason` are destroyed, and the original batch loses its records. | Executed: after rebill, 2 documents remain (same ids), status Unpaid, reversal fields undefined, batchId = the new batch. `billing-post-service.ts:472,739`. |
| AUD-FIN-23 | **Fee schedules can be written directly by any finance role.** The rules wildcard `schoolSettings/{docId}/{sub}/{subDoc}` gives write to `isFinanceRole()`. An Accountant can therefore create a schedule with status 'Approved', or change an Approved schedule's amounts in place, bypassing the approver, the versioning and the approval history. Any signed-in user of any school can read the schedules. | `firestore.rules:648-652` (unchanged). The API route itself is sound. Emulator test not run (no Java). |
| AUD-FIN-02 (still open) | **The "zero bypass pathways" claim is not supported.** The Accounts forms now call the server API (good). But the rules still let finance roles create `financialRecords` and update `billedAmount` from the client SDK. So every B3 control (locks, preview hash, schedule approval, audit) can be bypassed with the user's own token. | `firestore.rules` unchanged from B1 to B3. |

## 3. Reversal test: 58 reversed, 59 eligible for re-billing
Gemini's emulator script (`scripts/verify-stage-b3-emulator.ts:319-384`) does the following:
1. It posts 60 bills of 400.
2. It marks 1 bill Paid and 1 bill **archived**.
3. It reverses the other 58.
4. It previews a re-bill.

The 59 proposed are **58 reversed students + the 1 student whose bill is archived.** The archived bill still exists, but duplicate detection ignores archived records, so the student is offered a second charge for the same term and fee.

**This is not financially legitimate.**
- The script never posts the re-bill, so the consequence was never observed.
- I executed the analogue (3 students: 1 archived, 2 reversed):
  - preview proposes 3;
  - post: 2 posted, 1 skipped (the archived bill's lock still exists);
  - `reconciliation.delta` = −400.00, yet the batch status is still `completed`.
- So preview and post disagree. If the archived bill is a legacy bill with no lock, a real second charge is posted: executed, 1 posted on top of an archived paid legacy bill.
- Correction: archived same-term bills must count as billed (block, or flag for review). A batch with a non-zero delta must not report `completed`.

## 4. Status of earlier findings (B scope)
| ID | Status at B3 | Basis |
|---|---|---|
| AUD-FIN-01 purge | Closed by hotfix `1e40bb59` (separate line). **Not in B3.** Rules R1 (Admin may delete paid non-archived bills) is still open. | git; hotfix verdict |
| AUD-FIN-02 posting enforcement | **Partially corrected.** The server API exists and the UI forms are routed through it. The rules bypass remains. | code; diff |
| AUD-FIN-03 duplicate model | **Open.** Mixed full-term + instalment both post. Free-text `occurrenceKey`. Archived same-term bills ignored. | executed (2 tests) |
| AUD-FIN-04 ids | **Partially corrected.** Lock + `tx.create` in one transaction (concurrency OK). Ids are still stripped/truncated: two students whose ids differ only after character 180 collide, and the second is **silently not billed** (skipped). Reversal semantics regressed into AUD-FIN-22. | executed |
| AUD-FIN-10 schedule resolution | **Partially corrected.** Preview checks Approved status and the school. It does **not** check the schedule's term (a T1 2025-26 schedule billed into T2 2026-27, executed). Custom amounts are open to non-approvers (AUD-FIN-25). | executed |
| AUD-FIN-11 precedence | Not re-verified (OWNER_DECISION) | — |
| AUD-FIN-12 diagnostic | Open (file unchanged) | git diff |
| AUD-FIN-13 500-write premise | VERIFICATION_REQUIRED (still) | — |
| AUD-FIN-14 chunk cap | Partially corrected (B3 uses `2*chunk+2` ≤ 402; the oversize-item guard is unchanged) | code |
| AUD-FIN-15 empty classId | Corrected per Gemini's unit test ("rejects unassigned classes"). Developer-reported; not independently executed. | developer test |
| AUD-FIN-20 settings readable cross-school | Open; it now also covers fee schedules | rules |

## 5. New findings (besides the Highs above)
| ID | Sev | Class | Finding |
|---|---|---|---|
| AUD-FIN-24 | Medium | GEMINI_BUILD | Preview expiry is returned but never enforced. The hash has no time component. The same preview hash was accepted 30 days later (executed). |
| AUD-FIN-25 | Medium | OWNER_DECISION | A non-approver can post any custom one-off amount, for any fee type, to the whole school. A free-text reason is enough, and the legacy forms auto-fill it. Executed: an Accountant posted 2 × 9,999.99. The owner must decide whether ad-hoc charges need Director approval. |
| AUD-FIN-26 | Medium | GEMINI_BUILD | Archived-protected student is re-proposed. The batch reports `completed` with delta ≠ 0 (section 3). |
| AUD-FIN-27 | Medium | GEMINI_BUILD | The schedule's term is not checked against the request term (executed). |
| AUD-FIN-28 | Medium | JOINT_REVIEW | **Dashboard summaries have two writers with different formulas.** B3 overwrites `totalBilled`, `totalCollected` and `totalOutstanding` with billed−waiver, excluding Reversed bills, and with collected = `amountPaid` on bills. The aggregator's nightly rebuild and increments use billed (Reversed included) and receipts. Figures flip between runs, and increments apply to an overwritten base. The overwrite was executed; the aggregator side is from code. |
| AUD-FIN-29 | Medium | GEMINI_BUILD | **Reversal is a plain batch, not a transaction.** A payment recorded between the read and the commit can see a paid bill marked Reversed and its lock deleted. |
| AUD-FIN-30 | Low | GEMINI_BUILD | Audit log entries for post and reversal are written after the commit (not atomic). Each preview reads the whole school's `financialRecords` (cost and latency at scale). Fee-schedule approval allows creator = approver via `approveImmediately`. |

## 6. The 12 architecture requirements against B3
| # | Requirement | B3 |
|---|---|---|
| 1 | Single enforcement point (rules deny client posting) | Partial (rules unchanged) |
| 2 | Hashed lock id, `tx.create`, generation | Partial (lock+create yes; truncation, no generation, lock deleted on reversal) |
| 3 | Occurrences from approved instalment plan | Not met |
| 4 | Legacy coexistence inside the transaction, archived counted | Partial (pre-transaction snapshot only; archived ignored) |
| 5 | Authoritative preview with expiry | Partial (server recompute + hash; expiry not enforced) |
| 6 | Batch status machine, resume | Partial (resume works; no idempotency key or lease) |
| 7 | Aggregation: server marker, single reconcile | Not met (conflicting writers, AUD-FIN-28) |
| 8 | Controlled reversal | Partial (Director-only, unpaid-only, confirmation; non-transactional; ledgers ignore it; rebill overwrites) |
| 9 | Immutable approved schedules, separation of duties | Partial (API sound; rules allow direct writes; creator may approve) |
| 10 | Tenant and authorisation | Met with caveat (membership check fails closed; schedules readable cross-school) |
| 11 | Term lifecycle (closed terms refused) | Not met |
| 12 | Money in integer pesewas | Partial (2-dp rounding per line; totals exact in all executed cases) |

Fully met: **1 of 12 (8%)**. Partial: 8 of 12. Not met: 3 of 12.

## 7. Executed evidence (independent)
`ws-b3-independent.test.ts` (this folder) ran in the `f5c45489` worktree: **13/13 tests as written.** 12 of them assert the current defective behaviour; 1 is the baseline post (4 bills, 1,600.00, delta 0).

It uses B3's real `executeAuthoritativeBillingPost` and `executeControlledBatchReversal` against an in-memory Firestore stand-in. Transactions are serial, so it proves logic defects, **not** concurrency, and it is not a substitute for the emulator.

CI-equivalent run on `f5c45489`, independently executed with my audit tests removed:
- lockfile in sync;
- TypeScript 350 ≤ 351 (raw tsc output checked);
- vitest **136/136 files, 4,263/4,263 tests**. That is B1's 4,257 plus 6 in `bulk-billing-preview.test.ts`;
- 2 unhandled `vitest-worker` timeouts (Windows load; same on every base run);
- math oracle passed (0 discrepancies).

Emulator rules tests were not run. These green checks do not cover any of the defects above.

Developer-reported, not re-executed here (needs Java):
- 205×2 = 410 charges, delta 0;
- concurrency 50/50;
- resume 25 → 60;
- scale 550 / 1,000 / 5,000.

## 8. Owner UAT (isolated synthetic previews only)
- **Safe for controlled owner testing now** (read-only or non-posting):
  - Fee Schedules card: create Draft → approve. Watch for AUD-FIN-23, which is invisible in the UI.
  - Bulk Bill Students **preview** step: totals, exclusions, duplicate flags.
  - Batch history list.
- **Not for production, and only on an isolated synthetic project:** post, resume and reversal. Reversal must not be used at all until AUD-FIN-21/22 are fixed. A reversed bill stays owed on statements and term bills, and a re-bill erases the reversal.
- **Not ready:** any production financial posting through B3.
