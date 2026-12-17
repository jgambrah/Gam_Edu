# D-053 Bounded Least-Privilege Remediation Design (G-03)

- **Author:** Gemini (Primary Developer — coordinated design with Claude's `b511b7b4`, `8aab0b15`, and `D053_SECURITY_READINESS_AND_MIGRATION_PLAN.md`)
- **Date:** 2026-12-17
- **Reviewed Successor:** `origin/fix/d053-tier1-mirror-parity-c02` (`8aab0b15fc628351e91d109458752a16cf1e5de7`)
- **Mirror Parity Check:** `git diff 8aab0b15:firestore.rules 8aab0b15:src/firestore.rules` = **0 bytes** (`D053-T1-PARITY` verified fixed).
- **Status:** Design & readiness preparation only. **No rules deployed, no production testing, no private school record access. Implementation beyond Tier 1 requires explicit owner security exception.**

---

## 1. Review Verdict on `8aab0b15` (Tier 1 Mirror-Parity Successor)

1. **Mirror parity restored (`PASS`):** Root `firestore.rules` and `src/firestore.rules` are byte-identical; the CI gate `diff -q firestore.rules src/firestore.rules` will pass.
2. **Cross-tenant isolation (`PASS`):** All 20 readable Tier 1 collections enforce `readMySchool()`, and all 21 collections enforce `newDocInMySchool()` / `docInMySchool()` / `existingDocInMySchool()` with `schoolId` immutability on update.
3. **Preserved legitimate Tier 1 scope:** Roles were intentionally kept identical to baseline `29d3a7e7` so Tier 1 introduces zero role regressions while closing cross-school leaks.
4. **Remaining least-privilege gaps (deferred to Tier 1b & Tier 2 under owner authorisation):**
   - Intra-school read over-permissiveness (students/parents reading finance/procurement/accounting/payroll-settings collections and other parents' shop orders).
   - Intra-school write over-permissiveness (`isFinanceStaff()` includes `isStaff()` teachers/cooks; `pos_transactions` create allows any `isSignedIn()`).
   - `budget_items` read remains `isSignedIn()` until 4 client queries add `where('schoolId', '==', schoolId)`.
   - Legacy documents without `schoolId` become unreadable under `readMySchool()` unless audited first.

---

## 2. Target Least-Privilege Access Matrix (Tier 1b / Tier 2 Design)

| Collection(s) | Read Rule (Target) | Create / Update Rule (Target) | Delete Rule (Target) | Ownership / School Metadata |
|---|---|---|---|---|
| `vendors`, `sponsors`, `suppliers`, `purchase_orders`, `vendor_bills`, `accountsReceivable` | `isFinanceRole() && readMySchool()` | `isFinanceRole() && newDocInMySchool()` / `docInMySchool()` | `isFinanceRole() && existingDocInMySchool()` | Mandatory `schoolId` string; immutable on update |
| `accounts`, `budgets`, `fixed_assets`, `depreciation_logs`, `payroll_settings` | `isFinanceRole() && readMySchool()` | `isFinanceRole() && newDocInMySchool()` / `docInMySchool()` | `budgets`: `(isAdmin() \|\| isSuperAdmin()) && existingDocInMySchool()`; others: `isFinanceRole() && existingDocInMySchool()` | Mandatory `schoolId`; immutable on update |
| `budget_items` (Tier 1b) | `isFinanceRole() && readMySchool()` (after client queries + index land) | `isFinanceRole() && newDocInMySchool()` / `docInMySchool()` | `(isAdmin() \|\| isSuperAdmin()) && existingDocInMySchool()` | Mandatory `schoolId` + `budgetId`; immutable `schoolId` |
| `payroll_runs` | `(isFinanceRole() && readMySchool()) \|\| (isSignedIn() && resource.data.staffId == request.auth.uid && readMySchool())` | `isFinanceRole() && newDocInMySchool()` / `docInMySchool()` | `isFinanceRole() && existingDocInMySchool()` | Mandatory `schoolId` + `staffId` |
| `inventory`, `products`, `categories` | `isStaff() && readMySchool()` (teachers/storekeepers may browse items) | `isFinanceRole() && newDocInMySchool()` / `docInMySchool()` | `isFinanceRole() && existingDocInMySchool()` | Mandatory `schoolId`; immutable |
| `pos_transactions` | `isFinanceRole() && readMySchool()` | `isFinanceRole() && newDocInMySchool()` / `docInMySchool()` | Denied (immutable ledger) | Mandatory `schoolId` + `createdBy == request.auth.uid` |
| `school_shop_items` | `readMySchool()` (parents/students browse storefront) | `isFinanceRole() && newDocInMySchool()` / `docInMySchool()` | `isFinanceRole() && existingDocInMySchool()` | Mandatory `schoolId` |
| `school_shop_transactions` | `isFinanceRole() && readMySchool()` | `isFinanceRole() && newDocInMySchool()` / `docInMySchool()` | Denied (audit ledger) | Mandatory `schoolId` |
| `school_shop_orders` | `(isFinanceRole() && readMySchool()) \|\| (isSignedIn() && resource.data.parentId == request.auth.uid && readMySchool())` | Parent own order (`parentId == request.auth.uid`, `paymentStatus in ['UNPAID','VERIFYING']`, `newDocInMySchool()`) | `isFinanceRole() && existingDocInMySchool()` | Mandatory `schoolId` + `parentId` |
| `school_academic_bundles` | `true` (intentionally public catalog; listed in explicit global allow-list) | `isFinanceRole() && newDocInMySchool()` / `docInMySchool()` | `isFinanceRole() && existingDocInMySchool()` | Mandatory `schoolId` |

---

## 3. Affected Client Queries & Backward Compatibility

1. **`budget_items` (4 client sites — Tier 1b prerequisite):**
   - `src/app/dashboard/finance/budget/page.tsx` lines 138, 582, 625: add `where('schoolId', '==', schoolId)` and ensure every `setDoc`/`addDoc` write stamps `schoolId`.
   - `src/app/dashboard/finance/payment-vouchers/page.tsx` line 258: add `where('schoolId', '==', schoolId)`.
   - `firestore.indexes.json`: add composite index `(budgetId ASC, schoolId ASC)` on `budget_items` before tightening `budget_items` read rule.
2. **Shop & Parent Storefront compatibility:**
   - Verify `src/components/shop/parent-storefront.tsx:316` always stamps `schoolId` equal to the authenticated parent's `getUserSchoolId()`.
   - Audit `src/app/dashboard/finance/shop/page.tsx:2415` (`school_purchase_orders`) and line 219 (`school_shop_items/{itemId}/transactions`) in Tier 2 rules coverage.
3. **Legacy Documents Without `schoolId`:**
   - Do **not** weaken `readMySchool()` for missing `schoolId`.
   - Follow Claude's Section 4 aggregate-only count procedure (owner-run, counts-only CSV, zero record content) prior to any production deployment; backfill deterministically only where a verified parent link exists, or quarantine.

---

## 4. Synthetic Emulator Verification Matrix (Required Before Approval)

Every tier change must pass in Firebase Auth + Firestore emulators (`demo-gam-edu`, synthetic users only):
- **Roles tested (same-school AND cross-school):** `SuperAdmin`, `Director/Admin`, `Accountant/Bursar`, `Teacher/Staff`, `Librarian/Storekeeper`, `Parent` (own vs. other parent's order), `Student`, `Unauthenticated`.
- **Operations tested:** `get`, `list` (with and without `where('schoolId', '==', ...)`), `create` (valid `schoolId`, foreign `schoolId`, missing `schoolId`), `update` (mutating `schoolId` must fail), `delete`.
- **Mirror parity gate:** `diff -q firestore.rules src/firestore.rules` MUST exit 0.
- **Staging smoke test & rollback rehearsal:** Deploy to non-production staging project only, verify all 9 finance/shop/payroll workflows, and rehearse rollback to baseline `29d3a7e7`.
