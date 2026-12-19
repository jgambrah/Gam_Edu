# Phase A Integrated Engineering Verification: Report

Candidate: `96a185cd4ba8e95fd12aac5c1b5673e9a163a1c8` (frozen, verified in a clean detached worktree with a real `npm ci` install).
Auditor: Claude (Independent Auditor). Constraint observed: **no production merge, deployment, seeding, publication or promotion. Student Enrichment remains Under Construction.**
Harness note: the Pyodide cache route (`PYODIDE_CACHE=1`) was used for the memory and regression harnesses. The performance cold-boot test used the real jsdelivr CDN. All timings are from one machine (Intel i7-8565U, 8 logical CPUs, 16 GiB) and are not school-network measurements.

## 1. Verdicts

| Area | Verdict |
|---|---|
| Engineering (Phase A scope) | **Pass with two open items** (P2A-074 bridge bypass; P2A-071 avoidable fullscreen loss) |
| Educational | **Not yet assessed on corrected content.** Residual failures observed in the frozen candidate (section 6). Awaiting Gemini's frozen educational candidate |
| Performance | **Partially measured; no measured budget breach.** Several items unavailable (section 5) |
| Production release readiness | **Not ready.** Student Enrichment is Under Construction by owner policy; manual Vercel promotion has not occurred; educational reassessment, bridge bypass decision and outstanding release verification remain |
| Remote CI for the exact SHA | **Green.** Run 47914407460: verify, rules, e2e-python-sandbox (Chromium, Firefox, WebKit), e2e-python-sandbox-adversarial (steps 6, 7, 8 all success) and e2e-physics-workbench all completed/success |

## 2. Targeted engineering verification

| Finding | Result | Evidence |
|---|---|---|
| P2A-064 mobile reflow | **Resolved.** 0 elements beyond the viewport at 320x640, 360x640, 390x844, 768x1024, 1280x800 | `phaseA-regression-p2a064-066.96a185cd.txt` |
| P2A-065 run-specific cancel and status isolation | **Resolved.** Cancelling the active run by its own id leaves queued runs B and C executing; status events carry `runId` and the banner filters by it | same file (R65) |
| P2A-066 preview access and cultural wording | **Partly resolved.** Preview no longer claims "Zero-auth" (R66a pass). Adinkra symbol-specific claims removed. R66b still fails for 4 items: unsourced "common in Ghanaian textile and stamp design" wording and the "Kente honeycomb" extension (P2A-069) remain; the Kente band span error (P2A-067) remains | same file (R66a/R66b) |
| P2A-061 TurboWarp hardening | **Integrated and effective** in Chromium and WebKit against live turbowarp.org: loads, camera/mic/MIDI denied, no parent access, no popups, no referrer. Firefox unavailable locally (spawn error). Role gating tested at component level with a mocked role: students blocked from custom ids, teacher and admin allowed. Real Firebase authentication was not available, and the gate is client-side only | `turbowarp-embed-verify.96a185cd.txt`; `coding-club-role-enforcement.test.tsx.txt` |
| Fullscreen regression | **Avoidable.** Adding `fullscreen` to `allow` plus `allowFullScreen` restores fullscreen (`fullscreenEnabled: true`) while camera, mic, MIDI, geolocation and top navigation stay blocked in both browsers. The restriction is not a necessary security restriction (P2A-071 stays open) | `turbowarp-fullscreen-variant.96a185cd.txt` |
| P2A-021 dependency removal | **Resolved.** `npm ci` clean, no remaining imports, lockfile in sync, production build succeeds | build output, `build-route-table.96a185cd.txt` |
| P2A-063 roadmap reconciliation | **Largely addressed.** Residual: no per-extension approval wording for Phases B to D; some stale Phase A / 5H row text | roadmap review |

## 3. P2A-062 WebAssembly 256 MiB ceiling (bounded; largest single allocation attempted was 300 MiB)

Chromium and WebKit, `wasm-ceiling-verify.96a185cd.{chromium,webkit}.txt`:

- 100 MiB succeeds; a 300 MiB bytearray fails with a clean `MemoryError`; incremental 400 MiB allocation fails with a clean `MemoryError`; the next run succeeds after each (worker recycled).
- NumPy (1M element sum, exact) and Matplotlib (image returned) work under the ceiling.
- 20 sequential runs all succeed (median 2488 ms Chromium, 2495 ms WebKit).
- Academy and Logic Lab lessons: 62 of 63 Academy examples, 9 of 9 Chapter 8 and 43 of 43 Logic Lab ran with no MemoryError (`content-*-run.96a185cd.chromium.txt`). No MemoryError occurred; the one Academy example that did not pass is recorded in the run file and was not attributed to memory.
- **WASM linear memory is not total memory.** Browser working set (all Playwright processes): Chromium 220 MiB after boot, 264 after 20 more runs, 275 after 60 further runs; WebKit 293 MiB after boot, 606 after 20 runs, 652 after 60 further runs. WebKit shows a larger working set that grows then plateaus; this is process memory, not linear memory.
- **JavaScript bridge bypass confirmed (new finding P2A-074, High).** Learner code can `import js` and allocate 260 MiB through `js.Uint8Array` and through a second `js.WebAssembly.Memory`, both succeeding in Chromium and WebKit, because the constructor clamp is restored after load. The runner marks and recycles the run but does not prevent the allocation. Larger allocations were deliberately not attempted. The ceiling therefore protects against ordinary Python allocation (the realistic student case) but not against deliberate bridge use. The opaque-origin isolation boundary was not weakened by this and remains verified.
- Firefox: the local Firefox browser could not be launched (`spawn UNKNOWN`), so Firefox memory behaviour is unverified locally. The remote CI sandbox job covers Firefox for sandbox behaviour, not for this memory test.

