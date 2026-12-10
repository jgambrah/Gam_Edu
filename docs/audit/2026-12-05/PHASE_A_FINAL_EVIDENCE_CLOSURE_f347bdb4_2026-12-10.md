# Phase A final independent evidence closure: candidate f347bdb4

- **Candidate:** `origin/phase-a/corrective-iteration-3` @ `f347bdb4e895c1867c897e1b5603161bcdea5596` (parent 4de9f378), package `art-studio-phase-a/1.8`.
- **Package hash:** JSON LF SHA-256 `f512af6d8c98322ae095feea629e3d6ab1d1397f11b60c5b3b7bdfcecc4aa6c8`, which matches the coordinator brief.
- **Evidence reuse:** unchanged evidence is reused from 4de9f378 (audit e281c6c1), fc934048 and 98869b00 where the files are byte-identical.

## 0. Implementation differences from 4de9f378 (12 files)

- **`ArtCodingStudio.tsx`** (+223/−~130): per-project concept state map, 6-tier labels, and composite Independent Mastery.
- **`pilot-projects.ts`:** 4 reflection prompts changed (P2, P3, P7, P8). No other learner text, MCQ, grader goal or program changed.
- **Other files:** export script, package v1.8, tests, dispositions, and 4 PNGs.
- **Unchanged since 4de9f378:**
  - `python-runner.ts` and `turtle-engine.ts`.
  - The harness and manifest (v3.2, 644323b8).
- **Consequence:** the 4de9f378 grader, answer-key, async-guidance and security evidence carry over unchanged.

## 1. Mastery integrity (D14b): rendered verification

- **Setup:** Chromium 159 rendering the real `ArtCodingStudio` through an uncommitted audit-only page on `next dev`. The page was removed after the run.
- **Evidence:** script `evidence/final-f347bdb4/ui8.mjs`, log `ui8.log.txt`, screenshots `ui8_S1_switch_preserved.png`, `ui8_S7_independent_mastery.png` and `ui8_S11_mobile360.png`.
- **First-load note:** the first page load logged a transient dev-server chunk timeout (`app/layout.js`). The page then rendered normally, and all scenarios ran on rendered state.

| # | Scenario (P1 unless noted) | Observed: concept status / badge / composite / construction tier | Verdict |
|---|---|---|---|
| S1 | 2 wrong → switch to P2 → immediately back | not-yet, "Review explanation below", radios **disabled**, explanation still shown, assisted history **true**. P2 had its own fresh state. | ✔ (fc934048 bypass closed) |
| S2 | Review & Try Again → correct | assisted-review, "Assisted Review"; composite false | ✔ |
| S3 | Main construction passed, no Hint 3 | tier "**Guided Practice Completed**"; no "Independent Mastery" text anywhere | ✔ (P2A-114 closed) |
| S4 | Restore Starter | concept state unchanged (assisted-review) | ✔ |
| S5 | Fresh reassessment: 2 wrong → switch away and back → Review & Try Again → correct | exhausted state survives the switch; then assisted-review; reassessment not passed | ✔ |
| S6 | Transfer completed after assisted concept | "Independent Transfer"; composite **false**; survives Back to Guided and project switch | ✔ |
| S7 | Primary correct first try + guided + transfer | "Concept Understood" + "Independent Transfer" → composite **"Independent Mastery"** (1 badge); persists after switching away and back | ✔ |
| S8 | 2 wrong → fresh reassessment correct first try → transfer | "Reassessment Passed" + transfer → composite true | ✔ legitimate recovery path |
| S9 | Wrong, then correct on the 2nd try (primary) | "Concept Understood" (counts as conceptual mastery) | ⚠ residual: a guessing learner reaches this with probability 1/2 |
| S10 | Hint 3 on main → "Assisted Completion"; then concept correct + transfer | composite true | ✔ by design: transfer hides hints and is independent evidence |
| S11 | Mobile 360×640: fresh path | "Reassessment Passed"; scrollWidth 360 (no overflow) | ✔ |

