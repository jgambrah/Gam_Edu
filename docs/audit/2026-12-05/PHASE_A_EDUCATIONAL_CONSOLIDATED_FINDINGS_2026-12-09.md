# Phase A educational findings: consolidated report for the independent second rater (ChatGPT)

**Candidate:** `ea7fd2f1d708da1ee845c697adaf35f2b958f1b7` (educational content is unchanged in `2e904664`, which touches only the developer isolation harness). **Author:** Claude (first rater). **Date:** 2026-12-08.
**What this is not:** learner testing, teacher or cultural-expert review. The evidence base is one expert rater. No quality percentage is claimed. A dimension passes only at 9/9 projects (strictly above 95% with nine units); mathematical, programming, factual, answer and schema accuracy need 100%.
**Attached package:** `ART_STUDIO_EDUCATIONAL_PACKAGE_ea7fd2f1_SECOND_RATER.md` (complete learner-facing text for all nine projects and three templates: objectives, prerequisites, objective map, conceptual questions with keys and explanations, transfer challenges with goals, disclosure policy, debug tips, worked examples, prompts, hints, cultural notes). Rate against it, not against this summary.
**Responsible-agent key:** Gemini = primary developer (fixes); Claude = independent audit (re-verification); ChatGPT = second rating; owner decisions flagged.

## 1. Current educational verdict (per dimension, 9 projects, single rater)

| Dimension | Result at ea7fd2f1 | Failing units | Basis |
|---|---|---|---|
| D1 Engine, grader, solution, starter, template and schema accuracy | **9/9 (100%)** | none | independent simulator and oracle; 9 main and 9 transfer solutions simulate; starters fail their goals |
| D2 Every learner-facing statement true | 9/9 | none | every prediction, tip, example and extension re-simulated |
| D3 Age-appropriate language | **6/9 FAIL** | P1, P2, P3 | Primary-facing jargon labels (P2A-089); P3 also a 163-character option |
| D4 Objectives and prerequisites | 9/9 | none | |
| D6 Worked example correct and non-leaking | 9/9 | none | |
| D10 Diagnostic feedback names the failing property | **6/9 FAIL** | P6, P7, P9 | 338 faults replayed across 18 solutions; 41 genuine wrong programs accepted with no feedback (P2A-085); 16 judged equivalent |
| D12 Reflection sound, not self-answering | 9/9 | none | |
| D14a Grader soundness | **6/9 FAIL** | P6, P7, P9 | wrong programs accepted. The earlier 9/9 tested only solution and starter and was optimistic |
| D14b Disclosure paths (mastery integrity) | **5/9 FAIL** | P2, P6, P7, P9 | Layer B discloses answers (P2A-084), a path introduced by the correction |
| D14c Objective evidence | **2/9 FAIL** | all but P7, P9 | mirror-only or scale-only transfers, disclosing prompts, over-claiming maps (P2A-087, 088) |
| **D14 overall** | **0/9 FAIL** | all | no project passes a, b and c |
| D5, D7, D8, D9, D11, D13, D15 | carried forward from 5c9edb2a (9/9; D15 3/3 + 2/2 templates) | not re-assessed by me | content unchanged per the checklist; **second rater to rate** |

Accuracy dimensions meet 100%; **educational quality is NOT ACCEPTED** (D3, D10, D14 below threshold; one High finding open: P2A-084).

## 2. Per-project failure map (units that fail, from the sheets above)

| Project | D3 | D10 | D14a | D14b | D14c |
|---|---|---|---|---|---|
| P1 Square Garden | F | | | | F |
| P2 Colourful Triangle | F | | | F | F |
| P3 Adinkra Cross | F | | | | F |
| P4 Hexagon Tile | | | | | F (Pen Up evidence vacuous, map over-claims) |
| P5 Coordinate Diamond | | | | | F (map over-claims, scale-only transfer) |
| P6 Kente Band | | F | F | F | F (prompt discloses) |
| P7 Rosette Mandala | | F | F | F | pass |
| P8 Star Polygon | | | | | F (mirror-only transfer, prompt discloses) |
| P9 Adinkra Sunburst | | F | F | F | pass |

