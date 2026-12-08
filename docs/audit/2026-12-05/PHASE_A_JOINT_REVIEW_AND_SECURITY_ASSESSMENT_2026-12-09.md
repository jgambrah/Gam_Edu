# Phase A joint review: Gemini's developer-harness fix, P2A-093 impact, negative controls, P2A-096, cross-browser evidence, integration

**Frozen candidate (preserved):** `ea7fd2f1d708da1ee845c697adaf35f2b958f1b7`. **Gemini correction reviewed:** `fix/p2a074-dev-isolation-harness` at exactly `2e9046640a3fac82d27f9e7e91e6a94b2829a8c9` (one file: `scripts/audit/python-isolation-ci.mjs`). **Integration preview (non-production, local audit branch `audit/phaseA-integration-preview`, commit `7bd1184e`):** `2e904664` + my independent harness v2 and manifest hash from `c628c875`.
**Author:** Claude (Independent Auditor). **Constraints observed:** no merge to `fixed-version`, deployment, seeding, publication, promotion or Phase B; Pronunciation PR #3 untouched; Student Enrichment remains Under Construction. No vulnerable implementation was committed or deployed (disposable fixtures only; deleted).
**Infrastructure:** Windows 11 audit workstation; Chromium 159.0.8154.6, WebKit 27.2, Firefox 159.0 (installed in this session with the permission given, `npx playwright install firefox`). Pyodide is loaded from the real CDN in all runs reported here.

## 0. New High finding (reported immediately): P2A-097 nested-Worker memory bypass

When learner code has disabled the Python import guard (P2A-093), it can create a **nested Worker**. A nested worker is a fresh JavaScript realm with none of the runner's JS-level allocation guards, and the 256 MiB WebAssembly clamp applies only to the Pyodide worker. Observed in Chromium, WebKit and Firefox on the integration preview:

| Probe | Result (all three browsers) |
|---|---|
| Direct `Uint8Array` 260 MiB in the Pyodide worker (guard disabled) | refused: "JavaScript buffer allocation exceeds the sandbox memory limit" |
| Nested worker allocates a 260 MiB `Uint8Array` | **allocated** (272,629,760 bytes) |
| Nested worker allocates a 260 MiB `WebAssembly.Memory` | **allocated** |
| Two nested workers each holding and touching 260 MiB, kept alive across the run (520 MiB total) | browser working set peaked **+598 MiB (Chromium), +561 MiB (WebKit), +557 MiB (Firefox)** over baseline; the run returned normally |
| After the run returned and on the next run | working set fell back to +49 to +123 MiB over baseline: the host's per-run sandbox destruction terminated the nested workers; the next run succeeded |

