# Phase A final independent acceptance and educational quality closure — candidate 98869b00

Candidate: `origin/phase-a/corrective-iteration-3` @ `98869b0067010ac17c83d842703b5ba12fd4721f` (parent e1e8e1f5; 11 files, +1193/-268). Audit worktree detached at that SHA; Gemini's branch unmodified. Available checkpoints confirmed by `git ls-remote`: audit/phaseA-final-reassessment 1a7512a2, audit/phaseA-integration-preview-p2a097 3012d34c, phase-a/corrective-iteration-3 98869b00, phase-a/corrective-iteration-2 7b9a951b, phase-a/final-integrated-candidate ea7fd2f1.

## A. Package v1.5 and parity
`docs/art-studio-phase-a-package.json` (art-studio-phase-a/1.5) and `docs/ART_STUDIO_SECOND_RATER_PACKAGE_V1_5.md` were delivered in full to ChatGPT. The export script was re-run on this exact SHA: only `generatedAt` (and the hash that derives from it) differs, so content parity holds. The package has no screenshots; rendered captures are in `evidence/final-98869b00/` (P1 desktop run, P1 after two wrong answers, P5 mobile 375 px).

## D. Security and harness (98869b00)
- **The successor does NOT contain harness v3.2** (`python-sandbox-adv.mjs` and the manifest are unchanged from e1e8e1f5, hash 1105da41). With v3.1 the gate would reject (P2A-108). Integration of v3.2 (hash 644323b8, branch audit/phaseA-integration-preview-p2a097 @ 3012d34c) remains open for Gemini.
- With v3.2 overlaid, nothing else changed: 30/30 mandatory on Chromium 159 and WebKit 27.2; tally PASS 33 / INCONCLUSIVE 2 / EXPECTED_LIMITATION 1 / FAIL 2 (the 2 FAIL and 2 INCONCLUSIVE are the informational REC1, REC2, V4-LEGACY, CTX1); gate ACCEPTED with --head=98869b00. Bypass state closed. G-series G0–G14 identical to e1e8e1f5 (G5/G11 AttributeError, closed); recovery run clean. NumPy and Matplotlib still run.
- python-runner.ts change (6 lines) only appends learner guidance to the stock await error. Verified: top-level await now reads "SyntaxError: 'await' outside function (line 2) — Top-level 'await' is not supported in this synchronous Python sandbox; use standard synchronous Python functions instead." asyncio.run remains the stock CPython text with no GAM EDU guidance (Low, P2A-112).
- Guarantees: opaque-origin iframe sandbox + CSP + validated messaging are the boundary; the Python import guard and JS allocation guards (256 MiB aggregate / 64 MiB single) are defence in depth. Residual: a user-space Python guard cannot be proven closed by absence of found bypasses; Firefox UNVERIFIED (cannot launch here; clean Linux CI required).
- Vitest: 5 files / 43 tests pass. TypeScript ratchet 351 <= 351 (clean tree). Production build not run in this window.

## B. Targeted educational verification (v1.5)
- **P2A-085:** 351-case replay unchanged: 22 accepts, 0 genuinely wrong (all similarity-equivalent), the 7 earlier false accepts rejected. Revised dimensional checks (±0.5 px, orientation-invariant major/minor): P1 transfer accepts 120×60 and 60×120, both turn directions, 120.4×60; rejects 121×60, 124×64, 130×60, 100×80. P6 transfer (gap 19.5–20.5, width 139.5–140.5): only the exact placement passes; ±1 px shifts rejected.
- **P2A-106:** CLOSED (orientation independence and gap tolerance now consistent with the stated 20 and 10).
- **P2A-107:** PARTIALLY CLOSED. P4 transfer prompt says "side 55" but an octagon of any side 46–100+ passes (width ≥ 110 only); P2 transfer says "equal sides of 75" but any equal side ≥ ~62 passes. Prompt and grader still disagree (Low, GEMINI_BUILD).
- **P2A-105:** 9 conceptual + 9 reassessment items, 18/18 keys verified by hand; correct position balanced (0:4, 1:5, 2:5, 3:4). Length cue: the correct option is the unique longest in 0/9 conceptual and 1/9 reassessment items (P4), but it is the second-longest (or tied) in 9/9 conceptual items, the longest distractor always being wrong — a reversed but systematic cue (**P2A-110**, Low, GEMINI_BUILD). UI flow verified: wrong, wrong → "Review & Try Again" / "Try Fresh Concept Check"; fresh item "Concept Check (Reassessment)" loads. Not verified in render: retention of assistance history after a correct fresh answer.
- **SR-01..09:** P2 duplication, P5/P7/P8 transfers, P7 Explain, P8 Debug Tip net-turn sign, P6 grader gaps confirmed corrected in the package text and grader. P6 Predict still states the band ends at +110 (answer derivable by one subtraction; Low, not scored as a leak).
- Observed: P1 concept answer appears verbatim in the visible Understand and Worked-Example Key Takeaway text; reflection prompts in P1, P2, P3, P5, P9 are answerable from displayed text (see D12).

