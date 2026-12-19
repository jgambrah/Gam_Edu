> **C-13 final (2026-12-19):** see section 25 and `docs/audit/2026-12-19/C13_FINAL_PHASE_B_ACCEPTANCE_CERTIFICATE.md`. Frozen H-03 `d33de95c` is NOT accepted as-is (two reproduced defects). Auditor successor `9393e716` on `fix/c13-phase-b-corrective-successor-2026-12-19`: CONDITIONALLY ACCEPTED, see certificate.

# GAM EDU independent audit continuity record

> **C-12 final (2026-12-17, home machine):** see section 23 and `docs/audit/2026-12-17/C12_FINAL_PHASE_B_CORRECTIVE_ACCEPTANCE_REPORT.md`. Phase B corrective candidate `b1195e21` NOT ACCEPTED (7 blockers); CI #157 7/7 green.

> **C-04 update (2026-12-17):** see section 13 and `docs/audit/2026-12-17/C04_FOUNDATION_ACCEPTANCE_REPORT.md`. Baseline `fixed-version` is now `deb40ed8`.
>
> **C-03 update (2026-12-17):** see section 12. Verdicts there supersede the open items in sections 3, 7 and 8 where stated. Full report: `docs/audit/2026-12-17/C03_INDEPENDENT_ACCEPTANCE_REPORT.md`.

Machine-independent. Repository-relative paths only. Updated by assignment **C-02**, 2026-12-17 (office machine). Evidence labels: **[R]** reproduced this session; **[A]** earlier audit report, read not re-run; **[C]** coordinator/developer-reported, not independently confirmed; **[U]** unverified.

## 1. Exact audited candidate
| Item | Value | Verified |
|---|---|---|
| Production baseline `origin/fixed-version` | `29d3a7e7454306f3f1bf8a8ca1f888b6fc8d90d1` | [R] fetched, no successor |
| Frozen Phase A `phase-a/corrective-iteration-3` | `f96c1250e13a6e6599d0cd258ccc5bc4dff5c017` | [R] no successor |
| **Integrated Phase A** `integration/phase-a-on-fixed-version-29d3a7e7` | `9c6ef7901af5312f90f8f54a036b01520f0675e3` | [R] parents are exactly `29d3a7e7` and `f96c1250` (commit object read) |
| Historical Phase A audit | `df5ed480e654196e857d5ab42d260b018062af1f` | [R] |
| Resumption audit branch | `e2763fecda5eb880115389147ce39b5bd67673c6` | [R] |
| Tier 1 security correction | `b511b7b4ce838841f0e2411fda9a20cb9a21f408` | [R] unchanged, not deployed |
| Tier 1 mirror-parity successor (C-02) | `8aab0b15` on `fix/d053-tier1-mirror-parity-c02` | [R] |
| Finance closeout | `9545bcf9011bba1f9e38c811efea244c9a9b01ae` | [R]; descends from `29d3a7e7`, **not** in `fixed-version` |

## 2. Current acceptance verdict (C-02)
**Integrated Phase A at 9c6ef790: ACCEPTED ON INDEPENDENT STRUCTURAL AND CI-RECORD EVIDENCE, with named conditions. Not production-ready, not a Student Enrichment release, and the frozen-candidate gate is NOT closed.**

### 2.1 What was independently verified [R]
* **CI run #148, ID 49993783141**: event `push`, branch `integration/phase-a-on-fixed-version-29d3a7e7`, `head_sha` = `9c6ef790…`, attempt 1, conclusion success. Jobs read from the GitHub API: `verify`, `rules`, `academic-integrity-gate`, `e2e-physics-workbench`, `e2e-python-sandbox`, `e2e-python-sandbox-adversarial` = **success**; `e2e-academics-app-emulator` = **skipped**. The developer claim "six executed jobs passed" is therefore confirmed as to job results.
* Step-level: `e2e-python-sandbox` installed chromium, firefox and webkit and ran the sandbox suite in all three; `e2e-python-sandbox-adversarial` ran the developer isolation suite (Chromium, WebKit), the independent V1-V24 harness for chromium, webkit and firefox, and the manifest-driven gate assert; `rules` includes "the two firestore.rules copies must be identical". All steps success.
* Artifacts present, unexpired: `python-sandbox-adversarial-evidence`, `python-sandbox-e2e-results`, `physics-workbench-e2e-results`. **Contents not yet downloaded or read** (download needs a repository token).
* **Merge hygiene**: files differing from *both* parents (i.e. hand-resolved) are exactly four: `.github/workflows/foundation-verification.yml`, `docs/CONSOLIDATED_DEFECT_REGISTER.csv`, `firestore.rules`, `src/firestore.rules`.
  * Rules: root and src are byte-identical (sha256 `4a2d8285…`). No line present in `29d3a7e7` rules is missing; no line the frozen branch added relative to its base is missing. School-management rule improvements and Phase A rules are both preserved.
  * Workflow: the merge adds the integration branch to push triggers and wires the adversarial job to it and to `workflow_dispatch`; no job removed.
  * Register: see section 5.