## 3. Findings (exact register text, responsible agent, acceptance criteria, status checked at ea7fd2f1)

### P2A-084: Art Studio Layer B (conceptual check) disclosure (High, class GEMINI_BUILD)

- **Status in register:** Open
- **Affected:** Art Studio Layer B (conceptual check) disclosure
- **Exact source evidence (register):** Conceptual-check question/options/explanation are always visible, are not listed in disclosurePolicy.nonDisclosingControls, and state exact construction answers: P2 correct option states 120 degrees; P6 question and option state the +40 start; P9 question states 12 triangles at 30 degrees; P7 explanation states 12 x 30 degrees. A learner can read them and earn Independent Mastery without Hint 3 (rendered check confirms Layer B is visible at load). Evidence: PHASE_A_FINAL_ACCEPTANCE_AUDIT_ea7fd2f1_2026-12-08.md
- **Required correction:** Gate or rewrite Layer B so it does not state the construction answer; add disclosure regression tests for Layer B text; re-check 14b.
- **Responsible agent:** Gemini (fix); Claude (re-verify); ChatGPT (second rater)
- **Acceptance criteria:** No Layer B (conceptual check) question, option, key or explanation reveals the construction answer (turn angle, repeat count, coordinates, tile start) of the same project; a reviewer who answers Layer B correctly without reading Hint 3 still cannot copy a solution. Verified for 9/9 projects by two raters.
- **Status check this window:** Not re-inspected in this window (status from the final audit at ea7fd2f1).

### P2A-085: Art Studio goals/grader soundness (Medium, class GEMINI_BUILD)

- **Status in register:** Open
- **Affected:** Art Studio goals/grader soundness
- **Exact source evidence (register):** Fault replay (338 faults, all 9 projects, main and transfer): 41 geometry-changing faults are accepted as correct in P6, P7 and P9 (outer Repeat+1 giving 390 degrees, inner turn +5 degrees giving a non-square inner polygon, removed or altered inner turn, forward+10 inside the tile loop). 16 further accepts judged equivalent variants (larger, mirrored, translated). Evidence: PHASE_A_FINAL_ACCEPTANCE_AUDIT_ea7fd2f1_2026-12-08.md
- **Required correction:** Tighten goals (equal sides/turns for the inner shape, exact repeat/total-turn expectations) and re-run the fault replay; add the mutants as regression tests.
- **Responsible agent:** Gemini
- **Acceptance criteria:** For P6, P7, P9 the goal criteria reject every wrong program in the replayed fault set (41 genuine wrong programs accepted at ea7fd2f1 must be 0); the 16 judged-equivalent cases are documented. Independent simulator reproduces 0 false accepts.
- **Status check this window:** Not re-run in this window.

### P2A-086: Art Studio conceptual MCQ validity (Medium, class GEMINI_BUILD)

- **Status in register:** Open
- **Affected:** Art Studio conceptual MCQ validity
- **Exact source evidence (register):** The correct option is the longest in 9 of 9 projects (2-7x the distractors), distractors are implausible, correctIndex 0 in 5 of 9, unlimited retries with elimination feedback: the item can be answered without the understanding it claims to assess. Evidence: PHASE_A_FINAL_ACCEPTANCE_AUDIT_ea7fd2f1_2026-12-08.md
- **Required correction:** Rewrite items with plausible distractors of similar length, randomise/ balance the key position, and bound retries or vary the item.
- **Responsible agent:** Gemini
- **Acceptance criteria:** Every conceptual MCQ has exactly one defensible key, distractors are plausible and not eliminable by form alone, and the explanation is true; 9/9 projects, two raters.
- **Status check this window:** Not re-inspected in this window.

### P2A-087: Art Studio objectiveAssessmentMap (Medium, class JOINT_REVIEW)

