# Phase A targeted successor verification: 35b445c6 (package v1.9)

- **Candidate:** `35b445c62c44217892f3f1a1aaf89e40520c9839` on `phase-a/corrective-iteration-3`. The remote ref equals this SHA, and its parent is `f347bdb4e895c1867c897e1b5603161bcdea5596`.
- **Scope of this check:** targeted at what the diff changed, reusing all existing evidence:
  - `ded99b4f` (f347bdb4 closure)
  - `405004d6` (handoff)
  - `1a61857d` (historical reconciliation)
- **Evidence folder:** `evidence/successor-35b445c6/`.
- **Not done:** CI was not dispatched, nothing was deployed, and no memory or oracle investigation was repeated.

## 1. Candidate identity and scope

The diff contains 13 files (+545 / −66), all within the authorised scope:

| File | Scope |
|---|---|
| `src/lib/art-studio/pilot-projects.ts` | 5 MCQ option strings only (P2A-119) |
| `scripts/art-studio/export-phase-a-package.ts` | version string and filename 1.8 → 1.9 |
| `docs/art-studio-phase-a-package.json`, `docs/ART_STUDIO_SECOND_RATER_PACKAGE_V1_9.md` | regenerated package |
| `src/lib/art-studio/pilot-projects-educational.test.ts` | schema version assertion |
| `docs/curriculum/CURRICULUM_VERIFICATION_RECORD_V1.md`, `docs/ART_STUDIO_CURRICULUM_ALIGNMENT_MATRIX.md` | C1–C7 |
| `src/lib/narrated-lessons/curriculum-metadata.ts` (+ test) | removal of one `REGISTERED_INDICATORS` entry (see §4, P2A-124) |
| `.github/workflows/foundation-verification.yml`, `scripts/audit/python-adversarial-manifest.json`, `src/lib/coding-platform/adversarial-gate.test.ts` | F1–F4 |
| `docs/PHASE_A_CORRECTIVE_ITERATION3_DISPOSITIONS.md` | dispositions |

**Protected areas:** zero diff in each of the following.
- `python-runner.ts` and `turtle-engine.ts`.
- The grader: `src/lib/art-studio` minus `pilot-projects.ts` and its test.
- All of `src/components`, including the ArtCodingStudio mastery architecture.
- All of `src/app`, including the core school-management routes and `dashboard/layout.tsx`.
- The v3.2 harness (committed blob LF SHA-256 is `644323b8…a90da`, equal to the approved baseline).
- The gate verifier `verify-python-adversarial-gate.mjs`.
- `ask-teacher-guard.ts` and `firestore.rules`.
- `pronunciation.ts` and UniERP.

**Unauthorised changes:** none. The registry removal is within the curriculum scope, but it overreaches (§4).

## 2. P2A-119: final educational verification

**Inventory:** exactly 4 items changed and 5 option strings changed. All 5 strings match the handoff verbatim. Question, key index and explanation are unchanged in all four items, and the other 14 items are byte-identical to f347bdb4 (`mcq10.ts`).

| Item | Key (index, length rank) | Changed distractor(s) | Assessment |
|---|---|---|---|
| P2 primary | 1, longest (65 vs 40/45/63) | idx3 "The turn stays the same, since every shape turns 360° in total." | Accurate: the conclusion is false while the premise (total 360°) is true, which models confusing the total turn with the turn per corner. Plausible. |
| P3 primary | 3, rank 3 (62 vs 66/79/39) | idx1 "Both diagonal folds still match colours, so only the 2 straight folds are lost." **Key** idx3 "Most folds put amber onto green; just 1 diagonal fold matches." | See the geometry check below the table. |
| P3 reassessment | 2, longest (70 vs 43/46/47) | idx3 "It matches colours only after a full 360° turn." | Directly answers "how does its rotational symmetry change": it is the answer for **adjacent** colouring, wrongly applied to **opposite** colouring. It is a genuine lure. The P3 primary explanation (shown only after primary exhaustion) mentions the 360° adjacent case, so it lures towards a distractor rather than revealing the key (180°). No disclosure. |
| P9 primary | 0, rank 3 (25 vs 20/62/70) | idx3 "8 segments, because each outer repeat draws one pentagon as one shape." | Counting shapes instead of segments is a real counting misconception. 40 is the only correct option. |

**P3 primary geometry check.** The main P3 solution program colours the arms right and up amber (`#D97706`) and the arms left and down green (`#16A34A`).
- The y = x fold maps right↔up and left↔down, so it is the only fold that keeps the colours.
- The y = −x fold, the vertical fold and the horizontal fold each put amber onto green.
- The colouring matches only after a 360° turn.
- The key now answers the mirror-line stem: it is accurate and directly addresses the question.
- The distractor (both diagonals match) is a plausible over-generalisation.

