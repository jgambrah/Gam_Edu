# Independent Security Review & Corrective Engineering Proposal — D-053 Tier 1 (`b511b7b4`)

- **Reviewer:** Gemini (Primary Developer — independent review of separate security correction)
- **Date:** 2026-12-17
- **Reviewed Branch & Commit:** `origin/fix/d053-tier1-finance-rules` (`b511b7b4ce838841f0e2411fda9a20cb9a21f408`)
- **Baseline Parent:** `origin/fixed-version` (`29d3a7e7454306f3f1bf8a8ca1f888b6fc8d90d1`)
- **Scope & Restrictions:** Static code and rules review only. **Not merged, not deployed, no live school records inspected, no production security testing performed.**

---

## 1. Executive Summary

Claude's Tier 1 patch (`b511b7b4`) closes a critical **cross-tenant** exposure across 21 finance, procurement, shop, inventory, budget, asset, and payroll collections by scoping reads/writes to the caller's `schoolId` (`readMySchool()`, `newDocInMySchool()`, `docInMySchool()`, `existingDocInMySchool()`), backed by 114 new emulator tests (`1,367 passed, 1 skipped`).

However, independent review identified **one hard CI blocker** and **four substantive security/compatibility gaps** that should be resolved before coordinated approval and staging/production deployment.

---

## 2. Findings by Review Criterion

| # | Criterion | Status | Finding |
|---|---|---|---|
| 1 | **Firestore rules mirror parity** | **BLOCKER (CI FAIL)** | At baseline `29d3a7e7`, `firestore.rules` and `src/firestore.rules` are byte-identical. Commit `b511b7b4` updated **only** `firestore.rules` (leaving `src/firestore.rules` 118 lines out of sync). `.github/workflows/foundation-verification.yml` (`rules` job, line 166) enforces `diff -q firestore.rules src/firestore.rules` and will fail closed on this branch. |
| 2 | **Role permissions vs. school isolation (Intra-school privilege)** | **HIGH GAP (Residual)** | Two role-granularity issues remain inside a single school: **(a) Reads:** `vendors`, `sponsors`, `suppliers`, `purchase_orders`, `vendor_bills`, `accountsReceivable`, `inventory`, `products`, `categories`, `pos_transactions`, `school_shop_orders`, `accounts`, `budgets`, `fixed_assets`, `depreciation_logs`, and `payroll_settings` use bare `readMySchool()` with **no role check**, allowing any signed-in **student or parent** in the same school to read sensitive vendor, procurement, accounting, budget, payroll settings, and other parents' shop orders. **(b) Writes:** `isFinanceStaff()` includes `isStaff()` (every teacher/cook), even though `firestore.rules` explicitly documents `isFinanceRole()` as the intended helper because *"isFinanceStaff() also lets every teacher/cook in ... too wide for cash, payroll and settings"*. On `pos_transactions`, `allow create: if isSignedIn() && newDocInMySchool()` still allows any student/parent to create POS records. |
| 3 | **Budget items query dependencies (`budget_items`)** | **CONFIRMED** | Static scan of `src/` at `29d3a7e7` confirms `budget_items` is queried **without** `where('schoolId', '==', schoolId)` in `src/app/dashboard/finance/budget/page.tsx` (lines 138, 582, 625) and `src/app/dashboard/finance/payment-vouchers/page.tsx` (line 258), filtering only by `where('budgetId', '==', ...)`. Keeping `budget_items` read signed-in for Tier 1 prevents immediate breakage; Tier 1b requires adding `where('schoolId', '==', schoolId)` to all 4 client query sites, verifying `schoolId` is stamped on all `budget_items` writes, and adding any needed composite index (`budgetId` + `schoolId`). |
| 4 | **Client query compatibility (Finance, Procurement, Payroll, Inventory, Shop)** | **PARTIAL / NEEDS STAGING CHECK** | Read queries on the other 20 collections in `src/` include `where('schoolId', '==', schoolId)`. Two additional client sites warrant attention in Tier 1b/2: **(a)** `src/app/dashboard/finance/shop/page.tsx:2415` writes to `school_purchase_orders` and line 219 writes to subcollection `school_shop_items/{itemId}/transactions` — verify their rules coverage; **(b)** `src/components/shop/parent-storefront.tsx:316` creates `school_shop_orders` — confirm `orderData` always includes `schoolId` matching the parent's token/profile `schoolId` so `newDocInMySchool()` does not reject legitimate parent checkouts. |
| 5 | **Legacy documents without `schoolId`** | **HIGH OPERATIONAL RISK** | `readMySchool()` requires `resource.data.get('schoolId', '') == getUserSchoolId()`. Any legacy document in these 20 collections lacking `schoolId` becomes **unreadable** immediately upon deployment (whereas `newDocInMySchool()`/`docInMySchool()`/`existingDocInMySchool()` remain lenient on writes). An owner-run read-only audit counting documents without `schoolId` per collection MUST precede rules deployment, with a backfill script if non-zero. |
| 6 | **Preservation of legitimate school management workflows** | **ACCEPTABLE WITH CHECKS** | Same-school staff/admin/parent workflows are preserved for properly `schoolId`-tagged documents, including parent `UNPAID`/`VERIFYING` shop order creation, staff own-`payroll_runs` reads, public `school_academic_bundles` reads, and admin-only `budgets`/`budget_items` deletes. |
| 7 | **Safe staging & emulator verification requirements** | **REQUIRED BEFORE DEPLOY** | Must run in a non-production staging Firebase project or Auth+Firestore emulator: (1) mirror parity (`diff -q firestore.rules src/firestore.rules`), (2) full `npm run test:rules` (CI Java 21), (3) end-to-end smoke test of Vendors, Procurement/POs, Payables/Receivables, Chart of Accounts, Budgets & Vouchers, Fixed Assets & Depreciation, Inventory, School Shop + Parent Storefront checkout, and Payroll Settings/Runs with synthetic multi-school accounts. |

