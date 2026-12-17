# D-053: procurement tenant isolation, read-only assessment against production candidate `29d3a7e7` and corrective proposal

Auditor: Claude. Date: 2026-12-17. Severity: **High**. Class: OWNER_DECISION (proposal only; no code or rules changed).
Method: read-only inspection of repository source at commit `29d3a7e7` (`git show` of `firestore.rules`, `git grep` of `src`). **No Firestore data, school record or production endpoint was accessed. No exploitation test was run. No emulator write was made.**

## 1. Is D-053 applicable to `29d3a7e7`? Yes (source-confirmed [R])
`firestore.rules` at `29d3a7e7`:
```
match /vendors/{vendorId}         { allow read, list: if isSignedIn();  allow write: if isFinanceStaff() || isAdmin(); }
match /purchase_orders/{id}       { allow read, list: if isSignedIn();  allow write: if isFinanceStaff() || isAdmin(); }
match /vendor_bills/{id}          { allow read, list: if isSignedIn();  ... }
```
* **Read:** `isSignedIn()` is the only condition. Any authenticated user of any school (including a parent or student account) can read every school's vendors, purchase orders and vendor bills.
* **Write:** `isFinanceStaff()` returns true for `isStaff() || isAdmin()` or a finance-named role, with **no school comparison**. A staff member of school A can create or update vendors and purchase orders that belong to school B, and, because create has no `newDocInMySchool()`, can create a document stamped with another school's `schoolId`.
* Comparison, correct pattern in the same file: `accountsPayable` uses `readMySchool()`, `newDocInMySchool()` and `docInMySchool()`.
* The same rule text exists at `a58e33e8` (the rollback target), so it is not new to the latest release.
* The client already scopes its own queries with `where('schoolId','==',schoolId)` (vendors and payables pages), so legitimate use is unaffected by a tighter rule. Client filtering is not a security control.

## 2. Affected scope
**Direct (D-053 as registered):** `vendors`, `purchase_orders`, and by the same text `vendor_bills`, plus `sponsors`, `suppliers`, `accountsReceivable`.
**Wider [R, same rules file; found by this narrow review, not by a new audit]:** about 90 collections carry `allow read ... if isSignedIn()` with no school scope, including `users`, `staff`, `parents`, `transactions` (this one is scoped), `budget_items`, `payroll_settings`, `inventory`, `products`, `pos_transactions`, `school_shop_orders`, `hostel_*`, `gate_logs`, `vehicle_logs`, `direct_messages`, `forumThreads`, `auditLogs`, `dashboard_summaries`, `notification_queue` and the Junior/Senior learning content collections. Some are deliberately global (curriculum, public content); the personal-data and finance-bearing ones are not obviously so. **I did not classify each; that is the first task of the proposal.** Caveat: my scan assigns each rule to the nearest preceding `match` header, so nested matches could be mislabelled; the six collections I opened individually (`users`, `staff`, `parents`, `budget_items`, `payroll_settings`, `vendors`) are confirmed unscoped on read, and `transactions` is scoped [R].
**Not established [U]:** whether the rules currently deployed to the production Firebase project equal this file (rules deployment is separate from Vercel promotion); whether other rules or app checks mitigate (none seen).

## 3. Impact
* Confidentiality: cross-school disclosure of supplier identities, bank/contact details if stored on vendor documents, purchase values and, in the wider set, staff and parent profile data (personal data of minors' guardians). Any signed-in user, including a parent account, is a sufficient reader.
* Integrity: a staff member of one school can alter another school's vendors and purchase orders (fraud and corruption risk in procurement; vendor payment destination changes would be the high-value case).
* Likelihood: requires a valid account at any school on the platform (low barrier on a multi-school service). No evidence of exploitation was sought or found.

## 4. Recommended defensive remediation (proposal for owner approval; not started)
1. **Inventory first (read-only, 1 session):** classify every `if isSignedIn()` read: global-by-design, own-school, own-record. Output a table; no rules change.
2. **Rules patch for procurement (smallest change):** for `vendors`, `purchase_orders`, `vendor_bills`, `sponsors`, `suppliers`, `accountsReceivable` use the proven pattern: `read: readMySchool()`; `create: isFinanceRole() && newDocInMySchool()`; `update: isFinanceRole() && docInMySchool()` with `schoolId` immutable on update; `delete: isSuperAdmin() || (isAdmin() && existingDocInMySchool())`. Replace the school-less `isFinanceStaff()` write helper with a school-scoped one.
3. **Wider personal-data set (`users`, `staff`, `parents`):** only after step 1, because login and role lookups may rely on cross-school reads; replace with own-record plus same-school reads and move any legitimate lookup to a server route.
4. **Migration check:** confirm every existing document in these collections has `schoolId` (a read-only count by an owner-authorised script; documents lacking it would become unreadable).
5. **Verification:** emulator rules tests for each collection: same-school finance staff can read and write; other-school staff and parents are denied read and write; create with a foreign `schoolId` is denied; `schoolId` change on update is denied; the existing 1,270-test rules suite stays green; client queries still succeed.
6. **Rollout:** rules are deployed separately from Vercel, so deployment of rules needs its own owner approval and a rollback copy of the current rules; do not combine with unrelated work. Finance remains frozen except for genuine operational defects: **this is a security defect and would be an exception that needs the owner's explicit approval.**

## 5. Not done, by instruction
No production access, no emulator or rules edit, no register change beyond this proposal, no corrective development. Awaiting owner approval and a decision whether the wider set (item 3) is in the same assignment.
