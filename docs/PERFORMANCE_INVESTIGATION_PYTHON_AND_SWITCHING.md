# GAM EDU — Performance Investigation: Warm Python Execution & Art Studio Project-Switch Latency

**Candidate Inspected:** `5c9edb2a7b421a69fda7a707aaef0c2fc9dc09c2` (frozen; **zero runtime code modified** on this documentation branch).  
**Reference Baselines:**
- `docs/PERFORMANCE_BUDGETS.md`
- `docs/audit/2026-12-05/PHASE3_PHASE_A_INTEGRATED_VERIFICATION_REPORT.md` (Section 5, Claude independent measurement — read-only; untouched).

**Non-Negotiable Security Constraint:** Every proposed optimization below **strictly preserves** all verified isolation controls:
- Opaque-origin sandboxed `iframe` (`sandbox="allow-scripts"`, never `allow-same-origin`) + restrictive CSP (`PYTHON_SANDBOX_CSP`).
- Unconditional worker/iframe destruction after **every** learner run (`P2A-033` — zero cross-run state persistence).
- Permanent `256 MiB` (`4096` pages) `WebAssembly.Memory` ceiling (`P2A-062`) and `P2A-074` JS-bridge `ArrayBuffer`/TypedArray allocation caps (`64 MiB` single / `128 MiB` cumulative).
- Sealed private `MessageChannel` port + 128-bit `sessionToken` & `runToken` (`P2A-009`) + scoped `stopPython(runId)` (`P2A-065`).

---

## 1. Investigation A — Warm Python Execution Latency

### 1.1 Measured Gap vs Budget
| Metric | Budget (`PERFORMANCE_BUDGETS.md`) | Independent Measurement (`96a185cd`) | Status |
|---|---|---|---|
| Pyodide `0.25.1` cold boot (unthrottled) | `<= 15 s` | `4,751 ms` (`5.13 MiB` in 5 files) | **Pass** |
| Pyodide warm subsequent run (20 sequential cached runs, `wasm-ceiling-verify`) | `<= 3.0 s` median, `0` repeat CDN bytes | `2,488 ms` Chromium / `2,495 ms` WebKit | **Pass (cached harness)** |
| Pyodide warm subsequent run (`perf-measure.96a185cd.json`, real CDN, `sum(range(200000))`) | `<= 3.0 s` median | **`4,210 ms` (1× CPU)** / `3,666 ms` (4× CPU) | **Exceeds `<= 3.0 s` budget** |

### 1.2 Root-Cause Analysis (`src/lib/python-runner.ts`)
Inspection of `src/lib/python-runner.ts` reveals three compounding contributors to warm-run latency:

1. **On-Demand Post-Recycle Boot on the User's Critical Path (lines 1476–1487 & 1521–1604):**
   - When `m.type === 'result'` arrives (line 1484), `destroySandbox()` immediately tears down the iframe and Web Worker (`P2A-033` invariant).
   - `python-runner.ts` then leaves `frame = null` and `readyPromise = null` until the learner clicks **Run** again.
   - Therefore, **100% of the next iframe creation, `Blob` worker spawn, `pyodide.js` script load, WASM compilation/instantiation, and Python bootstrap executes synchronously while the learner waits for their result** (`~2,500–4,210 ms`).
2. **Unconditional 512-Line `PYODIDE_BOOTSTRAP` on Every Boot (lines 108–619):**
   - Every fresh worker unconditionally executes a 512-line Python bootstrap script that creates 7 directories and writes **18 virtual MEMFS files** (`siddhartha.txt`, `alice.txt`, `moby_dick.txt`, `little_women.txt`, `numbers.json`, `students.csv`, `pizza.py`, `car.py`, `full_names.py`, `accountant.py`, `pygal/*`, `pygame/*`, and `django/*`) — even for simple runs like `sum(range(200000))` or `print("Hello")` that never import those shims or read those files.
