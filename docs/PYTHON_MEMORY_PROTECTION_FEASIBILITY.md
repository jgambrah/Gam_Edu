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

## 4. Recommended Staged Verification Plan (Before Any Runtime Change)

1. **Stage 1 (Empirical Inspection — 15 min, zero production impact):**
   - Inspect `pyodide.asm.wasm` (`0.25.1`) binary imports (`WebAssembly.Module.imports(mod)`) in Chromium & WebKit to determine definitively whether `env.memory` is **imported** (enabling Option A immediately with zero CDN change) or **internally defined** (requiring Option B for a hard WASM-level cap).
2. **Stage 2 (Controlled Prototype Test on Both Engines):**
   - If `env.memory` is imported: prototype passing a capped `WebAssembly.Memory({ initial, maximum: 4096 })` (256 MiB) inside the worker, verify:
     - `bytearray(512 * 1024 * 1024)` and `bytearray(1_800_000_000)` fail cleanly with `MemoryError` (or controlled worker recycle) without crashing the tab.
     - Legitimate workloads (`numpy`, `matplotlib` plotting, `pygame`/`django` shims, all 72 Academy lessons, 43 Logic Lab missions, 3 pilots) stay well under 256 MiB.
     - Repeated 30-run stability shows zero monotonic OS process memory growth after worker termination.
     - All 29 mandatory adversarial cases (`P2A-033` / `P2A-044`) remain 100% green.
   - If `env.memory` is internally defined: present Option B (custom `-sMAXIMUM_MEMORY=256MB` WASM build + hosting cost/governance comparison) to the owner and ChatGPT for explicit approval before changing CDN or Pyodide hosting.

---

## 5. Compatibility & Safety Notes
- Preserves unconditional worker recycling (`P2A-033`), opaque-origin CSP iframe, private `MessageChannel`, `SystemExit` handling (`P2A-046`), stream separation (`P2A-047`), and streaming boot progress (`P2A-052`).
- Does **not** rely on timeouts or `performance.memory.usedJSHeapSize` as memory protection.
