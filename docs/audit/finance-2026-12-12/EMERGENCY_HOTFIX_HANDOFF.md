# Emergency hotfix handoff: AUD-FIN-01 (legacy billing purge), 2026-12-12

**Verdict: hotfix VERIFIED. Recommend manual production promotion after the owner's Vercel checks below.**

## Candidate
- Branch `origin/audit/finance-purge-containment` = `1e40bb59fa3999ca2c0777887d75d9ff49fe0484` (checked with `git ls-remote` after fetch; this audit did not push again).
- Parent `cb86c1b0fe95e6bfd038339f47d61c8e0b19129a`, which is still `origin/fixed-version`. Fast-forwardable, with no other commits between them.
- Audit worktree `Gam_Edu_auditFix` is clean on this commit.

## Changed files (2 files, +18 / −49)
1. `src/app/dashboard/finance/purge-springfield/page.tsx`: the page is replaced by a static "This tool has been retired" card that links to Accounts. No Firestore access.
2. `src/app/dashboard/accounts/page.tsx`: removes three things and nothing else:
   - the `TargetedBillingPurgeTool` import;
   - the "Purge Springfield Third Term Bills" menu item and its separator;
   - the `activeForm === 'targeted-purge'` render block.

## What is not affected (verified from the diff)
- No other line of the Accounts page changes, and no file under `lib`, `functions`, the rules or the API changes. This covers single and bulk billing, the termly and daily canteen/transport forms, payments and receipts, waivers and adjustments, reversals and the reversal log, rollover, and Term Bills.
- An unused `'targeted-purge'` value remains in a TypeScript union type. It is harmless.
- `TargetedBillingPurgeTool.tsx` remains in the repository, but nothing imports it, so it is no longer bundled or reachable.

## Focused regression (independently executed, Windows, `npm ci` from the lockfile)
- Full vitest on `1e40bb59`: 134/134 files and 4,253/4,253 tests pass. There are 2 unhandled `[vitest-worker]: Timeout calling "onTaskUpdate"` errors; this is Windows test-runner load, not a test failure. CI is `fixed-version`-only, so the Linux CI run happens on merge or PR.
- TypeScript ratchet: 350 errors against a baseline of 351, so it passes.
- No module in `src` imports the purge tool or `TemporaryResetTool` (checked with `git grep`).
- **Not run:** `next build` and a browser check of the retired page. The rules emulator is not relevant because no rule changed; it was also unavailable (no Java).

## Authorisation and remaining destructive capabilities
- **R1 (High, open, JOINT_REVIEW).** The rules still allow `isAdmin()` to delete any non-archived `financialRecords` document, paid bills included. The hotfix removes the UI that did this, but an administrator could still do it with a script or browser tools, and receipts would be left without their bill. No current UI path needs this branch:
  - the only client deletes of bills are unpaid daily bills removed on absence (`billing.ts` and `billing-recovery-firestore.ts`), which the `isUnpaidDailyBill` branch already covers;
  - reversals update status and never delete.
  Recommended follow-up: remove the Admin branch, or restrict it to `amountPaid == 0` with no receipts. Add emulator tests before shipping that change.
- **R2 (Medium).** `TemporaryResetTool.tsx` ("wipe all financial records for a school") is present but unmounted. Delete both dormant components in a follow-up.
- Server-side deletes in `functions` remove only academic caches and frozen report cards, not financial records.

## Is the affected revision what production serves? (public, read-only signal)
A GET of `https://gam-it-service.app/dashboard/finance/purge-springfield` returned 200 from Vercel. The production JavaScript still contains:
- the purge confirmation string `PURGE SPRINGFIELD`, in chunk `2303-2284654a6da2e181.js`;
- the hard-coded school id, in the page chunk `page-47ee3d09558765a7.js`.

It does **not** contain the retired-page text. **So production serves pre-hotfix code that includes the purge tool.** The exact deployed commit is not public. The owner must read it from the promoted Production deployment in the Vercel dashboard.

## Promotion recommendation
Promote `1e40bb59` alone (it is `cb86c1b0` plus the hotfix). If production is at `cb86c1b0`, this is the smallest possible change. If production is older, compare first:
- which commit is live, and whether it already contains the WS-02 work;
- if needed, cherry-pick `1e40bb59` onto the deployed commit instead.

After promotion:
- open the URL above and confirm the "retired" card;
- confirm the Accounts actions menu has no purge item;
- spot-check one canteen bill, one payment and one reversal on synthetic data.

## Rollback
To roll back, re-promote the previous Vercel deployment. There is no data migration. Rolling back re-exposes the purge, so roll back only for an unrelated regression.

Owner action, independent of the deploy: ask the Springfield and other administrators whether the purge was ever run. Bill counts by canteen/transport type, compared with receipts that have no bill, would show it. Only read-only checks with owner approval, not by this audit.
