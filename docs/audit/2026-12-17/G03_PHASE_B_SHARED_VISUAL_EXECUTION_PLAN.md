# Step 5H Phase B — Shared Visual Execution Foundation (Bounded Implementation Plan)

- **Author:** Gemini (Primary Developer)
- **Date:** `2026-12-17`
- **Status:** **PLANNING & COORDINATOR REVIEW ONLY — IMPLEMENTATION STRICTLY GATED.** Zero Phase B code has been written. Implementation must not start until ChatGPT completes coordinator review and the owner issues explicit commencement approval.
- **Accepted Phase A Anchor:**
  - Application Foundation: `origin/integration/foundation-successor-on-088b724c` @ `b3c4d515ae193d6b471daeff18cf06d930c36a23` (Foundation Verification Run #155 `50066643092` — 7/7 jobs PASS)
  - Documentation & Tooling Successor: `origin/docs/authoring-kit-v210r2-and-exporter` @ `ef065a27ffeefa8b39414da4ec50d099c25fec05` (Authoring Kit `v2.10r2`, SHA-256 `b1f46a254b13d2bc7a5c618ffb69b789bf9b537a6884becd9e1ecb2f11a5596b`; Art Studio `v1.10`, canonical LF SHA-256 `5858acbd7fbc57ff87db944e669a9f105d67409a4fd0522ad7c8da9f0f687a77`)
  - Independent Exit Certificate: Claude C-08 @ `1755dbc0cd4dfb9c99a423c61b03d2bf6f079aa0` (`docs/audit/2026-12-17/C08_FINAL_PHASE_A_EXIT_CERTIFICATE.md`)
- **Educational Inspiration:** Brilliant.org (guided discovery, Predict → Step → Observe → Explain, non-disclosing checkpoints) and Log2Base2 (step-by-step animated memory boxes, variable mutation highlights, loop counters, and call-stack inspection) — original pedagogical design only, zero proprietary content copied.

---

## 1. Existing Reusable Capabilities (Preserved Unchanged)
Phase B builds directly on verified foundation modules already accepted in `b3c4d515`:
- **`src/lib/coding-platform/execution-contract.ts`:** `CodingLanguage`, `CodingDiagnostic`, `ExecutionTraceEvent`, `ExecutionTraceHook`, `SharedCodingResult`, and `formatFriendlyCodingError`.
- **`src/lib/python-runner.ts`:** Opaque-origin Pyodide sandbox with restrictive CSP, validated `postMessage` protocol, 256 MiB WASM ceiling, timeout/stop cancellation, and V1–V24 adversarial protections.
- **`src/lib/pseudocode-runner.ts`:** Deterministic client-side Cambridge/NaCCA pseudocode interpreter (zero `eval`/`new Function`).
- **`src/lib/art-studio/turtle-engine.ts` & `ArtCodingStudio.tsx`:** Deterministic turtle execution emitting step-level trace events and synchronized visual-to-Python/Pseudocode code preview.
- **`src/lib/narrated-lessons/InteractiveEngineRegistry.ts` & `interactive-schema.ts`:** Version-gated engine registration, schema validation (`assertValidLessonInteractives`), and Low-Data `fallbackText` enforcement.
- **`ConstructionLabShell` / WCAG 2.2 Accessibility Patterns:** Proven `>= 44×44px` touch targets, keyboard controls, and `0` horizontal overflow at `360px` / `768px` / `1280px`.

---

## 2. Proposed Additive Capabilities (Bounded to Shared Visual Execution)
1. **`VisualExecutionFrame` Additive Contract:** Optional, bounded trace-frame array attached to `SharedCodingResult` (`visualFrames?: VisualExecutionFrame[]`) alongside existing `traceEvents?: ExecutionTraceEvent[]`.
2. **Python Sandbox Trace Adapter:** Bounded `sys.settrace` collector running strictly inside the Pyodide worker when `captureTrace: true` is requested.
3. **Pseudocode & Art Studio Trace Emitters:** Lightweight adapters emitting compatible `VisualExecutionFrame` snapshots from `pseudocode-runner.ts` and `turtle-engine.ts`.
4. **Shared `VisualExecutionInspector` UI Component:** One reusable React component (loaded via `next/dynamic(..., { ssr: false })`) providing deterministic stepping/replay, variable/memory inspection, loop/branch badges, call-stack frames, synchronised code line highlighting, and optional Predict-Next-State checkpoints.

---

## 3. Execution and Trace Architecture
Phase B preserves `ExecutionTraceEvent` without breaking any existing consumer:

```ts
// Existing contract in src/lib/coding-platform/execution-contract.ts (UNCHANGED)
export interface ExecutionTraceEvent {
  stepIndex: number;
  commandId?: string;
  line?: number;
  label: string;
  detail?: string;
}

// Proposed additive Phase B extension (OPTIONAL on SharedCodingResult)
export interface VisualExecutionFrame extends ExecutionTraceEvent {
  eventKind: 'line' | 'call' | 'return' | 'branch' | 'loop-iter' | 'output' | 'error';
  locals: ReadonlyArray<{
    name: string;
    typeTag: 'int' | 'float' | 'str' | 'bool' | 'list' | 'dict' | 'tuple' | 'None' | 'other';
    valuePreview: string; // capped at 120 chars
    changed: boolean;
  }>;
  callStack: ReadonlyArray<{
    fnName: string;
    depth: number;
    argsPreview: string; // capped at 120 chars
    returnPreview?: string;
  }>;
  controlFlow?: {
    loopLabel?: string;
    iteration?: number;
    maxIterationsHint?: number;
    branchCondition?: string;
    branchTaken?: boolean;
  };
  collectionView?: {
    name: string;
    kind: 'list' | 'dict';
    entries: ReadonlyArray<{ key: string; valuePreview: string; highlighted: boolean }>;
    truncated: boolean;
  };
  stdoutDelta?: string;
}
```

- **Capture-Then-Replay Pipeline:** Learner code executes once inside its deterministic runtime (Pyodide sandbox for Python; pure JS interpreter for Pseudocode/Art Studio), producing a bounded immutable array of `VisualExecutionFrame` objects. All stepping, rewinding, and replay occur purely over that immutable array in memory (`0` re-executions, `0` AI calls, `0` Firestore reads/writes).

---

## 4. Supported Language Constructs (Phase B Scope)
- **Python (NaCCA JHS/SHS & Cambridge 0478/9618 core subset):**
  - Variables & primitive assignments (`int`, `float`, `str`, `bool`, `None`) and arithmetic/boolean expressions.
  - Conditionals (`if` / `elif` / `else`) with condition outcome badges.
  - Counted and conditional loops (`for ... in range(...)`, `for item in list`, `while`) with iteration counters.
  - Collections: 1D `list` (indexing, append, update, slicing preview) and flat `dict` (key lookup/update).
  - User-defined functions (`def`, positional arguments, local scope isolation, `return` values, bounded recursion up to stack depth 16).
  - `print()` stdout deltas and deterministic runtime errors (`ZeroDivisionError`, `IndexError`, `NameError`, `TypeError`) mapped through `formatFriendlyCodingError`.
- **Pseudocode (`pseudocode-runner.ts`):** `DECLARE`/assignment, `IF/THEN/ELSE/ENDIF`, `FOR/NEXT`, `WHILE/ENDWHILE`, `REPEAT/UNTIL`, 1D arrays, `OUTPUT`, and `PROCEDURE`/`FUNCTION` calls where supported by the interpreter.
- **Art Studio (`turtle-engine.ts`):** Synchronised `Repeat` iteration counter, turtle position/heading/pen-state variables, and active block/Python line highlight.

---

## 5. Unsupported Constructs and Explicit Limitations
- **NOT supported in Python trace capture (explicitly documented to authors & learners):**
  - Asynchronous code (`async`/`await`), multithreading/multiprocessing, generators/coroutines (`yield`), custom metaclasses, C-extension internals, network/filesystem I/O, or third-party external packages outside the vetted Pyodide standard library.
  - Deep recursion (> 16 frames), huge collections (> 32 rendered items — truncated with explicit `"… (+N more)"` badge), or long-running loops (> 500 captured trace steps — trace stops capturing with explicit `"Trace cap reached (500 steps)"` notice while execution obeys existing timeout/output caps).
- **NOT in Phase B:** Persistent cross-session student mastery database, teacher grading backend, AI-generated line explanations, full Scratch-style block editor (Phase C), or game-loop physics/canvas debugger (Phases D–E).

---

## 6. Variable and Memory Inspection
- **Memory Boxes (Log2Base2-inspired):** Each local variable renders as a structured card displaying variable name, explicit type badge (`int`, `str`, `list`, `bool`), formatted value preview (`<= 120` chars), and an explicit non-colour-only **`Updated`** badge (plus subtle highlight) whenever `changed === true` relative to the previous frame.
- **Collection Visualiser:** Lists render as an indexed horizontal box strip (`[0]`, `[1]`, `[2]`, …) highlighting mutated or actively indexed elements; dictionaries render as a compact `key → value` table (capped at 32 visible entries with truncation notice).
- **Scope Separation:** Locals reflect the active top-of-stack frame; entering a function visually scopes variables to that frame so learners see parameter binding and local isolation clearly.

---

## 7. Loop and Conditional Visualisation
- **Loop Counter Badge:** Displays active loop iteration (`Iteration 3` or `Iteration 3 of 6` for static `range(N)` / `Repeat N`) alongside the loop variable's current value.
- **Branch Evaluation Indicator:** On `branch` frames, explicitly shows whether the condition evaluated `True` (entering branch) or `False` (skipping to `elif`/`else`/next statement) using text + icon (never colour alone).

---

## 8. Function and Call-Stack Inspection
- **Compact Call-Stack Panel:** Renders active frames bottom-to-top (`<module>` → `factorial(3)` → `factorial(2)` → …) capped at depth `16`, showing function name, bound argument preview, and return value badge on `return` frames before the frame pops.
- **Recursion Clarity:** Each recursive call gets a distinct frame entry with its own local variable snapshot so learners can step down into base cases and watch return values unwind.

---

## 9. Deterministic Stepping and Replay
- **Controls:** `Step Forward`, `Step Back`, `Play / Pause` (adjustable speed: Slow / Normal / Fast), `Reset to Step 0`, and direct `Step Scrubber` slider (`Step k of N`).
- **Determinism Guarantee:** Stepping forward and backward between any two indices `i` and `j` is 100% deterministic because every frame stores a self-contained bounded snapshot; stepping back never mutates state or re-runs user code.
- **Keyboard Operability:** `ArrowRight` (Step Forward), `ArrowLeft` (Step Back), `Space` (Play/Pause when stepper focused), `Home` (Reset to Step 0), `End` (Jump to final frame).

---

## 10. Synchronised Code Highlighting and Explanatory Feedback
- **Active Line Highlight:** Synchronises the current `frame.line` with the code viewer (gutter marker + high-contrast line band + screen-reader `aria-current="step"`).
- **Deterministic Step Caption (`aria-live="polite"`):** Concise, template-generated explanation of the current step (e.g., `"Line 4: updated total to 15 (int)"`, `"Line 7: returned 6 from factorial(3)"`) — zero AI calls.
- **Error Frame Integration:** When execution terminates on an error frame, highlights the offending line and displays `formatFriendlyCodingError(rawError)` (plain-language headline, explanation, and non-disclosing fix hint).

---

## 11. Prediction, Observation and Guided Discovery (Brilliant.org-Inspired)
- **Predict → Step → Observe → Explain Mode:** Lesson authors may attach an optional `predictionCheckpoint` to a specific `stepIndex` or `line` (e.g., *"Before stepping past line 5, what will `total` equal?"*).
- **Non-Disclosing Integrity:** Consistent with Authoring Kit `v2.10r2`, deduction checkpoints never reveal the target value in the memory inspector or hint text before submission; stepping past the checkpoint is gated until the learner submits a prediction (in deduction mode) or explicitly opts into guided exploration (`interactionMode: 'exploration'`).
- **Honest Outcome Labelling:** Explicitly distinguishes `[Guided Exploration — formative observation, not independent mastery]`, `[Guided Completion (hints used) — formative practice, not independent mastery]`, and `[Independent Deduction]` (labelled independent evidence; no persistent mastery ledger claimed).

---

## 12. Mobile Accessibility (WCAG 2.2 AA / AAA Target)
- **Touch Targets:** Every stepper button (`Step Back`, `Step Forward`, `Play/Pause`, `Reset`), speed selector, tab switcher, and prediction submit button uses `min-h-[44px] min-w-[44px]` (meeting WCAG 2.2 SC 2.5.8 24px AA minimum and targeting SC 2.5.5 44px AAA).
- **Responsive Layout (`360px` / `768px` / `1280px`):**
  - Desktop (`>= 1024px`): 2-column side-by-side (Code + Stepper on left; Variable/Memory + Call Stack + Output on right).
  - Tablet (`768px`) & Mobile (`360px`): Stacked single-column with sticky compact stepper bar and horizontally scrollable collection strips inside `overflow-x-auto` containers (`0` page-level horizontal overflow).
- **Non-Visual & Low-Data Accessibility:** Full keyboard navigation, visible focus rings, `aria-live="polite"` step narration, non-colour-only status badges, and mandatory plain-text `fallbackText` trace table for low-bandwidth/screen-reader fallback.

---

## 13. Performance and Resource Budgets
- **Hard Trace Caps (Enforced Inside Runtime):**
  - `MAX_TRACE_STEPS = 500` frames per run
  - `MAX_LOCALS_PER_FRAME = 24` variables
  - `MAX_VALUE_PREVIEW_CHARS = 120` chars per value
  - `MAX_CALL_STACK_DEPTH = 16` frames
  - `MAX_COLLECTION_ITEMS = 32` rendered elements
  - `MAX_STDOUT_CHARS = 200_000` (existing sandbox limit)
  - `MAX_TRACE_PAYLOAD_BYTES = 512_000` (512 KiB hard serialization cap before `postMessage`)
- **UI Rendering Budget:** Frame-to-frame step transition `< 16 ms` (pure React state index update over memoised frame array); Pyodide WASM memory ceiling preserved (`<= 256 MiB`); Chromium memory re-verified across multi-run sequences (referencing P2A-123 guidance).

---

## 14. Sandbox Isolation (Permanent Security Gate)
- **Opaque-Origin Execution Only:** Python `sys.settrace` runs **only** inside the existing sandboxed opaque-origin iframe/worker (`src/lib/python-runner.ts`), with `sandbox="allow-scripts"` (no `allow-same-origin`), restrictive CSP, and strict schema validation on all `postMessage` frames.
- **No Sensitive Exposure:** Trace serializer strips internal Pyodide/JS bridge frames (`<pyodide>`, `_pyodide`, `importlib`), never exposes host globals, cookies, `localStorage`, IndexedDB, Cache Storage, or Firebase auth tokens, and rejects prototype-pollution keys (`__proto__`, `constructor`, `prototype`) in deserialized trace objects.
- **Core School Management Isolation:** Zero direct or transitive imports into `finance`, `accounts`, `attendance`, `admin`, `students`, `staff`, or `dashboard/layout.tsx` (enforced by `architecture-boundaries.test.ts`).

---

## 15. Backward Compatibility
- **Zero Breaking Changes to Phase A:**
  - `ExecutionTraceEvent` and `SharedCodingResult` remain 100% backward-compatible (`visualFrames` is optional; `captureTrace` defaults to `false` unless requested).
  - Existing Art Studio v1.9 / v1.10 packages, Geometry (`geometry-constructor`), Physics (`physics-workbench`), SQL, Boolean Logic, and Python/Pseudocode runners continue working identically without modification.
  - `SUPPORTED_INTERACTIVE_ENGINES` preserves existing `productionVersion` gates until independent Claude audit and explicit owner activation.

---

## 16. Educational and Technical Acceptance Criteria (Before Phase B Exit)
1. **Independent Reference Oracle (`>= 100` Fixtures):** Deterministic Python + Pseudocode test fixtures covering assignments, conditionals, loops, 1D lists, dicts, functions, recursion, and runtime errors compared against exact expected step/variable/stack snapshots (100% exact match).
2. **Negative & Boundary Controls:** Infinite loop timeout, recursion > 16 frames, loop > 500 steps, collection > 32 items, payload > 512 KiB, unsupported construct graceful fallback, and prototype-pollution message rejection.
3. **Python Sandbox Adversarial Regression:** Full V1–V24 adversarial security suite passes with trace capture enabled; zero sandbox escapes; 256 MiB WASM ceiling preserved.
4. **Educational Integrity Controls:** Positive & negative tests verifying Predict-Next-State non-disclosure in deduction mode, explicit guided-vs-independent outcome labels, Reset clearing hint flags, and zero answer leaks in wrong-answer feedback.
5. **Real-Browser Multi-Viewport & Accessibility Verification:** Playwright suite across Desktop (`1280px`), Tablet (`768px`), and Mobile (`360px`) asserting `>= 44×44px` controls, keyboard stepping, `0` horizontal overflow, and `0` axe WCAG A/AA violations.
6. **Exact-SHA 7-Job Foundation Verification CI:** All 7 jobs pass on the exact Phase B candidate SHA, followed by independent Claude audit and explicit owner approval.

---

## 17. Cumulative Authoring Kit Requirements (`v2.11`)
Upon independent acceptance of Phase B, emit cumulative **Authoring Kit v2.11** (preserving `v2.9`, `v2.10`, and `v2.10r2` unchanged, with `.sha256` sidecar and canonical LF UTF-8 hashing):
- Fold in the two deferred minor `v2.10r2` items:
  - `KIT-N1`: Document preview-mode caveat (`allowDevOnlyEngines: true`) for Step 5E geometry examples (`minEngineVersion: '1.6.0'` vs shared `productionVersion: '1.3.0'`).
  - `SCHEMA-IM1`: Add strict `'deduction' | 'exploration'` enum validation for `circleTheorem.interactionMode` in `interactive-schema.ts` and document in `v2.11`.
- Document `VisualExecutionFrame`, `captureTrace`, `predictionCheckpoint` schema, supported vs unsupported Python/Pseudocode constructs, hard trace caps, mobile/accessibility checklist, and schema-validated example configs verified via `assertValidLessonInteractives`.

---

## 18. Subsequent Phase C, D and E Dependencies
- **Phase C (Visual Programming Studio / Block-to-Code Bridge):** Reuses Phase B's `VisualExecutionFrame` stream and `VisualExecutionInspector` so block programs step side-by-side with generated Python/Pseudocode and live memory boxes without building a second debugger.
- **Phase D (Algorithmic Thinking & Data-Structure Labs):** Extends Phase B's `collectionView` renderer (lists/dicts) to sorting/searching array pointers and 2D grids using the same deterministic capture-then-replay architecture.
- **Phase E (Bounded Creative/Game Zone Integration):** Reuses Phase B's deterministic trace/event caps, opaque-origin sandbox boundaries, and 6-tier mastery / non-disclosing transfer assessment patterns for interactive game-logic challenges.
