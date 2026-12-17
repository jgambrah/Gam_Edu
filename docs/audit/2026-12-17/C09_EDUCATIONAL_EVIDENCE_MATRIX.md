# C-09 Consolidated Educational Evidence Matrix (Claude, Independent Auditor)

Date 2026-12-17. Reconciliation only: no assessment was repeated and no application code, content or package was changed.
Labels: [A] earlier audit report of mine, read not re-run; [R] reproduced in C-07/C-08; [U] not performed.

## 0. Correction to my C-08 certificate
C-08 section 6 said the educational-quality dimensions were "never scored" and that no percentage exists. **That was inaccurate.** `C01_FROZEN_CANDIDATE_AND_ACCEPTANCE_RECONCILIATION.md` section 3 already records a verified per-dimension matrix for Art Studio v1.9 (D1-D15, MCQ quality, curriculum alignment), accepted by my expert review at the cited candidates, and `C04` section on educational quality carries it forward ("9/9 in every applicable dimension, expert review only"). What was and is missing is **empirical validation** (teacher, learner, cultural-expert, second rater), not expert content assessment. The C-08 verdict on technical Phase A closure stands; the educational wording in C-08 section 6, in `AUDIT_CONTINUITY.md` section 18 and in register row EDU-PCT is superseded by this document.

## 1. Two kinds of evidence, kept apart
| Kind | Meaning | Status |
|---|---|---|
| Expert content quality assessment | The auditor reads and executes the content against the dimension; unit is items meeting criterion / items applicable | **Performed and accepted** for Art Studio v1.9 content (table 2). Not an independent second-rater score. |
| Empirical validation | Teacher review, learner trials, cultural-expert review, independent second rater, real devices | **Not performed.** Absence is missing evidence, not a failure. |

## 2. Matrix (Art Studio, 9 projects, 3 Free Draw templates)
Previous verified scores are quoted from C-01 section 3 [A]. Source candidates: `98869b00` (full read), `4de9f378`, `f347bdb4`, `35b445c6` (successor verification), package v1.9 `baf1d195...` unchanged at frozen `f96c1250`. "Still applies" means the content is byte-identical or the delta was separately verified.
| Dimension | Prior score / denominator | Subsequent corrective evidence | Earlier evidence still applies? | Outstanding expert assessment | Outstanding external validation |
|---|---|---|---|---|---|
| Mathematical accuracy | 9/9 (100%) | Oracle re-run on `ef065a27`: 66/66, 400 random programs, 0 mismatches [R C-08] | Yes (8 projects deep-equal v1.9 to v1.10; P4 delta re-verified) | None | None |
| Factual accuracy | 9/9 | none needed | Yes | None | None |
| Programming accuracy | 9/9 | P4 loop equivalences 2/2, Pen Up grader with controls [R C-07] | Yes | None | None |
| Assessment-answer accuracy | 18/18 MCQ keys | P4 concept items 4/4 [R C-07] | Yes for 18; P4 additions covered separately | None | None |
| Schema/config accuracy | 1/1 package; parity | v1.10: 9/9 projects, 3/3 templates parity; exporter parity [R C-07, C-08] | Yes | None | None |
| D1 Engine, grader, solutions | 9/9; 351-case replay; 186/186 oracle | oracle 66/66 on final tree [R] | Yes | None | None |
| D2 Learner statements true | 9/9 | none | Yes | None | None |
| D3 Age-appropriate language | 9/9 (FK 3.3-7.6) | none | Yes | None | Teacher confirmation of P3 wording (P2A-116) |
| D4 Objectives achievable | 9/9 | none | Yes | None | Learner time-on-task |
| D5 Conceptual explanation | 9/9 | P4 conceptual items reviewed (4/4 aligned) | Yes | None | Learner comprehension |
| D6 Worked example distinct | 9/9 | none | Yes | None | None |
| D7 Progressive hints | 9/9 | none | Yes | None | Learner use of hints |
| D8 Guided discovery | 9/9 | none | Yes | None | Learner trial |
| D9 Independent experimentation | 9/9 | none | Yes | None | Learner trial |
| D10 Diagnostic feedback | 9/9 starters; 202/202 mutants | oracle mutation controls re-run [R C-08] | Yes | None | Learner comprehension of messages |
| D11 Creative challenge feasible | 9/9 by reading, not executed | none | Yes, with stated limit | **Execution of creative challenges not performed** | Learner execution |
| D12 / D12b Reflection and independence | 9/9 each | P4 now has dedicated objective-2 item (4/4 non-disclosing) [R C-07] | Yes | None | Teacher review |
| D13 Progression | 9/9 | none | Yes | None | Teacher confirmation of tier order |
| D14a Construction assessment validity | 9/9; 186/186 | none | Yes | None | None |
| D14b Mastery integrity | 11/11 rendered scenarios | P2A-087: conceptual credit only objective [1], dedicated item credits [2]; verified [R C-07]; P2A-120 closed as documented limitation | Yes, extended by C-07 | Rendered scenarios for the two-item P4 flow were verified by test, not re-rendered at 11/11 scale | Classroom use of labels |
| D14c Non-reflection evidence per objective | 9/9 | `conceptualCheckId` map verified | Yes | None | None |
| D15 Cultural accuracy | 3/3 projects, 2/2 templates (original designs, no cultural claims) | none | Yes for claims made | None | **Cultural-expert review (P2A-068) not performed; required before any attribution claim** |
| MCQ position/length cue | 18/18 | none | Yes | None | None |
| MCQ distractor plausibility | 18/18 (was 14/18 at `f347bdb4`) | closed at `35b445c6` | Yes | None | None |
| Transfer independence | 9/9 | none | Yes | None | None |
| Curriculum alignment | claim accuracy; cards `pending-verification` | none | Yes (provisional) | None | NaCCA teacher/expert validation |

