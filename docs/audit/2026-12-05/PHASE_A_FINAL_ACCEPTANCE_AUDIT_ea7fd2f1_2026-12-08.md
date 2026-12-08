# Phase A Final Independent Acceptance Audit

**Audited SHA:** `ea7fd2f1d708da1ee845c697adaf35f2b958f1b7` (branch `phase-a/final-integrated-candidate`), audited in an isolated detached worktree. The developer's candidate was not modified. The only additions in the audit worktree were an uncommitted, audit-only harness route (`src/app/audit-art-harness/page.tsx`) used for latency measurement, built after the clean build was recorded.
**Auditor:** Claude (Independent Auditor and Corrective Engineer). **Date:** 2026-12-08.
**Evidence base:** one expert rater (me). No teacher, cultural-expert or learner validation exists and none is claimed. Nothing was merged, deployed, seeded, published or promoted. Phase B not started. Student Enrichment remains Under Construction. Pronunciation PR #3 untouched.
**Machine:** the audit workstation (Windows 11); all timings are from this machine with a local Pyodide disk cache and are not school-network measurements.

## 0. Headline

| Verdict (separate, not averaged) | Result |
|---|---|
| 1. Mathematical / programming accuracy | **PASS for solutions, starters, templates, schema and metadata (100%).** Rider: the grader accepts some wrong programs in P6, P7, P9 (recorded under educational quality as P2A-085). |
| 2. Educational quality | **NOT ACCEPTED.** D2, D4, D6, D12 pass 9/9. D3 6/9, D10 6/9, D14 0/9. One High finding (P2A-084). |
| 3. Curriculum alignment | **Citation accuracy 100% (19/19 pages; 4/4 digests). Coverage classifications corrected (P2A-075 verified).** Cumulative Tier-3 coverage is a planning framework, not demonstrated competency. Validator residual P2A-091. |
| 4. Engineering / security | **Bounded probes: no host-memory exhaustion in Chromium or WebKit.** Residual risks listed (section 3). Firefox not tested. Remote CI for this SHA is unverified (P2A-092). |
| 5. Performance | **Warm Python 2.2 to 2.5 s (budget 3 s retained, 1x CPU).** Standby-ready Run click 9 to 13 ms measured here (developer claim 20 to 39 ms is consistent as an upper range). Art Studio objective not met at p95 under 4x throttle for project switching. |
| 6. Production readiness | **NOT READY.** Blockers in section 9. |

## 1. Verified by me on this SHA

- Targeted vitest suite: **31/31 files, 299/299 tests** (reproduced; log `vitest-final.txt` in the scratchpad, counts reproduced locally). Art Studio 21/21 and curriculum-metadata 8/8 are inside this run.
- Production build: **passed, 157 static pages** (clean build, before adding the audit-only route).
- TypeScript: **417 errors locally = 351 baseline + 66** errors from missing `@playwright/test` in this machine's shared `node_modules` (64 in `tests/e2e/**`, 2 in `playwright*.config.ts`). The developer's 417 = 351 + 66 is reproduced exactly. A clean `npm ci` was not run (it would download packages and change the shared install); the CI ratchet result for this SHA is therefore **unverified** until the workflow is dispatched (P2A-092). Zero errors in `art-studio`, `curriculum-metadata`, `python-runner`, `python-standby`, `export-phase-a-package`.
- Registered curriculum digests: 4/4 SHA-256 match the supplied PDFs. Citation pages: 19/19 matched the PDFs (previous window).
- Geometry: independent simulator confirms all 9 main and all 9 transfer solutions; starters fail their goals; templates simulate to Blank 0 segments, kente-motif 32 segments (net 3240 degrees), adinkra-star 8 segments (net 1080 degrees).
- **Remote CI: 0 workflow runs exist for this SHA. The five jobs are unverified.**

## 2. P2A-074 security re-verification (Chromium; WebKit where stated)

