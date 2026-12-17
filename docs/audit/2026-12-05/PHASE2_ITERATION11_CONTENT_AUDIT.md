# Phase II Iteration 11 — Educational Content Audit (Logic Lab and Python Academy)

Auditor: Claude (Independent Auditor and Corrective Engineer). Date: 2026-12-06.
Content read: the built-in data of the audited tree (`logic-lab-data.ts`, `python-academy-data.ts`; inventory in `evidence/content-inventory.json`, extracted by `content-inventory.mjs`).
Content executed: all 43 Logic Lab missions (independently authored reference block sequences through the real `blocksToPython`), all 63 Academy starters, 32 cheat-sheet snippets, in the real Pyodide sandbox (Chromium and WebKit) — see the iteration report for the run files.

## 0. What this audit is and is not

* **Counts, not scores.** I do not publish a percentage per dimension. A percentage would need a stated sample, a rubric and a second rater; none exist, and the instruction forbids unsupported percentages. Each cell below is a verified count, a named defect, or an explicit "not assessable".
* **Solvable and green is not good teaching.** Every mission is solvable and every lesson runs. That establishes technical soundness only. It says nothing about whether a learner learns.
* **Not inspected (recorded, not guessed):** Firestore-authored lessons/missions (teacher-authored extras), `NarratedLessonPlayer` lessons, CDN-published lessons, the 73 lesson figure quoted in `STEP_5H_CREATIVE_COMPUTATIONAL_AUDIT.md` (the built-in data holds 63).
* **Curriculum references.**
  * Available and read: Cambridge IGCSE Computer Science 0478 syllabi (2023–2025 and 2026–2028) and the Cambridge 9618 Pseudocode Guide for Teachers (2026). At topic level the Academy maps to 0478 §8.1 *Programming concepts*, §8.2 *Arrays*, §8.3 *File handling*, and Logic Lab to §8.1 and part of §7. **I did not do a statement-by-statement alignment** and make no claim of full coverage. 0478 pseudocode conventions (and the 9618 guide) are not used by either module; both teach Python only (the pseudocode equivalence exists only in the three coding pilots).
  * **Not available in the repository or to me:** the NaCCA Computing curricula (Basic 4–6 / JHS 1–3 Computing, SHS Core ICT and Elective ICT). Exact documents needed from the owner or Gemini: the current NaCCA Computing Curriculum for Primary 4–6, for JHS 1–3, and the SHS Core ICT and Elective ICT syllabi, each with strand/sub-strand/content-standard codes. No NaCCA alignment is claimed anywhere in this audit.
* The authoring kit (`INTERACTIVE_LESSON_AUTHORING_GUIDE.md`) was read as the compatibility reference; the new `checkRequiredTechniques` and the `outputMatches` policy argument are documented there by Gemini in 319290cc.

## 1. Verified correctness and validity defects (evidence-backed)

| # | Item | Evidence | Effect |
|---|------|----------|--------|
| V1 | **Regression in 319290cc (P2A-055):** the new technique validator blanks string literals before matching, so requirements whose token lives inside a string can never be met, and bare call tokens reject method calls. Six lessons cannot be completed even with their own reference starter: **p1-3-2** (`"`), **p2-2-4** (`remove(`), **p3-1-3** (`pop(`), **p7-1-1** (`siddhartha.txt`), **p7-1-2** (`'w'`, `'a'`), **p9-1-1** (`f"`). | `assessment-policy.319290cc.txt`, section D (starter vs own mustUse): 8 token failures across those 6 lessons. All 6 passed under the previous substring rule (the starters contain the tokens). | A learner who writes the model answer is told "Use … in your code" and the lesson is never marked complete. |
| V2 | **p8-2-1 (Pygame) cannot be completed with its own starter:** `mustUse` requires `spritecollideany`; the starter and the task use `colliderect`. | Present before this iteration (Iteration 10 class STARTER-FAILS-OWN-CHECK); still present at 319290cc. | Lesson only completable by writing code the task text never asks for. |
| V3 | **Hidden requirement, Logic Lab 20 "Strings (Advanced)":** `mustUse` is `text =` but the task never names the variable `text`. | `content-inventory.json` mission 20. | A correct solution that uses another variable name fails. |
| V4 | **Literal-print acceptance:** Logic Lab missions **0, 1, 6, 25** (four) pass with `print('<expected>')` alone because `mustUse` is empty. Missions 0 and 1 *are* print exercises, so only **6 (If Else)** and **25 (Files)** are substantive. This closes the earlier four-versus-five discrepancy: the executed count is four missions (0, 1, 6, 25); the "five" in the Iteration 10 register text counted the title/objective list for P2A-053, a different set (13, 16, 20, 25, 27). | `content-logiclab-run.319290cc.chromium.txt` tally `literalPrintAccepted:[0,1,6,25]`. | Concept not assessed for 6 and 25. |
| V5 | **Title/objective mismatch (exact IDs):** Logic Lab **13** *Variable Scope* (one function printing a local; no local-versus-global contrast), **16** *Recursion* (the function never calls itself; the hint says "simple test"), **20** *Strings (Advanced)* (index 0 of a literal), **25** *Files* (a `print`; no file), **27** *Mission 5 Quiz* (imports `random`, prints a constant). Also **30** *Custom Exceptions* raises the built-in `ValueError`, no custom exception class, and **6** *If Else* has no `else`. | Read against task text and block palettes. | Teaching claim not delivered; a recursion or scope misconception is possible. |
| V6 | **Pygame and Django are lightweight shims** written in `python-runner.ts` (lines ~331–580 at 319290cc), not the real libraries. Lessons p8-2-1 / p8-2-2 do not say so. | Source of `python-runner.ts`. | Learners may assume real Django/Pygame behaviour (settings, migrations, event loop). Needs a disclosure line and a fidelity check; I did not verify the shim against the real libraries. |
| V7 | **Remaining literal-token strictness (P2A-050 residual):** `import math` rejects `from math import sqrt`; `class Dog:` rejects `class Dog(object):`; `1 / 0` rejects `1/0`; `except:` rejects `except Exception:`; `int(` is rejected when it appears only inside an f-string expression. | `assessment-policy.319290cc.txt` (5 FAIL rows against desired verdicts for valid alternatives). | Valid alternative solutions rejected. |
| V8 | **Weak token:** p3-1-5 requires only `:` (any colon satisfies it). | `content-inventory.json`. | Concept (slicing) not assessed. |

