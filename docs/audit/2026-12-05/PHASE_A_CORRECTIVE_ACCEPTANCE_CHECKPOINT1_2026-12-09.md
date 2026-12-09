# Phase A corrective acceptance: checkpoint 1 (security gate readiness, P2A-097)

**Author:** Claude (Independent Auditor). **Date:** 2026-12-09. **Governance:** no merge to `fixed-version`, no deployment, seeding, publication or Phase B; Pronunciation PR #3 and UniERP untouched; Student Enrichment remains Under Construction.

## 1. Exact refs (full SHAs, resolved after `git fetch origin`)

| Ref | SHA |
|---|---|
| `audit/phaseA-final-reassessment` (starting checkpoint) | `4baa5a9f687176f2b6aafcc380cfceb38dd7b705` |
| `audit/phaseA-integration-preview` | `7bd1184e862259bc0f97ddd4de524478bfd292a5` |
| Frozen candidate `phase-a/final-integrated-candidate` | `ea7fd2f1d708da1ee845c697adaf35f2b958f1b7` (unchanged) |
| `fix/p2a074-dev-isolation-harness` (Gemini developer-harness fix) | `2e9046640a3fac82d27f9e7e91e6a94b2829a8c9` |
| New: `audit/phaseA-integration-preview-p2a097` (harness v3, this round) | `9e30e5dd8f4ba1f0b877f253c9b45e019e9e029a` |

**No Gemini corrective candidate for P2A-093/P2A-097 exists on origin or in Gemini's local worktrees** (all refs re-fetched; `wt-integrated` still at `ea7fd2f1`). The architecture review therefore cannot be completed, and per the assignment the candidate is **not** frozen or recommended.

## 2. What I built (independent harness v3, branch `audit/phaseA-integration-preview-p2a097`, one commit on `7bd1184e`)

* New **mandatory** case **NW1** (P2A-097): with the Python guard disabled by the closure technique, learner code runs one bounded probe (a single nested `Worker`, one touched 260 MiB `Uint8Array`, terminated at once). PASS only if the Worker cannot be created/used or the bridge is unreachable after the bypass; FAIL if the nested worker allocates; anything unclassifiable is INCONCLUSIVE, never PASS. The first draft used `pyodide.ffi.run_js`, which this Pyodide lacks, and the harness correctly reported INCONCLUSIVE (infrastructure error, then fixed to `await js.eval`).
* All 29 earlier mandatory IDs and objectives are kept (30 mandatory in total). Manifest lists `NW1`; `expectedHarnessSha256` = `0fdc3a194e9deb0857db16ff200aee210f52b177bc345ecc8f02d2e1f1f2df5f` (hash of the committed LF blob; a Windows CRLF checkout changes the hash, see P2A-099).
* `ADV_ONLY=<ids>` diagnostic filter; a subset can never satisfy the gate (missing mandatory IDs).
* No bypass or vulnerable implementation was added to production code. The positive-control fixture was an untracked copy of `python-runner.ts` that sets `Worker`/`SharedWorker` to `undefined` before learner code; it was deleted after use.

## 3. Results (Chromium 159.0.8154.6, WebKit 27.2; real Pyodide CDN; evidence in `evidence/p2a097-regression-9e30e5dd/`)

| Subject | Chromium | WebKit | Gate |
|---|---|---|---|
| Integration-preview runner (2e904664 code, vulnerable) | 29 earlier mandatory PASS or EXPECTED_LIMITATION; **NW1 FAIL** (nested worker allocated 272,629,760 bytes) | same | **REJECTED (exit 1)**, names NW1 |
| Disposable test-only fixture (Worker removed) | 30/30 mandatory PASS, NW1 `NO-WORKER-CTOR` | same | **ACCEPTED (exit 0)** |

Conclusions: (a) the final gate cannot return ACCEPTED while the nested-Worker defect is reproducible; (b) it can return ACCEPTED when the realm-creation route is closed (so NW1 is neither vacuous nor impossible to pass); (c) V1 to V24, TC1 results are unchanged. Recovery probes on the fixture (prototype-chain lookup, `Function('return Worker')`, dynamic `import`, `importScripts`, `fetch` of a data URL) found no way to recover a Worker constructor in either browser.