- **Status in register:** Open
- **Affected:** Art Studio objectiveAssessmentMap
- **Exact source evidence (register):** Map over-claims: a single MCQ about Pen Up placement is credited as evidence for P4 objectives 0, 1 and 2 (exterior-angle rule, Repeat to range); the P5 MCQ is credited for Lift-Move-Draw; the P4 starter already contains Pen Up so requirePenUpAtEnd is vacuous. Evidence: PHASE_A_FINAL_ACCEPTANCE_AUDIT_ea7fd2f1_2026-12-08.md
- **Required correction:** Map only objectives the evidence actually tests; add a P4 starter without Pen Up or declare the objective formative.
- **Responsible agent:** Gemini + Claude (JOINT_REVIEW)
- **Acceptance criteria:** Each declared objective maps to evidence that can fail (not vacuous, e.g. P4 Pen Up); no map over-claims; P1, P2, P3, P4, P5, P6, P8 maps corrected. 9/9.
- **Status check this window:** Not re-inspected in this window.

### P2A-088: Art Studio transfer validity (Medium, class JOINT_REVIEW)

- **Status in register:** Open
- **Affected:** Art Studio transfer validity
- **Exact source evidence (register):** Transfer challenges for P1, P2, P3 and P8 are mirror-direction variants of the same figure; P5 is scale-only; P6 prompt discloses the stride (+80); P8 prompt discloses +720 degrees. A citation-level mapping does not demonstrate transfer. Evidence: PHASE_A_FINAL_ACCEPTANCE_AUDIT_ea7fd2f1_2026-12-08.md
- **Required correction:** Make transfer require a different structure or parameter that needs the underlying idea; remove answer disclosure from prompts.
- **Responsible agent:** Gemini + Claude (JOINT_REVIEW)
- **Acceptance criteria:** Each transfer challenge differs structurally from the main project (not a mirror or pure scale change), has a goal that can be failed, and its prompt does not disclose the answer. 9/9.
- **Status check this window:** Not re-inspected in this window.

### P2A-089: Art Studio Primary-facing UI language (Medium, class JOINT_REVIEW)

- **Status in register:** Open
- **Affected:** Art Studio Primary-facing UI language
- **Exact source evidence (register):** Primary (Basic 4-6) learners see "Layer B - Conceptual Check (Deterministic)", "Layer C - Independent Transfer", "Formative Reflection (Self-Check / Teacher Discussion - Not Auto-Scored)" and "Conceptual Understanding Mastered"; P3 conceptual option is 163 characters of dense symmetry language. Evidence: PHASE_A_FINAL_ACCEPTANCE_AUDIT_ea7fd2f1_2026-12-08.md
- **Required correction:** Replace internal layer labels with age-appropriate wording; shorten P3 option.
- **Responsible agent:** Gemini + Claude (JOINT_REVIEW); teacher review needed
- **Acceptance criteria:** No internal layer labels or unexplained jargon in Primary-facing text (P1, P2, P3); no option over 100 characters for Primary; confirmed by a teacher of Basic 4-6.
- **Status check this window:** Not re-inspected in this window.

### P2A-090: Art Studio transfer mode (Low, class GEMINI_BUILD)

- **Status in register:** Open
- **Affected:** Art Studio transfer mode
- **Exact source evidence (register):** In transfer mode the Debug Tip, Worked Example, Understand, Predict and Modify text still show the main project content (example: P8 Debug Tip says to reach -720 while the transfer wants +720 left), so the no-hints rule is only partly enforced and the guidance can mislead. Evidence: PHASE_A_FINAL_ACCEPTANCE_AUDIT_ea7fd2f1_2026-12-08.md
- **Required correction:** Hide or retarget these controls in transfer mode.
- **Responsible agent:** Gemini
- **Acceptance criteria:** In transfer mode Debug Tip, Worked Example, Understand, Predict and Modify text refer to the transfer task, not the main project (example: P8).
- **Status check this window:** Not re-inspected in this window.

### P2A-078: Art Studio mastery gating (High, class GEMINI_BUILD)

