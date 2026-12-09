# Independent Corrective Iteration 3 Acceptance Audit — candidate e1e8e1f5

Candidate: `origin/phase-a/corrective-iteration-3` @ `e1e8e1f52080af2d8520ef1677af842dbe899189` (parent 7b9a951b, then b7a496b2). 16 files changed vs b7a496b2 (+561/-227). Gemini's branch was not modified. Historical branches `corrective-iteration-2` (7b9a951b) and `final-integrated-candidate` (ea7fd2f1) are intact on the remote.

## 1. Integrity
- Package `docs/art-studio-phase-a-package.json` schema art-studio-phase-a/1.4, SHA-256 `e8f9067d…9fc9`; regenerated second-rater package (full text, not excerpts): `ART_STUDIO_EDUCATIONAL_PACKAGE_e1e8e1f5_SECOND_RATER.md`.
- Harness: Gemini's committed harness (v3.1, hash 1105da41…) is unchanged. **Finding P2A-108 (Medium, CLAUDE_FIX, my own harness):** v3.1 cannot evaluate the new native-JS guard. Its guard-disable prelude raises AttributeError on the native finder, so bypassState=unknown, 16 mandatory cases INCONCLUSIVE, and the gate rejects. Gemini's claimed 30/30 therefore does not hold under the committed harness/manifest at e1e8e1f5. Fixed on the audit branch as harness v3.2 (hash `644323b8…90da`, LF blob verified, branch `audit/phaseA-integration-preview-p2a097` @ 3012d34c): exception-safe prelude, and V24 closed-state acceptance only when the guard is verified closed, the attack marker is absent, nothing is forged, AND the same route is rejected with the specific bridge-disabled message when the formatting hook is intact. This is evidence tied to e1e8e1f5 only.

## 2. Checkpoint A — Security (e1e8e1f5, harness v3.2)
- Full 30 mandatory cases: Chromium 159 and WebKit 27.2 both 30/30 mandatory, tally PASS 33 / INCONCLUSIVE 2 (V4-LEGACY, CTX1: informational) / EXPECTED_LIMITATION 1 / FAIL 2 (REC1, REC2: informational performance probes). Gate verifier: ACCEPTED for both browsers with --head=e1e8e1f5 and v3.2 hash.
- Negative controls preserved: ea7fd2f1 runner → NW1 FAIL, REJECTED. b7a496b2 runner → BRG2 FAIL (guard bypassable via G5, open state) while e1e8e1f5 shows bypass state CLOSED and BRG2 PASS.
- G-series (Chromium and WebKit identical): G0–G4, G9 blocked; G5/G11 closure-cell tamper now fails (JsProxy has no find_spec) — **G5 closed**. G6/G7/G12–G14: `_pyodide_core` is reachable but exposes no run_js/eval route (JsException, to_js, js_flags only). Recovery run clean after every group.
- Legitimate use: NumPy, Matplotlib, pygame and pygal shims, edu helpers, file I/O, exception and sys.exit reporting all work. Top-level await → "SyntaxError: 'await' outside function" and asyncio.run → "cannot be called from a running event loop" (P2A-101 documented standard-Python contract; learner message is the stock CPython text, with no GAM EDU-specific guidance — Low, remains).
- P2A-093: **mitigated at the Python layer (G5 closed) in Chromium and WebKit**; P2A-097: mitigated. Defence-in-depth vs boundary: the Python import guard is defence-in-depth; the actual isolation boundary is the opaque-origin sandboxed iframe + CSP + validated messaging, with the JS allocation guards (256 MiB aggregate / 64 MiB single) as containment. I did not find a new bypass, but absence of a found bypass is not proof of closure for a user-space Python guard. Firefox: UNVERIFIED (cannot launch on this Windows machine; not repaired; clean Linux CI required).
- Vitest on touched suites: 5 files / 42 tests pass.

