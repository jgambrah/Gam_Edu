# Workstream B — Comprehensive Student Billing Upgrade: Defect Register, Architecture & Roadmap

**Baseline:** `fixed-version` @ `cb86c1b0fe95e6bfd038339f47d61c8e0b19129a`  
**Branch:** `feat/comprehensive-student-billing` (isolated from Workstream A `feat/term-bill-refinements`)  
**Status:** Stages B1 (Foundation), B2 (Fee Schedules & Authoritative Bulk Preview), and B3 (Shared Authoritative Financial Posting, Batch History, Controlled Reversal & Scale Reconciliation) complete and verified on live Firestore Emulator; ready for independent audit freeze.

---

## 1. Financial Defect Register (Workstream B)

| Defect ID | Severity | Source Evidence | Finding | Proposed Correction | Responsible | Acceptance Criteria |
|---|---|---|---|---|---|---|
| **BILL-34** | **High** | `accounts/page.tsx:1471-1486` | `BulkBillingForm` spreads `...values` when `"All Active Students"` is selected, writing `classId: "all"` onto every student's `financialRecords` doc. | Stage B1: Override `classId: student.classId \|\| ''` immediately & validate via `resolveAuthoritativeClassId`. Stage B2: Server-side authoritative class lookup. | Gemini / Claude audit | Zero `classId: "all"` writes; every posted record carries authoritative `student.classId`. |
| **BILL-35** | **High** | `accounts/page.tsx:1273, 1472` | Neither single billing (`FinancialRecordForm`) nor general bulk billing (`BulkBillingForm`) enforces duplicate protection or idempotency; retries/double-clicks silently double-bill. | Stage B1: Shared `buildBillingKey` + `detectDuplicateBilling` covering both legacy random-ID and deterministic records. Stage B3: Transactional server-side uniqueness via `billingLocks` + `billingKey`. | Gemini / Claude audit | Zero accidental duplicates across double-click, retry, concurrent officers, and legacy records; legitimate instalments allowed via `occurrenceKey`. |
| **BILL-36** | **High** | `accounts/page.tsx:1254-1274, 1447-1489` | Single & general bulk billing post directly from the browser without server-side fee-schedule validation, override approval checks, or mandatory `auditLogs` entries. | Shared server-side posting API (`/api/finance/billing/preview` & `/post`) enforcing Firebase ID token, role, school membership, schedule amounts, and audit logging. | Gemini / Claude audit | Unauthorised roles/overrides & forged `schoolId`/`studentId`/`amount` rejected with `403`/`400`. |
| **BILL-37** | **High** | `accounts/page.tsx:1466-1488` | `BulkBillingForm` uses a single unchunked `writeBatch(firestore)`, hard-failing on >500 charges (e.g., 550+, 1,000, 5,000 students). | Write-budget-aware `planWriteChunks` (accounting for financialRecord + lock + metadata writes <= 500/batch) + durable resumable server batch execution. | Gemini / Claude audit | Synthetic emulator runs of 205, 500, 550, 1,000, and 5,000 students complete with 0 batch-limit failures. |
| **BILL-38** | **High** | `accounts/page.tsx:6801`, `TargetedBillingPurgeTool.tsx` | Hardcoded school-specific `"Purge Springfield Third Term Bills"` (`SPRINGFIELD_SCHOOL_ID = 'oHr3BrGdK2eS5MQ5zmZU'`, `skipPaidRecords = false`, `selectedTerm = 'all'`) exposed in general production dropdown for every school. | Stage B1: Remove from general production dropdown immediately without deleting historical records. | Gemini / Claude audit | Zero hardcoded school purge tools in production UI; historical records untouched. |
| **BILL-39** | **Medium** | `BulkTermBillDialog.tsx:158` | Read-only PDF statement printer labelled `"Term Bills (bulk)"`, causing confusion with actual bulk charge posting. | Stage B1: Relabel to `"Print / Download Term Bills (Bulk)"`; Stage B2: Add distinct `"Bulk Bill Students"` wizard. | Gemini | Clear UI separation between posting charges and printing statements. |
| **BILL-40** | **High** | `accounts/page.tsx` (no `billingBatches` collection) | No unique batch reference, batch history, preview-to-post reconciliation, or controlled batch reversal for mistaken runs. | Stage B3: Persist `billingBatches/{batchId}` with full metadata, reconciliation totals, and Director/Admin-only controlled reversal (unpaid unarchived records only; explicit partial-reversal confirmation). | Gemini / Claude audit | Full batch history & safe reversal verified on synthetic emulator; paid bills/receipts never silently deleted. |
| **BILL-41** | **Medium** | `src/lib/types.ts`, `finance/settings/page.tsx` | No general school Fee Schedule configuration (only Canteen/Transport rates exist); no structured concessions/exemptions for Tuition & general term fees. | Stage B2: Versioned `schoolSettings/{schoolId}/feeSchedules/{id}` with class/section/category amounts, approval status, and concession resolution (`resolveScheduledFeeAmount`). | Gemini / Claude audit | Approved schedule amounts auto-populate; sponsorship never auto-waives; conflicting concessions flagged for review. |
| **BILL-42** | **Medium** | `functions/src/dashboard-aggregators.ts:905` | `onFinancialRecordWrite` updates single `dashboard_summaries/{schoolId}` per document write; 1,000–5,000 student bulk runs cause severe hot-spot write contention. | Stage B3: Server-authorised durable aggregation state (NOT a client-controllable flag) + guaranteed post-batch reconciliation & recovery if interrupted. | Gemini / Claude audit | 1,000–5,000 student synthetic runs reconcile `dashboard_summaries` and `UnbilledStudentsPanel` with `GH₵0.00` unexplained delta. |