- **Status in register:** Partially resolved at ea7fd2f1: Debug Tip/Worked Example now gated; Layer B text discloses answers (see P2A-084)
- **Affected:** Art Studio mastery gating
- **Exact source evidence (register):** Debug Tip and Worked Example are ungated and do not set usedExactHint, yet P2, P5 and P6 Debug Tips state the exact fix, so Independent Mastery is reachable after reading the answer; the P2A-072 test checks only experimentHint Evidence: EDUCATIONAL_SCORING_MATRIX_5c9edb2a_2026-12-08.md findings 2-3; ArtCodingStudio.tsx 153, 484-487, 1017. | Final audit evidence: PHASE_A_FINAL_ACCEPTANCE_AUDIT_ea7fd2f1_2026-12-08.md
- **Required correction:** Remove exact values from Debug Tips or count them as exact hints; extend the test to debugTip and workedExample. Coordinator: any exact-solution disclosure prevents independent mastery; assisted completion is legitimate.
- **Responsible agent:** Gemini
- **Acceptance criteria:** No route to Independent Mastery other than Hint 3 disclosure ends without the disclosure being recorded: Debug Tip, Worked Example, Layer B text, reset and project switching all behave correctly (the first four verified at ea7fd2f1; Layer B open under P2A-084).
- **Status check this window:** Behaviour verified at ea7fd2f1 in the final audit; Layer B disclosure still open (P2A-084).

### P2A-081: Art Studio assessment evidence (High, class JOINT_REVIEW)

- **Status in register:** Partially resolved at ea7fd2f1: three assessment layers exist; validity gaps in P2A-085..088
- **Affected:** Art Studio assessment evidence
- **Exact source evidence (register):** Declared conceptual objectives are assessed only by an Explain prompt that is neither captured nor checked (8 of 9 projects have an objective with no evidence); the grader assesses construction, not the stated understanding Evidence: EDUCATIONAL_SCORING_MATRIX_5c9edb2a_2026-12-08.md finding 6. | Final audit evidence: PHASE_A_FINAL_ACCEPTANCE_AUDIT_ea7fd2f1_2026-12-08.md
- **Required correction:** Owner/coordinator decision: capture and rubric-check Explain, or label objectives formative and do not claim assessed. Coordinator decision R5-iter18: three-layer assessment (construction, conceptual, independent transfer); implementation assigned to GEMINI_BUILD.
- **Responsible agent:** Gemini + Claude
- **Acceptance criteria:** Three assessment layers (construction, conceptual, transfer) each valid: closes when P2A-085, 086, 087, 088 are closed.
- **Status check this window:** Layers exist; validity gaps open.

### P2A-082: Art Studio Primary vocabulary (Medium, class JOINT_REVIEW)

- **Status in register:** Open at ea7fd2f1: see P2A-089 (Primary-facing jargon labels)
- **Affected:** Art Studio Primary vocabulary
- **Exact source evidence (register):** Basic 4-6 objectives display positional closure and heading/rotational completion; wording is locked by pilot-projects-educational.test.ts Evidence: EDUCATIONAL_SCORING_MATRIX_5c9edb2a_2026-12-08.md table note. | Final audit evidence: PHASE_A_FINAL_ACCEPTANCE_AUDIT_ea7fd2f1_2026-12-08.md
- **Required correction:** Teacher review of Primary wording; relax the test if reworded. Coordinator: intuitive wording before technical terms; tests protect meaning not wording.
- **Responsible agent:** Gemini + Claude
- **Acceptance criteria:** Same as P2A-089.
- **Status check this window:** See P2A-089.

### P2A-072: Art Studio guided discovery text (all nine projects) (Medium, class JOINT_REVIEW)

