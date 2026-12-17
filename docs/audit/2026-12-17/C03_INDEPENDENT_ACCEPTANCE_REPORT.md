# Assignment C-03: independent acceptance (CI status, D-031, D-058, register mapping, D-053 matrix, Phase A exit gates)

Auditor: Claude. Date: 2026-12-17. Labels: **[R]** reproduced this session, **[A]** earlier audit, **[C]** reported by others, **[U]** unverified. Documentation plus two isolated test/rules successors. No production change, merge to `fixed-version`, deployment, seeding or activation.

## 1. CI acceptance (item 1): BLOCKED on dispatch
GitHub API at the time of writing [R]: **no workflow run exists with `head_sha` = `f96c1250…`** and the only run on `9c6ef790…` is #148 (push). The academic-application job has therefore not run on the integrated candidate. **P2A-092 stays OPEN. Nothing closed.**
Per-browser results from #148 are still unread (artifacts need a repository token); job conclusions remain the only [R] evidence.
Owner actions (no code change needed): (a) Actions > Foundation verification > Run workflow > branch `phase-a/corrective-iteration-3` (tip `f96c1250`); (b) same, branch `integration/phase-a-on-fixed-version-29d3a7e7` (tip `9c6ef790`) - the `e2e-academics-app-emulator` job runs on `workflow_dispatch`; (c) supply the three artifacts of each run (or the job logs) so per-browser counts, harness hash and `meta.repoHead` can be checked. Acceptance checklist for each run is in `C01_FROZEN_CANDIDATE_AND_ACCEPTANCE_RECONCILIATION.md` section 2.
Local reproduction available on this machine [R]: Chromium only works (Firefox and WebKit fail to launch on this Windows host with `spawn UNKNOWN`: an environment limit, not a code result).

## 2. D-031 geometry `fd95235f0709a7cb3dd993c17e91f6e16d02d620` (item 2)
Identity [R]: single commit on `9c6ef790`; changes `GeometryConstructorLab.tsx` (+134) and `geometry-step5e.test.tsx` (+96). Branch `fix/d031-geometry-learner-completeness`.
Tests [R]: `src/lib/construction-lab`: 17 files, 283 tests pass. These are jsdom tests; **no real-browser or mobile geometry evidence exists**.
No authoritative enumeration of "nine capabilities" exists in the repository; I used the Step 5E list in the test file and commit message.

| # | Capability | Maths | Learner UI | Answer disclosure | Reset | Feedback | Outcome test | Verdict |
|---|---|---|---|---|---|---|---|---|
| 1 | RHS triangle (both reflections) | engine sound [A] | UI test | n/a | present | yes | UI + engine | Accepted (jsdom) |
| 2 | Virtual protractor | sound | UI test; start angle now neutral (30 if target within 5 of 45, else 45) | pre-fill removed | present | yes | UI | Accepted (jsdom) |
| 3 | Alternate segment | sound | renders (test) | **Leak, see F1** | resets answer | **hint leaks** | render only, no wrong-answer test | **Incomplete** |
| 4 | Equal tangents | sound | renders | **Leak F1** | as above | leaks | render only | **Incomplete** |
| 5 | Chord perpendicular bisector | sound | renders | **Leak F1** | as above | leaks | render only | **Incomplete** |
| 6 | Finite-segment loci (stadium) | sound | rendered, positive and negative control | feasible region drawn (by design, F3) | present | yes | UI both ways | Accepted (jsdom) |
| 7 | Parallel midline locus | sound [A] | no UI test found | F3 | present | yes | **no UI outcome test** | **Incomplete evidence** |
| 8 | Intersecting-line bisectors | bisector construction `u1 +/- u2` correct | both lines drawn (2 `data-locus-bisector`) | F3 | present | yes | positive control only; no negative control | Accepted with test gap |
| 9 | Similarity ratios (side, area, k squared) | correct; "similar" tolerance 0.08 on uniform side ratio is loose but inputs are engine-computed | readout test (area 4.00x, similar 2.00x) | n/a | present | yes | UI | Accepted (jsdom) |

