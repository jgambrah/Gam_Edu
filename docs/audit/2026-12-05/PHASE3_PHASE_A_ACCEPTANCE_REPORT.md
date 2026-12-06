# Phase A — independent acceptance audit of `45653336250fa7ea6399a9e83b4a8f092b41ca9b`

Auditor: Claude. Candidate audited in a clean detached worktree at the frozen SHA. No merge, deployment, seeding, publication or promotion. Student Enrichment remains Under Construction. Financial workstream untouched. No file of Gemini's was edited; the only edits made in the throwaway worktree were an audit harness page (`src/app/audit-art-harness/page.tsx`, a copy of the preview page) and two `.old.ts` copies for a golden comparison; none is committed.

## 0. Verdict

**Phase A is NOT accepted yet.** The mathematics, programme-correctness and CI evidence are clean; four engineering blockers and the unassessed educational dimensions remain.

| Area | Result |
|------|--------|
| Mathematical / programming / answer / schema accuracy (100% required) | **Met by oracle**: 171 checks, 0 failures (66 geometry/grader, 105 Python correspondence), 400 seeded random programs with 0 engine-versus-oracle mismatches, six original projects byte-identical to `edcb211e`. |
| Critical security | **Not all pass**: P2A-061 (TurboWarp embed) and P2A-062 (no worker memory cap, now High) remain open. |
| Educational dimensions "above 95%" | **Not assessed.** No second rater and no learner sample exist; I report rubric evidence in section 3 and give no percentage. |
| Mobile usability | **Fails at 360 px width** (P2A-064). |
| P2A-060 | Loading, retry, failure and recovery verified; **cancel scope defect found** (P2A-065). |
| CI | All five jobs for the exact SHA completed `success` (status level; logs and artifacts not readable by the auditor). |

## 1. Method and evidence

| Evidence file (`docs/audit/2026-12-05/evidence/`) | What it shows |
|---|---|
| `art-acceptance-oracle.45653336.txt` | independent simulator: 66 checks, 0 fail; nine projects including the Golden Sunburst; 400 random programs 0 mismatches |
| `art-python-correspondence.45653336.txt` | 105 checks: for all 9 projects (starter and solution) and the 3 Free Draw templates, the emitted Python was executed in the real Pyodide sandbox with my own turtle shim and matched the engine segment by segment (geometry, colour, width); pseudocode has the same command and loop counts and loop bounds |
| `art-golden-preservation.45653336.txt` | the six original projects: starter, solution, goal and segments identical to `edcb211e` |
| `art-feedback-audit.45653336.txt` | 50 seeded wrong programs: 45 rejected with specific messages, 0 generic; 5 not rejected (see 3.8) |
| `vitest-phaseA.45653336.txt` | 11 files, 59 tests pass |
| `art-ui-audit.45653336.json`, `.summary.txt`, `art-ui-interact.45653336.json` | real-browser layout, axe, keyboard, touch targets, prediction, network |
| `art-ui-shots/` | desktop 1280, tablet 768, mobile 360 screenshots (Chromium), WebKit mobile data, after-run and Free Draw views |
| `python-cancel-scope.45653336.chromium.txt`, `python-status-lifecycle.45653336.chromium.txt` | P2A-060 verification |

CI run 47695841636 at the exact SHA: `verify` 146228495703, `rules` 146228495906, `e2e-python-sandbox-adversarial` 146228495998 (steps 6, 7 and 8 success, including the manifest gate), `e2e-python-sandbox` 146228496046, `e2e-physics-workbench` 146228496084: all `success`. Earlier accepted adversarial/sandbox evidence is reused only because `python-runner.ts` and the harness are unchanged in this phase; the runner SHA-256 I tested is `4551906a986fd8e37f7581e9808cefcdc97169a6195b424bea8e1ab092b25cd8`.

## 2. The 15 criteria

