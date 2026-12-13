# Term Bill academic periods — read-only clarification

**Candidate:** `origin/fixed-version` = `df21e30163ff456fc54182d1e439c2f403807c58`, re-fetched 2026-12-13 (unchanged since the successor audit).
**Method:**
- read-only source inspection;
- 13 synthetic tests run against the real period and Term Bill functions (`evidence/ws-term-bill-periods.test.ts.txt`, **13/13 pass, EXEC**).

No code was changed, no school data was read, and nothing was written.

**Verdict: PASS. No code change is required and no UAT-05 is raised.** Two limitations are recorded in §5 for the owner's information. They are not defects against the stated criteria.

---

## 1. The owner's five questions

1. **Are the buttons hardcoded?** No. Each Term Bill screen always offers exactly two buttons:
   - the school's **current term**, as set in Admin → School Profile;
   - the **term after it**.

   You currently see First Term and Second Term 2026/2027 because the profile says First Term 2026/2027. Only the three term *names* (First, Second, Third Term) are fixed in code; the year and the active term come from each school's own settings.
2. **Are they derived from the school's calendar or settings?** Yes. They come from the School Profile fields: academic year, current term, term start and end dates, and re-opening date. They do not depend on fee schedules or on which bills exist.
3. **Will Third Term 2026/2027 become available automatically?** Yes. When the school sets Second Term as current, the buttons become Second Term and Third Term. A Third Term bill can also be prepared in advance while Second Term is current. No developer action is needed.
4. **What happens at 2027/2028?** When the profile is set to Third Term 2026/2027, the second button is already First Term 2027/2028. Once the profile is changed to 2027/2028 First Term, that becomes the default.
   - Existing 2026/2027 bills keep their own stamped periods.
   - Their unpaid balances appear on the new bill as "previous balance".
5. **Will historical years and terms stay accessible?** The *records* stay accessible: each bill keeps its period stamp, the Statement can be generated for any date range, and every earlier unpaid balance is itemised on later Term Bills.
   - **One limitation:** after the school moves to the next term, the Term Bill screen no longer offers the *previous* term as a period to re-issue. A copy of, say, the First Term bill can no longer be produced from that screen once Second Term is current; the Statement is the historical document. See §5.

---

## 2. Where it is decided (file:line at `df21e301`)

| What | Where |
|---|---|
| Single-student Term Bill buttons | `src/components/dashboard/finance/TermBillDialog.tsx:237-244` render `[choice.current, choice.next]`; labels are `{t.term} {t.academicYear}` (line 241) |
| Bulk Term Bill buttons | `src/components/dashboard/finance/BulkTermBillDialog.tsx:208-215` (same two options) |
| Source of the period list | `billingTermChoice(profile, today)`, `src/components/finance/BillForTermPicker.tsx:24-34`: current from `currentTermFromProfile`, next from `nextTermStamp` |
| Profile document (single) | `TermBillDialog.tsx:84-87`: `schoolSettings/{schoolId}` |
| Profile document (bulk) | `BulkTermBillDialog.tsx:62-72`: `schoolSettings/{schoolId}` merged with `schools/{schoolId}` (`termBillProfile`, `src/lib/term-bill-presentation.ts:33-40`) |
| Profile fields read | `functions/src/term-utils.ts:97-102` (`academicYear`/`activeAcademicYear`, `term`/`currentTerm`/`activeTerm`, fallback `currentTermId`) |
| Where the school sets them | `src/app/dashboard/admin/school-profile/page.tsx:370-377, 407-416`: writes the same values to both `schools/{id}` and `schoolSettings/{id}` |
| Next-term rule (Third → First of next year) | `functions/src/term-utils.ts:105-110` |
| Default selection | `TermBillDialog.tsx:143-146`, `BulkTermBillDialog.tsx:78`: the current term, or the next term once `termEndDate` has passed (`defaultBillingTerm`, `term-utils.ts:217-229`) |
| Hardcoded labels | `term-utils.ts:26-30` (`First Term`/`Second Term`/`Third Term`); year spellings normalised at `term-utils.ts:33-45`; term spellings at `term-utils.ts:48-60` |
| No profile set | dialogs show "Set the current academic year and term in School Profile…" (`TermBillDialog.tsx:254`, `BulkTermBillDialog.tsx:249`) |
| Previous / current / later placement | `termBillPlacement`, `src/lib/term-bill.ts:134-151`: by the record's own stamp; later terms excluded and counted in `reconciliation.excludedLaterTermBills` (`term-bill.ts:236-241`) |
| Closed periods | archived records are ignored (`term-bill.ts:135`); their balance is on the Arrears B/F record. Rollover keeps advance bills and carries older ones (`classifyRecordForRollover`, `term-utils.ts:184-209`) |
| School isolation | `termBillForStudent` keeps only records whose `schoolId` is the school's (`src/lib/term-bill-batch.ts:44-50`); bulk loads with `where('schoolId','==',schoolId)` (`BulkTermBillDialog.tsx:37-45`); Firestore rules limit bill reads to the reader's own school |
| Read-only | no `setDoc`/`addDoc`/`updateDoc`/`writeBatch`/`runTransaction`/`deleteDoc` in `TermBillDialog.tsx`, `BulkTermBillDialog.tsx`, `term-bill.ts`, `term-bill-batch.ts`, `term-bill-pdf.ts` or `term-bill-presentation.ts` (SRC; the only `fetch` loads the logo image) |