**Checks across all 18 items (criteria 1–8):**
- 100% accuracy, with exactly one correct answer per item.
- Every key addresses its stem.
- Vocabulary is unchanged in register.
- Key positions are 4/5/5/4.
- The key is the longest option in 4 of 18 items (22%), so there is no length cue. Ranks are unchanged.
- No construction answer is disclosed (the edits touch distractors and one key sentence only).
- No cross-layer disclosure: the reflection, transfer and reassessment prompts are unchanged from the f347bdb4 review.

**Distractor plausibility: 18/18 = 100%** (was 14/18). Every other dimension of the f347bdb4 matrix is reused unchanged (100%).

**P2A-119: Closed — independently verified.** This is expert review only, with no teacher or learner validation.

## 3. Curriculum: verification of C1–C8

Fingerprints were recomputed on the owner's files. Page counts come from the number of `pdftotext` pages. Results:

| Document | Full SHA-256 | Pages (`pdftotext`) |
|---|---|---|
| `computing (1).pdf` | `4d157e4ed4acf74879a0b8f7378319221ee639f42ce0d3b5eb820029210253fe` | 95 |
| `mathematics-1.pdf` | `220a7c1d435ecb4d81bd90bd081c44038aeab3a28a5e9f888128a4b450ef4bd2` | 259 |
| `Mathematics-Curriculum.pdf` | `6c0b53dc3c8b58a0743e3c9883578291f2b01d6f6072e352014f30eb4c6c2cfa` | 385 |
| `computing.pdf` (SHS Teacher Manual) | `223f140b87ff2b53009eac39b305e051f24222efc44f4fdb4086f07f9a6da836` | **128** (page 128 has no text) |

All four match the record, the reference register and `REGISTERED_CURRICULUM_DOCUMENTS` in code.

**Correction to my earlier reports:** I stated the Teacher Manual has 127 pages. It has **128 PDF pages**, 127 of which carry text.

| # | Requirement | Result |
|---|---|---|
| C1 | Actual digests and pages registered; old digests kept as "superseded — provenance unresolved" | **Verified.** The provenance sentence repeats my handoff wording "The 127-page count equals the SHS Computing Teacher Manual", which is **inaccurate**: the manual is 128 PDF pages, 127 text-bearing. The record's own non-authoritative note already says "128 pp. / 127 content pp." → **P2A-125** (Low, wording; my error). |
| C2 | Titles JHS1 (B7) – JHS3 (B9) | **Verified** (record §1). The B7–B10 title appears only on the draft. |
| C3 | B7.2.1.1.4 → p.31 / pdf p.61 | **Verified** in the record, the matrix and `REGISTERED_INDICATORS`. |
| C4 | 1.3.1.LI.3 row removed from the record | **Verified.** It is kept only as a "removed unsupported alignment" note with its correct location (p.93 / pdf p.95). |
| C5 | Removed from P9's alignment (matrix and `verifiedAlignments`) | **Verified** in the matrix. Art Studio projects claim no codes in code (0 of the 44 registry codes appear in `pilot-projects.ts`). **However**, the entry was also deleted from `REGISTERED_INDICATORS` → **P2A-124** (below). |
| C6 | B7.4.2.1.1 prerequisite for P1–P3; B8.4.2.1.2 prerequisite for P7–P9 | **Verified** in the record §2 table and matrix rows and sections 1–3 and 7–9. |
| C7 | Partial classifications for JHS P4–P6 | **Verified** (P4, P5 and P6 unchanged as partial). Nit: the P7–P9 section headings still read "All `partial` at Activity Level" while listing a prerequisite entry. |
| C8 | Learner cards `pending-verification`, no codes shown | **Verified.** The package has 9 × `pending-verification` and no indicator codes. No official, NaCCA or teacher approval is claimed anywhere; the record states "No alignment is teacher- or NaCCA-validated". |

**`CURRICULUM_REFERENCE_REGISTER.md`** is not in the diff and needs no change. Since f366f0db it has carried the correct digests and pages (95 / 259 / 385, Teacher Manual 128). So the v1.0 verification record was inconsistent with its own sibling register from the start. That fits the "provenance unresolved" conclusion but does not explain it.

**Cross-document consistency** (reference register, record, matrix, code metadata and package): consistent, apart from P2A-124 and P2A-125.

### P2A-124: an official indicator was removed from the citation registry (Low, GEMINI_BUILD; blocks final CI, see §8)