- **Status in register:** Open
- **Affected:** Art Studio guided discovery text (all nine projects)
- **Exact source evidence (register):** In all nine projects the Experiment hint states the exact fix (for example "Change the Repeat count from 3 to 4", "Fix the turning angle to 144 degrees") straight after a Predict question, so the learner is told the answer rather than discovering it; 0 of 9 withhold it Evidence: art-project-content.e294bfdb.json; first-rater assessment dimension 7.
- **Required correction:** Rewrite hints as graded prompts (what to vary, not the value); reveal the exact fix only on request.
- **Responsible agent:** Gemini + Claude
- **Acceptance criteria:** Experiment hints withhold the value (what to vary, not the value) in 9/9 projects.
- **Status check this window:** Inspected at ea7fd2f1: all nine experiment hints are now graded. Several still name the governing rule or the target total (for example "outer repeats x outer turn = 360", "2 full rotations (720)", "add one Go To block"); whether that is acceptable guidance or disclosure needs the second rater. Judged: improved, borderline for P5, P7, P8.

### P2A-073: Art Studio reading level and progression (Low, class JOINT_REVIEW)

- **Status in register:** Open
- **Affected:** Art Studio reading level and progression
- **Exact source evidence (register):** Proxy reading level exceeds the tier ceiling for two Primary projects (Triangle 6.7, Adinkra Cross 7.7 against a ceiling of 6.0), terms such as exterior angles and rotational symmetry appear in Primary text, and the Coordinate Diamond introduces three command types at once (Pen Up, Go To, Pen Down) Evidence: art-readability.e294bfdb.json (Flesch-Kincaid proxy, crude on numerals); no teacher judgement.
- **Required correction:** Teacher review of readability; simplify Primary text; split the diamond introduction.
- **Responsible agent:** Gemini + teacher
- **Acceptance criteria:** Reading level at or below the tier ceiling for Primary (Flesch-Kincaid proxy 6.0) and one new command type per project; teacher confirmed.
- **Status check this window:** Not re-measured in this window.

### P2A-066: art-studio-pilot-preview page and template content (Low, class JOINT_REVIEW)

- **Status in register:** Partly resolved (96a185cd)
- **Affected:** art-studio-pilot-preview page and template content
- **Exact source evidence (register):** The preview page text says "Zero-auth" but the route is blocked by the Student Enrichment under-construction gate for signed-out visitors, so the owner preview cannot be opened without a staff sign-in (auditor used a local harness page instead); Adinkra, Kente and Ghanaian-design claims in project and template text carry no named source, and the "Kente Diamond Motif" template draws eight rotated squares Evidence: Signed-out browser load shows the Under Construction gate (StudentEnrichmentGate.tsx, no preview bypass); pilot-projects.ts lines 580-635. | Iteration 15: regression tests R66a and R66b prepared; both fail on e294bfdb (gate plus Zero-auth text; 0 of 6 cultural items have a named source). | Integrated verification: R66a passes; R66b still fails for 4 items (unsourced cultural wording, Kente honeycomb extension).
- **Required correction:** Correct the comment and label, document how reviewers reach the preview, and add a source or remove cultural-authenticity claims.
- **Responsible agent:** Gemini + cultural expert
- **Acceptance criteria:** Every project or template naming Adinkra, Kente, Ashanti, Asante or Ghana carries a named source or an explicit statement that it is original geometric work; preview access wording true.
- **Status check this window:** Static inspection at ea7fd2f1: culturalNote with the statement "original-geometric-inspired ... not a historical ..." present on P3, P6, P9 and the kente-motif and adinkra-star templates; art-jhs-hexagon-kente has no culturalNote (title "Regular Hexagon Tile", id still contains "kente"). No expert has reviewed any note.

### P2A-068: art-primary-adinkra-cross understand text; free-draw templates (Medium, class JOINT_REVIEW)

