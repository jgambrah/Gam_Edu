# Phase II — Iteration 2: Independent Verification Report (interim, for ChatGPT)

Auditor: Claude. Audited commit: **`eec685b462b071c8206e60b4cc24b991713a111f`** (HEAD of `student-enrichment-step5h-art-coding-foundation`, authored 2026-12-05 06:34 UTC). Every result below was produced against a pristine `git archive` extract of that commit, not the working tree.
**Not approved:** merge, deployment or production promotion. This is an interim verification, not the final acceptance audit.

## 1. Reconciliation with Gemini

| Item | Finding |
|---|---|
| Commit exists locally and on the remote branch | Yes (`git cat-file` = commit; `origin/student-enrichment-step5h-art-coding-foundation` contains it) |
| **Baseline drift (important)** | The original baseline was read from a live working tree while Gemini was committing. The Art Studio engine, pilot-project, studio-component and execution-contract files I read match `eec685b` by line count (653 / 323 / 927 / 239) but I did **not** hash them at the time, so I will not claim byte identity. My baseline reads of **`python-runner.ts`, `nursery-bloom/page.tsx` and `coding-club/page.tsx` pre-date the commit** (it adds `stopPython`, replaces the "Save Masterpiece" stub, fixes click scaling). The test files the commit adds did not exist when I searched for tests, so P2A-012 was true when written and is now superseded. No SHA is retro-assigned to the original audit. |
| Working tree vs `eec685b` right now | **Gemini has ~1,100 uncommitted lines of corrections** across 14 files (engine, studio, pilot projects, pilot challenges, execution contract, python-runner, nursery-bloom, coding-club page, tests, `.github/workflows/foundation-verification.yml`) plus an untracked `python-lifecycle.test.ts`. Also uncommitted and unrelated to this audit: `pronunciation.ts`. **None of that was audited.** I will verify it only against a SHA Gemini supplies. |
| My own changes | Only `docs/audit/2026-12-05/**` (new) and `docs/CONSOLIDATED_DEFECT_REGISTER.csv` (+27 rows, 7 status/severity edits, all mine). Nothing committed or pushed. |

## 2. Status matrix — 27 findings at `eec685b`

Severity distribution now: **5 High, 12 Medium, 10 Low (27)** — P2A-007 was downgraded (see note), two Low/Medium findings added.