* **Phase A package and runtime preserved**: path-limited diff of `f96c1250..9c6ef790` over `src/lib/art-studio`, `src/lib/coding-platform`, `src/components/art-studio`, `src/lib/python-runner.ts`, `docs/art-studio-phase-a-package.json` shows no change (the only diff in the widened path was an unrelated school-bell zip from `fixed-version`). Package v1.9 and the execution-sandbox code are therefore byte-identical to the frozen candidate, so previously accepted export parity, mastery/assessment logic and the reviewed isolation controls carry over by identity. [R by blob/path diff; behaviour of those files was verified at `f96c1250`/`02ae7f78` by earlier audits [A].]
* **Intervening school-management work preserved**: rules and tests from `fixed-version` (billing, Paystack, academic integrity, smart bell, teacher observation, report-card remarks) are present in the merge tree; the `academic-integrity-gate` job passed. [R presence; behaviour covered by that job]
* v2.9 authoring kit zip and sha256 present in `docs/audit/2026-11-29/`; unchanged by the merge (not a conflict file).

### 2.2 Not independently confirmed (conditions)
1. **Artifact contents** of run #148 not read; browser pass counts (30/30 per browser, V1-V24 per browser) are [C] until the artifacts or job logs are supplied. The job conclusions are [R].
2. **Local re-execution on this machine**: see section 6.
3. **`e2e-academics-app-emulator` skipped** (its `if` omits `push` on the integration branch). Academic-application browser behaviour at 9c6ef790 is **unverified**. Remedy: `workflow_dispatch` on the integration branch (its `if` allows dispatch); owner or Gemini to run.
4. Firefox worker-realm `import()` probe remains documented NOT_EXECUTED (limitation, not a pass) [A].
5. Backward compatibility with the v2.9 authoring kit established by unchanged package and blobs; no fresh kit-to-engine run in C-02.
6. Accessibility, performance and external validation: see section 4.