Harnesses (new, in `docs/audit/2026-12-05/evidence/`): `bridge-exhaustion-verify.mjs` (existing), `bridge-bypass-final2.mjs` with `bridge-bypass-probes.json`. Result files: `bridge-exhaustion-verify.ea7fd2f1.chromium.txt`, `bridge-bypass-final2.ea7fd2f1.chromium.txt`, `...ea7fd2f1.b.chromium.txt`, `...ea7fd2f1.b.webkit.txt`.

| Probe set | Result |
|---|---|
| B1 to B10 (direct `import js`: Uint8Array 260 MiB, WebAssembly.Memory 260 MiB, ArrayBuffer 300 MiB, 10 x 64 MiB, SharedArrayBuffer, string growth, object flood, touched variants, instance flood) | All refused at import (`JavaScript bridge module 'js' is disabled`); recovery run succeeded after every probe (Chromium and WebKit). |
| I1 to I3 isolation probes | Not exercised: they rely on `import js`, which is now blocked, so the harness records FAIL/INCONCLUSIVE. This is a harness expectation, not a regression. Message-forgery and egress isolation were **not re-verified** on this SHA in this window (earlier-SHA evidence only). |
| Alternative pathways (D-series) | `importlib.import_module('js')`, `__import__('js')`, `pyodide.ffi`/`pyodide_js` imports: refused. `pyodide.ffi` as an attribute of an already imported `pyodide` package: **reachable** (D3). A gc scan found a bridge module object (D8). |
| Import guard bypass (D4) | `sys.meta_path[0].find_spec.__closure__` holds the block flag; clearing it lets `import js` succeed. **The import block is not a security boundary.** |
| Second layer with the import guard bypassed (E-series, via `js` or `pyodide.code.run_js`) | 260 MiB Uint8Array, ArrayBuffer transfer, resizable-buffer resize (`maxByteLength` 300 MiB), 64 MiB x 10, DataView over 260 MiB, Reflect.construct, ArrayBuffer subclass, `slice` x 40, 3 x 200 MiB WebAssembly memories, single 260 MiB WebAssembly memory, WebAssembly grow past ceiling: **all refused** by the JS-level guards ("exceeds the sandbox memory limit" or "256 MiB sandbox ceiling"). SharedArrayBuffer is undefined in the worker. |
| Allowed by design | 64 x 1 MiB WebAssembly memories (64 MiB aggregate, under the 256 MiB ceiling). |
| **Allocated (residual)** | 3,000,000 plain JS objects and a 128M-character string are allocated inside the worker (peak browser working set about 330 to 430 MiB); the worker is recycled afterwards and the next run succeeded. |
| NumPy and Matplotlib compatibility | NumPy `arange(10).sum() = 45`; Matplotlib Agg figure with one axes: both succeed through the lazy shims. |
| Memory | Chromium working-set drift after all probes +20 MiB. **WebKit drift about 210 to 224 MiB** over the sequence (coarse all-process measure; recorded as P2A-094, not a bound violation). |

**Assessment.** The corrected design is a two-layer control; the second layer (JS allocation guards and the aggregate WebAssembly ceiling) held against every probe I could construct, including paths that bypass the first layer. The previously successful C1, C2 and C10 probes are now refused. Residual risks: (a) the import guard is bypassable (P2A-093); (b) JS-heap pressure from object and string floods is not bounded; (c) probes are bounded by design (largest single allocation about 300 MiB), so behaviour on a very low-memory school device was not measured; (d) no absolute guarantee is made.

### Corpus correctness (successful execution versus correct assessment)

| Corpus (final runner, Chromium) | Result |
|---|---|
| Python Academy core lessons (63) | 62 starters pass their own check; 1 (`p8-2-1`, mustUse `spritecollideany`) fails its own check; 1 nondeterministic by design (Random Module). Empty program accepted: 0; literal print of expected output accepted: 0. |
| Logic Lab (43 missions) | 43/43 solvable, 0 fail, 0 inconclusive. Literal print of expected output is accepted for 3 missions (ids 0, 1, 2); previously 4 (ids 0, 1, 6, 25). |
| IGCSE Chapter 8 (9 lessons) | 9/9 starters pass; empty program rejected; literal print rejected; tally fails = 0 (identical to the earlier iteration). |