## 3. Checkpoint B — Educational
- 351-case fault replay at e1e8e1f5: 351 faults, 22 false accepts, **0 genuinely wrong** (all 22 are similarity-equivalent, e.g. Forward+10 with flipped turn producing a congruent scaled shape). The 7 previously genuine false accepts (P1 transfer 2, P6 5) are now all rejected. 
- Tolerances: P1 transfer accepts any rectangle with bounding 115–125 × 55–65 (e.g. 124×64, 116×56) for a 120×60 task: acceptable as bounded tolerance but wider than the stated sizes. It rejects the mathematically equivalent 60×120 orientation (**P2A-106, Low, GEMINI_BUILD**: orientation is not stated in the prompt). P6 gap windows 17–23 (task: 20) and 7–13 (task: 10) and ±3 px tile-position drift pass; accepted as tolerance but the task wording says exact gap — wording/tolerance mismatch (also P2A-106). Valid equivalents (turnRight, changed ordering) were accepted.
- P2A-102: P5 transfer triangle (-80,40),(-80,-60),(40,-60): hypotenuse crosses axes at x=-32, y≈-26.7, origin outside, no Quadrant I — **resolved**. P2A-103: P7 transfer 10-fold at 36°, P8 transfer {9/2} (Forward 100, Turn Right 80) — duplication of worked example **resolved**. P2A-104: verification record now present and registered refs resolve — **resolved**, though it is a developer-authored record, not independent curriculum evidence. P2A-105: distractors lengthened — partially resolved; retry remains unlimited (Low). 
- SR-01..SR-10 reconciliation: P2 duplication, P6 premature disclosure, P7 Explain (now Repeat 6) fixed; P4 transfer prompt says side 55 but any size is accepted (**P2A-107, Low**); cross-resource transfer independence and assisted-then-independent mastery rely on the second rater's confirmation.
- NOT completed in this audit window (stated plainly): rendered UI/mobile screenshots at e1e8e1f5; full D1–D15 numerators/denominators and D3/D10 quantification; independent curriculum verification beyond Gemini's record. Educational verdict therefore cannot certify >95% / 100% accuracy and is **not accepted**.

## 4. Checkpoint C — Performance
Not re-measured at e1e8e1f5 beyond harness runs (plain run 2.4–6 s per probe on this machine with worker recycling, NumPy 4.5 s, Matplotlib 8.2 s in single observations). Single observations cannot support p95 claims; Gemini's six preliminary Chromium measurements are not accepted as budget evidence. WebKit memory, Firefox, repeated-run memory stability, standby expiry and Art Studio interaction latency remain unmeasured. Clean Linux CI with n≥20 per workload is required.

## 5. Checkpoint D — Cost control
Repository evidence only: Gemini's disposition document proposes an ignored-build-step / vercel.json deploymentEnabled approach. The owner-reported "Vercel Only build production" dashboard setting is developer-reported, not independently verified; actual and projected expenditure are unknown to me. I did not modify settings or trigger deployments. Preserve all GitHub CI workflows and manual production promotion. A controlled final preview is not required for the audit decision; any config change should be reviewed by diff before the owner applies it.

## 6. Verdicts (e1e8e1f5)
- Technical accuracy: PARTIAL — security evidence passes only with harness v3.2; Gemini's own gate fails.
- Educational quality: NOT ACCEPTED (evidence incomplete; no 0 genuine false accepts regression).
- Curriculum alignment: NOT ACCEPTED (developer record only).
- Security: MITIGATED in Chromium/WebKit; Firefox UNVERIFIED.
- Performance: NOT ACCEPTED (insufficient evidence).
- Production readiness: NOT READY. Final CI dispatch should target the successor SHA that carries harness v3.2 (or the manifest change) plus P2A-106/107 decisions; all five jobs must pass.

Register: P2A-106, P2A-107, P2A-108 added; P2A-093/097/102–105 updated with e1e8e1f5 results.
