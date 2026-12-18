# GAM EDU — D-053 H-02 Minimal Public Portfolio Projection & G5 Inventory Reconciliation Proposal

**Date:** `2026-12-18`
**Isolated Security Branch:** `fix/d053-r3-minimal-portfolio-g5-proposal` (child of preserved `e81f04297252448c9f22f93b9241993c622701a3` / `origin/fix/d053-r3-public-exposure-proposal`)
**Status:** Synthetic design refinement & emulator verification proposal for owner approval — **NOT deployed, NOT merged to `fixed-version`, strictly isolated from Phase B**.

---

## 1. Coordinator-Directed R3 Design Refinements

### 1.1 Dedicated Minimal Public Portfolio Projection (Replaces `students/{id}` Opt-In Flag)
- **Defect addressed:** Exposing `students/{studentId}` via a boolean `publicPortfolioEnabled` flag still returns the entire private student document (guardian phone numbers, DOB, medical/finance/billing/discipline fields) to any unauthenticated reader.
- **Refined Architecture:**
  - `students/{studentId}`: **Zero** unauthenticated `get` or `list` access under any flag (`allow get: if isSuperAdmin() || (isSignedIn() && (resource.data.uid == request.auth.uid || inMySchool()));`).
  - `public_student_portfolios/{portfolioId}`: Dedicated, strictly allowlisted non-PII projection containing **only** `['schoolId', 'displayFirstName', 'gradeLabel', 'showcaseTitle', 'badgeSummary', 'isPublished', 'updatedAt']`.
  - Anonymous `get` is permitted **only** when `resource.data.isPublished == true` AND `resource.data.keys().hasOnly(...)` (fail-closed if any private field is ever written); anonymous `list` is **denied** (`allow list: if false;`).
  - Writes restricted to same-school authorised staff (`isAdmin() || isTeacher()`) or `isSuperAdmin()`, enforcing the same strict field allowlist on `request.resource.data`.

### 1.2 Campus Tours (`schools/{schoolId}/campus_tours/{tourId}`)
- Preserves legitimate prospective-parent booking (`create` with bounded validated payload `parentName`, `email`, `<= 20` fields).
- Restricts `read`, `get`, `list`, `update`, and `delete` strictly to same-school authorised staff (`isAdmin()`) or `isSuperAdmin()`.

---

## 2. Reconciliation of Claude's C-12 Wider G5 Static Rules Inventory
Claude's C-12 static scan (`evidence/c12-d053-static-rules-inventory.fixed-version-088b724c.tsv`) identified **124** signed-in-only allow statements on `fixed-version` (`088b724c`), of which Tier-1 Finance (`b511b7b4`) removes 14, leaving **110**. Prioritised remediation tranches (pending owner approval & emulator positive/negative controls):

| Priority Tranche | Collections / Rules | Proposed Least-Privilege Scoping |
|---|---|---|
| **P1 — Private People & Messaging** | `users` (read/list), `staff` (get/list), `parents` (read/list), `direct_messages` (**list**), `report_card_remarks` (read/list) | Same-school tenant scoping (`resource.data.schoolId == getUserSchoolId()`); `users/{uid}` self + same-school admin (preserving login lookup); `direct_messages` list strictly participant-scoped (`request.auth.uid in resource.data.participants`). |
| **P2 — Student Welfare, Campus Security & Ops** | `hostel_allocations`, `gate_logs`, `vehicle_logs` (incl. collectionGroup), `notification_queue`, `canteen_headcounts` | Same-school tenant + staff role scoping (`isAdmin() || isTeacher() || isSchoolStaff()`). |
| **P3 — Remaining Finance Residue (not in Tier-1)** | `budget_items`, `tills/{**}`, `canteen_transactions` | Same-school Finance/Admin role scoping (`isFinanceRole() || isAdmin()`). |
| **P4 — Author/Role-Scoped Classroom Writes** | `liveSessions` (write/delete, incl. collectionGroup), `class_stories` (update/delete), `forumThreads` (update), `spot_checks` (update) | Same-school + author (`resource.data.authorId == request.auth.uid`) or `isAdmin() || isTeacher()`. |
| **Retain Shared Content (Legitimate)** | `junior_*`, `senior_*`, `curriculum`, `logic_lab_*`, `science_problems`, `daily_facts`, `coding_curriculum`, `library`, `publicSites`, `publicDomains` (get) | Keep signed-in or intentional public read access; do not break shared curriculum banks. |

---

## 3. Offboarding Lifecycle Requirement (Retained Unchanged)
Authoritative staff offboarding MUST atomically neutralise all profile documents (`staff`, `users`, `students`, `parents`) before revoking Firebase Auth custom claims, disabling the account, and revoking refresh tokens, with idempotent retry logging on partial Auth failure.

---

## 4. Open D-053 Gates
- **G2 (R2):** Authenticated synthetic Next.js page workflow verification on Auth + Firestore emulators (open).
- **G5:** Owner decision on P1–P4 G5 tranches and `public_student_portfolios` rollout (open).
- **G6 (R4):** Production aggregate `schoolId` census remains emulator-only pending explicit written owner approval (open).
