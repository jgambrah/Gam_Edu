# GAM EDU — Step 5H Phase B (H-04)
# Educational Quality Evidence, Technical Verification Matrix & Bounded Classroom Pilot Protocol

**Date:** 19 December 2026
**Authoring Kit:** `v2.11r5` (`GAM-EDU-Interactive-Lesson-Authoring-Kit-v2.11r5.zip`)
**Example Lesson:** `phase-b-visual-execution-pilot-lesson` (`v2.11/examples/phase-b-visual-execution-lesson.json`)
**Status:** Technical engineering & authoring closure complete; **independent expert educational review and classroom pilot validation remain explicitly separate and pending.**

---

## 1. Strict Separation of Evidence Layers

Per GAM EDU permanent acceptance standards, this document strictly separates three evidence layers and **does not invent educational quality scores or claim classroom validation**:

| Evidence Layer | Status in H-04 | Authority |
|---|---|---|
| **1. Technical & Automated Verification** | **Executed & Measured** (exact numerators/denominators below) | Automated test suites (Vitest, Playwright, real Pyodide, schema validator) |
| **2. Independent Expert Educational Review** | **Pending** (checklist & evidence prepared for ChatGPT / Claude / subject reviewer) | Independent technical & educational coordinator / independent auditor |
| **3. Classroom Pilot Validation** | **Not Yet Executed** (bounded protocol defined in Section 4) | Partner-school teachers and learners under owner authorisation |

---

## 2. Technical Verification Matrix (100% Permanent Accuracy Standards)

| Dimension | Standard | Measured Result | Numerator / Denominator | Method & Supporting Evidence |
|---|---|---|---|---|
| **Mathematical Accuracy** | 100% | **100%** | `60 / 60` (`54` visual-execution oracle + `6` assessment/decimal boundary tests) + independent rational academic oracle | Exact `BigInt` decimal comparison (`compareExactDecimalWithinTolerance`), explicit `unsupported-range` tier for scale spans > 500 decades (C13-07), exact arithmetic verification of all worked/practice/transfer calculations (`1+2+3=6`, `2+3*2=8`, `15+12*3=51`, `20+8*3=44`, `10+5*2=20`). |
| **Programming Accuracy** | 100% | **100%** | `3 / 3` dual-language (Python 3 + Cambridge Pseudocode) lesson programs + `2 / 2` plain-vs-traced `__name__ == '__main__'` modes + `0` leaked `_gam_vex_br` symbols | Real Pyodide Playwright execution (`tests/e2e/python-sandbox.spec.ts`), `runPseudocode` verification, C13-03 & C13-04 regression assertions. |
| **Execution-State Accuracy** | 100% | **100%** | `8 / 8` real-Pyodide exception variants (C13-02) + `6 / 6` CX-03 branch/console/exception assertions + `3 / 3` Pseudocode checkpoint alignments + `36 / 36` Art Studio oracle fixtures | `checkPredictionCheckpointAlignment` confirms every starter checkpoint's `targetStepIndex`, `targetLine`, and `expectedValue` matches the exact executed frame. |
| **Answer & Non-Disclosure Accuracy** | 100% | **100%** | `3 / 3` interactive prediction checkpoints + `5 / 5` MCQ checkpoint/mastery items + `10 / 10` authored misconception feedback entries verified non-disclosing | Automated verification confirms no misconception feedback string or wrong-answer UI discloses `expectedValue`, and `End` key clamping hides variables until submission. |
| **Schema Accuracy & Compatibility** | 100% | **100%** | `6 / 6` slides & `3 / 3` interactive activities pass `assertValidLessonInteractives(..., { allowDevOnlyEngines: true })`; `0` breaking changes to `1.0.0` lessons | `src/lib/narrated-lessons/interactive-schema.ts` strictly validates optional `questionVersion`, `opportunityId`, and `misconceptions` while keeping `productionVersion: "1.0.0"`. |
| **Assessment Integrity & Isolation** | 100% | **100%** | `5 / 5` shared-computer & reload transitions verified (Learner A reload durability, Learner A->B same-school isolation, Learner B->C cross-school isolation, Learner A return persistence, Reset non-erasure) | Authenticated Playwright E2E (`tests/e2e/phase-b-h04-app.spec.ts`) + Vitest (`assessment-scope.test.ts`). |

---

## 3. Pedagogical Progression & Independent Learning Improvements (Addressing C-13 Educational Findings)

Claude's C-13 independent educational assessment flagged two key deficits in the prior 1-slide `v2.11r4` example lesson: (a) absence of a novel-context transfer task, and (b) client-only volatility / incomplete separation between formative practice and verified mastery. H-04 addresses both:

1. **Six-Stage Scaffolded Progression (`v2.11/examples/phase-b-visual-execution-lesson.json`):**
   - **Stage 1 (`vex-s01` — Concept Introduction):** Everyday classroom analogy (collecting exercise books row by row) introducing Initialise -> Update -> Output.
   - **Stage 2 (`vex-s02` — Worked Demonstration):** Guided Python 3 & Pseudocode accumulator (`total = 0; 1+2+3`) with iteration-1 prediction checkpoint (`vex-cp-py-1` / `vex-cp-ps-1`) and 3 targeted non-disclosing misconception responses.
   - **Stage 3 (`vex-s03` — Guided Experimentation):** Invites learners to modify `total = 0` or `range(1, 4)` safely; demonstrates `"Exploring modified program"` suspension without penalising exploration.
   - **Stage 4 (`vex-s04` — Independent Practice):** Distinct quiz-points accumulator (`points = 2`, `+3` per round, checkpoint after Round 2 = `8`) with distinct `opportunityId: "independent-practice"`.
   - **Stage 5 (`vex-s05` — Novel-Context Transfer):** Ghanaian school canteen sales problem (GH₵ 15 opening cash float + 4 plates of waakye at GH₵ 12 each; checkpoint after Plate 3 = `51`) with 4 targeted misconception responses (including omitting the GH₵ 15 opening float `36`).
   - **Stage 6 (`vex-s06` — Higher-Order Reasoning):** Debugging an inside-loop reset bug (`sales = 15` placed inside the loop prints `27` instead of `63`) plus an Evaluate-level mastery question requiring explanation of *why* the bug happens.