---

## 2. Corrected Workload & Firestore Write-Budget Analysis

*(Correcting earlier discovery arithmetic: 205 students × 2 fees = **410** charge records, which is ≤ 500; the legacy form only accepts 1 fee per submission, so its 500-op ceiling is hit at >500 students in a single submission or >250 students when pairing each charge with a uniqueness lock.)*

Assuming **2 writes per charge** (`financialRecords/{id}` + `billingLocks/{schoolId}__{billingKey}`) + **2 overhead writes per chunk** (`billingBatches/{batchId}` progress update + `auditLogs` entry):
- Safe capacity per Firestore `WriteBatch`: `floor((500 - 2) / 2) = 249` charges (capped conservatively at `200` charges/chunk = `402 <= 500` total writes).

| Workload | Charge Docs (1 Fee / 3 Fees) | Safe Chunks (`200`/chunk) | Total Writes (incl. Locks & Overhead) |
|---|---:|---:|---:|
| **205 students** | 205 / 615 | 2 / 4 | 414 / 1,238 |
| **500 students** | 500 / 1,500 | 3 / 8 | 1,006 / 3,016 |
| **550 students** *(boundary)* | 550 / 1,650 | 3 / 9 | 1,106 / 3,318 |
| **1,000 students** | 1,000 / 3,000 | 5 / 15 | 2,010 / 6,030 |
| **5,000 students** | 5,000 / 15,000 | 25 / 75 | 10,050 / 30,150 |

---

## 3. Data Model & Authorisation Matrix (Stages B2–B3)

- **`schoolSettings/{schoolId}/feeSchedules/{scheduleId}`** (Versioned): `feeType`, `label`, `academicYear`, `term`, `termId`, `version`, `status` (`Draft` | `Approved` | `Superseded`), `effectiveDate`, `compulsory`, `defaultAmount`, `classAmounts`, `sectionAmounts`, `categoryAmounts`, `approvedBy`, `approvedAt`.
- **`billingBatches/{batchId}`**: `schoolId`, `termId`, `academicYear`, `term`, `status` (`previewed` | `running` | `completed` | `partial` | `reversed`), `previewHash`, `previewExpiresAt`, `feeScheduleVersions`, `selectedFees`, `filterCriteria`, `initiatedBy`, `approvedBy`, `proposedCount`, `proposedTotal`, `postedCount`, `postedTotal`, `skippedCount`, `failedCount`, `nextChunkCursor`, `reversalHistory[]`.
- **`billingLocks/{schoolId}__{billingKey}`**: Server-only uniqueness lock preventing concurrent/duplicate posting of the same `(schoolId, termId, feeType, occurrenceKey, studentUid)`.
- **Authorisation:**
  - `Accountant` / Finance Officer: Preview & post using **Approved** fee schedules (no unapproved overrides).
  - `Director` / `Administrator`: Approve fee schedules, authorise amount overrides (with mandatory reason), execute controlled batch reversal (unpaid unarchived records only).
  - `Teacher`, `Parent`, `Student`, `Secretary`, cross-school staff: `403 Forbidden`.
- **Accounting note:** Bill creation does **not** currently generate automatic double-entry GL journals (student receivables ledger + `dashboard_summaries` only). No new GL posting policy will be introduced without separate owner approval.

---

## 4. Development Sequence

- **Stage B1 (Complete — `5a292eea`):** Defect register (`BILL-34`–`BILL-42`), Springfield purge containment, `classId: "all"` immediate fix, `BulkTermBillDialog` relabelling, `src/lib/billing-engine.ts` shared core + unit tests, and `scripts/billing-integrity-diagnostic.ts` read-only historical diagnostic (emulator-verified).
- **Stage B2 (Complete — `afa9e322`):** School-configurable versioned Fee Schedules API & UI (`src/app/api/finance/fee-schedules/route.ts`, `FeeSchedulesCard.tsx` in Finance Settings), `requireFinanceStaff` server guard (`src/lib/finance-guard.ts`), Authoritative Read-Only Bulk Preview Engine & API (`src/lib/bulk-billing-preview.ts`, `POST /api/finance/billing/preview` — constant 5 school-scoped queries, tamper-resistant SHA-256 `previewHash`, 15-min expiry, Director/Admin-only overrides), and 4-step `BulkBillStudentsDialog` wizard prominently placed beside `"Print / Download Term Bills (Bulk)"` on Accounts.
- **Stage B3 (Complete):** Shared authoritative posting, resume, reversal & reconciliation engine (`src/lib/billing-post-service.ts`), `POST /api/finance/billing/post`, `GET /api/finance/billing/batches`, `POST /api/finance/billing/reverse`; BOTH single billing (`FinancialRecordForm`) and bulk billing (`BulkBillStudentsDialog` & `BulkBillingForm`) routed through the same server-side pipeline (zero bypasses); transactional `billingLocks` + legacy random-ID duplicate protection; sharded `billingBatches/{batchId}/chunks/{index}` subcollection for >5,000-student durability; Director/Admin-only controlled reversal preserving paid/archived records; server-authorised `dashboard_summaries` reconciliation (`GH₵0.00` delta). Verified on live Firestore Emulator across 205×2 (410), 550, 1,000, and 5,000 students (`scripts/verify-stage-b3-emulator.ts`).
- **Stage B4:** Synthetic emulator scale tests (205, 500, 550, 1,000, 5,000), concurrency/interruption recovery tests, browser E2E, and full regression.
- **Stage B5:** Freeze for Claude's independent financial, technical, security, and operational audit.
