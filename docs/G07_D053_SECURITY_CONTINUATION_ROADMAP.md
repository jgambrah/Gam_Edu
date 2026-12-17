# GAM EDU — D-053 Separate Security Continuation Roadmap (G-07)

**Date:** `2026-12-17`  
**Isolated Security Branch:** `origin/fix/d053-least-privilege-finance-remediation`  
**Current Verified SHA:** `fdfa6fa92249f018444f720250e0e21b9f3b06d4`  
**Status:** Separate security track (excluded from Educational Foundation successor `b3c4d515`; **NO production access, NO production ownership assessment execution, NO rules/index deployment, NO `fixed-version` merge**).

---

## 1. Verified Scope Closed on `fdfa6fa9` (Reproduced by Claude C-06)
- **Full Java 21 Emulator Rules Suite:** 24/24 files, **1,387 passed, 1 skipped (pre-existing), 0 failed** (Exit 0).
- **Mirror Parity:** `firestore.rules` === `src/firestore.rules` (SHA-256 `4b271bfe7f8c0ab6a9a75fcf90b165134536a618ff3d326f07116850c61e6031`).
- **G1 (Collection × Role Matrix):** Generated rules matrix verified across 12 finance-only collections + shop-staff collections (same-school, cross-school, unstamped legacy, Storekeeper, Cook/Mess Manager, Teacher, Parent, Student, unauthenticated).
- **G3 (Finance/Shop Subcollections):** `inventory/{id}/transactions` and `school_shop_items/{id}/transactions` restricted to shop staff with parent-document school match.
- **G4 (Cook & Mess Manager):** Confirmed excluded from `isFinanceRole()` and `isShopStaff()` with negative assertions.
- **S1 (Aggregate Ownership Script):** Split into `total`, `valid_non_empty_string`, `empty_string`, `explicit_null`, and `absent_or_other_type`; `school_academic_bundles` labelled intentionally global; dry-run only (84 count queries, 0 document reads, double confirmation required).

---

## 2. Remaining Open Acceptance Gates (Coordinated with Claude)

### Gate G2 — Authenticated Synthetic Application Workflow Verification (Next Executable Security Task)
- **Gap:** `fdfa6fa9` verified exact client query shapes against the Firestore emulator using custom-claim tokens, but has not yet run real Next.js finance, procurement, inventory, payroll, and school-shop pages end-to-end against Auth + Firestore emulators (including the profile-document role fallback path when custom claims are absent).
- **Coordinated Plan (Gemini + Claude):**
  1. Reconcile `fix/d053-least-privilege-finance-remediation` with latest `fixed-version` (`088b724c`, 1-line `accounts/page.tsx` perf change — zero rules conflicts).
  2. Add an isolated Playwright + Firebase Auth/Firestore emulator synthetic workflow spec exercising:
     - Finance Dashboard / Accounts / Fee Billing / Budget Items (`Accountant` / `Director` / `Administrator`, both custom-claim and Firestore profile-fallback auth).
     - Procurement & Inventory transactions (`Storekeeper` / `Finance`).
     - Payroll Run viewing (`Finance` + own-staff read, cross-staff denied).
     - School Shop Storefront & Parent Order flow (`Parent` own orders allowed, cross-parent/cross-school denied).
     - Negative controls (`Teacher`, `Student`, `Cook`, `Mess Manager`, cross-school `Accountant` denied on finance writes/reads).
  3. Trigger exact-SHA `foundation-verification.yml` CI run on `fix/d053-least-privilege-finance-remediation` via `workflow_dispatch` (or branch trigger) once reconciled.

### Gate G5 — Wider Personal-Data, Unrestricted-Write & Operational Catch-All Remediation (Separate Prioritised Wave)
- **Scope (tracked separately from Tier 1 Finance/Shop):**
  - Audit and tighten non-finance `match /{document=**}` catch-all rules and operational collections (student/staff/parent PII, attendance, admissions, medical/boarding, messaging, audit-log immutability).
  - Each wave will follow the same isolated-branch, synthetic-emulator matrix, and independent Claude audit process before any owner deployment decision.

### Gate G6 — Legacy `schoolId` Completeness Assessment (Owner-Gated Production Prerequisite)
- **Blocker:** Unstamped legacy documents without `schoolId` become unreadable to their own school under strict isolation rules (availability risk).
- **Strict Owner Gate:** Execution of the read-only aggregate count script (`scripts/security/assess-legacy-school-id.ts`) against production requires **separate explicit written owner approval** specifying:
  1. Exact GCP/Firebase project ID.
  2. Exact collection scope (14 collections, 84 `count()` aggregate queries, 0 document reads).
  3. Read-only IAM role (`roles/datastore.viewer`).
  4. Integer-only aggregate output safeguards (no document IDs, no school records, no automatic ownership backfill of ambiguous documents).

---

## 3. Standing Security Restrictions
- No production data inspection, export, or modification.
- No production Firestore rules, Storage rules, or index deployment.
- No `fixed-version` merge or production promotion without separate explicit owner approval.
