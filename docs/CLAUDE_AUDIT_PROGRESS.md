# Claude Audit Progress (Independent Auditor and Corrective Engineer track)

Supersedes `docs/audit/2026-11-28/AUDIT_PROGRESS.md` (preserved unchanged). Gemini's progress is in `GEMINI_DEVELOPMENT_PROGRESS.md`.

## Checkpoint 1 — complete (`01ed818a`, pushed 2026-11-28)
Baseline; math oracle reproduced; 37 adversarial math cases; exhaustive cube-net verification (35 hexominoes, 11 fold); statistics maths and chart renderers; SVG sanitiser (+20 vectors, 1,500 fuzz payloads); API route sweep; 9 defects fixed (D-001…D-009); reports and AUDIT-1 kit.

## Checkpoint 2 — complete (see git log on `fixed-version` after `01ed818a`)
| Priority | Work | Outcome |
|---|---|---|
| P1 | **Python execution security** | D-010 reclassified **High** after a real-browser demonstration (cookie-bearing authenticated same-origin fetch, cross-origin exfiltration, IndexedDB auth read). Fixed with an opaque-origin sandboxed iframe + CSP + validated messaging + limits + fail-closed. Pre-existing `strictInput` bug (D-020) found and fixed |
| P1 | SQL and pseudocode | 28 adversarial tests; one defect (D-021 huge ARRAY froze the page) fixed |
| P2 | Firestore/Storage emulator | **BLOCKED locally (no Java)**; rules job added to CI; new rules test for the Ask Teacher counters (D-028) |
| P2 | Ask Teacher | Server authorisation, bounds and a Firestore-backed shared per-user/per-school cap (fails closed) (D-009) |
| P2 | Dependencies | Clean `npm ci` in an isolated checkout reproduced the lockfile (1,296 packages); `npm audit` triaged (D-025…D-027); tested `next` patch branch (see report) |
| P3 | Build and TypeScript | `next build` exit 0; errors categorised; 4 runtime ReferenceErrors fixed; 423 → 351; ratchet + plan |
| P4 | Scientific verification | Chemistry, biology, circuits independently verified; no defects |
| P4 | Statistics follow-up | Proportional pictogram part-symbols; readable tall dot stacks (D-005) |
| 11 | Oracle and CI | Honest counts, failing exit code, CI gate, `foundation-verification.yml` (D-012, D-022) |
| 16 | Hub pages | `clubs` kept reachable with Under-construction badges; `resources` is not Student Enrichment (D-017) |
| — | Coordination | Seven coordination documents, AGENTS.md and the Standard updated; v2.4 cumulative kit |

## Checkpoint 3 — substantially complete, resumed after the usage-limit reset (branch `audit/cp3-resume`; full detail in `docs/audit/2026-11-29/CHECKPOINT_3_REPORT.md`)
Baseline: `3504c444` (PCV-1 Refinement 3 live, CDN v103) then reconciled with Gemini's Step 5G push `9472230f` (merge was clean). Audit work was done in a separate worktree and did not touch Gemini's active files.

| Area | Outcome (EXECUTED unless marked) |
|---|---|
| PCV-1 chemistry (atomic, ionic, covalent, VSEPR, equation balancing) | Independent oracle (own Aufbau, ionic charge balance, Lewis/formal-charge, VSEPR vectors, exact-rational balancer): **84 engine + 45 published-content checks, 0 defects** (`chemistry-independent-oracle.test.ts`, `pcv1-content-independent-audit.test.ts`) |
| Dynamic learner workflows | Real-browser workflows on the actual enriched lesson JSON, Chromium + WebKit + 360px: **6/6** (wrong-state feedback, clamping, simplest-ratio, undo/reset, example switching, keyboard, focus restoration, Explore Further isolation) |
| Scoped capability activation | **Verified:** omitted/understated/production-level `minEngineVersion` on measurement, data-stats, geometry, number-manipulative and Step 5G physics cannot be published; activated chemistry still publishes (`capability-gate-bypass-audit.test.ts`) |
| Measuring instruments (D-030) | **20/20** in Chromium and WebKit |
| Step 5F primary number manipulatives | Money DP, clock and regrouping verified correct; **D-056 fixed** (evaluators accepted invalid input as Verified) |
| Accessibility (D-038..D-042) | Gemini's 5E-A fix verified partial; **CP3 completed it** (contrast D-047, ARIA D-057, 24px targets). After fixes: **0 automated WCAG A/AA violations on 184-194 slides** in Chromium, 360px and WebKit. Automated only — no screen reader used |
| Core school management | D-023/D-024 fixes re-read; **D-054 fixed** (historical bills lost supplier name); **D-053 found** (`vendors`/`purchase_orders` not tenant-isolated) — proposal only, rules not changed |
| Dependencies | `next` 15.5.29 integrated; remaining advisories triaged by exposure (see report) |
| Build/test gates | See report: full suite, TypeScript ratchet (new rule: no undeclared names in shipped code), lockfile, production build, 16-check production smoke |