- **Status in register:** Open
- **Affected:** art-primary-adinkra-cross understand text; free-draw templates
- **Exact source evidence (register):** The Adinkra Cross states that "many Ghanaian Adinkra symbols (like Gye Nyame & Nkyinkyim motifs) use 4-way rotational symmetry"; to the auditor's knowledge neither is described as four-fold symmetric, and no source is given. The Kente Diamond Motif template draws eight rotated squares and the Adinkra Starburst template an {8/3} star with no named symbol. The auditor did not consult a named source in this session Evidence: pilot-projects.ts; first-rater assessment section 4.
- **Required correction:** A person with Adinkra and Kente expertise to verify or reword; name the source for every cultural claim or remove the claim.
- **Responsible agent:** Gemini + cultural expert
- **Acceptance criteria:** No unsourced claim that a named Adinkra symbol has a stated symmetry; template cultural names disclaimed.
- **Status check this window:** Verified by content inspection at ea7fd2f1: no Gye Nyame or Nkyinkyim wording remains; all named items carry the disclaimer. Expert verification of the remaining cultural framing is still absent.

### P2A-070: Art Studio curriculum alignment (Medium, class OWNER_DECISION)

- **Status in register:** Open
- **Affected:** Art Studio curriculum alignment
- **Exact source evidence (register):** None of the nine projects carries curriculum alignment metadata or evidence (NaCCA strands or Cambridge 0478/9618 objectives); the roadmap says alignment waits for NaCCA documents Evidence: grep of src/lib/art-studio and components finds no alignment field; first-rater assessment dimension 11 (0 of 9).
- **Required correction:** Supply the NaCCA documents; add an optional alignment field and map each project with a named reference.
- **Responsible agent:** OWNER_DECISION (NaCCA documents) + Gemini
- **Acceptance criteria:** Each project carries curriculum alignment metadata with registered, verified citations and honest coverage classification.
- **Status check this window:** Addressed through P2A-075/076: curriculumAlignment field present on every project, citations 19/19 verified, coverage foundational-readiness/partial. Competency not demonstrated.

### P2A-091: Curriculum metadata validator (Low, class JOINT_REVIEW)

- **Status in register:** Open
- **Affected:** Curriculum metadata validator
- **Exact source evidence (register):** independentVerificationRef accepts any string of 8 or more characters (xxxxxxxx passes with verified-coverage); an empty verifiedAlignments array and enrichment text that cites an indicator code are accepted. The field is a label, not evidence. Evidence: PHASE_A_FINAL_ACCEPTANCE_AUDIT_ea7fd2f1_2026-12-08.md
- **Required correction:** Require a reference that resolves to a registered verification record; reject empty verified-coverage.
- **Responsible agent:** Gemini + Claude
- **Acceptance criteria:** independentVerificationRef must reference a real, registered verification artefact; empty verifiedAlignments rejected; enrichment text citing an indicator code is not accepted as alignment.
- **Status check this window:** Open.

### P2A-067: art-jhs-kente-band predictPrompt (Medium, class GEMINI_BUILD)

- **Status in register:** Open
- **Affected:** art-jhs-kente-band predictPrompt
- **Exact source evidence (register):** The Kente band prediction question asks where the third tile should start "so the band spans -120 to +120", but three 70-wide tiles starting at x = -120, -40 and 40 span -120 to +110; the grader target (40, -35) and width test (220) agree with 110, so a learner following the question is misled Evidence: pilot-projects.ts art-jhs-kente-band; screenshot art-ui-shots/projects/art-jhs-kente-band.desktop.after-run.jpg; first-rater assessment section 2.
- **Required correction:** Correct the sentence to +110 (or change the tile positions and the goal to reach +120) and add an arithmetic check that tile width plus last start equals the stated span.
- **Responsible agent:** Gemini
- **Acceptance criteria:** Kente band prediction arithmetic agrees with the grader (span -120 to +110).
- **Status check this window:** Verified closed at ea7fd2f1 by content inspection: the prompt now asks for "x = -120 to x = +110"; independent simulator already confirms the solution.

### P2A-069: art-jhs-hexagon-kente masterExtension (Low, class GEMINI_BUILD)

