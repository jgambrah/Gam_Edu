# Final closeout acceptance: TOBS-27 core role security and Teacher Observation TOBS-28/29

Independent auditor: Claude. Date: 2026-12-15. Synthetic data only. No merge, no deployment, no production records.
`fixed-version` was `52dc16c9eba909ddf68f964ad518fc5eb9ee1673` when checked; it is the base of both workstreams.

## 1. Workstream A: exact SHA and verdict

| | SHA | Branch |
|---|---|---|
| Gemini candidate | `8a7c90c572580c1fb3b9f33a28e85e57d9528e6a` | `fix/core-role-security-tobs27` |
| **Claude successor** | **`b06986bc`** (full SHA in hand-over) | `audit/core-role-security-8a7c90c5` |

**Candidate: not accepted as submitted.** The rules change and `/api/staff/role` are sound, and the role matrix in §7 holds. But two staff-administration actions outside the role API still let a delegated Administrator take over Director authority (TOBS-30, High). The last-Director safeguard could also be defeated by concurrent deactivations (TOBS-31, Medium).

**Successor: technically accepted, pending CI on its SHA.** It changes 5 source files plus 1 test file, with no rules change.

## 2. Workstream B: exact SHA and verdict

| | SHA | Branch |
|---|---|---|
| Gemini candidate | `21202af0990ec4345731e13c2e429fe964516be1` | `feat/teacher-observation-closeout` |
| **Claude successor** | see hand-over (top of branch) | `audit/teacher-observation-closeout-21202af0` |

Gemini's `03eb37c5` is the same patch as `8a7c90c5`; only the base-file index lines differ.

The successor is built as follows: `21202af0`, then the TOBS-32/33 fixes (`fd8a0476`), then Workstream A's fix cherry-picked (`3bb162e4`), then this report.

**Candidate: not accepted as submitted.**
- The appraisal amendment API had no usable screen.
- After an amendment, employees could not re-acknowledge from the screen.
- Management could forge teacher-authored progress.
- Teacher saves relabelled management text as the teacher's own.

**Successor: technically accepted, pending CI on its SHA and owner UAT.**

## 3. Closure evidence

| ID | Finding | Evidence |
|---|---|---|
| TOBS-27 | Closed by `8a7c90c5` together with TOBS-30/31 | Rules block direct `role/roles/schoolId/isSuperAdmin/permissions/isActive` writes; the emulator suite passed in CI on `8a7c90c5`; §7 matrix |
| TOBS-28 | Closed | Rules restrict lesson-plan and appraisal management to Director/Owner/Administrator, and frozen fields are rule-protected. Teachers keep their own plans; scoped supervisors use `/api/lesson-plans/review` (TOBS-26). The only school-wide client readers left are the Director and Administrator dashboards (checked in source). Amendments are versioned and transactional, with reason and snapshot. |
| TOBS-29 | Closed with TOBS-32 | Separate teacher and management notes, each with a server-set author and time; prior acknowledgements printed (PDF 8) |
| TOBS-30 (new, High) | Fixed in A and B successors | `audit-core-role-acceptance.test.ts`: 6 of 11 tests fail on `8a7c90c5` |
| TOBS-31 (new, Medium) | Fixed | Two Directors removing each other at the same moment: both succeeded on the candidate; exactly one succeeds now |
| TOBS-32 (new, Medium) | Fixed | `audit-closeout-acceptance.test.ts`: all 6 fail on `21202af0` |
| TOBS-33 (new, Medium) | Fixed | Same file; PDF 9 |

**Session effect.**
- A role change revokes refresh tokens, and deactivation disables sign-in and revokes tokens.
- Server APIs and the default rules read the role from documents, so a change applies immediately.
- **If** `NEXT_PUBLIC_ENABLE_CUSTOM_CLAIMS=true` in production, rules prefer the token's role claim. A demoted user's current ID token could then keep the old role in rules for up to 1 hour. Owner to confirm the setting (UAT item U5).

