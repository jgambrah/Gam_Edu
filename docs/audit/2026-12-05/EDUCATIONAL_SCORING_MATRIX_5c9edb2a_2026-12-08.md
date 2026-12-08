# Art Studio Phase A — educational scoring matrix, frozen candidate 5c9edb2a (first rater: Claude)

Content read: `docs/art-studio-phase-a-package.json` (schema art-studio-phase-a/1.1) at `5c9edb2a`, cross-read with
`pilot-projects.ts`, `ArtCodingStudio.tsx` and `turtle-engine.ts` at the same SHA. Curriculum findings are in
`CURRICULUM_VERIFICATION_CHECKPOINT_2026-12-08.md` (P2A-075/076) and are not re-scored here.

**What this is NOT:** learner testing, a teacher or cultural-expert review, a second rater, or a re-render of the frozen
UI (UI behaviour below comes from reading source; screenshots at `e294bfdb` were not recaptured). No quality percentage
is claimed. Counts below are binary expert judgements: *met / assessed*. Threshold: >95% per applicable dimension, so with
nine projects a dimension passes only at 9/9. Mathematical, programming, answer and schema accuracy need 100%.

Legend: M met, F failed, N not assessed (reason given), – not applicable.

## 1. Matrix (projects 1-9; D15 also covers the 3 Free Draw templates)

| Dimension | P1 Square | P2 Triangle | P3 Cross | P4 Hexagon | P5 Diamond | P6 Band | P7 Rosette | P8 Star | P9 Sunburst | Met / assessed |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 Engine, grader, solution, schema accuracy (oracle + independent simulator) | M | M | M | M | M | M | M | M | M | 9/9 |
| 2 Every learner-facing statement true | M | **F** | M | M | **F** | M | M | **F** | M | 6/9 |
| 3 Age-appropriate language | **F*** | M | N | M | M | M | M | M | M | 7/8 |
| 4 Objectives and prerequisites clear and achievable | M | M | M | M | **F** | M | **F** | M | **F** | 6/9 |
| 5 Conceptual explanation | M | M | M | M | M | M | M | M | M | 9/9 |
| 6 Worked example correct, parallel, non-leaking | M | **F** | M | M | M | M | M | M | M | 8/9 |
| 7 Progressive hints (graded) | M | M | M | M | M | M | M | M | M | 9/9 |
| 8 Guided discovery (prediction answerable; experiment hint withholds the value) | M | M | M | M | M | M | M | M | M | 9/9 |
| 9 Independent experimentation | M | M | M | M | M | M | M | M | M | 9/9 |
| 10 Diagnostic feedback names the failing property | N | N | N | N | N | N | N | N | N | not re-run on 5c9edb2a |
| 11 Creative challenge and extension feasible | M | M | M | M | M | M | M | M | M | 9/9 |
| 12 Reflection prompt sound and not self-answering | M | M | **F** | M | **F** | M | M | M | M | 7/9 |
| 13 Progression (at most one new command type) | M | M | M | M | M | M | M | M | M | 9/9 |
| 14 Assessment validity (see split below) | **F** | **F** | **F** | **F** | **F** | **F** | **F** | **F** | **F** | 0/9 |
| 15 Cultural accuracy | – | – | M | – | – | M | – | – | M | 3/3 (+ 2/2 templates) |

\* P1 Basic 4-6 learners are shown "positional closure" and "heading/rotational completion" in the objectives list. A teacher
must confirm; the coordinator's test locks the wording (P2A-082).

Cells: 135. Not applicable: 6 (D15). Assessed: 119 (D10 not re-run: 9; D3 P3: 1). Met: 100. This crude cell count is a
transparency device, not a score; the standard is per dimension, and 7 dimensions fail or are unassessed.

**Dimension 14 split:** 14a grader sound (starters fail, solutions pass, mutations rejected; oracle): 9/9. 14b mastery
integrity (Assisted vs Independent cannot be bypassed): 6/9, fails P2, P5, P6. 14c every declared objective has evidence:
1/9 (P6 only). 14b and 14c fail, so D14 fails.

## 2. Findings with evidence (new on 5c9edb2a)