- **Status in register:** Open
- **Affected:** art-jhs-hexagon-kente masterExtension
- **Exact source evidence (register):** The extension says an outer Repeat 6 with a 60 degree turn around the hexagon weaves a Kente honeycomb; hexagons rotated 60 degrees about one vertex overlap and do not tile, so the result is not a honeycomb Evidence: pilot-projects.ts; geometry (interior angle 120 degrees, six copies cannot meet at a vertex).
- **Required correction:** Reword (for example "flower pattern") or give a translation-based honeycomb extension.
- **Responsible agent:** Gemini
- **Acceptance criteria:** The hexagon extension makes no false honeycomb claim.
- **Status check this window:** Verified by content inspection at ea7fd2f1: the text now says the 60 degree repeat makes an overlapping 6-petal flower and gives translation offsets (1.5 x side, (sqrt 3 / 2) x side) for a true honeycomb. Offsets agree with a flat-topped hexagon of side 75; not drawn and checked in this window.

### P2A-075: Art Studio curriculum alignment matrix (f366f0db) (Medium, class GEMINI_BUILD)

- **Status in register:** Verified at ea7fd2f1 (classifications corrected); Tier-3 cumulative coverage is a planning framework, not demonstrated competency
- **Affected:** Art Studio curriculum alignment matrix (f366f0db)
- **Exact source evidence (register):** Coverage over-claimed as direct: B8.4.2.1.2 and B7.4.2.1.1 (selection, flowchart symbols, variables/constants not exercised), 2.3.1.LI.3 (no image-of-object coordinates produced or graded; matrix concedes this elsewhere), 1.3.1.LI.3 (exterior angle theorem never stated), B7.2.1.1.4 (tables/graphs omitted) Evidence: CURRICULUM_VERIFICATION_CHECKPOINT_2026-12-08.md section 2; indicator wording and exemplars checked on PDF pages 50, 66, 83, 223, 95. | Final audit evidence: PHASE_A_FINAL_ACCEPTANCE_AUDIT_ea7fd2f1_2026-12-08.md
- **Required correction:** Reclassify to partial/foundational-readiness or show activity and assessment evidence; state omitted sub-skills.
- **Responsible agent:** Gemini
- **Acceptance criteria:** No project claims direct coverage of a multi-part indicator; omitted sub-skills stated.
- **Status check this window:** Verified at ea7fd2f1 in the final audit; cumulative Tier-3 coverage is a plan, not demonstrated.

### P2A-076: Curriculum metadata schema vs runtime (Low, class GEMINI_BUILD)

- **Status in register:** Verified at ea7fd2f1 with residual P2A-091 (verification reference not evidence-backed)
- **Affected:** Curriculum metadata schema vs runtime
- **Exact source evidence (register):** Schema claims zero breaking changes but pilot-projects-educational.test.ts asserts status pending-verification and no B-code in note; UI text is hard-coded to pending. Schema rules are Markdown-only with no validator Evidence: CURRICULUM_VERIFICATION_CHECKPOINT_2026-12-08.md section 3. | Final audit evidence: PHASE_A_FINAL_ACCEPTANCE_AUDIT_ea7fd2f1_2026-12-08.md
- **Required correction:** Add a data-only validator test against register digests before surfacing codes; keep enrichment out of verifiedAlignments.
- **Responsible agent:** Gemini
- **Acceptance criteria:** Metadata validator rejects wrong, unregistered or over-claimed alignments.
- **Status check this window:** Verified with residual P2A-091.

### P2A-077: Art Studio P2 Triangle content (Medium, class GEMINI_BUILD)

- **Status in register:** Verified closed at ea7fd2f1
- **Affected:** Art Studio P2 Triangle content
- **Exact source evidence (register):** Debug Tip says 60 degree turns draw half a stop sign (an octagon); three 60 degree turns draw half a hexagon. Worked example and Debug Tip also state the 120 degree answer for the project own case Evidence: EDUCATIONAL_SCORING_MATRIX_5c9edb2a_2026-12-08.md findings 1-2. | Final audit evidence: PHASE_A_FINAL_ACCEPTANCE_AUDIT_ea7fd2f1_2026-12-08.md
- **Required correction:** Correct the sentence to half a hexagon; use a different case in the worked example.
- **Responsible agent:** Gemini
- **Acceptance criteria:** P2 Debug Tip says half a hexagon; worked example uses an analogous case that does not state the project answer.
- **Status check this window:** Verified closed at ea7fd2f1 in the final audit.