I did not compare the `p8-2-1` result with the previous window's record; whether it predates Phase A is unconfirmed. Technique requirements were applied through the pages' own checks; this is execution and check-logic evidence, not a teacher review of the assessment design.

## 3. Standby lifecycle and performance (`standby-perf.mjs`, `standby-perf.ea7fd2f1.chromium.json`)

| Measurement (Chromium, 1x CPU, local cache) | Result |
|---|---|
| Run click with a ready standby (8 runs, 9 s idle between) | 9 to 13 ms (median 11 ms), round trip from the harness call to result |
| Back-to-back runs (standby not ready) | 2,254 to 2,467 ms (median 2,372 ms) |
| Run 1.5 s after a prior run | 826 to 1,063 ms (standby partly prepared) |
| Standby disabled (5 runs) | 2,132 to 2,403 ms (median 2,217 ms) |
| 10 repeated runs | 1,891 to 2,251 ms (median 1,986 ms), no growth |
| Three concurrent requests | all succeed, serialised: 2,153 / 4,313 / 6,566 ms |
| No reuse after learner execution | a global set in run 1 is absent in run 2 after the standby promotion ("clean") |
| Browser working set end of run | 254 MiB (baseline 229 MiB) |

- The 3 s warm budget is **retained** at 1x CPU on this machine; at 2.2 to 2.5 s margin is small and **4x CPU throttling for Python was not re-measured** in this window.
- The developer's "20 to 39 ms standby-ready Run click" is **consistent**: I measured 9 to 13 ms at the same boundary. It is a latency only when a standby already exists (after at least about 2 s idle); the total initialisation cost is unchanged at about 2.2 s and is paid in the background. Bytes transferred and the exact preparation memory cost were not separately measured here (the cache served Pyodide locally).
- Concurrent requests queue, not parallelise (third request waits 6.6 s): consistent with single-slot ownership.
- Scoped cancellation, navigation/unmount, hidden-tab cleanup, low-resource safeguards, idle expiry (300 s) are covered by `python-standby.test.ts` (4/4) and `python-lifecycle` unit tests; **I did not exercise hidden-tab or idle-expiry in a real browser**.

### Art Studio U1/U2 (production build, `interaction-latency-decompose.mjs`, previous methodology)

| Action (n=20) | 1x processing p50 / p95 | 4x processing p50 / p95 | 4x duration to paint p50 / p95 |
|---|---|---|---|
| addForward | 5.2 / 13.2 ms | 4.2 / 11.7 ms | 16 / 24 ms |
| undo | 3.8 / 6.7 ms | 2.8 / 9.3 ms | 16 / 24 ms |
| step | 2.2 / 2.8 ms | 2.9 / 8.0 ms | 16 / 32 ms |
| run | 1.3 / 2.7 ms | 2.5 / 11.1 ms | 16 / 48 ms |
| selectProject | 1.7 / 5.4 ms | 11.2 / 29.7 ms | 16 / 64 ms |

Against the 50 ms objective: processing time is within it everywhere. Total duration to paint exceeds 50 ms at p95 for `selectProject` at 4x (64 ms) and is at 48 ms for `run`. The developer's "32.0 ms p50 / 46.5 ms p95" for project switching is a different harness measure; my paint figure (p50 16 ms, p95 64 ms, 8 ms granularity) does not reproduce the 46.5 ms p95. I do **not** recommend U3 on this evidence (processing is already small; remaining time is paint granularity).

## 4. P2A-071 fullscreen and permissions (`fullscreen-final.mjs`)

The exact `SCRATCH_EMBED_SANDBOX` and `SCRATCH_EMBED_ALLOW` strings from the candidate were applied to a TurboWarp embed (public site).