**What is and is not enforceable.** Removing `Worker`/`SharedWorker` from the Pyodide worker scope closes the nested-realm route that was demonstrated, and keeps the direct allocation guards authoritative. It does not make the Python import guard a boundary (P2A-093): after a bypass the JS bridge remains reachable, and plain JS heap growth is still only bounded by the run timeout and per-run destruction. An absolute browser-process memory cap is not enforceable by this architecture and is not required. Describe the correction as **defence in depth**, not a hard boundary.

## 4. Dispositions requested in the assignment

* **REC1 / REC2** (non-mandatory FAIL in every run): **obsolete expectation, not a defect.** They assert that plain programs must not recycle the worker, but the architecture recycles unconditionally on purpose (P2A-033). Logged as P2A-100: re-title as performance observations.
* **BRG2** (non-mandatory FAIL): **genuine indicator** of P2A-093 (guard bypassable); stays until P2A-093 is closed.
* **V4-LEGACY** INCONCLUSIVE: legacy architecture-dependent case kept for history; informational.
* **P2A-096:** closed (harness transport artifact, already closed in the register). **P2A-071:** recommend closure (three browsers; permission denial directly verified in Chromium only).
* Infrastructure errors versus defects: this round had 1 harness error (my `run_js` draft) and 0 environment failures; the WebKit boot flake (P2A-098) did not recur.

## 5. Educational and performance (no new Gemini corrections to review)

* No educational content has changed since `ea7fd2f1`; verdicts and numerators in `PHASE_A_FINAL_ACCEPTANCE_AUDIT_ea7fd2f1_2026-12-08.md` stand (D3 6/9, D10 6/9, D14 0/9; accuracy dimensions 9/9 = 100%). The complete learner-facing package for the second rater remains `docs/audit/2026-12-05/ART_STUDIO_EDUCATIONAL_PACKAGE_ea7fd2f1_SECOND_RATER.md` (package v1.2, candidate `ea7fd2f1`, on `origin/audit/phaseA-final-reassessment` at `4baa5a9f`). It stays current until Gemini changes content; then it must be regenerated. No teacher, learner or cultural-expert validation is claimed.
* Performance figures are unchanged (Art Studio `selectProject` p95 64 ms at 4x simulated CPU throttle vs the 50 ms objective, simulated not physical-device; Python runs 2.5 to 6 s per run because of unconditional recycling, higher under two parallel browsers; WebKit drift P2A-094 open). No budget change proposed here; no corrected performance code exists to review.

## 6. Six verdicts (unchanged unless stated)

| Verdict | Status |
|---|---|
| Technical accuracy | ACCEPTED (100%) |
| Educational quality | NOT ACCEPTED (D3, D10, D14) |
| Curriculum alignment | NOT ACCEPTED (P2A-075/076 over-claims, per earlier audit) |
| Security | **NOT ACCEPTED**: P2A-097 High and P2A-093 open; regression gate ready (NW1) |
| Performance | NOT ACCEPTED pending Gemini (Art Studio p95, Python distribution, P2A-094) |
| Production readiness | NOT READY |

## 7. Next required actions

1. **Gemini (GEMINI_BUILD/JOINT_REVIEW):** close P2A-093 and remove `Worker`/`SharedWorker` (and other realm-creating constructors) before learner code; integrate harness v3 (`9e30e5dd`) and the manifest; deliver one candidate SHA. Closure: NW1 PASS plus 30/30 mandatory in Chromium and WebKit, the five CI jobs actually executing (a cancelled or skipped job is not a pass).
2. **Claude:** on that SHA, run Firefox and WebKit/Chromium probes (import hardening, bridge reference protection, result authenticity, parent/origin isolation, network/storage, cancellation/queue, fresh contexts, recovery, legitimate Python and library use), repeat the vulnerable-fixture controls, then educational and performance re-verification.
3. **Owner/coordinator:** dispatch `foundation-verification.yml` for the new SHA (GitHub reported 0 runs for `ea7fd2f1`; I cannot dispatch it from this machine).
