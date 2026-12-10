# Phase A consolidated corrective handoff (base: f347bdb4)

- **Base candidate:** `f347bdb4e895c1867c897e1b5603161bcdea5596` (package v1.8, JSON `f512af6d…`).
- **Source evidence:** `PHASE_A_FINAL_EVIDENCE_CLOSURE_f347bdb4_2026-12-10.md` and `evidence/final-f347bdb4/`. The only new evidence is `ui9.mjs` / `ui9.json` (§4).
- **Scope:** this file contains only the six items the coordinator requested. Every other item is accepted or closed.

---

## 1. Four deficient MCQ items (P2A-119)

- **Constraint for all four:** keep the stem's mathematics, the correct option index, and the correct option's length rank. The current ranks are primary `[2,2,3,2]` and reassessment `[2,1,3,3]`.
- **Do not edit:** the other 14 items.

| # | Item | Current deficient distractor (index, chars) | Why deficient | Replacement should represent | Length rule (keeps the key's rank) |
|---|---|---|---|---|---|
| 1 | **P2 `art-primary-colourful-triangle` · conceptualCheck** (key idx 1, 65 chars, longest) | idx 3: "The turtle skips turning and steps back." (40) | No learner believes a closed shape is drawn without turning. It is eliminated without any angle reasoning. | **Confusing total turning with turn per corner**, e.g. "The turn stays the same, since every shape turns 360° in total." (63) | < 65 chars |
| 2 | **P3 `art-primary-adinkra-cross` · conceptualCheck** (key idx 3, 47 chars, rank 3) | idx 1: "Backward steps erase the second pen colour along the arm." (57) | A fictitious mechanic, unrelated to symmetry. **Also:** the stem asks about *mirror lines*, but the key explains a *90° turn*, so the key does not answer the stem. | Distractor: **over-generalising which folds survive**, e.g. "Both diagonal folds still match colours, so only the 2 straight folds are lost." (79) (false: with 2 adjacent amber arms only the diagonal through the amber pair matches). **Key:** re-align to folds, e.g. "Most folds put amber onto green; just 1 diagonal fold matches." (62). With the 66-char idx 0 and 79-char idx 1 it stays rank 3. | Key ≤ 65 chars so that exactly two options (66, 79) are longer: rank 3 |
| 3 | **P3 `art-primary-adinkra-cross` · reassessmentCheck** (key idx 2, 70 chars, longest) | idx 3: "It needs four different colours." (32) | A non-sequitur that does not answer "how does rotational symmetry change". | **Confusing opposite-arm colouring with adjacent-arm colouring**, e.g. "It matches colours only after a full 360° turn." (47) | < 70 chars (shorten the example if needed) |
| 4 | **P9 `art-advanced-adinkra-sunburst` · conceptualCheck** (key idx 0, 25 chars, rank 3) | idx 3: "64 segments, because the outer loop squares its repeat count each round." (72) | No learner model "squares" a repeat count. The option is invented and has no misconception behind it. | **Counting shapes instead of segments**, e.g. "8 segments, because each outer repeat draws one pentagon as one shape." (70; with 62 and 70 longer than the key, it stays rank 3) | > 25 chars, and keep two options longer than the key |

**Acceptance check after editing:**
- 18/18 keys remain correct.
- Length ranks are unchanged and positions are unchanged.
- The re-export of package v1.9 has parity.

---

## 2. Exact curriculum corrections (P2A-109, P2A-121)

### 2a. Authoritative documents (owner-supplied, fingerprinted 2026-12-10)

| Ref ID | Exact filename | Title (cover) | Authority | Edition | Actual SHA-256 | Actual pages | Registered (incorrect) SHA-256 / pages |
|---|---|---|---|---|---|---|---|
| NACCA-JHS-COMP-2020-09 | `computing (1).pdf` | Computing Common Core Programme (CCP) Curriculum for JHS1 (B7) – JHS3 (B9) | NaCCA, Ministry of Education, Ghana | September 2020 (footer © 2021) | `4d157e4ed4acf74879a0b8f7378319221ee639f42ce0d3b5eb820029210253fe` | 95 | `39b036c6e3b306a8a35001d2761c009c00201f322f32f28e729842e90cf83e9f` / 127 |
| NACCA-JHS-MATH-2020-09 | `mathematics-1.pdf` | Mathematics CCP Curriculum for JHS1 (B7) – JHS3 (B9) | NaCCA, Ministry of Education | September 2020 | `220a7c1d435ecb4d81bd90bd081c44038aeab3a28a5e9f888128a4b450ef4bd2` | 259 | `805419e66316e7e2824c668d218b50a7c733d38201247d678c4397023c69a2aa` / 145 |
| NACCA-SHS-MATH-2023-09 | `Mathematics-Curriculum.pdf` | Mathematics Curriculum for Secondary Education (SHS 1–3) | NaCCA / Ministry of Education / GES | September 2023 | `6c0b53dc3c8b58a0743e3c9883578291f2b01d6f6072e352014f30eb4c6c2cfa` | 385 | `46f95f9f2e174926c4734d4d31f92a3b48272e6b920791c2544f08c23c2f4488` / 351 |

