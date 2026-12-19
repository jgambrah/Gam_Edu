# C-13 Educational quality assessment: Student Enrichment Phase B (Step 5H)

Assessor: Claude (independent auditor). Date: 19 December 2026. Scope: the shared Visual Execution Inspector, the Python and Pseudocode trace adapters, the prediction checkpoint mechanism, and the Kit v2.11r4 worked example (accumulator loop) as the only lesson content in scope.

## How to read the numbers

- Every figure is a count of named checks that I executed or inspected (numerator / denominator). Nothing is weighted or averaged across dimensions, so a weak dimension cannot be hidden.
- This is an expert desk and runtime review by one reviewer on one worked example. It is not teacher validation, learner testing or cultural review. Small perfect samples (for example 3/3) show that nothing I looked at failed. They do not show that the dimension is above 95% in the learner population.
- The permanent bar is: mathematical, programming, execution-state, answer and grading, and schema accuracy at 100%, and every applicable educational dimension above 95%. Where I could not measure a dimension I say so. I have not filled the gap with a score.
- "H-03" is the frozen candidate d33de95c. "Successor" is my corrective branch 9393e716, which contains two self-authored corrections that still need coordinator review.

## 1. Mandatory accuracy

| Accuracy class | Result | Counts | Meets 100%? |
|---|---|---|---|
| Mathematical (answer comparison) | 64 of 65 independent decimal cases agree with hand-derived exact results; the one divergence is a documented resource bound (scale span over 500 decades returns "not equal") | 64/65 raw; 64/64 within the supported domain | Yes within the supported domain; not 100% raw. Needs a documented limit in the kit |
| Programming (what the program outputs) | Traced output equals untraced output on 13 of 15 programs | 13/15 | No. The two differences are namespace listing under tracing (C13-04) and `__name__ == '__main__'` behaving differently between plain Run and traced Run (C13-03, pre-existing) |
| Execution-state: branch outcomes | 15 of 15 branch programs correct, including inline mutation, walrus, multiline, short circuit, side effects, `__bool__` | 15/15 | Yes |
| Execution-state: exception context | H-03: 4/8 exception variants correct (bare re-raise, finally, with-statement and re-raise through a caller are wrong). Successor: 8/8 | H-03 4/8; successor 8/8 | H-03 no. Successor yes, pending CI and coordinator review |
| Answer and grading: obsolete answers | 14 of 14 obsolete answers on edited programs earned no credit in both languages in the real player; fresh correct answers were credited 2/2 | 14/14, 2/2 | Yes |
| Answer and grading: history integrity | 14 of 16 history scenarios stayed guided. Wrong, then page reload, then correct regained credit in both languages. Learner A's history reached learner B on H-03 | 14/16 plus one structural fail | No on H-03. Successor closes the cross-learner defect only; reload bypass remains by design |
| Schema | Kit example built through `assertValidLessonInteractives` by the kit build script, which reproduced bit for bit | 1/1 | Yes. No independent negative-mutation run by me this round |

Consequence: H-03 as frozen fails the 100% bar for execution-state (exception context) and for grading integrity. The successor removes the exception defect and the cross-learner defect. The reload behaviour is an owner decision (section 3, D9 and D11).

## 2. Educational dimensions

