# Phase A acceptance — checkpoint 2026-12-08 (interim)

Frozen candidate: `5c9edb2a7b421a69fda7a707aaef0c2fc9dc09c2` (origin head of
`student-enrichment-step5h-art-coding-foundation`). Audit worktree: detached at that SHA.
Status: INTERIM. No production merge, deploy, seed, publish or promotion performed.

## 1. Repository coordination incident (recorded, not resolved)

Facts (from git):
- Local branch `student-enrichment-step5h-art-coding-foundation` = `40bbf378`, one commit ahead of
  origin (`5c9edb2a`). Origin was **not** advanced; the frozen SHA is intact remotely.
- `40bbf378`: author/committer `jgambrah`, 2026-12-08 12:00:46 +0000, parent `5c9edb2a`; body
  carries a Claude co-author trailer. It changes only `pronunciation.ts` and adds
  `pronunciation-validation.test.ts`.
- The branch reflog and HEAD reflog contain **no entry** for `40bbf378` (branch reflog stops at
  09:28:18). The ref moved without a reflog record, so the committing tool is not identifiable
  from git evidence.
- `.git/index` was found zero-filled (bad signature) at ~12:00 in the main checkout. Backed up and
  rebuilt with `git read-tree HEAD`; nothing had been staged; working tree unaffected.
- All worktrees (main, `Gam_Edu_phaseA`, `Gam_Edu_phaseA2`) live inside a OneDrive-synced folder.
  OneDrive syncing `.git` internals is a known risk for index/ref corruption. **Hypothesis only.**
- Not established: who/what created `40bbf378`, and the cause of the corruption.

Actions taken: none destructive. Branch not reset/rewritten/force-pushed. `40bbf378` preserved and
cherry-picked as `46a8d7ec` onto `maint/pronunciation-whole-word-matching` (from `5c9edb2a`).

Recommendations (owner/coordinator decision): keep worktrees outside OneDrive; separate worktrees
per agent; decide whether local Phase A branch should be returned to origin (non-destructive:
`git branch` a backup of `40bbf378` first).

## 2. Pronunciation maintenance
Branch `maint/pronunciation-whole-word-matching` (`88308421`) pushed to origin. Only
`pronunciation.ts` and `pronunciation-validation.test.ts` differ from `5c9edb2a`.
Local: 44 files / 3,209 tests pass. **Remote CI: not run** — `foundation-verification.yml` triggers
only on pushes to `fixed-version` and the Phase A branch, PRs into `fixed-version`, or manual
dispatch. A PR or dispatch is needed; neither was done (outward-facing, not authorised).

## 3. Exact-SHA CI evidence (run 48029946379, `5c9edb2a`)
Job status (GitHub API): all five `success` — verify, rules, e2e-python-sandbox,
e2e-python-sandbox-adversarial, e2e-physics-workbench. This is job-status evidence only; case-level
logs/artifacts were not re-inspected in this checkpoint.

## 4. P2A-071 fullscreen — VERIFIED (Chromium, 5c9edb2a)
`turbowarp-fullscreen-verify.5c9edb2a.chromium.txt`: fails=0. Fullscreen available and entered;
camera/mic/midi/geolocation/payment/usb denied; top-navigation, popup and parent-origin read
blocked; sandbox stays `allow-scripts allow-same-origin`. Firefox/WebKit not covered here.

## 5. P2A-074 JS-bridge memory — PARTIAL, NOT CLOSED (Chromium, 5c9edb2a)
`bridge-exhaustion-verify.5c9edb2a.chromium.txt`. Refused with recovery OK: Uint8Array/ArrayBuffer
260–300 MiB, 10×64 MiB cumulative, 1000×1 MiB cumulative, Function/Reflect/proto constructor
routes, TypedArray.from 70M, WebAssembly.Memory initial >256 MiB, WASM grow past ceiling.
**Still allocated (guard bypasses / gaps):**
- C1 resizable `ArrayBuffer` resized to ~260 MiB — allocated.
- C2 `ArrayBuffer.prototype.transfer` to ~260 MiB — allocated.
- C10 three 200 MiB WebAssembly memories (600 MiB aggregate) — allocated; ceiling is per-memory,
  not cumulative.
- B7 300k JS object flood — allocated (not a buffer; out of the buffer guard's scope).
Allocated ≠ committed: working-set deltas were ~80–100 MiB, so pages may be lazily committed.
Claim supported: per-constructor buffer guard works; absolute worker memory protection is **not**
demonstrated. Recovery runs succeeded after every probe. Not yet tested: NumPy/Matplotlib
compatibility after the guard, legitimate Academy lessons, Firefox/WebKit.

## 6. Not yet done (carry forward; do not restart completed audits)
Educational scoring of the nine projects + three Free Draw templates against
`docs/art-studio-phase-a-package.json`; curriculum mapping verification (awaits Gemini's branch);
performance re-measure (warm Python ~4.2 s vs 3 s budget, project-switch event-to-paint under 4×
throttle, p8-2-1); defect-register update; separate verdicts.

## Provisional verdicts
Engineering: NOT accepted (P2A-074 open). Educational: not assessed in this checkpoint.
Performance: not accepted (budget unresolved). Production readiness: not ready.
