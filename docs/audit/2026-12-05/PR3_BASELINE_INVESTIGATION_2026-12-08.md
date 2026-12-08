# PR #3 / `fixed-version` baseline investigation (read-only, timeboxed)

Separate from Phase A. Nothing was changed: no rules edit, no CI threshold change, no deploy.
Base: `origin/fixed-version` = `1530c70a` (also the base of `maint/pronunciation-whole-word-matching-clean`).
PR #3 adds only `pronunciation.ts` + `pronunciation-validation.test.ts`.

## 1. CI facts (GitHub jobs API)
- PR run 48064628528: `verify` FAIL (step "TypeScript error ratchet"), `rules` FAIL (step "The two firestore.rules copies must be identical"), physics + python sandbox success.
- Baseline run 47908070547 (fixed-version): the same two steps fail; the same two jobs pass. So the PR introduces no new failing step.

## 2. TypeScript ratchet
- Gate: `node scripts/audit/tsc-report.mjs --ratchet` vs `docs/tsc-baseline.json` (`total` 351, studentEnrichment 13).
- Local run on a checkout that also contains Phase A code (`maint/pronunciation-whole-word-matching`, NOT the clean branch): 417 errors > 351. Zero errors in either pronunciation file. Top files: scripts/seedCurriculum.ts 68, jhs-curriculum-set-131/132 41 each, tests/e2e/python-sandbox.spec.ts 21, story-library batch-4/5 18 each, seed-dashboard-summaries.ts 15 (TS2304 undefined names), python-academy/page.tsx 13.
- Limit: I did not run tsc on the clean branch or on bare fixed-version, so the exact fixed-version count and an error-set diff between PR and baseline are NOT established. Evidence that the PR adds none: pronunciation files are error-free and CI failed identically on baseline.
- Recommended: run tsc on `1530c70a` in an isolated worktree and diff against `docs/tsc-baseline.json`; the baseline file is stale (errors accumulated since it was set). Smallest defensible fix is a reviewed PR that either fixes the errors or re-baselines with owner sign-off. Do not edit the number to make CI green silently.

## 3. Firestore rules: two copies differ
Both `rules` workflows require `diff -q firestore.rules src/firestore.rules`. Root = 2368 lines, `src/` = 2330 lines.
- Deployed source: `firebase.json` -> `"rules": "firestore.rules"` (root). The rules tests also load root `firestore.rules`. `src/firestore.rules` is not deployed or tested; it is a stale mirror (last touched in 8cc41cdb "sync stale src/firestore.rules"; root last changed in 86f585f0).
- Root changes absent from `src/` (from commit 86f585f0 "single-lookup report-cards rules"):
  1. New `isAdminRole(r)` / `isAcademicRole(r)` helpers with wider role-name lists (adds e.g. Deputy Head, Vice Principal, Owner/owner, lowercase Principal/Registrar variants, Assistant Teacher, Teaching Assistant, Facilitator, Academic Coordinator, Form Teacher). `src/` uses shorter inline lists.
  2. `canCreateReportCard()` / `canUpdateReportCard()` single-lookup helpers replace inline checks (avoids the 10-call get() limit). Create accepts `headmasterComment in ['', null]` where `src/` requires `== ''`.
  3. `canWriteRemark()` replaces `(isTeacher() || isAdmin())` with `isAcademicRole(getUserRole())`.
  4. Report-card read paths use `isAcademicStaff()` where `src/` has `isAdmin() || isAcademicStaff()` (needs confirmation that isAcademicStaff covers admin roles in root; not verified).
- Security relevance: the deployed (root) file is the more permissive one by role breadth; the copy that `src/` holds would be MORE restrictive. Nothing here shows the deployed file is weaker than intended, but the widened role lists (e.g. "Teaching Assistant" can write remarks) are a behavioural change that has not been independently reviewed against the rules tests. No evidence that `src/` is deployed anywhere.
- Smallest defensible correction (needs review, not done): copy root to `src/firestore.rules` byte-for-byte (the mirror, not the reverse), or delete the mirror and drop the `diff` step in both workflows. Do not copy `src/` over root. Run the emulator rules tests before and after.

## 4. Governance
PR #3 stays unmerged. The failing checks are pre-existing and must not be waived. Needs owner/coordinator decision on item 2 and 3 remediation.
