# Phase A final narrow curriculum closure verification: 02ae7f78

- **Candidate:** `02ae7f78ad4ed46f6ef1ef5c89b61834d074b8cc` on `phase-a/corrective-iteration-3`. The remote branch ref equals this SHA.
- **Previous audited baseline:** `35b445c62c44217892f3f1a1aaf89e40520c9839`.
- **Previous audit checkpoint:** `97366e38`.
- **Auditor:** Claude, Independent Auditor and Corrective Engineer.
- **Date:** 2026-12-10.
- **Scope:** the difference between the two development commits only. Following the instruction, I did not repeat the comprehensive educational audit, geometry, mastery lifecycle, historical reconciliation or memory investigations; nothing in the diff invalidates that evidence (§4).
- **Restrictions honoured:** no CI dispatch, deployment, preview, promotion, merge to `fixed-version`, seeding, publication or Phase B. Student Enrichment remains Under Construction.

Results are marked **[R]** when I reproduced them independently on this machine, and **[D]** when they are reported by the developer and not reproduced.

## 1. Scope of the change

`git log 35b445c6..02ae7f78` shows exactly one commit, `02ae7f78` ("restore official indicator 1.3.1.LI.3 in registry & refine provenance wording (P2A-124, P2A-125)"), whose parent is `35b445c6`.

`git diff --stat 35b445c6 02ae7f78` **[R]**: 3 files, 32 insertions and 7 deletions. This matches Gemini's report.

| File | Change |
|---|---|
| `src/lib/narrated-lessons/curriculum-metadata.ts` | +2 −1: one `REGISTERED_INDICATORS` entry restored; the comment updated |
| `src/lib/narrated-lessons/curriculum-metadata.test.ts` | +28 −4: test case 5 rewritten |
| `docs/curriculum/CURRICULUM_VERIFICATION_RECORD_V1.md` | +2 −2: provenance statement and removal note |

The whole-tree diff contains no other file. Every other file is therefore byte-identical to the audited baseline.

## 2. P2A-124: restoration of the official indicator

**The registry line** **[R]**. The restored entry is:

`'1.3.1.CS.1 / 1.3.1.LI.3': { sourceRefId: 'NACCA-SHS-MATH-2023-09', docPage: 'p.93', pdfPage: 'pdf p.95', multiPartSkills: true }`

This is character-for-character the line prescribed in my §3 remedy at `97366e38`. It sits in the `NACCA-SHS-MATH-2023-09` block in page order (p.35 precedes it; p.99, LI.5, follows it).

**The page references.** The location (printed page 93, PDF page 95 of `Mathematics-Curriculum.pdf`, SHA-256 `6c0b53dc…c2cfa`, exterior angle theorem of a triangle) was verified against the owner's PDF at `97366e38`. This commit does not change it. I did not re-extract the PDF, per the instruction not to repeat investigations.

**Validator behaviour: independent probe** **[R]**. I wrote a temporary probe (13 cases) in an audit-only worktree. It was deleted afterwards and is not in the development branch. All 13 passed:

| Case | Expected | Result |
|---|---|---|
| Registry entry equals `{NACCA-SHS-MATH-2023-09, p.93, pdf p.95, multiPartSkills: true}` | equal | pass |
| Full, correctly cited and evidenced future lesson (partial coverage, justification, summary, assessment evidence) | accepted (`valid: true, errors: []`) | pass |
| Wrong printed page only (p.94) | rejected | pass |
| Wrong PDF page only (pdf p.96) | rejected | pass |
| Printed and PDF pages swapped | rejected | pass |
| Wrong source document (JHS Math with its own digest) | rejected | pass |
| Wrong digest | rejected | pass |
| Empty coverage justification | rejected | pass |
| Empty assessment evidence | rejected | pass |
| Coverage claimed as teacher-validated | rejected | pass |
| Citation status `unverified` | rejected | pass |
| Look-alike code `1.3.1.CS.1 / 1.3.1.LI.4` | rejected | pass |
| No Art Studio project contains `1.3.1.LI.3` or `1.3.1.CS.1` anywhere in its data | none | pass |

**Gemini's test case 5** **[R]**. It now asserts three things:
- the legitimate future lesson is accepted;
- both pages wrong (p.94 / pdf p.96) is rejected;
- no Art Studio project's `curriculumAlignment` contains `1.3.1.LI.3`.

My probe is stricter on two points: each page wrong on its own, and the whole project object rather than only `curriculumAlignment`. Both still pass.

**No unsupported Art Studio claim** **[R]**.
- `src/lib/art-studio/**` is unchanged.
- No project object contains the code (probe above).
- The alignment matrix mentions it only in the existing C4/C5 removal note for P9 ("intentionally removed because it is neither taught nor assessed in P9").
- The verification record's removal note now states explicitly that the indicator remains registered for future lessons and is **not** claimed by Art Studio.

**Existing validation requirements intact** **[R]**. These all still reject: registry membership, dual page match, digest and source binding, mandatory justification and evidence, and the `provisional-pending-independent-review` ceiling. Case 4 of the same test ("enrichment must not cite official curriculum indicator codes") is unchanged and passes.

**Verdict P2A-124: CLOSED — independently verified.**

## 3. P2A-125: provenance wording

The new provenance statement **[R]** reads, in substance:
- The superseded v1.0 digests and pages match no owner-supplied file, and their **provenance is unresolved (origin not established)**.
- The previous v1.0 registration listed **127 pages** for `NACCA-JHS-COMP-2020-09`.
- 127 **coincides with** the number of **text-bearing** pages of the SHS Computing Teacher Manual (`computing.pdf`, `223f140b…6da836`), which has **128 total PDF pages**, page 128 blank.
- **"No assertion is made that the previous registration originated from that manual."**

