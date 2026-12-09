# Phase A Corrective Iteration 2 — Checkpoint B: Educational Package v1.3, Scoring Matrix, Second-Rater Package

Auditor: Claude (first rater, not a substitute for teacher, learner or cultural-expert validation). Date: 2026-12-09.
Candidate: `phase-a/corrective-iteration-2` @ `b7a496b2d0dbb9bb057c96f08156f20845b4780c`; package `docs/art-studio-phase-a-package.json`, schema `art-studio-phase-a/1.3`, SHA-256 `20365777f38284dbb8a72a7e91dc7c2a209fbee5ce7cdd83c00539bc71cae014`.
Second-rater package (standalone, text-only, all 9 projects + 3 Free Draw templates): `docs/audit/2026-12-05/ART_STUDIO_EDUCATIONAL_PACKAGE_b7a496b2_SECOND_RATER.md`.

**Not claimed:** teacher/learner/cultural-expert validation (none exists); rendered-UI screenshots at this SHA were not recaptured (UNVERIFIED). Counts are binary expert judgements, met / assessed. Thresholds: 100% for accuracy dimensions, strictly above 95% for quality dimensions (with 9 projects: 9/9).

## 1. Evidence run on the exact candidate
- Source-to-export: committed package identical to export-script output.
- `vitest`: pilot-projects-educational (11), turtle-engine (7), curriculum-metadata (9), ArtCodingStudio component (5): 32/32 pass.
- Independent simulator and mutation/fault replay (351 single-fault mutants, similarity-invariant classification): 29 false accepts by the construction grader, of which 7 are genuine (not similarity-equivalent): **P1 transfer 2, P6 5**. All other accepts are valid similar shapes.
- Disclosure/leak scan of non-Hint-3 text (objectives, prerequisites, debug tip, worked example, explain/predict, experiment hint): no main-project answer disclosed outside Hint 3 (apparent numeric matches were small shared constants or substrings such as "-40"/"-35"). Retry bypass test: no route found that restores Independent Mastery after Hint 3, Reset or Restore Starter.
- Independent geometry check, P5 transfer (new finding): triangle (-80,80), (-80,-60), (80,-60) contains the origin; grid sampling gives interior points in Quadrants I, II, III and IV (I: 209 samples).

## 2. Findings (new in this round)
| ID | Sev | Finding | Owner |
|---|---|---|---|
| P2A-102 | Medium | **P5 transfer is mathematically mis-described.** Title "Three-Quadrant Coordinate Right Triangle" and prompt "spanning Quadrants II, III, and IV" are false: the hypotenuse crosses the axes at (0,10) and (11.4,0) so the interior also covers Quadrant I. A learner-facing false statement in a graded task. Fix: change the title/prompt (e.g. "triangle around the origin") or move the vertex so no interior reaches Quadrant I. | CLAUDE verifies / GEMINI_BUILD |
| P2A-103 | Medium | **Transfer independence compromised.** P8 transfer is {8/3} and the P8 Worked Example is exactly {8/3} (Forward 110, Turn Right 135, Repeat 8), visible in the main project before transfer. P7's Explain prompt asks the answer to the P7 transfer (outer Repeat 8 → 45°, 32 lines). Transfer mode hides Hints/Debug/Worked Example but not material already read. Fix: use a different n/k and outer count in transfer. | GEMINI_BUILD |
| P2A-104 | Low | P2A-091 `REGISTERED_VERIFICATION_RECORDS` names three audit documents that do not exist in the candidate tree (they live on audit branches), so a registered ref cannot be resolved from the candidate. The whitelist is fail-closed and tests pass, but references are dangling. | JOINT_REVIEW |
| P2A-105 | Low | Conceptual "Review & Try Again" resets attempts without limit; the MCQ can be cycled to a correct answer by elimination. Also the correct option is the longest option in 8/9 questions (all except P9), so test-wise length cues remain (P2A-086 not closed). | GEMINI_BUILD |
| P2A-085 (reopen) | Medium | 7 genuine grader false accepts: P1 transfer (2) and P6 transfer (5). | GEMINI_BUILD |
| P2A-087 (partial) | Low | P4 objective 3 (Repeat 6 ↔ Python `for _ in range(6)`) is evidenced only by the non-graded reflection (declared formative). Accepted only if disclosed as formative. | OWNER_DECISION |

