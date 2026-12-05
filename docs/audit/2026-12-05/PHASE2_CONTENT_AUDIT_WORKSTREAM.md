# Phase II — Content Audit Workstream (Logic Lab missions, Python Academy entries)

Status: **planned, not started.** Deliberately separate from the Art Studio corrective iteration so Gemini is not delayed by unrelated expansion. The counts in `STEP_5H_CREATIVE_COMPUTATIONAL_AUDIT.md` (43 Logic Lab missions, 73 Python Academy entries) are **unverified** claims until the inventory below is produced.

## Scope
Every built-in Logic Lab mission and Python Academy lesson/mission (plus any Firestore-authored `logic_lab_missions` / `logic_lab_curriculum` documents, which are admin-writable).

## Method (per item)
1. **Inventory:** extract each item (id, title, level, starter, solution, `validation`, `stdin`, expected output, explanation) into a table; confirm the counts.
2. **Correctness:** execute every reference solution in the real sandbox (`python-sandbox-pw.mjs` harness, strict stdin) and compare with the stated expected output via `outputMatches`; any non-determinism (random, time, dict ordering) is flagged.
3. **Starter must fail / solution must pass / plausible wrong answers must fail** (same standard as the Art Studio graders); include at least three wrong-answer variants per mission (off-by-one, wrong operator, hard-coded output).
4. **Assessment integrity:** check whether `validation` expressions can be satisfied by assigning the checked variable without computing it (known by design, see P2A-009/P2A-023); list items where output-only checking is gameable (print the literal answer).
5. **Explanations:** each explanation read for factual accuracy and against the displayed code; Python version-specific claims verified.
6. **Difficulty progression:** order by concept dependencies (variables → input → selection → loops → functions → data structures → files/modules → OOP); flag forward references and difficulty cliffs; map to Ghana NaCCA / Cambridge indicators **only against the official documents once supplied** (D-034).
7. **Libraries/shims:** missions that depend on the in-runner Pygame, Pygal and Django shims are verified against their real library behaviour; shim limitations are listed as learner-visible caveats.

## Output
`CONTENT_AUDIT_REGISTER.csv` (same columns as the defect register, IDs `P2C-nnn`), per-mission pass/fail, and a summary with no unsupported percentages.

## Entry conditions
Start after Gemini's Art Studio iteration is accepted or on ChatGPT's instruction; reuse the sandbox harness already in `evidence/`.
