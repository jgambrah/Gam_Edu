# Phase II Step 5H — Independent Audit, Iteration 6 (R4 candidate 6fa89e66) — PARTIAL

**Audited commit:** `6fa89e663360f4b9671175a49484f710a03b482c` (pristine `git archive` extract; equals origin and local HEAD). No approval of merge, deployment or promotion. No percentage scores.

## 1. Register (P2A-001…037)
Both CSVs updated in place (no duplicate rows): P2A-007, 031, 032, 033, 035, 036 statuses changed; **P2A-037 added (Medium, new)**. P2A-034 remains Withdrawn (auditor error). Original severities and reasons are kept in each row's evidence.

## 2. Verified at 6fa89e66
* **Geometry/Art engine:** oracle suite 47/47; extended suite 0 BAD (Node, independent trigonometric oracle).
* **P2A-035 closed (pseudocode path):** pilot pseudocode solutions pass, starters fail; 29-row mutation harness kills every non-equivalent mutant (BAD 0). `←` is now written as `←` in source.
* **Runners oracle:** 31/32; the single miss is my own wrong expectation, not a runner defect.
* **Game Zone (static reading):** `handleSolve` is local-only practice with a truthful toast ("+N session points"); arcade toast says "Local practice score updated."; persistent XP writes are removed. This is an acceptable interim safety measure for P2A-031/032 but I have **not** run it in an app, and unbounded local session points remain.

## 3. New / open findings
* **P2A-037 (new, Medium, static reasoning):** the R4 `junior_art_quests` read rule depends on `resource.data`, but `nursery-bloom/page.tsx:4936` runs an unfiltered `query(collection(..., 'junior_art_quests'))`. Firestore denies list queries it cannot prove satisfy the rule, so non-super-admin users would lose dynamic quests. The new rules tests use `getDoc` only, so they would not catch it. Legacy documents lacking `isCentralPublished` also become invisible to other schools. Fix: two filtered queries (`isCentralPublished == true`; `schoolId == mine`), list-query rules tests, data backfill. Not confirmed in the emulator.
* **P2A-007:** rule logic reads correctly for single-document reads; **not verified by execution** (no Java here). Check the remote GitHub Actions run for 6fa89e66 (the workflow now also triggers on this branch).
* **P2A-033:** R4 adds null-prototype payloads, captured intrinsics, and a taint check that recycles the sandbox. **Not dynamically verified**: network to the Pyodide CDN is 0.02 MB/s and Pyodide cannot boot. Static concern: the taint check only inspects `Array.prototype.join/push`, `Object.keys`, `Object.prototype.sessionToken`, and `sys.modules['js']`; other prototypes (`String.split`, `RegExp.test`, JSON, etc.) are not checked, so evasion variants V15–V19 must be run. Command for CI or a fast network: `node docs/audit/2026-12-05/evidence/python-sandbox-adv.mjs chromium` and `... webkit`.
* **P2A-036:** unaddressed (no charge idempotency key; blind refund increment).
* **Cambridge matrix (`docs/CAMBRIDGE_PSEUDOCODE_COMPATIBILITY.md`):** the 0478 portions agree with the official syllabus text I extracted earlier. The 9618 claims are **unverified**: the matrix lists `RANDOM()` and `LCASE/UCASE` as "0478 & 9618"; I believe the 9618 guide uses different names (e.g. `RAND`, `TO_UPPER`, `TO_LOWER`) but could not confirm. Exact official titles, years and page references for 9618 are still to be compiled. Treat as VERIFICATION_REQUIRED.
* **P2A-020 / P2A-021 (my corrections, uncommitted):** trivia helper wired in (0 under-4-option quizzes in 200,000 per category; 210,000 answers recomputed, 0 wrong); `BlocklyEditor.tsx` deleted (no importer). Both still need independent verification; blockly/react-blockly/p5 dependencies kept.

## 4. Not done
Python isolation suite on R4 (blocked); R4 browser/axe/touch-target re-runs; actual route network transfer; remote CI; authenticated app, physical device, real Safari, screen reader; content audit of Logic Lab (43) and Python Academy (73) beyond earlier counts; 10-criterion assessment.

## 5. Verdict
**Foundation closure cannot be certified on 6fa89e66.** Engineering gains are real (P2A-035 closed, Game Zone made safe), but P2A-033 is unverified, P2A-007 introduces P2A-037, and several evidence categories were not executed.
