# GAM EDU — Final Targeted Refinement & Verification Evidence Report

**Refinement Branch:** `perf-sec/p2a074-python-artstudio-refinement`  
**Base Frozen Candidate SHA:** `5c9edb2a7b421a69fda7a707aaef0c2fc9dc09c2`  
**Preserved Curriculum Branch (`P2A-075` Reconciled):** `docs/curriculum-alignment-foundation` (`38db99db6a08f98914213b9e87827803d55cdc98` — untouched on refinement branch; local read-only Claude handoff refreshed at `scratch/claude-curriculum-handoff/`).  
**Policy Posture:** Student Enrichment remains **Under Construction** (`NEXT_PUBLIC_STUDENT_ENRICHMENT_RELEASED` not set). No Phase B implementation commenced. No production merge, deployment, seeding, publication, or promotion. Claude's independent audit evidence and scoring sheets remain untouched.

---

## 1. Separately Reviewable Commit History

### Curriculum Branch (`docs/curriculum-alignment-foundation`)
1. `f366f0db` — Versioned curriculum reference register (`v1.0.0`), 9-project Art Studio matrix, reusable metadata schema doc, authoring guide extensions, module roadmap & latency investigation.
2. `38db99db` — **P2A-075 Reconciliation:** Reclassified all overstated activity-level mappings (`B8.4.2.1.2`, `B7.4.2.1.1`, `2.3.1.CS.1 / 2.3.1.LI.3` on Projects 7 & 9, `1.3.1.CS.1 / 1.3.1.LI.3` on Project 9, `B7.2.1.1.4` on Project 5) to `partial` with explicit gap evidence, verified zero remaining `direct` overstatements, and added the 3-tier Cumulative Curriculum Coverage Framework (Activity-Level → Module-Level → Platform-Wide Cumulative).

### Engineering Refinement Branch (`perf-sec/p2a074-python-artstudio-refinement`)
1. `62d9e163` — Initial machine-readable `CurriculumMetadataV1` JSON Schema, standalone validator & legacy compatibility tests.
2. `ef3caab0` — **P2A-074** hybrid JS-bridge capability restriction + aggregate `WebAssembly.Memory` & resizable/transferable `ArrayBuffer` accounting.
3. `fa12dbd5` — **P1** single-slot clean standby sandbox & **P2** `sys.meta_path` lazy shim loading.
4. `ac2423f8` — **U1** pure synchronous `execResult` derivation & **U2** active-tab lazy code emission in `ArtCodingStudio.tsx`.
5. `9fee9c85` — TypeScript ratchet fix in `curriculum-metadata.test.ts`.
6. `9b59bec6` — **P2A-076 Complete:** Exact JSON Schema ↔ TS validator parity, registered document editions/SHA-256 digests/PDF page bounds, separated `citationVerificationStatus` vs `coverageVerificationStatus` + `coverageJustification`, enrichment forbidden in `verifiedAlignments`, authoring-time CLI (`scripts/lessons/validate-curriculum-metadata.ts`, `npm run validate:curriculum-metadata`), and optional publish-time integration (`scripts/lessons/publish-lesson.ts` → `assertValidLessonCurriculumMetadata`).
7. `9fa0957d` — Comprehensive P1 single-slot standby lifecycle & isolation regression test suite (`src/lib/coding-platform/python-standby.test.ts`).
8. `903cdcca` — Fixed template-literal quote escaping in `WORKER_SOURCE` + permanent `new Function(PYTHON_WORKER_SOURCE_FOR_TESTS)` JS parse guard.
9. `46b25a56` — **Real-Chromium Finding Closed:** Added first-position `sys.meta_path.insert(0, _GamBridgeBlocker())` inside `_gam_install_guard()` to close `importlib.import_module('js')` (which bypassed `sys.addaudithook('import')`).

---

## 2. P2A-074 Real-Browser Security & Compatibility Evidence