---

## 3. Corrective Engineering Proposal (Awaiting Coordinated Approval)

1. **Immediate Tier 1a fix (before any merge/deploy of `b511b7b4`):**
   - Synchronise `src/firestore.rules` with `firestore.rules` so `diff -q firestore.rules src/firestore.rules` passes.
   - Confirm `school_shop_orders` creation in `src/components/shop/parent-storefront.tsx` always sets `schoolId` matching `getUserSchoolId()`.
2. **Coordinated Tier 1b follow-up (separate approved commit):**
   - Tighten intra-school read roles: restrict `vendors`, `sponsors`, `suppliers`, `purchase_orders`, `vendor_bills`, `accountsReceivable`, `accounts`, `budgets`, `fixed_assets`, `depreciation_logs`, and `payroll_settings` reads to `isFinanceRole() && readMySchool()` (or `isFinanceStaff() && readMySchool()` where non-finance staff genuinely need read access); restrict `school_shop_orders` reads to `(isFinanceRole() && readMySchool()) || (isSignedIn() && resource.data.parentId == request.auth.uid && readMySchool())`.
   - Tighten write roles on pure finance/payroll/accounting collections (`accounts`, `budgets`, `budget_items`, `fixed_assets`, `depreciation_logs`, `payroll_settings`, `payroll_runs`, `pos_transactions` create) from `isFinanceStaff()` / `isSignedIn()` to `isFinanceRole()` after confirming no teacher/attendance workflow writes to them.
   - Update all 4 `budget_items` client queries (`budget/page.tsx`, `payment-vouchers/page.tsx`) to include `where('schoolId', '==', schoolId)`, add required composite index to `firestore.indexes.json`, and lock `budget_items` reads to `isFinanceRole() && readMySchool()`.
3. **Pre-deployment Owner Gate:**
   - Run a read-only missing-`schoolId` count across the 21 collections before any production rules deployment; backfill if > 0; deploy only via owner manual action after staging smoke test.