| Requirement | Result |
|---|---|
| 128 total PDF pages | Stated. Agrees with my `pdftotext` count at `97366e38` (128, page 128 without text). |
| 127 text-bearing pages | Stated. |
| The previous incorrect 127-page registration | Stated, and it is still listed in the superseded block (`39b036c6…` / 127 pages). |
| Unresolved provenance | Stated twice ("unresolved", "origin not established"). |
| No unsupported document-origin claim | The earlier "equals the SHS Computing Teacher Manual" wording, which was my handoff's error, is gone. "Coincides with" plus the explicit non-assertion makes no origin claim. The non-authoritative note in §1 still reads "128 pp. / 127 content pp.", which is consistent. |

**Verdict P2A-125: CLOSED — independently verified.**

**Residual nit (non-blocking, not part of this assignment).** The C7 heading nit I raised at `97366e38` was not folded in. The matrix still has 6 headings reading "All `partial` at Activity Level" while those sections also list a prerequisite entry. This is presentation only. It does not affect any claim, code or package, and needs no CI-relevant change. I recommend leaving it to the next documentation pass.

## 4. Regression verification

| Check | Result |
|---|---|
| Targeted tests **[R]** | `curriculum-metadata.test.ts` 9/9; `svg-sanitizer.test.ts` 4/4; `architecture-boundaries.test.ts` 3/3 (the AGENTS.md gates for a narrated-lesson change); `pilot-projects-educational.test.ts` 12/12. **28/28 passed.** |
| Wider suites **[R]** | `src/lib/narrated-lessons` and `src/lib/art-studio`: 18 files, **201/201 passed**. |
| Independent probe **[R]** | 13/13 passed (§2). |
| Gemini's "35/35 targeted tests" **[D]** | Not reproduced as that exact set, because the 35-test composition was not specified. My own targeted, wider and probe runs above all pass, which covers the modified file and its consumers. |
| TypeScript **[R]** | Measured on the same machine and the same `node_modules` by checking out both SHAs in one worktree: `tsc --noEmit` reports **351 errors at `35b445c6` and 351 at `02ae7f78`**, so there is **no regression**. **0** errors in either modified TypeScript file. (The 352 recorded at `97366e38` came from a different environment; the like-for-like comparison here is authoritative.) Gemini's "zero errors in modified files, no TypeScript regression" **[D]** is therefore confirmed **[R]**. |

## 5. Protected components unchanged **[R]**

The whole-tree diff is exactly the three files in §1, so every path below is byte-identical to `35b445c6`:

| Component | Path(s) | Changed files |
|---|---|---|
| Educational package v1.9 | `docs/art-studio-phase-a-package.json`, `docs/ART_STUDIO_SECOND_RATER_PACKAGE_V1_9.md` | 0 |
| Package fingerprint | committed blob at `02ae7f78` | SHA-256 **`baf1d195f069b084445c93835d7e7069444b1d144cbc722c7ab507ca82781c85`**, identical to the accepted value |
| Accepted educational content and mastery architecture | `src/lib/art-studio/**`, `scripts/art-studio/**` | 0 |
| Python runtime | `src/lib/python-runner.ts` | 0 (blob `4704472a…` at both SHAs) |
| Coding platform and gate | `src/lib/coding-platform/**`, `scripts/audit/**` | 0 |
| Independent security harness | `docs/audit/2026-12-05/evidence/python-sandbox-adv.mjs` | 0 |
| CI configuration including Firefox | `.github/workflows/**` | 0 |
| Rules and dependencies | `firestore.rules`, `package.json`, `package-lock.json` | 0 |

## 6. Verdicts

| Item | Verdict |
|---|---|
| **P2A-124** | **CLOSED — independently verified.** The registry entry is restored exactly. The correct citation is accepted, every wrong variant is rejected, and Art Studio makes no claim. |
| **P2A-125** | **CLOSED — independently verified.** 128 total / 127 text-bearing pages, the prior 127 registration and unresolved provenance are distinguished, and no origin claim remains. |
| **Curriculum alignment** | **ACCEPTED** for the Phase A scope: bibliographic citation accuracy (`verified-against-source`) and honest `provisional-pending-independent-review` coverage. C1–C8 were verified at `97366e38`, and the only regression (P2A-124) is now closed. This is **not** teacher or NaCCA validation, and none is claimed. |
| **Targeted regression** | 28/28 targeted, 201/201 wider and 13/13 probe tests pass **[R]**. No TypeScript regression (351 → 351) **[R]**. Gemini's 35/35 **[D]** is consistent but not reproduced as an identical set. |
| **Protected components** | Unchanged **[R]**; package v1.9 SHA-256 `baf1d195…c85` confirmed. |

## 7. Recommendation

**READY FOR FINAL CI** on exactly `02ae7f78ad4ed46f6ef1ef5c89b61834d074b8cc`. The owner dispatches it; I have dispatched nothing. All five jobs should run, with Firefox mandatory. CI certifies this exact SHA, so any further commit requires a new verification.

**Separate acceptance requirements, not closed by this verification:**
- **P3 teacher validation (P2A-116):** the owner's teacher checklist remains outstanding. No alignment or educational claim is teacher-, NaCCA- or learner-validated.
- **Outstanding owner decisions:** the accepted-limitation dispositions (P2A-087, P2A-094, P2A-123) and the remaining items in the owner-decision list are unchanged by this verification.
- **Security:** the earlier sandbox findings (including P2A-093 and P2A-097) keep the dispositions recorded in the register. This diff does not touch them. Student Enrichment remains Under Construction and closed to ordinary students.

Standby after submission.
