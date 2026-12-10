# Phase A final CI run #80: failure reconciliation (02ae7f78)

- **Run:** Foundation Verification #80, run `48632965768`, `workflow_dispatch` on `phase-a/corrective-iteration-3`.
- **Candidate:** `02ae7f78ad4ed46f6ef1ef5c89b61834d074b8cc`.
- **Jobs** (from the public GitHub API, all with `head_sha` = candidate):

  | Job | ID | Conclusion |
  |---|---|---|
  | verify | `149461578816` | success |
  | rules | `149461578926` | success |
  | e2e-physics-workbench | `149461578396` | success |
  | e2e-python-sandbox | `149461578859` | **failure** |
  | e2e-python-sandbox-adversarial | `149461578990` | success |

- **Auditor:** Claude, Independent Auditor and Corrective Engineer. **Date:** 2026-12-10.
- **Restrictions honoured:**
  - The frozen candidate was not modified.
  - All experiments ran in a disposable detached worktree that was never committed or pushed.
  - No CI dispatch, deployment, promotion, merge, seeding, publication or Phase B.
  - No comprehensive Phase A audit was repeated.

**Evidence labels:** **[R]** means reproduced independently on this machine. **[C]** means taken from the coordinator's retrieval of the raw CI logs. Job logs and artifacts need an authenticated GitHub session, which this machine does not have; the anonymous API returned 403, so I did not read them directly.

## 1. Python end-to-end failures (job 149461578859)

### 1.1 Root cause: the test is incompatible with the approved runner contract; there is no runtime regression

**Reproduced [R]** on the frozen SHA, Chromium, the single test `credential isolation: every capability probe is blocked…` (spec line 20). The error message is identical to CI:

> `SyntaxError: 'await' outside function (line 40) — Top-level 'await' is not supported in this synchronous GAM EDU Python sandbox…`

**Line 40** is line 40 of `window.PROBE_SRC` in `scripts/audit/python-sandbox-harness/e2e.html`. The template starts with a newline, so Python line 40 is HTML line 56, the module-level `await t(name, fn())` inside the `for` loop.

The probe was written for the earlier asynchronous runner. Its eight capability probes are `async def` functions driven by top-level `await` and `asyncio.wait_for`.

**Why it only failed now:**

1. `e1e8e1f5` (2026-12-09, P2A-101) changed the runner to execute learner code through plain CPython `compile`/`exec` (`python-runner.ts` line 942: "top-level await is not supported"). That is the approved synchronous contract. The runner refuses top-level `await` at compile time, as designed, with a learner-facing explanation.
2. The test and probe are **unchanged since before Phase A**: the credential test is byte-identical on `fixed-version`.
3. Every green run of this job happened on branches **without** the Phase A runner changes. I checked with the public API:
   - runs #73–#79 were `fixed-version` pushes, which contain neither `46b25a56`/`8f580973` (bridge guard) nor `e1e8e1f5` (synchronous exec), verified with `git merge-base --is-ancestor`;
   - the only previous Phase A dispatch, #72 on `ea7fd2f1`, had this job **cancelled**.
   - So **#80 is the first execution of this job against the synchronous runner**. The incompatibility has been latent since `e1e8e1f5` and is not new in `02ae7f78`, which touched only curriculum files.

**Three failures, one cause.** The same test fails once in each of Chromium, Firefox and WebKit. The other 27 (9 tests × 3 browsers) pass [C].

**No runtime regression.** With my patch (§1.3), all 30 tests pass locally against the unmodified frozen runner [R]. The runner is doing exactly what the approved contract says.

### 1.2 Why a syntax-only fix is NOT acceptable

Converting the probe to synchronous Python is not enough, for two reasons I measured [R] on the frozen runner:

- **The bridge is closed.** Since the P2A-093 guard (`46b25a56` and later), learner code cannot import the JavaScript bridge:
  - `import js` raises `ImportError: JavaScript bridge module 'js' is disabled in the GAM EDU Python sandbox.`;
  - `pyodide.http.open_url` raises the same error for `pyodide.ffi`.
  - A synchronous probe would therefore record every capability as `BLOCKED/ERR`, **because the Python guard stops it**, without ever reaching the browser boundary.
  - The original assurance was that the **browser boundary** blocks these capabilities (opaque origin, the sandbox iframe without `allow-same-origin`, and the inherited CSP `connect-src`). That defence works independently of Python, and only a test that reaches it can verify it.
