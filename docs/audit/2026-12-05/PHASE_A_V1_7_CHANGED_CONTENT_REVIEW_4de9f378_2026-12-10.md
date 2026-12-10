# Phase A v1.7 changed-content review: candidate 4de9f378

- **Candidate:** `origin/phase-a/corrective-iteration-3` @ `4de9f378abcb13f0ea38224bc3dc3e74083ff621` (parent fc934048).
- **Scope:** this reviews only what changed from fc934048, following the coordinator's instruction. Results for fc934048 are in `PHASE_A_CLOSURE_RECONCILIATION_fc934048_2026-12-10.md` and are not merged into this file.

## Implementation differences from fc934048 (9 files)

- **`turtle-engine.ts`:** +22 lines, adding a new `expectedSideLengthPx` check, the Euclidean length of every drawn segment.
- **`pilot-projects.ts`:** 132 lines changed:
  - the P2 and P4 transfer goals;
  - 16 of 18 MCQ items rewritten (P6 and P8 primary unchanged);
  - 5 reflections rewritten (P1, P2, P3, P5, P9);
  - the P2 convex qualification;
  - the P3 Understand text.
- **`python-runner.ts`:** 5 lines, error-guidance text only. The sandbox, messaging and lifecycle code are unchanged.
- **Other files:** tests, the export script, package v1.7, and the dispositions document.
- **Unchanged files and what that means:**
  - `ArtCodingStudio.tsx` is byte-identical, so the mastery-integrity defects P2A-113 and P2A-114 are still present at 4de9f378.
  - The harness and manifest are unchanged, so v3.2 is still present.
- **Package:** v1.7 JSON LF SHA-256 is `98c05acb…`, as Gemini reported.

## P2A-107: side-length grading, independent oracle (`ts-probes5/p47b.ts`)

- **Method:** each case is a regular polygon with side s, start rotation, and left or right turns. The oracle expects PASS if and only if |s − target| ≤ 0.5.
- **P4 octagon (target 55):** rotations 0°, 10°, 22.5°, 45°, 90° and 137°; sides 54.4–55.6, 50.82, 45 and 65.
- **P2 pentagon (target 75, two colours):** rotations 0°, 18°, 27°, 36° and 200°; sides 74.4–75.6, 62, 70, 80 and 100.
- **Result:** 186 cases, 0 disagreements between grader and oracle.
  - Rotated valid octagons and pentagons now pass.
  - The rotated wrong-side case (50.82 at 22.5°), accepted by fc934048, is now rejected.
- **Residual (pre-existing, Low):** a side split into two segments (for example a colour change mid-side) is rejected. It is also rejected by `maxSegments` and the equal-side checks, which is a design choice and not new.
- **P2A-107: CLOSED-VERIFIED** at 4de9f378.

## P2A-110: all 18 MCQ items

- **Answer keys:** 18/18 are mathematically correct, checked by hand:
  - P2: 180° − 108° = 72°.
  - P6: 4×40 + 3×10 = 190.
  - P7: 5×40° = 200° < 360°, and 360°/60° = 6.
  - P8: gcd(7,3) = 1 means {7/3} visits all 7 vertices; the {8/2}, {9/3} and {10/4} early-closure counts are correct.
  - P9: 8×5 = 40 and 6×4 = 24.
  - P5: axis and quadrant statements are correct.
- **Position:**
  - Primary keys at positions 0/1/2/3: 2/2/3/2.
  - Reassessment keys: 3/2/2/2.
- **Length rank of the correct option:**
  - Primary: rank 1 ×2, rank 2 ×2, rank 3 ×3, rank 4 ×2.
  - Reassessment: 2/1/3/3.
  - The systematic second-longest cue is removed.