| ID | Sev | Status at eec685b | Independent evidence |
|---|---|---|---|
| 001 empty-Repeat budget bypass | High | **OPEN – reproduced** | 60⁴ empty iterations 125 ms, 100⁴ 905 ms, `steps=0`; the 360⁴ worst case did **not return within 40 s** (killed); validator says ok. (`art-hang-probe.ts`) |
| 002 pilot projects pre-solved | High | **OPEN – reproduced in real UI** | Chromium + WebKit: Triangle, Diamond, Rosette, Star show "Challenge Mastered!" on load. Extra wrong answers accepted: right-isosceles "pennant" for the equilateral Triangle, pentagon (right and left) for the Star. |
| 003 silent clamp | High | **OPEN – reproduced** | forward 800 → `ok:true`, end (300,0); heptagon side 100 from origin ends (0.02,-9.07), ok:true |
| 004 false save | High | **PARTIALLY FIXED** | Parent commit: toast "Artwork Saved!", no download (reproduced). `eec685b`: button "Export PNG Artwork", real download 888×500, 1,596 non-white px, Chromium + WebKit. **Residual:** "Clear All" has no confirmation/undo in both. ArtCodingStudio "Clear blocks" same. |
| 005 tab switch wipes picture | High | **OPEN – confirmed** | Draw → Color Lab → Freestyle: 1,596 → 0 px, Chromium and WebKit, parent and `eec685b` |
| 006 click scaling | Med | **FIXED – verified** | After narrowing the viewport (scale 1.178): parent commit stamp lands at the unscaled point (wrong); `eec685b` lands at the intended point, both engines. Residual (not a P2A-006 defect): synchronous flood-fill 149–611 ms on a near-empty 888×500 canvas. |
| 007 junior_art_quests read | **Low (was Med)**, JOINT_REVIEW | OPEN | See §6 |
| 008 no pre-start timeout | Med | **OPEN – reproduced** | Package download stalled; `runPython(timeoutMs:5000)` still unresolved after 60 s (Chromium) |
| 009 result forgery | Med | **OPEN – CONFIRMED exploit** | Learner code `import js; js.postMessage(...)` returned `output:"FORGED", passed:true` although validation was `False` — Chromium **and** WebKit |
| 010 cancel / concurrency | Med | **PARTIALLY FIXED** | `stopPython()` exists and works (stop 2 ms after call, sandbox recovers, stop during package load and double-stop OK, both engines); only `InlineCodePlayground` uses it (Logic Lab / Python Academy have no Stop). **Concurrency still broken:** a timeout in run A made run B fail with "Stopped." (both engines). Not per-run. |
| 011 pilot-challenge schema | Med | not verified at `eec685b` | Commit file unchanged from baseline; Gemini's uncommitted work targets it. Re-check on SHA. |
| 012 no tests | Med | **PARTIALLY ADDRESSED** | 16 tests at `eec685b` pass, but they check only that the *solutions* pass; no starter-must-fail, wrong-answer, budget or oracle tests (all 12 of those fail, §3) |
| 013 closed-shape grader | Med | **OPEN – reproduced** | out-and-back grades "closed"; also see 002 |
| 014 numeric inputs | Med | **OPEN – confirmed in browser** | Typing "-50" yields "050"; clearing gives 0; forward 500 → check list shows "forward steps must be… -400 and 400" without naming the block while the status line still says "Loaded project…" |
| 015 editor capability | Med | **CONFIRMED** | Palette: Forward, Turn L/R, Repeat, Colour, Width, Pen Up/Down, Go To only; no Backward / Face / Clear, no add-inside-Repeat |
| 016 preview not equivalent | Low | **OPEN** | oracle P1: Python preview lacks `pencolor("#4F46E5")` / `pensize(3)` |
| 017 accessibility | Med | **CONFIRMED** | Studio: axe color-contrast (4.48 and 4.49 vs 4.5, 2 nodes) at 1280/768/360; "Challenge Mastered!" still shown after Reset with blank canvas. Nursery Bloom: axe **critical** `button-name` ×8, `label` ×1, contrast ×5; canvas not focusable, unnamed. No screen reader was used (see §7). |
| 018 playback / export | Low | **PARTIALLY CONFIRMED** | Export after Reset downloads a 1200×840 PNG with **0 non-white pixels** and says "Exported PNG image cleanly". Edit-during-animation race: transient glitch only; final state correct (48 lines) in both engines — severity unchanged, harm not reproduced |
| 019 Game Zone AI/XP | Med | not re-examined | unchanged |
| 020 offline trivia | Low | partially | `generateBooleanPuzzle`: 60,000 random puzzles (3 easy + 16 hard shapes) match an independent evaluator and every explanation ends with the correct value; Python-trivia generator not exhaustively tested |
| 021 Blockly/p5 | Low | unchanged | |
| 022 Pyodide delivery | Low | unchanged | |
| 023 invented stdin | Low | unchanged | |
| 024 duplicate architecture | Low | unchanged | |
| 025 loading/bundle | Low | **partially measured** | §5 |
| 026 (new) pseudocode runner | Med | OPEN | no LEFT/RIGHT/MID; partial output lost on error (§3.3) |
| 027 (new) BinaryCodeBreaker | Low | OPEN | constant solve id, unbounded `arcadeCompleted`, premature XP toast |

## 3. Independent test results

