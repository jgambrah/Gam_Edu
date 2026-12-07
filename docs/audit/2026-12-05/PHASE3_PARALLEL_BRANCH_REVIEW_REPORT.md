# Phase A targeted verification — parallel branch `e294bfdb`, regression tests, release evidence

Auditor: Claude. Parallel branch `e294bfdb45d943d9d898251cab59e49fe00c3ec9` (`origin/student-enrichment-step5h-phase-a-security-perf`), one commit on top of the frozen Phase A candidate `45653336`; 7 files changed (`next.config.ts`, `coding-club/page.tsx`, `scratch-embed-policy.ts` and test, three documents). I edited none of Gemini's files; everything ran in a throwaway worktree with an ungated harness page. **This is not the integrated candidate** (the Phase A corrections for P2A-064/065/066 are not in it), so nothing here is an acceptance of Phase A. No merge, deployment, seeding, publication or promotion. Student Enrichment remains Under Construction. Financial workstream untouched.

## 1. Verdicts (what is and is not accepted)

| Area | Verdict |
|---|---|
| **Engineering acceptance** | **Not yet.** Open blockers: P2A-064 (360 px reflow), P2A-065 (cancel scope), P2A-062 (memory cap, High, design now proven feasible, not implemented), P2A-061 hardening is good but not yet integrated. The mathematics engine, grader, Python correspondence and CI (five jobs on `45653336`) are accepted. |
| **Educational acceptance** | **Not accepted (first rater).** 10 of the 15 assessed dimensions fail the threshold (the 16th, learner testing, is not assessed); see `PHASE3_ART_STUDIO_FIRST_RATER_ASSESSMENT.md`. Expert rubric only; no learner testing. |
| **Performance acceptance** | **Not assessed.** Budgets are defined, nothing is measured at a frozen candidate; no build was run. |
| **Production release readiness** | **Not ready.** Student Enrichment stays Under Construction; outstanding release evidence in section 6. |

## 2. P2A-061 — hardened TurboWarp embed, tested in real browsers

Evidence: `evidence/turbowarp-embed-verify.e294bfdb.txt`, `turbowarp-embed-verify.mjs`, screenshots `art-ui-shots/e294bfdb-turbowarp-*.png`. The harness page imports the real policy constants and renders the exact iframe attributes; it runs against the live `turbowarp.org` embed.

| Test | Chromium 159 | WebKit (Playwright) | Firefox |
|---|---|---|---|
| Rendered attributes: `sandbox="allow-scripts allow-same-origin"`, `allow` denies camera, microphone, midi, geolocation, payment, usb, `referrerpolicy="no-referrer"` | PASS | PASS | unavailable (would not launch here) |
| Embed still loads and renders (2 canvases, title "Embedded Project - TurboWarp") | PASS | PASS | - |
| Camera and microphone denied inside the embed | PASS (feature policy false, `getUserMedia` refused) | PASS, but weak: `mediaDevices` was undefined (`TypeError`), so this shows the API is absent, not that the policy blocked it | - |
| Embed cannot navigate or read the parent | PASS | PASS | - |
| Embed cannot open popups | PASS | PASS | - |
| Referrer not leaked | PASS | PASS | - |
| Route header: `/dashboard/coding-club` returns one `Permissions-Policy: camera=(), microphone=(), midi=(), geolocation=(), payment=(), usb=()` (no duplicate despite two matching rules) | PASS (curl on the dev server) | - | - |

Policy module: 3 curated project ids; a student can embed only those; teacher and admin roles may enter any numeric id or an `https` link; non-https links are refused. Remaining issues:
* **Fullscreen is lost** (`allowFullScreen` removed and `allow` has no `fullscreen`): `document.fullscreenEnabled` is false inside the embed in both browsers. Low compatibility regression; add `fullscreen` to `allow` or accept it knowingly (P2A-071).
* The role check is client-side only (`useRole()`); the embed is a public third-party page, so there is nothing server-side to enforce, but a student can change the iframe source in developer tools. Acceptable for an external embed, worth saying plainly.
* No `Content-Security-Policy` `frame-src` or `X-Frame-Options` yet. Not required by the finding, but a `frame-src` allow-list would make the curated list enforceable by the browser.
* The 3 curated project ids were not individually reviewed for content (they load; the content is third-party and can change).
Verdict: the hardening works as designed in two engines; P2A-061 is "partially resolved, pending integration and the items above". Re-run on the integrated SHA.

