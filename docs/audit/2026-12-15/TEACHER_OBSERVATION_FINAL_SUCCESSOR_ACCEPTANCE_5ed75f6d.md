# Teacher Observation — Final Successor Acceptance (Gemini candidate `5ed75f6d`)

- **Auditor:** Claude (Independent Auditor and Corrective Engineer)
- **Date:** 2026-12-15
- **Repository:** `jgambrah/Gam_Edu`
- **Audited SHA:** `5ed75f6d0cee2bd51d9b62ad6f1e5e7e62a3b22e` (`origin/feat/teacher-observation-final`). It is exactly one commit on top of Claude's corrective baseline `45baae2f`: 15 files, no Finance, Paystack, Smart School Bell or Student Enrichment files, and no change to either `firestore.rules` file.
- **Corrective successor:** branch `audit/teacher-observation-final-5ed75f6d` (SHA in the commit and hand-over note).
- **`fixed-version` at audit time:** `52dc16c9`, unchanged since the original baseline, so the successor merges with no intervening changes to preserve.
- **Data:** synthetic in-memory records only. No production data was accessed. Nothing was merged or deployed, and no rules, functions or Vercel changes were made.

## 1. Summary

Gemini implemented TOBS-14 to TOBS-20 substantially and in good educational shape. However, the highest-priority item (TOBS-17) introduced a **High privilege-escalation defect** (TOBS-22): every new supervision permission was read from data that the people being restricted can write themselves.

- A Head of Department, Principal or Deputy could self-grant school-wide access to all confidential observations, appraisal evidence, rubric management and Lesson Plan approval. They did this by editing their own `users` document; the existing rules allow every field except role and school.
- A teacher could choose the colleague who approves their own Lesson Plan through `assignedReviewerId`, or route it to a friendly department through `department`. Both are fields of the plan they write.
- Finance roles could designate Lesson Plan reviewers, because they write `schoolSettings`.
- Gemini's tests seeded these fields directly, so they could not detect the problem.

Four further defects were found and fixed:
- **Lost history (TOBS-24):** four simultaneous rating corrections all returned "success", but only one amendment survived.
- **Forced re-acknowledgement (TOBS-25):** teachers could save action progress only by re-acknowledging. That also silently cleared the re-acknowledgement request raised by a correction.
- **Misleading coverage (TOBS-23):** coverage could exceed 100%, counted self-reflections, and ignored the supervisor's scope. Lesson Plan statistics ignored the term filter.
- **Unusable scoped review (TOBS-26):** Heads of Department and Academic Coordinators cannot list other teachers' plans from Firestore, so the new scoped review could not be used from the UI.

No configuration interface existed: administrators would have had to edit Firestore documents. A minimal Director-only **Supervision Settings** tab and API were added.

## 2. Defect closure matrix (TOBS-01 to TOBS-29)

Statuses below are also recorded in `docs/CONSOLIDATED_DEFECT_REGISTER.csv`.