### 2b. Required edits

| # | File | Change |
|---|---|---|
| C1 | `docs/curriculum/CURRICULUM_VERIFICATION_RECORD_V1.md` §1 | Register the actual SHA-256 values and page counts above. **Do not delete the old digests.** Move them to a "Superseded registration — provenance unresolved" note stating: "These digests and page counts do not match any owner-supplied controlling file. The 127-page count equals the SHS Computing Teacher Manual (`computing.pdf`, SHA-256 `223f140b…`). Origin not established." |
| C2 | same §1 titles | "B7–B10" → "JHS1 (B7) – JHS3 (B9)" for both JHS documents. B7–B10 is the title of the non-authoritative February 2020 draft. |
| C3 | same §2, B7.2.1.1.4 | p.65 / pdf p.95 → **doc p.31 / pdf p.61** (`curriculum-metadata.ts` is already correct) |
| C4 | same §2, 1.3.1.LI.3 row | **Remove the row.** The exterior angle theorem of a triangle is neither taught nor assessed. If the citation needs keeping for reference, its location is doc p.93 / pdf p.95. |
| C5 | `src/lib/narrated-lessons/curriculum-metadata.ts` and `docs/ART_STUDIO_CURRICULUM_ALIGNMENT_MATRIX.md` (P9 row) | Remove `1.3.1.CS.1 / 1.3.1.LI.3` from P9's alignment and from any `verifiedAlignments`. |
| C6 | Alignment matrix and record, B7.4.2.1.1 and B8.4.2.1.2 | For P1–P3 (Primary) and P7–P9 (SHS), label as **prerequisite**, not partial alignment. For P4–P6 (JHS), keep **partial**. |
| C7 | Record §2 classifications (unchanged, confirmed) | B7.4.2.1.1 partial (JHS); B8.4.2.1.2 partial (JHS); B7.2.1.1.4 partial (locating points only; no table of values or graphs); B7.3.3.1.3 partial (horizontal translation; no vector notation); 2.3.1.LI.3 partial (constructs rotational symmetry about the origin; image of a point not assessed) |
| C8 | Learner-facing cards | No change: they stay `pending-verification`, with no indicator codes shown. |

- **Verified correct, no change needed:** B7.4.2.1.1 p.21/pdf 50, B8.4.2.1.2 p.37/pdf 66, B7.3.3.1.3 p.75/pdf 105, and 2.3.1.LI.3 p.221/pdf 223.
- **Wording:** citations are bibliographic accuracy only. No alignment is teacher- or NaCCA-validated, and the record must keep saying so.

---

## 3. Firefox CI configuration (P2A-122, coordinator-approved)

| # | File | Exact change |
|---|---|---|
| F1 | `.github/workflows/foundation-verification.yml`, adversarial job install step (currently line 129) | `npx playwright install --with-deps chromium webkit` → `npx playwright install --with-deps chromium webkit firefox` |
| F2 | same job, harness loop (currently line 148) | `for BR in chromium webkit; do` → `for BR in chromium webkit firefox; do` |
| F3 | same job | `timeout-minutes: 25` → `timeout-minutes: 45` |
| F4 | `scripts/audit/python-adversarial-manifest.json` | `"requiredBrowsers": ["chromium", "webkit"]` → `["chromium", "webkit", "firefox"]`. **No change** to `mandatoryCaseIds` or `expectedHarnessSha256`. |

**Must not change:**
- `python-sandbox-adv.mjs`, which already accepts `firefox` (line 42). Its LF SHA-256 must stay `644323b8…`.
- The verifier.
- The self-test step (it stays on Chromium).
- The developer isolation step.

**Acceptance on CI:** Firefox reports 30/30 mandatory PASS with `bootGate=true`.
- Any INCONCLUSIVE, skipped or cancelled mandatory case fails the gate.
- If Firefox needs a harness adaptation, that is a JOINT_REVIEW with a new harness hash, not a waiver.

---

## 4. P2A-120: condition verified, no unresolved condition

