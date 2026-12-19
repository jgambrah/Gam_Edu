# Iteration 11 - independent verification of 319290cc (P2A-046..052), content audit, foundation assessment

**Audited implementation:** `319290ccdbe73f2f9a20b704d5939ea4088338ee` (Gemini, "fix(step5h-iter11) ..."; parent `64fdaac5`). Runner file SHA-256 `4905cd0c13818377fd4d599011de3cabbb7f79e32d8ee3c1841b3144331a87ba`. Clean detached worktree of that commit; nothing from my working tree was mixed in.
**Frozen status:** the commit is the head of the branch on origin. I was not told by the coordinator that it is frozen; I treated it as the candidate and will re-verify if it moves.
**Independent harness identity:** LF blob SHA-256 `959f44c4bb0921c901efe432a8b0bea2c758a2be703cbdf76a75c949b406521f` - identical at 0637807a, 64fdaac5 and 319290cc (no mandatory expectation altered).
**Browsers:** Chromium 159.0.8154.6, WebKit 27.2 (Playwright 1.65.1), real Pyodide 0.25.1. Pyodide assets served through the read-through disk cache (identical bytes) for correctness runs, so those runs are **not** network performance evidence; network results come only from the separate controlled-network method (section 6).
**Limits:** no merge, seeding, deployment, publication, production financial adjustment or promotion is authorised. Student Enrichment remains Under Construction. No quality percentages are given.

## 1. Summary

| Item | Result at 319290cc |
|------|--------------------|
| P2A-046 `sys.exit()/exit()/SystemExit` | **Verified fixed** (Chromium and WebKit) |
| P2A-047 stdout/stderr/warning separation | **Verified fixed** (Chromium and WebKit) |
| P2A-048 CI green | **Verified at remote status level** (run 47672430857, all five jobs success); case-level logs unreadable without authentication; my local run of the same harness agrees |
| P2A-049 `pizza.py` / p4-2-3 | **Verified fixed**; p8-2-1 still fails its own requirement (new P2A-056) |
| P2A-050 technique requirements | **Partly fixed; REGRESSION (new P2A-055, High): six lessons can no longer be completed even with their own reference solution** |
| P2A-051 output comparison | **Verified fixed** for the shared `outputMatches`; new policies exist but no content uses them |
| P2A-052 boot policy | **Partly improved** (30 s -> 60 s per-stage stall limit); not progress-aware as described; OWNER_DECISION remains |
| Foundation | **Not accepted** (one High regression open; evidence classes in section 8 not executed) |

## 2. P2A-046/047/051 - exact-output suite on the audited tree

`python-output-cancel-regression.mjs` (E series exact output, F1-F15 exit variants, S1-S10 stderr/warnings/floods, C1-C9 cancellation), real Pyodide, exact-string comparison, every applicable case required:

* Chromium: **99 PASS, 0 FAIL** (`output-regression.319290cc.chromium.txt`).
* WebKit: **99 PASS, 0 FAIL** (`output-regression.319290cc.webkit.txt`).

No aggregate threshold is used; a single wrong case would fail the run. Covered: `sys.exit()`, `sys.exit(0)`, `sys.exit(None)`, `sys.exit(1)`, `sys.exit(2)`, `sys.exit("message")`, `exit()`, `raise SystemExit`, exit inside nested functions and `finally`, output written before termination preserved, termination classification (`exit_zero`, `exit_nonzero`), `ok` consistent with status, validation skipped after non-zero exit, validation output separated from program output, stderr and warnings separated from stdout with a chronological `consoleOutput`, per-stream flood bounds, timeout and cancellation, and a clean subsequent run after each.

`outputMatches` (pure function, `assessment-policy.319290cc.txt` section A): all accept/reject cases pass (`1 2 3` is rejected for `1\n2\n3`; extra, missing, reordered and inner-blank lines are rejected; CRLF, trailing spaces and outer blank lines are tolerated). Policy rows, recorded not scored: leading indentation, tab versus space and whitespace-only versus empty are forgiven by the default line policy; NFC versus NFD is not.

## 3. P2A-048 - CI

GitHub Actions run **47672430857** (workflow "Foundation verification") for 319290cc: conclusion **success**.

