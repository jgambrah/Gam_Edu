# D-053 Subcollection, Catch-All Rules, Role Confirmation & Measurement Map (G-06)

- **Branch:** `fix/d053-least-privilege-finance-remediation` (reconciled with `origin/fixed-version` `deb40ed8`)
- **Date:** 2026-12-17
- **Closes/Addresses:** C-05 findings G1, G2, G3, G4, S1; tracks G5 & G6 separately.

---

## 1. Subcollection & Catch-All Rules Map (G3)

| Path / Pattern | Status in `firestore.rules` & `src/firestore.rules` | Assessment |
|---|---|---|
| `inventory/{itemId}/transactions/{transId}` | **Hardened in G-06:** `isShopStaff() && parentDocInMySchool(...)` for read/create; `isSuperAdmin()` for update/delete | Closed (Tier 1/1b scope) |
| `school_shop_items/{itemId}/transactions/{transId}` | **Hardened in G-06:** `isShopStaff() && parentDocInMySchool(...)` for read/create; `isSuperAdmin()` for update/delete | Closed (Tier 1/1b scope) |
| `tills/{tillId}/transactions/{transactionId}` (line 1648) | School-scoped via parent till `schoolId` or `online-{schoolId}` | Preserved (already scoped) |
| `attendance/{attendanceId}/{document=**}` (line 1309) | Read via `parentDocInMySchool`, write `isSuperAdmin()` | Preserved (already scoped) |
| `staff_attendance/{attendanceId}/{document=**}` (line 1350) | Read via parent `schoolId`, write `isSuperAdmin()` | Preserved (already scoped) |
| Unscoped non-finance catch-alls (lines 1320, 1332, 1661, 2874) | Outside D-053 Tier 1 Finance scope (`isSignedIn()` reads/writes) | **Tracked separately in G5 (Tier 2/3 operational roadmap)** |

---

## 2. Cook & Mess Manager Role Confirmation (G4)
- Static scan across `src/app/dashboard/` confirms `Cook` and `Mess Manager` appear **only** in `src/app/dashboard/boarding/page.tsx` (`canManageMess`, `canDebitWallet` for boarding mess operations) and `src/app/dashboard/leave-management/page.tsx` — **zero** references in `finance/`, `procurement/`, `accounts/`, `shop/`, or `inventory/`.
- **Decision:** `Cook` and `Mess Manager` are intentionally **excluded** from `isFinanceRole()` and `isShopStaff()` (no unnecessary privilege expansion), verified by negative assertions in `tests/rules/d053-least-privilege-finance.rules.test.ts`.

---

## 3. Intentionally Global Content & S1 Aggregate Measurement Limitations
- **Intentionally Global Public Catalog:** `school_academic_bundles` (`allow read, list: if true;`, writes restricted to `isShopStaff() && strictSchoolCreate/Update/Delete()`), labelled `INTENTIONALLY_GLOBAL_PUBLIC_CATALOG` in `scripts/security/assess-legacy-schoolid-counts.mjs`.
- **S1 Upgraded Aggregate Script (`scripts/security/assess-legacy-schoolid-counts.mjs`):**
  - Separates counts into `total`, `valid_nonempty_string`, `empty_string`, `explicit_null`, and `absent_or_other_type` (verified exact against synthetic emulator data in `d053-least-privilege-finance.rules.test.ts`).
  - **Documented Limitations:** (1) non-empty string format does not prove referential existence in `schools/{id}`; (2) Firestore `== null` matches explicit `null` only, so absent fields and non-string/non-null types share `absent_or_other_type`; (3) subcollections require separate `collectionGroup` count queries.
- **Unresolved Production Gates (G5 & G6):** Wider personal-data/operational rules (Tier 2/3) remain tracked separately; production execution of `assess-legacy-schoolid-counts.mjs` and any rules/index deployment remain **blocked** pending separate owner confirmation.
