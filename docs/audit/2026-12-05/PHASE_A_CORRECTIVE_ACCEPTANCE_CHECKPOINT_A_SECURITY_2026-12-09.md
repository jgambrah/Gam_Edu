# Phase A Corrective Iteration 2 — Checkpoint A: Security Architecture and Harness Reconciliation

Auditor: Claude (Independent Auditor / Corrective Engineer). Date: 2026-12-09.
Candidate: `phase-a/corrective-iteration-2` @ `b7a496b2d0dbb9bb057c96f08156f20845b4780c` (frozen original `ea7fd2f1…` preserved).
Harness: v3.1, 30 mandatory cases, SHA-256 `1105da416c8a29416fec49c24e377085fe0c2a3d19dd0e4416c0a8650e051952` (LF blob), committed on `audit/phaseA-integration-preview-p2a097` @ `730641b8`.
Evidence: `docs/audit/2026-12-05/evidence/p2a093-097-candidate-b7a496b2/`.
Browsers: Chromium 159 and WebKit 27.2 executed. **Firefox: NOT EXECUTED (UNVERIFIED)** — not installed on the audit machine; installing it needs a download the owner has not authorised in this session. Not a pass.

## 1. Headline

| Item | Result |
|---|---|
| Harness 3.1 on candidate, Chromium and WebKit | 30/30 mandatory evaluated; tally PASS 33, INCONCLUSIVE 1 (V4-LEGACY, informational), EXPECTED_LIMITATION 1, FAIL 3 (REC1, REC2, BRG2 — all informational) |
| Manifest gate on candidate (exact SHA, harness hash, browser identity) | ACCEPTED |
| Negative control: frozen `ea7fd2f1` runner with harness 3.1 | NW1 FAIL (nested Worker really created) in Chromium and WebKit; gate REJECTS |
| P2A-097 (nested realm) | **Mitigated** — `Worker`, `SharedWorker`, `ServiceWorker`, `BroadcastChannel` are non-writable/non-configurable `undefined` after the guard bypass; `importScripts` throws; `Function('return typeof Worker')()` is `undefined` |
| P2A-093 (import guard not disableable) | **NOT CLOSED** — new bypass G5 (below) |
| New regression | Top-level `await` in learner code no longer supported (P2A-101) |

## 2. P2A-093 — still bypassable (G5), Medium

Probe G5 (`cand-probes.*.json`, both browsers): the learner reads `type(sys.meta_path[0]).find_spec.__closure__`, rebinds the captured `_is_bridge_mod`/host-check cell to `lambda *a, **k: False`, and `import js` then succeeds. G2–G4, G9 (meta_path clear/pop, class replace, importlib reload) are blocked; V24 str-override is blocked. The JS-owned state fix removed the earlier list-flag route, but closure cells of the blocker's methods remain writable.

Containment after the bypass (all measured, Chromium and WebKit): 260 MiB direct allocation refused; 260 MiB `WebAssembly.Memory` refused (256 MiB aggregate cap); `XMLHttpRequest` to an external host → NetworkError; `indexedDB.open` → SecurityError; `localStorage`/`caches` undefined; `origin` is `null`; `parent/top/document` undefined; nested Worker impossible; legitimate recovery run after each attack OK. Result forgery (R4): 60 forged `postMessage` calls were emitted but the genuine output was preserved, consistent with V1 (forgery contained by id/nonce handling). Severity: Medium (defence-in-depth layer defeated, second layer holds in every measured case). This is defence in depth, not an absolute guarantee; residual limits: engine-specific wasm accounting, unknown Pyodide/CPython internals reachable through `_pyodide_core` (no eval found), Firefox unmeasured.

**Required correction (Gemini, `GEMINI_BUILD`/`JOINT_REVIEW`)**: make the blocker state unreachable from Python (no Python function closures holding the check; implement the meta-path check natively in JS or freeze closure cells by using a C-implemented callable), then add G5 as an acceptance test. **Acceptance**: BRG2 PASS in Chromium, WebKit and Firefox with harness ≥3.1.

## 3. Harness reconciliation

- 30-case harness integrated (NW1 + manifest); `UNBLOCK` extended with the closure-cell technique; NW1 is now a synchronous bounded capability probe (candidate drops top-level `await`, so the earlier async probe was INCONCLUSIVE — fail-closed, correct).
- V24: PASS with evidence class "executed-and-contained-after-guard-bypass (boundary rejection incidental)". The incidental TypeError ("Error occurred while formatting traceback") is not the designed message; accepted because the contained phase proves the JS-level control.
- BRG2: genuine FAIL (informational) — see §2. Disposition: finding stands, not a harness defect.
- REC1/REC2: obsolete expectation (informational, P2A-100), unchanged.
- P2A-099: harness/manifest/gate carry `eol=lf` in the candidate `.gitattributes`; LF blob hash verified equal to the manifest on the audit branch.
- Gate evaluates every mandatory case, rejects missing/inconclusive evidence, binds the SHA, validates harness hash and browser identity, preserves IDs (30/30). A Firefox report is required by the manifest for CI; it is absent here.

## 4. Legitimate-use regressions (Chromium and WebKit)

NumPy OK; Matplotlib OK; `pygame`/`pygal` lazy shims OK; educational helpers (`pizza`, `car`) OK; file I/O, exceptions, `sys.exit` OK; recovery after every attack OK. **Regression**: top-level `await` → `SyntaxError: 'await' outside function` (frozen baseline accepted it). `asyncio.run()` failed identically on both (pre-existing). No lesson/mission data in `python-academy-data.ts` / `python-ch8-missions.ts` uses `await`, so lesson impact is none found; behaviour change must be disclosed (P2A-101, Low).

## 5. Dispositions (security/harness)

| ID | Disposition |
|---|---|
| P2A-071 | Not re-tested here (educational/UX); see Checkpoint B |
| P2A-093 | OPEN — Medium; G5 reproducible in 2 browsers |
| P2A-094 | Deferred to Checkpoint B (curriculum) / C |
| P2A-095, 096 | Deferred to Checkpoints B/C |
| P2A-097 | MITIGATED (Chromium, WebKit); Firefox UNVERIFIED |
| P2A-098 | Gate verified accepting candidate; CI run still required |
| P2A-099 | VERIFIED on audit branch (LF blob hash match) |
| P2A-100 | Unchanged (informational) |
| P2A-101 (new, Low) | Top-level `await` dropped |
| BRG2 | Genuine FAIL; maps to P2A-093 |

No new High or Critical found.