| Job | ID | Result |
|-----|----|--------|
| e2e-python-sandbox (Chromium, Firefox, WebKit) | 146154406095 | success |
| verify | 146154406250 | success |
| e2e-physics-workbench | 146154406348 | success |
| e2e-python-sandbox-adversarial | 146154406367 | success; steps 6 developer isolation suite, 7 mandatory independent suite, 8 manifest gate all success |
| rules | 146154406429 | success |

I cannot read logs or artifacts (HTTP 401/403), so case-level CI evidence is my own local run of the identical harness (section 4). The approved manifest and harness hash are unchanged. Developer regression corrections: I read the full diff of `scripts/audit/python-isolation-ci.mjs`. Every changed assertion tightens to the faithful stream value (for example `output === '42'` became `output === '42\n'`); there is no `trim()` or other normalisation, so the corrections reflect real output semantics rather than indiscriminate trimming. Case-level confirmation from the CI log is not possible (unreadable); the green step conclusion plus my local run stand in for it.

## 4. Mandatory independent adversarial suite

Harness `python-sandbox-adv.mjs`, LF blob SHA-256 `959f44c4...521f` (the harness reported this value; note that a Windows autocrlf checkout hashes differently, so I wrote the exact committed bytes into the worktree before the run; a first attempt with the CRLF copy was correctly rejected by the gate for hash mismatch, and a second attempt run from the wrong repository was rejected for an unknown implementation SHA - both are discarded). Run from the clean worktree of 319290cc (`repoHead` = the audited SHA, runner SHA-256 `4905cd0c...87ba`).

* Chromium 159.0.8154.6: tally PASS 31, INCONCLUSIVE 1, EXPECTED_LIMITATION 1, FAIL 2; **mandatory 29/29**; verdict ACCEPTED.
* WebKit 27.2: identical tally; **mandatory 29/29**; verdict ACCEPTED.
* The non-mandatory rows are the same as at 0637807a: `V4-LEGACY` (INCONCLUSIVE, retained for history, architecture-dependent), `V6` (EXPECTED_LIMITATION: formative validation can be satisfied by a learner-defined object, documented), and the two informational recycling rows `REC1`/`REC2` (the runner now recycles the worker on every run by design; these rows record that, they are not security failures).
* **Real manifest gate** `verify-python-adversarial-gate.mjs --head=319290cc... --harness-sha256=959f44c4... --require-selftest` with both reports and a real self-test: **ACCEPTED, exit 0**. The same call without `selftest.json` is rejected ("[selftest] Missing required self-test report", exit 1). The self-test itself behaves as designed: with Pyodide unreachable it reports INCONCLUSIVE with all 29 mandatory cases NOT_RUN, i.e. the harness refuses to certify.
* Evidence: `independent-adv.319290cc.{chromium,webkit}.txt`, `adv-results.319290cc.{chromium,webkit}.json`, `selftest.319290cc.chromium.{txt,json}`, `adv-gate.319290cc.txt`, `adv-gate.319290cc.noselftest.txt`.

## 5. Coding pilots, module integrity, content execution (319290cc)

* Pilots (`pilot-python-path.mjs`, three challenges, oracles, alternative solutions, wrong solutions, pseudocode equivalence, grader probes): **Chromium 71 PASS / 3 INFO / 0 FAIL; WebKit 71 PASS / 3 INFO / 0 FAIL** (was 70/3/1). The three INFO rows are the same documented limitation: a program that looks up the public test answers passes public tests (fails 5/6 and 7/8 independent boundary inputs). **Public tests are visible and gameable; nothing here is hidden or teacher-only, and none is claimed.**
* Module integrity (`module-integrity.mjs`): **82 PASS, 0 FAIL in both browsers** - every preloaded `.py` compiles and imports; `pizza.make_pizza` output is exact; the real p4-2-3 starter prints the three pizzas; a reference solution passes; all 32 cheat-sheet snippets run. Other preloaded modules were inspected the same way (`full_names`, `accountant`, `car`, `pygame`, `django` shims).
* Logic Lab (Chromium): 43 of 43 missions solvable under the new technique rule; literal print accepted by missions 0, 1, 6, 25 (`content-logiclab-run.319290cc.chromium.txt`).

## 6. P2A-050/051 technique requirements - positive, negative and mutation tests

