# GAM EDU — Phase A Corrective Iteration 3: Security, Compatibility & Cost-Control Dispositions

**Branch:** `phase-a/corrective-iteration-3`  
**Base:** `7b9a951bf02e4e9b94b515a39a08e07a23ee8c8a`  
**Date:** 2026-12-09  
**Author:** Gemini (Primary Developer) — prepared for Claude (Independent Auditor), ChatGPT (Technical Coordinator), and Owner review.

---

## 1. Joint Security Architecture & Threat-Model Disposition (P2A-093 & P2A-097)

| Layer | Mechanism | Enforceability | Residual Limitation |
| :--- | :--- | :--- | :--- |
| **Browser Origin & Network Boundary (Primary)** | Opaque-origin sandboxed `<iframe sandbox="allow-scripts">` (never `allow-same-origin`) + strict CSP (`default-src 'none'`, `connect-src https://cdn.jsdelivr.net/pyodide/`, `worker-src blob:`) | **Enforceable browser boundary** (Chromium, WebKit, Firefox) | Relies on browser engine sandbox integrity |
| **Result Authenticity & Lifecycle (Primary)** | Private `MessageChannel` port + per-session & per-run tokens inside private JS closure (`Object.create(null)` messages) + unconditional per-run worker/iframe destruction + hard `timeoutMs` | **Enforceable host-controlled boundary** (30/30 mandatory adversarial objectives incl. `NW1`) | Formative practice `validation` remains non-authoritative for consequential exams |
| **Worker Resource Controls (Secondary)** | Aggregate 256 MiB `WebAssembly.Memory`/`.grow()` cap, 64/128 MiB `ArrayBuffer`/TypedArray caps, and **P2A-097** permanent non-configurable `undefined` on `Worker`, `SharedWorker`, `ServiceWorker`, `BroadcastChannel`, and `importScripts` | **Enforceable for guarded APIs & nested realms** (P2A-097 independently verified by Claude in Chromium & WebKit; Firefox pending Linux CI) | Plain JS heap objects/strings have no browser `RLIMIT_AS`; bounded by bridge block, `timeoutMs`, and per-run destruction |
| **Python Import Bridge Guard (Defence-in-Depth — P2A-093 G5 Fixed)** | Native-JS `Object.freeze({ find_spec })` on `sys.meta_path[0]` + native-JS `sys.addaudithook` callback + private JS-array module stashing (`js`, `pyodide_js`, `_pyodide_core`, `pyodide.ffi`) | **Defence-in-depth** — zero Python `__closure__` cells (closes G5), zero frame-local `_stashed` dicts, survives `sys.meta_path.clear()` | Treated explicitly as defence-in-depth, NOT as a standalone substitute for browser origin/channel isolation |

---

## 2. P2A-101 — Top-Level `await` Compatibility Disposition

- **Observed Behaviour:** Moving `_run` from `pyodide.code.eval_code_async` to pure CPython `exec(compile(_src, '<exec>', 'exec'), _ns)` eliminated `pyodide.code` internals from the learner execution frame, with the side effect that bare top-level `await` raises `SyntaxError: 'await' outside function`.
- **Impact Assessment:** Standard CPython (3.11) forbids top-level `await` outside `async def`. Zero lessons in `python-academy-data.ts` (63 core lessons) and zero missions in `python-ch8-missions.ts` (9 IGCSE Ch8 challenges) use top-level `await`. `async def` functions remain valid syntax.
- **Proposed Disposition (For Coordinator Approval):** Retain pure CPython `compile`/`exec` (preserving the cleaner, smaller attack surface) and document standard-Python semantics (no bare top-level `await`) as the official GAM EDU Python execution contract.

---

## 3. Mandatory Cost-Control & Infrastructure Efficiency Assessment (Read-Only — No Config Modified)

### A. Measured / Directly Observed Cost Driver
- **Missing Vercel Deployment Filter:** Read-only inspection confirmed the repository has **no `vercel.json`** and **no `.vercelignore`**.
- **Impact:** Under Vercel's default GitHub integration, **every `git push` to any branch** (`phase-a/*`, `audit/*`, `docs/*`, `perf-sec/*`, `fix/*`, `maint/*`) automatically triggers a full 157-page Next.js cloud Preview Deployment build (~2.6–4.0 min build compute + serverless packaging + preview deployment overhead). Dozens of pushes across 8+ non-production branches during Phase A directly explain rapid consumption of the \$15 / \$20 monthly included credit.

### B. Proposed Narrowly Scoped Deployment Policy (Requires Coordinator & Owner Approval Before Implementation)
1. **Option 1 (Zero-code Vercel Dashboard — fastest, immediate):** In Vercel Project Settings → **Git → Ignored Build Step**, set:
   ```bash
   if [ "$VERCEL_GIT_COMMIT_REF" != "fixed-version" ]; then exit 0; else exit 1; fi
   ```
   *(Exit `0` = skip build; Exit `1` = proceed with build.)*
2. **Option 2 (Versioned repo config — `vercel.json`, only after Owner/Coordinator approval):**
   ```json
   {
     "git": {
       "deploymentEnabled": {
         "*": false,
         "fixed-version": true
       }
     }
   }
   ```
- **Preserves:** Live production app (`gam-it-service.app`), manual production promotion on `fixed-version`, local builds, and GitHub Actions CI. Eliminates \$100% of unnecessary preview builds on `phase-a/*`, `audit/*`, `docs/*`, `perf-sec/*`, and `fix/*`.

### C. Other Potential Cost Drivers (Distinguished as Potential, Not Measured)
- **Serverless Function & AI Routes:** `/api/grade-paper2`, `/api/narrated-lessons/ask`, `/api/narrated-lessons/pronunciation`, and `/api/proxy-image` consume Vercel function invocations + external AI/bandwidth quota when called; keep strict server-side auth, rate limits (`ask-teacher-guard.ts`), and caching.
- **Database Reads:** Dashboard views (`src/app/dashboard/*`) can generate repeated Firestore reads if not snapshot-cached or pagination-bounded.
- **Phase A Footprint:** Art Studio (`ArtCodingStudio.tsx`), Python Academy (`python-runner.ts`), and Curriculum Metadata (`curriculum-metadata.ts`) execute **100% client-side / build-time** with **zero** Vercel serverless invocations, **zero** Firestore reads/writes, and **+0.0 kB** core-route bundle overhead.