- **Persistence boundary:**
  - State lives in React memory only, so it is lost on reload or navigation. Nothing is written to Firestore, localStorage or any server. No permanent achievement record exists.
  - This matches the documented boundary. It is acceptable for formative Phase A work under the coordinator's provisional acceptance, because no misleading permanent record is created.
- **Residual P2A-120 (Low, OWNER_DECISION):** a second-attempt correct answer on a 4-option item counts as "Concept Understood" and can combine with transfer into composite Independent Mastery. Transfer is a genuine independent construction, so the composite is not reachable by guessing alone.
- **D14b verdict: ACCEPTED** for Phase A formative use (11/11 scenarios behave as specified). P2A-113 and P2A-114 are CLOSED-VERIFIED. P2A-120 is a documented limitation for owner disposition.

## 2. Reflection cross-disclosure (P2A-118)

| Project | New reflection | Maths check | Independent of MCQ, reassessment and transfer? | Age |
|---|---|---|---|---|
| P2 | Decagon, inside 144°, Turn Left 144° crosses | Correct: 10 × 144° = 1440° = 4 turns, so the path self-crosses; the right turn is 180° − 144° = 36° | Yes. The reassessment is 108°→72°, the transfer is a pentagon (72°), the primary item is generic. ⚠ One P2 reassessment *distractor* reads "36°, because 360° ÷ 10" (a lure, not the key) | Primary: acceptable, numbers given |
| P3 | 3 amber + 1 green arms vs 2+2 adjacent | Correct: both have 1 mirror line and no colour rotation; the mirror line moves from the diagonal to the green-arm axis | Yes. The reassessment is opposite arms and the primary is adjacent arms | Plain wording |
| P7 | Outer Repeat 8 | 45°, 8 × 4 = 32 lines | Yes. Main 12×30°, transfer 10×36°, reassessment 6×60°, primary 5×40°, worked example 4×90° | Advanced |
| P8 | {11/2} 65.45°, {11/4} 130.91° | Correct: gcd(11,2) = gcd(11,4) = 1, so both are continuous 11-point stars | Yes. Reassessment {7/3}, transfer {9/2}, worked example {8/3}, main {5/2} | Advanced |

- **Reasoning objectives preserved:**
  - P2: exterior vs interior diagnosis.
  - P3: comparing shape and colour symmetry.
  - P7: outer repeats × turn = 360°.
  - P8: coprimality.
- **D12 self-answering:** stays 9/9. No new prompt is answered by on-screen text.
- **P2A-118: CLOSED-VERIFIED.**

## 3. Educational scoring matrix, v1.8 @ f347bdb4

- **Basis:** expert source review by the auditor. There is **no** teacher, learner or cultural-expert validation.
- **Denominators:** 9 projects; 18 MCQ items.