### 2.1 Real-Browser Chromium 159 Security Suite (`9 / 9` Passed)
Executed in Playwright `1.65.1` Chromium 159 against bundled `refined-runner.mjs` (`46b25a56`) with real Pyodide `0.25.1`:
- `direct import js` → **BLOCKED** (`ImportError: JavaScript bridge module 'js' is disabled in the GAM EDU Python sandbox.`)
- `indirect __import__('js')` → **BLOCKED** (`ImportError`)
- `importlib.import_module('js')` → **BLOCKED** (`ImportError` via first-position `_GamBridgeBlocker` in `sys.meta_path`)
- `cached sys.modules.get('js')` & `sys.modules.get('pyodide_js')` → **`None` (`HIDDEN_OK`)**
- `import pyodide_js` → **BLOCKED** (`ImportError`)
- `import _pyodide_core` → **BLOCKED** (`ImportError`)
- `import pyodide.ffi` → **BLOCKED** (`ImportError`)
- `bytearray(300_000_000)` (WASM 256 MiB ceiling) → **BLOCKED** (`MemoryError`)
- Clean recovery after `MemoryError` (`print("RECOVERED", 6 * 7)`) → **PASS** (`RECOVERED 42`)

### 2.2 Bounded V8 JS-Realm Defense-in-Depth Probes (`10 / 10` Passed)
Executed directly against the extracted worker guard code in Node.js v24 V8:
- Single `Uint8Array(70 MiB)`, cumulative `3 × 50 MiB ArrayBuffer`, resizable `ArrayBuffer({ maxByteLength: 100 MiB })`, `ArrayBuffer.prototype.resize()` past 128 MiB cumulative cap, `ArrayBuffer.prototype.transfer(80 MiB)`, `ArrayBuffer.prototype.transferToFixedLength(80 MiB)`, `.prototype.constructor` escape, aggregate `WebAssembly.Memory` (`3 × 2000` pages > 256 MiB), and `WebAssembly.Memory.prototype.grow(4050)` → **ALL 9 BLOCKED (`RangeError`)**.
- Legitimate `Uint8Array(8 MiB)` → **ALLOWED** (`8388608` bytes).

### 2.3 Reconciled Content Inventory & Real-Chromium Compatibility Sweep
Reconciled directly from TypeScript source (`src/lib/python-academy-data.ts`, `src/lib/python-ch8-missions.ts`, `src/lib/logic-lab-data.ts`):
- **Core Python Academy (`PYTHON_ACADEMY_CURRICULUM`):** **`63` lessons** across 9 phases (`IGCSE_CH8_PYTHON_PHASE` is separate, not nested inside `PYTHON_ACADEMY_CURRICULUM`).
- **Cambridge IGCSE Chapter 8 (`IGCSE_CH8_PYTHON_PHASE`):** **`9` additional challenges** (`72` combined Python Academy + Ch8 lessons).
- **Logic Lab (`CURRICULUM`):** **`43` missions** (block-based puzzles; `availableBlocks` are scrambled learner puzzles).
- **Cheat Sheets (`PYTHON_CHEAT_SHEETS`):** **`16` cheat sheets**.

**Real-Chromium Execution Results (Pyodide `0.25.1` under P2A-074 + P2 lazy shims):**
- **NumPy 1M int64 sum (`np.sum(np.arange(1000000, dtype=np.int64))`):** **PASS** (`499999500000`, `4,079 ms` incl. package load).
- **Matplotlib PNG render (`plt.plot` + `Agg` PNG base64 export):** **PASS** (`7,999 ms` incl. package load).
- **Lazy shims via `sys.meta_path` (`pygame`, `pygame.sprite`, `pygal`, `django.db`, `pizza`, `car`, `full_names`, `accountant`):** **PASS** (`SHIMS_OK`).
- **Sample files (`alice.txt`, `students.csv`, `numbers.json`):** **PASS** (`FILES_OK`).
- **Cambridge IGCSE Chapter 8 (`9` challenges):** **`9 / 9` PASS** (`0` MemoryErrors, `0` bridgeErrors).
- **Core Python Academy (`63` lessons):** **`63 / 63` PASS** (`0` MemoryErrors, `0` bridgeErrors).
- **Logic Lab (`43` block sets executed for memory/bridge safety):** **`0` MemoryErrors, `0` bridgeErrors** *(note: Logic Lab stores scrambled `availableBlocks` rather than pre-ordered solution scripts, so non-zero syntax exits are expected when executing raw scrambled blocks)*.

