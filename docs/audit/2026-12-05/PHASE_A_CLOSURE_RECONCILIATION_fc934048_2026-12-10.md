# Phase A closure reconciliation: candidate fc934048

- **Candidate:** `origin/phase-a/corrective-iteration-3` @ `fc934048fe4c83ddae4cdd38fbbfb95895735300`, one commit on top of 98869b00. It touches 14 files: harness, manifest, P4 transfer goal, package v1.6, dispositions and Gemini's perf/UI evidence.
- **Worktree:** detached, with Gemini's branch left unmodified.
- **Evidence reuse:** evidence from 98869b00 (audit `bb3a410e`) is reused only where the relevant files are byte-identical.

## 0. What changed from 98869b00 (verified by diff)

- Harness `python-sandbox-adv.mjs` and the manifest's `expectedHarnessSha256` changed. Nothing else in `scripts/audit` changed.
- `pilot-projects.ts` changed by 1 line: the P4 transfer goal changed from `minBoundingWidth:110` to `expectedBoundingDims {132.78, 132.78, ±1}`. The matching unit test was added.
- Package: `ART_STUDIO_SECOND_RATER_PACKAGE_V1_6.md` (LF SHA-256 `7eef7c72…`) and JSON v1.6 (LF SHA-256 `b95424cc…`, which matches Gemini's claim).
  - The v1.6 markdown differs from v1.5 in only 4 lines: the title, schema, JSON hash and the P4 transfer goal spec.
  - **No learner-facing text, MCQ item, reflection, P2/P3/P7 wording or UI code changed.** `ArtCodingStudio.tsx`, `python-runner.ts` and `turtle-engine.ts` are byte-identical to 98869b00.
  - Therefore the coordinator brief's §4–§7 premise that the MCQ pools, reflections and P2/P3/P7 wording were corrected does not hold for this SHA.
- Gemini also added `docs/evidence/phase-a-corr3/` (perf script and results, plus 4 UI screenshots).

## D. Security harness acceptance

- **Harness identity:** the committed harness LF SHA-256 is `644323b8d00ac97341e1b1f7a21c5a1f753f226e70dbb950f3b8ebb4e50a90da`. This is identical to the approved v3.2 at `3012d34c`, and the manifest `expectedHarnessSha256` is the same value.
- **Mandatory objectives:** the manifest is unchanged apart from the hash, so all 30 mandatory IDs are preserved. `requiredBrowsers` is `[chromium, webkit]`.
- **Evidence reuse:** `python-runner.ts` and the sandbox components are byte-identical to 98869b00. The 98869b00 v3.2 results therefore stand as the independent security evidence for the implementation:
  - 30/30 mandatory on Chromium 159 and WebKit 27.2.
  - Tally PASS 33 / INCONCLUSIVE 2 / EXPECTED_LIMITATION 1 / FAIL 2. The non-PASS entries are informational: REC1, REC2, V4-LEGACY and CTX1.
  - G-series closed.
- **The gate binds results to the HEAD SHA,** so the gate correctly REJECTS the reused 98869b00 result files against `--head=fc934048`. Formal gate acceptance must come from the CI run on fc934048 (or its successor).
- **CI scope:**
  - The 30-objective adversarial gate runs on Chromium and WebKit only.
  - Firefox is exercised by `tests/e2e/python-sandbox.spec.ts` in the same workflow, not by the 30 adversarial objectives.
  - Firefox is UNVERIFIED for the adversarial objectives, and the current CI design will not change that. If the coordinator requires Firefox for the 30 objectives, the manifest's `requiredBrowsers` and the CI loop must add Firefox (OWNER_DECISION / JOINT_REVIEW).
- **Verdict:** v3.2 integration is ACCEPTED and P2A-108 is CLOSED for integration. Security is MITIGATED on Chromium and WebKit, and Firefox is UNVERIFIED.

## Construction assessment (P2A-107), independent geometric oracle (`ts-probes5/p47.ts`)

The oracle walks the turtle path for side s, start heading a and turn direction, and takes the bounding box. Its results match the engine's to 0.01 px.

| Case (regular octagon) | Oracle bbox | Grader | Correct? |
|---|---|---|---|
| side 55, heading 0, left or right | 132.78² | PASS | yes |
| side 55, start rotated 45° or 90° | 132.78² | PASS | yes |
| side 55, start rotated 22.5° (vertex-up) | 143.72² | **FAIL** | **no: valid octagon rejected** |
| side 55, start rotated 10° | 140.32² | **FAIL** | **no** |
| side 50.82, rotated 22.5° | 132.80² | **PASS** | **no: wrong side accepted** |
| side 54.6 / 55.4 | 131.8 / 133.8 | PASS | tolerance ±1 px ≈ ±0.41 side; looser than the ±0.5 px stated elsewhere |
| side 54 / 56 / 45 / 65 | — | FAIL | yes |

- The bounding box of a regular octagon depends on orientation: it is s(1+√2) edge-aligned and s/sin 22.5° = 2.613s vertex-up.
- The prompt ("regular 8-sided octagon (side 55)") does not fix an orientation. The engine accepts an initial turn under `requireEqualTurns`, and the rotated cases fail only the dimension check. The grader therefore still does not measure the stated requirement, the side length.
- The correct criterion is side length. `requireEqualSides` already computes it, so the grader should assert the side value with ±0.5 tolerance rather than the bounding box.
- **P2 transfer (side 75):** the goal is unchanged (`minBoundingWidth:100`). The earlier evidence stands: any equal side of about 62 or more passes.
- **P2A-107: OPEN.**
  - P4: the fix is orientation-dependent. It rejects valid answers and accepts an invalid one.
  - P2: not addressed.
  - Severity raised to Medium because valid learner work is now rejected. Class GEMINI_BUILD.
- **351-case replay:** the replay framework (`fault5.ts`) covers the main and transfer goals. The only goal changed is P4 transfer. The targeted cases above supersede the replay for that goal, and all other goals are byte-identical, so the 98869b00 result stands for them: 22 similarity-equivalent accepts, 0 genuinely wrong.

## Conceptual assessment quality (P2A-105 / P2A-110)

- The items are unchanged from v1.5, so the prior evidence stands.
- 18/18 keys are correct, and position counts are balanced.
- The correct option is the second-longest or tied in 9/9 primary items, while the longest option is always a distractor. This is a systematic cue that the coordinator also confirmed independently.
- Beyond length, the issue is qualitative. Several distractors are implausible or absurd, which makes elimination trivial without understanding:
  - P2: "skips turning and steps backward".
  - P3: "Backward steps erase colour".
  - P3: "needs four different colours".
- P3's correct primary option ("a turn matches the outline while moving one colour onto another") is vague for Basic 4–6.
- Each project has one fresh item, with no larger pool.
- **P2A-110: OPEN (Low→Medium, GEMINI_BUILD).**

## Reflection quality (D12 / P2A-111)

- The prompts are unchanged.
- The P1, P2, P3, P5 and P9 reflections remain answerable by restating visible Understand, Key Takeaway or explanation text. For example, P2 asks "Why does the turtle turn 120° when the inside corner is 60°?", and both the Understand text and the Worked Example Key Takeaway state it.
- **D12 = 4/9 (44%).** P2A-111 OPEN.

## Mathematical and language review (coordinator observations)

- **P2 exterior angle:** the Key Takeaway "For any simple closed polygon, the turtle turns the outside angle (180° minus the inside corner)" is false as written for non-convex polygons, where the reflex corner reverses the turn direction.
  - It needs the qualification "convex", as P4 already says.
  - Classified as a factual-accuracy defect (Low, GEMINI_BUILD). It breaks the 100% factual requirement until fixed.
- **P3 language:** the phrases "4-way spin symmetry", "colour spin drops to 1 full 360° turn", "2-way colour rotational symmetry" and "diagonal fold line" are mathematically correct. However, they exceed Basic 4–6 language and introduce rotational symmetry with order notation in an unscaffolded way.
  - D3 for P3 is NOT MET. This is an expert judgement, with no teacher validation.
  - D3 = 8/9 (88.9%).
- **P4 orientation dependence:** confirmed (see above).
- **P7 and guided projects vs independent mastery:** confirmed in code and render.
  - Fixing the near-complete starter of any guided project, with the worked example and hints 1–2 available, shows the badge **"Independent Mastery!"** (`ArtCodingStudio.tsx` ~L1488).
  - This conflates guided completion with independent mastery. Independent evidence exists only on the transfer challenge.
  - Classified as a mastery-terminology defect (Medium, GEMINI_BUILD).

## Mastery integrity (D14b), rendered in Chromium 159, desktop 1280 and mobile 375 (`out/ui5.mjs`)

| Scenario (P1) | Observed status / badge / assisted history | Verdict |
|---|---|---|
| Wrong, wrong (explanation revealed) | not-yet / "Review explanation below" / false | ok |
| **Then switch to another project and back, then answer correctly** | **mastered / "Concept Checked!" / false** | **DEFECT: explanation seen, independent status awarded, no assistance recorded** |
| Wrong then correct on 2nd try | mastered / "Concept Checked!" / false | weak evidence: blind guessing reaches "mastered" with probability 1/2 per item |
| Wrong ×2 → Try Fresh → correct | mastered / "Concept Mastered (Reassessment)!" / true | ok (history retained) |
| Then switch away and back | unanswered, primary / history true | history kept; mastered state not retained |
| Fresh wrong ×2 → Review & Try Again → correct | assisted-review / "Reviewed with Explanation" / true | ok |
| Mobile 375: fresh mastered | mastered, scrollWidth 375 (no overflow) | ok |

- **Root cause:** `loadProject` resets `conceptAttempts` and `conceptChecked`. Assistance is recorded only when the learner clicks "Review & Try Again" or "Try Fresh Concept Check". Seeing the explanation after the second wrong answer is not recorded.
- **Other limits:**
  - Assistance history is React state only, so it is lost on reload, and no mastery record persists.
  - A single 4-option item with 2 tries is weak independent evidence.
- **D14b: NOT ACCEPTED** (new P2A-113, Medium, GEMINI_BUILD).
- Gemini's screenshot `02-p2-fresh-reassessment-mastered.png` shows the happy path only.

## Educational scoring matrix (v1.6 at fc934048; expert binary judgements, no teacher, learner or cultural-expert validation)

| Dim | Met / assessed | % | Change vs 98869b00 | Basis |
|---|---|---|---|---|
| Accuracy: maths, programming, answer keys, schema | **8/9 projects** | 88.9% | ↓ | P2 non-convex overgeneralisation; 18/18 keys correct; parity holds |
| D1 Engine/grader/solution/schema | 9/9 | 100% | = | solutions pass; 43 tests (see run note) |
| D2 Learner statements true | 8/9 | 88.9% | ↓ | P2 Key Takeaway |
| D3 Age-appropriate language | 8/9 | 88.9% | P3 now assessed: not met | FK 3.3–7.6 within tier; P3 terminology |
| D4 Objectives achievable | 9/9 | 100% | = | |
| D5 Conceptual explanation | 9/9 | 100% | = | |
| D6 Worked example distinct | 9/9 | 100% | = | |
| D7 Progressive hints | 9/9 | 100% | = | |
| D8 Guided discovery | 9/9 | 100% | = | |
| D9 Independent experimentation | 9/9 | 100% | = | |
| D10 Diagnostic feedback | 9/9 starters; 202/202 mutants | 100% | = | |
| D11 Creative challenge | 9/9 | 100% | = | |
| D12 Reflection not self-answering | 4/9 | 44.4% | = | P2A-111 |
| D13 Progression | 9/9 | 100% | = | |
| D14a Construction assessment valid vs stated requirement | 7/9 | 77.8% | = (P4 changed failure mode) | P2 side 75 unenforced; P4 orientation-dependent |
| D14b Mastery integrity | 0/1 system behaviours accepted | 0% | now verified: fails | P2A-113; "Independent Mastery!" label on guided work |
| D14c Objective evidence | 9/9 | 100% | = | |
| D15 Cultural accuracy | 3/3 + 2/2 | 100% | = | originality notes only; no cultural-expert validation |
| Conceptual MCQ quality (P2A-110) | 0/9 free of the systematic cue | 0% | = | |

**Failing (below the >95% requirement):** accuracy, D2, D3, D12, D14a, D14b and MCQ quality. **Educational quality: NOT ACCEPTED.**

## Curriculum source reconciliation (owner-supplied files, fingerprinted)

| File | SHA-256 | Pages | Edition (title page) | Record digest | Match |
|---|---|---|---|---|---|
| `computing (3).pdf` | `4d157e4e…` | 95 | NaCCA Computing CCP JHS1–3, Sept 2020 | `39b036c6…` (127 pp) | **no** |
| `mathematics-1 (2).pdf` | `220a7c1d…` | 259 | NaCCA Mathematics CCP JHS1–3, Sept 2020 | `805419e6…` (145 pp) | **no** |
| `Mathematics-Curriculum.pdf` | `6c0b53dc…` | 351 | NaCCA SHS Mathematics, Sept 2023 | `46f95f9f…` (351 pp) | **no** |

- The owner-supplied files are the controlling editions (title pages verified). The record's digests and two of its page counts do not reproduce, so the record was not built from these exact files.
- Citations checked against the controlling files. Page numbers are given as printed (doc) page and PDF index.

| Indicator | Record (doc / pdf) | Found in controlling file | Result | Classification check |
|---|---|---|---|---|
| B7.4.2.1.1 | p.21 / pdf 50 | p.21 / pdf 50 | ✔ | "partial" plausible (sequence, selection, iteration) |
| B8.4.2.1.2 | p.37 / pdf 66 | p.37 / pdf 66 | ✔ | "partial" plausible |
| B7.2.1.1.4 | p.65 / pdf 95 | **p.31 / pdf 61** (pdf 95 is triangle area, B7.3.2.2) | ✘ wrong page | "partial" plausible (indicator includes tables of values and graphs) |
| B7.3.3.1.3 | p.75 / pdf 105 | p.75 / pdf 105 | ✔ | "partial" plausible (translation by a given vector) |
| 1.3.1.LI.3 | p.81 / pdf 83 | **p.93 / pdf 95** | ✘ wrong page | foundational-readiness plausible |
| 2.3.1.LI.3 | p.221 / pdf 223 | p.221 / pdf 223 | ✔ | "partial" plausible |

- **Result:** 4/6 citations reproduce, and 2/6 are on the wrong page. Content classifications are plausible for 6/6.
- This is a record-accuracy defect, not an instructional one: P2A-109 is re-scoped to "record digests and 2 page citations wrong".
- All learner cards still say "pending-verification", and no card claims indicator codes. No curriculum alignment can be claimed until the record is corrected and an official or teacher reviewer validates it.
- **Curriculum verdict: NOT ACCEPTED.** The record is source-accurate for 4/6 citations, and alignment is not validated.

## Python compatibility (P2A-101 / P2A-112)

- `python-runner.ts` is unchanged, so the prior probes stand.
  - Top-level `await` produces the guidance "Top-level 'await' is not supported in this synchronous Python sandbox; use standard synchronous Python functions instead."
  - `asyncio.run(main())` fails with the stock CPython error (Gemini's own `perf-n20-results.json` also records `asyncDefRunOk:false`). The guidance is therefore correct not to recommend asyncio.
- **Inconsistency:** Gemini's committed perf JSON quotes an older message that recommends `asyncio.run(main())`. That alternative does not work, and the evidence file is stale against the code (Low).
- P2A-112 (no guidance on the asyncio.run error) remains OPEN (Low).

## Performance and memory (candidate fc934048; python-runner.ts identical to 98869b00 and 4de9f378 except the 4de9f378 error-text change)

### The two benchmark references that do not exist
- Gemini's `docs/evidence/phase-a-corr3/perf-n20-benchmark.mjs` calls `PR.prewarmPythonSandbox?.()` and `PR.disposePythonStandby?.()`.
- Neither is exported by `python-runner.ts`. The runtime export list was captured in `perf5.*.json → api`. Because of the `?.` optional chaining, both calls are silent no-ops.
- The real controls are:
  - `setStandbyPrewarmEnabled(false)` destroys the standby iframe immediately.
  - The single-slot standby is scheduled automatically (debounced) after each completed run.

### Impact on Gemini's reported numbers
| Gemini measurement | Valid? | Reason |
|---|---|---|
| Standby-ready p95 15 ms | Mostly valid | Standby was being prepared automatically after each run, so the 4.2 s wait did measure standby promotion. The no-op prewarm call did not matter. |
| Consecutive p95 2,565 ms | Valid | Back-to-back runs. |
| Warm-fresh n=5 | Valid but underpowered | `setStandbyPrewarmEnabled(false)` is a real export. A p95 of n=5 is the maximum. |
| "Post-disposal" 261 → 332 MB | **Mislabelled** | No disposal happened: standby stayed enabled. The +71 MB at 10 s is the automatic standby Pyodide boot. |
| WorkingSet64 series | Boundary flawed | It summed every `chrome-headless-shell` process on the machine, not only the benchmark's own browser. |

### Independent re-run (`evidence/final-fc934048/perf5.mjs`)
- **Workload:** the same programs as Gemini's script.
- **Memory boundary:** working set and private bytes summed over the browser process tree launched by the script only (descendants of the node PID, 7 processes).
- **Standby:** the real `setStandbyPrewarmEnabled` API is used for standby control.

Chromium 159:
- **Active execution, consecutive n=20:** p50 2,407 ms, p95 2,685 ms, max 2,698 ms (budget 4,500). Pass.
- **Standby-ready n=20:** p50 11 ms, p95 220 ms, max 2,495 ms (budget 500). The p95 passes.
  - Sample 1 is cold by design: standby is created only after a completed run.
  - One 220 ms sample was observed.
  - Gemini's 15 ms p95 is not reproduced. p95 is within budget, but the tail is wider.
- **Warm-cache fresh startup, standby disabled, n=20:** p50 2,794 ms, p95 3,024 ms (budget 5,000). Pass.
- **Standby cleanup:** `setStandbyPrewarmEnabled(false)` reduces iframes from 1 to 0 immediately. Pass.
- **Worker disposal:** 0 iframes remain after the consecutive block, so per-run destruction is confirmed.
- **Automatic standby preparation and idle standby (standby enabled):**
  - Working set 356.7 MB at t=0 s (0 iframes).
  - 428.7 MB at 10 s (1 iframe: standby booted).
  - 408.1 MB at 60 s.
  - This reproduces Gemini's +71 MB "post-disposal" rise as standby preparation.
- **Idle with standby disabled:** 347.5 → 340.4 MB over 40 s, with 0 iframes. No re-boot and a slow decline.
- **Repeated-run memory:** the tree working set was 269 MB at baseline, before any Pyodide.
  - Block 1 (20 runs): 346.9 → 354.0 MB.
  - Block 2 (20 runs): 355.6 → 365.2 MB.
  - After 30 s with standby disabled: 364.1 MB working set, 224 MB private.
- **Standby expiration:** not observed within 60 s (iframe still present). The idle timer value was not measured.

### Bounded conclusion
- **Execution, standby, warm and cleanup latencies** are within budget on Chromium. The standby tail is wider than Gemini reported.
- **The memory rise previously reported is explained** by automatic standby preparation, not by a failure to release memory.
- **Unresolved memory behaviour:**
  - Memory retained by browser processes rises by about 10 MB per 20 runs, with no plateau shown over 60 runs.
  - The tree does not return to its pre-Pyodide baseline. Some of that is expected browser code and HTTP cache.
- **No leak is concluded, and full recovery is not claimed.** A longer series (≥200 runs) with standby disabled, on Linux CI or a clean device, is needed.

### WebKit 27.2 (Playwright WebKit on Windows; not Safari), same script
- **Consecutive, n=20:** p50 2,036 ms, p95 2,431 ms, max 6,291 ms (one outlier). Within budget.
- **Warm-fresh, n=20:** p50 2,642 ms, p95 3,359 ms. Within budget.
- **Standby-ready, first run:** p95 2,722 ms, which fails the 500 ms budget.
  - Runs 17–19 found no ready standby after 4.2 s (3,193 / 2,381 / 378 ms) while another audit process was using CPU.
- **Standby-ready, clean re-run (`sb5.mjs`, n=20, standby iframe present before every run):**
  - WebKit: p50 30 ms, p95 42 ms.
  - Chromium: p50 7 ms, p95 11 ms.
  - Conclusion: latency is within budget when standby is ready. Under CPU load, standby preparation can take more than 4 s, and a learner who runs before it is ready gets cold-start latency (about 2.4–3.2 s). This is a load-sensitive tail, not a defect.
- **Standby cleanup:** iframes 1 → 0. Per-run disposal leaves 0 iframes.
- **Memory (P2A-094):** tree of 10 processes. Values are working set, with private bytes in brackets.
  - **Baseline:** 274 MB [1,156 MB].
  - **After standby:** 564 MB [1,370 MB].
  - **Consecutive runs:** 572–665 MB, noisy, with no monotonic trend.
  - **Idle, standby on:** +72 MB at 10 s (standby booted), stable to 60 s.
  - **Idle, standby off:** 631 → 553 MB within 10 s, then stable.
  - **Second block:** 676 → 712 MB.
  - **After 30 s with standby off:** 570 MB [1,390 MB].
- **Interpretation:** WebKit releases about 80 MB within 10 s of standby being disabled, but stays about 300 MB above its pre-Pyodide baseline. Private bytes on Windows WebKit include large reservations and are not comparable to Chromium. No leak or full-recovery conclusion.
- **P2A-094:** WebKit memory evidence now exists at process-tree level on Windows. Safari or macOS device evidence still does not exist.

### Performance verdict (bounded)
- **Latency:** all four budgets are met on Chromium and WebKit when measured under clean conditions.
- **Memory:** the post-disposal rise is explained, and cleanup works. Retained process memory and slow growth across 40–60 runs remain uncharacterised, and Firefox is unverified.
- **Overall:** PARTIALLY ACCEPTED. Latency is accepted for Chromium and WebKit. Memory needs a longer Linux CI or device series, and Firefox evidence is still missing.

## Curriculum: per-citation table (bibliographic accuracy vs substantive alignment)
| # | Reference document (owner-supplied) | SHA-256 | Indicator | Recorded page (doc / pdf) | Correct printed page | Correct PDF index | Bibliographic | Substantive alignment | Required correction |
|---|---|---|---|---|---|---|---|---|---|
| 1 | computing (3).pdf, JHS Computing Sept 2020, 95 pp | 4d157e4ed4acf74879a0b8f7378319221ee639f42ce0d3b5eb820029210253fe | B7.4.2.1.1 | 21 / 50 | 21 | 50 | correct | partial: plausible (sequence and counted iteration; omits selection and flowchart symbols), not validated | replace record digest (39b036c6…) and page count (127) |
| 2 | same | same | B8.4.2.1.2 | 37 / 66 | 37 | 66 | correct | partial: plausible, not validated | digest and page count as above |
| 3 | mathematics-1 (2).pdf, JHS Mathematics Sept 2020, 259 pp | 220a7c1d435ecb4d81bd90bd081c44038aeab3a28a5e9f888128a4b450ef4bd2 | B7.2.1.1.4 | **65 / 95** | **31** | **61** | **wrong** (pdf 95 = B7.3.2.2, triangle area) | partial: plausible (coordinate plotting; indicator also covers tables of values and graphs) | **change to p.31 / pdf 61**; replace digest (805419e6…) and page count (145) |
| 4 | same | same | B7.3.3.1.3 | 75 / 105 | 75 | 105 | correct | partial: plausible (translation by a given vector) | digest and page count |
| 5 | Mathematics-Curriculum.pdf, SHS Mathematics Sept 2023, 351 pp | 6c0b53dc3c8b58a0743e3c9883578291f2b01d6f6072e352014f30eb4c6c2cfa | 1.3.1.LI.3 | **81 / 83** | **93** | **95** | **wrong** | foundational-readiness: plausible | **change to p.93 / pdf 95**; replace digest (46f95f9f…) |
| 6 | same | same | 2.3.1.LI.3 | 221 / 223 | 221 | 223 | correct | partial: plausible | digest |

- **Bibliographic accuracy:** 4/6 citations are correct. 0/3 registered digests reproduce.
- **Substantive alignment:** plausible "partial" or "foundational" for 6/6 on expert reading. None is validated by a teacher or NaCCA reviewer.
- **Curriculum verdict:** NOT ACCEPTED. The record needs the two page corrections and the three digest re-registrations, and alignment must be validated before any learner-facing claim. Learner cards correctly remain "pending-verification".

## Verdicts for fc934048
- **Technical accuracy:** PARTIAL. Harness and package parity are good. P2A-107 is not fixed (the P4 grader is orientation-dependent) and the P2 grader is unchanged.
- **Educational quality:** NOT ACCEPTED. Accuracy (P2 non-convex), D2, D3, D12, D14a, D14b and MCQ quality all fail.
- **Curriculum alignment:** NOT ACCEPTED.
- **Security:** MITIGATED on Chromium and WebKit. The implementation is identical to the 30/30 evidence, and formal gate acceptance must come from CI on the final SHA. Firefox is UNVERIFIED and is not in the adversarial CI.
- **Performance:** PARTIALLY ACCEPTED. Latency is accepted; memory and Firefox remain open.
- **Production readiness:** NOT READY.
