# D-053 read-only inventory of unscoped Firestore rules at `29d3a7e7`

Auditor: Claude. Date: 2026-12-17. Authorised by the owner ("Approve inventory"). **Read-only: static analysis of `firestore.rules` and `src` at commit `29d3a7e7`. No Firestore data, school record, emulator write or production endpoint was touched. No rule or code was changed.** Companion: `D053_PROCUREMENT_ISOLATION_ASSESSMENT_AND_PROPOSAL.md`, data file `D053_UNSCOPED_READ_INVENTORY_29d3a7e7.csv`.
Method limits: a brace-depth parser read 658 `allow` statements; the classification of each collection is **by name and by client-query evidence, not by examining stored documents**. "Client queries with schoolId filter" counts lines matching `collection(..'name')` and `where('schoolId'` on the same line, so it under-counts multi-line queries. It is a hint, never a control.

## 1. Results
* **Reads whose only condition is `isSignedIn()`: 100 allow statements on 94 distinct collections** (the earlier ~90 estimate was close). Any authenticated account of any school, including parent and student accounts, can read them.
* Classification (my estimate, owner review required):

| Class | Collections | Proposed rule |
|---|---|---|
| **P1 personal data (15 rows)** | `users`, `staff`, `parents`, `direct_messages`, `hostel_allocations`, `forumThreads`, `replies`, `comments`, `gate_logs`, `vehicle_logs`, `report_card_remarks`, `notification_queue`, `auditLogs` | Own record, or same school; any cross-school lookup (login, role) moves to a server route |
| **F1 finance or commercial (19)** | `vendors`, `purchase_orders`, `vendor_bills`, `sponsors`, `suppliers`, `accountsReceivable`, `budget_items`, `depreciation_logs`, `payroll_settings`, `inventory`, `products`, `pos_transactions`, `school_shop_items`, `school_shop_orders`, `canteen_transactions`, `canteen_requisitions`, `kitchen_inventory`, `counters`, `dashboard_summaries` | `readMySchool()`, `schoolId` immutable |
| **O1 school operational (30)** | timetables, rooms, timeSlots, school_calendar, canteen_headcounts, assessments, quizzes, routes, buses, cafeteria_menus, meal_logs, cleaning_*, hostel_blocks/rooms/beds, mess_weekly_menus, class_stories, liveSessions, active_classes, lectures, library, book_reviews, gallery, question_sets, categories, schoolSettings | `readMySchool()` |
| **C1 shared learning content (29)** | curriculum, units, lessons, tutorials, `junior_*`, `senior_*`, logic_lab_*, math_problems, ela_*, think_tank_crosswords, scratch_assets, coding_curriculum, leaderboards | Likely global by design; confirm none holds per-school data (leaderboards and `global_curriculum` are the ones to check) |
| **X unclassified (7)** | `tills`, `science_lab_results`, `think_tank_responses`, `think_tank_submissions`, `think_tank_debate_sessions`, two `{path=**}` collection-group rules (`liveSessions`, `vehicle_logs`) | Owner or Gemini to classify before any change |

Note `schoolSettings` and `auditLogs` were counted in the classes above by the script's name lists; both need an owner decision because audit logs of other schools are sensitive.

## 2. Two further patterns found while reading the same file (also High; recorded, not acted on)
**A. Unscoped writes.** **29 `allow` rules grant create/update/delete to any signed-in user with no school or role check.** The largest are collection-group rule `/{path=**}/liveSessions/{id}` (write, create, update, delete for anyone, line 1075), `liveSessions` under schools (line 571), `canteen_headcounts`, `notification_queue`, `student_progress`, `class_stories`, `comments` (create, update, delete), `forumThreads`, `replies`, `direct_messages` create, `auditLogs` create. Several may be intended (a learner writing their own progress) but none is limited to the writer's own record or school in the rule text. **Audit-log create by any signed-in user means audit entries are forgeable by any account.**
**B. School-less role helper used for finance writes.** `isFinanceStaff()` is `isStaff() || isAdmin() || finance role names`, and `isStaff()` is true for any teacher, accountant, librarian, principal and so on of **any** school (line 248: role-name check only). **22 write rules use `isFinanceStaff()` with no school clause**, including `vendors`, `purchase_orders`, `vendor_bills`, `sponsors`, `accountsReceivable`, `accounts`, `payroll_runs`, `payroll_settings`, `fixed_assets`, `budgets`, `budget_items`, `depreciation_logs`, `inventory`, `pos_transactions` (update), `routes` and `buses`. A teacher at one school could therefore write another school's chart of accounts or payroll records. (`accountsPayable` is the correctly scoped comparison.) `getUserRole()` also contains a hard-coded owner uid and an email-based Director elevation at line 204; that is a design decision for the owner to confirm, not something I changed.

## 3. Likelihood and what is not established
* Requires a valid account on the platform. Reading needs nothing else; writing needs a staff-class role at any school.
* **[U]** Whether production Firebase currently runs these rules (rules deploy is separate from Vercel); whether documents carry `schoolId` (a schoolId-based rule would hide documents lacking one); actual document contents (never examined).
* No exploitation was attempted and none was found in any log, because no log was read.

## 4. Revised proposal (for owner approval, in this order)
1. **Owner confirms** this inventory, in particular which collections are intentionally global and the two helper decisions in section 2B.
2. **Emulator-first corrective branch (Claude, `CLAUDE_FIX`, separate from Student Enrichment and from Finance code):** change the rules only, in tiers, each with emulator tests (same-school allowed, other-school denied, foreign `schoolId` on create denied, `schoolId` immutable on update, parent and student accounts denied cross-school reads, audit-log create restricted to the actor's own school and uid):
   * Tier 1: procurement and finance collections (F1, plus the 22 `isFinanceStaff()` writes) given a school-scoped finance helper.
   * Tier 2: personal data (P1) and unscoped writes (section 2A).
   * Tier 3: operational (O1).
   * C1 untouched.
3. **Data readiness check** before deployment: an owner-run, read-only count of documents without `schoolId` per collection, because tighter rules would hide them.
4. **Deployment** of rules is a separate manual owner action with a saved copy of the current rules for rollback; staged tier by tier with a smoke test of login, dashboards, finance pages and the parent portal. Finance stays frozen except that this security change would be an explicit, owner-approved exception.
5. Nothing is started until the owner approves step 2 in writing.
