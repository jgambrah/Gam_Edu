# Audit Assignment C-01: frozen-candidate verification, acceptance matrix, register normalisation, foundation classification, roadmap and integration criteria

Auditor: Claude (Independent Auditor and Corrective Engineer). Date: 2026-12-17. Branch `audit/enrichment-resumption-2026-12-17`.
Documentation only. No code, production, content, CI-configuration or register-of-record change. Student Enrichment remains Under Construction; Finance remains frozen.
Evidence labels: **[R]** reproduced in this session; **[A]** earlier audit report of mine, read not re-run; **[C]** coordinator-supplied; **[U]** unverified.

## 1. Report preservation (item 1)
* Branch `origin/audit/enrichment-resumption-2026-12-17` pushed (normal push, no force). Remote commit: **`5ff156d740fd66f4741efeceacf7b8492e2faae0`** [R, `ls-remote`].
* Scope check [R]: `git diff --name-status df5ed480 5ff156d7` = one added file, `docs/audit/2026-12-17/ENRICHMENT_PHASE2_RESUMPTION_REPORT.md`. Parent is the audit checkpoint `df5ed480`. Not merged into `fixed-version`.
* This C-01 commit adds only files under `docs/audit/2026-12-17/`.

## 2. Exact frozen candidate `f96c1250e13a6e6599d0cd258ccc5bc4dff5c017` (item 2)

| Check | Result |
|---|---|
| Remote tip of `phase-a/corrective-iteration-3` | `f96c1250e13a6e6599d0cd258ccc5bc4dff5c017` [R, `ls-remote`, 2026-12-17] |
| Foundation Verification runs on this branch | **One run only: #80 on `02ae7f78`, failure (e2e-python-sandbox).** No run for `f96c1250` [R, GitHub API] |
| Candidate diff from `02ae7f78` | 2 test files, identical to the audited P2A-126 patch [R] |
| Package v1.9, runner, harness v3.2, manifest, workflow | Byte-identical to `02ae7f78` (git blob ids equal; package blob `a62e9d29…`) [R] |

**CI has not been dispatched.** I cannot dispatch it (owner action; no repository write credential is used by this session) and I did not. Dispatch request for the owner:
1. GitHub, repository `jgambrah/Gam_Edu`, Actions, "Foundation verification", Run workflow, branch `phase-a/corrective-iteration-3` (tip must still be `f96c1250`).
2. If anything is pushed to the branch first, stop: the SHA is no longer frozen.

**Verification protocol once the run exists (what I will check, in order):**
1. Run `head_sha` equals `f96c1250e13a6e6599d0cd258ccc5bc4dff5c017` and the checkout step logs the same SHA (actual checkout identity, not the branch name).
2. Five jobs all `success`: verify, rules, e2e-physics-workbench, e2e-python-sandbox, e2e-python-sandbox-adversarial. A skipped job is a failure of this gate.
3. e2e-python-sandbox: 30/30 in chromium, webkit, firefox, including the new direct realm-boundary stage; the Firefox worker-realm `import()` probe stays recorded NOT_EXECUTED (documented limitation, not a pass).
4. Adversarial job: gate ACCEPTED with 30/30 mandatory cases in all three browsers, harness hash `644323b8…a90da`, manifest `requiredBrowsers` includes firefox. The designed "inconclusive start" self-test must still fail closed.
5. Artifact `meta.repoHead` equals the SHA (artifact download needs a repository token; the owner or coordinator supplies the files, or the job log lines).
6. TypeScript ratchet unchanged (351 on a clean CI checkout).
7. Any red result: record the exact failing case; no test is weakened and the candidate is not modified without a documented corrective assignment (per instruction).

**Status recorded:** P2A-126 = *accepted by diff only; runtime CI verification pending*. P2A-092 = *open*. P2A-122 = *config verified; Firefox execution awaits this run*. P2A-098 = *observe in this run*. P2A-062/074/093/097 = *Chromium/WebKit verified; Firefox awaits this run*.

## 3. Art Studio Phase A educational acceptance matrix (item 3)
Package v1.9 (`baf1d195f069b084445c93835d7e7069444b1d144cbc722c7ab507ca82781c85`) preserved; semantic parity re-run at `35b445c6` and unchanged at `f96c1250` [A and R by blob equality]. Scores are verified counts from the audit reports named; the unit is "items meeting the criterion / items applicable". **Every row is expert-review acceptance (the auditor reading and executing the content). None is teacher, learner or cultural-expert validation, and none is claimed.**

