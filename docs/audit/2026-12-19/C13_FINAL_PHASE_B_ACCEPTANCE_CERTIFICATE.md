# C-13 final independent Phase B acceptance (Step 5H), 19 December 2026

Auditor: Claude, independent auditor and corrective engineer. Student Enrichment remains Under Construction. No Phase C work, no production promotion, no fixed-version merge, no rules or Functions deployment, no production data, no D-053.

## Verdict

**B. CONDITIONALLY ACCEPTED, for the auditor successor `9393e716` only. The frozen H-03 candidate `d33de95c` is not accepted as it stands.**

Gemini's H-03 resolves four of the six CX-03 findings as claimed (CX03-01, 02, 04, 06) and half of the other two. My own probes found two further reproducible defects in H-03 that CX-03 did not report. I corrected both on a separate branch. Those corrections are my own work and need coordinator review before they count as accepted.

| Subject | Commit |
|---|---|
| Frozen Gemini H-03 (not modified) | `d33de95c0227c4a316065755f65751b6522fba24` |
| Auditor successor `fix/c13-phase-b-corrective-successor-2026-12-19` | `9393e7161bbc0a054b8ce407773a720c3d1bbf8d` |
| Audit documentation `audit/c13-final-acceptance-2026-12-19` | recorded in the final message after push |
| Baseline `fixed-version` (read only) | `37f9c56b418b83b6fbc4c60dd703eebffc3e12b3` |
| Kit v2.11r4 | `e06576b16990bd48bba507f5fab468c8d25cca0010fb24f6917965588ba06812` |

## The six CX-03 findings on H-03

| ID | Finding | My result on H-03 | Evidence class |
|---|---|---|---|
| CX03-01 | Branch accuracy | **Fixed.** 15/15 independent programs, predicates evaluated once, inline print keeps both outcome and output | Reproduced, hand-derived expectations, real Pyodide |
| CX03-02 | Obsolete prediction answers | **Fixed.** Edited, shifted, zero-iteration and changed-start programs offered no answer box in either language (14/14 answers uncredited); unedited answer 1 credited; Restore Starter re-enables the checkpoint | Reproduced, real player, real engines |
| CX03-03 | Assessment history | **Partly fixed.** Reset, Replay, Rerun, view switch, edit then Restore Starter, leave and reopen, slide navigation all stay guided (14/16). Two things remain: a full page reload gives a fresh attempt in both languages, and the history key had no learner component, so a second learner in the same tab inherited the first learner's history (C13-01) | Reproduced; cross-learner from code plus unit test, not an authenticated browser run |
| CX03-04 | Exact numbers | **Fixed within a documented bound.** 64/65 hand-derived cases; 0.4 vs 0.3 at 0.1 accepted; adjacent large integers distinct at zero tolerance; pathological inputs return in under 0.1 ms. One case (scales over 500 decades apart) returns "not equal" although within tolerance | Reproduced |
| CX03-05 | Exception context | **Partly fixed.** module > g > f with a=0, recursion, methods and loops are right. Bare re-raise, finally and with-statement exits were wrong (4/8 variants): a fictitious return frame and the error shown at the caller line (C13-02) | Reproduced, real Pyodide |
| CX03-06 | Console integrity | **Fixed.** 0 bytes in both output fields for no-print programs including the frame-reference control; Unicode, marker lookalike text, input echo, 28,890-character output and errors match untraced runs | Reproduced |

Mastery separation held: Python traces are labelled formative (`formative-step-prediction`), Pseudocode earns `independent-step-prediction`, and `sys.settrace(None)` marks the trace tampered. I did not re-run CX-03's independent MCQ path (inherited).

## What I corrected (self-authored, review required)

- **C13-01** Assessment history is now keyed by school and learner (`resolveAssessmentScopeKey`). Regression: `src/components/narrated-lessons/assessment-scope.test.ts`, 3 tests.
- **C13-02** Exception snapshots are kept per exception object, and a return is judged genuine from the executing opcode. Regression: a new test in `tests/e2e/python-sandbox.spec.ts`. I confirmed it fails against `d33de95c` and passes on the successor. All 8 variants now correct; genuine returns still appear.
- The workflow gains the successor branch in its push trigger and in two branch-gated job conditions. No job or gate was removed or weakened. TypeScript stays at 351/351. The player produced identical results before and after (30 of 30 rows).

## Exact-SHA CI

- **H-03:** run #164, id 50328871112, head `d33de95c`, 7/7 jobs success, no skipped steps, four artifacts listed. I read job and step records from the public API. Raw job logs need authentication and I did not read them.
- **Successor:** run #171, id 50456283284, head `9393e716`. Completed, conclusion success, 7/7 jobs (verify, rules, academic-integrity-gate, e2e-academics-app-emulator, e2e-physics-workbench, e2e-python-sandbox on Chromium, Firefox and WebKit, e2e-python-sandbox-adversarial), no skipped steps, four artifacts. This run includes the new C-13 regression test. As with #164, I read job and step records only, not raw logs.

## Five separate statements

1. **Technical acceptance.** H-03 frozen: not accepted (C13-01, C13-02 reproduced). Successor: accepted on my local evidence and green run #171, subject to coordinator review of the two corrections.
2. **Educational expert acceptance.** Conditional. The prediction, scaffolding and experimentation mechanics are sound on the one worked example. Independent learning and assessment validity fall below the bar because attempt history does not survive a page reload (C13-05), the kit overstates that, and the example has no transfer item. Age appropriateness, cognitive load and transfer cannot be scored without people. See `C13_EDUCATIONAL_QUALITY_ASSESSMENT.md`.
3. **Empirical pilot readiness.** Ready to plan, not ready to run. The pilot needs the wording fix in C13-05, a decision on the editor in C13-06, and a transfer item in the example.
4. **Phase C readiness.** Planning may start. Phase C code should wait for coordinator review of the successor and for the owner's decision on durable attempt history. Do not build on the frozen H-03 head.
5. **Production readiness.** Not ready and not requested. Merged-tree CI has not run. Student Enrichment stays Under Construction.

## What is still open

| ID | Item | Owner |
|---|---|---|
| C13-05 | Attempt history is per page session. Reload resets it; kit says "Persistent" and cites a function nothing calls | Owner decision; kit r5 wording |
| C13-06 | Python Academy loads Monaco from a CDN (13 files, 4.38 MB when open). Blocked, it shows "Loading editor compiler..." forever. Pyodide uses the same CDN. Route not exercised in the app | Owner decision; bounded fix proposed in the register |
| C13-03 | Plain Run does not set `__name__ = '__main__'`; traced run does (pre-existing runner, sandbox-critical) | Joint review |
| C13-04, 07 | Tracer helper visible in `globals()`; documented numeric scale bound | Gemini, low |
| Not verified | Python Academy editor in the real route; physical devices; Firefox and WebKit on the successor locally (CI covers them); authenticated cross-learner browser run; learner, teacher and cultural validation | Pilot and next audit |

## Reproduction

`docs/audit/2026-12-19/evidence/README.md`. Every number above is a count of what I ran. Where I executed the developer's own test file I say so; I treat that as executed developer evidence, not as independent derivation.

## Recommendation for the next assignment

Gemini: take the C13-05 wording and the C13-06 self-hosted-editor-with-textarea-fallback proposal, regenerate the kit as r5 (the hash is pinned, so it needs a new revision), and decide with the owner whether durable attempt history belongs in Phase C. One reviewer pass on `9393e716`, then a merged-tree CI run (fixed-version plus the successor) with all seven jobs. After that, Phase C can start.