### 2.4 Remaining Cross-Browser Verification Note
- **WebKit 27.2 (Windows Playwright):** Timed out waiting on the local ES-module test page (`page.waitForFunction: Timeout 20000ms exceeded`); **Firefox** was not installed in local scratch. Both **WebKit** and **Firefox** are covered by CI job `e2e-python-sandbox` (`--project=chromium --project=firefox --project=webkit`) via `workflow_dispatch`.

---

## 3. Before-and-After Python Performance Measurements (Real Chromium 159)

Measured on the same machine in identical fresh Chromium 159 contexts (`sum(range(200000))`, real `cdn.jsdelivr.net/pyodide/v0.25.1/full/`):

| Scenario | Baseline (`5c9edb2a`) | Refined (`46b25a56`, P1+P2) | Budget (`<= 3,000 ms` warm) |
|---|---|---|---|
| **Cold-cache boot** (first run, fresh context) | `1,897–3,411 ms` | `1,662–4,098 ms` | **Pass** (`<= 15,000 ms`) |
| **Warm-cache on-demand** (`standby=false`, 3 runs median) | `1,237–2,377 ms` | `1,848–2,608 ms` | **Pass** (`<= 3,000 ms`) |
| **Standby-ready execution** (`standby=true`, 3.8s think time, 3 runs median) | *N/A (no standby)* | **`20–39 ms`** (`[22,15,20]` / `[39,38,57]`) | **Pass (~60× faster Run-click)** |
| **Execution before standby ready** (`400 ms` mid-boot promotion) | *N/A* | **`1,630–2,239 ms`** (`ok: true`, 0 duplicate iframes) | **Pass** (`<= 3,000 ms`) |
| **Main-thread JS heap (Chromium)** | — | `9.5 MiB` | Healthy |
| **Decoded response bytes (`resp.body()`, 5 files/boot)** | `~12.56 MiB` uncompressed (`~5.13 MiB` gzip wire) | `~12.56 MiB` uncompressed (`~5.13 MiB` gzip wire) | *Note: `resp.body()` includes browser disk-cache hits; opaque-origin iframe cache-partition wire verification remains open for CI network-trace audit.* |

*Honest accounting:* P1 shifts worker boot into learner edit/think time without weakening per-run destruction (`P2A-033`); total background initialization time (~1.8–2.6 s) still occurs once per run when standby is eligible, and standby is automatically disabled on low-memory (`deviceMemory <= 2`), `saveData`, and hidden tabs.

---

## 4. Before-and-After Art Studio Performance Measurements (Real Chromium 159, U1+U2)

Measured side-by-side (`baseline-art.js` from `5c9edb2a` vs `refined-art.js` from `ac2423f8`, production minified React builds, identical Chromium 159 binary, 8 project switches + Step/Run/Pseudocode/Python/Restore Starter/Export PNG/Undo):

| Viewport | CPU Throttle | Baseline Switch `proc p50/p95` | Refined Switch `proc p50/p95` | Baseline Switch `paint p50/p95` | Refined Switch `paint p50/p95` | Paint Delta (`p50` / `p95`) |
|---|---|---:|---:|---:|---:|---|
| **`mobile-360x640`** | `1×` | `0.2 / 0.7 ms` | `0.1 / 0.9 ms` | `31.1 / 32.6 ms` | **`29.4 / 31.4 ms`** | `-5.5%` / `-3.7%` |
| **`mobile-360x640`** | **`4×`** | `0.8 / 6.2 ms` | `0.6 / 3.8 ms` | `53.9 / 107.9 ms` | **`32.0 / 46.5 ms`** | **`-40.6%` / `-56.9%`** |
| **`tablet-768x1024`** | `1×` | `0.2 / 0.7 ms` | `0.2 / 1.9 ms` | `31.0 / 32.5 ms` | **`29.7 / 31.5 ms`** | `-4.2%` / `-3.1%` |
| **`tablet-768x1024`** | **`4×`** | `0.5 / 2.6 ms` | `0.6 / 4.2 ms` | `39.3 / 60.2 ms` | **`30.0 / 47.6 ms`** | **`-23.7%` / `-20.9%`** |
| **`desktop-1280x800`** | `1×` | `0.2 / 0.8 ms` | `0.2 / 0.7 ms` | `30.7 / 31.9 ms` | **`30.5 / 31.6 ms`** | `-0.7%` / `-0.9%` |
| **`desktop-1280x800`** | **`4×`** | `0.6 / 4.6 ms` | `0.6 / 5.8 ms` | `36.2 / 65.8 ms` | **`30.7 / 74.0 ms`** | **`-15.2%` p50** |