| Dimension | Score | Threshold | Supporting audit | Status |
|---|---|---|---|---|
| Mathematical accuracy (text, worked examples, hints, keys) | 9/9 projects, 100% | 100% | `98869b00` full read; deltas `4de9f378`, `f347bdb4` | **Accepted** |
| Factual accuracy | 9/9, 100% | 100% | `4de9f378` (P2 convex qualification) | **Accepted** |
| Programming accuracy (blocks, Python mapping, async guidance) | 9/9, 100% | 100% | `4de9f378` | **Accepted** |
| Assessment-answer accuracy | 18/18 MCQ keys, 100% | 100% | `35b445c6` successor verification | **Accepted** |
| Schema and configuration accuracy | 1/1 package; source-to-export parity | 100% | export re-run `35b445c6`; blob equal at `f96c1250` | **Accepted** |
| D1 Engine, grader, solutions | 9/9; 351-case replay, 0 genuine false accepts; 186/186 oracle | >95% | `98869b00`, `4de9f378` | **Accepted** |
| D2 Learner statements true | 9/9 | >95% | as above | **Accepted** |
| D3 Age-appropriate language | 9/9, 100% (P3 provisional) | >95% | `f347bdb4` (FK 3.3-7.6 within tier) | **Accepted by expert review**; teacher confirmation of P3 wording outstanding (P2A-116) |
| D4 Objectives achievable | 9/9 | >95% | `98869b00` | **Accepted** |
| D5 Conceptual explanation | 9/9 | >95% | same | **Accepted** |
| D6 Worked example distinct | 9/9 | >95% | same | **Accepted** |
| D7 Progressive hints | 9/9 | >95% | same | **Accepted** |
| D8 Guided discovery | 9/9 | >95% | same | **Accepted** |
| D9 Independent experimentation | 9/9 | >95% | same | **Accepted** |
| D10 Diagnostic feedback | 9/9 starters; 202/202 mutants | >95% | `98869b00` | **Accepted** |
| D11 Creative challenge feasible | 9/9 (by reading, not executed) | >95% | `f347bdb4` | **Accepted**; no learner execution evidence |
| D12 Reflection quality | 9/9 | >95% | `4de9f378`, v1.8 | **Accepted** |
| D12b Reflection independent of assessed items | 9/9 | >95% | `f347bdb4` §2 | **Accepted** |
| D13 Progression | 9/9 | >95% | `98869b00` | **Accepted** |
| D14a Construction assessment validity | 9/9; 186/186 oracle | >95% | `4de9f378` | **Accepted** |
| D14b Mastery integrity (no premature disclosure, independent transfer) | 11/11 rendered scenarios | >95% | `f347bdb4` §1 (residual P2A-120, closed by coordinator as documented limitation) | **Accepted** |
| D14c Each objective has non-reflection evidence | 9/9 | >95% | objective map | **Accepted** |
| D15 Cultural accuracy | 3/3 projects + 2/2 templates (original designs, no cultural claims) | >95% | `f347bdb4` | **Accepted for the claims made**; no cultural-expert review (P2A-068) |
| MCQ position/length cue | 18/18 | >95% | `4de9f378` | **Accepted** |
| MCQ distractor plausibility | **18/18, 100%** (was 14/18, 77.8% at `f347bdb4`) | >95% | `35b445c6` (P2A-119 closed; key longest in 4 of 18) | **Accepted** (the only sub-95% item is now closed) |
| Transfer independence (P2A-102/103) | 9/9 (P5 quadrant claim; P8/P7 transfer distinct) | 100% | `98869b00` SR checks | **Accepted** (register rows were stale, section 5) |
| Curriculum alignment (bibliographic accuracy, honest provisional coverage) | P2A-109/121/124/125 closed | claim accuracy | `35b445c6`, `02ae7f78` | **Accepted for Phase A scope**; learner cards stay `pending-verification` |

### 3.1 Which external validations are Phase A exit gates, and which could ride a controlled school pilot
**I do not waive any gate; the owner decides.** My classification and recommendation:

