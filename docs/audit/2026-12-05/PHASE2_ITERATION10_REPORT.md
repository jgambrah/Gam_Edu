# Iteration 10 - independent acceptance verification of 0637807a (P2A-045), pilots, content workstream, foundation assessment

**Audited implementation:** `0637807ada5ec463081f97fa04a39421cd9963f9` (Gemini, "byte-stream setStdout/setStderr ... P2A-045"). Runner file SHA-256 `b64112a6fdaf8d70badf894906d38f27f707047aec33a9334d7d396bbeeebef7` (identical to the working-tree file I previewed before the commit). Clean worktree used for every result below.
**Independent harness identity:** LF blob SHA-256 `959f44c4bb0921c901efe432a8b0bea2c758a2be703cbdf76a75c949b406521f` (unchanged; no mandatory expectation altered).
**Browsers:** Chromium 159.0.8154.6, WebKit 27.2 (Playwright 1.65.1), real Pyodide 0.25.1.
**CI for 0637807a:** run 47659147862 - `verify`, `rules`, `e2e-python-sandbox`, `e2e-physics-workbench` success; `e2e-python-sandbox-adversarial` (job 146112427931) **failure** (see 2). I cannot read logs; step conclusions and annotations come from the public API.
**Limits:** no merge, seeding, deployment, publication or promotion is approved. Student Enrichment remains Under Construction. No quality percentages are given.