## 3. Performance budgets review (`docs/PERFORMANCE_BUDGETS.md`)

Good: budgets are numeric, tied to a verification method, and simulated networks are labelled as simulated. Issues:
1. The "current" figures (shared First Load JS 103 kB, preview shell 2.76 kB / 110 kB) are stated, not evidenced; I did not run a production build (time-box). I will measure at the integrated SHA.
2. **No budget for the Art Studio chunk itself**, which is the real cost; the 10 kB budget covers only the route shell.
3. The mobile budget uses 360×800; the realistic low-cost device is shorter and narrower. Add 360×640 and a 320 px floor (the 360 px failure was found at 640).
4. Warm Pyodide run median "at most 3.0 s": I measured about 2.5 s per run with a warm cache, so headroom is about 0.5 s; set it from a 20-run measurement on a throttled CPU, not from one machine.
5. Cancel "at most 100 ms" is consistent with my observation (the stop took about 20 ms) but the budget is silent on cancelling a queued run, which is exactly the P2A-065 case.
6. The memory ceiling (256 MiB) has no evidence for legitimate workloads; see section 4.
7. Missing: a budget for total page memory (JS plus WebAssembly) on a 2 to 4 GB device, an interaction-latency method for the Art Studio on 4× CPU throttling, and a stated measurement protocol (n, percentile, machine).
8. Section 6 says "Unconditional worker recycling guarantees linear memory reclamation": true between runs, not within one run; the sentence should not be read as protection (the same file says so under P2A-062).

## 4. P2A-062 — Python memory: feasibility design review and safe tests

Gemini's design (Option A: cap an imported memory; Option B: custom build) is sound and the staged plan is right. I ran its Stage 1 and a bounded Stage 2 prototype:
* **Stage 1 (read-only, no allocation):** `pyodide.asm.wasm` 0.25.1 (sha256 `aa920641c032…`, 9,002,149 bytes) **imports `env.memory`** with minimum 320 pages (20 MiB) and **maximum 32,768 pages (2 GiB)**. It does not define its own memory. So Option A is viable and Option B (a custom build) is **not needed**. `evidence/pyodide-wasm-memory-inspect.txt`.
* **Stage 2 prototype (standalone worker, not the application sandbox):** wrap `WebAssembly.Memory` before `loadPyodide` so the maximum is clamped to 128 MiB. Chromium and WebKit: boot OK; allocating 20 and 100 MiB succeeds; allocating 200 MiB raises a clean Python `MemoryError`; the worker keeps working afterwards. The largest attempt was 200 MiB, so no school-scale memory was used. `evidence/worker-memory-cap-prototype.{chromium,webkit}.txt`.
* **Not yet shown:** (a) legitimate workloads under the chosen ceiling (all 72 lessons, 43 missions, numpy and matplotlib); choose the ceiling from the measured peak, not from a guess; (b) Firefox; (c) a learner reaching memory through `js` (`js.Uint8Array.new(...)` or a second `WebAssembly.Memory`), which the runner detects and recycles but only after the allocation; I will test that bypass with a bounded size (at most 200 MiB) once the cap exists; (d) the cap must be installed in the production worker source before the Pyodide script runs and must be re-checked by the adversarial gate.
* **Safe test method:** the ceiling is a parameter; tests set it to 128 MiB and allocate 200 MiB, once per browser; never above 256 MiB; assert `MemoryError` within a few seconds, the sandbox recycled, the next run succeeds; record process memory before and after. No test allocates a gigabyte. The recommendation to keep P2A-062 at High stands until the cap is implemented and passes.

## 5. Roadmap reconciliation (`GEMINI_DEVELOPMENT_ROADMAP.md` at `e294bfdb`)

