# Step 5H Phase B — Consolidated Design Checkpoint (G-B0)

**Date:** `2026-12-17`  
**Author:** Gemini (Primary Developer)  
**Branch:** `feat/step5h-phase-b-shared-visual-execution` (branched from `ef065a27ffeefa8b39414da4ec50d099c25fec05`)  
**Accepted Baseline:**
- Application Foundation: `b3c4d515ae193d6b471daeff18cf06d930c36a23` (Foundation Verification Run #155 `50066643092` — 7/7 PASS)
- Documentation & Tooling Successor: `ef065a27ffeefa8b39414da4ec50d099c25fec05` (Authoring Kit `v2.10r2`, Art Studio `v1.10`)
- Independent Audit Certificates: C-08 (`1755dbc0`) & C-09 educational reconciliation (`3102ea2e`)
- School Management Baseline: `origin/fixed-version` @ `088b724c86947ec22dcda29df55208a0207e6dc5` (unchanged since `b3c4d515`; zero unrelated merges)
- Separate D-053 Security Track: `fdfa6fa9` / `c6f6bd43` (strictly excluded from Phase B)

---

## 1. Reconciliation of All 7 Claude C-09 Findings & 14 Coordinator Refinements

| # | Design Requirement | Authoritative Phase B Contract |
|---|---|---|
| 1 | **Deterministic Replay vs Deterministic Execution** | **Replay** over a captured immutable `VisualExecutionTrace` is 100% deterministic (stepping forward/back/scrubbing to index `k` yields identical state from any path; `0` re-execution). **Execution** is deterministic for pure programs; non-deterministic sources (`random`, `time`, unseeded entropy) are explicitly flagged (`nonDeterministicSources?: string[]`) rather than falsely claiming identical cross-run hashes. Canonical value serializer **never** invokes user `__repr__`, **never** leaks raw memory addresses (`id()`/`0x...`), sorts set/dict keys deterministically, and normalizes `-0.0`/`NaN`/`Infinity`. |
| 2 | **Execution-Session & Source/Input Revision Identity** | Every `VisualExecutionTrace` carries a unique `executionSessionId`, canonical SHA-256/FNV `sourceRevisionHash` (over LF-normalized source), and `inputRevisionHash` (over normalized stdin). |
| 3 | **Before-Execution vs After-Execution Semantics** | Standardized across Python, Pseudocode, and Art Studio via explicit `timingSemantics: 'after-line'`: each `line`/`loop-iter`/`branch`/`output` frame captures the state **immediately after** executing `frame.line` (or `frame.commandId`). Function entry (`call`) captures bound arguments before body execution; function exit (`return`) captures the return value before popping the stack frame. Frame `0` is optionally the initial pre-run frame (`eventKind: 'start'`) when helpful, clearly labelled. |
| 4 | **Stale-Trace Invalidation on Source/Input Edits** | `isTraceStale(trace, currentSource, currentInput)` compares `sourceRevisionHash` and `inputRevisionHash`. Any edit marks the trace **stale**, displays a prominent `"Source edited — trace is stale; re-run to inspect updated code"` banner, and blocks mastery/prediction credit until re-executed. |
| 5 | **Complete, Truncated, Failed, Timed-Out & Cancelled States** | Explicit `status: 'complete' | 'truncated' | 'failed' | 'timed-out' | 'cancelled'`. Truncation is **never silent**: reaching any step/payload/depth cap emits an explicit terminal marker frame (`eventKind: 'truncated'`, `truncatedReason`). |
| 6 | **Partial-Trace Non-Mastery Guard** | `canAwardMasteryEvidence(trace, isStale)` returns `true` **only** when `trace.status === 'complete' && !isStale`. Partial, truncated, failed, timed-out, cancelled, or stale traces can NEVER be represented as complete execution or mastery evidence. |
| 7 | **Consistent Binary Byte Units & Hard Resource Caps** | All limits use exact binary units (`1 KiB = 1,024 bytes`, `1 MiB = 1,048,576 bytes`): `MAX_TRACE_STEPS = 500`, `MAX_LOCALS_PER_FRAME = 24`, `MAX_VALUE_PREVIEW_CHARS = 120`, `MAX_CALL_STACK_DEPTH = 16`, `MAX_COLLECTION_ITEMS = 32`, `MAX_STDOUT_CHARS = 200_000`, `MAX_TRACE_PAYLOAD_BYTES = 524_288` (`512 KiB` UTF-8 bytes), Pyodide WASM ceiling `256 MiB`. Enforced inside the runtime AND validated on host receipt. |
| 8 | **Variable Scope, Arguments, Return Values & Mutation Semantics** | `locals` reflects the active top-of-stack frame (lexically scoped); `callStack` records `fnName`, `depth`, `argsPreview`, and `returnPreview`. `changed: true` marks variables newly created or whose canonical preview/collection snapshot changed since the immediately preceding frame in the same scope. |
| 9 | **Collection Snapshots & Reference Identity** | Collection panels are explicitly labelled **`Value Snapshot`** (never misrepresenting physical RAM layout). Where reliable (built-in Python `list`/`dict` inside the sandbox), deterministic session-local sequential alias badges (`ref#1`, `ref#2`, … — never raw memory addresses!) indicate aliasing when two variables point to the same mutable container. |
| 10 | **Sandbox Isolation & Trace Data Path Verification** | Python `sys.settrace` runs strictly inside the existing opaque-origin Pyodide iframe/worker (`sandbox="allow-scripts"`, no `allow-same-origin`, restrictive CSP). Only structured-clone plain JSON objects cross `postMessage`; host validates every trace with `sanitizeVisualExecutionTrace()` rejecting extra/unknown keys, non-finite numbers, invalid `eventKind`, over-cap payloads, and prototype-pollution keys (`__proto__`, `constructor`, `prototype`). Safe preview forbids `__repr__` recursion/side effects and strips internal Pyodide frames. |
| 11 | **Guided vs Independent Outcome & Mastery Semantics** | Strictly distinguishes 4 tiers: (1) `[Guided Exploration — formative observation, not independent mastery]`; (2) `[Guided Completion (hints used) — formative practice, not independent mastery]`; (3) `[Independent Step Prediction — evidence for this step only, not full concept mastery]`; (4) `[Independent Mastery]` (only when all required checks + transfer pass on a complete, non-stale trace without disclosure). No persistent mastery ledger in Phase B. |
| 12 | **Supported Constructs, Unsupported Constructs & Actual Browser Coverage** | Explicitly enumerates verified constructs per runtime (Python core subset, Cambridge Pseudocode interpreter subset, Art Studio turtle commands) and unsupported constructs (`async`/`await`, threads, generators, C-extensions, metaclasses, deep recursion > 16, > 500 steps). Browser evidence reports Chromium, Firefox, WebKit, and physical Safari/iOS separately — never equating viewport emulation with physical devices. |
| 13 | **Authoring Kit Baseline & Successor** | Baseline is **Authoring Kit `v2.10r2`** (`ef065a27`); cumulative successor is **Authoring Kit `v2.11`** (folding in `KIT-N1` and `SCHEMA-IM1` after verifying legacy compatibility; preserving `v2.9`, `v2.10`, `v2.10r2` and Art Studio `v1.9`, `v1.10` unchanged). |
| 14 | **Restored Original Step 5H Roadmap** | **Phase B:** Shared Visual Execution → **Phase C:** Python Academy Guided Discovery → **Phase D1:** Logic Lab → **Phase D2:** Grid Navigator → **Phase E:** Bounded Scratch-style Game Zone → **Step 6:** Final Foundation Integration & Independent Verification. |

---

## 2. Reproducible Verification & Stage Gates (Aligned to C-09)
- **G-B1 (Contract & Schema):** `src/lib/coding-platform/visual-execution.ts` + strict sanitizer/validator + positive/negative/boundary tests.
- **G-B2 (Tracers):** Python sandbox trace adapter (`src/lib/python-runner.ts`), Pseudocode trace adapter (`src/lib/pseudocode-runner.ts`), Art Studio trace adapter (`src/lib/art-studio/turtle-engine.ts`), verified by **100+ independent reference oracle fixtures**.
- **G-B3 / G-B4 (Inspector UI & Pedagogy):** `src/components/coding-platform/VisualExecutionInspector.tsx` — Predict → Execute → Observe → Explain → Apply, non-disclosing checkpoints, narration sync hook, stale/partial banners, Low-Data fallback table, WCAG 2.2 `>= 44×44px` controls, Playwright desktop/tablet/mobile-portrait/mobile-landscape tests.
- **G-B5 (Integration & Kit `v2.11`):** All 7 Foundation Verification CI jobs green on exact final SHA + cumulative Authoring Kit `v2.11` + `.sha256` sidecar.