**What the registry is:** `REGISTERED_INDICATORS` is documented as an "exact source-verified indicator membership & dual-page registry … every entry verified directly against the authoritative NaCCA PDFs".
- It holds 44 citation locations, including indicators Art Studio does not use.
- It is the **bibliographic** registry the validator consults whenever **any** lesson's metadata cites a code.
- It is **not** a list of Art Studio alignment claims.

**What the change does:**
- Deleting `1.3.1.CS.1 / 1.3.1.LI.3` removes a correctly located official indicator (p.93 / pdf p.95, verified against the PDF).
- The new test (`curriculum-metadata.test.ts`, case 5) makes this permanent: any **future** lesson that genuinely teaches and assesses the exterior angle theorem would be rejected as "not a verified registered indicator".
- This is an unintended authoring restriction, contrary to the coordinator's explicit requirement.
- It achieves nothing for P9, because P9's alignment exists only in the matrix and record, which are already corrected.

**Contributing cause:** my handoff C5 named `curriculum-metadata.ts` without limiting the change to alignment claims.

**Fix (two edits, no architecture change):**
1. Restore the registry line `'1.3.1.CS.1 / 1.3.1.LI.3': { sourceRefId: 'NACCA-SHS-MATH-2023-09', docPage: 'p.93', pdfPage: 'pdf p.95', multiPartSkills: true }`.
2. Replace test case 5 with an assertion that **no Art Studio project's curriculum metadata** cites `1.3.1.LI.3`. Alternatively, drop case 5; the record and matrix already carry the decision.

**Fold into the same commit:** P2A-125 (reword C1 provenance to "The registered 127 coincides with the number of text-bearing pages of the SHS Computing Teacher Manual (128 PDF pages, last blank); origin not established") and the C7 heading nit.

## 4. Firefox CI: verification of F1–F4

| # | Requirement | Result |
|---|---|---|
| F1 | Firefox installed with Chromium and WebKit | **Verified:** `npx playwright install --with-deps chromium webkit firefox` |
| F2 | Firefox in the harness loop | **Verified:** `for BR in chromium webkit firefox; do` |
| F3 | Timeout 45 minutes | **Verified:** `timeout-minutes: 45` (adversarial job) |
| F4 | Firefox mandatory in the manifest | **Verified:** `requiredBrowsers: ["chromium","webkit","firefox"]`. The 30 `mandatoryCaseIds` and `expectedHarnessSha256` are identical to f347bdb4. |

**Unchanged as required:**
- The harness: committed LF hash `644323b8…` matches v3.2.
- The verifier.
- The self-test, which still runs on Chromium.
- The developer isolation step.
- The rule that rejects INCONCLUSIVE, FAIL or NOT_RUN for every mandatory case.

**Gate regression run with the real 98869b00 v3.2 reports (`gate-diff/`):**
- With the f347bdb4 manifest (Chromium + WebKit): **ACCEPTED** (30/30 mandatory in each).
- With the 35b445c6 manifest: **REJECTED** with only "[firefox] Missing or unreadable adversarial JSON report".
- I relabelled a WebKit report as Firefox, purely to exercise the gate. It was ACCEPTED. With V10 set to INCONCLUSIVE in that report, it was **REJECTED** ("Mandatory case V10 did not pass: status=INCONCLUSIVE").
- **Unit tests:** `adversarial-gate.test.ts` passes, including the new missing-Firefox rejection.

**Still pending:** real Firefox 30/30 needs the final Linux CI run. Note that the adversarial job's `if:` still runs only on the Step 5H branch or on `workflow_dispatch`. That is unchanged; the owner dispatches the run.

## 5. Package v1.9: fingerprint and parity

**Committed blob:** SHA-256 is `baf1d195f069b084445c93835d7e7069444b1d144cbc722c7ab507ca82781c85`. It equals the value Gemini reported and the value printed in the V1_9 Markdown. The Windows working copy differs only because of CRLF conversion; the committed bytes are authoritative.

**Regenerated with `export-phase-a-package.ts`:**
- **Content:** 9 projects, 3 Free Draw templates and 18 checks, with schema `art-studio-phase-a/1.9`.
- **JSON:** the diff is exactly one line (`generatedAt`). JSON-semantic equality, excluding `generatedAt`, is **true**.
- **Markdown:** exactly one line differs, the timestamp/hash line.
- **The five changed strings:** each is present once in the JSON and once in the Markdown.
- **Parity:** exact byte parity is not possible because of the timestamp; **semantic parity is verified**.

**Teacher checklist:** the dispositions document records the P3 teacher checklist (P2A-116) as "No Teacher or Learner Validation Has Occurred Yet".

## 6. Targeted technical verification

**Vitest:** 8 files and **61/61 pass**, matching Gemini's count. Files covered:
- art-studio component and library
- python-runner sandbox
- svg-sanitizer and architecture-boundaries
- curriculum-metadata
- adversarial-gate