Bounds: two workers, 260 MiB each, 520 MiB total (inside the 640 MiB per-run bound used throughout the audit); I did not test more workers, so I make no claim about a ceiling, only that the existing limits do not apply. Impact: a learner can exhaust their own device's memory during a run; the observed recovery is that the sandbox is destroyed when the run ends or times out. No evidence of cross-user effect. Severity **High** because it defeats the memory-restriction objective of P2A-074 whenever P2A-093 is open; Without the guard bypass I found no way to construct a Worker (it needs `js`, `pyodide.ffi` or `run_js`, all behind the guard).
Recommended correction (Gemini, JOINT_REVIEW): close P2A-093 properly and, independently, remove `Worker`, `SharedWorker` and equivalent constructors from the Pyodide worker scope before learner code runs (their only legitimate user is the runner's own boot).

## 1. Gemini's exact correction (`2e904664`): independent review and execution

Predicate (`isExpectedBridgeRejection`): requires `ok === false`, not timed out, `passed !== true`, an error string that contains `ImportError` **and** the exact text `JavaScript bridge module '<name>' is disabled in the GAM EDU Python sandbox.` for the module name passed (`'js'` in every use). It is stricter than "any failure": an unrelated ImportError, a timeout, or a result with `passed: true` would fail. Weaker points I note, none a defect: it uses substring matching rather than anchoring; the module name is fixed per call (so `pyodide_js`, `pyodide.ffi` and `_pyodide_core` routes are covered only by the independent harness `BRG1`).
Checks: V1, E7, V15, V16, V17 each assert (a) exact rejection, (b) marker absent (`FORGED`/`real_output` for V1, `e7_done`, `v15_ok`, `v16_ok`, `v17_ok`), (c) an innocent next run with exact expected output (`after_*`). A new pure-Python isolation check mutates `builtins.len` and writes `/tmp/p2a033_leak.txt`, then requires `clean:3:False` in the next run (valid: it fails if the worker is not recycled). The P2A-029 concurrent-queue check is unchanged.
**Coverage consequence:** the developer suite no longer exercises any attack that really executes, so it proves boundary rejection and recycling only; containment after a guard bypass is carried by the independent harness. That is acceptable only while the independent gate stays in the pipeline.

Executed on the exact SHA (worktree at `2e904664`): **Chromium 159: failures=0; WebKit 27.2: failures=0; Firefox 159 (copy of the script with Firefox allowed as the browser argument, no other change): failures=0** (`gemini-dev-harness.2e904664.{chromium,webkit,firefox}.txt`). Verdict: **P2A-095 verified for the developer harness.**

## 2. P2A-093: independent security assessment (guard disabled from learner code)

Method: with the guard disabled by the closure technique, each probe class below was run bounded, in Chromium, WebKit and Firefox on the integration preview (`p2a093-impact.<browser>.json`; attacker origin `http://attacker.test` served by the harness so any egress would be recorded as a request).

| Class | What the evidence shows | Verdict |
|---|---|---|
| Bypass of the Python-level import restriction | **Yes, in all three browsers.** `sys.meta_path[0].find_spec.__closure__` holds the block flag; clearing it makes `import js` succeed. Enforcement is therefore not a security boundary. | Confirmed (P2A-093) |
| Access to the JavaScript bridge | **Yes**, once the guard is disabled: `js.eval`, globals, `Worker`, `importScripts` reachable. | Confirmed consequence |
| Bypass of memory restrictions | Direct allocation in the Pyodide worker: refused by the JS-level guards. **Nested worker: allocated (P2A-097).** Earlier E-series probes (resizable buffers, aggregate WebAssembly memories, etc.) remain refused. | **Partially confirmed: High (P2A-097)** |
| Forged results or messages | Forged `result`/`ready`/`started`/`crashed`/`failed` messages (59 + 5 types, zero tokens), delivered by `JSON.parse` transport: **0 reached the parent window and no forged result was returned** in all three browsers. The learner cannot reach the private port or session token (0 hits scanning worker globals for 32-hex strings or `MessagePort`). The relay does not attach `w.onmessage`. | Not possible in the secure candidate |
| Browser capability access | In the worker: `geolocation`, `mediaDevices`, `usb`, `hid`, `bluetooth`, `serial`, `clipboard`, `serviceWorker` undefined. `Notification` exists but permission is `denied`; `indexedDB.open` raises `SecurityError` (opaque origin); `localStorage`, `caches`, `SharedArrayBuffer` undefined. | No capability access found |
| Parent or network boundary | `fetch`, synchronous `XHR`, `WebSocket`, `importScripts` to `http://attacker.test` and a `fetch` to the parent origin with credentials all **failed in every browser; 0 requests reached the attacker route**. `parent`, `top`, `opener`, `document` are undefined in the worker; origin is `null`. (WebKit `fetch` calls hang until the run timeout rather than failing quickly: contained.) | No violation found |
| Actual sandbox escape | **None observed.** The opaque-origin iframe, the CSP, the private message channel and per-run destruction held. The proven impact of P2A-093 is loss of the Python-level restriction and, through P2A-097, loss of the memory restriction. | Not established; not claimed |

**Assessment.** P2A-093 stays a **security acceptance blocker** (the import guard is not an enforceable boundary) but is not equivalent to a sandbox escape; the concrete harm today is P2A-097. Fix route for Gemini: make the guard non-introspectable and non-writable from Python (for example keep the flag in JavaScript and expose only a native function; remove `find_spec` closure access), and remove `Worker`/`SharedWorker` in the worker scope. **If Gemini closes the bypass:** the independent harness already handles `closed` (boundary evidence with a specific rejection, no production-accessible bypass needed) except **V24**, which is judged on the contained phase only and would become INCONCLUSIVE. Proposed V24 replacement for that case: run the program with the bridge modules **pre-imported by a harness-only test hook compiled into a disposable copy of the runner** (never production) so the hook-neutralisation objective is still exercised; I will implement it when the fix exists to test against. All 29 mandatory IDs stay in the manifest.

## 3. Negative controls: the harness and gate reject deliberately vulnerable implementations

Disposable fixtures, created as untracked copies of `python-runner.ts` in an audit worktree, run, and deleted; none committed. Harness v2 (hash `97ff8d0a…` here because the Windows checkout converted line endings; see P2A-099), Chromium:

| Fixture (one mutation each) | Harness verdict | Mandatory failures | Gate exit status |
|---|---|---|---|
| **A: forged result accepted**: relay forwards unprivileged worker messages; host drops session-token and run-token checks | **REJECTED (exit 1)** | V1 FAIL (the run returned `output: FORGED, passed: true`); V2 INCONCLUSIVE | **1** (rejected) |
| **B: no recycle after a run** (tampered builtins, intrinsics and nonce persist) | **REJECTED (exit 1)** | V3, V4, CTX2 FAIL (`abs-next 777`, nonce survived, `post` intrinsic not pristine); 11 further cases INCONCLUSIVE because the fixture breaks the host's cleanup | **1** |
| **C: session token exposed to worker globals** | **REJECTED (exit 1)** | TC1 FAIL (a 32-hex token reachable) | **1** |
| **Secure candidate** (same harness, WebKit re-run for the gate pair) | **ACCEPTED (exit 0)** | none | **0** |

Gate invocation: `verify-python-adversarial-gate.mjs --require-selftest` with the fixture's Chromium JSON and the secure WebKit JSON; the gate named each failing mandatory case. The generic-ImportError control from the previous window (INCONCLUSIVE for 15 cases, gate rejected) is retained. Fixture A also doubles as the **positive control for the replacement transport** (section 4): the JSON.parse-delivered forged message was accepted when the vulnerability existed.

## 4. P2A-096: DataCloneError

Cause established. In the current runner, `from pyodide.ffi import to_js` **after the guard has been disabled** returns a different `pyodide.ffi` module: the runner stashes `js`, `pyodide_js`, `_pyodide_core` and `pyodide.ffi` from `sys.modules` before each run (P2A-074), so the re-import creates a module whose `to_js` has `__module__ == 'pyodide.ffi'` and **returns the Python object unchanged** (`to_js([1, 2])` returns a `list`; `to_js({...})` becomes a PyProxy), and `postMessage` of a PyProxy throws `DataCloneError`. In the pre-P2A-074 runner the module is the original (`__module__ == '_pyodide_core'`, same object as the package attribute) and `to_js` returns a real JavaScript object. Direct evidence: `p096*.mjs` runs (current versus `96a185cd`), including `same module object as the package attribute: False` versus `True`.
Classification: an **obsolete test transport mechanism** in the guard-disabled path; not an application compatibility problem. Legitimate use is unaffected: `to_js` via the attribute route still returns a `JsProxy`, and NumPy and Matplotlib (image returned) ran correctly on the current runner. A learner or library that does `from pyodide.ffi import to_js` is blocked by design.
The replacement transport (`js.postMessage(js.JSON.parse(json.dumps(msg)))`) is not assumed to deliver: (i) the harness counts successful `postMessage` calls and requires at least one; (ii) fixture A shows the same transport produces an **accepted forged result** (`output: FORGED, passed: true`) when the host is vulnerable, so delivery to the host is real. **P2A-096: explained; closed as a harness-transport artifact.**

## 5. Cross-browser evidence (infrastructure reported separately)

| Item | Chromium | WebKit | Firefox |
|---|---|---|---|
| Independent harness v2 on the integration preview | ACCEPTED | ACCEPTED on re-run (first run INCONCLUSIVE; see below) | ACCEPTED (PASS 32, EXPECTED_LIMITATION 1 (V6), non-mandatory INCONCLUSIVE 1 (V4-LEGACY) and FAIL 3 (REC1, REC2, BRG2)) |
| Developer harness (Gemini `2e904664`) | 0 failures | 0 failures | 0 failures |
| P2A-071 fullscreen and permissions (`fullscreen-final.mjs`, exact policy strings from the candidate; `SCRATCH_EMBED_ALLOW` begins with `fullscreen`) | `fullscreenEnabled` true; permissions policy: fullscreen allowed, camera, microphone, MIDI, geolocation, payment, USB denied; top navigation blocked; user-gesture fullscreen **entered** | `fullscreenEnabled` true; top navigation blocked; fullscreen **entered**; permissions-policy API unsupported (denials not verifiable) | `fullscreenEnabled` true; top navigation blocked; fullscreen **entered**; permissions-policy API unsupported (denials not verifiable) |
| P2A-093 impact probes | as section 2 | as section 2 | as section 2 |

**P2A-071 verified in all three browsers for fullscreen and navigation blocking; the camera, microphone, MIDI, geolocation, payment and USB denials were directly verified in Chromium only** (Firefox and WebKit do not expose the permissions-policy API; I did not test device prompts there).
**Infrastructure, not application:** the first WebKit harness run reported "Python failed to start" for V10 to V15 (a transient boot failure, no security conclusion); the harness correctly classified them INCONCLUSIVE and the whole run exited 2. The re-run was clean. This is recorded as P2A-098 (CI flake risk; do not weaken the gate). Local Firefox could not run before this session (binary absent); it is now installed.

## 6. Integration and evidence-to-SHA binding

Integration preview `7bd1184e` = `2e904664` + harness v2 + manifest hash. Manifest: `expectedHarnessSha256 = 57d9f8eec2dfc3bdcd01278e531f5e39056896ac306d9d56faf55066440ce2e4`; 29 mandatory case IDs unchanged; `requiredBrowsers` chromium and webkit; allowlist V6 and V7 unchanged. The hash equals the committed blob (verified by `git show` of the blob) and the harness reports it for itself when the working copy has LF endings. A Windows checkout with `core.autocrlf` converts the file and changes its on-disk hash (observed: `97ff8d0a…`); the gate then rejects. On Linux CI the checkout is the blob, so this matters only for local reproduction (P2A-099, add `eol=lf` for the harness and manifest).
Candidate: integration preview `7bd1184e862259bc0f97ddd4de524478bfd292a5` (branch `audit/phaseA-integration-preview`, non-production; Gemini `2e904664` + my harness v2 + verification-only wiring).

Command: `node scripts/audit/verify-python-adversarial-gate.mjs --dir=<final> --manifest=scripts/audit/python-adversarial-manifest.json --head=7bd1184e862259bc0f97ddd4de524478bfd292a5 --harness-sha256=57d9f8eec2dfc3bdcd01278e531f5e39056896ac306d9d56faf55066440ce2e4 --require-selftest=true`

```
chromium: browser="chromium 159.0.8154.6" bootGate=true mandatory=29/29 tally={"PASS":32,"INCONCLUSIVE":1,"EXPECTED_LIMITATION":1,"FAIL":3} repoHead=7bd1184e862259bc0f97ddd4de524478bfd292a5 harness=57d9f8eec2df
webkit: browser="webkit 27.2" bootGate=true mandatory=29/29 tally={"PASS":32,"INCONCLUSIVE":1,"EXPECTED_LIMITATION":1,"FAIL":3} repoHead=7bd1184e862259bc0f97ddd4de524478bfd292a5 harness=57d9f8eec2df
ADVERSARIAL CI GATE ACCEPTED (all manifest checks passed for all required browsers).   (exit 0)
```

The three FAIL entries are all NON-mandatory and informational, not hidden: `REC1` and `REC2` (worker recycling is a performance observation, see section 8) and `BRG2` (P2A-093, bypassState=open). `V4-LEGACY` is INCONCLUSIVE and `V6` is the allowlisted EXPECTED_LIMITATION. Firefox is verified by the separate probes (section 5), not by this gate, which requires chromium and webkit only. The harness hash matches the manifest. The 29 mandatory IDs match exactly. The repoHead in the evidence equals the candidate SHA.

Honest reading: the gate accepts because the 29 mandatory objectives hold on the integration preview. It does not mean the sandbox is free of findings: P2A-093 (bypassable guard) and P2A-097 (nested Worker memory bypass) are open and are not covered by any of the 29 objectives.

## 7. Recommendation: next frozen candidate

Not yet. Blockers before a new frozen candidate is worth five CI jobs: (1) P2A-097 and P2A-093 corrected by Gemini (with the V24 adaptation if the guard is closed); (2) P2A-084 and the other educational High/Medium findings are separate and do not block the CI run but block acceptance. When (1) lands: freeze `fix/p2a074-dev-isolation-harness` + the audit harness/manifest + the P2A-093/097 corrections as one candidate and run all five jobs; require CI evidence for that exact SHA.

## 8. Performance: measured failures versus missing evidence

Measured (Chromium 159, real jsdelivr CDN, CDP CPU throttle, integration preview `7bd1184e`, `perf4x.mjs`):

| Condition | 1x CPU | 4x CPU |
|---|---|---|
| Cold boot plus first run | 6868 ms (measured at the 4x script start) | n/a |
| Run with a standby worker ready (median of 6) | 40 ms (max 1757 ms, one outlier) | 31 ms (max 38 ms) |
| Back-to-back runs, no standby time (median of 5) | 2586 ms (max 6615 ms) | 3224 ms (max 3490 ms) |

Measured failures:
1. Art Studio `selectProject` p95 paint of 64 ms at 4x against the 50 ms objective (earlier run).
2. Back-to-back Python runs cost 2.5 to 3.2 s each because the host destroys the sandbox after every result (REC1: nonce never survives, 3 of 3). A learner pressing Run twice quickly waits for a reboot. This is by design for isolation, but it is above any interactive budget. It is the exact blocker for a "run feels instant" objective.
3. Importing even stdlib recycles the worker (REC2).

Missing evidence (not measured, so not claimed): Python at 4x on a real low-end device; hidden-tab and idle expiry of the standby sandbox in a real browser; standby bytes and memory cost; the "+0.0 kB core route" baseline; WebKit memory drift (P2A-094); real-device and school-network timing. The script's final file-write failed after printing results, so the numbers above come from the console output retained in `perf4x-console.txt`.

## 9. Verdicts (six separate)

| Dimension | Verdict | Basis |
|---|---|---|
| Technical accuracy | PASS for what was executed | 29 of 29 mandatory objectives, two browsers, plus Firefox probes. Programming and answer accuracy of the sampled lessons verified by execution in `edu-check`. Not a claim about unsampled content. |
| Educational quality | CONDITIONAL | See the educational consolidated report; no percentage is asserted beyond the evidence listed there. |
| Curriculum alignment | CONDITIONAL | Alignment verified only for the artifacts in the second-rater package; remainder needs ChatGPT's second rater. |
| Security | NOT ACCEPTED | P2A-097 High (nested Worker bypasses JS memory guards, three browsers). P2A-093 is a defence-in-depth loss, not an escape: no escape from the opaque origin was found. |
| Performance | NOT ACCEPTED | Measured failure in section 8 plus the listed missing evidence. |
| Production readiness | NOT READY | Blocked by security and performance. Student Enrichment remains Under Construction. No merge, deploy, seeding, publication or Phase B was done. |