**Not examined in checkpoint 3 (carried forward):** NaCCA/Cambridge source documents (D-034), real screen-reader and physical-device/real-Safari testing, performance/memory measurement, publication/rollback lifecycle, jsPDF 4.x compatibility, deep zod/genkit exposure review, per-school Firestore data audit, Step 5G workbench scientific verification (only its publication gate was checked).

## Not examined in checkpoint 2 (moved to checkpoint 3)
Browser/mobile/accessibility verification of the gated pilot routes (D-033), measuring-instrument rendering (D-030), curriculum evidence (D-034), performance measurement beyond build output, publication/rollback lifecycle, Safari/Firefox Python sandbox (D-035), geometry learner-facing completeness (D-031, Gemini close-out first).

## Next assignment
Checkpoint 3 per `CLAUDE_AUDIT_ROADMAP.md`. Does not start Gemini's Steps 5F/5G/5H/6.

## Teacher Observation acceptance audit — candidate `8e751f58` (2026-12-15, branch `audit/teacher-observation-8e751f58`)
Report: `docs/audit/2026-12-15/TEACHER_OBSERVATION_ACCEPTANCE_AUDIT_8e751f58.md`. Defects TOBS-01…21 (5 High, all fixed: report XSS, lesson-plan self-approval via rules, missing review state machine, `undefined` Firestore writes that broke Resubmit, closing drafts bypassing release). Independent exact-rational scoring oracle: 100% agreement after the rounding fix (1/6000 before). Recommendation: candidate not accepted; corrective successor **conditionally accepted** pending CI/emulator run, owner UAT, GEMINI_BUILD TOBS-15/16 and owner decision TOBS-17. No merge, deployment or promotion.

## Teacher Observation final successor acceptance: Gemini candidate `5ed75f6d` (2026-12-15, branch `audit/teacher-observation-final-5ed75f6d`)
Report: `docs/audit/2026-12-15/TEACHER_OBSERVATION_FINAL_SUCCESSOR_ACCEPTANCE_5ed75f6d.md`.

**Candidate:** not accepted as submitted. **TOBS-22 (High):** supervision authority was read from self-writable `users` fields, plan fields and finance-writable `schoolSettings`.

**Fixes in the successor:**
- Server-only `observationSupervisionAssignments`, plus a Director-only Supervision Settings tab and API (audit-logged).
- **TOBS-23:** dashboard denominators and filters.
- **TOBS-24:** transactional PATCH writes, so concurrent corrections no longer drop history.
- **TOBS-25:** teacher progress without re-acknowledgement.
- **TOBS-26:** scoped Lesson Plan review queue.

**Verification:**
- TOBS-01..13 remain closed; TOBS-14..20 closed after these fixes.
- Oracle: 100% (8,000 new four-preset cases plus 24 successive corrections).
- Tests: observation 60/60; full suite 4,499/4,499.
- TypeScript: identical error set (406).
- Rules emulator suite green in CI on `5ed75f6d` (run 49518111847).
- PDFs: page numbering verified with the browser footer disabled.

**Open:**
- TOBS-21: successor CI dispatch; owner browser and device UAT.
- TOBS-27 (High, pre-existing core `users` rule role escalation): JOINT_REVIEW.
- TOBS-28 and TOBS-29: Low.

Student Enrichment Phase II not started.

## Final closeout: TOBS-27 core role security (`8a7c90c5`) and Teacher Observation TOBS-28/29 (`21202af0`), 2026-12-15
Report: `docs/audit/2026-12-15/CORE_ROLE_SECURITY_AND_TEACHER_OBSERVATION_CLOSEOUT_ACCEPTANCE.md`.

**Workstream A.** Gemini's rules and `/api/staff/role` are sound, and CI is green on `8a7c90c5` (emulator included). New defects:
- **TOBS-30 (High):** an Administrator could take over a Director's account through password reset or by viewing a temporary password.
- **TOBS-31 (Medium):** concurrent deactivations could remove the last Director.

Fixed in `audit/core-role-security-8a7c90c5`.