| # | Criterion | Result | Basis |
|---|-----------|--------|-------|
| 1 | Mathematical accuracy (100%) | **Met** | oracle, 0 mismatches |
| 2 | Grader soundness (100%) | **Met** | every starter fails, every solution and unrolled alternative passes, no mutant violating a flagged requirement accepted |
| 3 | Educational accuracy | **Partly** | geometry statements are true (exterior angles, 720 degree star turning); Ghanaian-design claims carry no named source and the "Kente Diamond Motif" draws eight rotated squares (P2A-066, Low) |
| 4 | Progression | **Not assessed** | tier ordering visible (Primary, JHS, Advanced, three each); reading level needs an author or teacher |
| 5 | Guided discovery | **Partly** | Understand, Predict, Modify steps, Debug Tip and Restore Starter present; prediction is captured before Run and kept after Run, but the studio does not compare the prediction with the result (informational: no comparison shown) |
| 6 | Creative independence | **Met (feature)** | Free Draw with three templates, all validate, run and emit equivalent Python; learner-sample use not assessed |
| 7 | Visual and code correspondence | **Met for Python and pseudocode**; trace highlight **not independently measured** | 105 correspondence checks; the amber latest-segment highlight exists but I did not instrument block-to-segment pairing |
| 8 | Diagnostic feedback | **Met on the sample** | 45 of 50 seeded faults rejected with specific messages naming the failing property; the net-turning check shows the target total (for example "expected 360") |
| 9 | Mobile usability | **Fails** | 360 px: content about 23 px wider than the screen and clipped (P2A-064); 768 and 1280 clean; 68 of 69 visible controls are at least 44 px (the one exception is the visually hidden skip link) |
| 10 | Accessibility | **Partly met** | axe: 0 violations on the studio in Chromium (desktop, tablet, mobile) and WebKit mobile; every control has an accessible name; the first 40 tab stops each show a focus ring; skip link present. Not tested: screen reader, contrast measured by axe only, reduced motion |
| 11 | Performance | **Partly** | no Firestore, AI or backend call from the studio (the only requests were fonts and the host app's auth session); studio is lazy-loaded; bundle bytes and throttled-CPU timing not measured |
| 12 | Security | **Not fully** | learner Python runs only in the accepted sandbox (unchanged); P2A-061 and P2A-062 open; no fuzz of 1,000 inputs was run on the schema (the engine validation tests pass) |
| 13 | Tenant isolation and cost | **Not applicable to Phase A as built** | nothing is persisted; zero writes observed; Firestore emulator unavailable locally, CI `rules` green |
| 14 | Authoring-kit compatibility | **Met on the sample** | six original projects byte-identical; no `lessonId` branch added in the files I read; I did not diff the authoring guide text |
| 15 | Truthful UI | **Partly** | preview header text says "Zero-auth" but the route is gated (P2A-066); the earlier Nursery Bloom save/undo fixes were not re-run |

## 3. Rubric evidence for the coordinator's educational review

Materials ready: the nine project descriptions and goals in `pilot-projects.ts`, the screenshots, `art-feedback-audit.45653336.txt` (fault, message pairs), the emitted Python and pseudocode per project, and the three template descriptions. The rubric items I can count are the binary checks above. For "above 95%", each applicable dimension needs the second rater and a stated learner sample, neither of which exists. **Unassessed:** physical phones and tablets, screen reader, real Safari (WebKit 27.2 is a proxy), authenticated workflows, Firestore emulator (no Java), reading level, school-network performance, bundle bytes, trace-highlight pairing, reduced motion.

3.8 The five seeded faults not rejected were: triangle with the last command removed, diamond and star and Kente band with a leading pen-up, and Kente band with the first side halved. I judged each geometry-equivalent or unconstrained by the project's goal (a trailing turn changes no line, a later pen-down re-lowers the pen, the band's goal has no size flag), so I do not count them as defects; this is my judgement and has no second rater.

## 4. P2A-060 results

* **Loading, retry, failure, recovery:** with the CDN blocked, status events were downloading, failed, retrying, downloading, failed; the caller got "Python could not start. Check your internet connection and reload the page."; after unblocking, the next run succeeded without a reload and the last status was `ready` (banner hides). Chromium only.
* **Interfaces:** the banner is rendered in `python-academy`, `logic-lab` and `CodingPilotChallengesPanel`; the unit test file passes. Accessibility is by reading (`role="status"`, `aria-live="polite"`, 44 px Cancel button); no screen reader test.
* **Concurrent execution and cancellation: defect.** Cancel calls `stopPython()` with no id. With run A active and B and C queued, A, B and C were all stopped and B and C never ran. The runner recovered for the next run. Scope is one browser tab, so other learners on other devices are unaffected, but other activities on the same page and queued runs are. Registered as P2A-065.