`assessment-policy-tests.mjs` with `TECH_SRC` pointing at `technique-validator.ts`: PASS 91, POLICY 4, INFO 1, **FAIL 15** (`assessment-policy.319290cc.txt`). The 15 split as:

* **Regression guard (new, section D): 1 FAIL covering 8 token failures in 6 lessons** - p1-3-2, p2-2-4, p3-1-3, p7-1-1, p7-1-2, p9-1-1 (P2A-055). p8-2-1 is also listed (token absent from its starter; pre-existing, P2A-056).
* **Valid alternatives rejected (5 rows x 2 page rules = 10 mutation FAIL rows):** `import math` versus `from math import sqrt`; `class Dog:` versus `class Dog(object):`; `1 / 0` versus `1/0`; `except:` versus `except Exception:`; `int(` inside an f-string expression.
* **Crude-metric rows that no longer indicate a defect:** the bypass audit rows that count the token `print(` itself (it is a real call) and the substring look-alike row (which flags tokens that are substrings of common constructs; the validator now enforces identifier boundaries, so that row is no longer meaningful). I report them as non-diagnostic rather than hiding them.

What now **passes**: `print(` does not satisfy `int(`; `int(` in a comment or string, `isinstance(x, int)`, `point(` do not satisfy `int(`; `while`, `for`, `if`, `def`, `lambda`, `range(`, `try:` are not satisfied by identifiers, strings or comments; comprehension `for` is accepted; the `#` requirement needs a real comment. A literal-print bypass of a requirement is rejected wherever a requirement exists; it remains possible for the four missions that have none (0, 1, 6, 25).

## 7. P2A-052 - controlled-network measurement

Method (`network-local-cdn.mjs`; the earlier CDP throttling measurement is discarded because it could not see the sandbox iframe or worker): Chromium resolves `cdn.jsdelivr.net` to a local HTTPS server (test certificate pinned by SPKI) that serves the byte-identical brotli Pyodide assets with their real wire sizes (**5,372,509 bytes** for the five core assets; `pyodide.asm.wasm` is 2,844,698 bytes on the wire, 9,002,149 decoded), through the **real browser HTTP cache**, with a shared throttle, cut and stall. Chromium only; WebKit has no equivalent switch; not a physical-device or real-network measurement. Worker memory is **not measured** (not reachable from the Playwright API; main-page heap is not a proxy).

| Link | Cold first run at 319290cc | Previous runner (30 s fixed) |
|------|----------------------------|------------------------------|
| 8 Mbps | ok, 7.6 s | ok |
| 4 Mbps | ok, 13.7 s | ok |
| 2 Mbps | ok, 26.6 s | ok |
| 1.6 Mbps | **ok, 32.1 s** | failed |
| 1.2 Mbps | **ok, 41.1 s** | failed |
| 0.8 Mbps | **fails at 60.0 s** (all 5.37 MB had arrived) | failed |

* Warm run: 0 server requests, about 1.7 s. 20 repeated runs: 0 failures, requests per run `[5, 0, 0, ...]`, median 2.2 s, max 3.0 s.
* Download cut at 50% of the wasm: attempt fails after 60 s; the next run downloads only the wasm again (2,844,698 bytes) and succeeds.
* Stalled wasm: fails after 60 s; user cancel at 5 s resolves in 5 ms; the next run after recovery succeeds.
* Retry after a failed 0.8 Mbps attempt: 0 further bytes (everything was already cached) and succeeds in 1.4 s.

Assessment of Gemini's proposed policy ("progress-aware inactivity deadline capped by a 120 s hard deadline"): the **cap works** and the stall limit doubled, which moves the failing boundary from between 2 and 1.6 Mbps to between 1.2 and 0.8 Mbps (only these rates were measured). It is **not progress-aware**: the inactivity timer is reset only by three stage messages (`pyodide_script_loaded`, `pyodide_loaded`, `bootstrap_complete`), none of which fires during the download. At 0.8 Mbps the bytes finished at about 54 s and the remaining unpack and initialise work exceeded the same 60 s window. The code comment's "57 s" figure refers to the decoded 9 MB wasm; on the wire it is 2.8 MB. Recommendations for the owner/Gemini: report real byte progress from inside the sandbox (a wrapping `fetch` that posts byte counts) so the inactivity timer measures progress; retry once automatically (a second attempt costs 0 bytes when the first fully downloaded); show the learner a loading message instead of a silent failure. The choice between a fixed longer limit and true progress reporting remains an OWNER_DECISION.

