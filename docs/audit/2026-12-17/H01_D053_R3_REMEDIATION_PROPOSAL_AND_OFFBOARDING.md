# GAM EDU — D-053 R3 Least-Privilege Remediation Proposal & Offboarding Lifecycle Specification (H-01)

**Date:** `2026-12-17`  
**Isolated Security Branch:** `fix/d053-r3-public-exposure-proposal` (branched from Claude R3 `origin/audit/d053-r3-unrestricted-exposure` @ `04467372`)  
**Status:** Isolated synthetic proposal & emulator verification — **NOT deployed, NOT merged to `fixed-version`, excluded from Phase B**.

---

## 1. Business-Requirements Boundary Classification (Public vs Private Surfaces)

| Category | Collection / Route | Legitimate Business Requirement | Least-Privilege Rule Posture |
|---|---|---|---|
| **1. Intentionally Public School Info** | `publicSites/{slug}` (`/s/[slug]`) | Public school landing page, motto, contact info, sanitized seat/grade summary. | Public read of sanitized projection only (`publicSites`); zero raw private subcollections. |
| **2. Public Academic Resources** | `junior_art_quests` (`isCentralPublished == true`), central curriculum media | Published central enrichment assets shared across schools & independent subscribers. | Explicit `isCentralPublished == true` flag; private school drafts remain tenant-scoped. |
| **3. Prospective-Parent & Campus Tour Services** | `schools/{schoolId}/campus_tours/{tourId}` (`src/app/s/[slug]/page.tsx:433`) | Unauthenticated prospective parents submit a new campus tour booking (`addDoc`). | **Bounded `create` only** (`parentName`, `email` validated, `<= 20` fields). **Deny** anonymous `read`, `update`, `delete`; restrict those to same-school `isAdmin()` or `isSuperAdmin()`. |
| **4. Private Student Records** | `students/{studentId}`, `students/{studentId}/timeline/{eventId}` (`src/app/p/[studentId]/page.tsx`) | Private PII (phone, parent contacts, DOB, financial/academic flags) must NEVER be exposed by ID. Public portfolio `/p/[studentId]` only needs opted-in display name, avatar, and public milestones. | **Default-deny** anonymous `get`/`list`. Allow anonymous read **only** when `publicPortfolioEnabled == true` (student) and `isPublic == true` (timeline artifact). *(Recommended Phase 2 follow-up: move `/p/[studentId]` to a dedicated `publicPortfolios/{id}` projection so zero private fields exist on the public doc.)* |
| **5. Authorised Staff Administration** | `schools/{schoolId}/classes/{classId}`, `school_academic_bundles/{bundleId}`, Finance/Procurement/Payroll (`fdfa6fa9`) | Staff & authenticated parents in the same school (`parent-storefront.tsx:115`, `shop/page.tsx:1461`, `s/[slug]` seat counts via `publicSites`). | `isSuperAdmin() \|\| (isSignedIn() && strictSchoolRead())` (or `getUserSchoolId() == schoolId`). |
| **6. School- & Role-Specific Operations** | Finance, Shop, Paystack, Academic Config, Smart Bell (`29d3a7e7` + `fdfa6fa9`) | Strict tenant + role isolation (`isFinanceRole()`, `isShopStaff()`, `isSchoolRoleManager()`). | Preserved intact; zero weakening of existing Tier 1 Finance/Shop or school-management rules. |

---

## 2. Narrowly Scoped R3 Rule Changes Verified in Emulator (`tests/rules/d053-r3-remediation.rules.test.ts`)
1. `schools/{schoolId}/campus_tours/{tourId}`: Replaced `allow read, write: if true;` with bounded anonymous `create` + same-school admin `read, get, list, update, delete`.
2. `schools/{schoolId}/classes/{classId}`: Replaced `allow read, get, list: if true;` with `isSuperAdmin() || (isSignedIn() && getUserSchoolId() == schoolId)`.
3. `school_academic_bundles/{bundleId}`: Replaced `allow read, list: if true;` with `isSuperAdmin() || (isSignedIn() && strictSchoolRead())`.
4. `students/{studentId}`: Replaced `allow get: if true;` with same-school / self / SuperAdmin OR explicit opt-in `resource.data.get('publicPortfolioEnabled', false) == true`.
5. `students/{studentId}/timeline/{eventId}` (both the primary block at line 908 AND the duplicate block at line 3032 — critical because Firestore rules evaluate matching blocks as an OR-union!): Replaced `allow read, get, list: if true;` with self / same-school / SuperAdmin OR explicit `resource.data.get('isPublic', false) == true`.

---

## 3. Staff Offboarding Lifecycle Revocation Requirement (Partial-Failure Safe)
Per Claude R1 (`d6d6bb68`), deleting `staff/{uid}` alone while `users/{uid}` retains an active `Accountant` role restores access via profile fallback. Therefore, authoritative staff offboarding (`deactivateStaffAccount` / server offboarding route) MUST execute in this failure-safe order:
1. **Transactional last-Director guard + atomic Firestore batch:** Neutralise (`isActive: false`, `role: 'Disabled'`, `schoolId: ''`, `disabledAt: serverTimestamp()`) **every** existing profile document for `uid` across `staff/{uid}`, `users/{uid}`, `students/{uid}`, and `parents/{uid}` in a single atomic write batch (never deleting `staff/{uid}` while leaving `users/{uid}` privileged).
2. **Firebase Auth revocation (idempotent with retry/audit):** Call `auth.setCustomUserClaims(uid, { role: 'Disabled', schoolId: null })`, `auth.updateUser(uid, { disabled: true })`, and `auth.revokeRefreshTokens(uid)`.
3. **Partial-failure handling:** If step 2 fails transiently after step 1 commits, log a `STAFF_OFFBOARDING_AUTH_RETRY_REQUIRED` audit event and surface a clear retry action to the Director — **never** roll back step 1 (Firestore rules immediately deny profile-fallback access once step 1 commits, and retrying step 2 is fully idempotent).

---

## 4. Open D-053 Gates (Unchanged)
- **G2 (R2):** Authenticated synthetic Next.js page workflows on Auth + Firestore emulators (queued next in isolated D-053 track).
- **G5:** Owner decision on `students/{id}` opt-in flag vs dedicated `publicPortfolios/{id}` projection + remaining non-`if true` `isSignedIn()` collections.
- **G6 (R4):** Production aggregate `schoolId` census (`scripts/audit/d053-schoolid-census.mjs`) remains strictly emulator-only until explicit written owner approval.