Findings:
* **F1 (Medium, new, circle theorems)**: the removal of the pre-filled answer is real (test: input starts empty, reset clears it) but the panel "Live derived angle" displays `measuredAngleDeg`, which is exactly what `evaluateCircleTheoremAnswer` compares the learner against (`geometry-circle-theorems.ts`, `expected = derived.measuredAngleDeg`). The learner can copy the number. In addition the wrong-answer hint for alternate-segment interpolates `${expected}°` (equal-tangents similar). So "no-leak default" is satisfied but **answer disclosure is not resolved**. Needs a pedagogy decision: exploration mode (show readout, drop assessed claim) or deduction mode (hide readout and numeric hints until after a correct attempt or an explicit reveal).
* **F2 (Low, test)**: no negative control for intersecting bisectors; no UI outcome test for alternate-segment/equal-tangents/chord-bisector wrong answers; no parallel-midline UI test.
* **F3 (Info, pedagogy)**: loci shading and bisector lines show the solution region by construction; acceptable for "place a point" tasks, unacceptable if the task is "construct the locus". Teacher/author decision.
* **F4 (Medium, evidence)**: no mobile (360px) or real-browser run for any geometry mode; touch-target compliance of geometry controls unverified. 28 controls carry `min-h-[44px]`; sub-44px sizing was not audited.
* Reset: present in all six workbenches [R by grep, protractor/circle reset exercised].
**Verdict D-031: PARTIALLY ACCEPTED.** Capabilities 1, 2, 6, 8 (with gap) and 9 accepted at jsdom level; 3, 4, 5 incomplete (F1); 7 lacks evidence. D-031 remains OPEN (Medium). Not full educational acceptance.

## 3. D-058 physics touch targets `b9de23aafad10db321249c0d7a844fce728cf4f4` (item 3)
Identity [R]: single commit on `9c6ef790`; touches `ConstructionLabShell.tsx` (3 controls), `PhysicsWorkbenchLab.tsx`, a unit test and the E2E spec. Branch `fix/d058-physics-touch-targets`.
* Unit/regression [R]: construction-lab + narrated-lessons 33 files, 466 tests pass. The new unit test inspects class strings only (not rendered size).
* **Real browser, rendered sizes [R, Chromium 148-era Playwright, local]**: my own probe measured every visible `button/input/select/[role=tab]` inside `[data-interactive-engine="construction-lab"]` on all 10 pilot slides at 1280x800, 768x1024 and 360x800 after waiting for the lab to mount: **30 of 30 combinations, 0 controls under 43.5px in either dimension, horizontal overflow 0px, 6 to 15 controls per slide.** The 44px enhanced target (WCAG 2.5.5, AAA) is met, which also satisfies the 24px minimum of 2.5.8 (AA).
* **Defect in the committed E2E (Medium test defect)**: the spec reads controls immediately after `__ready`; at desktop p04 it counted **0 controls** and failed ("should render interactive controls") on this machine (1 failure in 7). It is a race, not a size failure. Corrective successor `5a4dc8e2` (`fix/d058-e2e-wait-for-lab-c03`) waits for a visible lab button; 7/7 pass, run twice [R].
* **Shared shell regression**: only three `ConstructionLabShell` controls changed (prediction check, return from Explore Further, hint toggle), all raised to 44px with slightly larger padding; no other engine class strings affected. Tests of other labs pass (466). Residual: no visual regression run on non-physics labs at 360px, so layout of the larger hint toggle in other engines is [U].
* **Not covered**: Firefox/WebKit rendered measurements (not runnable locally; the CI job runs `desktop-chromium` only), slider thumb hit area (the input box is 44px, the native thumb is smaller; WCAG measures the target, accepted), elements in collapsed "Explore Further", real touch devices, screen-reader behaviour.
**Verdict D-058: ACCEPTED for Chromium rendered target size on all supported viewports** subject to merging the E2E wait fix and one green CI run on the branch that includes it. WebKit/Firefox target sizing and non-physics shell regression remain [U]. Not final until CI.

