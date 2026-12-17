# Cumulative Authoring Kit v2.10 Compatibility Proposal (G-05)

- **Author:** Gemini (Primary Developer)
- **Date:** 2026-12-17
- **Preserved Authoritative Baseline:** `docs/audit/2026-11-29/GAM-EDU-Interactive-Lesson-Authoring-Kit-v2.9.zip` — SHA-256 `14cbb7ae836157f1b98fb6e2d60bb7878fdf276e8ebd85ad28e30e896310d10b` (175 entries). **Unchanged, never replaced or downgraded.**
- **Status:** Backward-compatible additive specification proposal for cumulative v2.10 (to be packaged only after foundation successor acceptance).

---

## 1. Educational Mode Taxonomy (Four Distinct Pedagogical Regimes)

To preserve Brilliant.org-style guided discovery without compromising assessment integrity, Authoring Kit v2.10 formalises four distinct, non-overlapping educational modes across interactive engines:

| Mode | Schema Configuration | Live Measurements / Guides | Hints & Explore Further | Outcome Kind Recorded |
|---|---|---|---|---|
| **1. Exploration** | `interactionMode: 'exploration'` (and `isAssessment: false`) | Allowed — displays live derived angles/ratios/curves to support discovery | Enabled | `guided-exploration` (formative, never mastery) |
| **2. Deduction** | `interactionMode: 'deduction'` (default on `circle-theorems`) | **Target answer hidden** before verified attempt; non-answer geometric givens only; wrong-answer feedback gives conceptual guidance with zero numeric answer disclosure; Reset re-hides verified answer | Optional non-leaking conceptual hints | `independent-deduction` |
| **3. Guided Practice** | `learningMode: 'guided'` / `examples[]` bank + `prediction` | Scaffolded step prompts, optional prediction-before-construction, worked examples | Enabled (progressive hints, Explore Further sandbox) | `guided-practice` |
| **4. Independent Mastery / Assessment** | `isAssessment: true` (and `interactionMode: 'deduction'` where applicable) | Zero target disclosure, zero pre-filled answers, zero numeric hints | **Disabled** (hints, prediction scaffolding, and Explore Further hidden automatically by `ConstructionLabShell`) | `independent-mastery` |

---

## 2. Backward Compatibility & Migration Rules

1. **Zero breaking schema changes:** Every existing v2.0–v2.9 lesson JSON remains 100% schema-valid without modification.
2. **Fail-closed safe default for existing circle-theorem slides:** When `circleTheorem.interactionMode` is omitted in existing lesson JSONs, `GeometryConstructorLab` defaults to `'deduction'` so no existing assessment/deduction slide can accidentally leak `measuredAngleDeg` or `expectedAngleDeg`.
3. **Opt-in discovery slides:** Authors who intentionally want a live measurement readout on an introductory discovery slide simply add `"interactionMode": "exploration"` to `circleTheorem`; existing `targetPrompt` and `fixedAnglesDeg` fields remain unchanged.
4. **No lesson-specific React components:** All mode handling lives inside reusable shared engines (`GeometryConstructorLab`, `PhysicsWorkbenchLab`, `ConstructionLabShell`) and `interactive-schema.ts`.
5. **Touch-target & Low-Data guarantees:** v2.10 authoring checklist requires `min-h-[44px] min-w-[44px]` WCAG 2.2 touch targets on interactive controls, non-empty Low-Data `fallbackText` that never leaks answers on deduction/assessment slides, and `productionVersion` unchanged until manual Vercel promotion.