### P2A-079: Art Studio P5 Coordinate Diamond content (Medium, class GEMINI_BUILD)

- **Status in register:** Verified closed at ea7fd2f1
- **Affected:** Art Studio P5 Coordinate Diamond content
- **Exact source evidence (register):** States the four slanted sides cross all four quadrants (each lies in one quadrant); Explain prompt built on the false premise; prerequisites label Pen Down Primary 2 and Pen Up JHS 1 like school classes Evidence: EDUCATIONAL_SCORING_MATRIX_5c9edb2a_2026-12-08.md finding 4. | Final audit evidence: PHASE_A_FINAL_ACCEPTANCE_AUDIT_ea7fd2f1_2026-12-08.md
- **Required correction:** Reword: one side in each quadrant, vertices on the axes; label prerequisites by project name.
- **Responsible agent:** Gemini
- **Acceptance criteria:** P5 text states that the four sides together cover all four quadrants and each side lies in one.
- **Status check this window:** Verified closed at ea7fd2f1.

### P2A-080: Art Studio P8 Star Polygon UI text (Medium, class GEMINI_BUILD)

- **Status in register:** Verified closed at ea7fd2f1
- **Affected:** Art Studio P8 Star Polygon UI text
- **Exact source evidence (register):** Debug Tip says the Net Turn readout reaches 720 degrees but the readout is signed and shows -720 for Turn Right (starter -360) Evidence: EDUCATIONAL_SCORING_MATRIX_5c9edb2a_2026-12-08.md finding 5; turtle-engine.ts 433,441,520; ArtCodingStudio.tsx 1315. | Final audit evidence: PHASE_A_FINAL_ACCEPTANCE_AUDIT_ea7fd2f1_2026-12-08.md
- **Required correction:** Show absolute or labelled direction, or reword the tip.
- **Responsible agent:** Gemini
- **Acceptance criteria:** P8 text distinguishes signed net turn, magnitude and total turn; right-turn star shows -720.
- **Status check this window:** Verified closed at ea7fd2f1.

### P2A-083: Art Studio content nits and package export (Low, class GEMINI_BUILD)

- **Status in register:** Verified closed at ea7fd2f1 (blank canvas, culturalNote export, P7/P9/P3 wording); P4 Pen Up evidence see P2A-087
- **Affected:** Art Studio content nits and package export
- **Exact source evidence (register):** P7 prerequisite is what it teaches (nested for loops); P9 lists scaling but does not teach it; P3 Explain restates its answer; P4 Pen Up objective unassessed; Blank Canvas has a pre-drawn line; art-studio-phase-a-package.json omits culturalNote for P3, P6, P9 Evidence: EDUCATIONAL_SCORING_MATRIX_5c9edb2a_2026-12-08.md finding 7. | Final audit evidence: PHASE_A_FINAL_ACCEPTANCE_AUDIT_ea7fd2f1_2026-12-08.md
- **Required correction:** Fix wording; regenerate the package from pilot-projects.ts including culturalNote.
- **Responsible agent:** Gemini
- **Acceptance criteria:** Blank Canvas 0 segments; culturalNote exported for P3, P6, P9; P7, P9 prerequisite and objective fixes; P3 Explain not self-answering.
- **Status check this window:** Verified closed at ea7fd2f1.

## 4. What the second rater should do

1. Rate the attached package for D2, D3, D4, D5, D6, D7, D8, D9, D10 (using the diagnostic messages in section 6 of the package), D11, D12, D13, D15 independently, then compare with section 1 above. Record disagreements per project.
2. Rate Layer B (P2A-084) and the transfer prompts (P2A-088) with the specific question: can the construction answer be derived from this text without Hint 3?
3. Judge the borderline experiment hints named under P2A-072.
4. Do not rely on any figure here that is marked "not re-assessed".
