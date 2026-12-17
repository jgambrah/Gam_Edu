# C-07 Phase A and Foundation Acceptance Certificate (Claude, Independent Auditor)

Date 2026-12-17. Labels: [R] reproduced by me, [API] read from the GitHub API, [C] reported by others, [U] unverified.
No production access or change, no `fixed-version` merge, no deployment, seeding, paid narration, Phase B work or Student Enrichment activation.

## 1. VERDICT
- **Candidate `b3c4d515ae193d6b471daeff18cf06d930c36a23`: the code, content and CI foundation is ACCEPTED.**
- **Phase A exit: NOT YET CERTIFIED. One mandatory blocker remains (B1), and it is documentation only:** Authoring Kit v2.10 contains guidance that does not match the runtime (section 5). It needs a four-item correction to two kit files, a regenerated manifest and checksums, and a new zip hash. No application code, rules or CI change is needed.
- **Phase B:** once B1 is closed and the coordinator and owner have reviewed this certificate, I recommend Phase B commencement. I recommend it not before, because the kit is the authoring contract that Phase B lessons will be built from. Phase B implementation has not started and must not start until the owner explicitly authorises it.

## 2. Exact checkpoints [R]
| Role | SHA | Branch |
|---|---|---|
| School-management baseline | `088b724c` (= `origin/fixed-version`) | fixed-version |
| Previous integrated foundation | `2201cb1b` (run #153, 7/7) | integration/foundation-successor-on-088b724c |
| P2A-087 Option A, Art Studio v1.10 | `bc06c49a` | fix/p2a087-art-studio-v110 |
| **Final foundation successor** | **`b3c4d515`** | integration/foundation-successor-on-088b724c |
| D-053 (separate, excluded) | `fdfa6fa9` | fix/d053-least-privilege-finance-remediation |
| Gemini G-07 continuity | `cd40449d` | docs/g03-continuity-d053-design-phase-b-plan |
| My continuity records | `79fb59ad`, `f4071ce7`, this commit | audit/office-c02-continuity-2026-12-17 |
`b3c4d515` descends from `088b724c`, `2201cb1b`, `bc06c49a`, `68fa6404`, `7f59e6cd` and `f96c1250`. It does not contain `fdfa6fa9` or the old D-053 `82c42f41`. Its changes against `088b724c` are only the Phase A, D-031, D-058 and P2A-087 lines plus the v2.10 kit zip; none touches finance, accounts or school-management code, `student-enrichment-release.ts` is unchanged (gating preserved), and the only rules difference from the baseline is the previously accepted Phase A art-quests read rule. Production gating is therefore preserved.

## 3. CI [API]
Run #155 (id 50066643092), push, branch integration/foundation-successor-on-088b724c, head SHA `b3c4d515`, completed success. All 7 jobs success on that exact SHA: verify, academic-integrity-gate, rules, e2e-academics-app-emulator (executed, not skipped), e2e-physics-workbench, e2e-python-sandbox, e2e-python-sandbox-adversarial. The workflow change in `b3c4d515` only adds the new branch name to the push list and to two `if:` conditions; no job, step or requirement was removed or loosened [R, word-diff].
**Established browser coverage (accurate record):** Chromium only: desktop 1280, tablet 768, mobile viewports by emulation. Firefox, WebKit and physical Safari/iOS are not covered by any run. Artifact contents (academics-app-emulator, python-sandbox, adversarial, physics) were not downloadable by me without a repository token and remain unread [U]. Job and step conclusions are the evidence.
Local reproduction on `b3c4d515`: 315 of 317 tests passed in a combined run; the two failures were ArtCodingStudio tests that took 6 to 11 seconds under parallel load and hit the default timeout. The same file run alone passes 6/6, and CI `verify` passed the full suite, so I classify them as local load timeouts, not regressions [R].

## 4. P2A-087: CLOSED (both components)
Component 1, ineffective Pen Up condition [R]: the grader needs at least one drawn segment and the pen up at the end; the empty-program negative control fails; P4 starters end pen-down and solutions end pen-up.
Component 2, one MCQ credited to several objectives [R]: P4's Pen Up check and reassessment now credit only objective 1; a dedicated `additionalConceptualChecks` item (`python-loop-correspondence`) with its own fresh reassessment credits only objective 2 (Repeat 6 to `for _ in range(6):`; reassessment Repeat 8, forward 50, left 45 to `range(8)`). All four items have one unambiguous correct option, no option reaches 105 characters, and no P4 concept text leaks the 60° answer.
My independent UI controls (run, then deleted; not committed): the loop check alone leaves conceptual mastery incomplete and independent mastery false; a wrong Pen Up answer stays not-yet; exhausting the loop check discloses its explanation and it can no longer count as independent; its state survives a project switch and is unchanged by Restore Starter; only P4 carries `additionalConceptualChecks` (all other eight projects have none) [R]. Both checks are required in the code path (`conceptualMastered` requires the primary pair and every additional check; `independentMasteryEarned` also requires transfer). I did not drive a full P4 transfer solve through the UI; that conjunction was verified by code reading and by Gemini's test [U-partial].
Art Studio v1.9: `docs/art-studio-phase-a-package.json` is byte-identical to the frozen `f96c1250` blob (`baf1d195...`) [R]. v1.10: valid JSON, schema `art-studio-phase-a/1.10`, supersedes 1.9, 9 projects and Free Draw templates equal to v1.9, the 8 unrelated projects deep-equal to v1.9. I regenerated the export from source with the committed exporter in a scratch checkout: every project field equals v1.10 except P4's `objectiveAssessmentMap`, which v1.10 enriches with `conceptualCheckId` (correct values), and metadata fields. Content parity: confirmed.
Hash convention [R]: the reported v1.10 hash `0532f326...e17d3` matches the Windows CRLF working-copy bytes (118,825 bytes, the same bytes embedded in the kit). The git blob is stored with LF endings and hashes to `5858acbd...77a`. Both are the same document. Record the hash together with its line-ending convention.
Non-blocking finding E1: the committed exporter `scripts/art-studio/export-phase-a-package.ts` still emits schema 1.9 and writes `docs/art-studio-phase-a-package.json`, so running it would overwrite the frozen v1.9 file, and no committed generator produces v1.10's `conceptualCheckId` map. v1.10 was therefore produced outside the repository's tooling. Correctness is unaffected; the reproducibility gap must be fixed before Phase B relies on the exporter.

## 5. Authoring Kit v2.10: structure ACCEPTED, guidance NOT accepted (blocker B1)
Verified [R]: zip hash `f5b4b17b...db75` matches the reported value; the v2.9 zip is unchanged (`14cbb7ae...0b`, identical to the `f96c1250` blob and its `.sha256`); all 175 v2.9 files are present and only `MANIFEST.json` and `CHECKSUMS.sha256` differ; five new resources exist; `CHECKSUMS.sha256` lists 179 files and all hashes verify with none missing; the manifest says kit 2.10, supersedes 2.9, `preservedV29ZipSha256` correct, 178 files; the embedded v1.10 package is byte-identical to the CRLF source. Phase B is stated as planning only, not implemented. Exploration, deduction, guided and independent labels match the runtime strings. Minor: no `.sha256` sidecar was committed for the v2.10 zip.
**B1, guidance defects (all verified against the code):**
1. K1: the addendum names an engine `geometry-workbench` and a component `GeometryWorkbench`. Neither exists in `src`. The real identifiers are labKind `geometry-constructor` inside `construction-lab`, component `GeometryConstructorLab`.
2. K2: `VALIDATION_AND_ACCEPTANCE_CHECKLIST.md` gives `npx playwright test tests/e2e/geometry-d031.spec.ts` and `.../physics-workbench.spec.ts`. The real paths are `tests/e2e/engines/geometry-d031.spec.ts` and `tests/e2e/engines/physics-workbench.spec.ts`.
3. K3: the checklist gives `npm run check:tsc-ratchet`. No such script exists. CI runs `node scripts/audit/tsc-report.mjs --ratchet`.
4. K4: `examples/geometry-exploration-vs-deduction-examples.json` is not a valid configuration: it uses `givenAngleDeg`, an object-valued `fixedAnglesDeg` and a slide id `g5e-s12-alternate-segment`. The runtime schema takes `fixedAnglesDeg` as an array of angles (for example `[270, 30]`) and the alternate-segment slide is `g5e-s03`. An author copying it would fail validation.
5. K5 (wording, same edit): the addendum table marks `[Independent Deduction]` as "Independent Mastery: Yes". The geometry engine only prints that label and records no mastery; it should read "labelled independent evidence, not recorded as a mastery state".
**Minimum corrective action:** edit those items in the addendum, checklist and example file (patch list in `C07_KIT_V210_CORRECTION_LIST.md`), regenerate `CHECKSUMS.sha256` and `MANIFEST.json`, produce the corrected zip, add its `.sha256` sidecar, keep v2.9 and the already-reviewed v1.10 file unchanged. I will verify the correction in one short pass. It needs no application code change and no rules or CI change.

## 6. Accuracy and educational quality
Denominators are the items I verified, not new external ratings. No score is given for teacher, learner, cultural-expert or supported-browser validation, which have not been performed.
| Dimension | Result | Denominator |
|---|---|---|
| P4 concept-check answer accuracy (one correct option, mathematically and programmatically right) | 100% | 4 of 4 items |
| P4 objective alignment (each item credits only its own objective) | 100% | 4 of 4 items |
| P4 answer non-disclosure (no 60° leak, no option 105 characters or longer) | 100% | 4 of 4 items |
| Package schema validity and v1.9/v1.10 parity | 100% | 9 of 9 projects, 3 of 3 Free Draw templates |
| Programming accuracy (Python loop equivalences, Pen Up grader with positive and negative controls) | 100% | 2 of 2 equivalences; grader tests passing |
| Geometry answer accuracy (my C-05 probe) | 100% | 8 theorem slides at 4 marker positions in 2 modes, no wrong accept or leak |
| Locus mathematical accuracy (my C-05 sweep) | 100% | 4000 random points plus axis and non-axis controls |
| Unchanged Art Studio content (8 projects) | carried from earlier accepted audits | byte-equal to the previously accepted v1.9 content |
Mathematical, programming, answer and schema accuracy are 100% on everything I re-verified. The more-than-95% requirement for the broader educational-quality dimensions is met only by carry-forward of previously accepted scores for byte-identical content; I did not re-score them and the P4 changes are covered by the table above. Kit guidance accuracy is below 100% until B1 is corrected.

## 7. Owner-approved dispositions (recorded, not re-requested)
- P2A-087 Option A: approved and now independently verified; **CLOSED**.
- P2A-092: supersession of the `f96c1250`, `68fa6404` and `7f59e6cd` CI requirements by run #153 on `2201cb1b`, supplemented by run #155 on `b3c4d515`: **CLOSED within that scope only**. It does not establish unverified browser coverage or the contents of inaccessible artifacts, and does not cover D-053.
- P2A-123: conditional desktop pilot acceptance with documented execution guidance and longer-duration memory verification (open condition).
- P2A-094: conditional desktop pilot acceptance. Safari/iOS device verification remains mandatory before any iOS approval.
- P2A-116: teacher validation remains a controlled-pilot requirement.
- D058b: deferred. D-031: accepted. D-058: accepted within my verified scope.

## 8. Pilot-stage requirements
Teacher, learner and cultural-expert validation; Firefox, WebKit and real Safari/iOS verification; longer-duration Chromium memory run (P2A-123); written execution guidance; real-device touch use; classroom use of guided versus independent labels.

## 9. Deferred enhancements
D058b; AAA 44px controls outside the shared shell; absent-versus-non-string split in the D-053 aggregate script; a persistent cross-session mastery ledger; committed v1.10 exporter (E1, to be done before Phase B relies on the exporter).

## 10. D-053 (separate, not part of this certificate)
Unchanged `fdfa6fa9`: 1387 tests pass [R, C-06]. It merges cleanly with `088b724c` and with `b3c4d515` (merge-tree). G2 (no end-to-end authenticated page workflow), G5 (wider personal-data and unrestricted-write findings) and G6 (legacy `schoolId` measurement, not run) remain open. It has no CI run; the branch and workflow dispatch needed were given in C-06. It does not block Phase B unless a dependency on finance data appears.

## 11. Production restrictions
Student Enrichment stays Under Construction (release flag unchanged). No `fixed-version` merge, no production promotion (manual Vercel only), no production rules or index deployment, no content seeding, no paid narration generation, no production data access or ownership assessment.
