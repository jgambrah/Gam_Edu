# Assignment C-04: consolidated independent foundation acceptance

Auditor: Claude. Date: 2026-12-17. Labels: **[R]** reproduced this session, **[A]** earlier audit, **[C]** reported by others, **[U]** unverified. No production change, merge to `fixed-version`, deployment, seeding or activation.

## 0. Checkpoint changes since C-03 [R]
* `origin/fixed-version` advanced `29d3a7e7` -> `deb40ed8` (4 school-management commits: SMS balance/secrets, report-card names, Head of School signature, signature background stripping). **Production baseline for D-053 and Phase A integration is no longer `29d3a7e7`.** The integrated candidate `9c6ef790` is based on the older baseline; a re-integration or re-verification on `deb40ed8` is a foundation requirement before any release. Run #152 on `deb40ed8` had no conclusion at fetch time.
* D-031 successor `b14dde17`, D-058 successor `ab9bd752`, Gemini docs `a12c8301` (G-03 design, register mapping, Phase B plan).
* Owner security exception granted for D-053 (separate authorisation received in chat); production execution of the schoolId assessment, any rules deployment, data modification, merge and promotion still need separate owner approval.

## 1. D-031: **no consolidated correction has been delivered**
`b14dde17` = `fd95235f` + one new file `tests/e2e/engines/geometry-d031.spec.ts` [R: `git diff --stat fd95235f b14dde17` is that file only]. `GeometryConstructorLab.tsx` and the circle-theorem evaluator are unchanged, so every C-03 finding stands:
* F1 (Medium): live derived angle and alternate-segment/equal-tangents hints disclose the expected answer; there is no exploration/deduction distinction.
* F2: no intersecting-bisector negative control, no parallel-midline UI outcome test, no wrong-answer tests for the three circle theorems.
* F4: no mobile evidence. New real-browser data [R, 360px]: all geometry-extension slides have **no control under 24px**; one control, the "-5°" button on circle-theorem slides g5e-s03/04/05, is 42x44px (2px under the enhanced 44px, passes the 24px minimum).
* The new Chromium spec asserts only that the answer input is empty, that SVG lines exist and that bisector lines render; it contains no negative control and does not check readout or hint disclosure. It does not evidence any D-031 capability beyond rendering.
**Verdict D-031: OPEN, PARTIAL (unchanged). Not closed.** The coordinator's educational decision is recorded as the acceptance standard for the forthcoming successor:
1. Exploration mode may show live measurements; Deduction/assessment mode must expose no expected value (readout, hint, default, feedback text) before submission.
2. Guided completion and independent mastery must be recorded as distinct outcomes.
3. Each capability and variant needs a positive and a negative control; hints must be generated without the numeric answer; reset must clear learner input and any revealed state.
4. A single authoritative capability inventory (id, mode, variants) that tests iterate over.
5. Real-browser run at 360px and 1280px including target sizes.
I will verify the exact successor SHA when it exists. I will not accept developer tests alone.

## 2. D-058: **ACCEPTED** (Chromium rendered evidence complete; see conditions)
`ab9bd752` = `b9de23aa` + E2E improvements [R]. Reconciliation of the two test implementations:
* Gemini moved the wait into the shared `openSlide` (`.first().waitFor visible` on the engine root) and added a keyboard check (ArrowRight on a slider changes value; Enter on Check shows feedback). My `5a4dc8e2` instead waits for a visible button inside the root in the audit block only. **Gemini's placement is broader and is adopted; `5a4dc8e2` is superseded and redundant.** Residual: the root can be visible before its buttons mount; this did not flake in practice.
* Reproduction [R, local Chromium]: physics spec **7/7 passed in 4 consecutive runs** on `ab9bd752`. Construction-lab unit tests **17 files, 284/284 passed** [R], confirming the reported figures.
* **Shared-shell visual/regression measurement [R]**: every visible control in every construction-lab slide of all six pilot fixtures (geometry 4F, measurement, data-stats, geometry 5E, number manipulatives, physics) = **174 slide x viewport combinations at 360px and 1280px**, compared on `9c6ef790` (before) vs `ab9bd752` (after): no slide lost its lab (0 null roots), **control count identical in all 174**, **horizontal overflow 0 before and 0 after**, **controls under the WCAG 2.2 24px minimum: 0 after**, controls under the enhanced 44px: **136 before -> 46 after** (physics 84 -> 0; geometry 4F 28 -> 22; others unchanged). Largest lab height growth 159px (physics p08 at 360px, larger slider hit areas), acceptable.
* WCAG distinction: **24px minimum (SC 2.5.8, AA): met everywhere measured.** **44px enhanced target (SC 2.5.5, AAA): met on all physics slides at 360, 768 and 1280px**; not met on 46 non-physics controls (measurement lab 18, geometry 4F 22, geometry 5E 6) which are outside D-058's scope and are recorded as a separate, deferred enhancement (D-058b, Low).
* Not covered [U]: WebKit/Firefox rendered measurement (browsers do not launch on this Windows host; CI runs `desktop-chromium` only), real touch hardware, screen readers.
**Verdict D-058: ACCEPTED for the physics workbench in Chromium across supported viewports, pending one green CI run on the branch (job `e2e-physics-workbench`).** Closes D-058 as a defect; WebKit/Firefox sizing and non-physics 44px sizing are tracked separately, not requested as redesign.

