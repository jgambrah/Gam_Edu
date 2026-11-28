# Finding D-053 — `vendors` and `purchase_orders` are not tenant-isolated (OWNER_DECISION, deployment required)

**Severity: High (core school-management data, cross-tenant).** Found by reading `firestore.rules` during the Checkpoint 3 tenant-isolation review.
**Status: NOT changed.** Rules cannot be validated locally (no Java for the emulator, D-028) and a rules change affects every school the moment the owner deploys it, so this is a proposal, not an applied fix.

## Evidence (READ, firestore.rules, line numbers at `3504c444`)
```
match /vendors/{vendorId} {                       // ~1385
  allow read, list: if isSignedIn();              // any signed-in user of ANY school (even a parent) can read every school's suppliers
  allow write: if isFinanceStaff() || isAdmin();  // isFinanceStaff() = admin OR finance roles OR isStaff()  (line ~300)
}
match /purchase_orders/{id} {                     // ~1417
  allow read, list: if isSignedIn();
  allow write: if isFinanceStaff() || isAdmin();
}
```
* `isFinanceStaff()` includes `isStaff()`, so **any staff member (including a teacher or cook) of any school may create, edit or delete any school's suppliers and purchase orders**. The file's own comment on `isFinanceRole()` (line ~307) already says `isFinanceStaff()` is "too wide for cash, payroll and settings".
* Compare `accountsPayable` (line ~1395), which is already correct: `readMySchool()`, `isFinanceRole() && newDocInMySchool()`, `docInMySchool()`.
* Client queries already filter `where('schoolId','==',schoolId)` (`procurement/page.tsx`, `accounts/vendors/page.tsx`), so the app does not depend on the open rule for listing.
* Supplier documents hold supplier names, contacts and (depending on the form) payment details. Purchase orders hold amounts and delivery information.

## Proposed patch (same helpers already used by `accountsPayable`)
```
match /vendors/{vendorId} {
  allow read:   if readMySchool();
  allow create: if isFinanceRole() && newDocInMySchool();
  allow update: if isFinanceRole() && docInMySchool();
  allow delete: if isSuperAdmin() || (isAdmin() && existingDocInMySchool());
}
match /purchase_orders/{id} {
  allow read:   if readMySchool();
  allow create: if isFinanceRole() && newDocInMySchool();
  allow update: if isFinanceRole() && docInMySchool();
  allow delete: if isSuperAdmin() || (isAdmin() && existingDocInMySchool());
}
```

## Before deploying (owner/ChatGPT/Gemini review — `JOINT_REVIEW`)
1. **Data check:** every existing `vendors` and `purchase_orders` document must have a `schoolId`. Any document without one becomes unreadable/uneditable after the change. Run a read-only count of documents missing `schoolId`.
2. **Query check:** every client query on these collections must include `where('schoolId','==',schoolId)` (required for `list` under `readMySchool()`); `purchase_orders` queries have not been audited yet.
3. **Role check:** confirm the school wants teachers/cooks locked out of creating suppliers/POs (they can today). Kitchen/canteen flows that create purchase orders from a non-finance role would need `isFinanceRole()` widened deliberately.
4. **Emulator tests:** add cross-school read/write/delete denial tests to `tests/rules/` and let the CI `rules` job (Java 21) run them before deployment; do **not** deploy on a local run.
5. Deploy rules separately from application promotion, school by school if possible, with the previous rules file kept for instant rollback.

## Related, fixed in code (D-054)
Deleting a supplier is a hard delete (`deleteDoc(doc(firestore,'vendors',id))`). Purchase orders store a `vendorName` snapshot, but accounts-payable bills stored only `vendorId`, so every historical bill showed "Unknown Vendor" after its supplier was removed. New bills now store `vendorName` and both bill lists fall back to it (`src/lib/finance/vendor-display.ts`, 4 unit tests). Bills recorded before this change have no snapshot and still show "Unknown Vendor" if their supplier is deleted. A soft-delete (archived flag) would be the complete fix and is an `OWNER_DECISION` because it changes supplier list behaviour.