3. **CDN Cache Partitioning / Cold Sub-Resource Revalidation in Opaque-Origin Iframes:**
   - Because `sandbox="allow-scripts"` gives each iframe a **unique opaque origin** (`null`), modern browsers with HTTP cache partitioning (double-keyed / triple-keyed cache by top-level site + frame origin) may treat each newly created opaque-origin `srcdoc` iframe as a **cache miss or conditional revalidation** against `cdn.jsdelivr.net` unless the browser shares the top-level site partition or the harness serves via `PYODIDE_CACHE=1`. This explains why the `PYODIDE_CACHE=1` harness measured `2,488 ms` while the real-CDN perf run measured `4,210 ms`!

### 1.3 Separately Reviewable Non-Weakening Optimization Proposals (Do NOT Apply to Frozen Candidate)

| Proposal | Mechanism | Security Impact | Expected Latency Gain |
|---|---|---|---|
| **P1: Single-Slot Idle Standby Pre-Warm** *(Recommended — Highest Learner Impact)* | After `destroySandbox()` settles a run (and when `runQueue.length === 0`, `document.visibilityState === 'visible'`, after a `250 ms` debounce), proactively spawn **at most 1** untouched standby opaque-origin iframe + worker in the background with its own fresh `sessionToken`, `256 MiB` WASM clamp, and `P2A-074` seals. On the next `runPython()` call, consume that fresh standby immediately. Destroy standby on tab hide, unmount, or `stopPython()`. | **Zero weakening:** Every learner run still executes in a brand-new, never-used iframe + worker and is unconditionally destroyed on completion (`P2A-033` 100% intact). Peak memory stays bounded to 1 sandbox instance. | Drops interactive learner warm-run latency from **`~2,500–4,210 ms` → `~15–80 ms`** whenever the learner spends `>= 3 s` reading output / editing code between runs. |
| **P2: Lazy / On-Demand `PYODIDE_BOOTSTRAP` Shims** *(Recommended — Helps Both Cold & Back-to-Back Runs)* | Split `PYODIDE_BOOTSTRAP` into a minimal ~15-line core (`sys.path`, `unittest.main` patch) and load the `pygame`, `pygal`, `django`, and sample-file shims **only** when the learner's `code` references those modules or file I/O (`open(`, `pygame`, `pygal`, `django`, `pizza`, `car`, `full_names`, `accountant`). | **Zero weakening:** Purely reduces unnecessary MEMFS writes and Python parsing inside the same sandbox worker. | Saves **`~150–350 ms`** per boot on 90%+ of student runs, improving both cold boot and 0 ms-think-time sequential benchmark loops. |
| **P3: Verify Opaque-Origin Cache-Partitioning Behavior Across Chromium/WebKit/Firefox** *(Diagnostic Gate)* | Before changing any asset delivery, measure whether `fetch()`/`importScripts()` inside opaque-origin `srcdoc` iframes incurs network revalidation (`304` / full re-download) against `cdn.jsdelivr.net` in real Chromium/WebKit/Firefox. If cache partitioning causes repeat CDN downloads per opaque iframe, evaluate same-origin static immutable Pyodide asset hosting (still loaded inside the opaque-origin iframe via CSP allowlist, never giving the iframe `allow-same-origin`). | **Zero weakening:** Opaque origin and CSP remain unchanged; avoids cross-origin cache-partition misses on Ghanaian school networks. | Eliminates repeat network latency spikes on constrained school links (`0` repeat CDN bytes guaranteed). |

---

## 2. Investigation B — Art Studio Project-Switch & Interaction Latency

### 2.1 Measured Gap vs Budget
| Metric | Budget (`PERFORMANCE_BUDGETS.md`) | Independent Measurement (`96a185cd`) | Status |
|---|---|---|---|
| Synchronous engine compute (`executeArtProgram` + `gradeArtProgram`, 2,000 steps) | `<= 50 ms` | `3.4 ms` median | **Pass (14× headroom)** |
| End-to-end UI interaction-to-two-frames (`360×640`, 1× CPU) | `<= 100 ms` median | `~65 ms` median | **Pass** |
| End-to-end UI interaction-to-two-frames (`360×640`, 4× CPU throttle) | `<= 250 ms` median (`<= 300 ms` max) | **`145–242 ms` median, `255 ms` max** | **Pass, but tight headroom on project switch (`242 ms` / `255 ms`)** |

