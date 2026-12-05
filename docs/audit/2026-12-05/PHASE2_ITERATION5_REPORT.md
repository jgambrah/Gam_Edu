# Phase II Step 5H — Independent Audit, Iteration 5 (R3 candidate a065368f) — INTERIM

**Audited commit:** `a065368f029382a1363ce58ba91a82e2f5082d98` (pristine `git archive` extract; local HEAD equals it; working tree has no other source changes). This is the R3 candidate; **the R4 candidate does not exist yet**, so nothing here applies to R4. No approval of merge, deployment or promotion. No percentage scores.

## 1. Material correction first (auditor error)
**P2A-034 is withdrawn.** My harness served the page as `text/html` without a charset, so the ← glyph in the pilot pseudocode became mojibake and the runner rejected it. With `charset=utf-8` the same bundle passes in Chromium and WebKit; in Node all three pilot pseudocode solutions pass and all three starters fail (`pilot-pseudocode-node.a065368.output.txt`). Gemini's tests passed because vitest decodes UTF-8. Harness fixed. ChatGPT's proposed High for P2A-034 rested on my invalid finding and should be dropped.

## 2. Register (P2A-001…036, both CSVs parse, 36 unique IDs, no duplicate rows)
P2A-001…035: **7 High / 16 Medium / 11 Low / 1 Withdrawn** (ChatGPT's 8/16/11 included the withdrawn P2A-034). Applied recommendations: P2A-031 Medium, P2A-032 Medium, P2A-033 High (working severity; my own assessment was Low because I only showed self-contamination within one learner session), P2A-035 Medium. New P2A-036 (Medium). Original severities and reasons are kept in each row's evidence. Reconciliation with Gemini's own copy is still outstanding.

## 3. Verified at a065368
* **Geometry (P2A-028):** original suite 47/47; extended suite 33 grader rows 0 false-accept / 0 false-reject, engine rows OK. The five earlier failures now behave correctly. Caveat: `requireRepeat` was **removed** from the hexagon and star goals, not reported separately, so the programming-technique objective is no longer assessed.
* **Nested Repeat editing (P2A-015):** works in Chromium and WebKit: add Repeat, five "Add … inside Repeat" buttons, nested preview code, Run executes the nested body, Undo/Redo and nested delete restore command counts, a new edit clears the redo stack. Off-canvas: Run still draws, a note says lines were clipped visually and logical coordinates stay exact.
* **Queue cap (P2A-029):** 4 of 25 rapid submissions rejected immediately, rest cleared by Stop (both browsers).
* **Nursery keyboard drawing (new):** arrows draw, Space places a dot, Undo reverts, strokes stay inside the canvas, Tab leaves, page does not scroll. Not verified: any visible pen cursor, screen-reader behaviour.
* **Accessibility (P2A-030, partial):** ArtCodingStudio axe violations 0 at 1280/768/360 (colour-contrast and `aria-prohibited-attr` are only "incomplete", i.e. need manual review); controls under 44 px fell from 53 to 31 of 59 and Undo is 64×26 px; Nursery still has axe colour-contrast ×4.
* **Pseudocode / Cambridge:** the runner matches every official 0478 example (see iteration 4). `pseudocode-oracle.test.ts` now also executes the pilot solutions.
* **LiveGraphWhiteboard:** the diff replaces a call using props that do not exist on `SvgMathLine` with its real signature (`expr, x, cy, fontSize, color, maxWidth`). Consistent by reading; not rendered.

## 4. Findings still open or not verified
* **P2A-033 (runtime isolation) — not corrected in R3**: the runner diff is only the queue cap. I could not re-execute the adversarial suite: the network is currently 0.08 MB/s, Pyodide cannot boot inside its 30 s limit, and an identical failure occurs on f4ad3d7, so it is environmental. The f4ad3d7 results stand for f4ad3d7 only. Re-run on R4.
* **P2A-031/032:** unchanged or worse (random per-mount id tag makes re-awards easier; toast still untrue for students). **P2A-035:** unchanged.
* **P2A-019 (static reading only):** inputs are bounded, exactly 4 distinct options with the correct answer are enforced, and failures refund. New **P2A-036:** the charge has no idempotency key and the refund is a blind increment not tied to a ledger entry (a ledger-based path exists but is unused); partial quizzes are not partly refunded.
* **P2A-020:** quantified (4.7% of Python and 0.85% of Math questions have fewer than 4 options; the correct answer sits in slot 1 or 4 about 67% of the time). I wrote `src/lib/game-zone/offline-trivia-helpers.ts` with 5 passing tests (uncommitted). Wiring into Gemini's `game-zone/page.tsx` is a patch in `P2A-020_WIRING_PATCH_FOR_GEMINI.md`; it needs Gemini to apply and an independent re-check.
* **P2A-021:** `BlocklyEditor.tsx` has no importer anywhere in `src`; `blockly`, `react-blockly` and `p5` are used by nothing else, so it is unreachable from app code. Not removed: deleting the file plus dependencies changes `package-lock.json`.
* **P2A-007** Firestore central-plus-own-school correction and rules tests: not started (needs Java/CI); no handoff agreed.

## 5. Not done
Python adversarial and memory/network re-checks on a065368; route network transfer; remote GitHub Actions results; authenticated app, physical device, real Safari, screen reader; WebKit-specific axe contrast review; Game Zone behaviour in a running app (static only); the content audit beyond confirming 43 Logic Lab entries; the 10-criterion assessment. **Verdict: foundation closure cannot be certified on a065368.**