| Browser | Result |
|---|---|
| Chromium 159 | `fullscreenEnabled` true; permissions policy: fullscreen allowed, camera/microphone/MIDI/geolocation/payment/USB denied; top navigation blocked (SecurityError); a user-gesture `requestFullscreen` inside the embed **entered fullscreen**. |
| WebKit 27.2 | `fullscreenEnabled` true; top navigation blocked; fullscreen **entered**. The permissions-policy API is unsupported, so the camera/microphone/MIDI/geolocation/payment/USB denials were **not verifiable** in WebKit. |
| Firefox | **Inconclusive: not installed** (Playwright Firefox executable missing; I did not download it without explicit permission). |

The Chromium evidence from the earlier SHA is preserved (`turbowarp-fullscreen-variant.96a185cd.txt`).

## 5. P2A-075 and P2A-076

**P2A-075 (verified).** All 9 projects are now `foundational-readiness` (P1 to P3) or `partial` (P4 to P9) with the omitted sub-skills stated for each indicator; no project claims `direct`. Citation validity is separated from coverage. The 3-tier framework is honest in rule: `direct` only when every sub-skill has verified assessment across modules. Caveat: Tier 3 lists engines as "LIVE" (for example geometry-constructor 1.3.0; the version and kind exist in the engine's schema code); I did not verify that lessons exist that would carry the cumulative claim, so cumulative coverage is **planned, not demonstrated**. A valid citation is not demonstrated competency; nothing here validates learner competency.

**P2A-076 (verified with residual).** Negative probes rejected: nonexistent indicator, wrong doc/PDF page, wrong source for an indicator, wrong digest or edition, `direct` on a multi-part indicator, `verified-coverage` with no reference, unregistered or draft reference, unknown keys. Residuals (P2A-091): `independentVerificationRef` accepts any string of 8 or more characters (`xxxxxxxx` passes), an empty `verifiedAlignments` array and enrichment text that cites an indicator code are accepted. Authoring-time and publish-time integration: `assertValidLessonCurriculumMetadata` is called from `scripts/lessons/publish-lesson.ts` and the unit tests run in CI's `verify` job. I did not run a full publish dry-run.

## 6. P2A-077 to 083 (package `art-studio-phase-a/1.2`)

| ID | Outcome |
|---|---|
| 077 (triangle debug tip) | Verified closed: hexagon explanation correct; analogous squares-and-pentagon worked example does not state the project's own answer. |
| 078 (mastery bypass) | **Partially resolved.** Hint 3 disclosure, Debug Tip, Worked Example, reset and project switching behave as designed (Restore Starter does not clear disclosure). But Layer B text discloses answers (P2A-084). |
| 079 (quadrants) | Verified closed. |
| 080 (net turn) | Verified closed: signed, magnitude and total-turn distinctions correct (P8 right-turn star net -720). |
| 081 (assessment layers) | **Partially resolved.** Construction, conceptual and transfer layers exist; validity gaps: P2A-085 to 088. |
| 082 (Primary wording) | **Open** (P2A-089: internal layer labels and dense P3 option). |
| 083 (content nits/export) | Verified closed: Blank Canvas has 0 segments; `culturalNote` exported for P3, P6, P9; P7 and P9 prerequisite and objective fixes present; P3 Explain no longer restates the answer. P4 Pen Up evidence is vacuous (P2A-087). |

## 7. Re-scored dimensions (single rater; each project is one unit; threshold strictly above 95% means 9/9)

| Dimension | Baseline (5c9edb2a) | Final (ea7fd2f1) | Denominator / basis |
|---|---|---|---|
| D2 true statements | 6/9 | **9/9** | 9 projects, every prediction, tip, example and extension re-simulated |
| D3 language | 7/8 (P3 not assessed) | **6/9** | P1, P2, P3 fail on Primary-facing jargon labels (P2A-089); P3 also a dense 163-character option |
| D4 objectives/prerequisites | 6/9 | **9/9** | 9 projects (P5 labels, P7 prerequisite, P9 objective all corrected) |
| D6 worked example | 8/9 | **9/9** | 9 projects |
| D10 diagnostic feedback | not assessed | **6/9** | 338 faults replayed across 18 solutions (9 main, 9 transfer); messages name the failing criterion (the goal labels) for detected faults, but P6, P7, P9 fail because 41 genuine wrong programs are accepted with no feedback (P2A-085); 16 further accepts judged equivalent. Labels state numeric targets (Info). |
| D12 reflection | 7/9 | **9/9** | 9 projects; unassessed reflection is labelled formative |
| D14a grader soundness | reported 9/9 (solution and starter only) | **6/9** | P6, P7, P9 accept wrong programs. The baseline 9/9 tested only the solution and starter, so it was optimistic. |
| D14b disclosure paths | 6/9 | **5/9** | Layer B discloses answers for P2, P6, P7, P9 (a new path introduced by the correction; broader criterion than the baseline) |
| D14c objective evidence | 1/9 | **2/9** | Only P7 and P9 have an honest objective map and a transfer that differs structurally; P1, P2, P3, P8 mirror-only, P5 scale-only, P6 and P8 prompts disclose, P4 and P5 maps over-claim |
| **D14 overall** | 0/9 | **0/9** | no project passes all three |
| D1 accuracy (solutions, starters, templates, schema) | 100% | **100%** | independently simulated |
| D15 cultural (3 projects + 2 templates), D5, D7, D8, D9, D11, D13 | 9/9 | **not re-assessed in this window** | unchanged content is not re-assessed per the checklist; `culturalNote` export parity for P3, P6, P9 verified |

No aggregate score is given. D3, D10 and D14 are below the threshold.

## 8. Second-rater handoff

`ART_STUDIO_EDUCATIONAL_PACKAGE_ea7fd2f1_SECOND_RATER.md` contains the complete revised package text (objectives, prerequisites, objective-assessment map, conceptual questions with keys and explanations, transfer challenges with goals, disclosure policy, debug tips, worked examples, prompts, hints, cultural notes). Items for the second rater: the Layer B disclosure (P2A-084), MCQ validity (P2A-086), transfer validity (P2A-088), and Primary wording (P2A-089).

## 9. Residual risks and remaining blockers

1. **P2A-084 (High):** Layer B discloses construction answers, allowing mastery without Hint 3.
2. P2A-085 to 088 and 089 (Medium): grader false accepts, MCQ validity, objective map over-claims, transfer validity, Primary wording.
3. **P2A-092:** remote CI for the exact SHA does not exist; the owner must dispatch `foundation-verification.yml` (workflow_dispatch) and the five job results must be recorded. The known baseline issues (stale `src/firestore.rules` mirror, TypeScript count) are pre-existing and tracked in the PR #3 baseline investigation.
4. Firefox fullscreen and WebKit permission denials are untested; Python at 4x CPU was not re-measured.
5. P2A-093 and P2A-094: import-guard bypass, JS-heap residual, WebKit memory drift.
6. No teacher, cultural-expert or learner validation exists.

Production readiness: **not ready**. Student Enrichment remains Under Construction.

## 10. Evidence files

In `docs/audit/2026-12-05/evidence/`: `bridge-exhaustion-verify.ea7fd2f1.chromium.txt`, `bridge-bypass-final2.mjs`, `bridge-bypass-probes.json`, `bridge-bypass-final2.ea7fd2f1*.txt`, `standby-perf.mjs`, `standby-perf.ea7fd2f1.chromium.json`, `fullscreen-final.mjs` and its three result files, `art-f1-rendered.mjs` and `art-f1-rendered.ea7fd2f1.json`, `content-academy-run.ea7fd2f1.chromium.txt`, `content-logiclab-run.ea7fd2f1.chromium.txt`, `iter12-ch8-run.ea7fd2f1.chromium.txt`, the interaction-latency result JSON, and the register `docs/CONSOLIDATED_DEFECT_REGISTER.csv` (P2A-084 to 094 added; statuses of 071, 074 to 083 updated).
