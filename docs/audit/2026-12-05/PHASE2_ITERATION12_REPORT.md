# Iteration 12 - focused verification of edcb211e

**Audited implementation:** `edcb211edf622d9943db2d7ac9cdea2ec86d1f15` (Gemini, "fix(step5h-iter12) ..."; parent `2218c656`). Clean detached worktree. Six source files changed versus my Iteration 11 commit: `technique-validator.ts`, `python-runner.ts`, `python-academy-data.ts`, `logic-lab-data.ts`, `content-inventory.test.ts`, `python-lifecycle.test.ts`.
**Scope:** only the items named in the instruction; evidence carried forward where the code is unchanged. No merge, seeding, deployment, publication, financial adjustment or promotion. Student Enrichment remains Under Construction. No quality percentages.
**Time:** about 45 minutes of focused work plus waiting on browser runs; no single investigation exceeded 30 minutes.

## 1. Results

| Item | Evidence | Result |
|------|----------|--------|
| P2A-055 six regressed lessons and all reference-solution requirements | `iter12-technique-check.edcb211e.txt`: all 63 core starters (73 tokens) and the 9 IGCSE Ch8 starters (28 tokens) satisfy their own `mustUse`; p1-3-2, p2-2-4, p3-1-3, p7-1-1, p7-1-2, p9-1-1 pass | **Resolved** |
| P2A-056 Pygame alignment | p8-2-1 now requires `colliderect(`, matching its task and starter | **Resolved** |
| Residual valid alternatives | `from math import`, `class Dog(object)`, `1/0`, `except Exception:`, `int(` in an f-string all accepted; bypasses (string, comment, identifier, `print(` for `int(`) still rejected | **Resolved** |
| Logic Lab title/objective/assessment | Missions 6, 13, 16, 20, 25, 27, 30 corrected; 43/43 solvable on the new data in Chromium; literal print now accepted only by missions 0 and 1, which are print drills (`content-logiclab-run.edcb211e.chromium.txt`). I had to update my own reference sequences for 6, 25 and 27 because their tasks changed | **Resolved** |
| Slicing (p3-1-5) | `[:]` is satisfied by `x[:]`, `x[:2]`, `x[0:2]`, `x[1:]`; rejected for a list literal, `if True:`, a dict colon, the string `"[:]"` and plain indexing. Public limitation: the check proves a slice is present, not that it is the right slice (output validation covers that) | **Resolved** |
| Shim disclosures and taught behaviour (P2A-057) | Disclosure text read in p8-2-1 and p8-2-2; starters run and satisfy their checks. Shim fidelity beyond the taught calls is **not** verified against real Pygame/Django | **Partly resolved** (Low, open) |
| P2A-052 progress, retry, cancel, recovery | `network-local-cdn.edcb211e.chromium.txt` (real HTTP cache, 5,372,509 wire bytes): boots at 8, 4, 2, 1.6, 1.2 and **0.8 Mbps** (7.7, 13.5, 25.2, 31.6, 41.0, 60.8 s); wasm cut at 50%: automatic single retry succeeds (46.8 s), next run 0 bytes; stalled wasm: fails after 90.3 s (two 45 s attempts); cancel resolves in 4 ms; recovery run ok; warm run 0 requests. The fetch wrapper is restored before learner code runs | **Resolved** (Chromium only) |
| New: learner-visible progress | `onPythonStatus` has no consumer anywhere in the app, so a learner still sees no progress or retry message during a load of up to about 60 s | P2A-060, Low, open |
| Coverage correction | The page loads 9 IGCSE Chapter 8 lessons that my Iteration 11 inventory (63) missed; now executed in Chromium and WebKit: 9/9 starters pass, empty and literal-print programs rejected (`iter12-ch8-run.edcb211e.*.txt`) | P2A-059, Low, resolved |

## 2. Regression coverage (credible-risk runs only)

* Runner changed (fetch wrapper, retry, status events), so I re-ran the exact-output/exit/stderr/cancellation suite: **99/99 PASS in Chromium and 99/99 in WebKit** (`output-regression.edcb211e.*.txt`).
* Remote CI run **47690651719** for `edcb211e`: all five jobs success - `e2e-python-sandbox` 146212119383, `e2e-python-sandbox-adversarial` 146212119017 (steps 6, 7 and 8, i.e. developer suite, mandatory independent suite and manifest gate, all success), `verify` 146212119471, `e2e-physics-workbench` 146212119374, `rules` 146212119294. I did not re-run the adversarial harness locally: the harness hash is unchanged, CI ran it with the gate, and the only security-relevant change (temporary `self.fetch` wrapper during `loadPyodide`, restored before user code) is covered by that job. Case-level logs are not readable to me, so this is status-level evidence.
* Carried forward unchanged: module integrity (82/82), pilots (71/3/0), `outputMatches` tests, 0478-level content audit (no runner or content changes outside the files above).

## 3. Registers

`PHASE2_DEFECT_REGISTER.csv` 60 findings and `CONSOLIDATED_DEFECT_REGISTER.csv` 118 rows (severity counts are historical and unchanged by resolution: 10 High, 28 Medium, 21 Low, 1 Withdrawn). Newly resolved: P2A-050, 052, 053, 055, 056; P2A-057 partly. New: P2A-059 (resolved coverage correction), P2A-060 (open).

* **Resolved in this phase:** P2A-045 to 056 (with 057 partial) as listed in the register status column.
* **Remaining blockers for the engineering foundation scope audited here:** none open at High or Medium from this phase.
* **Future educational improvements (not defects):** P2A-054 and P2A-058 (starter design, one-sentence explanations, no worked examples, discovery, visualisation, feedback), shim fidelity (P2A-057), loading UI (P2A-060), NaCCA alignment table.
* **Unexecuted release evidence:** Firestore emulator locally (CI `rules` job green only), authenticated application workflows, manual screen reader, physical devices, real Safari, schema verification, WebKit network behaviour, worker memory, Firestore-authored content, learner outcomes.

## 4. Recommendations (kept separate)

1. **Engineering foundation (Python sandbox, grading, assessment rules, content validity, boot policy):** I recommend **acceptance of the audited scope** at `edcb211e`, conditional on the unexecuted evidence classes above being run or formally deferred in writing by the owner. No owner deferral is on record. The art engines and math oracles are carried forward from earlier iterations and were not re-run here.
2. **Educational transformation:** **not ready.** Correctness is sound; teaching depth is not (P2A-054/058). It needs the approved roadmap items, NaCCA documents and, ideally, a learner trial before any quality claim.
3. **Production release readiness:** **not ready and not mine to grant.** It requires the unexecuted evidence, the owner's explicit release approval, and manual Vercel promotion verified on the live domain (AGENTS.md rules 6 and 7).

## 5. Gemini's educational roadmap

I could not review it: the audited commit contains no roadmap or proposal document (the only roadmap files are `GEMINI_DEVELOPMENT_ROADMAP.md` and `CLAUDE_AUDIT_ROADMAP.md`, unchanged since 2026-11-28). Please send the proposal as a committed file or pasted text. When I receive it I will check it against the existing approved roadmap and the permanent requirements: content CDN-first and not in git, no lesson-specific React components or `lessonId` branches, learner code only in the isolated sandbox, AI/credit routes authenticated, authorised and capped, cumulative backward-compatible authoring kits, and the Under Construction restriction.
