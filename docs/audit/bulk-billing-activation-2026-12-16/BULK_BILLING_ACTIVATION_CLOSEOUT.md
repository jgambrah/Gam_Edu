# Bulk Billing activation incident: closeout (16 Dec 2026)

Status: **CLOSED.** No secret values appear in this document.

## 1. Incident
A school received 503 "Bulk billing posting is currently in read-only inspection mode pending final acceptance and owner
activation (GAM_EDU_ENABLE_BULK_BILLING_POST)". Sole cause: that server-side flag did not exist in Vercel Production, so the
fail-closed release gate (correctly) refused bulk posting. Previews and single-student billing were never affected.

## 2. What changed
* Code: commit `29d3a7e7454306f3f1bf8a8ca1f888b6fc8d90d1` on `fixed-version` (parent `8515fdc1`). One genuine defect was
  fixed first: a fee with no configured rate resolved to GH₵0 and posted as an eligible zero bill, consuming the billing
  lock for that student/fee/term. Now it is "Rate Not Configured" (needs review, never billed); an explicit GH₵0
  class/category/section rate is "not applicable" (skipped). Production signing now fails closed if no secret is configured.
  Also `maxDuration = 300` on the post and reverse routes, and clearer partial-completion messages in the dialog.
* Configuration (Vercel project `gam-edu`, **Production scope only**, values hidden): `GAM_EDU_ENABLE_BULK_BILLING_POST=true`
  and a dedicated randomly generated `BILLING_PREVIEW_SIGNING_SECRET`. Firebase credentials unchanged. Preview and
  Development scopes unchanged.

## 3. Release and rollback evidence
| Item | Value |
|---|---|
| Serving production SHA | `29d3a7e7454306f3f1bf8a8ca1f888b6fc8d90d1`, Production deployment recorded `2026-12-16T20:32:13Z` (GitHub deployments API, state `success`) |
| Production deployment URL | https://gam-fkhggor2z-gam-it-solutions.vercel.app (domain https://gam-it-service.app) |
| Preview of the same SHA | https://gam-4fet5k1xj-gam-it-solutions.vercel.app |
| CI | Foundation verification run `49882908534`: success |
| Previous production (rollback target) | `a58e33e8`, deployment https://gam-11hii08jw-gam-it-solutions.vercel.app (promoted `2026-12-16T15:12:50Z`) |
| Earlier production | `7b86040d` (2026-12-16T12:55Z), `3cefe0cb` (2026-12-15T15:23Z) |

Caveat: `a58e33e8` as a rollback target restores the older code **without** the zero-rate fix; if it is ever used while the
flag is `true`, an unconfigured rate could again post as GH₵0. Prefer the disable procedure in section 5.

## 4. Verification summary
* Synthetic data only; no live record was created or changed by the audit.
* Billing activation acceptance suite (28 tests, includes preview-to-post reconciliation at 50/200/500/1,000 students, duplicates,
  concurrency, interruption and recovery, stale or tampered previews, cross-school and role checks, signing fail-closed and rotation).
  Negative control against the unfixed baseline: 8 failures, proving the tests detect the defect.
* Real Firestore emulator suite on the production posting code (12 tests): same-preview concurrent posting, deterministic locks,
  interruption and resume, outage recovery, missing vs zero rate, stale preview, cross-school isolation, reversal and rebilling;
  100% accuracy, zero reconciliation differences. Emulator timings are not production timings.
* **Full Firestore and Storage rules suite (emulator, `npm run test:rules`): 24 files, 1,270 passed, 1 skipped
  (a pre-existing skip in the junior rules file), 0 failed.** No material defect.
* Dialog end-to-end flow (7 tests) and screenshots are preserved on the local branch below.
* Local full vitest earlier: 2 failures that are not billing: a Smart School Bell packaging determinism test (Windows-only; fails
  on the untouched baseline) and a load timeout in an observation-scoring oracle (passes alone). Remote CI on Linux was green.

## 5. Production feature control and emergency disable (as deployed)
The only control in production is the server environment variable `GAM_EDU_ENABLE_BULK_BILLING_POST` (exact value `true`
enables; unset or anything else disables). It is read at request time inside one deployment, but a change takes effect only on
a **new deployment**.
* **Emergency disable:** Vercel > `gam-edu` > Settings > Environment Variables > set `GAM_EDU_ENABLE_BULK_BILLING_POST` to
  `false` (or delete it) for Production, then Redeploy or promote again. New bulk posting then returns 503 and writes nothing.
  Previews and single-student billing keep working.
* **Reversal:** batch reversal shares this same flag, so it is available while the flag is `true` and unavailable when disabled.
  It remains restricted to Director/Administrator, requires a reason, protects paid or partly paid bills and writes an audit entry.
  Reversal stays restricted as instructed; do not widen it.
* **Recovery after interruption:** run a fresh preview; posted charges show as already billed and only the remainder posts.
* **Signing secret:** do not rotate during operation. If rotated, redeploy; all earlier previews become invalid and a new preview is simply run.
  If the secret is missing, billing previews and posting fail closed ("Billing was not performed").
* No source change is needed to enable or disable the feature, and the flag must never be hard-coded.

## 6. Owner-confirmed production operation
Owner reported on 16 Dec 2026 that the school successfully completed Bulk Billing in live production (Term Bills generated and
printed). This is **owner-confirmed, not independently verified by the auditor**: no production data was read or modified by
the audit and no live batch id, count or total has been inspected.

## 7. Deferred, not deployed (isolated local worktree, not pushed)
Branch `local/bulk-billing-school-activation-unreviewed` in the local worktree `Gam_Edu_bulk` (commit `727caad8`, unreviewed):
per-school activation switch (default disabled), instant no-redeploy suspension, reversal separated from the posting flag,
preview-table usability changes, real-Firestore emulator suite, dialog flow tests, screenshots and a proposed runbook.
Needs its own review before any push; it changes the live behaviour (a school would need an activation record).
Other deferred items: add a Preview-scope signing secret if finance previews on preview deployments are needed; add a resume
button in the dialog (recovery today is a fresh preview); measure real production timings for a 1,000-student school
(Vercel Pro supports the 300 s limit; Fluid compute status was not verified).

## 8. Formal limitations and freeze (owner-accepted closeout, 16 Dec 2026)
1. The 1,270 passing rules tests were run on a local tree that **included unreviewed local changes** (commit 727caad8 content). They are **not exact-production-SHA acceptance evidence** for 29d3a7e7. Exact-SHA evidence is the remote Foundation verification run 49882908534 (which includes the emulator rules job) and the acceptance suites run on 29d3a7e7.
2. Successful production Bulk Billing is **owner-confirmed**, not independently verified.
3. **Batch Reversal shares the Bulk Billing activation flag** (GAM_EDU_ENABLE_BULK_BILLING_POST) and is **not independently disabled**: it cannot be switched off without also stopping new bulk posting.
4. Independent Batch Reversal activation and instant suspension remain **deferred control improvements** (unreviewed work preserved locally as 727caad8, never pushed to ixed-version, never deployed).
5. **Schools should not undertake Batch Reversal** pending separate acceptance.
6. The Finance workstream is **frozen** unless a genuine operational defect is reported. PRs #4, #5 and #6 were left unchanged.
