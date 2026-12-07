# P2A-062 — Python Sandbox Memory Protection: Design & Feasibility Report

**Status:** Design & Feasibility Assessment (prepared prior to any runtime change; frozen Phase A candidate `45653336250fa7ea6399a9e83b4a8f092b41ca9b` untouched).  
**Severity (proposed):** High.  
**Triggering Finding:** Independent audit demonstrated a Python allocation of approximately `1.8 GB` (`bytearray(...)` / large buffer allocation) inside Pyodide `0.25.1` without an enforceable memory ceiling terminating the allocation early.

---

## 1. Memory Layers — Strict Technical Distinction

Memory measurements and limits MUST distinguish three separate layers:

1. **WebAssembly Linear Memory (`WebAssembly.Memory`):**
   - Contiguous byte buffer backing CPython's heap inside Pyodide (`64 KiB` pages).
   - Allocated via `WebAssembly.Memory({ initial, maximum })` or internal WASM memory section, and grown via `memory.grow`.
   - **Where `bytearray(1_800_000_000)` lives:** Directly inside WebAssembly linear memory.
2. **JavaScript Heap (`v8` / `JavaScriptCore`):**
   - Holds JS objects, PyProxy wrappers, and UI state on the main thread or worker JS realm.
   - `performance.memory.usedJSHeapSize` on the main page measures **only main-thread JS heap** (~10 MB) — it **does NOT** measure worker WebAssembly linear memory and MUST NEVER be cited as proof of Python memory protection.
3. **Browser OS Process Memory (RSS / Private Dirty):**
   - Includes the browser renderer process, dedicated worker process/thread, compiled WASM machine code, JS heaps, and WebAssembly linear memory pages actually touched by the OS.
   - Timeout limits (`timeoutMs`) do **NOT** prove memory protection: a single C-level `bytearray(1_800_000_000)` call allocates in milliseconds — well before `timeoutMs` fires — and can crash the entire browser tab or OS-kill the browser on low-memory (2–4 GB RAM) school laptops/tablets.

---

## 2. Why Pyodide `0.25.1` Currently Allows ~1.8 GB Allocations

- Prebuilt Pyodide `0.25.1` (`pyodide.asm.wasm` from `cdn.jsdelivr.net`) is compiled by Emscripten with `ALLOW_MEMORY_GROWTH=1` and a 2 GB (`MEMORY64=0`, 32-bit `wasm32`) address ceiling (`32768` pages = 2 GiB).
- Under the current unconditional worker-recycling architecture (`P2A-033`), terminating the worker after a run reclaims linear memory **between runs**, preventing cumulative leaks across repeated runs — **but does not stop a single run** from allocating up to ~1.8–2.0 GB before failing or OOM-crashing a low-RAM device.

---

## 3. Comparative Evaluation of Enforceable Protection Options

