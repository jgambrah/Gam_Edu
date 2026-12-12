# Workstream A: targeted corrections and acceptance verdict
- Branch: `audit/ws-a-term-bill-corrections`, local commit `648e2a5d`, parent `7f07064a`. `7f07064a` itself is untouched.
- **Not pushed.** Worktree: `Gam_Edu_auditAfix`.

## Corrections
| Finding | Correction | Evidence |
|---|---|---|
| AUD-FIN-05 stale bulk payment instructions | `termBillProfile()` takes the 9 billing fields **only** from `schoolSettings`, for both single and bulk bills. General school details still merge, with `schools` winning. School Profile no longer edits or copies billing fields; it points to Finance Settings → Billing Contact. | 3 unit tests (identical fields single vs bulk; a stale `schools` copy ignored; a field missing from settings stays absent) |
| AUD-FIN-06 class disclosure | Both dialogs use `resolveStudentClassDetailForPeriod` on the bill's included records. Historical terms are detected. Legacy records count as class evidence via `termStampOfRecord`. Class names are fetched for record classIds (same-school check, at most 20). The note prints on the preview (`term-bill-class-note`) and the PDF. | 4 unit tests (legacy evidence, fallback note, transfer note, PDF prints the note) |
| Found in passing | Gemini's dialog fed the **historical** class into daily-rate lookup. Daily rates follow the current class again. | code review |
| AUD-FIN-07 unaudited direct writes | `firestore.rules` refuses the 11 protected fields (9 billing fields + `billingContactUpdatedAt`/`By`) from **every** client role, admins included. The API writes settings and the `auditLogs` entry (with `changedFields`) in one batch, bounds the body at 16 KiB and validates JSON. Deleting the settings doc is now super-admin only. | rules test written; see AUD-FIN-09 |
| AUD-FIN-09 rules tests | `tests/rules/billing-contact-settings.rules.test.ts` covers: dir/admin/acc/bursar denied on each protected field; rates and term still writable; unchanged repeats allowed; create with/without protected field; teacher/parent/other-school denied; delete denied; parent read. | **NOT EXECUTED.** No Java on this machine. Remains open until run. |

## Regression (independently executed, worktree `648e2a5d`)
- Targeted: 4 files, **38/38** tests.
- Full vitest:
  - **136/136 files, 4,272/4,272 tests**. That is base `7f07064a`'s 4,265 plus my 7.
  - 2 unhandled `vitest-worker onTaskUpdate` timeouts. These are Windows load; the same class of error appeared on every base run.
- TypeScript: **350 errors ≤ baseline 351**, the same as base A. None are in changed files.
- Rules files identical (hash check).
- Reused evidence, unaffected by these changes:
  - reconciliation 2,003/2,003 exact (hand ledger difference 0.00);
  - PDF 150/150 lines with pagination.

  The 7 reconciliation and PDF tests of `ws-a-independent.test.ts` still pass on the corrected code. The legacy-class "gap" test now fails, as intended, because the gap is closed.
- Tooling finding: `scripts/audit/tsc-report.mjs` reported **0 errors and passed the ratchet** when its `npx tsc` spawn failed on this machine. It never checks the spawn result, so the gate fails open. Recorded as AUD-FIN-31.

## Behaviour changes the owner should know
1. Billing values stored only on `schools.*` (legacy) are no longer shown. Schools whose contact was only ever set through School Profile must re-enter it once in Finance Settings → Billing Contact. A one-off migration is an option; it was not run.
2. Admins and Directors can no longer change billing contact fields from the client SDK. Only the API can.

## Verdict
**Workstream A (`7f07064a` + `648e2a5d`): ACCEPTED for owner UAT on an isolated synthetic preview. NOT yet certified for production.**
- Two open conditions remain:
  1. the rules test must pass on the emulator (needs Java, or CI on a PR to `fixed-version`);
  2. Low items AUD-FIN-16..19 stay open; none affects amounts.
- Quality: of the 4 targeted A findings (AUD-FIN-05/06/07/09), 3 are corrected with executed tests and 1 (AUD-FIN-09) is written but not executed: **3/4 (75%) verified**. Reconciliation 2,003/2,003 (100%); PDF lines 150/150 (100%).
- AUD-FIN-08 (admin-guard membership) is not in this correction's scope and stays open.