| Requirement | Nature | My classification | Rationale |
|---|---|---|---|
| Green five-job CI on exact SHA, Firefox executed (P2A-092/122/126) | Technical evidence | **Mandatory Phase A exit gate** | Already a stated acceptance condition; cannot be deferred |
| Owner dispositions: P2A-087 (P4 correspondence formative only), P2A-123 (Chromium growth), P2A-094 (Safari/iPhone memory) | Owner decision | **Mandatory exit gate (decision, not engineering)** | Conditional acceptances in my verdicts depend on them |
| Teacher validation of P3 symmetry vocabulary and checklist (P2A-116) | External validation | **Pilot-eligible if the owner approves**, because the owner already deferred it to the controlled production pilot; learner access stays restricted until then | Educational risk is wording, not correctness |
| Learner outcome validation (usability, comprehension, time-on-task) | External validation | **Pilot-eligible by nature** (cannot be obtained before learners use it); cannot be an exit gate for access that is itself restricted | Needs real classrooms |
| Safari/iPhone real-device run | External validation | **Pilot-eligible, or owner accepts limitation (P2A-094)** | No device available to the audit |
| Cultural-expert review (P2A-068) | External validation | **Deferred; keep the "original design, not historical" disclaimer as a mandatory content condition**; becomes mandatory the moment any cultural-attribution claim is added | No cultural claim is currently made |
| NaCCA teacher/expert validation of curriculum mapping | External validation | **Pilot-eligible**; labels must remain `provisional-pending-independent-review` | Honest labelling already verified |

## 4. Register normalisation (item 4)
Output: `REGISTER_AUTHORITATIVE_CURRENT_2026-12-17.csv` in this folder (254 rows, one per ID; **the register of record was not edited**).

**Reconciliation of counts [R]:**
* The Enrichment audit register at `df5ed480`: 260 rows, 184 unique IDs (58 `D-*` and 126 `P2A-*`). Repeated IDs are appended status updates (P2A-107, 109-114, 119, 121-123 and others), which is why 260 rows are 184 findings.
* The `fixed-version` register as left by the Bulk Billing closeout (`9545bcf9`): 128 rows, 128 unique IDs (58 `D-*`, 13 `BILL`, 2 `BILL-ACT`, 33 `TOBS`, 22 `ACAD`).
* The two lineages share only the 58 `D-*` rows, and the latest status of all 58 is **identical** in both [R]. The `P2A-*` rows exist only in the audit branch; the `BILL/TOBS/ACAD` rows exist only in `fixed-version`. Union = **254 unique findings** = 184 + 70.
* Newer Finance, Paystack, Academic Integrity and Teacher Observation entries are therefore **preserved untouched**: they were copied from the `fixed-version` register as written, with `FROZEN_FINANCE_ENTRY_PRESERVED_AS_RECORDED` used for three rows (BILL-25, BILL-30P, BILL-31) whose status text is not mappable. No Gemini coordination was needed to avoid loss because the safest merge is an additive union and I changed no row's text. **Gemini should still confirm that no unpublished register edits exist on its side before the union is applied.**

**Method:** the latest row per ID is current. For `P2A-060..099` the authoritative source is the Historical Register Reconciliation (`1a61857d`); `P2A-100..126` use the explicit verdicts in the f347bdb4 §10 table, `35b445c6`, `02ae7f78` and the CI #80 report. Other rows are mapped from their last status text by a keyword rule, labelled `register last row (status text mapped; not re-examined in this normalisation)`. **That mapping is a mechanical view, not new evidence: no status was upgraded to closed without a verified source.**

**Disposition totals (254):** CLOSED_VERIFIED 165; CLOSED_SUPERSEDED 12; OPEN 26; REMEDIATED_AWAITING_CI_OR_VERIFICATION 23; PARTIAL 12; OWNER_DECISION_OR_ACCEPTED_LIMITATION 7; DEFERRED 2; WITHDRAWN 2; PENDING_CI_OBSERVATION 1; OPEN_BLOCKER 1; Finance rows preserved as recorded 3.
Not closed by source: 51 in the enrichment audit lineage, 19 shared `D-*`, 5 in the `fixed-version` lineage (Finance, frozen).

**Corrections made in the view:**
* **P2A-102 and P2A-103: CLOSED_VERIFIED**, basis `98869b00` SR checks (recorded in the f347bdb4 §10 table and the historical reconciliation as "Independently closed"). The register rows still read Open.
* Also stale in the register: P2A-101, 104-108, 110-119, 121, 124, 125 (closed or superseded in later reports; P2A-109 closed at `35b445c6`/`02ae7f78` rather than "Open blocker").
* Open blockers remaining in the view: **P2A-092 only**. P2A-126 is remediated-awaiting-CI.

**Recommended application:** replace the append-only duplicates by committing the view as an additive "current disposition" table plus one appended update row per corrected ID in `docs/CONSOLIDATED_DEFECT_REGISTER.csv`, on the audit branch, after Gemini's integration candidate is reviewed, so register changes never travel with code. Historical rows are never deleted.