| Dim | Met / applicable | % | Evidence |
|---|---|---|---|
| Mathematical accuracy (all learner text, worked examples, hints, keys) | 9/9 | 100% | v1.5 full read (98869b00); v1.7 and v1.8 deltas checked by hand |
| Factual accuracy | 9/9 | 100% | P2 convex qualification (4de9f378) |
| Programming accuracy (blocks, Python mapping, async guidance) | 9/9 | 100% | P4 Python items; `async5.mjs` (runner unchanged) |
| Assessment-answer accuracy | 18/18 | 100% | 4de9f378 review; MCQs unchanged in v1.8 |
| Schema and configuration accuracy | 1/1 package; parity | 100% | export re-run (see §8) |
| D1 Engine, grader, solutions | 9/9 | 100% | 351-case replay (98869b00) + 186-case side oracle (4de9f378); engine unchanged |
| D2 Learner statements true | 9/9 | 100% | as above |
| D3 Age-appropriate language | 9/9 (P3 provisional) | 100% | FK estimates 3.3–7.6 within tier; P3 rewritten. Teacher confirmation outstanding |
| D4 Objectives achievable | 9/9 | 100% | unchanged |
| D5 Conceptual explanation | 9/9 | 100% | unchanged |
| D6 Worked example distinct | 9/9 | 100% | unchanged |
| D7 Progressive hints | 9/9 | 100% | unchanged |
| D8 Guided discovery | 9/9 | 100% | unchanged |
| D9 Independent experimentation | 9/9 | 100% | unchanged |
| D10 Diagnostic feedback | 9/9 starters; 202/202 mutants | 100% | 98869b00 (engine unchanged) |
| D11 Creative challenge feasible | 9/9 | 100% | by reading, not executed |
| D12 Reflection quality (not self-answering) | 9/9 | 100% | 4de9f378 + v1.8 |
| D12b Reflection independence from assessed items | 9/9 | 100% | §2 |
| D13 Progression | 9/9 | 100% | unchanged |
| D14a Construction assessment validity | 9/9 | 100% | 186/186 oracle; P1/P6 tolerance probes |
| D14b Mastery integrity | 11/11 rendered scenarios | 100% | §1 (residual P2A-120 documented) |
| D14c Each objective has non-reflection evidence | 9/9 | 100% | objective map |
| D15 Cultural accuracy | 3/3 projects + 2/2 templates | 100% | original designs, no cultural claims. No cultural-expert review |
| MCQ: no systematic length or position cue | 18/18 | 100% | 4de9f378 |
| MCQ: distractor plausibility | 14/18 | **77.8%** | P2A-119 (unchanged in v1.8) |

- **Below the >95% requirement:** MCQ distractor plausibility (P2A-119, Low). It is a quality sub-criterion of the conceptual layer, not a correctness failure.
- **Educational verdict:** ACCEPTED by expert review for Phase A, **conditional on** one of two things: either (a) P2A-119 is corrected, or (b) the coordinator or owner records it as an accepted Low limitation.
  - This is not teacher or learner validation, and none is claimed.

## 4. Curriculum document reconciliation

All values were measured on the owner's files in `Downloads`. Every copy of each file has an identical hash: `computing (1).pdf` = `(2)` = `(3)`, and `mathematics-1.pdf` = `(1)` = `(2)`.

| | JHS Computing | JHS Mathematics | SHS Mathematics |
|---|---|---|---|
| Exact filename | `computing (1).pdf` | `mathematics-1.pdf` | `Mathematics-Curriculum.pdf` |
| Title (cover) | Computing Common Core Programme (CCP) Curriculum for JHS1 (B7) – JHS3 (B9) | Mathematics CCP Curriculum for JHS1 (B7) – JHS3 (B9) | Mathematics Curriculum for Secondary Education (SHS 1–3) |
| Authority | NaCCA, Ministry of Education, Republic of Ghana | NaCCA, Ministry of Education | NaCCA / Ministry of Education / GES |
| Edition / date | September 2020 (footer "© NaCCA, Ministry of Education 2021") | September 2020 | September 2023 |
| Pages | 95 | 259 | **385** (my earlier reports said 351, which was wrong; corrected here) |
| Registered SHA-256 | `39b036c6…3e9f` | `805419e6…a2aa` | `46f95f9f…4488` |
| Registered pages | 127 | 145 | 351 |
| Actual SHA-256 | `4d157e4ed4acf74879a0b8f7378319221ee639f42ce0d3b5eb820029210253fe` | `220a7c1d435ecb4d81bd90bd081c44038aeab3a28a5e9f888128a4b450ef4bd2` | `6c0b53dc3c8b58a0743e3c9883578291f2b01d6f6072e352014f30eb4c6c2cfa` |
| PDF | 1.6, linearised | 1.6, linearised | 1.6, linearised |

**Discrepancy investigation:**

- **Edition:** the cover editions and dates match the record's editions. A different edition is not the explanation.
- **Pagination:** 4/6 citations reproduce page-for-page in these exact files (§5). The record author therefore used documents with the same pagination for those pages.
- **Page counts:** **none** of the registered page counts matches (95 vs 127, 259 vs 145, 385 vs 351).
  - 127 equals the page count of a *different* file the owner holds: `computing.pdf` (SHA-256 `223f140b…`), the **SHS Computing Teacher Manual, Year One Book One**. The record itself classes that manual as non-authoritative.
  - None of the three registered digests matches any of the 9 curriculum PDF copies examined (including that manual and the February 2020 draft `96332e14…`).