| Decision from the coordinator | State |
|---|---|
| Grid Navigator mandatory | **Restored**, in Phase D (bundled with Logic Lab). The accepted reference ranked it priority 1; putting it in Phase D delays it behind Phases B and C: an owner sequencing decision |
| Scratch-style Game Zone as a strategic objective, subject to approval and feasibility | **Done**: Phase E is "GATED" with a feasibility and explicit owner approval gate |
| Nursery Bloom distinct from turtle coding | **Done** (`src/app/dashboard/nursery-bloom` exists) |
| Existing trace contract preserved in Phase A | **Still not stated** |
| Explicit approval for later major extensions | **Stated only for Phase E**; Phases B to D are not marked as needing approval |
| Stale status reconciled | **Mostly**: 5F and 5G now "IMPLEMENTED"; I did not re-verify 5F, and 5G rests on the green `e2e-physics-workbench` job |
| Unused dependencies | **Verified**: zero imports of blockly, react-blockly, p5 and the two blockly field packages in `src`, `scripts`, `tests` (my search) |
P2A-063: mostly addressed; two text edits remain.

## 6. Prepared regression tests for P2A-064, 065, 066 (and 067)

`evidence/phaseA-regression-p2a064-066.mjs` run on `e294bfdb` (output `phaseA-regression-p2a064-066.e294bfdb.txt`): **all five tests fail today, as intended**, so they detect the defects.
* R64: no element extends past the viewport at 320 and 360 px (53 and 76 elements do).
* R65: cancelling the active run by its own id leaves queued runs executing (today no run id is available and all three runs stop). The script needs the fixed API; it uses `onRunId` and falls back to reporting the legacy behaviour; adapt the one line to Gemini's final name.
* R66a: the preview page does not claim "Zero-auth" while the construction gate blocks signed-out visitors.
* R66b: every item that mentions Ghanaian designs carries a named source (0 of 6 today).
For P2A-067 (Kente band span) the check is arithmetic: tile width plus the last x start must equal the stated span; to be added with the content fix.

## 7. Release evidence register (maintained; unavailable is not passed)

| Evidence | State |
|---|---|
| Firestore rules emulator, list-query tests | Unavailable locally (no Java); CI `rules` job success on `45653336`, status only |
| Authenticated workflows | Unavailable |
| Firestore-authored content verification | Outstanding |
| Physical-device testing | Outstanding |
| Real Safari | Outstanding (WebKit is a proxy) |
| Firefox | Unavailable on this machine; CI `e2e-python-sandbox` covers Firefox at `45653336` (status only) |
| Manual screen reader | Outstanding |
| Learner testing | Outstanding |
| NaCCA and Cambridge alignment documents | Outstanding (not supplied) |
| Performance measurements at a frozen candidate | Outstanding |
| Financial integrity workstream | Separate and unchanged (P2A-036 and the read-only P2A-039 assessment await the owner) |

## 8. Findings changed or added

New: **P2A-067** Kente band prediction states the wrong span (Medium); **P2A-068** Adinkra symmetry claim unsourced and likely inaccurate (Medium); **P2A-069** hexagon "honeycomb" extension overclaim (Low); **P2A-070** no curriculum alignment evidence (Medium, owner decision); **P2A-071** hardened embed loses fullscreen (Low); **P2A-072** every experiment hint states the answer (Medium); **P2A-073** reading level and progression proxies above tier for some projects (Low). Updated: P2A-061 partially resolved pending integration; P2A-062 feasibility proven (memory is imported); P2A-063 mostly addressed; P2A-064 to P2A-066 regression tests prepared and failing as expected. Registers: `PHASE2_DEFECT_REGISTER.csv` 73 findings, `CONSOLIDATED_DEFECT_REGISTER.csv` 131 rows.

## 9. Next, when the integrated candidate SHA arrives

Run the five regression tests, the embed test, the cancel test with the real API, the reflow and touch checks, the memory cap tests (if implemented), a production build for the budget figures, schema and authoring-kit compatibility, and confirm the five CI jobs on that exact SHA. Reuse the accepted oracle, correspondence and golden results only if the engine, projects and runner files are unchanged (diff check first).