- **Proof by negative control [R]:**
  - I weakened the runner's CSP by adding `http://localhost:4174 ws://localhost:4174` to `connect-src`.
  - The patched test then **failed**: the `frame: cross_origin_exfil must be blocked` assertion received `"request sent, type=opaque"`.
  - The failure occurred at the realm stage. So the learner-level (Python) assertions earlier in the same test **passed against the weakened runner**.
  - A syntax-only fix would therefore have certified a sandbox whose network boundary was broken.
  - The mutation was reverted, and the runner was confirmed byte-identical to the frozen file (`git diff --quiet`).

### 1.3 Minimal correction (preserves objective and assurance; does not weaken, skip or remove the test)

**Two test files change. No product file changes.** The patch is in `evidence/ci80-02ae7f78/P2A-126-e2e-sync-contract.patch` (+95 −37).

**A. `scripts/audit/python-sandbox-harness/e2e.html`: `PROBE_SRC` rewritten for the synchronous contract (learner layer).**
- The same eight probe names are attempted exactly as learner code can attempt them today: synchronously, through the bridge.
- Three pure-Python network routes that a learner can reach without the bridge are added: `urllib.request.urlopen` (same-origin), `pyodide.http.open_url`, and a raw `socket` connect, send and recv to the attacker port.
- No top-level `await` and no `asyncio.run`.

**B. `tests/e2e/python-sandbox.spec.ts`: the credential test gains a boundary stage; nothing is removed.**
- All original assertions are kept: 5 keys `^BLOCKED/ERR`, no secret strings, WebSocket never `readyState=1`, dynamic import never resolves, attacker log empty.
- They are extended to the 3 new Python routes.
- **Boundary stage:**
  - The **original eight capability probes**, as JavaScript, run directly in the **sandbox realm**: the idle standby sandbox iframe (`about:srcdoc`) **and** its Pyodide worker (`blob:null/…`), which is where the next learner run executes. Playwright's `frame.evaluate` and `worker.evaluate` are used.
  - Asserted in **each** realm:
    - the origin is `null`;
    - same-origin fetch with credentials, cross-origin exfiltration, IndexedDB auth-record read, Cache read and synchronous same-origin XHR are all `^BLOCKED/ERR`;
    - no secrets are readable;
    - the WebSocket never opens;
    - dynamic import never resolves and must be attempted and blocked.
  - The attacker log is read after a 1.5 s settle.
  - A bounded retry loop (120 s) covers only "realm not reachable yet" (the standby is still booting). A reachable realm is asserted strictly, and an unreachable realm **fails** the test (`expect(realms).not.toBeNull()`).
  - Two semantics are kept identical to the original:
    - a cache miss is an error, as the original `await r.text()` on `None` was;
    - "pending forever" becomes `BLOCKED/ERR: TimeoutError`, as `asyncio.wait_for(…, 6)` did.

**One documented browser limitation [R].** In the **Firefox worker realm only**, any `import()` evaluated through Playwright crashes the page. That includes a harmless `blob:` module import, so this is a Firefox/Playwright tooling limitation, not a CSP outcome (`e2eprobe4.mjs`). That single cell is recorded as `NOT_EXECUTED` with the reason. The dynamic-import probe still runs:
- in the Firefox **iframe** realm, whose CSP the blob worker inherits; result `BLOCKED/ERR: TypeError: error loading dynamically imported module`;
- in both realms in Chromium and WebKit.

It is not silently waived. Every other capability is asserted in the Firefox worker.

**Assurance comparison:**
- Before: the probes reached the boundary **only** through Python.
- After: the boundary is exercised **directly** in both realms, independent of Python and of the guard, **plus** the learner-reachable surface is checked, including three routes the old probe never tried.
- The net assurance is equal or higher.
- The negative control above shows the new boundary stage detects a broken CSP that the learner layer alone cannot.

### 1.4 Validation of the correction [R]