## 3. Other Phase A educational evidence (not Art Studio)
| Item | Evidence | Source | Notes |
|---|---|---|---|
| D-031 geometry modes | exploration vs deduction; hint-aware labels; 8 slides x 4 positions x 2 modes, no wrong accept or leak | C-04, C-05, C-06 reports [A, R C-05] | 100% accuracy of the probe only; no learner evidence. K5 wording corrected in kit v2.10r2. |
| Locus mathematics | 4000 random points plus controls: 100% | C-05 [R] | |
| Step 5E and physics | Accepted in earlier checkpoint reports (5G, Step 5E inventory) | `docs/audit/2026-11-29` | No percentages re-stated here; Step 5E is not production-activated |

## 4. Why the bounded corrections preserve earlier findings
1. v1.9 is byte-identical to the frozen candidate (`baf1d195...`) and is preserved unchanged.
2. v1.9 to v1.10 differs only in P4 objective assessment (`conceptualCheckId`, extra `python-loop-correspondence` item) and metadata; 8 of 9 projects are deep-equal [R C-07].
3. `b3c4d515` to `ef065a27` has zero changes to `src`, `public`, tests, rules or `.github` [R C-08].
4. The delta items (P4 concept checks) were scored on their own denominators (4/4).

## 5. Standing position against the permanent requirement
- 100% mathematical, programming, answer and schema accuracy: **met** on every item I verified (section 2 rows 1-5 and 3).
- More than 95% in each applicable educational dimension: **met by expert content assessment** at the denominators above. **Not demonstrated by empirical validation**, and not claimed. The only unverified items are the external ones in the last column plus D11 execution; none is a demonstrated failure.
- Not yet performed: independent second-rater scoring (the `ART_STUDIO_EDUCATIONAL_PACKAGE_*_SECOND_RATER.md` packages were prepared for it), teacher validation (P2A-116), learner trials, cultural-expert review (P2A-068), NaCCA validation, real Safari/iOS device.
- Retained as owner-recorded pilot requirements; nothing is waived by this document.

## 6. Four-way distinction (for the continuity record)
1. **Technical Phase A closure**: certified (C-08).
2. **Educational quality evidence**: expert assessment accepted; empirical validation outstanding (this matrix).
3. **Pilot acceptance**: not granted; conditional desktop pilot dispositions only (P2A-123, P2A-094, P2A-116).
4. **Production release approval**: not granted; owner-only, manual Vercel promotion, Student Enrichment Under Construction.