## 4. Register reconciliation (item 4): agreed mapping proposal
Gemini has no unpublished edits. The two schemas differ, so the authoritative view must not overwrite the developer register.
* Developer register (history, append-only): `id,checkpoint,stage,component,severity,class,status,title,evidence,resolution_or_next`.
* Authoritative view (derived, 254 rows): `id,source,severity,class,title,current_disposition,disposition_basis,register_last_status,history_rows,last_checkpoint,last_evidence`.
Proposed mapping and rules: (1) keep `docs/CONSOLIDATED_DEFECT_REGISTER.csv` as the historical ledger; **append** the 2 closeout rows `BILL-ACT-01/02` and the 52 `P…` audit rows with `checkpoint` = authoritative `last_checkpoint`, `stage` = `audit`, `component` from `source`, `status` from `register_last_status`, `evidence` from `last_evidence`, `resolution_or_next` from `disposition_basis`; (2) publish the 254-row authoritative file as the **current-status view**, regenerated by script from the ledger plus later corrective dispositions, never hand-edited; (3) a row's `current_disposition` may change only by appending a ledger row with evidence; (4) one-to-one id check as a CI-free script (merge 200 + 2 + 52 = 254 [R]). Subsequent dispositions this session: **D-031 PARTIAL/OPEN (F1-F4)**, **D-058 ACCEPTED-PENDING-CI (Chromium)**, **D053-T1-PARITY FIXED-PENDING-REVIEW**, **D053-T1-RULES-INSUFFICIENT OPEN High (section 5)**, **D058-E2E-RACE FIXED-PENDING-CI**. Application awaits Gemini's confirmation of this mapping; not applied in this commit.

## 5. D-053 access-control requirements matrix (item 5)
Own audit of my Tier 1 rules at `b511b7b4`/`8aab0b15` [R, source read], agreeing with Gemini's finding that it is not sufficient:
* **T1-R1 (High)**: finance collections read via `readMySchool()` = signed-in + same school, **any role**. Before the change the read was `isSignedIn()` (cross-school); after it, a same-school **parent or student can still read vendors, accounts, budgets, payroll settings, receivables, POs and POS** documents. The note's "roles unchanged" is true for writes only; reads were never role-limited.
* **T1-R2 (High)**: `docMatchesSchool`: when stored `schoolId` is empty, **any** school's finance user may update the document and set `schoolId` to their own school, i.e. take over legacy unstamped records. `newDocMatchesSchool` defaults a missing `schoolId` to the writer's, so unstamped documents can still be created.
* **T1-R3 (Medium)**: `pos_transactions` create needs only `isSignedIn() && newDocInMySchool()`: any signed-in role (incl. a student or parent) can create POS records.
* **T1-R4**: `budget_items` read still signed-in (cross-school), as documented.
* **T1-R5**: `resource == null` branch in `readMySchool` and the missing-field default of `''` need explicit emulator tests for list queries.

Requirements matrix (target state; "own school" means `schoolId == user's school`; "own record" means staffId/parentId/studentId bound to `request.auth.uid` or a verified link). Collections: F = finance books (accounts, budgets, budget_items, accountsReceivable, vendors, vendor_bills, purchase_orders, sponsors, suppliers, fixed_assets, depreciation_logs); P = payroll (payroll_settings, payroll_runs); S = shop/POS/inventory (inventory, products, categories, pos_transactions, school_shop_items, school_shop_transactions, school_shop_orders); G = global content (school_academic_bundles, central library, enrichment content).

