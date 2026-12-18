# GAM EDU — QG-02 Finance Corrective Proposal (Bulk Billing & Accounts)

**Status:** Proposal Only — **NO financial code changes implemented** (Finance Freeze strictly respected)  
**Baseline Verified:** `origin/fixed-version` (`6ab238cc5a32894f69e099e50466ffad1258bf71`)  
**Date:** 18 December 2026  
**Audience:** Product Owner & Technical Coordinator

---

## 1. Scope & Freeze Compliance

Per QG-02 Section 5E, this document records three confirmed usability/consistency defects in Bulk Billing & Accounts discovered during QG-01/QG-02 source inspection. **Zero financial posting, Preview signing, Batch Reversal, feature flag, permission, or billing calculation code was modified.**

---

## 2. Confirmed Findings

### Finding F-01: Legacy `"Batch Bill Class (General)"` (`BulkBillingForm`) Always Fails Posting (HTTP 409)
- **Location:** `src/app/dashboard/accounts/page.tsx:1222-1316, 6624-6626, 6669-6677`
- **Root Cause:**
  1. `BulkBillingForm` calls `POST /api/finance/billing/preview` and then `POST /api/finance/billing/post` sending `{ mode: 'bulk', request, previewHash }` **without** `previewToken`.
  2. `executeAuthoritativeBillingPost` (`src/lib/billing-post-service.ts:404-411`) enforces that fresh posts include both `previewHash` and the signed `previewToken`, rejecting the request with **HTTP 409**.
  3. Additionally, `BulkBillingForm` always submits a custom one-off fee without a `scheduleId`, which `computeAuthoritativeBulkPreview` (`src/lib/bulk-billing-preview.ts:323-340`) rejects with **HTTP 400** for Accountants and whenever an Approved Fee Schedule exists for the same fee family and term.
- **Proposed Correction (When Finance Unfreezes):**
  - **Option A (Recommended):** Retire `"Batch Bill Class (General)"` from `"Termly Batch Operations"` and route that menu item directly to open the verified 4-step `<BulkBillStudentsDialog />`.
  - **Option B:** If retained, forward `previewToken` and `previewExpiresAt` and restrict it to Approvers for genuinely one-off charges only.

### Finding F-02: `Administrator` Role Mismatch Between Accounts UI and Server Finance Guard (plus `Accountant` Custom Charge Switch)
- **Locations:**
  - Sidebar filter: `src/components/navigation/sidebar.tsx:83-92, 124-127` (`hasFinanceAccess` checks `Director` | `Accountant` only; hides `/dashboard/accounts` and `/dashboard/financials` from `Administrator`)
  - Page guard: `src/app/dashboard/accounts/page.tsx:4548-4554` (`canAccess` checks `Director` | `Accountant` only; denies `Administrator`)
  - Nav config: `src/lib/constants.ts:391, 397` & `src/lib/data.ts:424, 430` (lists `['Director', 'Administrator', 'Accountant']`)
  - Server guard: `src/lib/finance-guard.ts:23-30, 72-83` (includes `administrator` in both `FINANCE_ROLES` and `APPROVER_ROLES`)
  - Custom Charge UI: `src/components/dashboard/finance/BulkBillStudentsDialog.tsx:60, 605-616` (renders `"Add one-off custom charge"` switch unconditionally for Accountants, who are then rejected with HTTP 400 at preview in `src/lib/bulk-billing-preview.ts:323-328`)
- **Proposed Correction (Owner Decision Required):**
  1. **Owner Policy Decision:** Confirm whether `Administrator` should have UI access to `/dashboard/accounts` (aligning `sidebar.tsx` and `accounts/page.tsx` with `finance-guard.ts`), OR whether `Administrator` should be removed from `FINANCE_ROLES` / `constants.ts` so only `Director` and `Accountant` access student billing.
  2. **UI Hygiene (Unambiguous):** Gate the `"Add one-off custom charge"` switch in `BulkBillStudentsDialog.tsx:605-616` on `isApprover` (showing an informative read-only note for Accountants that one-off charges require Director/Approver authorisation).

### Finding F-03: Unavailable Posting Configuration (`GAM_EDU_ENABLE_BULK_BILLING_POST`) Guidance
- **Locations:**
  - Server gate: `src/lib/billing-post-service.ts:45-47`; `src/app/api/finance/billing/post/route.ts:40-49` (returns HTTP 503 with `releaseGateDisabled: true` and raw env var name `GAM_EDU_ENABLE_BULK_BILLING_POST`)
  - UI: `src/components/dashboard/finance/BulkBillStudentsDialog.tsx:261, 268-271, 619-621, 713-721`
- **Root Cause:**
  - The dialog does not surface posting availability upfront on Step 4; `"Confirm & Post"` appears active, and when clicked in read-only mode, the raw environment variable name is shown in a transient toast while `previewError` is only rendered inside Step 3 (not Step 4).
- **Proposed Correction:**
  - Return a non-sensitive boolean `bulkPostingEnabled` from the preview response (or lightweight status field), render a clear, plain-English read-only inspection banner on Step 4 when disabled (without exposing internal environment variable names to school staff), and render `previewError` inside Step 4 as well as Step 3.

---

## 3. Recommended Execution Sequence (Separate Authorised Finance Task)

1. Owner confirms `Administrator` Accounts access policy (Finding F-02).
2. Implement F-01, F-02, and F-03 in a dedicated, separately authorised finance branch with full emulator & finance regression verification.
3. Keep `GAM_EDU_ENABLE_BULK_BILLING_POST` controlled exclusively by the owner during production activation.
