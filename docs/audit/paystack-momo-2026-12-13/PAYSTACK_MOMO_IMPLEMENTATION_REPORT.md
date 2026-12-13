# GAM EDU — Paystack Hardening & Accountant-Initiated MoMo Collections Implementation Report

**Date:** 13 December 2026  
**Branch:** `feat/paystack-momo-collections`  
**Base Frozen Finance Candidate (Preserved Untouched):** `a545bdb33032e9bc6616fd043da8d4a199a2e4fd` (`fixed-version`)  
**Firestore Rules Canonical LF SHA-256 (`firestore.rules` === `src/firestore.rules`):** `deef2a6a63af9fa36329f42cfdf804c9f665555d10c5efe71953690115a93798`

---

## 1. Existing Paystack Functionality Preserved & Hardened
- Per-school Paystack merchant accounts (`schoolSettings/{schoolId}.paystackPubKey`, server-only `schoolSecrets/{schoolId}.paystackSecKey`) and direct-to-school settlement (zero GAM EDU commission or custody of funds).
- Parent Portal **Pay Online** (`src/app/dashboard/my-bills/page.tsx`) and existing `wallet_topup` webhook flow.
- Dedicated **Online Till** (`tills/online-${schoolId}`) completely isolated from physical cash tills.
- Existing `paystackEvents/{reference}` idempotency lock, `ONLINE-*` receipt subcollection, archived rollover bill redirect (`abf_`/`cbf_`), overpayment spread (`applyHeldCreditAfterBillingServer`), and Parent DM receipt notifications.

## 2. Completed New Functionality
1. **Shared Authoritative Posting & Recovery Engine (`src/lib/paystack-posting-service.ts`):** Unified posting for Parent Pay Now, Accountant MoMo, Payment Links, Webhooks, on-demand verification, and background recovery.
2. **Accountant-Initiated Request MoMo Payment (`POST /api/finance/paystack/momo/initiate` + `RequestMoMoPaymentDialog.tsx` mounted in Accounts):**
   - **MTN MoMo (`mtn`) & ATMoney (`atl`):** Direct Paystack Charge API (`pay_offline` native handset prompt — zero internet, zero smartphone, zero portal login required).
   - **Telecel Cash (`vod`):** Direct Paystack Hosted Checkout (`POST /transaction/initialize`) so zero abandoned `send_otp` Charge is ever created.
   - **Unexpected `send_otp` / unsupported auth:** Fails safely to `unsupported_auth_requires_checkout` — never displays a PIN/OTP/voucher input box to the accountant.
3. **On-Demand & Autonomous Background Recovery (`POST /api/finance/paystack/verify`, `POST /api/finance/paystack/recover`, and scheduled Cloud Function `recoverPendingPaystackPayments` in `functions/src/paystack-recovery.ts`):** Runs every 10 minutes on a bounded batch (`limit 25`) independently of the accountant staying on screen.
4. **Signed, Expiring Transaction-Specific Payment Links (`POST /api/finance/paystack/payment-link` + `/pay/req/[token]`):** Isolated single-transaction Private Checkout view (`PAY-007` & `PAY-009`), plus privacy-minimized legacy `/pay/[recordId]`.
5. **School-Level Fee Policy & Auto-SMS Receipt Settings (`school-profile/page.tsx`):** School-borne default vs optional parent-borne disclosed fee (anti-double-charging) + optional Arkesel SMS receipt toggle (post-commit isolated).

## 3. Consolidated Defect Register (`PAY-001` – `PAY-009`)

