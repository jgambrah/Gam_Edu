# GAM EDU Student Enrichment — Measurable Performance & Resource Budgets

**Status:** Baseline budgets defined prior to acceptance measurement (Phase A parallel governance deliverable).  
**Scope:** Student Enrichment routes (`/dashboard/coding-club`, `/narrated-lessons/*`, Art Studio, Python Academy, Logic Lab, Nursery Bloom) and zero-regression protection for Core School Management routes.

---

## 1. Bundle Size & Selective Loading Budgets

| Metric | Budget | Verification Method |
|---|---|---|
| Core school management routes (`/dashboard`, `/dashboard/accounts`, `/dashboard/academics`, `/dashboard/students-v3`) | **`+0.0 kB`** shared JS regression; zero enrichment/Pyodide/Art Studio imports | `npm run build` route table comparison |
| Shared `First Load JS` chunk | **`<= 105 kB`** gzipped (current: `103 kB`) | `npm run build` output |
| Lazy-loaded preview route shell (`/narrated-lessons/art-studio-pilot-preview`) | **`<= 10 kB`** route JS, **`<= 120 kB`** First Load JS (measured on `96a185cd`: `2.79 kB` / `110 kB`) | `npm run build` output |
| Dynamically imported `ArtCodingStudio` client lazy chunk (`next/dynamic`, `ssr: false`) | **`<= 35 kB`** gzipped client chunk (loaded only on Art Studio / Coding Hub tab activation; `0 B` on core routes) | `npm run build` chunk manifest / browser Network tab |
| Inactive Coding Hub tabs (`Art Studio`, `Guided Pilots`, `Logic Lab`, `Python Academy`, `SQL Lab`) | **`0 bytes`** downloaded until tab activated (`next/dynamic` `ssr: false`) | Network waterfall / code-split check |

---

## 2. Cold & Warm Initialization Budgets

*Note: Simulated network profiles are strictly labeled as simulated and are NEVER represented as measured Ghanaian school-network conditions.*

| Metric | Budget | Test Condition |
|---|---|---|
| Art Studio (`turtle-engine` AST interpreter) cold ready | **`<= 300 ms`** | Desktop & mid-tier mobile emulation; zero external CDN |
| Pyodide `0.25.1` cold boot (unthrottled CI / >= 4 Mbps) | **`<= 15 s`** | Fresh browser context, 5.37 MB wire assets |
| Pyodide `0.25.1` cold boot (simulated `1.2 Mbps` constrained link) | **`<= 45 s`** | Controlled local HTTPS throttle with real HTTP cache |
| Pyodide `0.25.1` cold boot (simulated `0.8 Mbps` constrained link) | **Succeeds within `<= 120 s` hard cap** via streaming progress + 1 controlled cached retry | Controlled local HTTPS throttle (`P2A-052`) |
| Pyodide warm subsequent run (unconditional worker recycle, cached assets) | **`<= 3.0 s` median**, **`0` repeat CDN network bytes** | 20 sequential runs, real browser HTTP cache |

---

## 3. Interaction Responsiveness Budgets

| Metric | Budget | Target |
|---|---|---|
| Art Studio block edit / Undo / Redo / Step response | **`<= 50 ms`** per interaction | 60 fps visual feedback; deterministic AST execution |
| Art Studio pathological AST guard (`360^4` nested empty repeat) | **`<= 100 ms`** termination with explicit error | `turtle-engine.test.ts` (`P2A-001`) |
| Python user cancellation (`stopPython(runId)` during boot, active run, or queued run) | **`<= 100 ms`** promise resolution to `stoppedByUser: true` without aborting sibling queued runs (`P2A-065`) | `python-lifecycle.test.ts` & real-browser `C1-C9` |

---

## 4. Maximum Execution Resource Consumption Budgets

| Resource | Hard Budget | Enforcement Layer |
|---|---|---|
| Art Studio AST nodes / repeat nesting / loop iterations / segments | `120` nodes / `4` levels / `20,000` iterations / `2,000` segments | `ART_STUDIO_LIMITS` in `turtle-engine.ts` |
| Python code / stdin / validation input lengths | `100,000` / `50,000` / `20,000` chars | `PYTHON_SANDBOX_LIMITS` in `python-runner.ts` |
| Python output accumulation (`stdout`, `stderr`, `consoleOutput`) | **`<= 200,100` chars per stream** (with single truncation marker) | Worker byte-stream writers + host `cleanResult` |
| Python execution timeout / package pre-start timeout | `8,000 ms` default execution / `25,000 ms` pre-start | Host timers + worker destruction |
| Python WebAssembly linear memory ceiling (`P2A-062`) | **`<= 256 MiB`** (`4096` WASM pages; Stage 1 proven via `env.memory` import on Pyodide `0.25.1`) | Worker `WebAssembly.Memory` max pages clamp during `loadPyodide()` (NOT JS heap / timeout) |

---

## 5. Database & AI Cost Budgets

| Operation | Firestore Reads | Firestore Writes | AI Credits |
|---|---|---|---|
| Art Studio execution, grading, Free Draw, PNG export, preview route | **`0`** | **`0`** | **`0`** |
| Python Academy / Logic Lab / Guided Pilots code execution & checking | **`0`** | **`0`** | **`0`** |
| Mission / lesson completion save (authenticated student only) | `0` extra | **`<= 1`** `setDoc(..., { merge: true })` per completion | **`0`** |
| Paid AI actions (e.g. Learning Analytics `P2A-039`) | Ledger transaction only | **`1`** idempotent ledger debit + **`1`** completion/refund update | Exact fixed server price (`10`) |

---

## 6. Low-Cost Mobile Device & Constrained Network Budgets
- **Viewport & touch accessibility:** `0` horizontal overflow at **`360×640`**, **`360×800`**, and **`320 px`** floor widths (plus `390px`, `768px`, and desktop); all primary interactive controls `>= 44×44 px` (WCAG AAA touch target).
- **Low-memory devices (2–4 GB RAM):** Unconditional worker recycling reclaims linear memory *between* runs; within-run protection is enforced by the `256 MiB` `WebAssembly.Memory` ceiling (`P2A-062`), with total page memory (JS + WASM) kept bounded and verified via bounded `<= 320 MiB` allocation tests (never multi-GB).
- **Constrained networks:** Real streaming download progress (`onPythonStatus` + `PythonRuntimeStatusBanner`) with live MB feedback, scoped `Cancel`, and at most 1 controlled retry using browser HTTP cache.