## 4. Role enforcement

Rendered-component level only (mocked `useRole`). Real authenticated Firebase roles were not testable in this environment. Server-side enforcement of the Coding Club custom-id restriction does not exist: the check is client-side.

## 5. Performance (`perf-measure.96a185cd.json`, `perf-run.log`)

Measured:

- Production build (`next start`, gzip transfer, cache disabled): shared First Load JS 103 kB (within the 105 kB claim); Art Studio preview route 2.79 kB, 110 kB First Load, matching the budget claim.
- Art Studio lazy-loaded scripts: 154.3 KiB gzip over a 354.6 KiB gzip baseline page (42 scripts), 507.5 KiB total for the studio page. Brotli is smaller for each chunk (largest chunk 23.8 KiB gzip, 20.3 KiB brotli). Stylesheets 55.1 KiB. The baseline is a throwaway harness page, so a "+0.0 kB core route" delta against a pre-change build is **unavailable**.
- Interaction latency to the next two frames at 360x640 (touch emulation): about 65 ms median at 1x CPU and 145 to 242 ms median at 4x throttle across add block, move, undo, redo, project switch, step and run. Maximum 255 ms.
- Engine: a 2000-step nested loop executes and grades in a median 3.4 ms and stops at the 1000-segment cap; a 360x360x360x360 pathological loop is refused in 1.5 ms ("Stopped after 20000 loop iterations").
- Client execution database operations: **0 backend requests** (Firestore, Identity Toolkit, API) during Art Studio interaction at both throttle rates.
- JS heap after interaction: 28 MiB at 1x, 23 MiB at 4x.
- Python (real CDN, fresh context, includes first run): cold boot 4751 ms with 5.13 MiB transferred in 5 files. Warm runs of `sum(range(200000))`: median 4210 ms at 1x and 3666 ms at 4x throttle. The warm median is not lower than cold because each run recycles the worker and reboots Pyodide, so "warm" here includes interpreter boot. The 4x figure being lower is measurement noise, not a speedup.

Unavailable: school-network or mobile-device timing; CDN edge performance; Largest Contentful Paint on a real low-end phone; baseline build delta; Firefox and WebKit timing.

## 6. Educational reassessment pack (targeted; no repeat of the full first-rater assessment)

Failed dimensions to reassess when Gemini supplies the frozen educational candidate: dimension 7 (discovery, P2A-072), dimension 11 (curriculum alignment, P2A-070), cultural accuracy and sourcing (P2A-066, 067, 068, 069), reading level and progression (P2A-073). Materials for the coordinator: `PHASE3_ART_STUDIO_FIRST_RATER_ASSESSMENT.md` (complete scoring sheets), `PHASE3_ART_STUDIO_ACCEPTANCE_FRAMEWORK.md`, `art-project-content.96a185cd.json` (current content of the nine projects at the frozen candidate), the screenshots in `evidence/art-ui-shots/`. Observed at 96a185cd without re-rating: the R66b failure above, the Kente band arithmetic error (P2A-067) and the Experiment hints that state the fix. Two raters and the stated sample are still required; accuracy dimensions require 100% by oracle. No percentage is claimed.

## 7. Release-evidence register

| Item | Status |
|---|---|
| Remote CI, exact SHA | Verified green |
| Engineering P2A-064, 065, 021 | Verified resolved |
| P2A-061 | Verified, fullscreen avoidable loss open |
| P2A-062 | Ceiling verified; bridge bypass open (P2A-074) |
| P2A-066 | Partly resolved |
| P2A-063 | Largely addressed |
| Educational reassessment | Outstanding (awaiting Gemini) |
| Real authenticated role test; server-side enforcement | Outstanding / OWNER_DECISION |
| Firefox memory and embed tests | Unavailable locally |
| Manual Vercel promotion and live verification | Not performed (forbidden here) |
| Financial integrity work | Separate, not covered |

## 8. Blockers

1. P2A-074: decide whether to accept the bridge bypass, restrict `js` imports in the learner namespace, or add worker-level limits (JOINT_REVIEW; Gemini implementation).
2. Educational content corrections and reassessment (P2A-066 to 070, 072, 073).
3. Owner release approval and manual promotion, outside this audit.