- **Ruled out:**
  - Metadata-only re-saves: those would not change the page count.
  - Line-ending or text-extraction hashing: none of the digests corresponds to anything reproducible here.
- **Established:** the registered digests and page counts were **not computed from the owner-supplied controlling files**, and at least one page count appears to come from the SHS Computing teacher manual.
- **Not established:** where the three registered digests came from. Gemini must state how they were produced.
- **Authority and suitability:**

| File | Authoritative? | Controlling for |
|---|---|---|
| `computing (1).pdf` | Yes (final NaCCA CCP, Sept 2020) | JHS Computing |
| `mathematics-1.pdf` | Yes | JHS Mathematics |
| `Mathematics-Curriculum.pdf` | Yes (final SHS, Sept 2023) | SHS Mathematics |
| SHS Computing Teacher Manual | No (supplementary) | — |
| February 2020 B7–B10 draft | No | — |

## 5. Six citations: wording, relationship and classification

| # | Indicator (actual wording, abridged) | Citation: recorded → correct | Mapped projects | Relationship | Classification |
|---|---|---|---|---|---|
| 1 | **B7.4.2.1.1**: "Understand the use of sequence, selection and iteration in writing a programme. Describe the meanings of the terms algorithm, decomposition and abstraction" | p.21 / pdf 50 → correct | P1–P3 (Primary), P4–P6 (JHS) | Sequence and counted iteration are taught and assessed. Selection is absent. Algorithm, decomposition and abstraction are not defined. | **Partial indicator coverage** (JHS). For P1–P3 it is **prerequisite / readiness**, not alignment (Basic 4–6 learners vs a B7 indicator) |
| 2 | **B8.4.2.1.2**: "Describe and use sequence, selection and iteration statements in a programme. Understand the difference between variables and constants and … naming conventions" | p.37 / pdf 66 → correct | P4, P6 (JHS); P7–P9 (SHS) | Iteration only. No selection, variables or constants | **Partial** for JHS. For SHS projects it is **prerequisite** (below level) |
| 3 | **B7.2.1.1.4**: "Locate points on the number plane, draw a table of values for a given relation, draw graphs for given relations and use them to solve problems" | **p.65 / pdf 95 → p.31 / pdf 61** | P5 | Locating and plotting points only. No table of values, relation graph or problem solving | **Partial** (first clause only) |
| 4 | **B7.3.3.1.3**: "Plot points and shapes on a coordinate plane and draw their images under translation by a given vector" | p.75 / pdf 105 → correct | P6 | Repeated horizontal shift of a tile by a fixed stride. No vector notation and no labelled object/image | **Partial** |
| 5 | **1.3.1.LI.3**: "State and apply the exterior angle theorem of a triangle to solve problems and identify various properties of special triangles" | **p.81 / pdf 83 → p.93 / pdf 95** | P9 (SHS) | The projects use turtle exterior turn = 180° − interior (supplementary angles). The **theorem** (exterior angle = sum of the two opposite interior angles) is neither taught nor assessed. Special-triangle properties are not assessed. | **Unsupported alignment claim.** At most **prerequisite knowledge** (supplementary angles); the "foundational-readiness" label overstates the link |
| 6 | **2.3.1.LI.3**: "Identify shapes with rotational symmetry and show the image of an object (or point) after a rotation about the origin (or point)" | p.221 / pdf 223 → correct | P7, P9 (SHS) | Learners construct order-12 and order-10 rotationally symmetric figures about the origin. Showing the image of a given point is not separately assessed. | **Partial** (supported) |