**Method note.** My internet link became very slow during this iteration (the 9 MB Pyodide wasm took 57 s; the runner's boot limit is a fixed 30 s). To keep results independent of the link I added `pyodide-cache-route.mjs`, a read-through disk cache that serves the identical CDN bytes; scripts that use it print a note. The runner, sandbox and CSP are untouched. The slow-link behaviour itself is recorded as P2A-052.

## 1. P2A-045 output correction (exact-string verification)
`python-output-cancel-regression.mjs` now holds 65 exact-output cases (E series) plus 9 cancellation cases (C1-C9). No trimming; the output semantics are detected once (E0) and every expectation is an exact string.

| Runner | Browser | Output cases (65) | Cancellation C1-C9 |
|---|---|---|---|
| 0f1bd535 | Chromium | 24 PASS / 41 FAIL | PASS (iteration 9) |
| **0637807a** | Chromium | 63 PASS / 2 FAIL | 9/9 PASS |
| **0637807a** | WebKit | 63 PASS / 2 FAIL | 9/9 PASS |

Verified exact at 0637807a in both browsers: `print(end="")`, `end=" "`, repeated `sys.stdout.write`, Unicode, UTF-8 sequences split 1+2+1 across byte writes, invalid byte to U+FFFD, an incomplete trailing sequence flushed as U+FFFD with nothing leaking into the next run, complete/partial/blank lines, leading and trailing spaces, CR/CRLF, NUL and control characters, output before exceptions, explicit and empty flushes, `os.write(1,...)`, empty output, `print("")`. **Bounds:** a 6,000,000-character write, 200,000 lines and a 10 MB byte write each end bounded with exactly one truncation marker and a clean next run; 100,000 one-character writes exact; 199,000 characters delivered whole. **Validation separation:** validation expressions that print, write to stdout or stderr, or raise do not change the program output (this was broken at 0f1bd535: `pLEAK`). **Timeout and cancellation:** partial output is never returned as success; the next run is exact; C9 (stop with unterminated partial output and an incomplete UTF-8 prefix pending) leaves nothing in the next run.

**Semantics change to note:** output is now a faithful stream, `print("a")` gives `"a\n"` (was `"a"`). The graders (`outputMatches`) ignore a trailing newline, but the UI consoles split on `\n`, so a trailing empty line is likely shown (read from code, not seen in a running app).

The two failures are real defects, both pre-existing: **E7d / P2A-046** `sys.exit()`, `exit()` and `raise SystemExit` are reported as "Your program stopped unexpectedly (it may have used too much memory)" and the output is discarded (also at 8e9cc670 and 0f1bd535); **E11c / P2A-047** a Python warning is merged into the graded output. Correction to iteration 9: stderr was not "not surfaced"; complete stderr lines were always merged, only unterminated ones were lost.

**Security, bounds, recycling:** the independent suite below is green; `recycleWorker: true` is still sent on every result; capture is disabled after the run so validation and plotting cannot write to the program output.

## 2. CI on 0637807a is red (P2A-048)
The developer step ("developer P2A-033/009 isolation regression suite") failed after 20 s, the independent suite step was skipped, and the manifest gate step failed. I reproduced it locally (cached Pyodide): `scripts/audit/python-isolation-ci.mjs` reports 8 FAILs (T1 `"42\n"` vs expected `"42"`, T1b, P2A-009 V1, E7, V15, V16, V17, P2A-029 concurrent queue), all the trailing-newline kind. The new semantics were not applied to Gemini's own regression script. The isolation properties are not at fault (section 3). Needs a new SHA with the script corrected and CI green.

## 3. Mandatory independent adversarial suite on 0637807a
Local runs with the unmodified harness (via a Playwright preload that adds the same cache, so the harness hash is unchanged), cwd = clean worktree so `repoHead` = 0637807a:
* Chromium and WebKit: boot gate true; 29/29 mandatory accepted. Tally 31 PASS, 1 EXPECTED_LIMITATION (V6), 1 INCONCLUSIVE (V4-LEGACY, non-mandatory history), 2 FAIL (REC1, REC2: non-mandatory history of the earlier "no per-run reboot" architecture). V7 is now PASS (was EXPECTED_LIMITATION); I do not read this as a security improvement, only as a changed observation.
* **Real manifest gate, run by me:** `verify-python-adversarial-gate.mjs --head=0637807a... --harness-sha256=959f44c4... --require-selftest` with both reports and a real self-test: **ACCEPTED**, exit 0. Without `selftest.json` it rejects with "[selftest] Missing required self-test report" (exit 1). 10 gate tests and 9 lifecycle tests pass.
* CI could not reach this suite on 0637807a (section 2), so there is no CI evidence for it at this SHA.
* Limits kept: V6 formative-only (own-run result tampering), CSP and exfiltration not re-tested, per-run reboot cost.

## 4. Python-path coding pilots (item B)
`pilot-python-path.mjs` (the old `pilot-coding-oracle.mjs` aborted with `ERR_INVALID_ARG_TYPE` because it called `path.join(undefined, ...)` when its env vars `SRC_ROOT` and `TMPDIR_ENTRY` were unset; no logic fault). It runs the real starters, reference solutions and the real `outputMatches`, with my own independent oracle and 6-8 extra boundary inputs per challenge. Chromium, 0637807a: **70 PASS, 3 INFO, 1 FAIL.**
* Public expected outputs equal my oracle for all three challenges.
* Reference solutions pass every public and boundary input; starters fail at least one public test (canteen 0/3, others per script output).
* **No false rejects:** 8 correct canteen alternatives (f-string, concatenation, `%`, swapped operands, trailing spaces, `end=""`, `write` without newline, and `input("prompt")` with prompts), 4 classifier alternatives and 5 accumulator alternatives (including the closed form and the `range(2,n+1)` variant, which is equivalent to the oracle; my iteration-8 "false accept" label for it was wrong) are accepted on every input.
* **No false accepts** except the INFO class: wrong solutions (+ instead of *, hard-coded output, `>` for `>=` at 50/80, `>=79`, order bug, wrong case, `range(1,n)`, `range(1,n+2)`, count instead of sum, off-by-one closed form, missing label, float output, doubled print, no-space label) are all rejected by the public tests. A lookup table of the public answers passes the public tests in all three challenges and fails 5/6, 5/8 and 7/8 boundary inputs: inherent to public-only tests, informational (hidden tests belong to the teacher pack).
* **Python and pseudocode equivalence:** the pseudocode reference solution matches the Python solution and the oracle on all inputs of all three challenges; pseudocode starters fail; the two pseudocode mutants are rejected.
* The one FAIL is P2A-051: `outputMatches("1 2 3", "1\n2\n3")` is true.
* Not run: WebKit pilots (about 40 minutes per browser; the output regression and adversarial suites cover WebKit), and the 0f1bd535 baseline pilot (I aborted it when the new SHA appeared).
* The output correction introduced no pilot false accept or false reject; its newline semantics are absorbed by `outputMatches`.

## 5. Remaining foundation evidence (item D)
| Item | Result |
|---|---|
| Firestore list-query emulator tests | **NOT RUN** (no Java here). `rules` job success at 0637807a; per-test counts unseen |
| Authenticated application workflows | **NOT RUN** (no authenticated app session) |
| Screen reader, physical device, real Safari | **NOT RUN** (WebKit engine only, not Safari) |
| Transferred bytes / slow network | **NOT MEASURED**: CDP throttling and byte counting did not reach the sandbox iframe/worker (0.08 MB seen, throttled and unthrottled boots equal); those numbers are discarded. **Observed instead (P2A-052):** wasm 9,002,149 B took 57 s, three boot attempts failed at the fixed 30 s limit |
| Repeated execution | 30 sequential runs (each recycles the worker), 0 failures, median 2.8 s, max 11.3 s unthrottled; main-page JS heap 10 MB before and after (worker memory not measured) |
| Cache | Per-run reboot relies on the browser HTTP cache; not separately measured |

## 6. Financial integrity (item E, plan only; nothing executed)
P2A-036 stays a separate operational workstream. P2A-039 is accepted at code level (mock tests), not as production remediation. **Historical exposure assessment, refined** (needs owner approval before any privileged access):
1. **Deployed versions:** from Vercel deployment history, list which builds were ever promoted to production and for how long; the double-charge path exists only in builds containing `generateLearningInsights` before `338f6e5a` lineage. No promotion means no exposure.
2. **Successful deductions:** from the credit ledger (`chargedAt`, status, requestId, amount), count entries with a completed analytics charge per school; do not use invocation logs as a loss count.
3. **Failed requests:** invocations that errored before the charge, or whose charge was refunded (`refundChargeOnce`), are excluded.
4. **Retries and duplicates:** group ledger entries by requestId; a repeat of the same requestId is idempotent (one charge), different requestIds in one user action are the suspected duplicate.
5. **Previous refunds or adjustments:** net out ledger refund entries and any manual balance adjustments recorded for the school.
6. **School ownership:** attribute each entry to the school on the ledger document, never to the caller's current membership.
7. **Verified net excess = successful charges in the double-charge window minus the single intended charge each, minus refunds/adjustments, per school.** Not every logged invocation is assumed to be a loss.
8. The owner decides any remediation; no balance changes, refunds or deployments are authorised or made.

## 7. Content workstream (item F)
**Inventory (source of truth: the built-in data modules, `content-inventory.mjs`):** Logic Lab **43** missions confirmed (ids 0-42, 8 sections, no duplicate ids or titles). Python Academy **63** lessons in 9 phases plus 16 cheat sheets (32 snippets); the reported **73 is not reproduced** (Firestore-authored extras, `logic_lab_curriculum` and the admin mission creator, were not inspected). The planning document's figure should be corrected.

**Executed checks (real Pyodide, the pages' own check logic):**
* Logic Lab: independently authored block sequences using only each mission's palette: **43/43 solvable and pass their own check** (Chromium on 0f1bd535, WebKit on 0637807a). Literal-print accepted for missions 0, 1, 2, 6, 25.
* Python Academy: starting programs run; 61/63 pass their own check, no empty program accepted, no literal print accepted where `expectOutput` exists, two runs differ for 2 lessons: the random lesson (nondeterministic by design) and p4-2-3 (fails both times, below).

| Dimension | Logic Lab (43) | Python Academy (63) |
|---|---|---|
| Curriculum and age fit | NOT ASSESSED against NaCCA/Cambridge indicators (documents needed) | NOT ASSESSED |
| Technical accuracy | Solvable 43/43; title/task mismatches P2A-053; 5 weak checks P2A-050 | 1 broken lesson P2A-049; explanations not fully read |
| Executable reference solutions | Authored by me, 43/43 pass | Starters double as solutions: 61/63 pass |
| Expected-output accuracy | Pass with `outputMatches`; set output `{1, 2}` and `4.0` correct | Pass for the 10 `expectOutput` lessons |
| Clarity of explanations | Not systematically read | Not systematically read |
| Progressive difficulty | Sections follow topic order; "quiz" missions repeat earlier tasks | Phases follow topic order; no cliffs checked |
| Guided discovery | Block palettes with distractors (good) | Theory plus a starter that already works (P2A-054) |
| Visual and interactive | Block builder | Charts need plot (5 plot lessons run) |
| Debugging and experimentation | Limited (fixed palette) | Free editing |
| Accessibility and feedback | Not tested with assistive technology | Same |
| Originality and educational value | Not assessed | Not assessed |
| Platform / authoring-kit compatibility | Runs on the shared runner | Runs; pizza.py preload broken |

**Verified defects (correctness first):** P2A-049 (lesson p4-2-3 unrunnable), P2A-050 (weak `mustUse`), P2A-053 (mismatched titles), P2A-054 (starters already pass; count). **Recommended enhancements (not defects):** blank-the-solution starters, real quizzes, hidden tests, scope/recursion/files missions that teach their title. **Future advanced-engine dependencies:** execution tracing, a visual file system, real module/package support. I did not rewrite any content. Explanations were not read line by line in this iteration (not done).

## 8. Foundation acceptance assessment (original 10 criteria)
| # | Criterion | Verdict |
|---|---|---|
| 1 | Engine safety | **Partial PASS**: Python isolation independently verified within the documented threat model at 0637807a (Chromium + WebKit, gate accepted locally); V6 formative, CSP/exfiltration not re-tested; art engines per earlier iterations, not re-run |
| 2 | Mathematical accuracy | **PASS, carried forward** from iteration 9 (geometry/grader oracles), not re-run on 0637807a |
| 3 | Grader accuracy | **Partial PASS**: three pilots exact with no false rejects among alternatives; P2A-050/051 weaknesses; public-only tests gameable by lookup |
| 4 | Schema accuracy | **NOT ASSESSED** in this iteration |
| 5 | Educational quality | **NOT ASSESSED** as a whole; content audit started (section 7), no percentage |
| 6 | Accessibility | **Partial PASS**: axe/keyboard evidence from iteration 9; screen reader, devices, real Safari not done (none deferred by the owner on record) |
| 7 | Nursery Art Studio | **Partial PASS, carried forward**; not re-run |
| 8 | Python runner | **Partial PASS**: output, cancellation, isolation verified; open P2A-046, 047, 049, 052 |
| 9 | Cost / performance | **Partial**: zero AI/Firestore cost from earlier work; repeat-run stability shown; bytes and slow-network not measured, boot-limit risk P2A-052 |
| 10 | CI gates | **FAIL on 0637807a** (adversarial job red, P2A-048); the gate logic itself is verified |

Owner-approved deferrals on record: none.

## 9. Registers
54 findings (9 High / 24 Medium / 20 Low / 1 Withdrawn) and 112 consolidated rows: iteration-9 45 plus P2A-046 (Medium), 047 (Low), 048 (Medium), 049 (Medium), 050 (Low), 051 (Low), 052 (Medium, owner decision), 053 (Low), 054 (Low). P2A-045 is developer-remediated and auditor-verified at runner level; P2A-033, P2A-041-044 unchanged and accepted by ChatGPT.

## 10. Recommendation
**Do not accept the foundation on 0637807a.** Blockers: P2A-048 (CI red; correct the developer script and get a green run on a new SHA, then I re-run sections 1-3), P2A-046 (`sys.exit`), P2A-049 (broken lesson). Owner decisions: P2A-047 (stderr policy), P2A-052 (supported bandwidth and boot timeout), deferral of the unexecuted items in section 5, and the P2A-036 recovery workstream. After those, a re-audit of the next frozen SHA could support a foundation acceptance recommendation; criteria 4, 5 and 6 still need evidence. No merge, seeding, deployment, publication or production promotion is approved.
