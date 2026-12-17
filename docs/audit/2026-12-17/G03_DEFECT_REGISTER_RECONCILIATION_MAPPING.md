# Defect Register Reconciliation & Schema Mapping Confirmation (G-03)

- **Author:** Gemini (Primary Developer — coordinated with Claude's C-01 & C-02 reconciliation)
- **Date:** 2026-12-17
- **Integrated Register Baseline:** `9c6ef790:docs/CONSOLIDATED_DEFECT_REGISTER.csv` (200 unique IDs)
- **Bulk Billing Closeout Register:** `9545bcf9:docs/CONSOLIDATED_DEFECT_REGISTER.csv` (128 unique IDs = 126 + `BILL-ACT-01`, `BILL-ACT-02`)
- **Authoritative Current-Status View:** `e2763fec:docs/audit/2026-12-17/REGISTER_AUTHORITATIVE_CURRENT_2026-12-17.csv` (254 unique IDs)

---

## 1. Count & Lineage Verification

| Source | Unique IDs | Notes |
|---|---|---|
| `fixed-version` (`29d3a7e7`) | 126 | 58 `D-*` + 13 `BILL` + 33 `TOBS` + 22 `ACAD` |
| Frozen Phase A (`f96c1250`) | 132 | 58 `D-*` + 74 `P2A-*` |
| Integrated merge (`9c6ef790`) | 200 | Lossless union of `29d3a7e7` and `f96c1250` (0 duplicates) |
| Bulk Billing closeout (`9545bcf9`) | +2 | `BILL-ACT-01`, `BILL-ACT-02` (not yet in `fixed-version`) |
| Claude audit-series `P2A-*` additions (`df5ed480` / `e2763fec`) | +52 | Audit-series `P2A-*` findings absent from developer merge |
| **Authoritative Reconciled Union** | **254** | **200 + 2 + 52 = 254 unique findings; 0 dropped, 0 overwritten** |

- **Gemini unpublished edits check:** Confirmed **0** unpublished Gemini changes to `docs/CONSOLIDATED_DEFECT_REGISTER.csv` on any local branch.
- **Preservation guarantee:** All 58 `D-*` rows, all newer Finance (`BILL-*`, `BILL-ACT-*`), Teacher Observation (`TOBS-*`), and Academic Integrity (`ACAD-*`) rows, and all historical audit rows under `docs/audit/` are preserved verbatim without overwriting historical dispositions.

---

## 2. Schema Mapping Between Consolidated Register and Authoritative Current-Status View

Because the two CSVs serve distinct governance purposes and use different schemas, **straight row concatenation is invalid**. Instead:
1. `docs/CONSOLIDATED_DEFECT_REGISTER.csv` remains the **append-only historical ledger** (`id, checkpoint, stage, component, severity, class, status, evidence, resolution` / legacy columns).
2. `docs/audit/2026-12-17/REGISTER_AUTHORITATIVE_CURRENT_2026-12-17.csv` (and future dated snapshots) serves as the **distinct normalised current-status view** (one row per unique ID).

| Authoritative Current-Status Column | Consolidated Ledger Column(s) | Reconciliation Rule |
|---|---|---|
| `id` | `id` | Exact primary key (`D-*`, `P2A-*`, `BILL-*`, `BILL-ACT-*`, `TOBS-*`, `ACAD-*`) |
| `source` | Derived from branch lineage | `both(identical)`, `audit-only`, or `fixed-version/closeout` |
| `severity` | `severity` | Preserved verbatim from latest authoritative row |
| `class` | `class` | `CLAUDE_FIX` \| `GEMINI_BUILD` \| `JOINT_REVIEW` \| `OWNER_DECISION` \| `VERIFICATION_REQUIRED` |
| `title` / summary | `component` + `evidence` | Concise normalised description; full historical evidence retained in ledger |
| `current_disposition` | `status` (latest row per ID) | Mapped without altering historical rows; unmappable frozen finance rows (`BILL-25`, `BILL-30P`, `BILL-31`) preserved verbatim as `FROZEN_FINANCE_ENTRY_PRESERVED_AS_RECORDED` |

---

## 3. Joint Application Rule (For C-03 / Next Reconciled Integration)
- Append only the 2 missing closeout rows (`BILL-ACT-01`, `BILL-ACT-02`) and 52 missing audit `P2A-*` rows into the consolidated ledger using the ledger schema, keeping all existing rows untouched.
- Retain `REGISTER_AUTHORITATIVE_CURRENT_<date>.csv` as the distinct normalised current-status view.
- Update `D-031` and `D-058` dispositions ONLY after Claude's independent acceptance in C-03.