| ID | Sev. | Class | Status | Verification on the successor |
|---|---|---|---|---|
| TOBS-01 Report XSS | High | CLAUDE_FIX | **Closed** | Builder still escapes every value. The new logo URL is HTTPS-only. XSS-probe PDF shows payloads as text (sample 6). Acceptance test passes. |
| TOBS-02 Lesson-plan self-approval (rules) | High | CLAUDE_FIX | **Closed (not deployed)** | Emulator suite executed green in CI on the exact SHA `5ed75f6d` (run 49518111847). |
| TOBS-03 Review state machine | High | CLAUDE_FIX | **Closed** | Acceptance tests pass. Self-review is still refused for every reviewer type. |
| TOBS-04 Firestore-incompatible writes | High | CLAUDE_FIX | **Closed** | Strict mocks (they reject `undefined`) pass on every new action. |
| TOBS-05 Close bypassed release | High | CLAUDE_FIX | **Closed** | Test passes. |
| TOBS-06 Rounding | Medium | CLAUDE_FIX | **Closed** | 100% agreement with the oracle (§5). |
| TOBS-07 Rating/input sanitisation | Medium | CLAUDE_FIX | **Closed** | `correct_rating` re-sanitises through `sanitizeDomainRatings`. |
| TOBS-08 Rubric identity | Medium | CLAUDE_FIX | **Closed** | Version bumped to `nts-default-*/2.0`; historical snapshots untouched. |
| TOBS-09 Teacher/school validation | Medium | CLAUDE_FIX | **Closed** | Department now comes from the trusted source. |
| TOBS-10 Acknowledgement history | Medium | CLAUDE_FIX | **Closed** | Progress updates no longer add false acknowledgements (TOBS-25). |
| TOBS-11 Lesson-plan metric | Medium | CLAUDE_FIX | **Closed** | Unchanged. |
| TOBS-12 NTS references | Medium | CLAUDE_FIX | **Closed** | All four presets use the verified mapping; 2d is added correctly for Early Years and Primary. |
| TOBS-13 Body limits | Low | CLAUDE_FIX | **Closed** | New APIs are bounded too (32 KB / 64 KB / 16 KB). |
| TOBS-14 Differentiated rubrics | Medium | GEMINI_BUILD | **Closed** | §4 |
| TOBS-15 Oversight dashboard | Medium | GEMINI_BUILD | **Closed** after TOBS-23 fix | §6 |
| TOBS-16 Operational workflow | Medium | GEMINI_BUILD | **Closed** after TOBS-25 fix | §6 |
| TOBS-17 Roles and assignments | High | OWNER_DECISION | **Closed** after TOBS-22 / TOBS-26 fixes | §3 |
| TOBS-18 Accessibility | Low | GEMINI_BUILD | **Fixed, pending UAT** | 44 px rating targets, `aria-pressed`, group labels and associated labels confirmed in source; screen-reader and device check is owner UAT. |
| TOBS-19 Reports | Low | GEMINI_BUILD | **Closed** | §8 |
| TOBS-20 Rating corrections | Medium | OWNER_DECISION | **Closed** after TOBS-24 fix | §6 |
| TOBS-21 Mandatory verification | — | VERIFICATION_REQUIRED | **Open** | §7, §9 |
| **TOBS-22** Self-grantable authorisation | **High** | CLAUDE_FIX | **Fixed** | 5 of 5 escalation tests fail on `5ed75f6d` and pass on the successor. |
| **TOBS-23** Dashboard denominators and filters | Medium | CLAUDE_FIX | **Fixed** | Source; coverage now uses the caller's eligible population. |
| **TOBS-24** Concurrent writes lose history | Medium | CLAUDE_FIX | **Fixed** | Race test fails on `5ed75f6d` (4 × 200, 1 amendment kept) and passes on the successor (1 × 200, 3 × 409). |
| **TOBS-25** Progress forced re-acknowledgement | Medium | CLAUDE_FIX | **Fixed** | Fails on `5ed75f6d`, passes on the successor. |
| **TOBS-26** Scoped review queue unusable | Medium | CLAUDE_FIX | **Fixed** | Queue test passes. |
| **TOBS-27** Pre-existing `users` rule lets any admin-type role change roles | **High (pre-existing)** | JOINT_REVIEW | **Open** | On `fixed-version` `52dc16c9`; core rules, outside this scope (§3). |
| **TOBS-28** Lesson plans and appraisals: direct rule scope | Low | OWNER_DECISION | **Open** | §3 |
| **TOBS-29** Acknowledgement history not printed; management can edit progress text | Low | GEMINI_BUILD | **Open** | Optional polish. |

## 3. Security and role-permission verdict

**Corrective design (TOBS-22).** Supervision authority now lives **only** in a server-only collection, `observationSupervisionAssignments`, with document id `{schoolId}__{uid}`.
- No Firestore rule matches it and there is no top-level wildcard, so clients are denied by default.
- Emulator tests assert that every role is denied read, list, create and update.
- It changes only through `/api/observations/supervision`, available to Director, Administrator and Admin of the same school. That route:
  - validates the staff member and every assigned teacher against the school;
  - refuses school-wide elevation for roles that cannot hold it;
  - never assigns anyone to supervise themselves;
  - writes an audit log entry with before and after values.

**Fields now ignored:**
- every authorisation field on the `users` document;
- `department`, `lessonPlanReviewer` and similar fields on `users`;
- `lesson-plans.assignedReviewerId` and `lesson-plans.department`;
- `schoolSettings.independentLessonPlanReviewerUids`;
- the department copied onto the observation (informational only).

**Practical configuration.** The Director uses **Classroom Observations → Supervision Settings** to set, per staff member:
- academic department;
- school-wide supervision (Principal, Head, Deputy and Academic Coordinator titles only);
- assigned teachers (checkbox list);
- assigned departments;
- independent Lesson Plan reviewer.