- **Quality, beyond length:**
  - Most items now use comparable phrasing and misconception-based distractors. Examples: P7 "40° cannot divide 360° evenly" (false, since 360/40 = 9), P8 gcd pairs, P9 "8 + 5", P6 "extra gap".
  - **Remaining implausible distractors (Low):**
    - P2 primary: "skips turning and steps back".
    - P3 primary: "Backward steps erase the second pen colour".
    - P3 reassessment: "needs four different colours".
    - P9 primary: "squares its repeat count".
  - **Remaining cue (Low):** in 5/18 items the correct option is the only one carrying a worked equation in parentheses (P2 reassessment, P6 reassessment, P7 reassessment, P9 primary and reassessment).
  - **P3 primary misalignment (Low):** the question asks about *mirror lines*, but the keyed answer explains only *rotation* ("a 90° turn matches the shape but swaps colours").
- **P2A-110: CLOSED** for the systematic length cue. Low residuals are recorded as P2A-119.

## P2A-111: reflections (D12) and cross-disclosure

- **New prompts:**
  - P1: skip the 4th turn between two squares.
  - P2: diagnose Turn Left 108° on a pentagon. Verified: five 108° turns give 3 crossings, as the prompt states.
  - P3: compare opposite-arm colouring.
  - P5: predict a +20 x-shift.
  - P9: compare two densification strategies.
- **Self-answering:** none of the five can be answered by copying visible Understand, Key Takeaway or explanation text. All require prediction, diagnosis or comparison.
- **D12 = 9/9 (100%).** Formative, non-scored status is preserved.
- **Cross-disclosure (new finding P2A-118, Medium):**
  - **P2:** the reflection poses the pentagon with 108° inside corners. That is the same scenario as the P2 fresh reassessment item ("108° inside corners, what outside turn?"), and it is the key step of the P2 transfer (pentagon, side 75).
    - The reflection is visible from the start, so a learner who works it out has rehearsed the reassessment answer (72°) and the transfer turn.
    - The reassessment is therefore not "fresh", and the transfer evidence is weakened.
  - **P3:** the reflection asks the learner to colour opposite arms the same and compare symmetry. That is exactly the P3 fresh reassessment item ("opposite arms red/blue, how does rotational symmetry change?").
  - **Required:** use different scenarios. For example, the P2 reflection could use a hexagon (120° inside, 60° turn) or a non-pentagon, and the P3 reflection could use a 3-colour or 6-arm case. Alternatively, change the reassessment items.

## P2 mathematical qualification and P3 language (D2/D3)

- **P2:** the Key Takeaway and MCQ explanations now say "simple convex polygon". The factual defect P2A-115 is CLOSED. The prior defect breaking the 100% factual requirement is therefore resolved; accuracy is 9/9.
- **P3:** the Understand text now reads "The plain outline matches on 4 turns and 4 folds (rotational and reflection symmetry) … the colours match on only 1 diagonal fold and a full 360° turn."
  - This is mathematically correct and the plain wording leads, with technical terms in parentheses.
  - The primary explanation ("4-way rotational symmetry") and the reassessment ("2-way rotational symmetry", "2-way colour rotational symmetry") still use order-of-rotational-symmetry terms.
  - Judged MET for Basic 4–6 by expert reading, provided a teacher confirms the term is introduced at this level. No teacher validation exists.
  - **D3 = 9/9**, with P3 provisional. P2A-116 is CLOSED pending teacher confirmation.

## P2A-112: Python async guidance

- **Top-level await:** the message now adds "in desktop Python 3.7+, place 'await' inside an 'async def' function and run it with asyncio.run()". That is accurate for desktop CPython and correctly says it is not supported here.
- **asyncio.run:** a new branch matches the exact Pyodide error previously observed on 98869b00: "RuntimeError: asyncio.run() cannot be called from a running event loop".
- **Rendered verification (`out/async5.mjs`, Chromium 159 and WebKit 27.2):**
  - Both messages render exactly as designed.
  - The recommended synchronous alternative (`def main(): …; main()`) runs (`SYNC_OK`).
  - Ordinary errors (ZeroDivisionError) are unaffected.
- **P2A-112: CLOSED-VERIFIED**, apart from the roadmap wording.
- **Roadmap wording (Low, OWNER_DECISION):** the message says "async execution support is planned on the Coding Platform roadmap". That is a forward-looking product commitment shown to learners, and only the owner can confirm it.