| ID | Category | Status | Resolution Summary |
|---|---|---|---|
| **PAY-001** | Existing Defect | **Closed (EXEC)** | Strict `currency === 'GHS'` & `status === 'success'` validation; exact pesewa `grossAmount`, `processingFee`, `expectedNetSettlement`, and `channel` recorded. |
| **PAY-002** | Existing Defect | **Closed (EXEC)** | Replaced `'Unpaid'` partial-payment bug with shared `computeAuthoritativeBillStatus` (`'Partially Paid'` vs `'Paid'`). |
| **PAY-003** | Existing Defect | **Closed (EXEC)** | Added authoritative `GET /transaction/verify/:reference` server endpoint & recovery fallback. |
| **PAY-004** | Existing Defect | **Closed (EXEC)** | Enforced `schoolId` + `studentId` match and active-bill check; rolled-over/voided/settled bills allocate to oldest open bill or `paystack_credit_*` holding record (zero lost funds). |
| **PAY-005** | Existing Defect | **Closed (EXEC)** | Added signed, expiring `/pay/req/[token]` payment links supporting student-level & partial amounts; hardened legacy `/pay/[recordId]`. |
| **PAY-006** | Preventive Requirement | **Closed (EXEC)** | Authoritatively verifies any active/unresolved request at Paystack before permitting a replacement; blocks overlapping attempts (`409`) if `ongoing`/`uncertain`; auto-posts if original actually succeeded; links replacements via `supersedesRequestId`. |
| **PAY-007** | Preventive Requirement | **Closed (SRC+EXEC)** | Isolated `/pay/req/[token]` checkout view opened in a clean tab/window exposes only the single payment (zero access to other students, school reports, or accountant controls). |
| **PAY-008** | Preventive Requirement | **Closed (EXEC)** | Bounded scheduled Cloud Function `recoverPendingPaystackPayments` (`every 10 minutes`, max 25) + `/api/finance/paystack/recover` recovers pending, uncertain, delayed-webhook, and unposted-success requests idempotently. |
| **PAY-009** | Preventive Requirement | **Closed (EXEC)** | Legacy `/pay/[recordId]` preserved with privacy-minimized initials (`A. Mensah`) and inactive-bill rejection; new links use HMAC-signed expiring tokens with server-locked amount/student/school/merchant. |

## 4. Verification Results (Distinguishing Simulated vs Live Telecom)
- **Vitest Suites (`5/5` files, `53/53` tests PASS — `EXEC`, mocked Paystack API responses):**
  - `paystack-momo-collections.test.ts` (9/9 PASS: `PAY-001`..`PAY-009`, MTN/AT `pay_offline`, Telecel hosted checkout, unexpected `send_otp`, partial/full/reversed-bill holding credit, duplicate webhook, Online Till vs physical cash separation, notification failure isolation, fee policy math, signed token tampering/expiry).
  - `finance-critical-acceptance-verification.test.ts` (6/6), `finance-final-corrections.test.ts` (18/18), `emergency-release-protection.test.ts` (10/10), `term-bill.test.ts` (10/10).
- **Live Firestore Emulator Security Rules (`2/2` files, `8/8` tests PASS — `EXEC`):** `paystack-payment-requests.rules.test.ts` + `billing-server-enforcement.rules.test.ts`.
- **Cloud Functions Build:** `functions/npm run build` exited `0` cleanly.
- **TypeScript Ratchet:** **`350 <= 351` — PASS** (**0** new diagnostics; Student Enrichment unchanged at `13`).
- **Explicit Limitations (`NOT RUN`):** Live telecom USSD prompts (MTN/AT/Telecel) and authenticated browser screenshots were not run because no live payments or production credentials are authorised in this phase. All provider calls in tests are simulated mocks.

## 5. Owner Production Configuration Checklist (Sunnyside Academy)
1. Confirm `enablePaystack: true`, `paystackPubKey` (`pk_live_...`), and `schoolSecrets.paystackSecKey` (`sk_live_...`) are saved in **Admin -> School Profile** (test mode `pk_test_`/`sk_test_` for pre-launch testing).
2. Confirm Paystack Dashboard **Live Webhook URL** is registered as `https://<production-domain>/api/webhooks/school-fees`.
3. Confirm settlement bank account / MoMo wallet in Paystack Dashboard (T+1 settlement).
4. Select preferred **Transaction Charge Policy** (`School absorbs Paystack fee` default vs `Parent pays disclosed fee`) and **Automatic Arkesel SMS Receipt** toggle in School Profile.
5. Keep `GAM_EDU_ENABLE_BULK_BILLING_POST=false`; wait for Claude's independent acceptance of both `fixed-version` (`a545bdb3`) and `feat/paystack-momo-collections` before integrating and deploying in order: **App -> Firestore Rules -> Cloud Functions (`recoverPendingPaystackPayments`)**.
