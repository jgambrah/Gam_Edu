# GAM EDU — Targeted Engineering Refinement: Architectural Decision Report & Evidence

**Refinement Branch:** `perf-sec/p2a074-python-artstudio-refinement`  
**Base Frozen Candidate SHA:** `5c9edb2a7b421a69fda7a707aaef0c2fc9dc09c2`  
**Preserved Curriculum Branch:** `docs/curriculum-alignment-foundation` (`f366f0db` — untouched; read-only local handoff prepared for Claude while TLS push is completed by owner).  
**Policy Posture:** Student Enrichment remains **Under Construction** (`NEXT_PUBLIC_STUDENT_ENRICHMENT_RELEASED` not set). No Phase B implementation commenced. No production merge, deployment, seeding, publication, or promotion. Claude's independent audit evidence and scoring sheets remain untouched.

---

## 1. Separately Reviewable Commit Structure

Every workstream on `perf-sec/p2a074-python-artstudio-refinement` is isolated into its own commit:
1. **`62d9e163`** — `feat(curriculum): add machine-readable CurriculumMetadataV1 schema, runtime validator & legacy compatibility tests`
2. **`ef3caab0`** — `security(python): P2A-074 hybrid bridge capability restriction & aggregate WASM/ArrayBuffer accounting`
3. **`fa12dbd5`** — `perf(python): P1 single-slot clean standby sandbox & P2 sys.meta_path lazy shim loading`
4. **`ac2423f8`** — `perf(art-studio): U1 pure synchronous execResult derivation & U2 active-tab lazy code emission`
5. *(Final commit)* — `docs(refinement): add architectural decision report, V8 probe evidence & updated checkpoint`

---

## 2. Curriculum Metadata Compatibility — Honest Layer Separation

| Layer | Artifact | Current Status | Backward Compatibility Proof |
|---|---|---|---|
| **Documentation contract** | `docs/CURRICULUM_METADATA_SCHEMA.md` (on `f366f0db`) | Complete | Descriptive specification only; zero code impact. |
| **Machine-readable schema** | `docs/schemas/curriculum-metadata-v1.schema.json` (`62d9e163`) | Complete (JSON Schema Draft 2020-12) | Standalone schema file with `additionalProperties: false`, authoritative `sourceRefId` enum, and dual-page patterns. |
| **Actual application validation** | `src/lib/narrated-lessons/curriculum-metadata.ts` (`62d9e163`) | Complete standalone validator (`validateCurriculumMetadataV1`) | Tested by `src/lib/narrated-lessons/curriculum-metadata.test.ts` (7/7 tests passing: valid JHS/SHS, rejects historical draft `NACCA-JHS-COMP-DRAFT-2020-02`, rejects supplementary manual `MOE-SHS-COMP-TM-Y1B1-2024` in `verifiedAlignments`, rejects ambiguous SHS `LI` without parent `CS`, rejects `B10`, missing `pdfPage`, unknown keys, and smuggled `indicatorCode` on `pendingFrameworks`). |
| **Existing lesson compatibility** | `src/lib/narrated-lessons/interactive-schema.ts` | **Unchanged** (deliberately not altered) | `curriculum-metadata.test.ts` verifies all 6+ representative legacy `slide.interactive` examples in `docs/examples/interactive-lesson-examples.json` pass `validateSlideInteractiveConfig(..., { mode: 'runtime' })` and all 9 existing `ART_STUDIO_PILOT_PROJECTS` remain valid without migration. |
| **Authoring kit integration** | `docs/ART_STUDIO_AUTHORING_GUIDE.md` & `docs/INTERACTIVE_LESSON_AUTHORING_GUIDE.md` (on `f366f0db`) | Documentation-level integration only | **Honest boundary:** `curriculum-metadata.ts` is NOT yet wired into `publish-lesson.ts` or `interactive-schema.ts` (deferred until owner Phase B / authoring-kit approval). |

---

## 3. P2A-074 Architectural Decision Report — Hybrid Bridge & Memory Protection

