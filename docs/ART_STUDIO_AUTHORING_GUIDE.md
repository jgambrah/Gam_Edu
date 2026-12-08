# GAM EDU — Art Studio Creative Coding Authoring Guide (Phase A)

This guide documents the cumulative authoring architecture for **Art & Turtle Creative Coding Studio** (`src/lib/art-studio/pilot-projects.ts`, `src/lib/art-studio/turtle-engine.ts`, and `src/components/art-studio/ArtCodingStudio.tsx`). It complements `docs/INTERACTIVE_LESSON_AUTHORING_GUIDE.md` without introducing per-project execution engines, external dependencies, AI calls, or Firestore reads/writes.

---

## 1. Reusable Engine & Zero-Cost Architecture
- **Deterministic AST Interpreter:** All projects execute on the single shared `executeArtProgram` / `gradeArtProgram` engine in `src/lib/art-studio/turtle-engine.ts` with hard resource caps (`ART_STUDIO_LIMITS`: 120 nodes, 4 repeat nesting levels, 20,000 loop iterations, 2,000 segments).
- **Visual-to-Text Correspondence:** Every program deterministically emits equivalent Python (`emitPythonTurtleCode`) and Cambridge-style Pseudocode (`emitPseudocodeTurtle`) without external runtimes.
- **Selective Loading & Performance:** `ArtCodingStudio` is dynamically loaded (`next/dynamic(..., { ssr: false })`) on coding/preview routes only, adhering to the `<= 35 kB` gzipped lazy-chunk budget and `0` horizontal overflow at `320 px`, `360×640`, `360×800`, `768 px`, and desktop widths (`docs/PERFORMANCE_BUDGETS.md`).

---

## 2. Required Pedagogical Schema (`ArtPilotProject`)

Every guided project in `ART_STUDIO_PILOT_PROJECTS` must implement the **Predict → Execute → Observe → Modify → Explain** learning cycle:

| Field | Purpose & Authoring Standard |
|---|---|
| `id`, `tier`, `tierLabel`, `title` | Stable kebab-case ID; tier in `'primary' | 'jhs' | 'advanced'`. |
| `conceptFocus` | Concise topic focus appropriate to the learner tier. |
| `learningObjectives` | 2–3 clear, measurable learner outcomes. |
| `prerequisites` | Explicit prior commands and maths concepts required before starting. |
| `understand` | Age-appropriate conceptual explanation explaining *why* the geometry/code works. |
| `predictPrompt` | Meaningful prediction question **100% answerable from the text given** before clicking Run. |
| `experimentHint` | Guided experimentation prompt telling the learner *what to vary and observe* — **MUST NOT reveal the exact numeric answer or direct fix** (`P2A-072`). |
| `progressiveHints` | 3-element tuple `[Hint 1 (Observe), Hint 2 (Strategy/Rule), Hint 3 (Exact Step)]`, revealed one level at a time only on learner request. |
| `debugTip` | Specific debugging guidance referencing observable canvas/readout properties. |
| `workedExample` | `{ title, description, steps, takeaway }` — a complete worked example **distinct from the assessed challenge** so the learner understands the underlying principle. |
| `independentChallenge` | Open-ended creative transfer task (typically in Free Draw) with no single prescribed answer. |
| `explainPrompt` | Reflection question requiring the learner to explain *why* the geometry/algorithm works (must not give away its own answer). |
| `masterExtension` | Mathematically verified extension activity. |
| `curriculumAlignment` | `{ status: 'pending-verification' | 'verified', framework, topicArea, note }`. **Never invent curriculum indicator codes**; mark `'pending-verification'` until official NaCCA / Cambridge documents are supplied (`P2A-070`). |
| `culturalNote` *(optional)* | Required on any culturally inspired pattern (`kind: 'original-geometric-inspired'`). Must accurately describe original geometric designs without claiming historical Adinkra/Kente authenticity unless verified by a named authoritative source (`P2A-066`, `P2A-068`). |
| `starterProgram` | Must be genuinely incomplete/buggy and **FAIL** `gradeArtProgram` on open (`P2A-002`), and be solvable in **3 edits or fewer**. |
| `solutionProgram` | Must **PASS 100%** of deterministic checks in `gradeArtProgram`. |
| `goal` | Deterministic geometric & structural constraints (`ArtChallengeGoal`), accepting mathematically equivalent solutions (e.g. left vs right turns). |

---

## 3. Quality & Differentiation Guardrails (Enforced by Automated Tests)
1. **Reading-Level Ceilings (Flesch-Kincaid proxy across learner-facing text):**
   - **Primary (Basic 4–6):** `< 6.0` (avoid unexplained jargon like "exterior angles" or "rotational symmetry").
   - **JHS (Basic 7–9):** `< 8.0`.
   - **Advanced (SHS / Cambridge 0478 IGCSE; Cambridge 9618 AS & A Level):** `< 10.0`.
2. **Command Progression (`P2A-073`):** Ordered across Primary → JHS → Advanced, each non-baseline project introduces **at most 1 new command type** vs earlier projects (`penDown` -> `backward` -> `penUp` -> `goto` -> `turnRight`).
3. **Mathematical & Arithmetic Accuracy (`P2A-067`, `P2A-069`):** Every numerical span, turn sum, and geometric statement in learner text must match the deterministic engine output (e.g., three 70-unit tiles starting at `-120`, `-40`, `40` span `-120` to `+110`).
4. **No Spoiler Hints (`P2A-072`) & Assisted vs Independent Mastery:** `experimentHint` must never state exact fix values (e.g. "Change ... from 3 to 4" or "Fix ... to 144°"); exact steps belong exclusively in `progressiveHints[2]` (Hint 3). Completing a challenge after revealing Hint 3 is explicitly labeled **Assisted Completion** (`data-completion-tier="assisted"`), whereas solving without Hint 3 earns **Independent Mastery** (`data-completion-tier="independent"`).