## 2. Classification of starter code (Python Academy, 63 lessons)

| Class | Count | Lessons / note |
|-------|-------|----------------|
| Demonstration (worked example already satisfies the check; learner may only press Run/Check) | **61** | Every lesson except the two below. `content-academy-run.0637807a.chromium.txt` records class `starter-passes`. These are legitimate as demonstrations **if presented as such**; the task text, however, says "Create/Define/Use …", so the learner is told to do work that has already been done. This is a presentation mismatch, not a defect in each starter. |
| Guided practice / debugging exercise / independent challenge / mastery assessment | **0 of 63** | No built-in Academy lesson ships an incomplete or broken starter that the learner must repair or extend. The only deliberately failing starters are the three coding pilots (outside Academy), which do follow a debugging-exercise design (starter fails the public tests). |
| Starter fails its own check | **2** | p4-2-3 (repaired in 319290cc; verified, section 3) and p8-2-1 (V2 above, still open). |
| Check passes with no assessment of the program's behaviour | **5** completion checks reduce to "ran + one token": p1-1-1, p1-2-1, p1-2-3, p3-3-3, p4-2-3 (no `validation`, no `expectOutput`). **5** plot lessons (p6-2-1..p6-2-4, p9-2-2) check only that a plot was produced and a token appeared; the data in the plot is not checked. | `content-inventory.json`. |

Logic Lab missions are block exercises with a palette; the starter is an empty workspace, so the starter-solution issue does not arise. Class: guided practice (palette-constrained), except 0, 1, 6, 25 which are effectively print drills (V4) and the eight "Mission n Quiz" items (4, 12, 17, 23, 27, 31, 36, 42), each of which restates one small task, so they are mastery checks in name only.

## 3. Explanation depth (read line by line)

* **Python Academy:** 53 of 63 lesson theories are at most 140 characters (one sentence); **none** of the 63 contains a code-fenced worked example. Typical form: "A tuple is like a list, except its items cannot be modified." There is no walk-through of why, no common error, no predict-then-run prompt, no "break it and see" step. Accurate, but not self-sufficient teaching. Technically accurate statements checked in phases 3–9 (lists, slicing, dict `.get`, `*args/**kwargs`, `super()`, `json`, `unittest.setUp`, f-strings, `zip`, `lambda`, recursion, binary search): **no factual error found**.
* **Logic Lab:** 38 of 43 theories are at most 100 characters; every mission has a hint (43 of 43), but hints for 28, 36 and 27 read "Simulate the output", "Simulate object creation output", "Just printing a string placeholder" — they tell the learner to fake the result, which is the wrong message for a lesson on exceptions, objects and modules.
* **Progressive difficulty:** monotone within a module; the jump from Logic Lab 31 (try/except with a NameError) to 32–36 (classes) is tolerable; Logic Lab 37–42 (iterators, generators, closures, decorators, `@property`) are taught in one sentence each at the end, i.e. very steep. Academy phase 8 (unittest, then Pygame, then Django shims) is not a coherent progression for a school learner.
* **Visual / interactive learning:** the only visual element in the Academy is the matplotlib/pygal output for six lessons; there is no step visualiser, memory model, or trace for loops, scope, recursion or lists.
* **Accessibility / feedback:** feedback on a failed check is a single generic sentence ("Your variables do not match the goal yet. Read the goal again."). No indication of *which* value is wrong.
* **Originality / beyond the textbook:** the examples are the standard Python-crash-course style set (`alien_0`, `make_pizza`, `Robot`). Localisation is limited to isolated words (a `'kumasi'` value in p4-1-4) in the 63 Academy lessons. Nothing here is original guided discovery.

