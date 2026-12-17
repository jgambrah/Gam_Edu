# D-053 security readiness and migration plan (assignment C-02)

Auditor: Claude (Independent Auditor and Corrective Engineer). Date: 2026-12-17.
Scope: planning and defensive source review only. No deployment, no merge, no production or real-record access. Finance freeze stays in force except this approved security work.
Builds on (read, not restated): `D053_PROCUREMENT_ISOLATION_ASSESSMENT_AND_PROPOSAL.md`, `D053_READ_ONLY_INVENTORY_29d3a7e7.md`, `D053_UNSCOPED_READ_INVENTORY_29d3a7e7.csv` (this branch) and `docs/audit/2026-12-17/D053_TIER1_FINANCE_RULES_CHANGE_NOTE.md` (branch `fix/d053-tier1-finance-rules`).

## 0. Checkpoints
| Item | Value |
|---|---|
| Baseline | `29d3a7e7454306f3f1bf8a8ca1f888b6fc8d90d1` (`origin/fixed-version`) |
| Tier 1 correction (preserved, unchanged) | `b511b7b4ce838841f0e2411fda9a20cb9a21f408`, 1,367 rules tests passing as reported earlier |
| **Defect found in C-02 in b511b7b4** | Only root `firestore.rules` was changed; `src/firestore.rules` stayed at the baseline hash. CI step `diff -q firestore.rules src/firestore.rules` would fail. Verified: root `b33a5d26…` vs src `c37472ea…` at b511b7b4. |
| Parity fix (successor, isolated) | `8aab0b15` on `fix/d053-tier1-mirror-parity-c02`: verbatim copy, no rule logic change. b511b7b4 is left intact for Gemini's independent review. |
| Test status on this machine | Rules emulator tests **not re-run here: no Java runtime installed** (`java` absent). The 1,367 figure is therefore carried forward as [A] (earlier audit), not reproduced in C-02. |

## 1. Readiness gates (all must be met before any owner-authorised deployment)
1. **Mirror parity**: `diff -q firestore.rules src/firestore.rules` clean (fixed by 8aab0b15); every future rules commit touches both.
2. **Role fidelity**: per collection, the role set after the change equals the role set before it; only the school predicate is added. Tier 1 states this for 21 collections; Gemini's review must confirm by reading the diff, and a role-by-collection matrix test (each real role x read/create/update/delete, same school allowed, other school denied) must exist. The 114 new tests are the start; add parent, teacher, accountant, headmaster, librarian and storekeeper columns where missing.
3. **Client compatibility** (static scan was a four-line heuristic): staging-project smoke test of vendors, payables, purchase orders, shop (items, orders, parent storefront), fixed assets, budgets/vouchers, inventory, payroll runs, chart of accounts, with the new rules deployed on a **staging Firebase project only**.
4. **Legacy metadata assessment** (section 4) completed and its aggregate result accepted by the owner.
5. **Rollback rehearsal**: redeploy of baseline rules to staging proven.
6. **Independent review** by Gemini of b511b7b4 + 8aab0b15, recorded as `JOINT_REVIEW`.
7. Owner explicit authorisation. Deployment is a separate manual owner act.

## 2. Findings by requirement
| Requirement | Current state | Plan |
|---|---|---|
| Root/mirror consistency | Broken at b511b7b4 (see section 0) | Fixed at 8aab0b15; add a pre-commit or CI hash-print so the failure is visible in the log |
| Legitimate roles in school | Tier 1 keeps role helpers; adds school predicate | Role-by-collection matrix test (gate 2) |
| `budget_items` | Read stays signed-in; three client queries filter only by `budgetId` | **Tier 1b**: client change to add `where('schoolId','==',…)` plus stamp `schoolId` on every write, backfill separately, then tighten read. Until then residual cross-school read of budget line items is **open** |
| Legacy docs without `schoolId` | Writes lenient, reads on tightened collections become unreadable | Section 4 procedure; no automatic assignment; no weakening of rules to accommodate |
| Personal data access | Intra-school over-reading remains (e.g. any finance staff reads school shop orders) | Tier 2: narrow by role and ownership (parent sees own orders; staff payroll own record) |
| Unrestricted writes | Tier 2/3 collections still allow broad signed-in writes (see inventory CSV) | Tier 2 in priority order from the inventory; each with failing-first emulator tests on synthetic data |
| Audit record integrity | Not in Tier 1 | Audit/log collections: create-only, no update/delete, `schoolId` and actor uid bound to `request.auth.uid`; server timestamp required |
| Operational collection isolation | `inventory/{id}/transactions`, `routes`, `buses`, `counters`, `dashboard_summaries` untouched | Tier 2 using the same predicate; counters need transaction-safe rules reviewed with Gemini |
| Intentionally global content | `school_academic_bundles` public read kept; central library and enrichment content are global by design | Maintain an explicit allow-list of global collections in the rules header and in a test that fails when a new collection is added without classification |
| Safe compatibility | n/a until gate 3 | Staging smoke test, rollback rehearsal, phased tiers, never a big-bang deploy |

## 3. Phasing
Tier 1 (finance, procurement, 21 collections): ready for review after gates 1-6. Tier 1b (`budget_items` client + rule). Tier 2 (operational, intra-school privacy, audit integrity). Tier 3 (remaining unscoped reads/writes from the inventory). Each tier is its own branch, own tests, own owner approval.

## 4. Aggregate-only missing-`schoolId` assessment procedure (for SEPARATE owner authorisation; **not executed**)
Purpose: count documents lacking a trustworthy `schoolId` per collection, so legacy data can be planned for without reading any record content.
* **Authorisation**: written owner approval naming the project and the operator before running. Claude does not run this.
* **Access**: read-only, using the owner's own admin context on a local machine; no credential is copied into the repository, chat or logs. Prefer a Firestore export to a private bucket and local aggregation, or server-side `count()` aggregations.
* **Queries (per collection in the Tier 1 list)**: `count()` of all documents; `count()` where `schoolId` is absent (use a field-existence strategy: documents in a `schoolId` range query are counted, total minus that is the remainder); `count()` where `schoolId == ''` or not a string. Output only integers per collection.
* **Output rules**: one CSV `collection,total,with_valid_schoolId,missing_or_invalid`. **No document IDs, no field values, no names, no amounts, no sample documents.** Small cells are fine because only counts of documents are reported, not people.
* **Storage**: the CSV (counts only) may be committed under `docs/audit/…`; the raw export is deleted after aggregation and never committed.
* **Interpretation**: a nonzero count is an input to an owner decision, not licence to infer ownership. Allowed remediation paths, each separately authorised: (a) deterministic derivation from a **reliable parent link** that itself has a verified `schoolId` (for example a document referencing a student or PO whose school is certain) with a dry-run diff reviewed first; (b) manual owner attribution for the residue; (c) quarantine (leave unreadable) rather than guess. **Ambiguous documents are never auto-assigned.** Rules are not loosened for them.
* **Stop conditions**: any query returning content rather than a count; any permission error implying a broader credential than intended; abort and report.

## 5. Rollback
Redeploy the baseline `firestore.rules` (file at `29d3a7e7`, both copies). No data migration is part of Tier 1.

## 6. Status
D-053: **OPEN, High**. Tier 1: corrected and parity-fixed, **awaiting Gemini independent review and gates 3-5**. Tier 1b/2/3: open. No deployment authorised.