## 8. Other evidence classes (not executed unless stated)

| Class | Status |
|-------|--------|
| Firestore list-query / rules emulator | **Not executed locally** (no Java runtime on this machine). The CI `rules` job (146154406429) concluded success on 319290cc; I treat that as status-level evidence only. |
| Authenticated application workflows | **Not executed.** |
| Manual screen reader, physical device, real Safari | **Not executed** (WebKit 27.2 under Playwright is not Safari). No owner deferral is on record. |
| Schema verification | **Not executed.** |
| Performance | Boot and repeat-run measurements above (Chromium); worker memory, WebKit network, real-device not measured. |
| Original ten-criterion assessment | updated below |

## 9. Educational content audit

Full detail in `PHASE2_ITERATION11_CONTENT_AUDIT.md`. Headline, counts only: Logic Lab 43 missions and Academy 63 lessons read and executed; 61 Academy starters are complete solutions; 53 of 63 theories are one sentence and none contains a worked example; five Logic Lab missions have a title/objective mismatch (13, 16, 20, 25, 27); four accept a literal print (0, 1, 6, 25); Pygame and Django are shims; **no factual error found in the lesson statements I read.** Firestore-authored content, NaCCA alignment (documents unavailable) and learner outcomes are **not assessed**. I read Cambridge IGCSE 0478 (2023-25 and 2026-28) and the 9618 pseudocode guide and mapped at topic level only.

## 10. Foundation assessment (original ten criteria)

| # | Criterion | Status |
|---|-----------|--------|
| 1 | Engine safety | **Partial PASS**: Python isolation verified at 319290cc (section 4) within the documented threat model; art engines carried forward, not re-run |
| 2 | Mathematical accuracy | **PASS, carried forward** (iteration 9), not re-run |
| 3 | Grader accuracy | **Partial PASS**: pilots exact in both browsers; output comparison fixed; technique requirement regression P2A-055; public tests gameable by lookup |
| 4 | Schema accuracy | **NOT ASSESSED** |
| 5 | Educational quality | **NOT ASSESSED as a whole**; content audit complete for built-in content; no percentage |
| 6 | Accessibility | **Partial PASS** (iteration 9 axe/keyboard); screen reader, device, real Safari not done |
| 7 | Nursery Art Studio | **Partial PASS, carried forward**, not re-run |
| 8 | Python runner | **Partial PASS -> improved**: output, exit, stderr, cancellation, isolation verified; open P2A-052 policy |
| 9 | Cost / performance | **Partial**: measured section 7; worker memory and WebKit network not measured |
| 10 | CI gates | **PASS on 319290cc at status level** (run 47672430857); case-level logs unreadable |

## 11. Registers

`PHASE2_DEFECT_REGISTER.csv` **58** findings (10 High, 28 Medium, 19 Low, 1 Withdrawn); `CONSOLIDATED_DEFECT_REGISTER.csv` **116** rows (same counts for P2A). New: P2A-055 (High, regression), P2A-056 (Medium), P2A-057 (Low), P2A-058 (Low). Statuses updated for P2A-046..054 and 033. Historical severities preserved; the Iteration 11 escalations of P2A-047/050/051 (Low to Medium) stand and the history stays in each row's evidence column. The financial workstream remains separate and untouched.

## 12. Recommendation

1. **Accept** as verified corrections: P2A-046, P2A-047, P2A-048 (status level), P2A-049, P2A-051.
2. **Do not accept** P2A-050 (regression P2A-055) and treat P2A-052 as partly remediated with an open owner decision.
3. **Do not accept the foundation.** Blocking: P2A-055 (six lessons uncompletable). Not blocking but required before release: P2A-056, the unexecuted evidence classes in section 8, the educational improvement items P1-P2 in the content audit.
4. Gemini next: fix P2A-055 and add the "every starter satisfies its own mustUse" test; fix P2A-056; decide with the owner on a progress-aware boot policy.
5. Nothing is merged, seeded, deployed, published or promoted; Student Enrichment remains Under Construction.