1. **P2 false statement.** Debug Tip: "If the shape looks like half a stop sign, your turn is too small." Three 60 degree turns
   draw half a **hexagon** (the worked example's own title says so); a stop sign is an octagon. Regression: an earlier
   revision said "half a hexagon".
2. **P2 leak.** The Worked Example uses the project's own case (60 degree inside corner) and states "you must turn
   180 - 60 = 120 degrees". The Debug Tip adds "Try 180 minus 60". Neither button sets `usedExactHint`
   (`ArtCodingStudio.tsx` 153, 484-487, 1017-1019), so a learner reaches "Independent Mastery" having read the answer.
3. **P5 and P6 leaks.** Debug Tips state the exact fix: P5 "then back to (0, 100)"; P6 "starting points (-120,-35),
   (-40,-35), and (40,-35)". Same bypass. The P2A-072 test (`pilot-projects-educational.test.ts` 128) checks only
   `experimentHint`.
4. **P5 false statement** (understand, objective 1, explain): "the 4 slanted sides ... cross all four quadrants". Each side
   joins two axis points and lies in a single quadrant; the four sides together occupy all four. The Explain question is
   built on the false premise. Also prerequisites say "Pen Down (Primary 2) and Pen Up (JHS 1)", which reads as school
   classes, not project order.
5. **P8 text vs screen.** Debug Tip: "Verify the Net Turn readout reaches 720 degrees". The readout is the signed
   `netTurnDegrees` (`turtle-engine.ts` 433, 441, 520; UI line 1315), and the solution uses Turn Right, so it shows -720.
   The starter shows -360. (The grader message uses the absolute value and is correct.)
6. **Objectives without evidence.** Declared conceptual objectives (positional vs heading closure, 60 vs 120 degree turn,
   geometric vs colour symmetry, axis vertices vs quadrant regions, gcd early closure, Pen Up use in P4) are assessed
   only by an Explain prompt that the studio prints but never captures or checks. Geometry is graded; understanding is
   not. Do not award curriculum or objective coverage on the grader alone.
7. **Lower severity:** P7 prerequisite "Understanding of nested `for` loops" is what the project itself teaches;
   P9 concept lists "scaling", which is neither taught nor graded; P3 Explain restates the answer it asks for;
   Free Draw "Blank Canvas" (described as clean) starts with one 80-unit line drawn; `art-studio-phase-a-package.json`
   omits `culturalNote` for P3, P6, P9 (present in `pilot-projects.ts`; the package is referenced by no code, so authoring-kit
   users would lose the disclaimers).

## 3. Resolved since the first-rater report (verified on 5c9edb2a)
Kente band span is now -120 to +110 in predict, hints, worked example and explain (P2A-067). Hexagon extension separates
the overlapping 6-petal flower from a translation honeycomb; offsets 112.5, 64.95 and 129.9 for side 75 are correct
(P2A-069). Experiment hints no longer state values in 9/9 projects, and exact fixes sit behind Hint 3, which records
"Assisted Completion" (P2A-072, with the gaps above). Progression: P1 baseline; new command types P2 Pen Down, P3 Backward,
P4 Pen Up, P5 Go To, P6 none, P7 none, P8 Turn Right, P9 none (P2A-073). Cultural: every Ghanaian-inspired item now
carries an "original design, not a historical Kente/Adinkra" note and no historical claim; the 3-fold symmetry claim about
named Adinkra symbols is gone (P2A-066/068). Maths re-read: all worked examples, predictions and extensions checked by
hand, including {8/3}, {7/2}, {7/3}, {9/2}, {9/4}, {6/2}, the 4-fold triangle rosette and the 6-fold square burst; the cross's
single colour mirror line (y = x) is right.

## 4. Free Draw templates (applicable dimensions only: 1, 2, 11, 15)
Blank Canvas, Rotated Square Rosette, Eight-Pointed Geometric Star. Independent simulation: 1, 32 and 8 segments; total
turning 0, 3,240 and 1,080 degrees (8 x (4 x 90 + 45) and 8 x 135); both patterns end at the origin and fit the viewport.
Descriptions are true; the two Ghana-adjacent templates carry the "original, not historical" note (2/2). One nit: Blank
Canvas is not blank.

## 5. Readability (proxy only)
Flesch-Kincaid on Understand, Predict, Experiment, hints, Debug, worked example, challenge, Explain and Extension:
P1 3.7, P2 2.7, P3 4.0, P4 4.7, P5 3.2, P6 3.1, P7 5.3, P8 4.3, P9 3.9. The field set differs from the earlier measure
(which included concept and objectives), so the numbers are not comparable with 6.7 and 7.7. The proxy ignores symbols
and jargon; vocabulary judgement is a teacher task.

## 6. Not assessed
Learner testing; teacher and cultural-expert review; second rater; D10 on this SHA (the earlier 50-fault replay was at
`45653336`; goals and hints have changed since); rendered UI on 5c9edb2a; mobile, accessibility and performance (other
workstreams); curriculum coverage (pending Gemini's corrections).

## 7. Verdict (provisional)
Mathematical, programming and engine accuracy: met (9/9, 3/3). Educational quality: **not accepted**. Fails or unassessed:
D2, D3 (one fail, one unassessed), D4, D6, D10, D12, D14. Critical: none of the findings corrupts a result, but items 1, 4
and 5 are false statements shown to learners and item 2/3 make "Independent Mastery" reachable by reading. All are small
content or gating edits except item 6, which needs an owner/coordinator decision (capture the Explain answer, or label
the objectives as formative and stop describing them as assessed).
