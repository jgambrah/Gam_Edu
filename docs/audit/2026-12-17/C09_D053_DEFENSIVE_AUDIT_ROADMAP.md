# C-09 D-053 Separate Defensive Audit Roadmap

Scope: owner's narrow security exception only. Isolated branches, synthetic data, emulator tests. **No production access, production assessment, production rules deployment, data modification, fixed-version merge or promotion.** All production changes need the owner's separate explicit approval. D-053 is separate from Phase A closure and from Phase B.

## 1. Current verified state
`c6f6bd43` [R C-08]: 25 files, 1393 passed, 1 skipped, exit 0; six new tests; root and mirror rules identical; no CI on the branch.

## 2. Retained gaps
- **G2**: authenticated application workflow verification: OPEN (narrowed).
- **G5**: wider personal-data and unrestricted-write findings: OPEN.
- **G6**: legacy `schoolId` completeness (aggregate-only, read-only, execution against production needs separate confirmation): OPEN.

## 3. Roadmap
**R1. Profile fallback completeness (rules tests, emulator, synthetic).** Parent `parents/{uid}` and student `students/{uid}` fallback of `getUserRole/getUserSchoolId`; conflicting profiles (staff vs users, staff vs parent, student vs parent, two schools); precedence documented from the rule text; stale/removed profile; missing `schoolId`; token claims that disagree with the profile document. Positive and negative control per case; denied results must name no data.
**R2. Authenticated synthetic application workflows (G2).** Run the real Next.js pages against the Firebase Auth and Firestore emulators with seeded synthetic schools: budgets, inventory with stock movements, payroll and payslips, shop storefront and parent order, procurement, accounts. Per role (Accountant, Director, Storekeeper, Procurement, Cook, Mess Manager, Teacher, Parent). Record which pages are executed, role by role, network calls, and any `permission-denied` that breaks a legitimate flow. Two-school isolation in every workflow. Stated honestly: Chromium only unless others execute.
**R3. Remaining collections (G5).** Inventory of unrestricted writes and personal-data reads; classify by exposure (cross-tenant, same-school over-privilege, public); synthetic tests per collection; proposed rule diffs reviewed on a branch, not merged.
**R4. Legacy completeness (G6).** Prepare and review the aggregate-only script (counts of missing/ambiguous `schoolId` per collection, no document content, no automatic ownership assignment). Dry run against emulator synthetic data only. Production execution blocked until the owner confirms exact project, collection scope, estimated read cost, permissions and output safeguards.
**R5. Regression and CI.** Full emulator suite on every candidate; propose adding the D-053 test files to the foundation workflow (rules job) for Gemini to wire; confirm no change to core routes.
**R6. Rollout design (documentation only).** Staged rules deployment plan, rollback plan, monitoring for `permission-denied`, owner approval checklist. No execution.

## 4. Acceptance criteria
Each gap closes only with: exact SHA, reproduced emulator or page-run results with positive and negative controls, honest coverage statement, and an owner decision where production is concerned. Missing evidence is recorded as unverified, not as a failure.

## 5. Dependencies
Phase B has no dependency on D-053 unless a shared collection or role helper is touched; if it is, that stage is blocked until the relevant D-053 item is audited.