## 4. TOBS-01..26 preserved

- My earlier acceptance suites (`audit-acceptance`, `audit-final-acceptance`, `observations-security`, `tobs-final`) pass unchanged on the B successor.
- The 19 earlier teacher-observation emulator tests are unchanged except Gemini's 3 added deny assertions.
- The rubric design was not reopened.

## 5. Defect register

`docs/CONSOLIDATED_DEFECT_REGISTER.csv`:
- TOBS-27..29 updated; TOBS-30..33 added.
- Status `FIXED_PENDING_CI`: closure becomes final when CI passes on the successor SHAs.

## 6. Emulator and CI evidence (exact SHAs)

| SHA | Workflow | Result |
|---|---|---|
| `8a7c90c5` (Gemini A) | Foundation verification 49529195060 (dispatch) | **success**: verify, rules, e2e-python-sandbox, e2e-physics-workbench jobs; oracle and TS ratchet steps green |
| `8a7c90c5` | Security rules tests 49529290833 (dispatch) | **success**: unit tests, emulator rules tests, rules-mirror check |
| `21202af0` (Gemini B) | none | **no run**. Gemini's emulator results for B are unverified. |
| A and B successors | none yet | Owner must dispatch both workflows on both branches |

**Local only (not CI):**
- **Tests:** Firestore emulator not run locally (no Java, by instruction). Full vitest: A successor 4,456/4,456; B successor 4,525/4,525. A exits 1 only because of 2 vitest worker `onTaskUpdate` RPC timeouts, as at baseline.
- **TypeScript:** A successor 406 errors = `8a7c90c5` 406, and B successor 406 = `21202af0` 406; identical error sets, so no new errors. Two errors my first B draft introduced were caught and fixed before commit.
- **Build:** `next build` on the B successor: 188/188 pages (Gemini's figure confirmed).
- **Targeted tests:** observation, role and audit suites pass on B, 210/210 across 23 files. Gemini's 63/63 (A) and 126/126 (B) include emulator suites that I could not run locally, so those exact totals are not independently reproduced.
- **Rules mirrors:** `firestore.rules` and `src/firestore.rules` are identical on both successors, and the successors do not change the candidates' rules.

## 7. Role-management permission matrix (`/api/staff/role`, existing accounts, same school unless stated)

`Y` = allowed (200); `n` = refused (403). Tested end to end in `audit-core-role-acceptance.test.ts`.

| Caller | Teacher→HoD | →Principal | →Accountant | →Administrator | →Director | →Owner | →super_admin | Administrator→Teacher | Director→Teacher |
|---|---|---|---|---|---|---|---|---|---|
| Director | Y | Y | Y | Y | Y | Y | n | Y | Y (blocked if last) |
| Owner | Y | Y | Y | Y | Y | Y | n | Y | Y (blocked if last) |
| Administrator | Y | Y | Y | n | n | n | n | n | n |
| Principal, Deputy Head, Registrar, Admissions, Accountant, HoD, Teacher | n | n | n | n | n | n | n | n | n |
| Director of another school | n | n | n | n | n | n | n | n | n |

**Also enforced:**
- Self role change: n for everyone.
- Platform administrator accounts: n.
- Password reset, and viewing a temporary password, follow the same rows as deactivation: Administrators never act on Director, Owner or Administrator accounts.
- Every change writes officer, officer role, previous role, new role, reason and server time.
- `users` and `staff` are updated in one transaction.

## 8. Operational compatibility

| Area | Result |
|---|---|
| Staff onboarding | Still Director/Administrator only, as at baseline; Administrators can no longer create Director, Owner or Administrator accounts. |
| Staff profile edits | Phone, name and public-profile edits by Director/Administrator still allowed by rules; role change goes through the API with a reason. |
| Self-service profile | Phone edits and password-change flag edits still pass the rules. |
| Login sync writes in `role-context` | These only re-write unchanged role/school values, so the rules allow them. |
| School registration, admissions and student/parent accounts | Use `createNewUser`, which accepts the same callers as before, so these flows are unchanged. |
| Parent access | No change to parent rules. |
| Registrar, Admissions, Principal, Deputy | Lose only direct editing of other staff and user records and role assignment. The Staff Management page was already Director/Administrator-only in navigation. |
| Principal, Deputy (B) | Lose direct school-wide reads of lesson plans and appraisals; scoped review queues stay available through the API. |
| Finance, Paystack, Smart School Bell | No files changed in either workstream; finance rules untouched. |

**Not verified:** Gemini's "57 Finance/Paystack/Bell compatibility tests" could not be confirmed as a separate figure; the full local suite covers those modules.

## 9. Oracle

- 100% agreement: the 8,000 four-preset exact-rational cases plus the successive-correction chains pass on the B successor.
- PDF 8's correction (80% → 82% after one domain 4 → 5) matches a hand calculation.

## 10. PDF and browser evidence

| PDF | Content |
|---|---|
| `8-observation-progress-provenance.pdf` | A4, "Page 1 of 2"/"Page 2 of 2". Teacher progress and management notes shown separately with names and dates. Prior acknowledgement v1 listed. Rating correction listed with reason. Injected `<script>` printed as text. Academic period shown. |
| `9-appraisal-amended-reack.pdf` | A4, "Page 1 of 1". Three amendments with officer, previous rating and reason. Status shows the re-acknowledgement request. |

Authenticated browser testing was **not** performed (no test Firebase project). That remains an owner UAT requirement and is not reported as passed.

## 11. Remaining owner UAT

U1. Signed in as a Director, change a teacher's role, entering a reason. Confirm the audit log entry and that the teacher is signed out.

U2. Signed in as an Administrator, confirm all three are refused:
- granting Director;
- resetting a Director's password;
- viewing a Director's login details.

U3. Signed in as a Registrar, Principal or Deputy, confirm normal duties work. Signed in as a Principal, confirm lesson-plan review works through the queue.

U4. Amend an appraisal, then as the employee re-acknowledge it. Print both reports.

U5. Confirm whether custom claims are enabled in production (see §3).

U6. Test the observation teacher and management progress panels on phone and tablet.

## 12. Deployment and rollback

1. Confirm `fixed-version` is still `52dc16c9`, or rebase and re-run CI.
2. Merge Workstream A, or the integrated B branch, which contains A.
3. Promote the app manually in Vercel, then verify on `gam-it-service.app`.
4. Deploy `firestore.rules` **immediately after**: the TOBS-27 weakness stays live until the rules are deployed.

The app-first order is safe because every new path uses the Admin SDK and works under the old rules. No Cloud Functions change is needed.

**Rollback:**
- Roll back the **application only**. Do **not** restore the `52dc16c9` rules, because that brings back TOBS-27.
- With new rules and an old app, the old Staff Management edit (which writes `role` from the browser) fails as a whole. Until the app is re-promoted, restrict operations: no staff role or profile edits. Everything else keeps working.
- A rules-only rollback is not recommended. If one is forced, restrict Administrator, Registrar and Principal accounts until the rules are restored.

## 13. Workstream A release recommendation

Workstream A can be released independently once both workflows pass on `audit/core-role-security-8a7c90c5` and the owner completes U1, U2, U3 and U5. Release the successor, not `8a7c90c5`.

## 14. Final integrated recommendation

| Readiness | Status |
|---|---|
| Technical | Accepted for both successors, subject to green CI on their exact SHAs. With that, no Critical/High defects remain known and no tenant-isolation failure was found. Histories are complete, and no new TypeScript errors were added. |
| Owner preview | Ready after CI. |
| Production | Not ready until owner UAT (§11), manual promotion and the rules deployment in §12. |

On those conditions the Teacher Observation workstream can be closed. Student Enrichment Phase II was not started.
