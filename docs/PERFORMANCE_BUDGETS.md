# GAM EDU Student Enrichment — Measurable Performance & Resource Budgets

**Status:** Baseline budgets defined prior to acceptance measurement (Phase A parallel governance deliverable).  
**Scope:** Student Enrichment routes (`/dashboard/coding-club`, `/narrated-lessons/*`, Art Studio, Python Academy, Logic Lab, Nursery Bloom) and zero-regression protection for Core School Management routes.

---

## 1. Bundle Size & Selective Loading Budgets

*Methodology note: Bundle budgets are measured from production `next build` / `next start` gzipped wire transfers with cache disabled. Separate budgets govern (a) the largest individual lazy chunk and (b) total additional lazy module scripts. A `+0.0 kB` delta on core routes is NOT claimed without a comparable pre-change baseline build; instead, core-route isolation is enforced via zero direct/transitive imports (`architecture-boundaries.test.ts`).*

| Metric | Budget | Verification Method |
|---|---|---|
| Core school management routes (`/dashboard`, `/dashboard/accounts`, `/dashboard/academics`, `/dashboard/students-v3`) | **Zero** direct or transitive imports of enrichment / Pyodide / Art Studio modules *(no numerical `+0.0 kB` delta claimed without a comparable pre-change baseline build)* | `architecture-boundaries.test.ts` & `npm run build` route table |
| Shared `First Load JS` chunk | **`<= 105 kB`** gzipped (measured on `96a185cd`: `103 kB`) | `npm run build` output |
| Lazy-loaded preview route shell (`/narrated-lessons/art-studio-pilot-preview`) | **`<= 10 kB`** route JS, **`<= 120 kB`** First Load JS (measured on `96a185cd`: `2.79 kB` / `110 kB`) | `npm run build` output |
| **Largest individual lazy chunk** (`ArtCodingStudio` via `next/dynamic`, `ssr: false`) | **`<= 35 KiB`** gzipped (measured on `96a185cd`: `23.8 KiB` gzip / `20.3 KiB` brotli) | `npm run build` chunk manifest / browser Network tab |
| **Total additional lazy module scripts** (Art Studio page delta over baseline shell) | **`<= 175 KiB`** gzipped additional scripts (measured on `96a185cd`: `154.3 KiB` gzip over `354.6 KiB` baseline; `507.5 KiB` total; `55.1 KiB` CSS) | Production `next start` Network waterfall (cache disabled) |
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

## 3. Interaction Responsiveness Budgets (Reconciled Methodology)

*Measurement methodology: We separate (a) **synchronous engine compute** (`executeArtProgram` + `gradeArtProgram` wall time in JS) from (b) **end-to-end UI interaction-to-two-frames latency** (click/tap -> React state commit -> two `requestAnimationFrame` paints at `360×640` touch emulation in Chromium Playwright, which inherently includes 2 frame intervals ≈ 33 ms at 60 Hz plus DOM reconciliation).*

| Metric | Budget | Measured (`96a185cd`) / Target |
|---|---|---|
| Art Studio synchronous engine compute (`executeArtProgram` + `gradeArtProgram`, up to 2,000 steps) | **`<= 50 ms`** per run | `3.4 ms` median for 2,000-step nested loop (deterministic AST) |
| Art Studio end-to-end UI interaction-to-two-frames (`360×640` touch, **1× CPU**) | **`<= 100 ms` median** | `~65 ms` median across add/move/undo/redo/switch/step/run |
| Art Studio end-to-end UI interaction-to-two-frames (`360×640` touch, **4× CPU throttle**) | **`<= 250 ms` median** (`<= 300 ms` max) | `145–242 ms` median, `255 ms` max |
| Art Studio pathological AST guard (`360^4` nested empty repeat) | **`<= 100 ms`** termination with explicit error | `1.5 ms` (`turtle-engine.test.ts`, `P2A-001`) |
| Python user cancellation (`stopPython(runId)` during boot, active run, or queued run) | **`<= 100 ms`** promise resolution to `stoppedByUser: true` without aborting sibling queued runs (`P2A-065`) | `python-lifecycle.test.ts` & real-browser `C1-C9` |

---

## 4. Maximum Execution Resource Consumption Budgets

| Resource | Hard Budget | Enforcement Layer |
|---|---|---|
| Art Studio AST nodes / repeat nesting / loop iterations / segments | `120` nodes / `4` levels / `20,000` iterations / `2,000` segments | `ART_STUDIO_LIMITS` in `turtle-engine.ts` |
| Python code / stdin / validation input lengths | `100,000` / `50,000` / `20,000` chars | `PYTHON_SANDBOX_LIMITS` in `python-runner.ts` |
| Python output accumulation (`stdout`, `stderr`, `consoleOutput`) | **`<= 200,100` chars per stream** (with single truncation marker) | Worker byte-stream writers + host `cleanResult` |
| Python execution timeout / package pre-start timeout | `8,000 ms` default execution / `25,000 ms` pre-start | Host timers + worker destruction |
| Python WebAssembly linear memory ceiling (`P2A-062`) & JS-bridge buffer ceiling (`P2A-074`) | **`<= 256 MiB`** WASM linear memory (`4096` pages, permanent non-writable clamp) + **`<= 64 MiB`** single / **`<= 128 MiB`** cumulative JS `ArrayBuffer`/TypedArray allocation per learner run | Permanent `WebAssembly.Memory` clamp + sealed `ArrayBuffer`/TypedArray constructor proxies (plus `.prototype.constructor` sealing). *Residual risk: plain JS heap strings/objects have no browser `RLIMIT_AS` and remain bounded by `timeoutMs`, unconditional worker recycling, and browser process limits; OS-level hard RAM isolation requires a server-side containerized runner.* |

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
