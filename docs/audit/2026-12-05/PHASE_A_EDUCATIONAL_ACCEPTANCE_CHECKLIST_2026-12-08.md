# Educational acceptance checklist for Gemini's corrections (P2A-077..083)

Applies to the final correction candidate (SHA to be recorded). Threshold: every applicable dimension strictly above 95% (for 9 projects that means 9/9); 100% for mathematical, programming, answer and schema accuracy. Baseline = EDUCATIONAL_SCORING_MATRIX_5c9edb2a (unchanged). Evidence base to date is single expert rater only; teacher, cultural-expert and learner evidence do not exist and must not be claimed. Unchanged content is not re-assessed; only items below are re-checked, plus regressions.

## A. Failed / unassessed dimensions (re-check on final candidate)
| Dim | Baseline | Pass condition on final candidate |
|---|---|---|
| D2 true statements | 6/9 (P2,P5,P8) | P2: three 60° turns = three sides of a regular HEXAGON, no stop-sign claim; P5: no "slanted sides cross all four quadrants" (each side's interior lies in one quadrant; diamond spans four; vertices on axes); P8: right-turn star net turn is -720 (signed), distinguish signed/magnitude/total. Every prediction, tip, example, extension re-simulated with the independent simulator (edu-verify.cjs) |
| D3 language | 7/8, P3 not assessed, P1 starred | Complete P3 language check; P1 starred issue cleared; Primary wording: "return to the start" and "face the same way" before any formal term (P2A-082); tests protect meaning, not wording |
| D4 objectives/prereqs | 6/9 (P5,P7,P9) | P7 prerequisite not the nested loops it teaches; P9 teaches and assesses scaling or drops the objective; P5 year-group labels consistent with project difficulty |
| D6 worked example | 8/9 (P2) | P2 example uses different values/shape and does not state the project's own answer; all other examples still non-answer-revealing |
| D10 diagnostic feedback | not assessed | First assessment: replay a fault set (>=50 faults across all 9 projects) against the FINAL goals/hints/messages; each message names the failing criterion correctly and does not leak the exact fix |
| D12 reflection | 7/9 (P3,P5) | P3 Explain does not restate its answer; P5 Explain assesses the real geometric relationship; unassessed reflection labelled formative |
| D14 assessment validity | 0/9 (14a 9/9, 14b 6/9, 14c 1/9) | 14b: every exact-solution disclosure path (hints, debug tip, worked example, reference solution, any answer-revealing control) prevents Independent for that attempt, with a regression test per path; reset of the same project does not award independent mastery. 14c: every assessed objective maps to deterministic evidence (construction / conceptual / transfer); open Explain stays formative unless captured and scored; a transfer challenge exists and differs from the original |

## B. Outcomes to verify (P2A-078/081)
Independent construction; assisted completion (not framed as failure); conceptual understanding demonstrated only via correct conceptual answers; independent transfer mastery only via a fresh equivalent challenge done without disclosure; incorrect conceptual answers cannot produce conceptual mastery.

## C. P2A-083 items
Blank Canvas genuinely blank (currently pre-drawn 80-unit line); P4 Pen Up objective assessed or declared formative; `culturalNote` exported for P3, P6, P9; export JSON matches UI text for every field (regenerate and diff against UI source).

## D. Regression checks (previously passing; must stay passing)
D1 engine/grader/solution/schema 9/9 and 100% (rerun independent simulator on every solution and starter; starters must still fail goals). D5, D7, D8, D9, D11, D13 9/9. D15 cultural 3/3 projects + 2/2 templates. Resolved findings P2A-066..069, 072, 073 stay resolved. Mobile 360x640, accessibility, security (sanitiser, sandbox), performance protections intact; run the narrated-lessons sanitizer/architecture tests only if those areas change.

## E. Free Draw templates
Assess only applicable criteria (D1 accuracy, D2 true statements, D3 language, D15 cultural). Re-simulate segments/turning (baseline 1, 32, 8 segments; total turning 0, 3240, 1080 degrees). No mastery/objective dimensions apply.

## F. Separate verdicts (do not average)
Mathematical/programming accuracy; educational quality; curriculum alignment (separate: citation accuracy 19/19 verified vs coverage over-claims P2A-075 open); engineering/security (P2A-074 open); performance (warm Python 4.21 s vs 3.00 s budget open); production readiness (not ready). Student Enrichment remains Under Construction; nothing merged, deployed or promoted.