## C. D1–D15 matrix (expert binary judgements: met/assessed; no learner, teacher or cultural-expert validation exists)
| Dim | Result | Basis |
|---|---|---|
| 1 Engine/grader/solution/schema accuracy | 9/9 | solutions pass, 351 replay 0 genuine wrong, parity, 43 tests |
| 2 Learner-facing statements true (incl. all 18 MCQ keys, all arithmetic) | 9/9 | full read of v1.5 text; every number hand-checked |
| 3 Age-appropriate language | 8/8 assessed + P3 not assessed | Flesch-Kincaid estimates 3.3–7.6 (Primary 3.3–4.9, JHS 4.8–6.4, Advanced 6.0–7.6); P3 uses "rotational/colour symmetry" at Basic 4–6: teacher confirmation needed |
| 4 Objectives achievable | 9/9 | objective map |
| 5 Conceptual explanation | 9/9 | read |
| 6 Worked example distinct and non-leaking | 9/9 | each differs from main and transfer |
| 7 Progressive hints | 9/9 | hints 1–2 non-disclosing, 3 flagged Assisted |
| 8 Guided discovery | 9/9 | read |
| 9 Independent experimentation | 9/9 | read |
| 10 Diagnostic feedback names failing property | 9/9 starters, 202/202 rejected single-fault mutants | every failing check carries label+detail |
| 11 Creative challenge feasible | 9/9 | read (not executed) |
| 12 Reflection not self-answering | 4/9 (fails P1, P2, P3, P5, P9) | same criterion as 5c9edb2a; rater may judge the criterion |
| 13 Progression | 9/9 | read |
| 14a Grader sound vs stated requirement | 7/9 (fails P2, P4 transfer size) | P2A-107 |
| 14b Mastery integrity | NOT VERIFIED | assistance-history retention not exercised end-to-end |
| 14c Every objective has non-reflection evidence | 9/9 | objectiveAssessmentMap |
| 15 Cultural accuracy | 3/3 + 2/2 templates | notes state "original, no cultural source claimed" |
Dimensions below the >95% threshold or unverified: 3 (P3 unassessed), 12, 14a, 14b. Educational quality is therefore NOT accepted. Mathematical, answer and schema accuracy: 100% on what was read and run.

## Curriculum (SR-10 / P2A-104)
The in-tree record `docs/curriculum/CURRICULUM_VERIFICATION_RECORD_V1.md` registers six indicator citations against three NaCCA documents by SHA-256. Independent check against the files available on this machine: the local computing PDF is the draft (SHA 96332e14, the record itself bars the draft); the local mathematics PDF is the SHS Sept 2023 edition but its digest (6c0b53dc) does not match the record's (46f95f9f). B7.4.2.1.1 and B8.4.2.1.2 exist in the draft with text consistent with "partial" classification; 2.3.1.LI.3 (rotation about the origin) is at doc p.221/pdf p.223, matching the record; **1.3.1.LI.3 (exterior angle theorem) is at doc p.93/pdf p.95 in my copy while the record cites p.81/pdf p.83** (P2A-109, Medium, JOINT_REVIEW: page citation not reproducible). JHS mathematics indicators B7.2.1.1.4 and B7.3.3.1.3 could not be checked (no JHS maths PDF here). Learner cards stay "pending-verification"; no official approval exists. Curriculum alignment: NOT ACCEPTED (record exists and is honestly scoped, but citations are not independently confirmed; owner to supply the registered final PDFs).

## E. Performance and memory (bounded, this machine, harness page, plain program)
- Consecutive plain runs n=20: Chromium p50 2706 ms, p95 3079 ms, max 3152; WebKit p50 2677, p95 2844, max 3043. Cold first run 2.8–3.0 s. Within the 4,500 ms budget. Gemini's 2565 ms p95 was not reproduced on this slower machine but is directionally consistent.
- Warm-cache n=5 cannot support a p95 (it equals the max). Standby-ready p95 (15 ms) was not independently measured (needs the UI prewarm flow).
- Memory: main-frame JS heap stayed 1.4–4.9 MB over 20 runs, but this excludes the worker/iframe and the OS working set. The 261→332 MB post-disposal rise is unexplained; I draw no leak or recovery inference. WebKit memory (P2A-094) is not obtainable through Playwright here and remains open; Firefox unverified. Standard CI does not provide memory or device evidence unless a job samples process RSS.
- Performance: NOT ACCEPTED as certified; bounded confirmation is favourable.

## Verdicts
Technical accuracy: PARTIAL (v3.2 not integrated; P2A-107 open). Educational quality: NOT ACCEPTED. Curriculum alignment: NOT ACCEPTED. Security: MITIGATED on Chromium and WebKit; Firefox UNVERIFIED. Performance: NOT ACCEPTED (bounded evidence favourable). Production readiness: NOT READY.

## G. Blockers and recommendation for final CI
| # | Blocker | Sev | Owner | Closure |
|---|---|---|---|---|
| 1 | Integrate harness v3.2 + manifest hash (P2A-108) | Medium | Gemini | successor contains hash 644323b8 on LF blob; gate accepts |
| 2 | P4/P2 transfer size vs grader (P2A-107) | Low | Gemini | grader enforces stated side or prompt reworded |
| 3 | Reflection prompts answered by visible text (D12) and MCQ reverse length cue (P2A-110) | Low–Med | Gemini + second rater | prompts rewritten; option lengths randomised |
| 4 | Curriculum page citations unreproducible (P2A-109) | Medium | Joint + owner supplies PDFs | page/edition match registered files |
| 5 | Assistance-history retention in render (D14b) | Med | Claude after #1–3 | end-to-end render test |
| 6 | Firefox, WebKit memory, repeated-run memory, standby p95 | Med | Linux CI | all 5 jobs pass, none skipped |
Recommendation: do not dispatch final CI on 98869b00. Request one successor containing blockers 1–3 (and the P2A-112 guidance), then dispatch the five-job CI on that SHA.
