# CX-02 · Teacher observation confidentiality

18 December 2026 · Engineering verification · Pending independent acceptance

**CX01-01 corrected in code.** A Head of Department (HoD) can continue their own drafts and see released records in scope. Another observer’s unreleased work disappears from the HoD’s list, counts and report inputs, and the API refuses management requests for it. No form, navigation, report format, stored record, scoring, rules or authentication configuration changed.

| Revision | SHA |
|---|---|
| [CX-01 evidence](https://github.com/jgambrah/Gam_Edu/tree/b2bbe76b80849ef3f09bd007083e9037e85d118b/docs/audit/2026-12-18) | b2bbe76b80849ef3f09bd007083e9037e85d118b |
| Fetched fixed-version base | 088b724c86947ec22dcda29df55208a0207e6dc5 |
| [Code and permanent regression candidate](https://github.com/jgambrah/Gam_Edu/commit/dea130636255ecac083de214ea59743296d1b4f2) | dea130636255ecac083de214ea59743296d1b4f2 |

Branch `fix/cx02-observation-draft-confidentiality`. The subsequent evidence commit adds this report, [continuity](../CODEX_AUDIT_CONTINUITY.md) and [register addendum](CX02_DEFECT_REGISTER_ADDENDUM.csv). Check [Foundation verification on this branch](https://github.com/jgambrah/Gam_Edu/actions/workflows/foundation-verification.yml?query=branch%3Afix%2Fcx02-observation-draft-confidentiality) for remote results. Branch pushes alone do not trigger it. The rules-only workflow has no matching changed paths.

## Decision and verification matrix

[Permission matrix](../../OBSERVATION_NTS_ALIGNMENT_AND_DEPLOYMENT.md#L26) and [server checks](../../../src/lib/observations/server.ts). Only HoDs resolve to department scope, even when individually assigned. The UI and print builder both treat scheduled and draft as unfinished. Both can carry evidence. Department access now requires a released status unless the caller authored the record. The teacher supervision predicate stays intact for creation, assignments, plan review and eligible teacher counts. Management retains the school and self checks and must also satisfy visibility.

| Caller, same school unless specified | Scheduled / draft | Released / acknowledged / follow_up_open / closed |
|---|---|---|
| Director, Administrator, explicitly elevated Principal | Read | Read |
| Principal without elevation or assignment | Deny | Deny |
| HoD for same department or individually assigned teacher, another author | Deny | Read |
| HoD outside scope | Deny | Deny |
| HoD author, subject in scope | Read, edit, release | Read |
| Deputy assigned to this teacher | Read as before | Read |
| Observed teacher, another author | Deny | Read |
| Unrelated teacher, other school | Deny | Deny |
| Anonymous | 401 | 401 |

The matrix expressly distinguishes HoDs from assigned leadership such as a Deputy. No new authority was granted. A teacher’s authorship permits own draft work without granting management. Self-management remains prohibited. Lifecycle operations still require their individual state checks.

## Before and after

Ran the same [32 permanent tests](../../../src/lib/observations/cx02-confidentiality.test.ts) against unchanged application code first and then the correction. Synthetic token identities and an in-memory store exercise the real route handlers. Each matrix row uses both list and detail. Four post-release states are fixture variants.

| Check | Baseline | Corrected |
|---|---|---|
| Full new suite | 5 passed, 27 failed | 32 passed |
| Same-department and individually assigned HoD, another observer’s draft or scheduled visit | Detail 200 and listed | 403 and omitted |
| Save and release, both unfinished states and both HoD assignment paths | Eight requests succeeded and changed data | All refused with 403, store unchanged |
| Correct rating, amend, update actions or close in the same cases | Already blocked by state checks with 400/409 | All refused with 403, store unchanged |
| Private follow-up alongside an authorised release | Private row reached list and report input | Only released row counted and printed, no draft appraisal reference |

There is no separate observation submission operation. Saving and releasing use PATCH. Teacher response and progress retain subject and released-state checks. The list supplies dashboard totals, filters, selected detail and print/PDF. The separate appraisal summary already excludes unfinished records. Follow-ups use the same record checks. Evidence and plan snapshots travel inside the record. No independent observation attachment endpoint was found. No separate material defect was confirmed within this review.

## Local verification

- 177/177 across 12 files, comprising 69 existing observation, 17 role, 32 new and 59 academic tests.
- 60/60 Firestore emulator tests on demo-gam-edu across observation (20), core role (3), auth claims (5), academic integrity (6) and bonus policy (26). Both rules mirrors byte-identical.
- 172 academic gate tests passed, overlapping the 59 above. The gate runner encountered EPERM on the tsx IPC socket. Running the unchanged negative-control script via `node --import tsx scripts/audit/academic-integrity-negative-controls.ts` passed 9/9. This local aggregate invocation did not exit green.
- TypeScript ratchet passed before and after with identical summary JSON, 350 diagnostics against limit 351. Locked dependencies verified. Next.js production build with demo emulators enabled generated 189/189 pages. Existing allowedDevOrigins option warning. Type checking ran separately.
- Original CX-01 assertion re-run unchanged in a temporary copy of its original harness passed (1 selected).
- Chromium 158, built Next.js application, Firebase Auth and Firestore emulators only. Created a Director’s draft and a second observation released through the API. Used the actual sign-in form and Classroom Observations page. The Science HoD saw one released item at 1366, 768 and 390 px. Each Print / PDF popup and extracted PDF contained VisibleTopic and omitted PrivateTopic. The Director saw two items at 1366 px. The observed teacher saw one released item at 390 px. These are browser viewport checks, not physical-device or screen-reader certification.

To reproduce the before/after result, copy only the new test file into a clean baseline checkout and run `npx vitest run src/lib/observations/cx02-confidentiality.test.ts` there and on the candidate. Use locked dependencies in both. Run `npx vitest run src/lib/observations src/lib/__tests__/audit-core-role-acceptance.test.ts src/lib/__tests__/tobs27-core-role-security.test.ts src/lib/__tests__/audit-academic-p2-acceptance.test.ts` for the combined 177. Run rules tests only against the demo emulator. No real accounts or school records are needed.

## Owner UAT in a synthetic school

1. Assign a teacher and HoD to Science. Have the Director schedule one visit and save a second as a draft. Confirm the Director can reopen both and the HoD sees neither in counts, list or reports.
2. Assign the teacher directly to another HoD. Confirm the same result. Let the Science HoD create and reopen their own visit.
3. Release the Director’s second visit. Verify both assigned HoDs and the teacher see it, an unrelated HoD does not, and the teacher can acknowledge it.
4. Open the released report on phone and tablet, print it, and check that no unfinished visit appears in appraisal evidence. Verify a private follow-up stays hidden until release.

**Disposition.** Send for independent acceptance against the exact branch head and review CI before integration. No production readiness or deployment is asserted. Prior broader owner checks remain separate.
