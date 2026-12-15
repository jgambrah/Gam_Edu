# Independent Acceptance Audit — Integrated Classroom Observation, Lesson Planning and Teacher Appraisal

Auditor: Claude (Independent Auditor and Corrective Engineer). Date: 2026-12-15.
Audit branch: `audit/teacher-observation-8e751f58` (separate worktree; the user's checkout, `fixed-version`, the frozen Phase A candidate, the billing branch, UniERP and Student Enrichment files were not touched).
Scope: the owner's acceptance assignment, Checkpoints A–J. Synthetic data only; no production records were accessed. Nothing was merged, deployed or promoted.

## 1. Audited candidate
`8e751f58f6584920f34b5c12aa9d4c55844d6e88` on `origin/feat/integrated-teacher-observation` (fetched and confirmed).

## 2. Baseline and changed files
- Baseline `52dc16c9eba909ddf68f964ad518fc5eb9ee1673` is an ancestor of the candidate. The candidate is exactly 4 commits ahead (`38264f28`, `53cae644`, `7e8fe26d`, `8e751f58`).
- 22 files changed (+4,144 / −45). This matches ChatGPT's count.
- No file under Finance, Paystack, billing, Smart School Bell, UniERP or Student Enrichment (narrated-lessons, python-runner and the others) is changed. `src/lib/data.ts` changes only two navigation entries.

## 3. Defect register
All entries are also appended to `docs/CONSOLIDATED_DEFECT_REGISTER.csv` (IDs `TOBS-01`…`TOBS-21`).

| ID | Sev. | Class | Status | Defect | Evidence |
|---|---|---|---|---|---|
| TOBS-01 | **High** | CLAUDE_FIX | FIXED | **Stored XSS in the printable reports.** Both print functions wrote unescaped values into a same-origin popup. This includes the lesson topic, which a teacher controls through their own lesson plan and which is copied into the observation, plus names, action items and N/A reasons. Script would run in the Director's session, in the app origin. | Source (`observations/page.tsx` `handlePrintObservation`; `staff/performance/page.tsx` `handlePrintAppraisal`). The fix moves both templates into `src/lib/observations/report-html.ts`, where every value is escaped. Test: `audit-acceptance.test.ts` › Checkpoint I |
| TOBS-02 | **High** | CLAUDE_FIX | FIXED (rules **not deployed**) | **Teachers can self-approve lesson plans.** The `lesson-plans` rules let the plan's teacher write any field from the browser, including `reviewStatus:'approved'`, reviewer name and feedback, review timestamps and archived versions. They could also create a plan that is already "approved". The server review route could simply be bypassed. | Rules text. Fix: `teacherCreatesCleanLessonPlan` / `teacherLessonPlanUpdateIsClean` in both rules copies (identical), with 19 emulator test cases (11 policy tests + 8 per-role server-only tests) in `tests/rules/teacher-observation.rules.test.ts` |
| TOBS-03 | **High** | CLAUDE_FIX | FIXED | **The lesson-plan review route had no state machine.** A draft could be approved without being submitted. `submit` silently reset an approved plan to "submitted". A supervisor could approve their own plan. `submit` was allowed for any supervisor. The reviewed version was not kept: `resubmit` archived the *revised* text under the *old* version number. | `api/lesson-plans/review/route.ts`; acceptance tests (candidate fails 4/4) |
| TOBS-04 | **High** | CLAUDE_FIX | FIXED | **HTTP 500 in real Firestore.** Snapshots wrote `undefined` (`assessmentStrategy: x \|\| undefined`), and the Admin SDK is not set to ignore undefined values. **Resubmit failed for every plan created by the form** (empty optional fields). **Linking a lesson plan to an observation failed** in the same way, as did amending an approved legacy plan. Gemini's mock store accepted `undefined`, which hid this. | Acceptance tests use a store that rejects `undefined` as Firestore does: the full workflow and plan-linked creation now pass (both 500 on the candidate) |
| TOBS-05 | **High** | CLAUDE_FIX | FIXED | **Closing a draft bypassed release.** `close` was allowed on drafts and scheduled observations. `closed` counts as released, so an unreleased draft, which never passed the coverage gate, became visible to the teacher and counted as appraisal evidence. There was no audit log. | `[id]/route.ts`; test "a draft cannot be closed" |
| TOBS-06 | Medium | CLAUDE_FIX | FIXED | **Rounding was not consistently half-up.** Binary floating point stores an exact 63.75% (coverage 51/80) as 63.7499…, so it displayed as 63.7. The independent oracle found 1 disagreement in 6,000 random cases. | `roundHalfUp1` in `scoring.ts`; oracle test |
| TOBS-07 | Medium | CLAUDE_FIX | FIXED | **Ratings and evidence were not validated on the server.** Fractional ratings (4.9) were scored. Unknown and duplicate domain ids were stored, and duplicates were double-counted in appraisal domain averages. Evidence, action items and delivery evidence were unbounded objects of any shape. | `sanitizeDomainRatings`, `sanitizeActionItems`, `sanitizeDeliveryEvidence` |
| TOBS-08 | Medium | CLAUDE_FIX | FIXED | **Different rubrics were averaged together.** The mixed-rubric check compared version strings only. Two different custom rubrics are both `school-custom/1`, so their scores were averaged as one instrument. | Identity is now `rubricId@version`; domain averages are suppressed when rubrics are mixed |
| TOBS-09 | Medium | CLAUDE_FIX | FIXED | **Observation creation trusted the request.** It accepted any `teacherId` (another school's teacher or a non-teaching employee), a client-supplied teacher name, and another teacher's lesson plan. | `resolveTeacherInSchool`; tests |
| TOBS-10 | Medium | CLAUDE_FIX | FIXED | **Acknowledgement history was not preserved.** A duplicate appraisal acknowledgement overwrote the original timestamp and comments. An observation re-acknowledgement overwrote the first one, and the UI sent `''`, erasing earlier comments. A teacher response re-opened a closed observation. A teacher was told to "review the addendum below", but the addendum was only shown to management. | Appraisal: 409 on a duplicate, plus `acknowledgementHistory`. Observation: `acknowledgementHistory`, closed stays closed, UI sends the saved text, teacher sees the amendments |
| TOBS-11 | Medium | CLAUDE_FIX | FIXED | **The replacement lesson-plan "compliance" figure was misleading.** The `/8` proxy was replaced with approved ÷ total. Every legacy plan has no review status, so it counted as 0%, and that figure still fed the composite performance rating. | Now shows counts plus "Compliance: Not configured" and is excluded from the composite (`staff-performance-dashboard-view.tsx`) |
| TOBS-12 | Medium | CLAUDE_FIX | FIXED | **Several NTS citations in the rubric were wrong** when checked against the official NTS Guidelines (see §9). | Citations corrected; rubric version is now `nts-default-*/1.1`; weights and indicators unchanged |
| TOBS-13 | Low | CLAUDE_FIX | FIXED | Observation and lesson-plan routes did not limit request size. | 64 KB / 16 KB limits (413) |
| TOBS-14 | Medium | GEMINI_BUILD | OPEN | **The age-level presets are identical.** Early Years, Primary, JHS and SHS differ only in name and version. Early Years has no play-based learning, early literacy and numeracy, or Ghanaian-language-medium indicators (NTS 2d). It also gives "Subject knowledge and accuracy" 15%. | `rubrics.ts` |
| TOBS-15 | Medium | GEMINI_BUILD | OPEN | **The management dashboard is incomplete.** There is no coverage denominator (teachers observed ÷ eligible teaching staff), no overdue follow-ups, no lesson-plan submission or approval statistics, and no common strengths or professional development priorities. The KPIs ignore the term filter. "Pending acknowledgement" counts only status `released`. | `observations/page.tsx` `kpis` |
| TOBS-16 | Medium | GEMINI_BUILD | OPEN | **The workflow after release is incomplete.** Management cannot record improvement progress or follow-up outcomes after release: `followUpOutcome` is never written, and the only post-release write is a text addendum. The teacher UI never sends `actionProgress`. There is no Close button. There is no read-only viewer for the linked lesson-plan snapshot (it is captured but never displayed). The teacher's in-app view does not show per-domain ratings or evidence; only the PDF does. | Source |
| TOBS-17 | Medium | OWNER_DECISION | OPEN | **There is no departmental or assignment restriction.** Every management observer, including any Head of Department, can read and release every observation in the school, including other observers' drafts. Role names are matched exactly: `Principal`, `Deputy Head`, `Vice Principal` and `Owner` (admins under the Firestore rules) are refused by the new APIs. The HoD "supervisor" role in the review API cannot reach the Lesson Planning page or read plans under the rules. | `server.ts`, `review/route.ts`, `lesson-planning/page.tsx` |
| TOBS-18 | Low | GEMINI_BUILD | OPEN | Accessibility: `<Label>` elements are not linked to their inputs (no `htmlFor`/`id`). Rating toggles have no `aria-pressed`. Rating buttons are 40 px high, under the 44 px touch guideline. | Source |
| TOBS-19 | Low | GEMINI_BUILD | OPEN | Reports have no school crest or logo and no page numbers. The appraisal report omits the school name. Observation reports omit the lesson-delivery evidence. | PDF samples |
| TOBS-20 | Low | OWNER_DECISION | OPEN | A released rating cannot be corrected; amendments are text only. If corrections are wanted, they need an audited, versioned rating amendment with score history. | `[id]/route.ts` |
| TOBS-21 | — | VERIFICATION_REQUIRED | OPEN | Authenticated browser verification (desktop, tablet, mobile) and the new emulator rules suite were not executed in this environment (§11, §15). | — |

Notes:
- The self-review block (TOBS-03) means a plan written by the only supervisor cannot be approved by anyone. The owner should confirm that this four-eyes rule is wanted.
- Pre-existing and out of scope: `getUserSchoolId()` in the rules trusts a `schoolId` token claim before the profile documents. This was not introduced here.

## 4. Security and confidentiality verdict (Checkpoint A)
- **Rules mirrors:** `firestore.rules` and `src/firestore.rules` are byte-identical, both at the candidate and after my corrections (`cmp`).
- **performanceReviews (Gemini's correction):** this is sound. Reads are limited to the same school (management) or to the employee's own record, including non-teaching staff. Writes are management of the same school only, and staff cannot write. A record cannot be moved to another school. The existing production queries (`where schoolId`, plus `staffId`) satisfy the rule. Legacy reviews with no `schoolId` were already excluded by those queries.
- **lesson-plans:** Gemini's read restriction is sound and compatible with the existing app. The teacher query filters by `teacherId`, and the dashboard query runs only for admin tabs. The write rules had a **High** integrity gap (TOBS-02), which is now corrected.
- **New APIs:** all of them authenticate the ID token, take the school from the server-side profile, and check it on every read, list and write. Teachers see only their own released observations; drafts are hidden from them. Non-teaching staff, parents and students are refused. Cross-school access is refused. `classroomObservations` and `schoolObservationRubrics` have no client rule, so they are Admin SDK only (default deny, asserted in the rules suite).
- **Before correction:** two High confidentiality and integrity defects (TOBS-01 XSS, TOBS-05 draft exposure) and two High workflow integrity defects (TOBS-02, TOBS-03). **After correction:** no known Critical or High defects and no known school-isolation failure. The departmental restriction requirement is **not met** (TOBS-17, owner decision).
- **Can the urgent security corrections ship separately?** Yes, as a rules-only release: the `performanceReviews` and `lesson-plans` rule blocks are compatible with the current production app (see §18). The application part of `38264f28` (the acknowledgement API) depends on new code. Note that the existing production app shows a fake acknowledgement that is only stored in component state, so it is not persisted.
- **Verdict: PASS after correction, subject to the emulator suite running green in CI** (§15). TOBS-17 is outstanding.

## 5. Appraisal acknowledgement verdict (Checkpoint B)
| Check | Result |
|---|---|
| Persisted on the server (it survives refresh and re-login, because the UI reads `review.acknowledged` from Firestore) | PASS. Verified at API level; not verified in a browser |
| Identity and ownership validated, school matched | PASS. Other staff, parents, students, a same-school Director and other schools are all refused (tests) |
| Comments retained; acknowledgement ≠ agreement | PASS. The wording is in the UI and the PDF |
| Staff cannot modify ratings | PASS. The API never writes rating fields, and the rules refuse staff writes |
| Duplicate submissions | FIXED (TOBS-10). A duplicate returns 409 and the original is preserved |
| Meaningful after amendments | PARTIAL. Re-acknowledgement per `appraisalVersion` is supported, with history kept. However, no appraisal edit UI exists, so `appraisalVersion` never increments in practice |
| Success message reflects persisted data | PASS. The toast appears only after an OK from the server |
| Navigation does not expose admin functions | PASS. The appraisal form is gated by `isAdmin`. Roles outside the page's hard-coded list (for example `Class Teacher`, `Cook`) see "access denied" even though they could legitimately read their own appraisal (Low) |
| Scoring, history, AI assistance, non-teaching appraisals | Unchanged code paths (the form only adds `appraisalVersion` and `acknowledged`) |
| Printed report | Inspected (sample 4). Escaping fixed. The school name is missing (TOBS-19) |

**Verdict: PASS after correction**, except for the browser walk-through.

## 6. Lesson Planning verdict (Checkpoint C)
- The workflow Draft → Submitted → Revision Required → Resubmitted → Approved was **broken in real Firestore** (TOBS-04) and **unenforced** (TOBS-03) on the candidate. It now passes end-to-end against a Firestore-strict store, with every reviewed version archived along with its decision, feedback, reviewer and timestamp.
- Material amendment: editing an approved plan archives the approved version, moves the plan back to draft at the next version, and requires review again. The rules allow exactly this transition and nothing more.
- Legacy plans display as "LEGACY / NOT YET REVIEWED". No approvals or academic periods are fabricated. A supervisor may explicitly review a legacy plan.
- Post-lesson reflection is limited to the owner and does not alter the plan. Subject, class and academic period are optional fields with no validation against the school calendar (Low; noted).
- The `/8` proxy is removed. The replacement metric was misleading (TOBS-11) and now shows counts plus "Not configured".
- AI lesson generation and enhancement and the existing PDF export are untouched. The `aiReview` write is still allowed by the rules (emulator test).

**Verdict: PASS after correction.**

## 7. Classroom Observation verdict (Checkpoint D)
| # | Scenario | API | UI |
|---|---|---|---|
| 1–6 | walkthrough / formal / scheduled / unannounced / targeted / follow-up | PASS | Present (type and visit-mode selectors; "Schedule Follow-Up" button) |
| 7–8 | with / without lesson plan | PASS after TOBS-04 and TOBS-09 | The selector is present; the snapshot is **not viewable** (TOBS-16) |
| 9 | draft save and reopen | PASS | Present |
| 10 | formal release with coverage gate | PASS | Present |
| 11–12 | teacher acknowledgement, comments, reflection | PASS after TOBS-10 | Present |
| 13 | improvement action creation | PASS (sanitised) | Present |
| 14 | improvement progress updates | API only for the teacher (`actionProgress`); **no UI**, and management cannot update after release | **FAIL** (TOBS-16) |
| 15 | follow-up outcome recording | **Not implemented** | **FAIL** (TOBS-16) |
| 16 | audit-logged amendments | PASS (text addenda; ratings cannot change, see TOBS-20) | Present |

Professional development focus: the strengths, improvement areas, recommendations, support type, structured action plans and teacher reflection promote development rather than only scoring. That focus is weakened because progress and outcomes cannot be recorded. Mobile and tablet use was assessed from source only (responsive grids, 40 px controls); **not verified in a browser**.

**Verdict: CONDITIONAL.** Items 14 and 15, and the plan viewer, are outstanding (GEMINI_BUILD).

## 8. Independent scoring verification (Checkpoint E)
I wrote an independent oracle in exact rational arithmetic (BigInt fractions, exact half-up rounding to one decimal place). It shares no code with the engine (`src/lib/observations/audit-scoring-oracle.test.ts`).
- Cases: **640** exhaustive single-domain variations on the default rubric (8 rating states × 10 domains × 8 base states), plus **6,000** randomised custom rubrics (2–12 domains; integer, 0.5 and 0.1 weight steps; minimum coverage 20–100%), plus boundary cases (all N/A, all Not Observed, all Unanswered, exactly at the minimum coverage, 49.9% coverage, 63.75% coverage).
- Candidate result: **1 disagreement in 6,000** (rounding, TOBS-06). After correction: **100% agreement** across all cases.
- Verified: default weights total exactly 100 (all 5 formal presets and the walkthrough). Valid custom rubrics are accepted; totals of 99.9 or 101, zero, negative or NaN weights, duplicate ids, empty domains, a blank name and a minimum coverage below 20% are rejected. Ratings 1–5 are exact, and non-permitted values are never scored. Unanswered, Not Observed and Not Applicable remain distinct: N/A is excluded from the applicable weight, while Not Observed and Unanswered lower coverage but never become a zero. Insufficient coverage and zero eligible weight give no score and block release. Released records keep their rubric snapshot, and later rubric edits cannot change a recomputed score.
- Scale note (not a defect): rating r maps to r/5, so "1 — Support Needed" displays as 20%. This is consistent and documented in the engine; the owner may prefer an anchored scale.

**Verdict: PASS (100% agreement after correction).**

## 9. National Teachers' Standards alignment (Checkpoint F)
Source: *National Teachers' Standards for Ghana: Guidelines*, National Teaching Council, file `https://ntc.gov.gh/wp-content/uploads/2021/12/NTS.pdf` (text extracted locally; pp. 12–15). The official structure has three domains:
- 1, Professional Values and Attitudes: 1a–c Professional Development; 1d–g Community of Practice.
- 2, Professional Knowledge: 2a–d Frameworks and Curriculum; 2e–f Knowledge of Learners.
- 3, Professional Practice: 3a–d Managing the Learning Environment; 3e–j Teaching and Learning; 3k–p Assessment.

The candidate's "NTS 3a / 3k–3o" lettering therefore matches the official scheme, but several mappings were wrong:

| Domain | Candidate citation | Finding | Corrected citation |
|---|---|---|---|
| Lesson preparation | 3a | Correct | 3a; 2b–2c |
| Subject knowledge | 2b | Partial: 2b is curriculum knowledge, and content knowledge is 2c | 2b–2c; 3i; 3m |
| Teaching methodology | 3e–3g | Partial: 3f concerns girls and SEN | 3e; 3g; 3i |
| Learner engagement | 3c, 3f | Inaccurate: 3c is a safe environment | 3e; 3f; 3h |
| Classroom management | 3b, 3d | **Wrong:** 3b is *small-scale action research* | 3c; 3d |
| Critical thinking | 3g, 3h | Partial: 3e is the standard that names critical thinking; 3g is mixed-ability classes | 3e; 3h |
| Assessment for learning | 3k–3o | Over-broad: 3n is record keeping and parents, 3o is awareness of outcomes; neither is observable in a lesson | 3k; 3l; 3m |
| Inclusion and differentiation | 1e, 2e, 3f | **Wrong:** 1e is engagement with colleagues, parents and the community | 2e–2f; 3f; 3g |
| Resources and ICT | 3j | Correct | 3j |
| Professional conduct | 1a–1g | Over-broad: 1a–c are reflection and CPD, which are not observable in a lesson | 1d; 1f |

- Verified alignment: the ten domains together cover all three NTS domains. The **weights and the indicator wording are school-specific proposals, not NTS requirements**. The NTS does not weight standards.
- Strengths: open-ended questioning, thinking time, explaining reasoning, careful observation and pattern recognition, constructive use of mistakes, misconception correction and active participation are all explicit indicators. ICT is protected from penalty: N/A is allowed with a reason, and that reason is required before release. The rating anchors are clear and developmental.
- Gaps: creativity is not an explicit indicator (Low). Evidence requirements are optional per domain; only N/A needs a reason (Low). **The age presets are not differentiated (TOBS-14).** The NTS itself covers KG and pre-primary (2d: beginning reading and numeracy, and a Ghanaian language as a medium of instruction), and these are absent from the Early Years and Primary presets.

**Verdict: CONDITIONAL.** Citations are corrected; the presets need differentiated content (GEMINI_BUILD), which should also be educationally reviewed by the owner.

## 10. Appraisal integration and historical integrity (Checkpoint G)
- Only released records are used. Drafts and scheduled records are excluded, and closing a draft is now blocked (TOBS-05). Walkthroughs and ineligible records are excluded even if the client asks (tests). Duplicates are removed. Rubric identity is now id plus version (TOBS-08). The evidence panel is read-only, and existing appraisal ratings are never written by the observation code (no `performanceReviews` write exists in it).
- Observation amendments do not change scores. Appraisals do not copy observation scores, so a finalised appraisal cannot change silently. `observationEvidenceRefs` is declared in the type but never written: the evidence *version* used for an appraisal is **not** frozen with the appraisal (Low, GEMINI_BUILD, part of TOBS-16).
- **Period selection gap:** the panel requests evidence by teacher only, with no academic year or term. It therefore mixes all periods into one average (Medium, part of TOBS-15 and TOBS-16).
- The four existing appraisal dimensions are unchanged.

**Verdict: PASS for integrity after correction; CONDITIONAL on per-period selection.**

## 11. Management dashboard (Checkpoint H)
The page provides counts of scheduled, draft, released, pending-acknowledgement, follow-up and open-action observations, plus teachers observed, with teacher, type, status and term filters on the list. It is missing coverage against eligible staff, overdue follow-ups, Lesson Plan statistics, common strengths and PD priorities, and period-filtered KPIs (TOBS-15). **Verdict: NOT MET** (GEMINI_BUILD; keep it simple: counts and denominators, no advanced analytics).

## 12. Browser screenshots (Checkpoint I)
**UNVERIFIED.** An authenticated environment could not be established. Java is not installed, so the Auth and Firestore emulators cannot run, and no non-production Firebase project credentials are available to the auditor. Source inspection is *not* treated as a pass. The owner should carry out UAT (§19).

## 13. PDF samples
These are actual PDFs rendered by headless Chrome from the production report builders (`report-html.ts`, used unchanged by the pages) with synthetic records, in `docs/audit/2026-12-15/teacher-observation-evidence/`:
1. Formal, released, acknowledged, amended: 2 A4 pages.
2. Formal draft: "DRAFT — UNRELEASED" watermark, insufficient coverage shown.
3. Walkthrough.
4. Staff appraisal.

Visually inspected for A4 layout, readability, page breaks (rows are not split), the confidentiality notice, the draft watermark, and escaped text. Gaps are listed in TOBS-19. The score in sample 1 (75.8%) matches a hand calculation: 360 / (5 × 95).

## 14. Automated test results by workstream (corrective successor, Windows, shared node_modules)
| Workstream | Tests |
|---|---|
| Observation: Gemini's scoring and preset tests | 6 / 6 |
| Observation: Gemini's security, workflow and acknowledgement tests | 3 / 3 |
| Observation: Claude independent oracle (Checkpoints E and G) | 12 / 12 (6,640+ oracle cases inside) |
| Observation, Lesson Planning and Appraisal: Claude acceptance scenarios | 17 / 17 (**on the candidate, 12 of the 15 API scenarios fail**) |
| Smart School Bell (functional and security) | 18 / 18 (Gemini reported 13 + 5) |
| School Calendar and calendar readiness | 20 / 20 (Gemini reported 14 for the calendar alone) |
| Finance, Paystack and billing regression (`__tests__/paystack*`, `finance`, `billing*`, `parent-finance`, `pre-term`, `daily-billing`, `bulk-billing`) | 131 / 131 |
| **Full repository suite** | **4,477 / 4,477** (160 files, exit 0). Baseline: 4,439 / 4,439 (156 files) |

Coverage gap in Gemini's suite: only 9 tests concern this feature, and its mock accepted `undefined`, which hid TOBS-04. It had no state-machine, XSS, close-draft, cross-school-teacher or duplicate-acknowledgement cases. These are now covered.

TypeScript ratchet (same environment for all three): baseline 406, candidate 406, successor 406. The **error set is identical**, so there are no new errors anywhere. There are no errors in any changed file. The figure differs from CI's 351 because of the shared node_modules in this worktree (see the environment note); CI is authoritative.

## 15. Firestore emulator results
**Not executed locally** (no Java). I added `tests/rules/teacher-observation.rules.test.ts`: 19 test cases (11 policy tests + 8 per-role server-only tests) covering both collections plus the server-only collections, across 8 roles including another school, a parent, a pupil, non-teaching staff and anonymous users. It runs in the existing `rules` CI job (`npm run test:rules`), which also checks the two rules copies are identical. **The result is pending:** CI runs only on a PR to, or a push of, `fixed-version`, or on a manual dispatch.

## 16. Mandatory CI evidence
**Pending.** `foundation-verification.yml` has not run against the successor, because pushing an audit branch does not trigger it. To produce the evidence without merging, either dispatch it manually (`Actions › Foundation verification › Run workflow › branch audit/teacher-observation-8e751f58`) or open a draft PR to `fixed-version`. Local equivalents: the full suite passes; the TypeScript error set is unchanged; the production build result is given in §17.

## 17. Corrective successor
Branch `audit/teacher-observation-8e751f58`, one commit on top of `8e751f58` (the SHA is reported with the push; it is the commit that adds this file). Production build (`next build`, Windows): **exit 0**. All six new routes and `/dashboard/academics/observations` were built. Re-run after correction: full suite 4,477 / 4,477; TypeScript error set identical to the candidate and baseline; observation tests 38 / 38.

## 18. Deployment and rollback
- **No indexes are required.** The new server queries use single-field `schoolId` equality, or `schoolId` + `teacherId` equality, which Firestore serves without a composite index. Existing client queries are unchanged.
- **No functions and no migrations.** Legacy records are read as `legacy` and are never upgraded automatically.
- **Order:**
  1. Promote the corrected app on Vercel (manual).
  2. Wait for clients to refresh.
  3. Deploy `firestore.rules`.

  The corrected rules are also compatible with the *current production* app: it creates plans without review fields, edits content only, and writes `aiReview`, all of which the emulator tests allow. So rules first is also safe. The one exception is that the current production app cannot persist appraisal acknowledgement; it never could.
- **Independent security release:** possible. Deploy only the `performanceReviews` and `lesson-plans` blocks from this branch (the full file is identical apart from these blocks).
- **Rollback:**
  - Rules: redeploy the previous rules file.
  - App: promote the previous Vercel deployment. Observation and rubric documents are Admin SDK only and stay inert.
  - Lesson plans that were reviewed under the new workflow keep their extra fields, which the old app ignores.
  - Do not roll back the rules while keeping the new app, because the self-approval protection would be lost.

## 19. Remaining owner UAT requirements
1. Run CI on the successor (§16) and confirm the `rules` job is green, including the new teacher-observation rules tests.
2. Authenticated walk-through on a phone, a tablet and a desktop with a test school: conduct a formal observation and a walkthrough, save the draft, release, acknowledge as the teacher, add an amendment, re-acknowledge, print both reports, and run the lesson-plan cycle including an amendment of an approved plan.
3. Decide TOBS-17 (departmental scope; role names such as Principal and Deputy Head), TOBS-20 (rating corrections), and the self-review rule (§3 note).
4. Educational review of differentiated Early Years, Primary, JHS and SHS presets once Gemini builds them (TOBS-14).

## 20. Final recommendation
**Conditionally accepted with explicitly stated outstanding requirements.** This applies to the corrective successor on `audit/teacher-observation-8e751f58`, not to `8e751f58`, which is **not accepted**: it contains four High defects (TOBS-01 to TOBS-05).

Conditions before a controlled production pilot:
- CI green on the successor, including the emulator rules suite (§15, §16).
- Owner authenticated UAT (§19.2).
- GEMINI_BUILD items TOBS-15 and TOBS-16, which cover progress and follow-up outcome recording, the plan viewer, per-period appraisal evidence and dashboard denominators. These are required by the approved scope.
- Owner decision on TOBS-17.

TOBS-14, 18 and 19 can follow in a pilot.

No numerical quality score is awarded. The educational and usability dimensions could not be measured against the >95% criterion without the browser UAT, so they are **unverified**, not passed.