2. **Honest Formative vs Verified Mastery Separation:**
   - All five learning states (*exploratory learning*, *guided practice*, *independent prediction*, *independent reassessment*, *verified mastery*) are explicitly distinguished in code and Authoring Kit `v2.11r5`.
   - Durable `localStorage` persistence (`trustLevel: 'client-formative-cache'`, zero PII) prevents accidental reload/Reset false independence while explicitly refusing to treat client storage as verified summative mastery.

### Checklist for Independent Expert Educational Reviewers (Target: > 95% per Dimension)
Independent reviewers (ChatGPT / Claude / curriculum specialists) should score each dimension independently on the `v2.11r5` lesson and runtime:
- **Conceptual Clarity & Scaffolding** (Concept -> Demo -> Experiment -> Practice -> Transfer -> Reasoning)
- **Independent Learning & Assessment Validity** (non-disclosure, durable attempt history, fresh reassessment opportunities, no penalty for exploratory edits)
- **Transfer of Learning** (adaptation to unfamiliar canteen/library contexts with non-zero initial values)
- **Misconception Targeting** (specific, non-disclosing diagnostic feedback for common learner errors)
- **Accessibility & Low-Connectivity Resilience** (keyboard stepping, >=44px touch targets, Low-Data Table fallback, local Monaco + textarea fallback + honest offline Pyodide messaging)

---

## 4. Bounded Classroom Pilot-Validation Protocol (Pending Owner Authorisation)

**Note:** Practical classroom validation has **NOT** been conducted in H-04. Before any Phase C curriculum rollout or production activation of Student Enrichment, execute this bounded pilot:

### 4.1 Scope & Safeguarding
- **Participants:** 1–2 partner schools, 2 Computing teachers, 20–30 JHS 3 / IGCSE 0478 learners.
- **Data & Grading Boundary:** Pilot runs in an isolated preview/pilot cohort using coded learner IDs. Zero impact on official school report cards, grades, or production data.
- **Duration:** One 40-minute classroom period per cohort + 15-minute teacher debrief.

### 4.2 Measurement Instruments
1. **Age Appropriateness & Language Clarity (Teacher + Learner Survey):**
   - Teacher rates vocabulary, Ghanaian canteen context relevance, and pacing on a 5-point Likert rubric; flags any ambiguous phrasing.
   - Learners identify any unfamiliar terms or confusing UI prompts.
2. **Cognitive Load (Paas 9-Point Mental Effort Scale + Timing):**
   - After Stages 2, 4, and 5, learners rate mental effort (1 = very, very low to 9 = very, very high).
   - Target band: 4–6 (productive germane load without cognitive overload). Record median completion time per slide (target <= 18 minutes total).
3. **Transfer of Learning (Pre/Post + Novel Task):**
   - 2-item unassisted pre-check before Slide 1.
   - Measure unassisted first-try accuracy on Stage 5 (School Canteen Transfer) and Mastery Check Item 2 (Library Book Return Transfer) + Item 3 (Inside-Loop Reset Reasoning).
   - Target: >= 75% learners demonstrating positive transfer gain, and > 95% expert-rated instructional quality across applicable dimensions.
4. **Real Classroom Infrastructure Observation:**
   - Test at least 2 pairs of learners sharing one computer (logout -> login in same tab) to confirm C13-01 isolation in live lab conditions.
   - Test at least 2 workstations under throttled/interrupted school internet to observe C13-06 local Monaco loading, textarea fallback, and offline Pyodide messaging.

### 4.3 Pilot Exit Criteria
- Zero safeguarding, data-leak, or cross-learner history incidents.
- Zero blocking usability defects on desktop, tablet, or mobile.
- All applicable educational quality dimensions independently rated **> 95%**.
- Any required curriculum or UX adjustments documented before Phase C begins.

---

## 5. Cross-Device Server-Side Assessment Persistence — Architectural Design Note (For Coordinator Review)

In H-04, durable formative attempt history is stored in browser `localStorage` (`gam_edu:vex_cp_v2:*`, zero PII, `trustLevel: 'client-formative-cache'`). This satisfies single-device reload, navigation, and browser-restart durability for both school learners and independent subscribers without introducing new Firestore collections or security rules during the freeze.

If **cross-device** formative continuity or **server-verified summative mastery** is required in Phase C, the recommended bounded architecture (requiring explicit coordinator & owner approval before implementation) is:
- **Collection:** `schools/{schoolId}/formative_checkpoints/{uid}_{scopeHash}` (and `independent_learners/{uid}/formative_checkpoints/{scopeHash}` for independent subscribers).
- **Write Path:** Server-only via Firebase Cloud Function / Next.js API route verifying Firebase Auth ID token, enforcing append-only attempt counters (preventing client-side reset/tampering), and rejecting raw PII.
- **Security Rules:** Client read-own only (`request.auth.uid == resource.data.uid` + `schoolId` claim match); client write denied (`allow write: if false`) so authoritative mastery records cannot be forged from the browser.
- **Offline Sync:** Local `client-formative-cache` queues formative events when offline and reconciles monotonically (`max(priorWrongAttempts)`, logical OR of `hintShown`/`answerDisclosed`) once connectivity returns.