**Workstream B.** New defects:
- **TOBS-32 (Medium):** management could forge or relabel teacher progress.
- **TOBS-33 (Medium):** no amendment screen, no re-acknowledgement from the screen, and histories truncated at 20.

Fixed in `audit/teacher-observation-closeout-21202af0`, which includes A.

**Verification:**
- Oracle 100%.
- Full suites: A 4,456; B 4,525.
- TypeScript: identical error sets.
- Build: 188/188.
- Successor CI, owner UAT and rules deployment outstanding.

Student Enrichment Phase II not started.

## Urgent academic reporting correction: Gemini `d9a6b6b5` (2026-12-15, branch `audit/academic-report-integrity-d9a6b6b5`)

- **Integration:** merged without conflict onto `fixed-version` `9844b42b` (merge commit `5e596174`). Gemini's branch is untouched.
- **ACAD-01 (accepted):** Gemini's fix stops saved Report Card rows from being scored as fake 'Test 1' marks out of 100.
  - Reproduced on the baseline engine: Basic 4A RME should be 46/32/78. After the student's own card was saved it showed 62; after only a classmate's card was saved, 51.
  - Fixed: with the change, 46/32/78 (grade B) holds whichever cards are saved.
- **ACAD-02 (CLAUDE_FIX):** floating-point rounding made exact .5 results round down (for example, an exam of 57/100 at 50% gave 28 instead of 29).
  - Fixed with exact half-up rounding in the shared scorer.
  - Checked against an exact-rational oracle over 2,592 combinations.
- **Snapshots:** `academic_report_snapshots` documents are disposable caches.
  - Cloud Functions clear them at rollover and in term management.
  - Official records (`report-cards`, `term_report_cards`) and Gradebook marks are never written by the page.
  - Version 4 rejects v1–v3 caches, active or archived, and they rebuild on the next view by an administrator.

## Academic Calculation Integrity Phase 2: checkpoint 0, independent baseline (2026-12-15, branch `audit/academic-integrity-phase-2`)

- **Baseline:** `fixed-version` `3cefe0cb`. Gemini's Phase 2 branch did not exist yet; nothing of Gemini's was touched.
- **Oracle:** `src/lib/__tests__/audit-academic-oracle-p2.test.ts` compares the live scorer with exact BigInt rational arithmetic and written policy: 21,253 comparisons (target 10,000), with no discrepancy.
  - Includes the grade scales, BECE and weight resolution.
  - Four tests are marked `it.fails` to record confirmed defects.
  - Full reference formulas and policy gaps for the owner are in `docs/audit/2026-12-15/ACADEMIC_PHASE2_BASELINE.md`.
- **New findings (register):**
  - ACAD-03: historical configuration, open.
  - ACAD-04: duplicate legacy scorer.
  - ACAD-05: invalid marks.
  - ACAD-06: rank policy (owner).
  - ACAD-07: no CI gate.
  - ACAD-08: published-card changes untraced.
  - None is High or Critical.
- ACAD-01 and ACAD-02 remain closed.

## Academic Calculation Integrity Phase 2: checkpoint 1 review (2026-12-15, branch `audit/academic-integrity-phase-2`)

- **Reviewed:** Gemini `be449b99` (specification only, 5 documentation files, baseline `3cefe0cb` verified). Report: `docs/audit/2026-12-15/ACADEMIC_PHASE2_CHECKPOINT1_REVIEW.md`.
- **Canonical mapping applied** (audit refs: 04 to 05, 05 to 08, 06 to 11, 07 to 12, 08 to 09; ACAD-03 unchanged and High).
- **New:**
  - ACAD-13 (High): term unlock deletes frozen official report cards. Confirmed against `requestTermUnlock` with an in-memory fake database.
  - ACAD-14 (Low): CSV exports a recorded zero component as blank.
  - ACAD-15 (Medium): average ranking has no completeness gate.
- **Verified Gemini's ACAD-04, 06 and 07** against the code.
- **Specification feedback:** 10 historical-configuration points (H1 to H10), 5 contract points (C1 to C5), 4 roadmap points (R1 to R4).
- **Tests:** `audit-academic-p2-cp1.test.ts` (31 tests) holds the unlock, snapshot, ranking and missing-versus-zero groups. The valid-input oracle is unchanged at 21,253 comparisons. Acceptance is reported per group, not as one aggregate.

## Academic Calculation Integrity Phase 2: checkpoint 2 acceptance audit (2026-12-15, branch `audit/academic-integrity-phase-2`)