**Relationship to fee schedules and bills.**
- The Term Bill does not read fee schedules. It lists the student's existing bills, placed by each bill's own `termId`.
- Fee schedules affect a Term Bill only through the bills that billing posted from them, which carry their own period.
- Historical balances are recalculated each time from the bills' amounts.

---

## 3. Acceptance criteria results

| Criterion | Result | Evidence |
|---|---|---|
| A. First and Second Term 2026/2027 selectable | PASS (profile = First Term) | EXEC |
| A. Third Term selectable when configured | PASS (profile = Second Term → Second, Third) | EXEC |
| A. Current active term is the default | PASS | EXEC |
| A. Upcoming term selectable before it starts (advance billing) | PASS (always the second button; it becomes the default after `termEndDate`) | EXEC |
| B. 2027/2028 available when configured; First Term 2027/2028 default | PASS (accepts the `2027 / 2028`, `Term 1` spellings) | EXEC |
| B. No developer intervention | PASS (School Profile only) | SRC + EXEC |
| B. 2026/2027 bills keep their periods | PASS (stamps unchanged; placed as previous on 2027/2028 bills) | EXEC |
| B. Historical years accessible | PASS for records, statements and itemised previous balances. Re-issue of a past term's Term Bill not offered (§5) | EXEC + SRC |
| C. School-specific; no interference | PASS (each school's own profile document; other school's records excluded) | EXEC + SRC |
| C. Alternative period structures | PASS for the supported structure (three terms per year). Other structures are not supported (§5) | EXEC |
| C. No cross-school access | PASS (school-scoped queries and rules) | SRC (+ CI-EXEC rules job) |
| D. Earlier balances carried into the selected period | PASS (Second Term bill: previous 100.00, current 500.00, net 600.00, difference 0.00) | EXEC |
| D. Future charges excluded from earlier bills | PASS (Third Term 600 and 2027/2028 700 excluded and listed as later, 1,300.00) | EXEC |
| D. Historical bills traceable | PASS (`includedRecordIds` lists the exact bills) | EXEC |
| D. Closed-period protections preserved | PASS (archived ignored; rollover keep/carry unchanged) | EXEC |
| D. Selecting or printing creates no records | PASS | SRC |

One related item is already open and is not repeated here: Pending Reversal bills are left out of the Term Bill (`term-bill.ts:131`). That is part of AUD-FIN-40 in the corrective handover.

---

## 4. Not verified
- I did not open the live UI or any real school's settings.
- The behaviour above follows from the profile values; I did not check what Sunnyside Academy actually has stored.

---

## 5. Limitations (owner information, not corrections)
1. **No past-term re-issue.** Only the current and next term are offered. To reprint an earlier term's bill exactly as issued, the school would need a period selector listing earlier terms that have records. That is a new feature; the current criteria do not require it. Raise it as UAT-05 only if the owner wants it.
2. **Three-term calendar only.** Term names and "next term" assume three terms a year. A two-semester school would be shown a non-existent Third Term as "next". No current school is known to need this.
3. **Observation.** The bulk dialog lets `schools/{id}` override `schoolSettings/{id}` for academic year and term, while the single dialog reads `schoolSettings` only. School Profile writes both with the same values, so they only differ if one of the two writes fails. No action is needed unless a school reports the two screens showing different terms.