No Firestore editing is needed. This extends the existing observations page; it is not a separate HR permissions platform.

| Requirement | Verdict | Evidence |
|---|---|---|
| Directors keep school-wide oversight | Pass | `tobs-final`, `audit-final` tests |
| Principals and Heads get only authorised scope | Pass | Users-document flag ignored; Director elevation works |
| HoD and Coordinator restricted to assigned teachers and departments | Pass | Escalation test; queue test |
| Assigned observers cannot open unrelated records | Pass | `canViewObservation` uses the trusted department only |
| Teachers cannot approve their own plans; reviewers never self-review | Pass | Tests |
| Non-teaching staff keep their own appraisals; no observation access | Pass | Unchanged `performanceReviews` rules; emulator suite |
| Parents, students and unrelated users denied | Pass | Tests (403); emulator suite |
| Cross-school isolation | Pass | Another school's Director sees none of school A's records and cannot configure school A staff |
| Supervisors cannot release, correct or close records about themselves | Pass (new) | `canManageObservation`; self-observation creation refused |
| Authorisation fields not writable by unauthorised users | **Pass on the successor** (Fail on `5ed75f6d`) | Emulator test documents that a teacher **can** write those fields on `users`, which is why they are no longer read |

**Fails closed.** After deployment, Principals, Heads, Deputies, Coordinators and Heads of Department see only their own records until the Director configures them. Heads of Department need their department set. That is the safe default, and it is in the UAT script.

**Residual risks outside this scope (not changed):**
- **TOBS-27 (High, pre-existing on `fixed-version`).** The `users` rule lets any admin-type role rewrite any `users` document in the school, including their own role. Those roles are Registrar, Admissions, Principal, Deputy Head and Vice Principal, so any of them can make themselves Director, which also defeats this feature's Director-only configuration. It is in core school-management rules and needs a JOINT_REVIEW / owner decision.
- **TOBS-28.** Principals and Deputies can still read all school lesson plans directly through Firestore, regardless of supervision scope. Appraisals, including their frozen evidence references, remain editable by any admin-type role of the school.

**Verdict: technically acceptable on the successor**, conditional on the owner accepting or scheduling TOBS-27 / TOBS-28. Rejected on `5ed75f6d` as submitted (TOBS-22).

## 4. Educational rubric verdict (TOBS-14)

The executable rubrics were inspected for all five formal presets and the walkthrough. Each totals 100%, with valid weights and anchors.
- **Early Years:** play stations, guided play, songs and stories, foundational literacy and numeracy, and oral language using a Ghanaian or familiar language (NTS 2d). It also covers observational assessment, safeguarding, concrete and locally made TLMs, and an explicit "never penalise absence of screens" note.
- **Primary:** literacy and numeracy foundations, with judicious Ghanaian-language bridging (2d).
- **JHS:** disciplinary accuracy and inquiry methods.
- **SHS:** disciplinary mastery, independent inquiry, intellectual ownership, and laboratories with ICT non-penalisation.
- **All presets:** critical thinking, creativity and problem-solving have their own domain. Resource fairness is protected by N/A with a required reason.

NTS citations match the mapping verified in the original audit against the official NTC Guidelines (pp. 12–15).
- **Historical preservation:** same rubric ids, version bumped to `/2.0`, and old observations keep their snapshots.
- **Alignment document:** `docs/OBSERVATION_NTS_ALIGNMENT_AND_DEPLOYMENT.md` matches the executable rubrics row for row and states that weights are school-specific proposals, not NTS requirements. Its role section is updated to describe the trusted configuration source.
- **Note:** weights are identical across levels. That is an acceptable school-proposal choice, not an NTS requirement.

**Verdict: Pass.** Owner or educational-lead sign-off on indicator wording is recommended. No quality score is awarded.

## 5. Mathematical oracle results

The independent exact-rational (BigInt) oracle, written from the specification:

| Suite | Cases | Agreement |
|---|---:|---|
| Original oracle (`audit-scoring-oracle.test.ts`): exhaustive, random custom rubrics, boundaries | 640 + 6,000 + boundaries | 100% |
| New: four level rubrics (Early Years, Primary, JHS, SHS), random ratings including N/O, N/A and unanswered | 8,000 | 100% (score, coverage, release gate) |
| New: successive released-rating corrections (6 per preset, random, including coverage-breaking attempts) | 24 | 100%: each amendment's from/to equals the oracle; coverage-breaking corrections refused with no version change |
| Hand check, PDF sample 5 | 3 | 78.8% → 83.5% → 80.0% (6700/85, 7100/85, 6800/85); coverage 89.5% (85/95) |

