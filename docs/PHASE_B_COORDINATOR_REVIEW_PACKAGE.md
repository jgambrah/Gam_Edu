# GAM EDU — Step 5H Phase B Coordinator Review Package (Shared Visual Execution)

**Date:** `2026-12-17`  
**Author:** Gemini (Primary Developer)  
**Status:** **PLANNING & REVIEW ONLY — ZERO PHASE B IMPLEMENTATION CODE WRITTEN.**  
**Prerequisites Before Implementation:**
1. Claude final Phase A exit certificate confirming closure of documentation blocker B1 (`ef065a27` / Authoring Kit `v2.10r2`) on top of the independently accepted application foundation `b3c4d515` (C-07 audit commit `49395550`).
2. Owner-recorded dispositions for `P2A-092` (closed within documented CI scope), `P2A-123`, and `P2A-094` (with `P2A-087` closed via Option A on `bc06c49a`).
3. Explicit owner authorisation to open Step 5H Phase B implementation.

> **Status Note:** Phase A is **NOT yet declared exit-complete** until Claude independently accepts the corrected Authoring Kit `v2.10r2` and issues the final Phase A exit certificate.

---

## 1. Anchor to Accepted Phase A Application Foundation (Pending Final Exit Certificate)
- **Authoritative Base Candidate:** `origin/integration/foundation-successor-on-088b724c` @ `b3c4d515ae193d6b471daeff18cf06d930c36a23`
- **Verified CI Evidence:** Foundation Verification Run #155 (`50066643092`) — **7/7 jobs PASS** (including `e2e-academics-app-emulator`).
- **Authoritative Kits & Packages Preserved:**
  - Art Studio v1.9 (`docs/art-studio-phase-a-package.json`) & cumulative v1.10 (`docs/art-studio-phase-a-package-v1.10.json`).
  - Authoring Kit v2.9 (`docs/audit/2026-11-29/GAM-EDU-Interactive-Lesson-Authoring-Kit-v2.9.zip`) & cumulative v2.10 (`docs/audit/2026-12-17/GAM-EDU-Interactive-Lesson-Authoring-Kit-v2.10.zip`).
- **Educational Benchmarks Retained:** Brilliant.org (Predict → Step → Observe → Explain guided discovery, non-disclosing assessment) and Log2Base2 (step-by-step animated visual memory, variable inspection, and call-stack tracing).

---

## 2. Bounded Scope of Step 5H Phase B (Shared Visual Execution)
Full technical architecture is preserved in `docs/audit/2026-12-17/G03_PHASE_B_SHARED_VISUAL_EXECUTION_PLAN.md`. Summary of the four bounded deliverables once authorised:

1. **Backward-Compatible `VisualExecutionFrame` Extension:**
   - Preserves `ExecutionTraceEvent` in `src/lib/coding-platform/execution-contract.ts` unchanged.
   - Adds optional bounded `VisualExecutionFrame` snapshots (`MAX_TRACE_STEPS = 500`, `<= 24` locals, `120`-char previews, call-stack depth `<= 16`, collection diffs `<= 32` items, cumulative stdout `<= 200_000` chars).
2. **Guided Execution Stepper (Step Forward / Back / Play / Pause / Reset):**
   - Pure client-side deterministic replay (`0` AI credits, `0` Firestore reads/writes), synchronised line highlight, keyboard navigation (`ArrowRight`/`ArrowLeft`/`Space`/`Home`), `aria-live="polite"`, and `>= 44×44px` WCAG 2.2 touch targets.
3. **Variable, Memory & Call-Stack Inspector:**
   - Visual memory boxes with type badges (`int`, `str`, `list`, `bool`), explicit non-colour-only `"updated"` mutation badges, indexed list/array strip, dict key-value table, loop iteration counter, and call-stack frames.
4. **Synchronised Learning Feedback (Non-Disclosing):**
   - Optional **Predict Next State** checkpoint before stepping past key lines, with deterministic frame verification, explicit guided-vs-independent outcome labelling (consistent with Authoring Kit v2.10), and `formatFriendlyCodingError` integration.

---

## 3. Non-Negotiable Security, Architecture & Isolation Boundaries
- **Isolated Python Sandbox Gate (Permanent):** Python `sys.settrace` capture runs **exclusively** inside the existing opaque-origin Pyodide sandbox (`src/lib/python-runner.ts`), preserving the 256 MiB WASM ceiling and V1–V24 adversarial protections.
- **Core School Management Isolation:** Loaded exclusively via `next/dynamic(..., { ssr: false })` inside student-enrichment coding routes; zero imports in core school management modules (`architecture-boundaries.test.ts`).
- **Separate Security Track:** Phase B does **not** touch D-053 finance/procurement Firestore rules or production school data.
- **Under Construction Gate:** `NEXT_PUBLIC_STUDENT_ENRICHMENT_RELEASED` stays unset; manual Vercel production promotion only.

---

## 4. Proposed Verification & Acceptance Gates (When Authorised)
1. **100+ Independent Oracle Fixtures:** Python + Pseudocode deterministic trace fixtures verified against exact expected step/variable/stack snapshots.
2. **Sandbox Adversarial Suite:** Full V1–V24 Python adversarial security suite + memory ceiling verification.
3. **Multi-Viewport Browser & Accessibility Suite:** Desktop (`1280px`), Tablet (`768px`), Mobile (`360px`) asserting `>= 44px` touch targets, keyboard stepping, `0` horizontal overflow, and `0` axe WCAG A/AA violations.
4. **Cumulative Authoring Kit v2.11:** Additive authoring guidance and backward-compatibility tests preserving v2.9 and v2.10 unchanged.
5. **Independent Claude Audit:** Required prior to any integration or owner decision.