## D14 (4de9f378)

- **D14a:** 9/9. P2 and P4 are now enforced, and the others are unchanged and verified earlier.
- **D14b:** NOT ACCEPTED. `ArtCodingStudio.tsx` is unchanged, so the project-switch reset (P2A-113) and the "Independent Mastery!" label on guided completion (P2A-114) are still present.
  - The rendered evidence from fc934048 (`ui5.mjs`, `ui5_A_switch_bypass.png`) applies to 4de9f378 because the component is byte-identical. This is per the git diff, not a re-render.
- **D14c:** 9/9.
- **Next step:** re-verify after Gemini's mastery-integrity successor, covering project-switch persistence, assistance history, Restore Starter, guided vs independent labels, fresh reassessment, transfer, and the legitimate recovery paths.

## Regression at 4de9f378
- Package export re-run: only `generatedAt` and its hash differ, so parity holds.
- Vitest: 5 files and 36 tests pass (art-studio, python-runner sandbox, svg-sanitizer, architecture-boundaries).
- Tests not repeated at 4de9f378: the full suite, the TypeScript ratchet, and the build.
- Security sandbox code is unchanged apart from the guidance strings inside `friendlyError`, so the v3.2 30/30 evidence applies logically. Formal acceptance needs CI on the final SHA.

## Educational matrix at 4de9f378 (changed dimensions only; others carried from fc934048)
| Dim | Result | % |
|---|---|---|
| Accuracy: maths, factual, answer keys (18/18), schema | 9/9 | 100% |
| D2 statements true | 9/9 | 100% |
| D3 age-appropriate language | 9/9 (P3 provisional, teacher confirmation outstanding) | 100% |
| D12 reflection not self-answering | 9/9 | 100% |
| Reflection–reassessment independence (new) | 7/9 (P2, P3 cross-disclose) | 77.8% |
| MCQ: no systematic length or position cue | 18/18 | 100% |
| MCQ: distractor plausibility | 14/18 | 77.8% |
| D14a construction assessment valid | 9/9 | 100% |
| D14b mastery integrity | not accepted (P2A-113, P2A-114 unchanged code) | 0% |
| D14c objective evidence | 9/9 | 100% |

## Verdicts for 4de9f378
- **Technical accuracy:** ACCEPTED for the changed scope: graders, keys, parity and tests.
- **Educational quality:** NOT ACCEPTED (D14b; reflection cross-disclosure P2A-118; distractor plausibility P2A-119).
- **Curriculum alignment:** NOT ACCEPTED, unchanged.
- **Security:** MITIGATED on Chromium and WebKit; Firefox UNVERIFIED.
- **Performance:** PARTIALLY ACCEPTED, unchanged (latency yes; memory and Firefox open).
- **Production readiness:** NOT READY.

## Blockers before final CI
| # | Blocker | Sev | Owner | Closure |
|---|---|---|---|---|
| 1 | P2A-113 project-switch reset of concept attempts / assistance | Medium | Gemini | rendered re-test: switching projects preserves attempts and assistance; explanation reveal records assistance |
| 2 | P2A-114 "Independent Mastery!" on guided construction | Medium | Gemini | guided label on main project; independent only for transfer/reassessment; rendered re-test |
| 3 | P2A-118 P2/P3 reflection ↔ reassessment cross-disclosure | Medium | Gemini | different scenarios; re-review |
| 4 | P2A-109 curriculum record: 2 page corrections + 3 digests | Medium | Gemini (record) + owner/teacher (validation) | corrected record; alignment validation separate |
| 5 | Firefox for adversarial objectives (not in CI manifest) | Medium | Owner/coordinator decision | add Firefox to manifest and CI, or formally accept the e2e-only Firefox scope |
| 6 | Memory long-run series | Low–Med | CI or device | ≥200-run series with standby off; not provided by standard CI |
Recommendation: do not dispatch final CI on 4de9f378. Wait for Gemini's mastery-integrity successor, re-verify D14b in render, then recommend the exact SHA for the 5-job CI.