| Role | F | P | S | G |
|---|---|---|---|---|
| Super admin / developer | all (platform support, audited) | all | all | write |
| School admin / headmaster / director / owner | r/w own school; delete budgets only | r/w own school | r/w own school | read |
| Finance / accountant | r/w own school | r/w own school | r/w own school | read |
| Storekeeper / shop staff | none | none | r/w S own school | read |
| Teacher / academic staff | none | **own payroll record only** | read items only | read |
| Librarian, transport, other staff | none | own payroll record only | none | read |
| Parent | none | none | read items; **create own order**, read own orders only | read |
| Student | none | none | read items only | read |
| Unauthenticated | none | none | none | bundles public read only |
Cross-cutting: `schoolId` mandatory and immutable on create; unstamped legacy docs readable by nobody but super admin until stamped by an authorised migration; writes never claim an unstamped doc; audit/log collections create-only with actor uid.
**Defensive remediation requirements for Gemini coordination** (no implementation without the owner's explicit security exception): add a role predicate to every read in F/P/S; drop the missing-field defaults; forbid claiming unstamped documents; restrict `pos_transactions` create to shop/finance staff; Tier 1b `budget_items` client query + stamp; role-by-collection **synthetic** regression suite (each role x op x same/other school x stamped/unstamped); preserve existing authorised workflows by running the existing 1,367 tests plus a workflow smoke list on a staging project only. Aggregate-only legacy ownership assessment remains pending separate owner authorisation (`D053_SECURITY_READINESS_AND_MIGRATION_PLAN.md` section 4). **D-053 verdict: Tier 1 NOT acceptable as final security closure; do not deploy.**

## 6. Phase A exit-gate matrix (item 6)
M = mandatory before Phase A acceptance, P = pilot-stage validation, D = deferred enhancement. Status as of this report.

| Gate | Class | Status | Evidence |
|---|---|---|---|
| Mathematical and programming accuracy (Art Studio v1.9, 9 projects) | M | **Satisfied (expert review)** | C-01 section 3 [A]; package blob identical at `9c6ef790` [R] |
| Educational quality D1-D14 | M | **Satisfied (expert review)**; teacher confirmation outstanding | C-01 [A] |
| Security: sandbox isolation, adversarial V1-V24 | M | **Satisfied on integrated SHA by job conclusion [R]**; per-browser artifact review and frozen SHA pending | run #148 |
| Security: external review | P/D | Not done | n/a |
| Accessibility (automated + 44px for touch-heavy shared shell) | M for Phase A UI | Art Studio automated checks [A]; formal manual audit not done | C-01 |
| Performance (WASM ceiling, budgets) | M | Satisfied as reported [A/C]; device/low-bandwidth validation pending | audit reports |
| Curriculum alignment (NaCCA/Cambridge mapping) | M | Per Phase A package [A]; teacher confirmation pending | `docs/art-studio-phase-a-package.json` |
| Teacher validation (incl. P2A-116 wording) | P | **Open**, not claimed | none |
| Learner validation / usability | P | **Open** | none |
| Cultural-expert review (Adinkra/Kente) | P (before wider release) | **Open** | none |
| Browser compatibility Chromium/WebKit/Firefox | M | **Satisfied by job conclusion on 9c6ef790 [R]; per-browser counts unread; Firefox worker-realm import probe documented NOT_EXECUTED** | run #148 |
| Exact-SHA CI on frozen `f96c1250` (P2A-092) | M | **OPEN: not dispatched [R]** | API |
| Academic application browser suite on integrated candidate | M | **OPEN: skipped in #148, not dispatched [R]** | API |
| Authoring kit v2.9 compatibility | M | Satisfied by unchanged package/kit blobs [R]; no fresh kit-to-engine run | git diff |
| Register reconciliation applied | M (process) | OPEN: mapping proposed, not applied | section 4 |
**Verdict: Phase A is NOT yet accepted as exit-complete.** It is accepted as an integration candidate with the open mandatory gates above (frozen exact-SHA CI or an owner-approved supersession, academic browser suite, per-browser artifact review). Pilot validations (teacher, learner, cultural, device) are not blockers for a controlled pilot but are blockers for release. **Recommendation: Phase B must NOT commence yet.** The three mandatory items are one owner-triggered dispatch pair and an artifact upload; when they come back green Phase A can be accepted without further code change. No requirement is waived.