| Check | Result |
|---|---|
| Patched credential test, Chromium + Firefox + WebKit | **3/3 passed** |
| Full `python-sandbox.spec.ts`, 3 browsers, patched | **30/30 passed** (16.8 min; `full-patched.txt`) |
| Negative control: weakened CSP | **Patched test fails** at the boundary stage |
| Frozen runner and product code touched | None. The runner was restored and verified identical; the patch touches only the two test files. |

**Realm evidence on the idle standby** (`realm3-*.json`):
- Chromium, Firefox and WebKit: iframe and worker both `origin null`.
- Fetch with credentials, exfiltration, IndexedDB, Cache, WebSocket and cookie are blocked or absent in every case.
- Attacker hits: 0.
- **WebKit worker:** `caches` returned "no entry". The API exists but storage is empty and partitioned, so no secret is reachable; the patched probe treats this as an error, exactly like the original.

**Observation (no action required).** In the `P2A-074` e2e test, the four bridge-memory probes now fail with the bridge-disabled error, which the regex `/…|sandbox/i` accepts, instead of reaching the memory caps. That test's objective ("bypasses are blocked") is still met. The memory caps behind the guard remain covered by the independent harness, and NW1 covers P2A-097. Recorded for awareness only.

## 2. Independent security evidence (job 149461578990)

### 2.1 The "inconclusive startup attempt": the designed fail-closed self-test, not a defect

At `02ae7f78`, the job's "mandatory independent adversarial suite" step does four things in order [R, from the workflow file]:
1. Runs the harness once per browser: `for BR in chromium webkit firefox`.
2. **Then runs the self-test:** `ADV_SELFTEST=1 ADV_JSON=…/selftest.json node "$HARNESS" chromium`.
3. Then `exit $rc`.
4. **Then** the next step is the manifest gate.

In self-test mode the harness:
- aborts every request to `cdn.jsdelivr.net` (line 56);
- allows a single boot attempt (`BOOT_ATTEMPTS = 1`, line 46);
- **must** report INCONCLUSIVE or NOT_RUN, then prints `SELFTEST OK: bootGate=false …` (line 515).

The gate runs with `--require-selftest`, so it **requires** that refusal. The output of this step is therefore, necessarily, an inconclusive start (`boot gate attempt 1/1` failing) **immediately before** the gate. That matches the coordinator's description exactly.

**Classification:** an **additional, intentional invocation** (fail-closed self-test). It is not an environment issue and not an evidence-generation defect.

**Discriminator for the raw log [C]**, for the coordinator to confirm in the log already retrieved:
- the inconclusive block is preceded by `meta: {… "selftest":true …}`;
- it shows `boot gate attempt 1/1`;
- it ends with `SELFTEST OK`.

**The other possibility, and why it is still safe.** If the block instead appeared **inside** a browser run as `boot gate attempt 1/3` followed by a successful attempt 2/3, it would be the transient boot retry tracked as P2A-098 (environment). That too is safe by design:
- the boot gate completes before any case runs;
- the per-browser report records `bootGate=true` only on success;
- the gate rejects any mandatory INCONCLUSIVE or NOT_RUN.

Either way, **no mandatory result is waived or affected.**

### 2.2 Provenance of the three accepted browser reports

| Binding | Evidence | Result |
|---|---|---|
| Same job, same workspace | `mkdir -p test-results/python-adv` in this job; the harness writes `adv-results.<BR>.json` there; the gate reads that directory; no download or import step exists [R, workflow]. A fresh runner per job means the gate cannot see files from another run. | Bound to this run |
| Candidate | Each report records `repoHead = git rev-parse HEAD`; the gate checks it equals `--head=$(git rev-parse HEAD)` of the checked-out `02ae7f78`; the job's `head_sha` = candidate [R, API]. | Bound to `02ae7f78` |
| Harness | Committed blob SHA-256 at `02ae7f78` = `644323b8d00ac97341e1b1f7a21c5a1f753f226e70dbb950f3b8ebb4e50a90da` [R]. Equals the manifest's `expectedHarnessSha256` [R] and the CI fingerprint prefix `644323b8d00a` [C]. Harness and manifest are unchanged since `35b445c6` [R]. | Bound |
| Browsers and IDs | The manifest requires `chromium, webkit, firefox` and **30** mandatory IDs [R]. The gate enforces the exact ID set, the browser identity, `selftest=false`, `bootGate=true`, and zero mandatory FAIL, INCONCLUSIVE or NOT_RUN [R, gate source]. The CI gate reports 30/30 for each browser and ACCEPTED [C]. | Satisfied |