- **All actions verified:** `Step`, `Run`, `Pseudocode`, `Python`, `Restore Starter`, `Export PNG`, and `Undo` completed at `~28.9–31.7 ms` (the 2-frame 60 Hz floor) with identical `249`-char code output.
- **U3 Decision:** Deferred — `mobile-360x640` 4× CPU project switch is now `32.0 ms p50 / 46.5 ms p95` (>5× faster than the `<= 250 ms` budget), so full component refactoring is unnecessary.

---

## 5. Regression Suite, Production Build, TypeScript Ratchet & CI Readiness

- **Targeted Vitest Regression Suite:** All **31 test files / 297 tests PASS** (initial parallel run under 4-worker Chromium load hit 3 transient 5000ms timeouts; re-running `architecture-boundaries.test.ts` + `ArtCodingStudio.test.tsx` cleanly without Chromium contention passed **100%**).
- **Production Build (`npm run build`):** **Exit 0** (`157/157` static pages compiled in `28.3 s`; Shared First Load JS = **`103 kB`** `<= 105 kB`; `/narrated-lessons/art-studio-pilot-preview` = **`2.79 kB` / `110 kB`**).
- **TypeScript Ratchet:** **`0` new TypeScript errors** across all added/modified refinement files (`python-runner.ts`, `ArtCodingStudio.tsx`, `curriculum-metadata.ts`, `curriculum-metadata.test.ts`, `python-standby.test.ts`, `validate-curriculum-metadata.ts`, `publish-lesson.ts`). *(Local `tsc-report.mjs --ratchet` reported 417 vs 351 solely because `@playwright/test` is absent from the main repo's local `node_modules` junction, producing 66 `TS2307` errors in unmodified `tests/e2e/*.spec.ts`; CI's `npm ci` resolves all 66.)*
- **CI Workflow Readiness (`.github/workflows/foundation-verification.yml`):** Push trigger only watches `fixed-version` and `student-enrichment-step5h-art-coding-foundation`, **not** `perf-sec/p2a074-python-artstudio-refinement`. However, `workflow_dispatch` is already configured and line 119 enables **all 5 CI jobs** (`verify`, `e2e-physics-workbench`, `rules`, `e2e-python-sandbox`, `e2e-python-sandbox-adversarial`) on `workflow_dispatch`. After owner push from a trusted Git terminal, trigger all 5 jobs via:
  ```powershell
  gh workflow run foundation-verification.yml --ref perf-sec/p2a074-python-artstudio-refinement
  ```

---

## 6. Residual Risks & Unavoidable Browser Limitations

1. **Plain JS Heap / Process Working Set:** Browsers do not expose OS `RLIMIT_AS` to Web Workers; plain JS object/string allocations and browser compositor/working-set overhead remain bounded by Layer 1 bridge blocking (`_GamBridgeBlocker` + `sys.addaudithook` + `sys.modules` stashing), the 256 MiB aggregate WASM ceiling, `timeoutMs` (`8,000 ms`), unconditional per-run worker/iframe destruction (`P2A-033`), and process OOM limits.
2. **WebKit & Firefox Real-Browser Verification:** Must be confirmed via CI `e2e-python-sandbox` (`workflow_dispatch`) after owner push.
3. **Local TLS Trust:** `git push` remains blocked locally by Windows Schannel `SEC_E_UNTRUSTED_ROOT (0x80090325)`; TLS verification was never disabled.
