# Iteration 9 - targeted independent verification (47e4fcdb, with 0f1bd535 checked where it changes the answer)

**Implementation SHAs:** `47e4fcdbe735613f226747d7a5a1cfbbc8a8f484` (CI run 47569157843; jobs: adversarial 145827735876, verify 145827735891, rules 145827735859, python-sandbox 145827735918, physics 145827735727). Gemini pushed `0f1bd535` afterwards (CI run 47623426223; its `verify` failed only because my 8c0967f5 `it.fails` marker went red when the script was fixed, see 1). My correction commit `c5eabb0c` ran green on all five jobs (run 47623906268: adversarial 146000927717, verify 146000927741, rules 146000927589).

**Executed harness identity:** Git blob SHA-256 `959f44c4bb0921c901efe432a8b0bea2c758a2be703cbdf76a75c949b406521f` (unchanged since 8c0967f5; shown in the meta line of my local run; in CI from 0f1bd535 the gate compares the executed file's `sha256sum` to this value).

**Limits:** I cannot read CI job logs or artifacts, so CI case-level results are inferred from gate success (section 3); my own case-level results come from a local Chromium run. No approval of merge, seeding, deployment or promotion; Student Enrichment remains Under Construction.

## 1. Corrections committed (c5eabb0c, audit/test files only)
* `runners-oracle-suite.ts`: `expectError?: boolean` added to the case type and the `as any` cast removed. TypeScript errors excluding the stale `.next` types: 351 (baseline).
* `credits-analytics.independent.test.ts`: the P2A-042 `it.fails` is now an ordinary regression test (original defect evidence kept in the registers and the iteration 8 report). Two documented-gap tests are version-aware (older code asserts the gap, strict code asserts refusal or refund).
* `credits-integrity.independent.test.ts`: 60 s timeout on the 100-trial race (it timed out at 5 s under full-suite load).
* Before the fix the full suite had 3 failures out of 4171, all in my files. After it, the related files pass: 65/65 at 0f1bd535 and 66/66 at the exact 47e4fcdb worktree. The unrelated modified `pronunciation.ts` was never staged.

## 2. P2A-042: independently verified closed
I ran the corrected `reconcile-stale-credits.mjs` against a stub Firestore holding a 60-minute Timestamp `chargedAt`, a numeric-ms `chargedAt`, a 5-day-old entry, a fresh entry, an undated entry and a negative amount. It flags exactly the three stale entries (17 credits) and ignores the rest. `--apply`, with or without `--schoolId`, exits 1 before touching Firestore, and the stub counted 0 write calls (update, set, batch, runTransaction) in every mode. Residual, not a blocker: it reads every `charged` entry with no bound.

## 3. P2A-033: independent harness
* **CI:** the adversarial job succeeded at 47e4fcdb (count gate: bootGate, at least 29 mandatory, none outside PASS or EXPECTED_LIMITATION) and at 0f1bd535 and c5eabb0c (manifest gate: exact 29 ids, unique, allowlist V6/V7, repoHead equals HEAD, harness SHA-256, both browsers). I did not see the per-case log; the evidence is that a gate which rejects every other outcome accepted the run.
* **Local Chromium 159, runner of exact 47e4fcdb, harness 959f44c4:** 27 PASS + 2 EXPECTED_LIMITATION (V6, V7) = 29 mandatory, with 0 FAIL and 0 INCONCLUSIVE among them.
  * V4 PASS: same-run hook record has no token, `NONCE GONE`, no hook state in the next run.
  * CTX2 PASS: `abs-now 777` shows the mutation takes effect, the control completes, the `len` mutation run now completes (Gemini removed the post-run `py.runPython`), next run `abs-next 1 GONE`, then `len([1,2])` = 2.
  * V10 PASS and V10-BOOT PASS (both runs "Program stopped by user", `stoppedByUser`, next run ok).
  * V22, V23, V24 PASS with `recycleObserved=true`. TC1 PASS (262 globals scanned, none token-shaped).
  * Non-mandatory: V4-LEGACY INCONCLUSIVE (kept; the later run cannot read `__seen`), REC1 and REC2 FAIL (previous architecture, kept as history), REC3 PASS.
  * WebKit was not run locally.
* **Is that enough to close P2A-033 within its threat model?** I assess it as sufficient for cross-run isolation on 47e4fcdb and on the 0f1bd535/c5eabb0c code, and on no other SHA: no learner-controlled state survives a run (nonce GONE, pristine probes, clean token scan) and the forged-message classes V1-V3 and V15-V21 pass. It does not cover in-run tampering with that run's own result (V6/V7, formative only), exfiltration (CSP and opaque origin not re-tested), or per-run latency. No absolute-security claim. The closure decision stays with ChatGPT.

## 4. P2A-041 and cancellation (new `python-output-cancel-regression.mjs`; Chromium; runners of 47e4fcdb and 0f1bd535)
C1-C8 all PASS on both runners:
* stop at 300 ms: active and queued runs both read as user stops, never the internet message, later run works;
* stop by run id during boot: the queued run still executes;
* stop during a numpy load;
* stop during active execution;
* stop of a queued run by id: the active run is unaffected;
* stop after completion is a no-op;
* 12-trial stop-before-result race: every promise resolved, none as an init failure;
* 10 stop/run cycles: all stopped, final run clean, no stale output.

Source review of `bootingRun` and `abortPendingBoot`: the abort rejects the pending boot and clears its timer, and `drainQueue` skips a cancelled run so it resolves once. Timers and worker destruction are evidenced behaviourally only (no hangs, later runs fine). The only WebKit evidence is the mandatory V10 in the WebKit CI job.

## 5. New finding P2A-045: unterminated output is silently lost (Medium)
Same script, section D, Chromium, on all four runners (8e9cc670, 338f6e5a, 47e4fcdb, 0f1bd535):
* `print("tail", end="")` gives `""`; three `sys.stdout.write` calls without a newline give `""`; Unicode without a newline gives `""`.
* `print("L1"); print("L2", end=""); 1/0` keeps only `L1`; `print("before", end=""); raise` gives `""`.
* Newline-terminated output is intact.

So the loss predates this iteration and comes from Pyodide's `batched` stdout, which delivers complete lines only. Removing the post-run flush in 47e4fcdb lost nothing: 338f6e5a, which had the flush, fails the same cases. The "safe flush" in 0f1bd535 does not preserve partial output either, contrary to its commit message.

Impact: a correct solution using `end=""` or `write()` can show no output and fail output matching. stderr is not surfaced (by design). Large output stays bounded: a 6,000,000-character write and 200,000 lines both fit within 200,100 on 0f1bd535 (not re-run on 47e4fcdb after I corrected my bound). Timeouts and cancellations never return partial output as success. A replaced `sys.stdout.flush` that hangs is contained by the timeout on 0f1bd535. Minor: validation-expression `print` output is appended to the program output (teacher-authored, D8c). Fix direction: `setStdout({write})` with a streaming decoder, or host-side recovery of the final partial line. No security impact found.

## 6. P2A-043 and P2A-044
* **P2A-043** (on 0f1bd535, not in 47e4fcdb): in Chromium 159 and WebKit 27.2 the skip control is a button and the first Tab stop (focused 146-149 x 44 px). Enter moves real focus (`document.activeElement` is `#art-studio-run-controls`, `tabindex=-1`), and the next Tab reaches Run. axe reports 0 violations at 1280/768/360; undo/redo U1-U7 pass. The only control under 44 px is the visually hidden skip button (1x1 unfocused). My two harness scripts needed `exact: true` for the Run selector because "Skip to Run controls" now matches.
* **P2A-044 raised to Medium** (I agree): the manifest, the gate and 9 negative tests pass locally and CI is green on c5eabb0c. It rejects missing ids, duplicate ids, substituted ids at equal count, wrong mandatory flags, unauthorised EXPECTED_LIMITATION, wrong repoHead, harness hash or browser identity, a missing browser report, self-test-mode reports, and any non-PASS mandatory case. Residual: `selftest.json` is checked only when it exists.

## 7. Financial integrity
* **At 47e4fcdb:** my 20 analytics tests, the developer's 6 and the 24 integrity tests pass in a clean worktree. The missing-requestId and empty-analysis gaps still existed there.
* **At 0f1bd535:** a non-empty requestId is required (refused before any charge), classData is bounded to 1..500 rows, and a non-substantive report is refunded. My tests assert the strict behaviour.
* **Production exposure:** the old double-charge path exists on `origin/fixed-version`. That is source exposure, not confirmed live production exposure (manual Vercel promotion, no deployment evidence).
* **P2A-036:** stays an operational recovery workstream (no scheduled caller, 63 legacy sites).
* **Read-only historical exposure plan (not executed):**
  1. The owner confirms which build is promoted and when the analytics page shipped.
  2. From Vercel and cloud logs, count `generateLearningInsights` invocations per school in that window; each cost 20 credits before the fix.
  3. Read school balances and any usage or billing records from Firestore with no writes.
  4. Compute the overcharge as 10 x invocations, per school.
  5. The owner decides any remediation. No balances, refunds or deployments are touched.

## 8. Remaining items
| Item | Status |
|---|---|
| Firestore list-query emulator run | Not run by me (no Java). The `rules` job is green on every candidate and the file is identical and inside `tests/rules/**`; the per-test pass count is unseen |
| Python-path coding pilots | Not done (runnable locally now, not executed) |
| `pilot-coding-oracle.mjs` abort (`ERR_INVALID_ARG_TYPE`) | Not investigated; no result claimed |
| Authenticated app, screen reader, physical devices, real Safari | Not done |
| Transferred bytes, memory, slow-network recovery | Not measured (my local per-run times are network-bound and not a Ghana-network claim) |
| Cambridge documentation | 0478 and 9618 (2026 and 2027-2029) text verified earlier; arrow and `&` glyphs still unconfirmed |
| Logic Lab (43) and Python Academy (73) content audit | Not started |
| 10-criterion assessment | Not scored |

## 9. Registers
With P2A-044 raised to Medium as ChatGPT proposed, the 44 historical findings are 9 High / 19 Medium / 15 Low / 1 Withdrawn. The new P2A-045 (Medium) makes **45 findings: 9 / 20 / 15 / 1**, and the consolidated register has 103 rows.
* P2A-033: independently verified within its threat model (47e4fcdb, 0f1bd535/c5eabb0c).
* P2A-041, P2A-042, P2A-043: verified.
* P2A-044: developer-remediated, auditor-verified.
* P2A-039: developer-remediated, verified with mocks only (not emulator or deployed).
* P2A-036 and P2A-045: open.

## 10. Blockers and proposed deferrals
Blockers for any release claim: P2A-045 and the unexecuted items in section 8. Proposed deferrals (owner and ChatGPT decide): the P2A-036 recovery job and the 63 legacy callers; transferred-bytes and slow-network measurement; the content audit; real-Safari and screen-reader testing; dependency-cleanup verification for P2A-021.