### 3.1 Options Compared
| Option | Strengths | Weaknesses | Verdict |
|---|---|---|---|
| **A. Capability Restriction Only** (block `js`/`pyodide_js` imports in Python) | Stops direct/indirect learner JS-bridge access cleanly at the boundary; minimal JS code; zero maintenance churn for new JS buffer APIs. | Single layer of defense: if a future Pyodide internal helper exposes a JS proxy or `pyodide` submodule leaks a reference, no JS allocation cap backs it up. | Insufficient alone |
| **B. Aggregate Allocation Accounting Only** (wrap JS constructors/methods) | Bounds buffer allocations even if learner code reaches JS. | Ongoing whack-a-mole against new JS APIs (`resize`, `transfer`, `transferToFixedLength`, `SharedArrayBuffer.grow`, `WebAssembly.Memory.grow`, plain JS heap objects). | Insufficient alone |
| **C. Hybrid Architecture (Selected)** | **Layer 1** blocks direct & indirect learner access to `js`, `pyodide_js`, `_pyodide_core`, `pyodide.ffi` via `sys.modules` stashing + `sys.addaudithook` `ImportError` strictly while `_block_bridge[0]` is active (preserving Pyodide boot, NumPy, Matplotlib, and stdlib). **Layer 2** provides proportionate aggregate defense-in-depth at the JS realm: aggregate `WebAssembly.Memory` accounting (`<= 4096` pages = `256 MiB` total across ALL instances + `.grow()`), resizable `ArrayBuffer` (`maxByteLength` + `.resize()`), `.transfer()` / `.transferToFixedLength()`, `SharedArrayBuffer.grow()`, and sealed TypedArray constructors + `.prototype.constructor`. | Small, well-bounded code footprint (~110 lines in `python-runner.ts`); cannot impose OS `RLIMIT_AS` on plain JS objects inside a browser tab. | **Selected & Implemented (`ef3caab0`)** |

### 3.2 Bounded V8 Runtime Probe Evidence (10/10 Passed)
Executed directly against the extracted worker guard code in Node.js v24 V8 (`scratch/p2a074-v8-probes.mjs`):
1. Single `Uint8Array(70 MiB)` → **BLOCKED** (`RangeError`)
2. Cumulative `3 × 50 MiB ArrayBuffer` → **BLOCKED** (`RangeError`)
3. Resizable `ArrayBuffer(1024, { maxByteLength: 100 MiB })` → **BLOCKED** (`RangeError`)
4. Resizable `ArrayBuffer.prototype.resize()` growth past cumulative 128 MiB cap → **BLOCKED** (`RangeError`)
5. `ArrayBuffer.prototype.transfer(80 MiB)` → **BLOCKED** (`RangeError`)
6. `ArrayBuffer.prototype.transferToFixedLength(80 MiB)` → **BLOCKED** (`RangeError`)
7. Prototype `.constructor` escape `(new Uint8Array(1)).constructor(70 MiB)` → **BLOCKED** (`RangeError`)
8. Aggregate `WebAssembly.Memory` (`3 × 2000` pages = `375 MiB > 256 MiB`) → **BLOCKED** (`RangeError`)
9. `WebAssembly.Memory.prototype.grow(4050)` past `256 MiB` aggregate → **BLOCKED** (`RangeError`)
10. Legitimate `Uint8Array(8 MiB)` → **ALLOWED** (`8388608` bytes)

### 3.3 Unavoidable Browser Resource Limitations (Documented Accurately)
- Browsers do not expose POSIX `RLIMIT_AS` to Web Workers; plain JS heap allocations (strings/arrays/objects) if JS were ever reached, or browser compositor/process overhead (e.g., WebKit process working set growth), remain bounded by **Layer 1 bridge restriction**, **Python's 256 MiB WASM linear ceiling**, **`timeoutMs` (`8,000 ms`)**, **unconditional per-run worker/iframe destruction (`P2A-033`)**, and the browser's own process OOM handler. Hard OS-level RAM isolation requires a server-side containerized runner (out of scope for zero-cost client execution).

---

## 4. Warm Python Performance — P1, P2, P3 (`fa12dbd5`)

### 4.1 P1 — Single-Slot Clean Standby Sandbox
- **Zero cross-run reuse:** Every executed sandbox is still unconditionally destroyed on `result`, `timeout`, `crashed`, or `stopPython` (`P2A-033` 100% preserved).
- **Single-slot opt-in:** Standby is **never** created on module import or unrelated GAM EDU routes; it is scheduled (`250 ms` debounce) only after a completed coding-route run when `runQueue.length === 0`.
- **Resource & lifecycle safeguards:** Automatically disabled when `navigator.deviceMemory <= 2`, `navigator.connection.saveData === true`, or `document.visibilityState === 'hidden'`; destroyed immediately on `visibilitychange` (hidden), `pagehide`, `resetPythonSandbox()`, `stopPython()`, or `5 min` idle TTL (`300_000 ms`). Controlled benchmark toggle: `setStandbyPrewarmEnabled(boolean)`.
- **Honest accounting:** Standby pre-warming shifts Pyodide initialization into learner think/edit time (dropping Run-click latency on interactive workflows), while **total** initialization CPU/memory still occurs once per run in the background; therefore **P2** was paired with **P1** to reduce actual per-boot work as well.