## 4. Sixteen-dimension summary (counts and findings, no percentages)

| Dimension | Logic Lab (43) | Python Academy (63) |
|-----------|----------------|---------------------|
| 1 Objective/title alignment | 5 mismatches + 2 partial (V5) | no mismatch found in the 63 |
| 2 Curriculum / age appropriateness | Cambridge 0478 §8.1 at topic level; NaCCA **not assessable** (documents unavailable) | 0478 §8.1–8.3 at topic level; Django/Pygame/NumPy are beyond 0478 and beyond Basic/JHS; NaCCA not assessable |
| 3 Technical accuracy | no false statement found; mission 16 mislabelled | no false statement found; V6 shim disclosure |
| 4 Clarity / completeness of explanation | 38 of 43 one-liners | 53 of 63 one-liners, 0 worked examples |
| 5 Executable examples correct | 43 of 43 solvable | 61 of 63 starters satisfy their own check; 2 do not (p4-2-3 repaired, p8-2-1 open); 32 of 32 cheat-sheet snippets run |
| 6 Purpose of starter | empty workspace | 61 are complete solutions (section 2) |
| 7 Assessment validity | 4 literal-print, 1 hidden-name (20) | V1 regression (6 lessons uncompletable), V2, V8; 5 token-only completions; 5 plot-only |
| 8 Expected-output accuracy | 43 of 43 match | all `expectOutput` lessons match (p5, p6 deterministic; p4-2-2 random uses a range check, correct) |
| 9 Alternative valid solutions | V7 (5 strict-token rows) | V7, plus V1 |
| 10 Progressive difficulty | steep end (37–42) | phase 8 incoherent |
| 11 Guided discovery | none | none |
| 12 Debugging / experimentation | none | none in built-in lessons |
| 13 Visual / interactive learning | block palette only | 6 plot lessons only |
| 14 Accessibility / feedback | generic failure text | generic failure text |
| 15 Originality / value | low | low |
| 16 Platform / authoring-kit compatibility | compatible; `mustUse` now goes through `checkRequiredTechniques` | compatible; V1 breaks 6 lessons |

## 5. Prioritised improvement matrix for Gemini (do not rewrite the library)

| Priority | Item | Type | Owner class |
|----------|------|------|-------------|
| P1 | Fix P2A-055 before anything else: make technique matching see string contents for requirements that name a literal (`'w'`, `siddhartha.txt`, `f"`), and treat a bare call token as matching a method call (`remove(`, `pop(`). Add a regression test that runs every lesson's own starter against its own `mustUse` (my section D check, `assessment-policy-tests.mjs`). | correctness defect (regression) | GEMINI_BUILD |
| P1 | Fix p8-2-1 (either change the mustUse to `colliderect` or change the task and starter to use `spritecollideany`). | correctness defect | GEMINI_BUILD |
| P2 | Logic Lab 20: name the variable in the task or drop `text =`. | correctness defect | GEMINI_BUILD |
| P2 | Add a requirement to Logic Lab 6 and 25 (an `if/else`; a real `open`/`write`), or retitle. Retitle or rewrite 13, 16, 27, 30. | validity | GEMINI_BUILD |
| P2 | Disclose the Pygame/Django shims in p8-2-1/2; verify shim behaviour for each shipped lesson. | accuracy / honesty | JOINT_REVIEW |
| P3 | Rephrase Academy tasks as "study, run, then change" for demonstrations, and add at least a few genuinely incomplete starters per phase. | pedagogy | GEMINI_BUILD |
| P3 | Replace one-sentence theory by a short worked example plus a prediction prompt, starting with phases 1–3 (where most beginners spend time). | pedagogy | GEMINI_BUILD |
| P3 | Allow alternatives for the five strict tokens (V7). | validity | GEMINI_BUILD |
| P4 | Specific failure feedback (which variable, expected versus actual). | feedback | GEMINI_BUILD |
| P4 | Obtain the NaCCA documents; build a strand-level alignment table. | curriculum | OWNER_DECISION |

## 6. Separation of defects from recommendations

* **Verified correctness defects:** V1, V2, V3, V4 (as a validity defect for 6 and 25), V5 (mismatch IDs), V7, V8.
* **Pedagogical recommendations (not defects):** one-sentence theories, absence of worked examples/discovery/visuals, starter classification, hint wording, steep Logic Lab tail, localisation.
* **Needs evidence I do not have:** NaCCA alignment, shim fidelity, Firestore-authored content, learner outcomes (no learner study exists).