| Option | Mechanism | Enforces Hard WASM Ceiling? | Pyodide `0.25.1` Compatibility | Hosting / Governance Impact | Low-Memory Device Safety |
|---|---|---|---|---|---|
| **Option A (Recommended First Feasibility Spike):** Worker-side `WebAssembly.Memory` / `WebAssembly.instantiateStreaming` ceiling | Before `loadPyodide()`, inspect/cap imported `WebAssembly.Memory` `maximum` pages (e.g. `4096` pages = **256 MiB**, or `2048` pages = **128 MiB**) OR intercept `WebAssembly.Memory.prototype.grow` inside the worker closure to throw `RangeError` once `buffer.byteLength + delta * 65536 > MAX_WASM_BYTES`. | **Conditional — requires empirical test:** `WebAssembly.Memory.prototype.grow` only intercepts JS-initiated grows; WASM-internal `memory.grow` instructions bypass the JS prototype and are ONLY capped by the `WebAssembly.Memory({ maximum })` descriptor if memory is imported (not internally declared by the WASM binary). | High if `pyodide.asm.wasm` imports `env.memory`; **ineffective** if `pyodide.asm.wasm` declares memory internally without an import. Must be verified empirically on `pyodide.asm.wasm` `0.25.1`! | Zero CDN/version change; preserves CSP, opaque origin, and `P2A-033`. | Strong if `env.memory` is imported (allocation fails cleanly with Python `MemoryError` at 256 MiB, worker stays alive or recycles cleanly). |
| **Option B (Hard Guarantee if Option A cannot cap internal memory):** Custom-compiled Pyodide WASM with Emscripten `-sMAXIMUM_MEMORY=268435456` (256 MiB) | Recompile Pyodide `0.25.1` (or newer) with an explicit `MAXIMUM_MEMORY` ceiling baked into the WASM memory section. | **Yes — 100% browser-enforced** for both JS and WASM `memory.grow` instructions. | Full compatibility with Python stdlib, `numpy`, `matplotlib` (256 MiB accommodates `matplotlib` figure rendering; 128 MiB may be tight for `numpy` + `matplotlib`). | Requires self-hosting/CDN hosting of custom WASM artifacts + separate owner/architecture approval. | Excellent — guaranteed hard cap even on 2 GB RAM devices. |
| **Option C (Defense-in-Depth Only — Insufficient Alone):** Python `tracemalloc` + `sys.settrace` periodic cap + worker crash recovery | Periodically check `tracemalloc.get_traced_memory()` in Python and raise `MemoryError`. | **No** for single C-level allocations (`bytearray(1_800_000_000)` completes in one C call before `sys.settrace` fires). | High, but adds CPU overhead to every Python line executed. | Zero CDN change. | Insufficient as sole protection against single large allocations. |

---

## 4. Empirical Stage 1 Result (Verified on Pyodide `0.25.1`)

Direct binary inspection of `https://cdn.jsdelivr.net/pyodide/v0.25.1/full/pyodide.asm.wasm` (`9,002,149` bytes) using Node `WebAssembly.Module`:
- **`WebAssembly.Module.imports(mod)` memory entries:** `[{"module":"env","name":"memory","kind":"memory"}]`
- **`WebAssembly.Module.exports(mod)` memory entries:** `[]`

**Conclusion:** `pyodide.asm.wasm` (`0.25.1`) **imports `env.memory` from JavaScript** rather than declaring an uncappable internal memory section. Therefore, **Option A is empirically feasible without replacing Pyodide `0.25.1` or changing CDN hosting**: wrapping `WebAssembly.Memory` strictly during `loadPyodide()` inside the worker closure caps `maximum` pages (default `4096` pages = **`256 MiB`**, configurable via `PYTHON_SANDBOX_LIMITS.maxWasmMemoryPages`), enforcing a true browser-level WebAssembly linear-memory ceiling on both JS and WASM `memory.grow` instructions.

## 5. Staged Verification Plan (Stage 2 Real-Browser Evidence)

1. **Bounded allocation ceiling test (NEVER repeating 1.8 GB):** Attempt `bytearray(320 * 1024 * 1024)` (320 MiB > 256 MiB cap) in Chromium & WebKit and confirm clean termination (`MemoryError` / `ok: false`, no tab crash) followed by clean recovery on the next run.
2. **Legitimate workload compatibility:** Verify `numpy`, `matplotlib` figure rendering, all 72 Python Academy lessons, 43 Logic Lab missions, and all 3 coding pilots succeed comfortably within the 256 MiB WASM ceiling.
3. **Repeated execution stability:** Verify 30 sequential runs with unconditional worker recycling show clean recovery and no monotonic memory growth.
4. **Adversarial regression:** Confirm all 29 mandatory adversarial cases (`P2A-033` / `P2A-044`) remain 100% green.

---

## 5. Compatibility & Safety Notes
- Preserves unconditional worker recycling (`P2A-033`), opaque-origin CSP iframe, private `MessageChannel`, `SystemExit` handling (`P2A-046`), stream separation (`P2A-047`), and streaming boot progress (`P2A-052`).
- Does **not** rely on timeouts or `performance.memory.usedJSHeapSize` as memory protection.