### 4.2 P2 — Lazy Shim Loading via `sys.meta_path` (18 MEMFS File Audit)
- **7 tiny data files retained on boot (< 1 KB total, < 1 ms):** `siddhartha.txt`, `alice.txt`, `text_files/alice.txt`, `moby_dick.txt`, `little_women.txt`, `numbers.json`, `students.csv` — guarantees `open()`, `os.path.exists()`, `os.listdir()`, and `pathlib` work identically without fragile file-I/O monkey-patching.
- **11 heavy module shims moved to Python-native `sys.meta_path` (`_GamLazyFinder` / `_GamLazyLoader`):** `pizza`, `car`, `full_names`, `accountant`, `pygal` (+ `style`, `maps`, `maps.world`), `pygame` (+ `sprite`), `django` (+ `db`, `shortcuts`, `http`, `conf`, `conf.urls`, `contrib`, `contrib.admin`, `contrib.auth`, `contrib.auth.models`, `contrib.auth.decorators`).
- **Removed unconditional `import pygame` on every run** (now resets `sys.modules["pygame"]._event_calls = 0` only if `'pygame' in sys.modules`).
- **Zero fragile regex source-text sniffing:** Uses Python's standard import protocol (`import`, `from ... import`, `importlib.import_module` all work natively).

### 4.3 P3 — Browser Cache & Real-Browser Measurements Status (Honest Reporting)
- **Verified locally (Vitest + V8):** All 16 test files / 93 tests pass (`python-runner.sandbox.test.ts` 9/9, `python-lifecycle.test.ts` 11/11, `adversarial-gate.test.ts` 10/10, `curriculum-metadata.test.ts` 7/7, `architecture-boundaries.test.ts` 3/3, `svg-sanitizer.test.ts` 4/4, `ArtCodingStudio.test.tsx` 5/5, `turtle-engine.test.ts` 7/7, `pilot-projects-educational.test.ts` 8/8, etc.).
- **Not yet executable in this local environment:** `@playwright/test` binaries are not installed in this local checkout (`node_modules/@playwright/test` absent and sandbox blocks npm registry). Therefore, **real-browser Chromium/WebKit/Firefox measurements** (cold cache vs warm cache vs clean standby vs fresh on-demand transferred bytes, NumPy/Matplotlib/63 Academy/43 Logic Lab real-Pyodide execution under Layer 1 bridge restriction, and `360×640` 1×/4× CPU `p50`/`p95` paint latency) MUST be executed in CI (`.github/workflows/foundation-verification.yml`) or Claude's `npm ci` Playwright worktree before claiming browser-measured latency closure.

---

## 5. Art Studio Responsiveness — U1 & U2 (`ac2423f8`)

- **U1 (Pure Synchronous `execResult` Derivation):** Replaced `useState(execResult)` + `useEffect([program])` with `const execResult = useMemo(() => executeArtProgram(program), [program])` and `stepOverride` / `hasExecutedOverride` / `effectiveStatusMessage`, completely eliminating the guaranteed second full-tree React render pass on every project switch, block edit, undo, and redo.
- **U2 (Active-Tab Lazy Code Emission):** Replaced eager dual `emitPythonTurtleCode` + `emitPseudocodeTurtle` memos with a single `emittedCode` memo keyed on `[program, codeTab]`.
- **U3 Deferred:** Per directive, component splitting (`React.memo` sub-panels) is deferred unless real-browser `360×640` 4× CPU profiling shows a material remaining bottleneck after U1+U2.
- **Functional Verification:** 20/20 Art Studio Vitest tests pass (`ArtCodingStudio.test.tsx`, `turtle-engine.test.ts`, `pilot-projects-educational.test.ts`), verifying grading, diagnostics, negative numeric input, undo/redo, Free Draw, progressive hints, Independent vs Assisted Mastery, and project switching.

---

## 6. Remaining Limitations & Risks

1. **Real-Browser Verification Gate (Required Before Acceptance):** CI / Claude Playwright verification is still required to confirm: (a) NumPy & Matplotlib + 63 Academy + 43 Logic Lab lessons pass under Layer 1 bridge blocking (`_block_bridge`), (b) P1+P2+P3 real-browser Chromium/WebKit/Firefox timings & transferred bytes meet the `<= 3.0 s` warm Python budget, and (c) U1+U2 real-browser `360×640` 1×/4× CPU `p50`/`p95` event-to-paint improvement.
2. **TLS Push Constraint:** Local `git push` remains blocked by Windows Schannel `SEC_E_UNTRUSTED_ROOT (0x80090325)`; TLS verification was **not** disabled. Both branches (`docs/curriculum-alignment-foundation` at `f366f0db` and `perf-sec/p2a074-python-artstudio-refinement`) are preserved locally for owner push from a trusted Git terminal.
3. **Browser Plain-JS Heap Limit:** Unavoidable without server-side container isolation (mitigated by Layer 1 bridge blocking + `timeoutMs` + unconditional worker recycle).