## 3. Frozen-candidate CI (P2A-092) - **OPEN, not waived**
* GitHub API: **zero workflow runs with `head_sha = f96c1250`** [R, 2026-12-17]. Not dispatched.
* Integrated-candidate evidence (run #148 on `9c6ef790`) is **a different commit** and is recorded as integrated evidence only. It does not silently close P2A-092.
* **Owner dispatch instructions**: GitHub > Actions > "Foundation verification" > Run workflow > branch `phase-a/corrective-iteration-3` (tip must still be `f96c1250…`). Workflow at that ref has `workflow_dispatch` and its adversarial job runs on dispatch. Command form if `gh` is available: `gh workflow run foundation-verification.yml --ref phase-a/corrective-iteration-3`. Do not push to that branch first.
* **Supersession proposal (requires explicit owner approval; not applied)**: the integrated tree differs from the frozen tree in Phase A paths by zero bytes, and all Phase A browser jobs passed on the integrated SHA. Rationale for treating run #148 as superseding the frozen exact-SHA run: identical Phase A blobs plus a green run of the same job definitions. Counter-argument: the workflow file and rules differ, so it is not an exact-SHA run. Decision: **OWNER_DECISION** - either dispatch the frozen run (preferred, cheap) or approve supersession in writing.

## 4. Educational acceptance and Phase A exit gates
* Expert-review acceptance of Art Studio v1.9 (9 projects, 100% on mathematical, factual, programming, assessment-answer and schema accuracy; D1-D14 above threshold) is **preserved as recorded** in `docs/audit/2026-12-17/C01_FROZEN_CANDIDATE_AND_ACCEPTANCE_RECONCILIATION.md` section 3. No new evidence; not reopened.
* **Expert review is not teacher, learner or cultural-expert validation.** Outstanding and not claimed: teacher validation (including P2A-116 P3 wording), learner trial, cultural-expert review of Adinkra/Kente content, formal accessibility audit, device/low-bandwidth performance validation, external security review.
* Candidates for a **controlled pilot** (teacher, learner and device validation, under the Under-Construction restriction with an owner-approved cohort): P3 wording confirmation, creative-challenge feasibility with learners, device performance. **Must complete before any pilot or release, not pilot-able**: P2A-092 resolution (or approved supersession), academic-application browser verification, cultural-expert review for culturally specific content, owner release approval.
* **Phase B is not authorised.** Applicable Phase A exit requirements are not all satisfied (section 3, the items above). Roadmap retained: Steps 1-6 and Step 5H Phases A-E.

## 5. Defect register reconciliation [R, parsed with a CSV parser]
| Source | Unique IDs |
|---|---|
| `fixed-version` register | 126 |
| frozen Phase A register | 132 |
| **integrated merge register (9c6ef790)** | **200** (= union of the two, no duplicates) |
| bulk-billing closeout register (`9545bcf9`) | 128 (= 126 + `BILL-ACT-01`, `BILL-ACT-02`) |
| `REGISTER_AUTHORITATIVE_CURRENT_2026-12-17.csv` | **254** (no duplicates) |

Reconciliation: 200 (merge) + 2 (`BILL-ACT-01/02`, absent from the merge because the closeout is not in `fixed-version`) + 52 audit-series `P…` findings (present in the authoritative view, absent from the developer registers) = **254**. The authoritative view contains **no ID missing from the merge**; the reverse gap is exactly those 52 + 2. No legitimate row was found deleted. **Action pending:** coordinate with Gemini before applying the authoritative view; the 2 closeout rows and 52 audit rows are to be appended to the integrated register with history preserved. Not applied in C-02. Schema differs (authoritative: `id,source,severity,class,title,current_disposition,…`; developer: `id,checkpoint,stage,component,…`), so a straight row merge is not valid; a mapping is required.

## 6. Local and CI test results
Local vitest at 9c6ef790 [R]: 14 files, 90 tests passed (`docs/audit/2026-12-17/C02_LOCAL_TEST_RESULTS.md`). Rules emulator tests cannot run here (no Java). CI results are [R] from the GitHub API only.

## 7. Open findings (high level; full list in the authoritative register)
* **P2A-092** frozen-candidate exact-SHA CI: open (owner dispatch).
* **D-053** unscoped Firestore rules: open High; Tier 1 corrected + parity fix; Tier 1b `budget_items`; Tier 2/3; legacy `schoolId` unassessed. See `docs/audit/2026-12-17/D053_SECURITY_READINESS_AND_MIGRATION_PLAN.md`.
* **New in C-02: D053-T1-PARITY** (own defect, High for CI): Tier 1 change omitted `src/firestore.rules`. Fixed at `8aab0b15`; awaiting Gemini review. Status: fixed, unverified by CI.
* Academic-application browser job unverified at 9c6ef790.
* Finance, Paystack, Academic Integrity, Teacher Observation findings: unchanged, preserved in the register.
* **Closed this session:** none closed without evidence.

## 8. Remaining gates
Frozen-candidate CI or approved supersession; academic browser job via dispatch; run #148 artifact review; register reconciliation applied with Gemini; Gemini independent review of Tier 1 (+ parity fix), D-031 and D-058 branches (separate acceptance evidence each); teacher/learner/cultural validation via pilot; owner release approval; manual Vercel promotion.

## 9. Owner decisions pending
1. Dispatch frozen-candidate CI, or approve supersession (section 3).
2. Authorise (or not) the aggregate-only `schoolId` assessment (plan section 4).
3. Authorise a staging Firebase project for Tier 1 smoke testing.
4. Approve the controlled pilot scope.

## 10. Next independent audit assignment (C-03 proposal)
(a) Read run #148 artifacts and the frozen-candidate run once dispatched; (b) review the academic-application browser run; (c) apply the authoritative register view jointly with Gemini; (d) independent acceptance of D-031 and D-058 branches; (e) Tier 1b design review. Gemini's Phase B is not started.

## 11. Constraints in force
No production change, no `fixed-version` merge, no rules or functions deployment, no content seeding, no paid narration, no Student Enrichment activation. Finance frozen except approved security work.

## 12. C-03 update (2026-12-17)
| Item | Candidate | Verdict | Evidence |
|---|---|---|---|
| Frozen exact-SHA CI | `f96c1250` | **OPEN, not dispatched** (0 runs by API) | C03 report s1 |
| Integrated CI | `9c6ef790` run #148 | jobs success; academic browser job skipped, **not dispatched**; per-browser artifacts unread | C03 s1 |
| D-031 geometry | `fd95235f0709a7cb3dd993c17e91f6e16d02d620` | **PARTIAL**: 283 construction-lab tests pass [R]; F1 answer disclosure in circle-theorem readout and hints (Medium), F2 test gaps, F4 no real-browser/mobile evidence; capabilities 3, 4, 5 incomplete, 7 unevidenced | C03 s2 |
| D-058 physics touch targets | `b9de23aafad10db321249c0d7a844fce728cf4f4` | **Accepted for Chromium rendered size** (30/30 viewport-slide combos, 0 targets under 43.5px) [R]; committed E2E raced (p04) and is fixed at `5a4dc8e2` on `fix/d058-e2e-wait-for-lab-c03`; CI and WebKit/Firefox pending | C03 s3 |
| D-053 Tier 1 | `b511b7b4` + parity `8aab0b15` | **Not sufficient** (own audit): T1-R1 reads not role-limited, T1-R2 unstamped docs claimable, T1-R3 POS create by any role | C03 s5 |
| Register | 254 reconciled | mapping proposed, awaiting Gemini; not applied | C03 s4 |
| Phase A exit | integrated 9c6ef790 | **Not exit-complete; Phase B must not commence** | C03 s6 |
Next assignment (C-04): read both dispatched CI runs and artifacts; verify the academic browser suite; D-031 re-audit after F1/F2/F4 fixes; D-053 re-audit once the owner grants the security exception; apply register mapping jointly with Gemini.
Owner decisions pending: dispatch both workflow runs (or approve supersession of frozen run); pedagogy decision for F1/F3; security exception for D-053 remediation; separate authorisation for aggregate-only schoolId assessment.

## 13. C-04 update (2026-12-17)
| Item | Candidate | Verdict | Evidence |
|---|---|---|---|
| fixed-version | `deb40ed8b6e087a9068fc6844ae485df82973bef` | baseline advanced from 29d3a7e7; Phase A integration needs re-verification | git [R] |
| D-031 | `b14dde178e31b476a703a09db26a16db5b2528eb` | **No consolidated correction delivered** (only an E2E spec added); OPEN PARTIAL; coordinator acceptance standard recorded | C04 s1 |
| D-058 | `ab9bd7528ea89b29ee73370adaf5961f31738534` | **ACCEPTED** (Chromium, 174-slide shared-shell regression, 284/284 units, 7/7 x4); Gemini's wait adopted, 5a4dc8e2 superseded; CI pending | C04 s2 |
| CI | f96c1250 / 9c6ef790 | frozen: 0 runs; integrated: #148 only; academic suite unrun; **P2A-092 OPEN** | C04 s3 |
| Register | 254 | reconciles (200+2+52) via scripts/audit/reconcile-register.mjs; addendum REGISTER_ADDENDUM_C04.csv | C04 s4 |
| D-053 | b511b7b4 + 8aab0b15 | owner exception granted; independent verification blocked locally by missing Java; no rules deployed | C04 s6 |
| Phase A | 9c6ef790 | **not exit-complete; Phase B may not commence** | C04 s5, s7 |
Owner decisions pending: dispatch the three workflows; dispositions P2A-087, P2A-123, P2A-094; approve a JRE install on the audit machine (needed for emulator tests); separate confirmation before any production schoolId assessment.
Next (C-05): read dispatched runs and artifacts; verify D-031 successor; re-verify Phase A on deb40ed8; D-053 independent emulator verification of Gemini remediation.

## 14. C-05 update (2026-12-17)
**Java for emulators.** Eclipse Temurin JDK 21.0.13.1+2 (x64 Windows zip), source: Adoptium API `v3/assets/latest/21/hotspot`, SHA-256 `bbebea1469996b276683c9299c227b294f85c847039c82633218186a4ad4fbf2` (matched vendor checksum). Extracted to `C:/Users/LENOVO/tools/temurin21/jdk-21.0.13.1+2` (user directory, no admin, system PATH untouched). Gemini can use the same path on this machine. Per session only:
```
export JAVA_HOME="C:/Users/LENOVO/tools/temurin21/jdk-21.0.13.1+2" PATH="$JAVA_HOME/bin:$PATH"
java -version   # expect Temurin-21.0.13.1+2
npm ci && npm run test:rules   # firebase-tools 15.35.0, demo-gam-edu, firestore+storage emulators
```
Result on `82c42f41`: 24 files, 1372 passed, 1 skipped, exit 0.

| Item | C-05 verdict |
|---|---|
| D-031 `0b9070c8` | Accepted with minor residuals (F5 content, guided/independent signal, 42x44 control deferred) |
| D-058 `7f59e6cd` | Accepted pending exact-SHA CI |
| D-053 `82c42f41` | Verified scope only; gaps G1-G6, S1 open; not closed |
| Baseline `deb40ed8` | Clean merge with all candidates; tests on merge result not yet run |
| P2A-092 | Still OPEN |
Full report: `docs/audit/2026-12-17/C05_FINAL_FOUNDATION_ACCEPTANCE_REPORT.md`.

## 15. C-06 update (2026-12-17)
Authoritative candidates: D-031 `68fa6404`, D-058 `7f59e6cd`, foundation successor `2201cb1b` (CI run #153, 7/7 jobs success, academic browser job executed), D-053 `fdfa6fa9` (separate track), baseline `deb40ed8`, frozen `f96c1250` (0 runs; supersession by #153 proposed, not recorded).
Verdicts: D-031 accepted; P2A-087(a) closed, (b) open; foundation `2201cb1b` accepted technically; D-053 1387 tests reproduced, G2/G5/G6 open, no D-053 CI. Phase A technically complete, administratively awaiting P2A-087(b), P2A-092 supersession, P2A-123/094 dispositions. Phase B planning may be authorised conditionally; implementation not.
Java: unchanged from section 14 (`JAVA_HOME=C:/Users/LENOVO/tools/temurin21/jdk-21.0.13.1+2`).
Report: `docs/audit/2026-12-17/C06_FINAL_ACCEPTANCE_REPORT.md`; register rows: `REGISTER_ADDENDUM_C06.csv`.

## 16. C-07 status (2026-12-17): certificate NOT issued, inputs missing
Checked origin (110 refs) at C-07 start. Not present: Gemini's P2A-087 Option A correction, Art Studio v1.10 package, Authoring Kit v2.10 (latest is v2.9, unchanged), and any final foundation successor beyond `2201cb1b`. No owner approval for CI supersession or the P2A-087/123/094 dispositions was available to me in this session. Nothing was recorded or closed on assumption; P2A-087(b) and P2A-092 stay as in section 15.
New fact: `fixed-version` advanced `deb40ed8` -> `088b724c` (one commit, `src/app/dashboard/accounts/page.tsx` only, perf change; CI run on that SHA: Foundation verification success). It touches no rules. `2201cb1b` merges with it cleanly (merge-tree, no conflict), so the foundation successor must be rebased/merged onto `088b724c` and exact-SHA CI repeated before final acceptance. D-053 `fdfa6fa9` (based on `deb40ed8`) is unchanged: 1387 tests, G2/G5/G6 open.
To resume C-07 I need: (1) the pushed Option A / v1.10 / v2.10 commit and the final successor SHA on `088b724c`; (2) the owner's written approvals. Then I verify and issue the certificate.

## 17. C-07 resolution (2026-12-17): foundation accepted at b3c4d515, one doc-only kit blocker
Owner approvals recorded: P2A-087 Option A; P2A-092 supersession of f96c1250/68fa6404/7f59e6cd CI by runs #153 (2201cb1b) and #155 (b3c4d515); P2A-123 and P2A-094 conditional desktop pilot acceptance (Safari/iOS device check mandatory); P2A-116 pilot requirement; D058b deferred; D-031 accepted; D-058 accepted in verified scope.
Accepted SHAs: baseline `088b724c`; final successor `b3c4d515` (branch `integration/foundation-successor-on-088b724c`, run #155 id 50066643092, 7/7 jobs, academic browser job executed, Chromium only); Option A `bc06c49a` (branch `fix/p2a087-art-studio-v110`); D-053 `fdfa6fa9` separate and excluded; Gemini G-07 `cd40449d`.
Packages: Art Studio v1.9 `docs/art-studio-phase-a-package.json` unchanged (blob sha256 `baf1d195f069b084445c93835d7e7069444b1d144cbc722c7ab507ca82781c85`). v1.10 `docs/art-studio-phase-a-package-v1.10.json`: CRLF working-copy sha256 `0532f326162a98ddfd58b9fe3eba7cf9c4a50c8dbba3ba100ebf68f2355e17d3`, LF git-blob sha256 `5858acbd7fbc57ff87db944e669a9f105d67409a4fd0522ad7c8da9f0f687a77`. Kit v2.9 zip `14cbb7ae836157f1b98fb6e2d60bb7878fdf276e8ebd85ad28e30e896310d10b` unchanged. Kit v2.10 zip `docs/audit/2026-12-17/GAM-EDU-Interactive-Lesson-Authoring-Kit-v2.10.zip` sha256 `f5b4b17b1e873d0bb34372f598f26e6378b15e10256f7fc2193b0e938a14db75` (structure and checksums valid; guidance blocker B1).
Outcome: P2A-087 CLOSED; P2A-092 CLOSED within approved scope. Phase A exit NOT yet certified because of B1 (kit guidance: wrong engine names, test paths, npm script, invalid example config). Correction list: `docs/audit/2026-12-17/C07_KIT_V210_CORRECTION_LIST.md`. After the corrected kit is pushed I verify it and issue the final exit statement. Phase B implementation remains unauthorised.
Certificate: `docs/audit/2026-12-17/C07_PHASE_A_ACCEPTANCE_CERTIFICATE.md`; register: `REGISTER_ADDENDUM_C07.csv`.
Resume on either machine: `git fetch`, check out `origin/audit/office-c02-continuity-2026-12-17`; Java at `C:/Users/LENOVO/tools/temurin21/jdk-21.0.13.1+2` on the office machine (section 14 procedure elsewhere).

## 18. C-08 final Phase A exit (2026-12-17)
Foundation accepted: `b3c4d515` (run #155, 7/7, Chromium only). Documentation and tooling successor: `ef065a27` (branch `docs/authoring-kit-v210r2-and-exporter`; no application change). B1 CLOSED. Accepted package: Art Studio v1.10 canonical LF sha256 `5858acbd7fbc57ff87db944e669a9f105d67409a4fd0522ad7c8da9f0f687a77` (CRLF checkout hash `0532f326...` is a platform artefact); v1.9 unchanged `baf1d195...`. Accepted kit: v2.10r2 `docs/audit/2026-12-17/GAM-EDU-Interactive-Lesson-Authoring-Kit-v2.10r2.zip`, sha256 `b1f46a254b13d2bc7a5c618ffb69b789bf9b537a6884becd9e1ecb2f11a5596b` (sidecar committed); v2.9 and v2.10 archives preserved.
Verdict: Phase A certified exit-complete for foundation, accuracy (100%, oracle 66/66 on ef065a27) and authoring docs; more-than-95% educational percentages were never measured and remain a pilot requirement (EDU-PCT). Phase B commencement recommended subject to coordinator review and explicit owner authorisation; nothing implemented.
D-053 `c6f6bd43`: 1393 emulator tests reproduced; G2 narrowed (rules-level only), G5 and G6 open, no CI, excluded from the certificate.
Certificate: `docs/audit/2026-12-17/C08_FINAL_PHASE_A_EXIT_CERTIFICATE.md`; register `REGISTER_ADDENDUM_C08.csv`; oracle evidence `evidence/art-acceptance-oracle.ef065a27.txt`.

## 19. C-09 evidence reconciliation and roadmaps (2026-12-17)
Coordinator acknowledged certificate `1755dbc0`; accepted checkpoints preserved: foundation `b3c4d515`, docs/tooling `ef065a27`, Art Studio v1.10, kit v2.10r2.
**Correction:** C-08 and section 18 said educational percentages were never scored. Wrong: C-01 section 3 holds the verified D1-D15 expert-assessment matrix (9/9 per dimension, 18/18 MCQ). Section 18's educational wording is superseded by `C09_EDUCATIONAL_EVIDENCE_MATRIX.md`. Missing: empirical validation (second rater, teacher, learner, cultural expert), D11 execution; these are pilot requirements, not failures.
Four layers kept distinct: (1) technical Phase A closure certified; (2) educational evidence: expert assessment accepted, empirical outstanding; (3) pilot acceptance not granted; (4) production release approval not granted (owner-only, manual Vercel; Student Enrichment Under Construction).
Prepared: `C09_PHASE_B_INDEPENDENT_AUDIT_ROADMAP.md` (against Gemini `G03` plan at `b4759152`), `C09_D053_DEFENSIVE_AUDIT_ROADMAP.md` (G2, G5, G6, parent/student fallback, conflicting profiles, authenticated synthetic workflows), `REGISTER_ADDENDUM_C09.csv`. No application code, content, production or merge action.

## 20. C-10 Phase B design checkpoint and D-053 R1 (2026-12-17)
Coordinator accepted C-09 (`3102ea2e`). Reviewed Gemini plan at `5f4f454b`; no separate reconciliation document or coordinator directive found in git (requested by SHA). Design verdict CONDITIONALLY ACCEPTED: six material blockers DB1-DB6 (frame before/after semantics; source/input revision identity and stale replay; trace trust, safe preview and collector tamper; deduction gate bypass by scrubber/End and prediction-vs-mastery definition; truncation states and byte/char units; scope and aliasing). The other items (browser coverage reporting, kit v2.11, execution vs replay determinism) are non-blocking. No Phase B code exists, so no milestone was audited. Files: `C10_PHASE_B_DESIGN_CHECKPOINT_VERDICT.md`, `REGISTER_ADDENDUM_C10.csv`.
D-053 R1 [R]: branch `audit/d053-r1-profile-fallback` adds 10 emulator tests (parents/students fallback, six conflict cases, claim override, profile removal): 10/10 pass; note that a surviving `users/{uid}` doc restores access after `staff/{uid}` removal. G2, G5, G6 remain open; R2-R4 not started. No production access, no merge, no deployment.

## 21. C-11 Phase B consolidated acceptance (2026-12-17): candidate NOT accepted
Candidate `8320530a` (design `cb3a03e6`, continuity `7bf8dba9`, run #156 id 50091437774). CI: `verify` FAILED at TypeScript ratchet (356 > 351, 5 Phase B errors); other 6 jobs green. Phase B browser spec is not run in CI.
Real Pyodide run of the Python tracer (none exists in Gemini's tests): frames are next-line/before-state not after-line; locals mismatch call stack; dict order sorted; change blind beyond 120 chars; traces forgeable; failing program returns ok:true. Pseudocode loop bodies/calls untraced. Art positions 510/510 correct but no loop-iter. Inspector scrubber/End bypass the prediction gate and disclose the answer; matching case-folds strings. Inspector is not wired to any learner pathway.
DB1 not resolved, DB2/DB3/DB5/DB6 partial, DB4 not resolved. Kit v2.11 archive integrity PASS (raw SHA `157458d3...`, 183 entries, 182/182 internal checksums, historical kits unchanged) but content over-claims and the example JSON is not a lesson schema. KIT-N1, SCHEMA-IM1 closed.
D-053: R1 accepted within scope (lifecycle implications recorded); R2-R4 not started, G2/G5/G6 open.
Report `docs/audit/2026-12-17/C11_PHASE_B_CONSOLIDATED_ACCEPTANCE_REPORT.md`; register `REGISTER_ADDENDUM_C11.csv`; evidence `evidence/c11-*.json`.
Resume: Gemini fixes B1-B7 and the high items; I re-verify on the new SHA using the same Pyodide harness approach (a temporary Playwright spec calling `runPython(code,{captureTrace:true})` against `scripts/audit/python-sandbox-harness`, plus the RTL gate test).

## 22. C-12 interim (2026-12-17): matrix prepared, no corrective delivery
Feature branch still `8320530a`; no run after #156. Prepared `C12_ACCEPTANCE_MATRIX.md` (19 rows), saved the Pyodide harness (`evidence/harness/c11-python-trace.spec.ts.txt`), report `C12_INTERIM_REPORT.md`, `REGISTER_ADDENDUM_C12.csv`. Final C-12 verdict pending a corrective SHA; C-11 stands.
D-053 on branch `audit/d053-r3-unrestricted-exposure` (`04467372`): R3 found unauthenticated write on `schools/{id}/campus_tours` (High) and unauthenticated reads incl. whole pupil doc by id (Medium), 9/9 emulator tests; R4 emulator-only aggregate census script, 2/2 dry-run tests, refuses without emulator; R2 not started. G2, G5, G6 open.
Resume: `git fetch`; if the feat branch moved, work the matrix row by row (re-run the harness, RTL gate test, ratchet, kit extraction, CI job list).

## 23. C-12 final (2026-12-17, home machine): corrective candidate NOT accepted
Home machine: same paths as office (`C:\Users\DELL\Documents\GitHub\Gam_Edu`), GitHub Desktop git, Node 24.14.1, **no Java / Firebase emulator** (emulator work needs an owner-approved JDK install), Playwright Chromium executed only. Worktrees: `Gam_Edu_c12` (this branch), `Gam_Edu_pbc1` (detached `b1195e21`; `node_modules` is a junction to `Gam_Edu_phaseA_int` - remove the junction with `cmd /c rmdir`, never `Remove-Item -Recurse`, before deleting that worktree).
Candidate `b1195e21` (parent `8320530a`; Gemini continuity `04659539`); run #157 id 50100737656: 7/7 jobs and all steps success, Phase B spec and real-Pyodide trace test executed. Ratchet 351. Developer tests 83/83 reproduced.
Closed-verified: B1 ratchet, DB3, DB4 gate (real browser via lesson player), dict/mutation, real-Pyodide test + CI wiring, kit archive integrity (aae8ad72, 183, 182/182, portable, history intact), sandbox isolation with tracing (11/11 probes blocked). Pseudocode tracing 12/12.
Open blockers (section 10 of report): Python call-line before-state; loop exit counted as an iteration and nested counters cumulative (Python; Art 224/415 captions); branchTaken heuristic; learner-editable trace stays `complete` (closure / tracer restore); Python Academy traced mode leaks sentinel JSON via consoleOutput, drops validation, fails large correct programs; kit example wrong checkpoint in Python and not a renderable lesson, checkpoint keys unvalidated, preview gate bypass; numeric matcher tolerance/precision. Python trace accuracy 12/30 programs. Educational: no dimension >95%; expert only.
D-053: R1 `d6d6bb68` and R3/R4 `04467372` preserved; new static G5 inventory (124 signed-in-only allows on `088b724c`, 110 after Tier-1 `b511b7b4`; cross-tenant candidates listed). R2 NOT EXECUTED (no Java). G2/G5/G6 open. Tier-1 branch untouched.
Resume: when Gemini pushes a successor, `git fetch`, check out detached in a worktree, copy `docs/audit/2026-12-17/evidence/harness/c12-*.txt` to their original paths (named in each file and the report), run them, compare with `evidence/c12-*.b1195e21.json`, delete the copies. The pathway spec needs the fixture built from the kit example (add `lessonId`, and a slide `visual` if still missing).
## 24. C-13 machine-independent resumption (2026-12-18)
Resumed from committed GitHub evidence only (branch `audit/c13-resumption-2026-12-18`, from `4401db61`). Environment is recorded as findings, not prerequisites: any authorised computer needs git, Node >= 24, npm, Playwright browsers, Java 21 (portable Temurin is enough; add its `bin` to PATH for the shell session only) and the Firebase CLI with cached emulators. Local paths in reports are examples. This machine: Windows 11, profile `LENOVO`, Java 21 portable present but off PATH, no `gh`.
Phase B: no successor to `b1195e21` exists on origin. Pre-registered C-13 matrix for the seven blockers and High items: `docs/audit/2026-12-18/C13_RESUMPTION_REPORT_AND_ACCEPTANCE_MATRIX.md`. Final acceptance applies to one frozen SHA: 100% accuracy, > 95% per expert educational dimension, all 7 CI jobs on that SHA. Missing artifact: pathway fixture JSON (reconstruct from kit v2.11r2).
D-053 R3 proposal `e81f0429` reviewed: emulator-confirmed that the document-level opt-in flag exposes whole pupil documents, is not protected from same-school users, public timeline events can be injected, and `/p/[studentId]` breaks (unfiltered query). Details and probe: `D053_R3_INDEPENDENT_REVIEW_e81f0429.md`, `evidence/harness/c13-d053-r3-independent-probe.rules.test.ts.txt`; register `REGISTER_ADDENDUM_C13.csv`. G2, G5, G6 open. Teacher observation, academic integrity and role security are separate workstreams.
Resume: `git fetch`; if `feat/step5h-phase-b-corrective-*` moved, freeze the SHA, follow the matrix; for D-053, run rules tests with `firebase emulators:exec --only firestore ...` with Java on PATH.

## 25. C-13 final Phase B acceptance (2026-12-19, Windows machine, user directory only)

Evidence labels as above. Full detail: `docs/audit/2026-12-19/` (certificate, matrix, defect register, educational assessment, baseline readiness, `evidence/`).

| Item | SHA | Verified |
|---|---|---|
| Frozen H-03 candidate `feat/step5h-phase-b-corrective-3` | `d33de95c0227c4a316065755f65751b6522fba24` | [R] ls-remote; H-02 `dd77f38d` is its ancestor |
| H-03 continuity `docs/h03-phase-b-corrective3-continuity` | `a6e85cf72ab34ae575ddf4588252f2c5896abc8d` | [R] ls-remote |
| Foundation Verification run #164 (id 50328871112) | head `d33de95c` | [R] API: 7/7 success, 0 skipped steps, 4 artifacts listed; logs not read (auth) |
| Codex CX-03 `audit/cx03-phase-b-final-acceptance` | `5783cd81b0fbdc5d88b55fdddce4244926960ce9` | [R] ls-remote; docs read |
| Baseline `origin/fixed-version` | `37f9c56b418b83b6fbc4c60dd703eebffc3e12b3` | [R] |
| **Auditor corrective successor** `fix/c13-phase-b-corrective-successor-2026-12-19` | `9393e7161bbc0a054b8ce407773a720c3d1bbf8d` | [R] pushed, ls-remote checked. Self-authored: coordinator review required |
| Kit v2.11r4 | `e06576b16990bd48bba507f5fab468c8d25cca0010fb24f6917965588ba06812` | [R] sha, 182/182 internal digests, rebuild identical |

CX03-01..06 verdicts on H-03 (real Pyodide, real player, my own probes): 01 pass (15/15); 02 pass (14/14, restore 2/2); 03 partial (14/16, reload bypass, cross-learner defect); 04 pass with one documented bound (64/65); 05 partial (4/8 variants wrong: re-raise, finally, with); 06 pass. New defects C13-01 and C13-02 corrected on the successor; C13-03..08 open (see register).

Not done and why: Python Academy route in the Next app (needs Java, emulators, synthetic accounts; not attempted), physical devices, Firefox/WebKit for the successor locally (CI covers), learner and teacher validation. Java was not installed and none was installed this round.

Environment notes for the next machine: Windows PowerShell 5.1; `*>` writes UTF-16; Set-Content -Encoding utf8 corrupts non-ASCII read without `-Encoding UTF8` (I corrupted and repaired one file); `npm ci` into a worktree that has a half-written node_modules fails with ENOTEMPTY (remove node_modules first); `ArtCodingStudio.test.tsx` needs `--testTimeout=60000` on slow disks.