## 3. CI acceptance: **still blocked on owner dispatch**
GitHub API [R]: runs with `head_sha` = `f96c1250`: **0**. `9c6ef790`: run #148 only. `b14dde17`, `ab9bd752`: 0 (these branches are not in the workflow's push list, so no CI exists for the successors). No dispatch has occurred; the academic-application suite remains unexecuted on the integrated candidate; artifacts of #148 remain unreadable without a repository token (reported explicitly). **P2A-092 OPEN. Nothing waived.** Dispatch list for the owner: `phase-a/corrective-iteration-3`, `integration/phase-a-on-fixed-version-29d3a7e7`, `fix/d058-physics-touch-targets` (for `e2e-physics-workbench`); each needs the exact tip SHA recorded before dispatch.

## 4. Register reconciliation (item 5)
Gemini confirmed the mapping (`G03_DEFECT_REGISTER_RECONCILIATION_MAPPING.md`, `a12c8301`); the ledger on that branch is unchanged at 200 rows [R]. Reproducible check added: `scripts/audit/reconcile-register.mjs` [R output]: ledger 200 + closeout-only 2 (`BILL-ACT-01/02`) + authoritative-only 52 (all `P…` audit rows) = **254, reconciles = true, 0 ledger ids missing from the authoritative view**. Subsequent legitimate findings are recorded as an append-only addendum `docs/audit/2026-12-17/REGISTER_ADDENDUM_C04.csv` (ids with provenance), to be appended to the ledger by its owner branch; history is not rewritten.

## 5. Final Phase A and foundation exit matrix
M = mandatory Phase A blocker, P = pilot-stage validation, F = later foundation requirement.
| Dimension | Class | Threshold | Status |
|---|---|---|---|
| Educational quality D1-D14 (Art Studio v1.9, 9 projects) | M | >95% | **Met**: 9/9 in every applicable dimension [A, C-01]; expert review only |
| Mathematical and programming accuracy | M | 100% | **Met** 9/9 projects, 18/18 MCQ keys, 186/186 oracle [A]; package/runtime blob-identical at `9c6ef790` [R] |
| Assessment and schema accuracy | M | 100% | **Met** [A]; schema/export parity blob-identical [R] |
| Curriculum alignment | M | mapped | **Met** per package mapping [A]; P2A-087 formative over-claim: owner confirmation required (Medium) |
| Security and isolation (sandbox) | M | adversarial gate | **Met on `9c6ef790` by job conclusion [R]**; per-browser artifact review and frozen-SHA run **pending** |
| Accessibility (Phase A UI automated; shared-shell targets) | M | 24px min | **Met** on measured Chromium surfaces [R]; manual screen-reader audit F |
| Performance | M | budgets | **Met** as reported [A]; P2A-123 (Chromium ~0.37 MB/run growth) and P2A-094 (Safari/iOS unverified) are **owner dispositions** (accepted limitations pending owner) |
| Browser compatibility | M | 3 browsers | job conclusions green [R]; **per-browser counts unread (artifacts); Firefox worker-realm probe NOT_EXECUTED (documented limitation)** |
| Authoring kit v2.9 compatibility | M | unchanged | **Met** (kit and package blobs identical) [R]; no fresh kit-to-engine run |
| Exact-SHA CI, frozen `f96c1250` (P2A-092) | **M** | green 5 jobs | **BLOCKER OPEN** |
| Academic-application browser suite on integrated SHA | **M** | executed and green | **BLOCKER OPEN** |
| Re-verification against advanced baseline `deb40ed8` | **M** | rebase or merge + CI | **BLOCKER OPEN (new)** |
| D-031 geometry (learner completeness, no answer leak) | M for foundation, not Art Studio | per section 1 | **OPEN** |
| D-058 | M | per section 2 | **Accepted** pending CI |
| Teacher validation (P2A-116 wording; deferred by owner to controlled pilot) | P | confirmed | open, not claimed |
| Learner validation | P | trial | open |
| Cultural-expert validation (Adinkra/Kente) | P (before wider release) | review | open |
| External security review | F | n/a | not done |
| D-053 tenant isolation and least privilege | F (foundation blocker; Tier 1 not sufficient) | per D-053 plan | **OPEN; exception granted; implementation by Gemini, audit by me** |
| Production readiness | separately restricted | n/a | **No** |

## 6. D-053 under the owner exception (item 7)
Status: authorised; **no rule change authored here yet.** My earlier findings T1-R1..R5 and the role matrix (C-03 section 5) stand; Gemini's design (`G03_D053_LEAST_PRIVILEGE_REMEDIATION_DESIGN.md`) is the development track, mine is independent verification plus targeted correction. **Blocker on this machine: no Java runtime is installed (cached emulator jars exist but cannot run), so emulator-based verification cannot be performed here until a JRE is available.** I will not claim rules verification without it. The aggregate-only schoolId assessment may be *prepared and reviewed* (plan section 4 stands); executing it against production requires the owner's separate confirmation of project, collection scope, estimated read cost, permissions and output safeguards. Not executed. No rules deployed.

## 7. Final verdicts
* **Phase A**: *not accepted as exit-complete.* Content, maths, assessment, schema and sandbox-security gates are met on expert review and job-conclusion evidence. Three mandatory blockers remain: frozen exact-SHA CI (P2A-092), the academic browser suite, and re-verification against `fixed-version` `deb40ed8`.
* **Remaining foundation blockers**: the three above; D-031 (open); D-053 remediation and independent verification; per-browser artifact review; owner dispositions on P2A-087, P2A-123, P2A-094.
* **Phase B**: **may NOT commence.** It may start when the three Phase A blockers are closed with evidence (a mechanical step: two dispatches, artifact upload, one baseline re-integration).
* **Production readiness**: **No.** Student Enrichment stays Under Construction; production changes need the owner's explicit approval.
