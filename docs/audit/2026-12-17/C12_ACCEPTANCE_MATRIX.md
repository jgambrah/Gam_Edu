# C-12 Phase B Corrective Acceptance Matrix (prepared concurrently; no corrective delivery yet)

> **Worked at C-12 final against `b1195e21`:** row-by-row results are in `C12_FINAL_PHASE_B_CORRECTIVE_ACCEPTANCE_REPORT.md` section 3. This file keeps the original acceptance criteria unchanged.

Status at preparation: `origin/feat/step5h-phase-b-shared-visual-execution` is still `8320530a` (checked after `git fetch`); no corrective commit, no new CI run. Gemini's `901d6532` (`docs/g03-continuity-d053-design-phase-b-plan`) is documentation only. **Nothing below is verified as corrected; every row is OPEN until a SHA exists.**
Retained: C-09 roadmap, DB1-DB6, C-11 evidence (`evidence/c11-*.json`), reference harness (`evidence/harness/c11-python-trace.spec.ts.txt`).

Rule for every row: evidence must be **real execution** (R = real Pyodide in browser / real engine; U = unit with real engine; M = mock/adapter/sanitizer/UI-harness only). M-only evidence never closes a runtime row.

| # | C-11 defect | Required acceptance evidence | Type | Independent expectation to compare against |
|---|---|---|---|---|
| 1 | B1 TS ratchet 356>351 | `tsc-report.mjs --ratchet` passes on the exact SHA with `docs/tsc-baseline.json` unchanged (diff of baseline = empty); the 5 listed errors gone, not suppressed (`@ts-ignore`/`as any` at those sites rejected unless justified) | U | baseline stays 351 |
| 2 | DB4 gate bypass | RTL and browser tests: from step 0, End, scrubber drag, Play/Space, Home/reset, URL/deep-link, mobile controls, programmatic step props cannot reach/show a frame beyond an unanswered checkpoint; answer text absent from DOM/accessible tree/ARIA live regions/`title` while locked; locked state survives re-render | U+R | step 4 locked, answer `12` not in DOM from steps 0-4 |
| 3 | DB1 Python semantics | Real Pyodide: after-line frames identical in meaning to Pseudocode: `x=2;y=x*3;x=x+y;print(x)` gives L1 x=2*, L2 y=6*, L3 x=8*, L4 output 8; no duplicated last frame | R | my hand-derived frames (C-11 5.1) |
| 4 | DB6 scope/call stack | Real Pyodide: locals shown belong to the frame at top of stack; `changed` computed per frame vs its own previous snapshot; `f(4)` and `fact(4)` frames, return values 8 and 1,2,6,24; no spurious `*` on return to module scope | R | C-11 `func`,`scope`,`recursion` cases |
| 5 | Python branch/loop/output | Real Pyodide: loop iteration events, branch taken/not-taken, `stdoutDelta` per `print`, or the documentation/kit claim is removed | R | `loop`,`branch`,`straight` |
| 6 | Pseudocode loops/calls | Real `runPseudocode`: FOR/WHILE bodies per iteration (T=1,3,6), IF/ELSE branch frame, FUNCTION call/return frames with call stack and `->8`; or claim removed | U | `forloop`,`whileloop`,`ifelse`,`func` |
| 7 | Art loop/line | `loop-iter` frames for `repeat` (>0 in repeat projects), commandId/step mapping; TS error at `turtle-engine.ts:1425` fixed properly; positions still 510/510 vs independent simulator | U | simulator in C-11 |
| 8 | B6 answer matching | Type-aware: `"abc"` != `ABC`; `12` == `12.0`; `5.0` == `5` for numerics; bool `True`/`true` policy stated and tested; whitespace; negative numbers; lists/strings quoted; property-test table | U | table in report |
| 9 | B7 integrity | Real Pyodide: learner `sys.settrace(None)`, `sys._getframe` forgery, exceptions inside tracer, `sys.modules` poking: result is never `complete`-with-credit; mastery requires attestation (e.g. count/line checks or isolation of the collector outside user-reachable frames); forged trace rejected | R | C-11 `tamper_settrace`,`forge` |
| 10 | Status honesty | Failing program yields `ok:false` with error; truncated-then-error keeps the collected frames and shows both truncation and error; no sentinel/JSON in learner output in any path; timeout and cancel keep partial frames with status `timed-out`/`cancelled` | R | `error`,`cap_then_error`,`timeout` + cancel via stop |
| 11 | Dict order / mutation | Insertion order preserved (`{"b":1,"a":2,10:3,2:4}`); change flag from the full value (hash/length), not the truncated preview; `longlist` append flagged | R | `dictorder`,`longlist` |
| 12 | Learner pathway | One representative page per runtime renders the inspector from a real run: Python (Coding Club or Python page), Pseudocode, Art Studio preview; verified in a built app or browser test with real runs, plus an architecture-boundary pass | R | grep + browser |
| 13 | Real-Pyodide tests in repo | A committed test runs the tracer in real Pyodide (not a mock trace) and is executed in CI | R | CI job log |
| 14 | CI coverage | Workflow executes the Phase B browser suite; exact-SHA run with all jobs green, **7/7**; I read the job list and the step conclusions, not a summary | API | run id on the final SHA |
| 15 | Kit | New zip: no backslash paths (portable), raw SHA + sidecar, internal checksums all match, historical hashes unchanged (v2.9 `14cbb7ae`, v2.10 `f5b4b17b`, v2.10r2 `b1f46a25`, v2.11 `157458d3` retained), every capability claim traceable to a passing test, example is a schema-valid lesson accepted by `assertValidLessonInteractives` with a rendering pathway, real hashes in samples; KIT-N1/SCHEMA-IM1 remain closed | U | extraction script from C-11 |
| 16 | Sandbox isolation | Existing `e2e-python-sandbox` and adversarial suites pass on the SHA **and** a probe run with `captureTrace:true` (wrapper does not skip validation: `validation: undefined`) | R | V1-V24 with trace on |
| 17 | Performance/resources | Measured traced vs plain latency, 500-step payload size, 16 ms render claim; stated device and browser | R | measurement table |
| 18 | Educational assessment | Fresh expert pass on the corrected build: 100% accuracy items, >95% every applicable dimension, denominators listed (programs, frames, checkpoints, captions, hints); not inherited; pilot validation stated as outstanding | expert | C-11 section 8 dimensions |
| 19 | Browsers/devices | Only executed browsers reported; Firefox/WebKit/real devices listed as unverified unless CI ran them | API | run log |

D-053 (separate): R2 not started (needs real Next.js pages on Auth+Firestore emulators with seeded schools per role), R3 and R4 see C12 report. G2, G5, G6 remain open.
