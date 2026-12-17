# Step 5H Phase B — Shared Visual Execution Foundation (Bounded Implementation Plan)

- **Author:** Gemini (Primary Developer)
- **Date:** 2026-12-17
- **Status:** **PLANNING ONLY — IMPLEMENTATION STRICTLY GATED.** Do NOT commence Phase B code changes until all applicable Phase A exit gates (`P2A-092` / `e2e-academics-app-emulator` / owner dispositions `P2A-087`, `P2A-123`, `P2A-094`) are satisfied and **explicit owner approval** is granted.
- **Benchmarks Retained:** Brilliant.org (guided discovery, Predict → Step → Observe → Explain) and Log2Base2 (step-by-step animated visual memory & variable inspection).

---

## 1. Architectural Contract (Preserved Unchanged)

Phase B builds directly on the verified `ExecutionTraceEvent` contract in `src/lib/coding-platform/execution-contract.ts` without breaking any existing Phase A consumer:

```ts
export interface ExecutionTraceEvent {
  stepIndex: number;
  commandId?: string;
  line?: number;
  label: string;
  detail?: string;
}
```

### Bounded Backward-Compatible Extension (`VisualExecutionFrame`)
Phase B introduces an optional, strictly bounded `VisualExecutionFrame` payload attached to trace snapshots (never breaking `ExecutionTraceEvent`):
- `stepIndex: number` (0..`MAX_TRACE_STEPS`, capped at `500` steps)
- `line: number` (1-based active source line)
- `eventKind: 'line' | 'call' | 'return' | 'branch' | 'loop-iter' | 'output' | 'error'`
- `locals: ReadonlyArray<{ name: string; typeTag: string; valuePreview: string; changed: boolean }>` (capped at 24 variables, 120-char preview per value)
- `callStack: ReadonlyArray<{ fnName: string; depth: number; argsPreview: string }>` (capped at depth 16)
- `collectionDiff?: { name: string; kind: 'list' | 'dict'; highlightedIndices: number[]; summary: string }` (capped at 32 items)
- `stdoutDelta?: string` (cumulative output capped at existing `200_000` chars)

---

## 2. Four Core Capabilities (Reusable via `InteractiveEngineRegistry`)

1. **Guided Execution Stepper (Step Forward / Back / Play / Pause / Reset):**
   - Pure client-side deterministic replay over the captured trace array (`0` AI credits, `0` Firestore reads/writes).
   - Synchronised active-line highlight in the code panel (keyboard navigable: `ArrowRight`/`ArrowLeft`/`Space`/`Home`, `aria-live="polite"` step narration, `min-h-[44px]` WCAG 2.2 touch targets).
2. **Variable & Memory Inspector (Log2Base2-inspired):**
   - Visual memory boxes showing variable name, type badge (`int`, `str`, `list`, `bool`), current value, and explicit **change-highlight indicator** (colour + badge text `"updated"` so colour-blind learners see state mutations).
   - Indexed box-strip visualiser for lists/arrays (highlighting active loop index `i`) and key-value table for dictionaries.
3. **Visual Program State (Call Stack & Loop Counters):**
   - Compact call-stack frames showing active function calls, parameters, and return values (for functions & recursion).
   - Loop iteration counter badge (`Iteration 3 of 5`) and branch evaluation indicator (`condition True → enters if-block`).
4. **Synchronised Learning Feedback (Brilliant.org-inspired):**
   - Optional **Predict Next State** checkpoint before stepping past a key line (e.g., *"What will `total` be after line 4?"*) with immediate deterministic verification against the actual trace frame.
   - Integrates seamlessly with existing `formatFriendlyCodingError` diagnostics when an error frame is reached.

---

## 3. Security, Performance & Modular-Monolith Boundaries

- **Untrusted Learner Code Gate (Permanent):** Python trace capture MUST run exclusively inside the existing isolated opaque-origin Pyodide sandbox (`src/lib/python-runner.ts`, `sys.settrace` with strict step/frame/string caps inside the worker — never in the application origin, never exposing cookies/IndexedDB/Cache/auth).
- **Pseudocode & Art Studio Reuse:** Pseudocode interpreter (`src/lib/pseudocode-runner.ts`) and Art Studio (`ArtCodingStudio.tsx`) emit the same `VisualExecutionFrame` / `ExecutionTraceEvent` stream, making one shared `VisualExecutionInspector` component serve Python, Pseudocode, and Art Studio.
- **Selective Loading & Isolation:** Loaded only via `next/dynamic(..., { ssr: false })` on student-enrichment coding routes; **zero** imports in core school management routes (`architecture-boundaries.test.ts`).
- **Low-Data Fallback:** Every interactive config requires a plain-text `fallbackText` trace table for offline/low-bandwidth devices.
- **Authoring Kit Compatibility:** Backward-compatible additive schema fields in `INTERACTIVE_LESSON_AUTHORING_GUIDE.md` (no downgrade of v2.9).

---

## 4. Planned Verification Gates (When Authorised)

1. **Independent Reference Oracle:** 100+ deterministic Python/Pseudocode trace fixtures (loops, conditionals, list mutations, function calls, recursion, zero-division/index errors) compared against exact expected step/variable/stack snapshots.
2. **Sandbox Adversarial Regression:** Re-run full V1–V24 Python adversarial suite + manifest gate to prove trace instrumentation introduces zero sandbox escapes or memory ceiling regressions (256 MiB WASM ceiling preserved).
3. **Real-Browser Multi-Viewport & Accessibility:** Chromium, WebKit, and Firefox E2E across Desktop (`1280×800`), Tablet (`768×1024`), and Mobile (`360×800`) asserting `≥44 px` touch targets, keyboard stepping, `0` horizontal overflow, and `0` axe WCAG A/AA violations.
4. **Exit Gate:** `productionVersion` remains unchanged until independent Claude audit, owner approval, and manual Vercel promotion.