## 5. Foundation findings classification (item 6)
Classes: **A** mandatory Phase A acceptance blocker; **B** targeted foundation correction; **C** external validation requirement; **D** deferred enhancement; **E** owner decision. None of the historical findings is treated as a blocker unless listed under A.

| ID | Sev | Class | Reason and next step |
|---|---|---|---|
| P2A-092 | Med | **A** | Needs the exact-SHA green CI (section 2) |
| P2A-126 | Med | **A** (until CI) | Accepted by diff; blocks only because the e2e job is red at `02ae7f78` |
| P2A-122 | Med | **A** (until CI) | Firefox must execute |
| P2A-098 | Low | **A** (observation) | Pass criterion is no INCONCLUSIVE in the final run; no retry added |
| D-031 | Med | **B** | Advertised capabilities of earlier engines without usable learner interfaces. Not Art Studio. Must be fixed or the capability de-advertised before those engines are activated; not a Phase A gate. Gemini build |
| D-058 | Low | **B** | Workbench sliders below 24 px (WCAG 2.2). Physics Workbench scope; add the automated target-size gate with D-040 |
| D-040 | Med | **B** | 591 of 3,488 controls under 24x24; shared with the workbench; schedule with D-058 |
| D-034 / D-055 | Med/Low | **C**, and **E** for Phases C/D | Stale for Art Studio: the NaCCA JHS Computing, JHS Mathematics and SHS Mathematics PDFs were measured and mapped (`f347bdb4` §4-6, `02ae7f78`). Still true for Python Academy, Logic Lab and Cambridge material, which need owner-supplied registered documents |
| P2A-116 | Med | **C** | Teacher validation, pilot-eligible if owner approves |
| P2A-123 | Low | **E** | Accept the 0.37 MB/run Chromium growth, or fund a 300-run plateau test |
| P2A-094 | Low | **E / C** | Safari/iPhone memory; owner accepts or supplies a device |
| P2A-087 | Med | **E** | Confirm P4 correspondence is formative |
| P2A-068 | Med | **C / D** | Cultural review; deferred while no cultural claim is made |
| P2A-063 | Med | **D** | Phase B-D wording, resolved by the roadmap approvals |
| P2A-022 | Low | **E** | Pyodide from a CDN without integrity (self-host or SRI) |
| D-049 | Med | **E** | AGENTS.md rule 3 versus 15 public fixtures |
| D-013 | Med | **E** | Engine version drift versus production (activation decisions) |
| D-014, D-016 | Med/Low | **B / D** | TypeScript debt (ratchet holds); player size |
| P2A-004, 036, 039 | High | **B** (mandatory before any learner release of those Game Zone / Junior features) | Not Phase A (Art Studio coding); verify on the emulator; High items must be closed before release of those modules |
| P2A-030 | Med | **B** | axe contrast/scroll-region findings on legacy surfaces |
| P2A-026, 054, 057, 058, Iteration 11 V4/V7/V8 | Med-Low | **D** | Phase C/D lesson-model upgrade |
| P2A-025, 024, 011, 012, 013, 016, 018, 019, 038 | Low-Med | **D** | Schedule with Phase C |
| **D-053** | **High** | **Outside Phase A; separate proposal** | Section 6 |

## 6. D-053 and procurement isolation (item 7)
Separate document: `D053_PROCUREMENT_ISOLATION_ASSESSMENT_AND_PROPOSAL.md` (read-only; no records accessed; no exploitation test). **Summary: D-053 is confirmed in the source of production candidate `29d3a7e7`, and the same source shows the identical unscoped read pattern on about 90 collections including `users`, `staff` and `parents`. High. Reported immediately.**

## 7. Original audit roadmap restored (item 8)
Independent audit roadmap (mine) is kept separate from Gemini's development roadmap (`docs/GEMINI_DEVELOPMENT_ROADMAP.md`).