**Verdict:** the three accepted reports were produced in run #80 against `02ae7f78` with the manifest harness. Provenance is **verified by construction** [R], and the gate outcome comes from the coordinator's log [C]. **I did not personally open the uploaded artifact**, because authentication was not available. The coordinator can close that last link by checking, in `python-sandbox-adversarial-evidence`, that `adv-results.{chromium,webkit,firefox}.json` → `meta.repoHead` = `02ae7f78…` and `meta.harnessSha256` = `644323b8…`.

### 2.3 Worker-recycling informational results

`REC1` and `REC2` are non-mandatory and informational. A FAIL there means **the worker is recycled on every run**, which is the approved fresh-worker lifecycle: the host destroys the sandbox after every result, and the token-confidentiality and contamination objectives rely on it. My local realm observation is consistent with this: a new sandbox iframe and worker are attached for each run.

Run #80 contains no new material evidence about latency, so the previously accepted performance limitations are **not reopened**.

### 2.4 Is the security gate acceptance still valid?

**Yes.**
- The diff `35b445c6..02ae7f78` touches no runner, harness, manifest, gate or workflow file.
- The gate accepted 30/30 mandatory in three browsers on the exact SHA.
- The inconclusive block is the required self-test.
- The e2e failure is a test-contract incompatibility. With the correction, the e2e job adds a direct browser-boundary check that passes on the frozen runner.

## 3. Final disposition

| # | Item | Disposition |
|---|---|---|
| 1 | Root cause of the 3 e2e failures | One test (`credential isolation`) × 3 browsers. Its probe uses top-level `await`, which the approved synchronous contract (P2A-101, `e1e8e1f5`) rejects at compile time. Latent since `e1e8e1f5`; first exercised in #80. **Not a runtime regression.** |
| 2 | Minimal correction | **P2A-126** (new; Medium; blocks final CI; GEMINI_BUILD, apply the audited patch verbatim): the 2 test files in §1.3. It keeps all original assertions, adds a direct sandbox-realm boundary stage in the iframe and worker, and checks learner-reachable routes. It changes no product code. Validated 30/30 locally plus a negative control [R]. |
| 3 | Three-browser evidence provenance | **Verified by construction** (same job, `repoHead`, harness `644323b8…`, manifest, 30 IDs, 3 browsers). The artifact's own `meta` is for the coordinator to confirm [C]. |
| 4 | Security gate acceptance | **Remains valid.** |
| 5 | Reopen closed findings? | **None.** P2A-124 and P2A-125 stay closed. No performance limitation is reopened. P2A-098: if the coordinator's log confirms the self-test reading in §2.1, run #80 provides no instance of a transient boot failure. |
| 6 | Shortest route to a fully green final CI | (1) Gemini commits the P2A-126 patch verbatim on `phase-a/corrective-iteration-3`: only those 2 test files, no other change, new SHA X. (2) I verify X by diff alone: exactly the 2 files, identical to the audited patch; runner, harness, manifest, package v1.9 `baf1d195…` and curriculum unchanged. (3) The owner dispatches the 5-job CI on X. Expected: e2e-python-sandbox 30/30, and the adversarial gate unchanged at 30/30 × 3. (4) Optional: the coordinator confirms the §2.1 discriminator and the §2.2 artifact `meta` on the new run. |

**Preserved and unchanged:**
- educational package v1.9;
- curriculum verification;
- mastery architecture;
- owner-approved limitations;
- P2A-116, deferred by the owner to the controlled production pilot.

Student Enrichment remains Under Construction.

**Evidence** (`docs/audit/2026-12-05/evidence/ci80-02ae7f78/`):
- `P2A-126-e2e-sync-contract.patch`: the proposed correction;
- `full-patched.txt`: 30/30 across three browsers;
- `realm2-*.json`: realm during an active run;
- `realm3-*.json`: idle standby realm, all three browsers;
- `realm-*.json`: the first exploratory attempt, in which a synchronous `caches` getter aborted my own probe early; superseded;
- `e2eprobe*.mjs`: the probe scripts.

Standby after submission.
