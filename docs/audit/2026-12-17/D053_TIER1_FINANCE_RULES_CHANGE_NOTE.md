# D-053 Tier 1: finance and procurement tenant isolation (rules change note)

Branch `fix/d053-tier1-finance-rules`, based on production candidate `29d3a7e7`. Files changed: `firestore.rules`, new `tests/rules/tier1-finance-tenant-isolation.rules.test.ts`, this note. **Not pushed, not deployed.** Rules deployment is a separate manual owner action.

## Evidence (Firestore emulator, synthetic data only)
* Before the patch, the new suite on the original rules: **89 failed, 25 passed (114)**. The failures show, in the emulator, that an account of school B could read, create into, update and delete school A's vendors, purchase orders, vendor bills, sponsors, suppliers, receivables, inventory, products, categories, POS and shop records, accounts, budgets, fixed assets, depreciation logs and payroll settings/runs, and that a parent of school B could place a shop order into school A.
* After the patch, the full rules suite: **23 files passed, 1,367 tests passed, 1 skipped, 0 failed** (firestore and storage emulators, same command shape as `npm run test:rules`). The 114 new tests all pass.

## What changed
For 21 collections (vendors, sponsors, suppliers, purchase_orders, vendor_bills, accountsReceivable, inventory, products, categories, pos_transactions, school_shop_items, school_shop_transactions, school_academic_bundles, school_shop_orders, accounts, budgets, budget_items, fixed_assets, depreciation_logs, payroll_settings, payroll_runs):
* **Read** now requires the same school (`readMySchool()`), except `school_academic_bundles` (public read kept) and `budget_items` (see below). `payroll_runs` keeps the staff member's own-record read.
* **Create** requires `newDocInMySchool()`, **update** `docInMySchool()` (which also makes `schoolId` immutable), **delete** `existingDocInMySchool()`.
* **Roles are unchanged**: the same role helper as before, including administrators-only deletes of `budgets` and `budget_items`. A parent may still place an UNPAID/VERIFYING shop order, now only in their own school.

## Deliberately not changed (residuals, still open)
1. **`budget_items` read stays signed-in.** Three client queries filter only by `budgetId`; a school rule would break them. Needs a client change adding `where('schoolId', ...)` and `schoolId` on every document (Tier 1b).
2. **Documents without `schoolId`** are treated by the existing helpers as belonging to the writer's school for writes (legacy leniency) and become unreadable under `readMySchool()` on tightened collections. **Owner-run read-only count of documents lacking `schoolId` per collection must precede deployment.**
3. `inventory/{id}/transactions`, `routes`, `buses`, `counters`, `dashboard_summaries` and every Tier 2 and Tier 3 collection are untouched.
4. Within one school, any finance staff member can still read the school's `school_shop_orders` (intra-school privacy is a Tier 2 matter).

## Client compatibility check performed (static) and what remains
A scan of `src` at `29d3a7e7` found the client reading these collections with a `schoolId` filter except `budget_items` (above); the remaining flagged sites are writes (stamped with `schoolId` or passing the lenient create check). The scan is heuristic (a four-line window). **Before deployment the owner or Gemini should smoke-test, on a staging project with the rules deployed:** vendors, payables, procurement and purchase orders, shop (items, orders, parent storefront), fixed assets, budgets and vouchers, inventory, payroll runs and the accountant's chart of accounts.

## Rollback
Redeploy the previous `firestore.rules` (the file at `29d3a7e7`). No data migration is part of this change.
