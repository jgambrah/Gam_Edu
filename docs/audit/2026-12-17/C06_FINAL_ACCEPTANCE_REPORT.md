# C-06 Consolidated Final Acceptance Report (Claude, Independent Auditor)

Date 2026-12-17. Labels: [R] reproduced by me, [C] reported by others, [U] unverified.
No production access or change, no `fixed-version` merge, no deployment, seeding, paid narration, Phase B work or Student Enrichment activation.

## 1. Remote identity and lineage [R]
All seven SHAs exist on origin. `fixed-version` is still `deb40ed8`.
| SHA | Branch | Lineage |
|---|---|---|
| `68fa6404` D-031 + P2A-087(a) | fix/d031-geometry-learner-completeness | descends from `f96c1250`; two commits since my C-05 review (`4bf17bdc`, `68fa6404`) |
| `7f59e6cd` D-058 | fix/d058-physics-touch-targets | unchanged since C-05 |
| `2201cb1b` foundation successor | integration/foundation-successor-on-deb40ed8 | merges `deb40ed8`, `7f59e6cd`, `68fa6404`, plus a workflow-wiring commit; contains `f96c1250`; does NOT contain old D-053 `82c42f41` |
| `fdfa6fa9` D-053 | fix/d053-least-privilege-finance-remediation | contains `deb40ed8`; 10 files vs baseline, all D-053 |
| `3bad9259` G-06 continuity | docs/g03-continuity-... | docs |
Every changed path in `2201cb1b` vs `deb40ed8` is explained by the D-031/D-058 lines (0 unexplained). No school-management file is changed. No D-053 file is present. The only rules change in `2201cb1b` is the accepted Phase A P2A-007/037 art-quests read rule, identical in the root and mirror files.

## 2. CI [R]
- Run #153 (id 50057663537) on `2201cb1b`: automatic push run, checkout SHA `2201cb1b` on every job, **all 7 jobs success**: verify (security/architecture tests, full unit suite, TypeScript ratchet), academic-integrity-gate, rules, e2e-academics-app-emulator (real Next.js routes with Auth + Firestore emulators, desktop/tablet/mobile viewports), e2e-physics-workbench, e2e-python-sandbox, e2e-python-sandbox-adversarial.
- Evidence artifacts exist (academics-app-emulator 3.5 MB, python-sandbox, adversarial, physics). Downloading needs a repository token, so I could not open them [U]. Job conclusions and step results are API-verified.
- Browser scope: the CI runs Chromium only (viewport emulation for tablet/mobile). Firefox, WebKit and real Safari/iOS are not covered by any run and I could not run them locally [U]. This stays a pilot-stage validation, not a CI claim.
- `f96c1250`: 0 runs. `68fa6404`, `7f59e6cd`, `fdfa6fa9`: 0 runs (their branches are not in the push list).
- Proposed documented supersession (for coordinator/owner to record, not done by me): the D-031, D-058 and frozen-candidate CI requirements are superseded by run #153 because `2201cb1b` contains each of them, the Phase A paths differ from `f96c1250` only by the D-031/D-058 deltas, and the run is stronger (7 jobs including the academic browser job that was skipped in #148). **P2A-092 is not closed by me**; it becomes closure-eligible once that supersession is recorded.
- D-053 has no CI: its branch is not in the workflow list. Owner/coordinator action: dispatch `foundation-verification.yml` on branch `fix/d053-least-privilege-finance-remediation` (workflow_dispatch is enabled), or add the branch to the push list.

## 3. D-031 `68fa6404`: ACCEPTED [R]
Delta (5 files, +76/-8): Step 4F fixtures set `interactionMode: exploration` on the three slides; a hint callback; outcome labels; the Pen Up grader; a test. 
- Step 4F compatibility: geo-s10, geo-s11 (cyclic) and geo-s11 (tangent-radius) are explicitly exploration, so previously authored exploratory lessons keep their live readouts. Tangent-radius is classified as guided/recall, labelled "[Guided Exploration — formative observation, not independent mastery]".
- Default deduction passes show "[Independent Deduction]"; passes after opening hints show "[Guided Completion (hints used) — formative practice, not independent mastery]". This closes my earlier F6 gap (guided vs independent distinguishable).
- Reset clears the hint flag; reassessment starts independent again (reviewed in code and spec; spec also re-asserts no disclosure after Reset).
- Arbitrary-configuration alternate-segment feedback: new unit test added (closes my C-05 recommendation).
- Tests: Art Studio plus construction-lab vitest 19 files / 302 passed; geometry-d031 and physics specs 9/9 on desktop-chromium, tablet and mobile-360 (Chromium).
- Target size: the "-5°" control and every other construction-lab control on g5e-s12 measured at 360, 768 and 1280 px: nothing under 44x44. F7 is closed.
- Residual minor: the pilot circle-theorem lessons that are assessments rely on the default; authors must keep exploration for formative slides only. No regression evidence against any accepted capability.