**Verdict: 100% agreement.**

## 6. Workflow and historical integrity verdict

| Item | Verdict |
|---|---|
| Management action and follow-up updates (`update_actions`) | Pass. Audit-logged; status recomputed. |
| Teacher progress updates | **Fixed (TOBS-25).** `teacher_action_progress` leaves acknowledgement fields, history and the re-acknowledgement flag untouched. A separate "Save Action Progress Only" button was added. |
| Follow-up outcome recording; closure | Pass. Closing remains possible only after release. |
| Historical Lesson Plan snapshot viewer | Pass. Frozen snapshot is shown on the report tab. |
| Teacher access to released ratings and evidence | Pass. Drafts are never shown. |
| Period-specific appraisal evidence; frozen references | Pass. References are value copies (id, version, rubric version, score), so later amendments do not change a finalised appraisal. Appraisals remain admin-editable (TOBS-28). |
| Rating corrections (TOBS-20) | Pass after the TOBS-24 fix. Management in scope only, never on one's own record. Reason required, originals preserved per amendment, version chain intact, coverage gate enforced, re-acknowledgement flagged, history visible to the teacher and in the PDF. |
| Concurrent or duplicate submissions | **Fixed (TOBS-24).** Every PATCH commits in a transaction only if `version` and `updatedAt` are unchanged; the loser gets 409. Race tests use a forced read barrier. |
| Dashboard (TOBS-15) | Pass after the TOBS-23 fix. Coverage = eligible teachers with a released supervisory observation in the period, over the caller's eligible population. Lesson Plan counts use the same period and population; legacy plans count only under "All". Development priorities exclude self and peer ratings. |

## 7. Emulator and CI results