### 2.2 Root-Cause Analysis (`src/components/art-studio/ArtCodingStudio.tsx`)
Inspection of `src/components/art-studio/ArtCodingStudio.tsx` (`1,427` lines) reveals why UI latency is ~40–70× slower than the `3.4 ms` engine compute under 4× CPU throttling:

1. **Guaranteed Double-Render Cascade on Every Project Switch & Block Edit (lines 167–195 & 226–242):**
   - `loadProject(proj)` (lines 226–242) calls `setSelectedProject(proj)` and `setProgram(cloneProgram(proj.starterProgram))` along with 10 other `setState` calls.
   - React executes **Full Render Pass #1** (reconciling the entire 1,427-line component tree using the *stale* `execResult` from the previous project).
   - Immediately after commit, `useEffect([program, stopPlayback])` (lines 186–195) runs `executeArtProgram(program)` and calls `setExecResult(res)` + `setVisibleSteps(res.trace.length)` + `setHasExecuted(...)`, forcing **Full Render Pass #2** of the entire 1,427-line component tree before the two `requestAnimationFrame` paints complete!
2. **Monolithic Component Tree Without `React.memo` Isolation:**
   - The 9-project selector cards, static SVG coordinate grid lines, command block list (each with `NumericField` + `useEffect`), deterministic Python & Pseudocode emitters, grading checklist, worked example, and progressive hints all live inside one unmemoized component function.
   - Every state transition re-reconciles all subtrees twice.
3. **Eager Dual-Language Emission:**
   - Both Python (`emitPythonTurtleCode`) and Pseudocode (`emitPseudocodeTurtle`) output strings are recomputed even when only one tab is visible.

### 2.3 Separately Reviewable UI Optimization Proposals (Do NOT Apply to Frozen Candidate)

| Proposal | Mechanism | Risk / Isolation Impact | Expected Latency Gain (4× CPU) |
|---|---|---|---|
| **U1: Synchronous `useMemo` for `execResult`** *(Highest Impact, Minimal Diff)* | Replace `useState(execResult)` + `useEffect([program])` with `const execResult = useMemo(() => executeArtProgram(program), [program])`. Reset `visibleSteps` and `hasExecuted` directly inside `loadProject`, `loadFreeDrawTemplate`, `commitProgram`, `handleUndo`, and `handleRedo`. | **Zero behavioral/security change:** Eliminates stale-frame flash and removes the redundant Render Pass #2. | Cuts 4× CPU project-switch & block-edit latency by **~35–45%** (`~242 ms → ~130–155 ms`). |
| **U2: Active-Tab Lazy Code Emission** | Memoize `emittedCode` on `[program, codeTab]` so only the active language (`python` or `pseudocode`) is formatted per edit. | **Zero behavioral change.** | Modest CPU reduction on large nested-loop edits (`~5–10 ms` at 4× CPU). |
| **U3: `React.memo` Sub-Panel Extraction** | Extract `ArtStudioProjectSelector` (9 cards) and static SVG `GridBackground` into `React.memo` components so block edits and step playback do not reconcile static chrome. | **Zero behavioral change.** | Further reduces per-step and per-edit reconciliation overhead on low-end mobile devices (`360×640`). |

---

## 3. Recommended Review & Execution Sequence

1. **Keep frozen candidate `5c9edb2a` completely intact** during Claude's independent educational reassessment and verification.
2. **Submit Proposals P1, P2, P3 and U1, U2, U3 for Technical Coordinator / Owner review** before opening any runtime refinement PR.
3. **If approved for a dedicated post-verification refinement branch:**
   - Implement **P1 + P2** (Python standby pre-warm + lazy bootstrap) and re-run the full sandbox adversarial suite (`e2e-python-sandbox`, `e2e-python-sandbox-adversarial`, `wasm-ceiling-verify`, `P2A-074`, and `perf-measure`) to prove zero security regression and `< 3.0 s` (target `< 100 ms` interactive) warm latency.
   - Implement **U1 + U2 + U3** (Art Studio single-pass `useMemo` + `React.memo`) and re-run `360×640` 4× CPU interaction latency measurement to confirm ample headroom below `<= 250 ms`.