- **Check:** rendered at f347bdb4 with `evidence/final-f347bdb4/ui9.mjs` and `ui9.json` (Chromium). One wrong answer was submitted on every item: 9 primary and 9 reassessment.
- **Result (18/18 items):**
  - The status is "Try again (1 try left)".
  - The only feedback is the generic "Not quite — think about the shape rules and try one more time."
  - The explanation is **not** shown.
  - The wrong option is **not** marked and no option is eliminated.
  - The correct option stays selectable.
  - The explanation appears only after the second wrong attempt, and that is recorded as assistance.
- **Disposition:** **ACCEPTED as intended behaviour.** P2A-120 is closed.
- **Observation only (not reopened):** the lesson's always-visible Understand text is instructional content, not feedback. For example, P1 Understand states that the 4th 90° turn completes 360°, which is what the P1 primary item tests. This was accepted under the earlier D12 and assessment reviews.

---

## 5. P3 teacher-validation checklist

**Status:** independent *expert* review by the auditor only (FK estimate within tier; mathematics correct). **No teacher or learner validation has occurred**, and none may be claimed until a named teacher completes this checklist.

For a Basic 4–6 mathematics/ICT teacher reviewing P3 "Four-Way Cross Pattern", v1.8 (or its successor):

1. **Symmetry explanation:** is "The plain outline matches on 4 turns and 4 folds" clear to Basic 4–6 learners without the parenthetical terms? (Yes / No / Comment)
2. **Vocabulary:** are "rotational symmetry", "reflection symmetry", "mirror line", "fold line", "2-way", "4-way" and "half-turn (180°)" taught by Basic 6? Which should be replaced or glossed?
3. **Colour-pattern reasoning:** can learners explain why 2 amber arms side by side leave only 1 diagonal fold and no colour turn? Can they explain why opposite-arm colouring gives a 180° colour match?
4. **Reflection prompt:** is "3 arms amber, 1 arm green" answerable at this level, and does it stretch learners appropriately?
5. **Concept-check wording:** are the primary and reassessment questions and options readable? Is any distractor confusing for the wrong reason?
6. **Instructions:** are Predict, Modify, Debug Tip and Hints 1–3 clear enough for a learner to follow without adult help?
7. **Age appropriateness:** is the overall cognitive load suitable for Basic 4–6? Which grade fits best?
8. **Sign-off:** teacher name, school, grade taught, date, and the version/SHA reviewed. Record it in the curriculum verification record.

---

## 6. Updated defect dispositions

| ID | Disposition | Evidence (SHA) |
|---|---|---|
| P2A-085, 101, 102, 103, 106, 107, 108 (integration), 110, 111, 112, 113, 114, 115, 117, 118 | **Independently closed** | e281c6c1 / ded99b4f reports (98869b00 → f347bdb4) |
| P2A-120 | **Independently closed: accepted intended behaviour** | ui9 (f347bdb4) |
| P2A-119 | **Open acceptance blocker** (educational, 14/18 = 77.8%) | §1 above |
| P2A-109, P2A-121 | **Open acceptance blocker** (curriculum) | §2 above |
| P2A-122 | **Open**: CI configuration (Gemini), then the CI run | §3 above |
| P2A-116 | Developer-corrected; **awaiting teacher validation** (owner arranges) | §5 above |
| P2A-123 | **Documented performance limitation** (conditional acceptance, owner approval). Chromium growth is about 0.37 MB per run with no plateau observed in 100 runs. WebKit is bounded. Not a confirmed leak; complete memory stability is not claimed. Retain for monitoring. | mem8 (f347bdb4) |
| P2A-094 | Documented limitation (owner): Safari/iOS memory unverified | mem8 |
| P2A-093, P2A-097 | Developer-corrected, independently verified on Chromium/WebKit; **Firefox awaits CI** (P2A-122) | v3.2 30/30 (98869b00; runner unchanged) |
| P2A-092 | Open until the final 5-job CI | — |
| P2A-104, P2A-105, P2A-086 | Superseded | by P2A-109 / P2A-110 / P2A-113 |
| P2A-098, P2A-100 | Documented limitation | informational |
| Pre-Phase-A rows still "Open" in the CSV (P2A-060, 062, 063, 066–070, 072, 073, 078, 081, 082, 084, 087–091, 099) | **Not re-examined.** Coordinator to mark superseded or request targeted checks | — |

**Next step:** Gemini delivers one successor with §1, §2 and §3. Claude verifies that exact SHA by diff and re-export. The owner then dispatches the 5-job CI with Firefox mandatory. Teacher validation (§5) runs in parallel.