| Item | Result |
|---|---|
| GitHub Actions on `5ed75f6d` | 1 run: **Security rules tests** (#49518111847, `workflow_dispatch`, 2026-12-15 10:24Z), **success**. Steps passed: `npm test`, `npm run test:rules` (all `tests/rules/**` under the Firestore emulator, including the 19 teacher-observation tests unchanged since `45baae2f`), and the rules-copy identity check. Per-test counts were not opened (log download needs authentication). |
| Foundation verification on `5ed75f6d` | **Not run.** It triggers only on `fixed-version`, a PR or a manual dispatch. |
| Successor branch CI | **Not run.** `gh` is not available and Java is not installed locally (JDK installation not approved). The successor adds 5 deny assertions and 1 documenting test to the rules suite; they need a dispatch of *Security rules tests* and *Foundation verification* on the successor branch. |
| Observation suites (local) | Successor: 60/60 (Gemini 46 + 14 new). On `5ed75f6d`, 8 of the 10 applicable new tests fail. |
| Full repository (local) | 4,499 / 4,499 passed. Exit 1 only from two vitest-worker `onTaskUpdate` RPC timeouts, which the baseline shows identically. Gemini's 4,485 is confirmed (4,477 + 8). |
| TypeScript ratchet | **No new errors.** Local `tsc --noEmit` error sets are identical: `5ed75f6d` 406 = successor 406 = `45baae2f` 406. Local is higher than CI's 351 because of the shared `node_modules`. Gemini's "zero new errors" is confirmed. |
| Production build | `next build` exit 0; **186/186** pages (Gemini's 185 confirmed, plus the new `/api/observations/supervision` route). |

## 8. Browser and PDF evidence

**PDFs** (synthetic, in `docs/audit/2026-12-15/teacher-observation-evidence/`, printed with headless Chrome 158 with `--no-pdf-header-footer`):
- **Sample 5 (formal SHS, corrected twice, two pages).** Shows "Page 1 of 2" and "Page 2 of 2" rendered by the report's own `@page` margin boxes. The browser footer was disabled, so the numbering is real. Page size is A4 (MediaBox 595 × 842 pt), and tables break across the page correctly. It contains:
  - school name, academic period, rubric version, record version, coverage;
  - delivery evidence, NTS references and the N/A reason;
  - actions with progress and follow-up outcomes;
  - the teacher response and re-acknowledgement notice;
  - both rating corrections with from/to scores.
- **Sample 6 (XSS probe).** Script and `onerror` payloads in every field print as literal text. A `javascript:` logo is dropped.
- **Sample 7 (appraisal).** School name, academic period and the frozen evidence table (date, record version, rubric version, score); 1 page.
- **Logo.** An unreachable HTTPS logo shows the "School Crest" alt text. Real logo rendering needs the school's hosted crest (UAT).

**Authenticated desktop, tablet and mobile testing:** not performed. There is no synthetic test school, test Firebase project or signed-in environment available to the auditor. **Browser acceptance is outstanding.**

## 9. Owner UAT script (synthetic test school, preview deployment)

1. **Set up staff.** Create in a test school: a Director; a Principal; a Head of Department (Science); teachers T1 (Science), T2 (Mathematics) and T3; an Accountant; a parent.
2. **Configure supervision.** As Director, open **Classroom Observations → Supervision Settings**.
   - Set departments: HoD = Science, T1 = Science, T2 = Mathematics.
   - Mark T3 as an independent Lesson Plan reviewer.
   - Leave the Principal un-elevated.
3. **Check Head of Department scope.** As HoD:
   - The dashboard shows only T1, with Eligible Teachers = 1.
   - Creating an observation of T2 is refused.
   - The Lesson Planning page lists T1's plans and the HoD's own.
4. **Check Principal scope.** As Principal, no teacher's observations are visible. As Director, switch on school-wide supervision for the Principal, then re-check that everything is visible.
5. **Run an observation.** As Director, observe T1 on a phone (portrait):
   - Rating buttons are easy to tap.
   - Release is blocked below 60% coverage.
   - Release at full coverage.
6. **Teacher response and correction.** As T1:
   - See ratings and evidence.
   - Acknowledge with a comment.
   - Then use **Save Action Progress Only** and confirm it does not ask to re-acknowledge.
   - As Director, correct one rating with a reason.
   - As T1, see the amendment and the re-acknowledgement notice. Acknowledge again.
7. **Concurrent correction.** Two browser tabs as Director correct ratings at the same moment. One succeeds; the other asks to reload.
8. **Lesson Plan review.** T2 submits a plan. T3 (reviewer) approves it. T3 cannot approve T3's own plan.
9. **Print.** Print an observation (two pages) and an appraisal. Check:
   - crest, page numbers, period;
   - corrections and frozen evidence;
   - the browser's own header and footer are off.
10. **Access denial.** As the Accountant and the parent, the observation pages and APIs are refused. As the Accountant, their own appraisal still opens.
11. **Devices.** Repeat steps 5 and 6 on a tablet. Run a keyboard-only pass of the rating form. Check focus rings and that labels are read aloud.

## 10. Coordinated deployment and rollback plan (owner approval required at each step)

1. **CI.** Dispatch *Security rules tests* and *Foundation verification* on the successor branch; both must be green.
2. **Merge and preview.** Merge the successor into `fixed-version` with no force. It is a fast-forward of `52dc16c9` → … → successor. Run owner UAT (§9) on the Vercel preview.
3. **Promote the app manually** in Vercel.
4. **Deploy `firestore.rules`.** This deploys the lesson-plan hardening from `45baae2f`; the successor adds no rule change, only tests. Both copies must be identical.
5. **Configure supervision.** The Director configures Supervision Settings straight away. Until then, scoped roles fail closed.

No indexes or migrations are needed: all new queries are single-field `schoolId` equality, and the new collection is created on first save.

**Rollback:** promote the previous Vercel build. The `observationSupervisionAssignments` collection is inert for the old app. Roll back rules only together with the app.

## 11. Final acceptance recommendation

| Level | Status |
|---|---|
| **Candidate `5ed75f6d` as submitted** | **Not accepted.** One High (TOBS-22) and four Medium (TOBS-23 to TOBS-26) defects. |
| **Technical acceptance: corrective successor** | **Accepted, conditional on** green CI on the successor SHA (rules and foundation) and no new TypeScript errors. |
| **Owner preview readiness** | **Ready** once CI is green: deploy to preview and run §9. |
| **Production readiness** | **Not yet.** Needs passed owner UAT (browser, devices, print), owner rules deployment, Director supervision configuration, and an owner decision on TOBS-27 (pre-existing core role-escalation rule) and TOBS-28. |

Once those are complete, the Teacher Observation workstream can be closed and Student Enrichment Phase II resumed from its latest verified checkpoint. The auditor has not started Phase II.
