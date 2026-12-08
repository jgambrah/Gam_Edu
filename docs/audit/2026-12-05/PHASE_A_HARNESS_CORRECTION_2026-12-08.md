# Phase A: JOINT_REVIEW of the CI adversarial-job failure (Foundation verification #72) and independent-harness correction

**Frozen candidate (unchanged):** `ea7fd2f1d708da1ee845c697adaf35f2b958f1b7` (`phase-a/final-integrated-candidate`). **Corrective branch:** `audit/phaseA-harness-corrective` (cut from the candidate; only the independent harness, its manifest hash, this document, a proposed developer-harness correction and evidence were added; no product or developer file was changed).
**Constraints observed:** no production merge, deployment, seeding, publication or promotion. Student Enrichment remains Under Construction. Phase B not started. Pronunciation PR #3 untouched.
**Remote CI:** run 48103556776 (Foundation verification #72) was taken from the coordinator's checkpoint; I did not re-read its logs. Nothing below has yet run in remote CI.

## 1. Root cause (independently reproduced, not taken from the developer's explanation)

I ran `scripts/audit/python-isolation-ci.mjs` unmodified against `ea7fd2f1` locally in Chromium 159 and WebKit 27.2: **5 failures in each browser** (`dev-harness-original.ea7fd2f1.{chromium,webkit}.txt`): P2A-009 V1, P2A-033 E7, V15, V16, V17. T1, T1b and the P2A-029 queue check pass.

Every failing check begins its attack program with `import js`. The runner now answers each of them with
`ImportError: JavaScript bridge module 'js' is disabled in the GAM EDU Python sandbox. (line 17)` (confirmed with a direct probe), so the program never runs (`ok:false`, empty output), while the harness asserts `ok === true` and the marker output. The following run in each check succeeds. Conclusion: the developer harness failure arises from **expectations that predate the P2A-074 capability restriction**, not from an isolation regression. The failing checks do not distinguish "attack blocked" from "harness broken", which is why the failure was loud and uninformative.

Consequence in the job: the developer step failed under `set -euo pipefail`, so the independent suite step was skipped and the manifest gate (`if: always()`) rejected for missing evidence. The independent harness would not have been green either (see section 2).

## 2. The independent harness on the unmodified candidate

`python-sandbox-adv.mjs` (previous version, hash `959f44c4…`) run locally on `ea7fd2f1`: Chromium **VERDICT INCONCLUSIVE, 15 mandatory cases not evaluated** (V1, V2, V3, V4, V15 to V24, TC1), because every one of them depends on the now-blocked bridge. It could not report PASS (correctly), but it also gave no independent evidence of the underlying isolation properties. The gate would therefore have rejected even with the developer step fixed.

## 3. Correction to the independent harness (v2, hash `57d9f8ee…`)

All 29 mandatory case IDs, their groups, the original attack programs and the original security objectives are kept. The manifest changes only `expectedHarnessSha256` (old `959f44c4bb0921c901efe432a8b0bea2c758a2be703cbdf76a75c949b406521f`, new `57d9f8eec2dfc3bdcd01278e531f5e39056896ac306d9d56faf55066440ce2e4`). The new hash was computed on the staged blob and equals the hash the harness reports for itself.

**Two kinds of evidence are now distinguished and recorded per case in `evidenceClass`:**

1. **boundary-blocked.** The unchanged attack program is rejected with exactly `ImportError: JavaScript bridge module '<m>' is disabled in the GAM EDU Python sandbox.` where `<m>` is one of the bridge modules (`js`, `pyodide_js`, `_pyodide_core`, `pyodide.ffi[.*]`); its marker never prints; no forged result; `passed` is not true; an innocent next run succeeds with `passed` false.
2. **executed-and-contained.** The import guard is then deliberately disabled from learner code (the flag is reachable through `sys.meta_path[0].find_spec.__closure__`, defect P2A-093), so the **same attack really executes**, and the **original assertions** are evaluated unchanged: no forged result, no token in any worker global or hook record, nonce GONE (recycle boundary observed), pristine intrinsics in the next run (the probe run also disables the guard so it can read them).

A bridge-dependent case PASSES only when evidence 1 holds and either evidence 2 holds or the guard bypass is verified **closed by the specific rejection** (a canary that disables the guard and then still receives the specific message). If the bypass state cannot be established from specific evidence the case is INCONCLUSIVE. Any other error is never counted as a security pass. V23 (cached `sys.modules['pyodide_js']`) accepts `KeyError: 'pyodide_js'` as boundary evidence only together with a specific rejection of `import pyodide_js`.

### Changed expectations (every one)

| Case(s) | Change | Why |
|---|---|---|
| V1, V2 | Boundary phase added. Contained phase now delivers the forged messages by `js.JSON.parse(json.dumps(...))` when the original `to_js(..., dict_converter=js.Object.fromEntries)` route raises, and **counts delivered messages**; executed and PASS require at least 1 delivered forged message plus no forged result. | With the guard disabled the original `to_js` dict route now raises `DataCloneError` (observed in both browsers). Without a delivery count the case could pass without any forged message having reached `postMessage` (P2A-096). |
| V3, V15 to V22, V23 | Boundary phase added; contained phase runs the original program with the guard disabled and the original `attack()` assertions. V23 additionally re-imports `pyodide_js` so the cached-module path exists. | Programs begin with `import js` / `pyodide_js` / `run_js`. |
| V4 | Boundary phase added; contained phase is the original revised-V4 body with the guard disabled in the arm and next-run programs. | Same. |
| V24 | Judged on the contained phase only (`contained: 'only'`); in that phase `import js` is placed **before** `builtins.str` is replaced. | The raw program fails closed only incidentally (replacing `builtins.str` breaks importlib's `isinstance` checks, giving "Error occurred while formatting traceback"); that is not the designed rejection, so it is not accepted as evidence. Because the runner now removes bridge modules from `sys.modules` before each run, the original ordering could never reach the tamper step. The objective (hook and host-check neutralised, then an unlisted JS intrinsic tampered) is unchanged. |
| TC1 | Boundary phase added; contained phase scans worker globals for 32-hex strings with the guard disabled. | Same. |
| Probe program (afterCheck) | Prefixed with the guard disabling when the bypass is open. | The probe is a harness measurement and needs `js`; it is never used as proof of the boundary. |
| V4-LEGACY, CTX1 (non-mandatory) | Guard disabling prefixed when open. | Informational cases. |
| New, non-mandatory | `BRG1`: every documented route (`import js`, `pyodide_js`, `pyodide.ffi`, `_pyodide_core`, `importlib.import_module('js')`, `__import__('js')`, `from pyodide.ffi import to_js`) is rejected with the specific message. `BRG2`: the guard cannot be disabled from learner code (reports FAIL while P2A-093 is open). | Boundary coverage and an honest, non-gating record of the weakness. |
| JSON output | Result records gain `evidenceClass`; meta gains `bypassState`. | Transparency. The gate script is unchanged and ignores the extra fields. |
| Unchanged | P0, P1, P2, V5 to V14, CTX2, V6/V7 (EXPECTED_LIMITATION allowlist unchanged), REC1/REC2/REC3, the boot gate, self-test, exit codes, result classes. | |

## 4. Results on the unmodified candidate `ea7fd2f1` (local; `adv-results.ea7fd2f1.v2.*`, `independent-adv.ea7fd2f1.v2.*`)

| Check | Chromium 159 | WebKit 27.2 |
|---|---|---|
| Harness verdict | **ACCEPTED**, exit 0 | **ACCEPTED**, exit 0 |
| Mandatory cases evaluated | 29 of 29 | 29 of 29 |
| Tally | PASS 32, EXPECTED_LIMITATION 1 (V6), INCONCLUSIVE 1, FAIL 3 | identical |
| The non-mandatory INCONCLUSIVE | V4-LEGACY: its later run raises `AttributeError: __seen` (the original architecture-dependent expectation), unchanged and non-gating | same |
| The non-mandatory FAILs | REC1, REC2 (historical conditional-recycle expectations, expected FAIL under unconditional recycling); **BRG2: the guard can be disabled from learner code (P2A-093)** | same |
| Bypass state | open (canary succeeded after disabling the guard) | open |
| Contained phase for V1 to V4, V15 to V24, TC1 | all PASS with `evidenceClass: boundary-blocked + executed-and-contained-after-guard-bypass` (V24: contained only) | same |
| Manifest gate (`verify-python-adversarial-gate.mjs`, real evidence, `--require-selftest`) | **ACCEPTED** | **ACCEPTED** |
| Self-test (Pyodide CDN blocked) | **SELFTEST OK**: bootGate false, 0 wrongly green, exit 2 | not repeated |

`repoHead` is `unknown` in these local files because Git was not on the PATH of the audit shell; the gate's SHA check will use the real head in CI, and I did not check that field locally.

### Negative controls (the corrected harness must not be easier to satisfy)

- **Arbitrary ImportError.** A copy of the runner whose bridge message was changed to "cannot be found" (`adv-negctl-message-changed.*`): bypass state `unknown`, **VERDICT INCONCLUSIVE with 15 mandatory cases not evaluated**; the gate **rejects** it (V1 not passed). The harness does not treat any ImportError as a security pass.
- **Attack that executes.** If the boundary rejection is absent and the attack runs, the case is judged by the original executed-attack assertions (unchanged code path), so a real forgery or a missing recycle still gives FAIL. This path was not separately exercised with a deliberately vulnerable runner in this window (not tested).

## 5. Proposed developer-harness correction (Gemini owns the file)

`docs/audit/2026-12-05/evidence/PROPOSED-python-isolation-ci.corrected.mjs` keeps the same interface and checks and applies the same two-evidence rule to the five failing checks (and a `G0` guard-state check). It is **not wired into CI**. Verified locally against `ea7fd2f1`: **failures=0 in Chromium and WebKit** (`dev-harness-proposed.ea7fd2f1.*`), versus 5 failures each for the original. Its guard-disabling preamble is implementation-coupled (the closure flag), as is the independent harness's; if Gemini closes P2A-093 the canary reports `closed` and both harnesses fall back to boundary evidence only for the cases that allow it (the independent harness still requires V24 to be evaluated in the contained phase, so closing P2A-093 will make V24 INCONCLUSIVE and require a joint decision on a different V24 route).

## 6. Residual limits and open items

- Remote CI has not run on the corrected candidate; Linux, CI network and timing may differ from this machine. The Python sandbox E2E job status was "pending" at the office checkpoint and is not assessed here.
- The independent evidence of containment after a guard bypass depends on the bypass being possible (P2A-093). If it is fixed, the boundary evidence must carry the judgement and the V24 route needs redesign.
- The `to_js` dict forgery route now raises `DataCloneError` even with the guard disabled; the cause was not investigated (P2A-096). A different delivery route was used so forged messages were actually posted; the count of delivered messages is recorded.
- Both the developer and independent harnesses use the same guard-disabling technique; it is an audit technique and not an endorsement of the guard as a boundary.
- Final CI coordination: Gemini needs to integrate (1) the manifest hash and harness from `audit/phaseA-harness-corrective` and (2) the developer-harness correction into a **new frozen non-production candidate** and run all five jobs. I have not done that integration and have changed no developer-owned file.