## 3. Updated scoring matrix (b7a496b2). M met, F failed, N not assessed
| Dimension | P1 | P2 | P3 | P4 | P5 | P6 | P7 | P8 | P9 | Met / assessed | Threshold |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 Engine/grader/solution/schema accuracy | M | M | M | M | M | M | M | M | M | 9/9 = 100% | PASS |
| 2 Every learner-facing statement true | M | M | M | M | **F** (transfer title) | M | M | M | M | 8/9 = 88.9% | FAIL |
| 3 Age-appropriate language | N | N | N | N | N | N | N | N | N | UNVERIFIED (readability not re-run) | – |
| 4 Objectives and prerequisites clear | M | M | M | M | M | M | M | M | M | 9/9 = 100% | PASS |
| 5 Conceptual explanation | M | M | M | M | M | M | M | M | M | 9/9 = 100% | PASS |
| 6 Worked example correct, parallel, non-leaking (main) | M | M | M | M | M | M | M | M | M | 9/9 = 100% | PASS |
| 7 Progressive hints | M | M | M | M | M | M | M | M | M | 9/9 = 100% | PASS |
| 8 Guided discovery | M | M | M | M | M | M | M | M | M | 9/9 = 100% | PASS |
| 9 Independent experimentation | M | M | M | M | M | M | M | M | M | 9/9 = 100% | PASS |
| 10 Diagnostic feedback names failing property | N | N | N | N | N | N | N | N | N | UNVERIFIED (not re-run) | – |
| 11 Creative challenge/extension feasible | M | M | M | M | M | M | M | M | M | 9/9 = 100% | PASS |
| 12 Reflection sound, not self-answering | M | M | M | M | M | M | M | M | M | 9/9 = 100% | PASS (P7 leak counted under 14d) |
| 13 Progression | M | M | M | M | M | M | M | M | M | 9/9 = 100% | PASS (carry-forward, read) |
| 14a Grader sound (starters fail, solutions pass, faults rejected) | **F** | M | M | M | M | **F** | M | M | M | 7/9 = 77.8% | FAIL |
| 14b Mastery integrity (Hint 3 persists; no bypass) | M | M | M | M | M | M | M | M | M | 9/9 | PASS (see P2A-105) |
| 14c Every objective has graded evidence | M | M | M | **F** | M | M | M | M | M | 8/9 = 88.9% | FAIL |
| 14d Transfer independent of previously shown material | M | M | M | M | M | M | **F** | **F** | M | 7/9 = 77.8% | FAIL |
| 15 Cultural accuracy (P3, P6, P9) + 3 Free Draw | – | – | M | – | – | M | – | – | M | 3/3 and 3/3 | PASS (templates carry "original, not historical" statement; read) |
| MCQ not guessable from length (correct option not the longest) | **F** | **F** | **F** | **F** | **F** | **F** | **F** | **F** | M | 1/9 = 11.1% | FAIL |

Free Draw templates (D1, D2, D11, D15): Blank Canvas, Rotated Square Rosette, Eight-Pointed Geometric Star: 3/3 met on reading and simulation (segments 1/32/8, as in the frozen-candidate matrix); UNVERIFIED for any change since 5c9edb2a beyond package-text identity.
Prior blockers resolved on this candidate: P2 half-hexagon text, P5 axis/quadrant misstatement, P8 signed Net Turn readout (-720), Debug-Tip/Worked-Example disclosure (P2 uses a different shape; hint disclosure now persistent), P3/P6/P9 culturalNote present, P4/P7 prerequisites.

## 4. Dispositions (P2A-084 .. 091)
| ID | Disposition |
|---|---|
| 084 disclosure and independent mastery | VERIFIED (persistence across restore/switch/retry; component test; no bypass found) |
| 085 constructions, main and transfer, independent geometry | NOT CLOSED: P1 (2) and P6 (5) genuine false accepts; P2A-102 |
| 086 MCQ accuracy, distractors, balance, length, feedback, retry | PARTIAL: answers correct and feedback sound; length cue 8/9; unlimited reset (P2A-105) |
| 087 objective-evidence mapping | PARTIAL: P4 Python correspondence formative only; P4 Pen Up now conceptual-assessed |
| 088 transfer P1 rectangle, P2 pentagon, P3 pinwheel (targets (±70,0),(±35,±61), tolerance 4 ≥ rounding 0.38), P5 right triangle, P8 star | P1/P2/P3 VERIFIED; P5 FAIL (P2A-102); P8 FAIL (P2A-103) |
| 089/090 language, transfer-mode UX, reflection labelled non-graded | PARTIAL: labels present ("Explain & Reflect (Not Graded)"); transfer hides hints per component test; readability and rendered UI UNVERIFIED |
| 091 curriculum metadata | PARTIAL: bogus refs, empty alignments, indicator codes in enrichment rejected (9 tests pass); registered records dangling (P2A-104); all projects remain `pending-verification`, no codes claimed |

## 5. Verdicts (educational, curriculum)
- Educational quality: NOT ACCEPTED (conditional): D2, 14a, 14c, 14d, MCQ-length below threshold.
- Curriculum alignment: CONDITIONAL: honest `pending-verification` status; no codes claimed; teacher/expert verification outstanding.