**TypeScript ratchet** (`tsc-report.mjs --ratchet`, this Windows worktree):
- 35b445c6 reports 352 errors, and f347bdb4 reports **352** in the identical environment.
- The error lists are identical, so the +1 against the 351 baseline is environmental (shared `node_modules` junction).
- **No regression**, and no errors in any modified file.
- The repository is **not** TypeScript-error-free.

**Developer-reported, not reproduced:** 417 total errors, the production build, 157/157 static pages and core bundles. The final Linux CI covers these.

## 7. Performance and historical limitations

**Runtime:** `python-runner.ts` is unchanged by diff, so the f347bdb4 timing and memory evidence (§8b of `ded99b4f`) remains valid.

**Still awaiting owner disposition:**
- P2A-087: ungraded block-to-Python objective.
- P2A-094: Safari and iPhone devices.
- P2A-123: Chromium growth of about 0.37 MB per run with no plateau observed. Not a confirmed leak.

**Retained:** P2A-098 (monitor in the final CI) and P2A-092 (until the 5-job CI passes on the exact SHA). The historical reconciliation (`1a61857d`) stands.

## 8. Verdicts

| Area | Verdict | Independently verified now | Reused | Developer-reported | Owner decisions | Final CI | Device / classroom |
|---|---|---|---|---|---|---|---|
| Technical & mathematical accuracy | **ACCEPTED** | 18/18 keys; P3 geometry; package semantic parity | 186/186 oracle, grader replay (runner and grader unchanged) | — | — | build and full suite | — |
| Educational quality | **ACCEPTED** (expert review) | Distractors 18/18 (100%); no cues or disclosure | Other dimensions 100% (ded99b4f); mastery 11/11; P2A-120 closed | — | — | — | P3 teacher checklist; no learner validation |
| Curriculum alignment | **NOT YET ACCEPTED**: C1–C8 verified, one regression | Full digests and pages; C2–C4, C6–C8 | Indicator wording (ded99b4f) | — | — | — | teacher/NaCCA validation not claimed |
| Security | **MITIGATED** in Chromium/WebKit; Firefox pending | F1–F4; gate differential; harness hash | v3.2 30/30 (98869b00; runner unchanged) | — | — | Firefox 30/30 | — |
| Performance | **CONDITIONALLY ACCEPTED** | runner unchanged by diff | timing and 100-run memory (f347bdb4) | — | P2A-123, P2A-094 | — | Safari/iPhone |
| Production readiness | **NOT READY** | — | — | build, 157 pages | release, promotion | 5-job CI | classroom |

**Curriculum detail:**
- **Verified:** full digests and pages; C2, C3, C4, C6, C7 and C8; reference-register consistency.
- **Defects:** P2A-124 (a valid indicator was removed from the citation registry) and P2A-125 (provenance wording).

## 9. Final CI recommendation

**NOT READY FOR FINAL CI.** There is one genuine blocker:
- **P2A-124:** the official, correctly located SHS indicator `1.3.1.CS.1 / 1.3.1.LI.3` was deleted from the source-verified citation registry, and a test now forbids it. This contradicts the coordinator's requirement that legitimate indicators remain available for future lessons.
- The fix is the restore and test change in §3. Fold in P2A-125's one-sentence rewording.
- Because the change touches code and tests, it must land **before** the final CI run, so that CI certifies the exact final SHA.

Everything else is verified:
- P2A-119 (18/18)
- C1–C8, apart from the C1 wording
- F1–F4
- the package
- tests
- the ratchet

After the fix, I will verify the next SHA by diff alone: registry line, test, wording, package hash unchanged. No other check is needed. The owner then dispatches the 5-job CI, with Firefox mandatory.

## 10. Updated dispositions

| ID | Disposition |
|---|---|
| P2A-119 | **Closed — independently verified** (18/18) |
| P2A-109 | **Closed — independently verified** (digests, pages, titles, B7.2.1.1.4, superseded note). The wording residual is tracked as P2A-125. |
| P2A-121 | **Closed — independently verified** for alignment claims. The registry overreach is tracked as P2A-124. |
| P2A-122 | **Developer-corrected; configuration verified.** Firefox execution awaits CI. |
| **P2A-124 (new)** | **Open — blocks final CI** (Low; GEMINI_BUILD) |
| **P2A-125 (new)** | Open (Low; wording; GEMINI_BUILD, together with P2A-124) |
| P2A-116 | Awaiting teacher validation (owner) |
| P2A-087, 094, 123 | Accepted limitations pending owner disposition |
| P2A-092, 098 | Retained until the final CI run |
| P2A-120 | Closed (coordinator) |