- **Audited:** Gemini `da553de3ae9169dffde0741a9b81419a7784233e` (parent `be449b99`, 17 files verified). Report: `docs/audit/2026-12-15/ACADEMIC_PHASE2_CHECKPOINT2_ACCEPTANCE.md`.
- **Verdict:** Checkpoint 2 NOT ACCEPTED as complete. Mathematics accepted (21,256 oracle comparisons, no regression). ACAD-13 core fixed, residual ACAD-16 (High). ACAD-03 remains High and unwired (no production caller of the period-config library).
- **New:** ACAD-16 (High), ACAD-17 (Medium), ACAD-18 (Medium) added to the register. ACAD-04, 06, 08, 09, 10, 11 and 15 are each partly integrated; see the report tables.
- **Tests:** `audit-academic-p2-cp2.test.ts` (64 tests, 22 of them `it.fails` requirements). The 7 Checkpoint 1 expected-failure flips are the proof of the fixes and are re-asserted in the Checkpoint 2 file.

## Academic Phase 2, Checkpoint 3 acceptance audit (candidate 1637e096)
- **Verdict:** NOT ACCEPTED. Report: `docs/audit/2026-12-15/ACADEMIC_PHASE2_CHECKPOINT3_ACCEPTANCE.md`.
- **Fixed and verified:** ACAD-16 (archive failure now aborts unlock), archive preservation, transactional revisions, validator wiring, shared ranking.
- **New:** ACAD-19 (High: snapshot invalidation matches nothing with production ids), ACAD-20, ACAD-21. ACAD-03, 08, 09, 11, 13, 14, 15, 17, 18 PARTIAL.
- **Tests:** `audit-academic-p2-cp3.test.ts` (41 tests, 12 `it.fails`). Clean regression: 4,644 tests pass, process exit 1 (unexplained). TypeScript ratchet 407 > 351 (red). Functions build matches committed lib. Rules emulator and browser checks not run.

## Academic Phase 2: final successor audit (candidate bade6348)
- **Verdict:** NOT YET ACCEPTED. Report: `docs/audit/2026-12-15/ACADEMIC_PHASE2_FINAL_SUCCESSOR_AUDIT.md`.
- **Fixed and verified:** ACAD-17, ACAD-19, ACAD-21. **Partial:** ACAD-03, 08, 12, 13, 14, 18, 20. **New:** ACAD-22 (self-asserted bonus flag in rules).
- **Tests:** `audit-academic-p2-cp5.test.ts` 34/34 on the candidate. Gate local pass (95). Full vitest 4,651 pass, 0 failed, exit 1 unexplained. Emulator and authenticated browser not run.

## Academic Phase 2: acceptance preparation (candidate ba13dff7)
- ACAD-22 mechanism fixed (settings-authoritative bonus), not closed: finance roles can change the policy field; no emulator proof. Report: `docs/audit/2026-12-15/ACADEMIC_PHASE2_ACCEPTANCE_PREPARATION.md`.
- New authoritative suite `audit-academic-p2-acceptance.test.ts` (50 tests: 41 positive, 9 ledgered `it.fails`) and `ACADEMIC_ACCEPTANCE_LEDGER.json`. CP1-CP5 kept as unmodified evidence.

## Academic Phase 2: coordinated acceptance (candidate e739fd85)
- ACAD-20 fixed and behaviourally verified. ACAD-03/13/18 source-verified (partial). ACAD-22 open: rules unchanged, finance roles can still change `allowBonusMarks`. ACAD-14 is REST-level, not interactive.
- Acceptance suite 48/48 (43 positive, 5 ledgered it.fails). Report: `docs/audit/2026-12-15/ACADEMIC_PHASE2_COORDINATED_ACCEPTANCE.md`.

## 2026-12-16 — Academic Phase 2 final acceptance integration

Frozen candidate `d9b05a041b911fc3ed52a722d710e9df0441f55a` on `audit/academic-integrity-phase-2-final` (from Gemini `d83b8e45`). Foundation Verification #133 is green in all six jobs. ACAD-01–22 are reconciled in the register as FIXED_VERIFIED_FINAL, and two new defects found by the signed-in browser workflow (ACAD-23 Master Sheet ranked-row crash, ACAD-24 Version History revision query) are fixed. The gate now covers 7 suites with 170 tests, 9/9 negative controls, and zero `it.fails`. Report: `docs/audit/2026-12-15/ACADEMIC_PHASE2_FINAL_ACCEPTANCE.md`. No merge, promotion, deployment or live data change.