## 4. P2A-087: component 1 CLOSED, component 2 OPEN
1. Ineffective Pen Up condition: closed [R]. The grader now needs at least one drawn segment and the pen up at the end, with distinct feedback. Only P4 and its transfer use `requirePenUpAtEnd`; their starters and transfer starters end pen-down and the solutions end pen-up (asserted by new tests, 302 pass). The change is confined to `turtle-engine.ts` (9 lines); no pilot project, package or Art Studio v1.9 file changed (diff vs `f96c1250` is that single file) [R]. Legitimate solutions still pass.
2. One MCQ credited to several objectives: **unresolved** [R]. P4's conceptual check and reassessment check still list objectives [1, 2]; the exported map credits objective 2 only through "conceptual" evidence from that single item type. Gemini did not claim to fix it.
Do not close P2A-087. Options for the owner: (a) accept as a documented formative limitation for the pilot, with the objective-2 claim relabelled "indicative"; (b) require a second independent item for objective 2 before wider release. I recommend (a) for the pilot only.

## 5. Integrated foundation `2201cb1b`: ACCEPTED, technical gates met
Preserves `deb40ed8` and its four school-management commits, the accepted Phase A Art Studio content, D-031, D-058, the authoring-kit files, and Student Enrichment gating (no release-flag change). D-053 is excluded. CI evidence above; my local results on the same code lines: 302/302 art-studio+construction-lab, 9/9 geometry+physics specs per project. I did not rerun the full 316-test unit suite or the TypeScript ratchet locally; CI #153 `verify` passed both [R via API].

## 6. D-053 `fdfa6fa9`: verified scope extended; NOT closed
[R] Full emulator suite on the new candidate with Java 21: **24 files, 1387 passed, 1 skipped, exit 0**; reproduces the reported number. Root and mirror rules are identical.
- G1 (matrix) improved: a generated collection-by-role matrix over the 12 finance-only collections and the shop-staff collections, with same-school, cross-school, unstamped, storekeeper, cook, teacher, parent, student and unauthenticated cases. Satisfies the matrix requirement for rules behaviour.
- G3 improved: `inventory/{id}/transactions` and `school_shop_items/{id}/transactions` now require shop staff plus parent-document school match. The remaining unscoped catch-alls are outside finance and tracked under G5.
- G4: Cook and Mess Manager confirmed excluded, with negative assertions.
- G2: partially satisfied. The tests prove the exact client query shapes (budget_items, storefront, parent orders, payroll runs, bundles) are allowed and wrong shapes denied. That is query compatibility only. No finance, shop or payroll page was run end to end as an authenticated user against the emulator [U]. Tests use custom-claim auth; the profile-document fallback path is not exercised for the new matrix [U]. Keep G2 open.
- S1: largely met. The script now reports total, valid non-empty string, empty string, explicit null and absent-or-other-type, labels the global catalog, and has a read-only dry run (I executed only the dry run: 84 count queries, no document reads, no Firestore access, double confirmation required). Residual: absent and non-string types still share one column, and format validity does not prove the school exists; documented as limitations. Subcollections are excluded.
- G5 (wider personal data, unrestricted writes, operational catch-alls) and G6 (legacy completeness measurement, not run) remain OPEN. Neither requirement is satisfied. No production assessment was done.
- Production: needs owner approval for rules/index deployment and for the aggregate run (exact project, collections, 84 count queries, roles/datastore.viewer, integer-only output).

## 7. Disposition summary
**Mandatory blockers (Phase A exit):** (1) P2A-087 component 2 needs recorded disposition; (2) P2A-092 needs the recorded supersession by run #153; (3) owner dispositions for P2A-123 and P2A-094 (my earlier recommendations stand: accept for pilot, re-measure Chromium memory over longer runs, device check for iOS).
**Accepted corrections:** D-031 (all F1-F7), D-058, foundation successor `2201cb1b` (technical), P2A-087 component 1.
**Proposed owner dispositions:** P2A-087(b) accept as limitation; P2A-123/094 accept for pilot; supersession of intermediate CI requirements.
**Pilot-stage validations:** teacher confirmation (P2A-116), Firefox/WebKit/Safari/iOS, real-device touch use, classroom use of guided vs independent labels.
**Deferred enhancements:** D058b; AAA 44px elsewhere in geometry/measurement controls; absent-vs-non-string split in the S1 script.
**D-053 (separate track, not a Phase A gate):** G2, G5, G6 open; CI dispatch needed; production deployment blocked.

## 8. Exit statement
Phase A is **technically complete but not yet administratively exit-complete**: the integrated successor passed all 7 CI jobs, but P2A-087(b), P2A-092 supersession and the P2A-123/094 dispositions need recorded decisions. Once those are recorded, Phase A may be declared exit-complete. **Phase B may be authorised for planning and design now, conditional on those records; Phase B implementation must not start before them, and none of it touches D-053 or production.** Production restrictions are unchanged: Student Enrichment remains Under Construction, manual Vercel promotion only, no rules deployment.