## 5. P2A-061 (TurboWarp embed)

Not hardened at this SHA: the iframe still has `allow="microphone; camera; midi"` and no `sandbox`, and the roadmap still proposes keeping the external link. Independent tests are prepared in this form and will run once the embed changes: (1) the rendered iframe has no `allow` containing camera, microphone or midi; (2) it has a `sandbox` attribute whose tokens are a stated allow-list; (3) a non-allow-listed project id is refused; (4) response headers include a `frame-src` that names only the approved host; (5) the embed still loads. Until then P2A-061 stays open.

## 6. P2A-062 (worker memory), escalated to High

I will not allocate large amounts again: the one 1.8 GB run in Iteration 13 was enough to show there is no cap. Bounded method for any future candidate: (1) the fix must expose a **configurable ceiling**; (2) tests set that ceiling to a small value, for example 128 MB, and then allocate about 200 MB, expecting a clean "ran out of memory" result within a few seconds, the sandbox recycled, and the next run succeeding; (3) one run per browser, never in a loop, never above the 200 MB step on a shared school machine; (4) record the worker JS heap and process memory before and after. Designs to review with Gemini, without changing the accepted isolation: (a) a WebAssembly memory maximum in a custom Pyodide build (strongest, costs a build to maintain); (b) a periodic guard from Python's trace or profile hook that reads the WebAssembly heap size and raises `MemoryError` above the ceiling (no rebuild, but coarse and must be proven not bypassable); (c) host-side termination is not possible from the parent because worker memory is not visible cross-origin without the browser API, so (c) is the weakest option. Choice belongs to Gemini and the coordinator.

## 7. Roadmap review (committed `GEMINI_DEVELOPMENT_ROADMAP.md`) against the six decisions

| Decision | State in the committed file |
|---|---|
| Grid Navigator restored as mandatory | **Absent** (no mention) |
| Scratch-style Game Zone kept as a strategic objective subject to owner approval and feasibility | Phase E is listed as PLANNED, with no approval or feasibility gate |
| Nursery Bloom drawing distinguished from turtle coding | **Not stated** |
| Existing trace contract preserved in Phase A | **Not stated** (the Phase A code does keep `ExecutionTraceEvent`) |
| Explicit approval for later major extensions | **Not stated** |
| Stale status reconciled | **Still stale**: 5F "next", 5G "planned" in the base table |

Recorded in P2A-063 (Open, OWNER_DECISION for Grid Navigator and Phase E; text edits for Gemini or ChatGPT).

## 8. New and changed findings

P2A-062 raised to **High**. New: **P2A-064** mobile 360 px clipping (Medium), **P2A-065** banner Cancel cancels every queued run (Medium), **P2A-066** preview label and unsourced cultural claims (Low). P2A-060 partially resolved, P2A-061 and P2A-063 evidence extended. Registers: `PHASE2_DEFECT_REGISTER.csv` 66 findings, `CONSOLIDATED_DEFECT_REGISTER.csv` 124 rows (11 High, 32 Medium, 22 Low, 1 Withdrawn).

## 9. Blockers to Phase A acceptance

1. P2A-064 reflow at 360 px (Gemini).
2. P2A-065 cancel scope (Gemini; add a two-run test).
3. P2A-061 harden the embed, or remove it from Phase A scope by owner decision.
4. P2A-062 memory ceiling design and the bounded test.
5. Roadmap text reconciled (P2A-063) and owner decisions on Grid Navigator and Phase E.
6. Second rater and learner sample before any "above 95%" claim; physical-device and screen-reader checks by a person.

Reproduce: serve the candidate, copy the preview page to an ungated route, then `SHA=<sha> ROUTE=/audit-art-harness node evidence/art-ui-audit.mjs` and `art-ui-interact.mjs`; `AUD=<tree> PYODIDE_CACHE=1 node evidence/art-python-correspondence.mjs`; `PR_SRC=<runner> node evidence/python-cancel-scope-p2a060.mjs`.