### 3.1 Engine oracle + adversarial suite (`evidence/art-oracle-suite.ts`, output `art-oracle-suite.eec685b.output.txt`)
47 checks: **35 pass, 12 fail** on `eec685b`.
- **Pass:** regular 3–12-gons match closed-form trigonometry (max deviation 0.020 px; an 11-gon reached 0.053 px — heading is rounded to 0.01°, sub-pixel, informational); star polygons {5/2}, {7/3}, {8/3} ≤ 0.021 px; malformed-AST corpus (15 cases) and a 1,000,000-node program rejected quickly; no prototype pollution; 3,000 random valid programs deterministic, never throw, worst 48 ms.
- **Fail:** forward 800 and heptagon (003); empty 60⁴/100⁴ repeats (001); Triangle, Diamond, Rosette, Star starters pass (002); three wrong answers accepted (013/002); Python preview (016).
- **Required execution-budget semantics (for Gemini's design):** charge **one unit per Repeat iteration, including empty bodies** against a separate cap (the uncommitted work names `maxLoopIterations: 20000`, which is the right shape); the cap must apply on validation of repeat-product as well as at run time; the failure must return `ok:false` with a message, not a partial "success".
- Suite is written so a correct engine turns it all green (exit 1 otherwise).

### 3.2 Python sandbox lifecycle (`evidence/python-sandbox-pw.mjs`, real `python-runner.ts` bundled unmodified; Chromium 159, WebKit 27.2)
- Opaque origin confirmed (`origin=null`; no `document`, `localStorage`, `caches`, `parent`; an empty `indexedDB` exists inside the opaque origin, harmless).
- Network: `fetch` to the harness origin, `example.com` and other jsDelivr paths refused; only the Pyodide path is reachable. (WebKit: first refusal logged; later fetches in that test ran past the 15 s limit, so the exfiltration test is conclusive only for the first refusal there.)
- Infinite loop: stopped at the limit, next run recovers. Output flood capped at 200,055 chars. **Memory exhaustion (Chromium):** `MemoryError` after 6.6 s on the pristine run (1.9 s on an earlier mid-edit run; variance noted), page alive, next run works — bounded. Not run in WebKit.
- Defects confirmed: forgery (009), pre-start hang (008), concurrent-run kill (010).

### 3.3 Other runners (`evidence/runners-oracle-suite.ts`) — 28/32 pass
Pseudocode: DIV/MOD, real division, FOR with STEP, zero-iteration FOR, WHILE, REPEAT-UNTIL, IF, CASE, arrays, FUNCTION/PROCEDURE, INPUT, `<>`, boolean operators, ROUND, INT all match hand-written expectations; infinite loop, 2⁴⁰ string doubling, unbounded recursion, huge arrays, output flood are all bounded. Fails: LEFT/RIGHT/MID and partial output (026). `InlineCodePlayground`: **diff reviewed only** (Stop button calls `stopPython`; friendly-error panel with `role="alert"`); not executed in a browser.

## 4. Mathematical and answer correctness evidence
Verified exactly: polygon/star vertex geometry (oracle above), pilot Square/Hexagon/Diamond/Rosette/Star **solution** geometry, three coding-challenge expected outputs (24, 36, Distinction/Pass/Retry, 12, 30, 0 by hand), Boolean puzzle generator (60,000 samples), Binary Code Breaker arithmetic. **Not 100 %:** the clamp (003) alters geometry; two graders accept wrong shapes (002/013). The 100 % mathematical/answer/schema bar is **not met at `eec685b`**.

## 5. Performance and cost
- Component bundles built with esbuild (minified, includes React DOM, so these are *upper bounds for the isolated page, not Next route transfers*): Art & Turtle Studio 188,107 B → **58,803 B gzip / 51,532 B brotli**; of that, Art Studio code ≈ 39,953 B min, React DOM 130,085 B (already shipped by Next). Nursery ArtStudio slice ≈ 15,173 B min + `tailwind-merge`. No `next build` was run (it would overwrite `.next` while Gemini works), so **real route transfer is still unmeasured**.
- Runtime: studio Run click → first task 2 ms; no Firestore, AI or network in the drawing path (no imports of either).
- Python first run 5.8–6.7 s (CDN, cold). Flood-fill UI stall 149–611 ms.

## 6. Tenant isolation: `junior_art_quests` intended access model
Evidence: `visibleForSchool()` comment — "Shared items (no school) plus this school's own — never another school's"; `juniorStamp()` stamps `schoolId`; `functions/backfill-junior-school.js` assigns `schoolId` from `createdBy` for this collection; rules `create` requires the teacher's own `schoolId`; an index on `(schoolId, createdAt)` exists. Against that, the rule is `read: if isSignedIn()` (reference-content pattern; `firestore.junior.rules.test.ts` pins that behaviour for *phonics and puzzles*, not for art quests). **Conclusion:** intended model is shared-bank + own-school; the rule and the browser-side filter disagree. Severity **downgraded Medium → Low** because the data is teacher-written drawing prompts (no personal data) and read-any is the deliberate pattern for sibling reference collections; reclassified `JOINT_REVIEW` (owner/Gemini/ChatGPT must decide whether prompts are reference content or school content). The emulator rules suite could **not** be run (no Java in this environment).

## 7. Not done / limits of this evidence
- **No real screen reader** (NVDA/VoiceOver) was run; accessibility evidence is axe-core, keyboard traversal (36 Tab presses reach Run, focus indicator present on every stop) and DOM measurement. 18 controls < 24 px and 39 < 44 px at 360 px (WCAG 2.2 2.5.8 exceptions not evaluated); 29 text nodes < 12 px.
- **No physical mobile device or real Safari**; "mobile" = Chromium/WebKit emulation at 360/768 px (no horizontal overflow in the studio, none in Nursery).
- Nursery Bloom was tested as a **verbatim slice** of `ArtStudio` with Firebase hooks stubbed, not inside the authenticated app.
- Logic Lab / Python Academy content, `InlineCodePlayground` execution, Game Zone AI flows, Python memory test in WebKit, Cambridge/NaCCA documents: not examined here. Content audit is planned separately (`PHASE2_CONTENT_AUDIT_WORKSTREAM.md`) and is deliberately not blocking the Art Studio iteration.

## 8. Acceptance verdict against the original 10 criteria (at `eec685b`)

| # | Criterion | Verdict |
|---|---|---|
| 1 | Engine safety | **FAIL** (001 reproduced) |
| 2 | Mathematical accuracy 100 % | **FAIL** (003) |
| 3 | Grader accuracy 100 % | **FAIL** (002/013) |
| 4 | Schema accuracy 100 % | **NOT VERIFIED** (011 pending Gemini's SHA) |
| 5 | Educational quality > 95 % | **NOT ASSESSED** — no rubric evidence exists; no percentage given |
| 6 | Accessibility | **FAIL / incomplete** (axe contrast, Nursery critical violations, no screen reader) |
| 7 | Nursery Art Studio | **PARTIAL** (save + click scaling fixed and verified; tab wipe, clear safety, a11y open) |
| 8 | Python runner | **FAIL** (008, 009 confirmed; 010 partial) |
| 9 | Cost / performance | **PARTIAL** (zero Firestore/AI confirmed; real route transfer unmeasured) |
| 10 | CI gates | **NOT VERIFIED** (workflow modified in the uncommitted tree; emulator tests not runnable here) |

## 9. Remaining risks and blockers
Blockers for acceptance: 001, 002, 003, 005, 008, 009; Gemini's uncommitted corrections need a SHA. Risks: real-device and screen-reader evidence absent; consolidated register statuses for the other 18 rows are unchanged and will be refreshed at the final audit.

## 10. Evidence index (`docs/audit/2026-12-05/evidence/`)
`art-oracle-suite.ts` (+ `.eec685b.output.txt`), `art-hang-probe.ts`, `art-engine-probe.ts`, `python-sandbox-pw.mjs` (run with env `PR_SRC` pointing at a pristine copy of `python-runner.ts`; outputs `python-sandbox.eec685b.chromium/webkit.output.txt`), `art-harness-build.mjs`, `art-studio-pw.mjs` (+ eec685b chromium/webkit outputs), `nursery-art-pw.mjs` (+ pre and eec685b × chromium/webkit outputs), `runners-oracle-suite.ts` (+ output; this one runs on the working tree, where `pseudocode-runner.ts` and `arcade-games.tsx` are unmodified relative to `eec685b`). Outputs produced against the in-flux working tree during development were deleted; every remaining output file is named for the commit it ran on (`eec685b`, or `pre` = parent of `eec685b`). `art-engine-probe.ts` was run on `eec685b` content and its numbers are quoted in the P2A-001/002/003 evidence, but its output file was not saved.