| Step | Subject | Audit position |
|---|---|---|
| 5A | Mathematical evaluator, workspace, 10,000-case oracle | Audited and accepted foundation |
| 5B | Sorting and classification | Accepted; not production-activated |
| 5C | Measuring instruments | Accepted; not production-activated |
| 5D | Probability and statistics | Accepted after audit correction of renderer defects |
| 5E | Remaining geometry | Accepted; learner-facing completeness close-out was queued (D-031 family) |
| 5F | Primary number manipulatives | Developed; audit position per register |
| 5G | Physics workbench | CI e2e verified; target-size follow-up D-058 |
| **5H** | Visual Programming Studio, Art Studio, Grid Navigator, Game Zone | Active. **Phase A** Art Studio coding (this report). **Phase B** shared visual execution (step tracer and memory inspector). **Phase C** Python Academy guided discovery. **Phase D** Logic Lab visual reasoning **and Grid Navigator**. **Phase E** Scratch-style Game Zone, bounded and deterministic |
| 6 | Final foundation integration and verification | Planned; follows 5H |

**Grid Navigator and Turtle Graphics Block Mode.** The original 5H audit (`STEP_5H_CREATIVE_COMPUTATIONAL_AUDIT.md`) lists Grid Navigator (mandatory module A) and Turtle Graphics (mandatory module B). The latest placement in the roadmap (`f96c1250`) puts **Grid Navigator in Phase D** and delivers **Turtle Graphics through Art Studio Phase A** (turtle engine, nine projects, P4 block-to-Python correspondence labelled formative). **I found no roadmap line that places a full, separate Turtle Graphics Block Mode in a named phase [U].** The coordinator should either confirm that Phase A's formative P4 correspondence is the approved block-mode scope, or place a full Block Mode under Phase B (shared visual execution) or D. I record this as an open roadmap-placement question, not a defect.
Strategic references and cumulative authoring-kit requirements (`STEP_5H_CREATIVE_COMPUTATIONAL_AUDIT.md`, `INTERACTIVE_LESSON_AUTHORING_GUIDE.md`, `STUDENT_ENRICHMENT_STANDARD.md`) are unchanged by this report.

## 8. Independent integration acceptance criteria (item 5)
For Gemini's forthcoming integration candidate (to be reviewed against the frozen Phase A candidate `f96c1250` and the current accepted school-management baseline, production `29d3a7e7` on `fixed-version`). Method: synthetic environments only, diff-based preservation first, then targeted execution.

| # | Preserve | Objective check | Fail condition |
|---|---|---|---|
| I1 | Candidate lineage | `git merge-base`; integration tree vs `f96c1250` for every Phase A path; diff limited to declared integration files | Any undeclared change to Phase A paths |
| I2 | Educational package and parity | Blob of `docs/art-studio-phase-a-package.json` equal to `a62e9d29…` (SHA-256 `baf1d195…`); source-to-export parity script passes; projects, hints, MCQs unchanged | Any content byte change without a package-version bump and re-audit |
| I3 | Assessment and mastery | Turtle engine and grader blobs unchanged; 351-case replay and 186-case oracle rerun; mastery-state scenarios (11) rerun | Any false accept or a disclosed-answer path |
| I4 | Security and isolation | `python-runner.ts`, harness v3.2 (`644323b8…`), manifest and adversarial gate unchanged; five-job CI green on the integration SHA including Firefox; opaque-origin sandbox, CSP and validated messaging intact | Hash change, weakened CSP, skipped browser |
| I5 | Accessibility and performance | Mobile layouts at 360/768/1280; axe on Art Studio; p95 plain Python run under 4.5 s on the audit machine; memory test still bounded in WebKit | New violation or regression |
| I6 | School management | `finance`, `financials`, `accounts`, `attendance`, `admin`, `students`, `staff`, `dashboard/layout.tsx` have no import path to enrichment engines (`architecture-boundaries.test.ts`); files in those paths unchanged; rules tests (1,270 passing baseline) unchanged | Any import edge or rules change |
| I7 | CI coverage | Workflow file diff shows no job removed, no test skipped or weakened, required browsers unchanged | Reduced coverage |
| I8 | Backward-compatible lessons | Existing interactive-lesson JSON configurations validate unchanged against the authoring schema; `svg-sanitizer` and architecture-boundaries tests pass | Any prior config rejected |
| I9 | Policy | Student Enrichment still gated by `student-enrichment-release.ts`; no lesson JSON, solution pack or paid narration committed; nothing deployed or seeded | Release flag or content change |

## 9. Verified versus not verified
* **[R] in this session:** branch tips and ancestry; no CI for `f96c1250`; `f96c1250` diff scope and equality to the audited patch; blob equality of protected files; register counts and union; D-053 rule text at `29d3a7e7`.
* **[A]:** every educational score and dimension in section 3.
* **[U]:** whether production Firestore rules equal the repository file (rules deployment is separate from Vercel); roadmap placement of a separate Turtle Block Mode; Gemini's unpublished register edits.