| # | Dimension | Checks met / checked | What was checked | Status |
|---|---|---|---|---|
| 1 | Conceptual clarity | 6/6 | Prompt names the moment ("immediately after the first loop addition") in both languages; hints agree with the revealed value; two key ideas accurate; vocabulary definition accurate; fallback text accurate | Met on this sample |
| 2 | Age appropriateness | 3/3 desk checks; 0 learner checks | Reading level of prompts, terminology defined before use, no unexplained jargon in captions. Raw Python error names (for example ZeroDivisionError) appear unexplained | Not established. Needs learner and teacher review |
| 3 | Pedagogical sequencing | 3/3 | Predict before reveal is enforced (End and Home keys clamp at the checkpoint, variables hidden); hint appears only after an attempt; revealed state follows submission | Met on this sample |
| 4 | Visual explanation accuracy | H-03 11/16; successor 16/16 | 8 exception variants plus 8 error-programs against CPython tracebacks; branch labels 15/15 counted in section 1 | H-03 below bar; successor met |
| 5 | Synchronisation of code and execution | 4/4 | Checkpoint step and line match the authored target in both languages; the error frame line matches a hand-derived line or the CPython traceback line in 7/7 error programs on the successor; keyboard stepping keeps step and highlighted line together in the layout spec | Met on this sample |
| 6 | Quality of feedback | 4/4 mechanics; 1 content limit | Wrong answer withheld the key in both languages; hint added after the first miss in both. First feedback is generic, and the diagnostic note only covers letter case, quoting and sign | Mechanics met. Feedback specificity is a content gap |
| 7 | Misconception correction | 2/2 authored; 0 behavioural | Mastery item distractors map to two stated misconceptions with accurate hints. Checkpoint feedback has no accumulator-specific misconception detection | Authored content met; not tested with learners |
| 8 | Progressive scaffolding | 3/3 | Independent, guided-completion and formative tiers behave distinctly and are labelled | Met on this sample |
| 9 | Independent learning | 14/16 | History scenarios in section 1; fresh independence available in Pseudocode, never in Python by policy | Below 95%. Reload regains independence (C13-05) |
| 10 | Meaningful experimentation | 8/8 | Edits (value change, shifted lines, zero-iteration loop, changed start) all run and trace freely; the checkpoint is paused with an explanation instead of being graded | Met on this sample |
| 11 | Assessment validity | 16/18 | Obsolete answers 14/14 and fresh credit 2/2 pass; learner-scope defect on H-03 and reload bypass fail | Below 95% on H-03. Successor closes one of two |
| 12 | Accessibility and usability | 24/24 layouts; limits stated | Keyboard stepping, 44 px targets and zero horizontal overflow across 4 viewports in 6 Playwright projects. No screen reader, no physical device, no contrast audit by me. Academy editor not exercised in the actual route | Met for what was measured; broad accessibility not certified |
| 13 | Cognitive load | 2 desk checks; not scored | Variables hidden before prediction; low-data table toggle works. No load measure from learners | Not established |
| 14 | Transfer of learning | 0/1 | The example has one intermediate-state prediction and a mastery item on a nearby value; no novel-context problem | Not demonstrated in the supplied example |
| 15 | Value beyond a textbook | Qualitative | Hidden-then-revealed state, branch and loop events, run-edit-rerun | Plausible; no comparative evidence |

Dimensions below the bar or unestablished: 2, 9, 11 (H-03), 13, 14. Dimensions 9 and 11 are fixable by decision and documentation rather than by new engines (section 3). Dimensions 2, 13 and 14 need people.

## 3. What I would change in the learning design (bounded)

1. State plainly in lessons and the kit that attempt history is per page session. A learner who reloads starts a fresh attempt. If the owner wants that closed, durable per-learner history belongs with verified mastery persistence, not with the formative inspector (C13-05, owner decision).
2. Replace the single generic first feedback with one diagnostic line per authored misconception (accumulator reset to zero, counter confused with total, off-by-one range). This is authoring work, not an engine change.
3. Add one transfer item that changes the context (different start value or step) in the next example lesson.

## 4. What remains for controlled pilot validation

- Teacher review of correctness, level and wording for JHS 3 and IGCSE contexts (dimensions 1, 2, 7).
- Learner observation on a low-end device and an unreliable connection, including time to first editor use and rate of abandoned runs (12, 13).
- Learner and teacher judgement of the "paused starter checkpoint" message after editing (10).
- Cultural and language review of examples, names and narration (2).
- Evidence on whether predict-then-reveal improves tracing accuracy against a comparison group (15).

## 5. Inherited rather than re-measured

CX-03's Art Studio result (510/510 steps) and its independent mastery path (40/40 Python exclusions, 1/1 positive MCQ) are carried forward. H-03 changes no Art Studio file and none of the mastery-eligibility code I could see in the diff. I did not repeat them.