- **Bibliographic accuracy:** 4/6 citations are correct, and 0/3 source fingerprints and 0/3 page counts are correct.
- **Substantive alignment:**
  - 3/6 are supported as partial for the stated tier (#3, #4, #6).
  - 2/6 are partial for JHS but prerequisite for the Primary and SHS mappings (#1, #2).
  - 1/6 is unsupported (#5).
- **No enrichment classification applies.**
- **Learner-facing cards** correctly remain `pending-verification` and claim no indicator codes.

## 6. Curriculum correction inventory for Gemini (P2A-109, P2A-121)

1. `docs/curriculum/CURRICULUM_VERIFICATION_RECORD_V1.md` §2: change B7.2.1.1.4 to **doc p.31 / pdf p.61**.
   - `src/lib/narrated-lessons/curriculum-metadata.ts` already says p.31 / pdf 61. The record and the code currently disagree.
2. Same record: change 1.3.1.LI.3 to **doc p.93 / pdf p.95**. `curriculum-metadata.ts` already has p.93 / pdf 95.
3. Record §1: **do not** overwrite the digests silently. Explain the provenance of `39b036c6…`, `805419e6…` and `46f95f9f…`, then register the controlling files:
   - `computing (1).pdf`: `4d157e4e…53fe`, 95 pages.
   - `mathematics-1.pdf`: `220a7c1d…4bd2`, 259 pages.
   - `Mathematics-Curriculum.pdf`: `6c0b53dc…2cfa`, 385 pages.
4. Record §1 titles: JHS documents are "JHS1 (B7) – JHS3 (B9)", not "B7–B10". The B7–B10 title belongs to the non-authoritative February 2020 draft.
5. 1.3.1.LI.3 (P9): reclassify from `foundational-readiness` to prerequisite (supplementary angles), or remove the mapping.
   - P9 does not teach or assess the exterior angle theorem of a triangle.
6. B7.4.2.1.1 and B8.4.2.1.2 mappings: label the Primary (P1–P3) and SHS (P7–P9) uses as prerequisite or readiness, not partial alignment.
7. `docs/ART_STUDIO_CURRICULUM_ALIGNMENT_MATRIX.md` must match items 1–6.

- **Curriculum verdict: NOT ACCEPTED.** The citation record is 4/6 bibliographically correct, the source registration is wrong, one alignment claim is unsupported, and nothing has been validated by a teacher or NaCCA reviewer.

## 7. Performance timing disposition (complete raw table)

| Measure | Definition | Budget | Chromium 159 | WebKit 27.2 | Evidence |
|---|---|---|---|---|---|
| Standby-ready | standby iframe present before the run (verified) | 500 ms | p50 7, **p95 11**, max 15 (n=20) | p50 30, **p95 42**, max 42 (n=20) | `sb5.*.json` (fc934048 runner = f347bdb4 runner except error strings) |
| Standby-not-ready (retained, not relabelled) | run issued 4.2 s after the previous run without checking readiness, under concurrent CPU load | n/a (this is cold-path latency) | 1 sample 2,495 (first, cold by design); rest ≤ 220 | **p95 2,722**, samples 2,722 / 3,193 / 2,381 / 378 / 467 | `perf5.webkit.json` |
| Consecutive execution | back-to-back plain runs, standby on | 4,500 ms | p50 2,407, **p95 2,685**, max 2,698 (n=20) | p50 2,036, **p95 2,431**, max 6,291 (n=20) | `perf5.*.json` |
| Consecutive (earlier, 98869b00) | same, perf4 | 4,500 ms | p95 3,079 | p95 2,844 | `final-98869b00/perf.*.json` |
| Warm-cache fresh startup | standby disabled, Pyodide in HTTP cache | 5,000 ms | p50 2,794, **p95 3,024** (n=20) | p50 2,642, **p95 3,359** (n=20) | `perf5.*.json` |
| 100-run sequential | standby disabled | 4,500 ms | see §8 | see §8 | `mem8.*.json` |
| Cold network-dependent startup | first boot, empty cache, CDN fetch | (no approved budget located) | 2,844 / 2,495 (local, warm OS cache) | 3,023 / 2,722 | not measured under a controlled cold network. **Not verified** |

- **Verdict:** timing is accepted within the measured conditions on Chromium and WebKit (Windows, this machine).
- **Not covered:**
  - Firefox.
  - Low-end devices.
  - Controlled cold-network startup.
  - The standby-not-ready tail, which is real and occurs when a learner runs code within about 3 s of the previous run or of page load.

## 8. Benchmark correctness and memory

### Impact of the two nonexistent references

- **What they were:** `PR.prewarmPythonSandbox?.()` and `PR.disposePythonStandby?.()` in `docs/evidence/phase-a-corr3/perf-n20-benchmark.mjs`. `python-runner.ts` does not export either, so with `?.` both silently did nothing.
- **Effect on Gemini's numbers:**
  - Standby-ready figures remain broadly valid, because automatic standby preparation happens after every run anyway.
  - The "post-disposal" 261 → 332 MB figure was standby preparation, not post-disposal behaviour.
  - Gemini's working-set series summed every headless browser on the machine, so it was not attributable.

### Corrected benchmark requirements

1. Use only exported lifecycle APIs:
   - `setStandbyPrewarmEnabled(false)` disables standby and destroys it immediately.
   - `setStandbyPrewarmEnabled(true)` re-enables standby; it is prepared automatically about 250 ms after a completed run, and its idle TTL is 300 s.
   - `runPython`.
2. Assert the lifecycle state before every measurement, by counting iframes and checking that standby is present when standby latency is measured.
3. Attribute memory to the launched browser's process tree only.
4. Run timing without concurrent CPU work.
5. Report n, p50, p95 and max with raw samples, and never report a p95 from n < 20.

The reference implementation is `evidence/final-f347bdb4/mem8.mjs` (memory) together with `sb5.mjs` and `perf5.mjs` (timing).

### 8b. Bounded 100-run verification (f347bdb4 runner, `mem8.mjs`, no concurrent CPU work, standby disabled during runs)

Values are process-tree working set (MB), with private bytes in brackets.

| | Chromium 159 (7 processes) | WebKit 27.2 (10 processes) |
|---|---|---|
| Baseline, no Pyodide | 269.8 [156] | 275.1 [1,155] |
| Run 1 | 325.8 [189] | 383.5 [1,202] |
| Run 10 | 345.8 [208] | 598.9 [1,384] |
| Runs 20 / 30 / 40 / 50 | 357.9 / 353.5 / 357.0 / 362.3 | 585.9 / 644.9 / 668.6 / 671.3 |
| Runs 60 / 70 / 80 / 90 / 100 | 366.0 / 365.9 / 370.6 / 372.8 / **379.5 [241]** | 655.7 / 637.9 / 695.0 / 697.1 / **656.0 [1,449]** |
| Run latency (n=100) | p50 2,758, p95 3,019 ms | p50 2,677, p95 2,974 ms |
| Idle, standby off (0 / 15 / 30 / 60 s) | 378.0 → 361.5 → 361.5 → 361.7 | 630.7 → 609.1 → 609.5 → 587.2 |
| Standby enabled + 1 run (0 / 10 / 60 / 180 / 290 s) | 376.9 → **451.6** (iframe 1) → 430.0 → 429.9 → 430.1 | 642.5 → **711.1** (iframe 1) → 699.9 → 695.6 → 680.1 |
| Standby expiry (320 / 345 s) | iframe 0 → **364.4 / 364.5** | iframe 0 → **583.2 / 582.3** |

**Per-run disposal:** 0 iframes remained at every snapshot.

**Standby expiry (`STANDBY_IDLE_TTL_MS` = 300 s)** was observed in both browsers between 290 s and 320 s. The standby's memory was fully released: Chromium −66 MB and WebKit −97 MB, back to the idle level.

**Disposition (coordinator categories):**
- **Chromium: C at a low rate.**
  - Retained process memory grew roughly linearly: +33.7 MB working set and +33 MB private from run 10 to run 100. That is about 0.37 MB per run, or about 7.5 MB per 20 runs.
  - There was no plateau within 100 runs, and idle released only 16 MB.
  - This is **not** classified as a leak: the growth has not been attributed and may be browser-internal (compiled-code or blob caches).
  - A 50-run session adds about 20 MB.
  - A bounded attribution step is recommended (P2A-123, Low, JOINT_REVIEW): for example, host-page heap snapshots after N runs, plus a check that no per-run listeners, blob URLs or closures stay referenced in the host realm. This is not a blocker for formative Phase A, subject to owner acceptance.
- **WebKit: B.**
  - Memory rose to about 600 MB by run 10, then oscillated between 586 and 697 MB with no monotonic trend.
  - Idle and standby expiry release memory to about 582–587 MB.
  - This is consistent with allocator retention without demonstrated unbounded growth.
  - Windows WebKit is not Safari, so Safari and iOS are unverified.
- **Complete recovery is not claimed:** neither browser returns to its pre-Pyodide baseline.

### Regression at f347bdb4
- **Package export parity:** re-running the export changes only `generatedAt` and the derived hash line.
- **Vitest:** 7 files and 50 tests pass (art-studio component and library, python-runner sandbox, svg-sanitizer, architecture-boundaries, curriculum-metadata).
- The full suite, TypeScript ratchet and build are final-CI scope and were not repeated.

## 9. Firefox CI integration requirements (30 mandatory objectives)

- **Current state:** the harness already accepts `firefox` (`python-sandbox-adv.mjs` line 42: `['webkit','firefox']`). The verifier checks the browser-identity prefix (`"firefox "`), `bootGate`, selftest, SHA and harness hash per required browser.
- **Minimal changes:**

| # | File | Change |
|---|---|---|
| 1 | `.github/workflows/foundation-verification.yml`, adversarial job | `npx playwright install --with-deps chromium webkit` → `… chromium webkit firefox` |
| 2 | same job, harness step | `for BR in chromium webkit; do` → `for BR in chromium webkit firefox; do` |
| 3 | same job | raise `timeout-minutes: 25` to about 45. Each browser runs about 30 cases with Pyodide boots, and Firefox boots more slowly. |
| 4 | `scripts/audit/python-adversarial-manifest.json` | `"requiredBrowsers": ["chromium", "webkit", "firefox"]`. `mandatoryCaseIds` stay unchanged. |
| 5 | Upload step | no change. `test-results/python-adv/` already collects `adv-results.firefox.json`. |

- **What these changes do not touch:**
  - The harness file is unchanged, so its SHA-256 (644323b8) and the manifest hash binding still hold.
  - The developer isolation regression step can stay Chromium/WebKit. It is not the 30-objective gate.
- **Acceptance:** Firefox must report 30/30 mandatory PASS.
  - Any INCONCLUSIVE, skipped or cancelled mandatory case fails the gate (the existing verifier semantics).
  - The informational cases (REC1, REC2, V4-LEGACY, CTX1) stay informational.
- **Risk:** the harness has never executed on Firefox, because Firefox cannot launch on this Windows host. Firefox-specific behaviour, for example WebAssembly memory-cap error messages, may produce INCONCLUSIVE results that need harness adaptation.
  - Any adaptation must go through JOINT_REVIEW with a new harness hash.
  - Inconclusive results must not be waived.

## 10. Defect register reconciliation (through P2A-119)

| ID | Classification | Evidence (SHA) |
|---|---|---|
| P2A-085 | **Independently closed** | 351-case replay, 0 genuine wrong (98869b00; engine unchanged to f347bdb4) |
| P2A-093 | **Developer-corrected, independently verified on Chromium/WebKit**; Firefox awaits CI | v3.2 30/30 + G-series (98869b00; runner unchanged except strings) |
| P2A-094 | **Documented limitation (owner disposition)** | Windows-WebKit tree memory obtained (fc934048, f347bdb4); Safari/macOS none |
| P2A-097 | Developer-corrected, independently verified on Chromium/WebKit; Firefox awaits CI | as P2A-093 |
| P2A-098, P2A-100 | Documented limitation | transient boot / informational REC cases |
| P2A-101 | **Independently closed** | async5 (4de9f378; runner unchanged) |
| P2A-102, P2A-103 | **Independently closed** | SR checks (98869b00) |
| P2A-104 | **Superseded** by P2A-109 | record exists in-tree |
| P2A-105, P2A-086 | **Superseded** by P2A-110 (closed) and P2A-113 (closed) | 4de9f378, f347bdb4 |
| P2A-106 | Independently closed | 98869b00 |
| P2A-107 | Independently closed | 186/186 (4de9f378; engine and goals unchanged) |
| P2A-108 | Independently closed (integration). Formal gate run pending CI | fc934048 |
| P2A-109 | **Open acceptance blocker** (curriculum) | §4–6 (f347bdb4) |
| P2A-110, P2A-111, P2A-112, P2A-115 | Independently closed | 4de9f378 |
| P2A-116 | Developer-corrected; teacher confirmation is an **owner disposition** | 4de9f378 |
| P2A-113, P2A-114 | **Independently closed** | ui8 rendered (f347bdb4) |
| P2A-117 | Independently closed (explained; corrected benchmark provided) | §8 |
| P2A-118 | Independently closed | §2 (f347bdb4) |
| P2A-119 | **Open (Low)**: correct, or owner/coordinator accepts as a limitation | unchanged in v1.8 |
| P2A-120 (new) | Documented limitation (owner disposition) | §1 S9 |
| P2A-121 (new) | Open blocker (part of the curriculum correction) | §5 #5, §6 |
| P2A-122 (new) | Open (CI configuration) | §9 Firefox |
| P2A-123 (new) | Open, Low (JOINT_REVIEW / owner disposition) | §8b Chromium growth |

- **Pre-Phase-A rows still marked "Open" in the CSV:** P2A-060, 062, 063, 066–070, 072, 073, 078, 081, 082, 084, 087–092, 099.
  - These were **not individually re-examined** in this closure.
  - Most concern Art Studio content or assessment that later iterations rewrote. The coordinator should either mark them superseded or request targeted re-checks. I am not closing them without evidence.
  - **P2A-092** (the 5 remote CI jobs) stays open until the final CI.

## 11. Verdicts (f347bdb4)

- **Technical accuracy:** ACCEPTED. Graders, keys, parity, state logic and async guidance are verified; the targeted test run is in §8b.
- **Educational quality:** ACCEPTED, conditionally. Expert review only. The conditions are the P2A-119 disposition and teacher confirmation of P3 terminology. There is no learner or teacher validation.
- **Curriculum alignment:** NOT ACCEPTED (P2A-109, P2A-121).
- **Security:** MITIGATED on Chromium and WebKit, with the v3.2 harness present. Firefox is UNVERIFIED pending the CI changes in §9.
- **Performance:** PARTIALLY ACCEPTED. Timing is accepted within the measured conditions. Memory:
  - WebKit falls in category B; Chromium in category C at a low rate (about 0.37 MB per run, not a leak claim).
  - Standby lifecycle and expiry are verified.
  - Firefox is unverified.
  - Owner disposition is needed on P2A-123.
- **Production readiness:** NOT READY. Curriculum is the blocker, plus Firefox, final CI and owner release. Student Enrichment remains Under Construction.

## 12. Final candidate recommendation

- **Is f347bdb4 suitable for the final 5-job CI?** It is suitable for an **educational and security** CI run once the §9 Firefox workflow and manifest change is integrated, which produces a new successor SHA.
- **Required in that same successor:** the curriculum record corrections from §6, which are documentation and metadata only.
- **Recommendation:**
  1. Gemini produces one successor containing §6 (items 1–7), §9 (items 1–4) and, optionally, the P2A-119 distractor revisions.
  2. I verify that exact SHA by diff only; no re-audit is needed.
  3. The owner dispatches the 5-job CI with Firefox mandatory.
- **Do not dispatch on f347bdb4 itself:** it lacks the Firefox configuration, so its CI run could not satisfy the Firefox requirement.
