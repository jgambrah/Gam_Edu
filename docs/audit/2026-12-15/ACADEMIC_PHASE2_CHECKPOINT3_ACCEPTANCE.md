# Academic Integrity Phase II: Checkpoint 3 Independent Acceptance Audit

Auditor: Claude (independent auditor and corrective assurance engineer). Synthetic data only. No production, Vercel, Firebase deployment, live data or Student Enrichment was touched. Gemini's branch was not modified.

## 1. Exact-SHA identity and scope

| Item | Result |
|---|---|
| Candidate | `feat/academic-integrity-phase-2` @ `1637e096c811fb9b47dba79aa968873740882d4b` |
| Parent | `da553de3ae9169dffde0741a9b81419a7784233e` (verified; single commit ahead) |
| Changed files | 38 against baseline `3cefe0cb`; the 35-file figure is against `da553de3` excluding the three evidence samples. No `package.json` or lockfile change. |
| Scope | Academic libs, rules (root and mirror), Functions source and compiled `lib`, 10 app files, 3 spec docs, 3 evidence files. Within the authorised academic scope. |
| Audit-file tampering | Gemini **modified my CP1 audit test file** inside its branch (converted `it.fails` to `it`, rewrote the negative control). My originals are preserved on the audit branch and were the ones run. |

## 2. Verdict

**NOT ACCEPTED (Checkpoint 3).** Real progress, but one High defect remains (ACAD-19, snapshot invalidation does not work with production identifiers) and several mandatory criteria are unmet. Zero unresolved High is an acceptance standard, so the aggregate cannot pass.

## 3. Independent test evidence

| Run | Command / scope | Result |
|---|---|---|
| Clean exact-SHA full regression | `npx vitest run` in a clean checkout of `1637e096` | 171 files, **4,644 tests passed, 0 failed**. **Process exit code 1** with no failing test and no worker-timeout text captured in the log. I do not call this green. Same exit-1 behaviour was reproduced earlier on an unmodified baseline, so Gemini's reported discrepancy is environmental, but it is unexplained and CI must decide. |
| My earlier suites vs candidate | CP2 + CP1 + oracle overlaid on the candidate | 118 tests: 86 pass, 32 changed. The 32 are the expected flips of `it.fails` that Gemini's fixes turned red, plus characterisations whose state changed (list below). |
| New CP3 behavioural suite | `audit-academic-p2-cp3.test.ts`, overlay on candidate | **41 tests, 41 pass** (29 acceptance/characterisation, 12 `it.fails` proofs of open defects). |
| TypeScript ratchet | `node scripts/audit/tsc-report.mjs --ratchet` | **FAILED**: 407 errors > baseline 351. The audit branch (without Gemini's code) gives 413, my recorded baseline was 406. So the candidate is not the cause of the ratchet being red, but the mandatory gate is not green and must not be called green. |
| Functions build | `tsc -p functions` | exit 0. Rebuilt `academic-rollover.js` and `term-management.js` are byte-identical (modulo EOL) to the committed `functions/lib`. |
| Rules emulator (`tests/rules/academic-integrity.rules.test.ts`) | Not run: Java is not installed and no JDK may be downloaded | **UNVERIFIED**. Owner must dispatch the CI workflows. |
| Next.js production build, browser checks | Not run | **UNVERIFIED / deferred to Checkpoint 4**. No authenticated session. |

CP2/CP1 tests that flipped because the defect was fixed (kept as permanent evidence on the audit branch, now to be read as positive assertions): archive failure aborts unlock; unlock audit records archived count; rules protect the archive collection; resolver and snapshot builder are called by production files; amend uses a transaction and immutable revision docs; Manual Entry, Feedback and Assignment grader use the validator; incomplete pupils are provisional and do not displace complete ones; Master Sheet and Report Card Manager share the ranking helper; negative exam and `maxScore` 0 are flagged; the frozen copy survives unlock.

## 4. Reconciled register ACAD-01 to ACAD-18 (plus new)

| ID | Title | CP3 status | Basis |
|---|---|---|---|
| 01, 02 | Doayin corrections | CLOSED earlier | unchanged; oracle still passes (21,253 comparisons) |
| 03 | Historical configuration (High) | **PARTIAL** | persisted at close; Master Sheet consumes; Report Card Manager does not; provenance from live settings (ACAD-20); fabricated default (ACAD-21) |
| 04, 06, 07 | Manual-entry rounding, Subject Zoom grades, relinker scope (Gemini ids) | UNVERIFIED in browser; static greps pass | code-level only; not independently re-run end to end |
| 05 | Duplicate legacy scorer | UNVERIFIED | not re-verified at CP3 |
| 08 | Invalid marks | **PARTIAL** | validator on all six client paths; rules boundary shallow, no `score <= maxScore`, no school/bonus/exemption check |
| 09 | Published-card revisions | **PARTIAL** | transaction + immutable revisions; no behavioural concurrency test; stamps live config version only |
| 10 | Snapshot freshness | **PARTIAL** | tied to ACAD-18; writer stamping of `lastMarkWriteAt` exists only in `functions/src/academic-summary.ts` |
| 11 | Ranking basis | **PARTIAL** | shared ranking; defaults differ between Report Card Manager and Master Sheet |
| 12 | No CI gate | OPEN | CI not yet run on exact SHA |
| 13 | Unlock deletes frozen cards (High) | **PARTIAL** | archive works, idempotent with key; no app retrieval path; no concurrency lease |
| 14 | CSV/PDF | **PARTIAL** | see section 9 |
| 15 | Incomplete ranking | **PARTIAL** | provenance of defaults inconsistent (ACAD-21) |
| **16** | Archive failure permits loss (High) | **FIXED, verified behaviourally** | fault injection: archive write failure and query failure both abort before metadata/audit; partial failure fails closed; same-key retry idempotent. Pending CI emulator. |
| **17** | Close deletes all snapshots | **PARTIAL** | over-breadth fixed, but see ACAD-19: with real ids nothing is deleted |
| **18** | Dependencies dead in production | **PARTIAL** | version/revision/hash/ranking/absence/aggregation/roster-basis now supplied; roster and subject **signatures** still not |
| **19 NEW (High)** | Snapshot invalidation never matches production ids | OPEN | snapshot ids come from `buildAcademicSnapshotDocId` (year like `2026/2027`, no `termId` field); unlock/close match finds none. Archived snapshots ignore mark writes, so a corrected and re-closed term can show pre-correction figures. Six `it.fails` proofs. |
| **20 NEW (Medium)** | Provenance from live settings; re-close rewrites root config | OPEN | cards issued 50/50 get a revision recording 30/70 when settings changed; re-close with 40/60 changes the root the Master Sheet reads |
| **21 NEW (Medium)** | Fabricated `average` ranking default; inconsistent defaults | OPEN | closed periods stamped `average` regardless of prior behaviour; Report Card Manager `average` vs Master Sheet `total_then_average` |

## 5. H1-H10 / C1-C5 / R1-R4 matrix

| Item | Status | Note |
|---|---|---|
| H1 canonical period identity | PARTIAL | config id `{school}__{termId}` good; snapshots still not keyed by term id (ACAD-19) |
| H2 same doc per period | MET (close path) | |
| H3 draft not authoritative | MET in rules (locked cannot be updated by school clients) | |
| H4 immutable revisions | MET in code and rules (emulator unverified) | root doc remains Admin-SDK mutable and is overwritten on re-close (ACAD-20) |
| H5 historical policies reproducible | PARTIAL | end-of-term only; mid-term and mock still use live weights; ranking default fabricated |
| H6 persistence at close | MET | |
| H7 provenance on cards | PARTIAL | present but can be false (ACAD-20) |
| H8 archived snapshots immutable to clients | MET in rules (emulator unverified) | |
| H9 every reporting path consumes config | **NOT MET** | Master Sheet only |
| H10 no false "verified official" labels | NOT RE-VERIFIED in the browser | warning banner code present |
| C1-C5 (CSV/PDF contract) | PARTIAL | section 9 |
| R1-R4 (ranking contract) | PARTIAL | shared engine met; defaults inconsistent |

## 6. Production integration matrix

| Mechanism | Wired in production | Evidence |
|---|---|---|
| `resolveAcademicPeriodConfig` | Master Sheet only | grep of non-test source |
| `rankAcademicStandings` | Master Sheet; Report Card Manager (single and batch) | grep |
| `validateAssessmentInput` | Manual Entry (4 sites), Feedback, Assignment grader, Quiz submit, Offline sync, Migration | grep |
| Rules `isValidAssessmentPayload` | assessment create/update paths | rules diff; root and mirror byte-identical |
| `buildPublishedReportCardRevision` | Report Card Manager amend and republish (transactions) | code read |
| `listPreservedTermReportCardArchives` | **Nowhere** (Functions source only) | grep |
| `term_report_cards_archive` | Functions + rules only | grep |
| `targetRosterSignature`/`targetSubjectSignature` | **Not passed** by the page | page.tsx lines ~1160-1180 |
| Mark-write stamping `lastMarkWriteAt`/`markVersion` | Server function `academic-summary.ts`; no client writer | grep |

## 7. Historical-preservation evidence

Run against the real `requestTermUnlock` and `executeAcademicClose` with an in-memory Firestore with fault injection (suite groups U, V, C). Verified: archive keeps figures, fingerprint and signature of the original card; original frozen card is kept; other terms and other schools untouched; full close-unlock-correct-close cycle leaves the original 78 retrievable in the archive and the live card showing 83. Not verified: that an authorised user can retrieve archives in the app (no route exists). Characterised: no mutual exclusion between concurrent unlocks (4 archives for 2 cards with different keys, no loss); the unlock audit entry embeds all archive ids (about 12-16k cards before the 1 MiB limit, measured by test bounds); retry without an idempotency key duplicates archives.

## 8. Ranking and mathematics

The 21,253-comparison exact-rational oracle still passes on the candidate except for the three C10/C11 cases that flipped because Gemini corrected them. Shared ranking is real; provisional vs official labelling is correct in the engine; Report Card Manager and Master Sheet can still disagree for a school with no configured policy (ACAD-21). Subject Zoom, mid-term and legacy-component accuracy is covered only by static greps and the earlier tests; **not browser-verified**.

## 9. Security and tenant isolation

Rules diff reviewed: archive is read-only for school role managers and super admin, writes denied; period-config root cannot be updated once `historical_locked`; revisions immutable; report-card revisions require a reason; generic wildcard excludes the new immutable collections. Root and mirror `firestore.rules` are byte-identical. Concern: `isValidAssessmentPayload` is weak (see ACAD-08). `academicPeriodConfigs` read allows `get` when `resource == null` for any signed-in user (existence probe, low). **No emulator run**; every rules claim above is code-read only until CI.

## 10. PDF and CSV findings

`sample-1` and `sample-2` are produced by `buildMasterSheetCsv`, which the Master Sheet page does call; they show zero as `0`, blank for exempt/missing, `Provisional #1 (Incomplete)` and `(Unverified)` headers: acceptable. Both samples have identical figures, so they prove header labelling only. `sample-3` is a standalone one-page jsPDF file (Producer jsPDF 2.5.2) with a three-column header (Subject, Total, Grade) over rows that carry four numeric cells and free-text notes. It was **not generated by the production report-card PDF path** (`report-card-pdf.tsx` / `report-card-manager.tsx`), no generator is referenced, and there is no pagination or legibility evidence. It is not accepted as proof.

## 11. Remaining Checkpoint 4 requirements

1. Fix ACAD-19 and add a behavioural test with real snapshot ids. 2. Fix ACAD-20, ACAD-21. 3. Supply roster and subject signatures (ACAD-18). 4. Make Report Card Manager and My Grades consume the period config (H9). 5. Add an authorised archive retrieval workflow. 6. Strengthen rules (`score <= maxScore` unless bonus, school identity) and run the emulator suite. 7. Generate PDF evidence from the production export path with multi-page cases. 8. Authenticated desktop/tablet/mobile browser checks. 9. CI green on the exact SHA: foundation verification, rules tests, TypeScript ratchet (currently 407 > 351), plus an explanation of the non-zero vitest exit. 10. Do not edit audit test files in the candidate branch.

## 12. Workstream verdicts

| Workstream | Verdict |
|---|---|
| Archive/unlock lifecycle (ACAD-13, 16) | ACCEPTED for failure handling; NOT ACCEPTED overall (no retrieval, no lease) |
| Snapshot lifecycle (ACAD-10, 17, 18, 19) | **NOT ACCEPTED** |
| Historical configuration (ACAD-03, 20, 21) | **NOT ACCEPTED** |
| Revisions (ACAD-09) | PARTIAL; not accepted until concurrency and config stamping proved |
| Validator (ACAD-08) | PARTIAL; client paths wired, rules boundary shallow |
| Ranking (ACAD-11, 15) | PARTIAL |
| Calculation and rounding | no regression found by oracle; remaining items unverified in-browser |
| CSV/PDF (ACAD-14) | PARTIAL; PDF evidence rejected |
| Security/tenant | UNVERIFIED pending emulator |
| Regression | Tests green; process exit 1 unexplained; ratchet red |

## 13. Corrective handover to Gemini

1. Snapshot match: stamp `termId` on every snapshot write, and match on `schoolId` plus normalised year and term. Prove it with a test that uses `buildAcademicSnapshotDocId` ids, not hand-made `termId` fixtures. Delete archived snapshots of the unlocked term on unlock.
2. Build the period configuration from the cards actually frozen and from the prior locked revision. Never overwrite a `historical_locked` root. Record an unconfigured ranking policy as unspecified, not `average`. Use one shared resolver for the default in both pages.
3. Pass `targetRosterSignature` and `targetSubjectSignature` to `isAcademicSnapshotUsable`.
4. Wire period config and archive retrieval into Report Card Manager and an authorised view.
5. Add `score <= maxScore` and school identity checks to the rules (bonus only with an explicit flag).
6. Do not modify files under `src/lib/__tests__/audit-*.test.ts`; ask for a joint review instead.
7. Regenerate PDF evidence from the production export path.
8. Bring the TypeScript ratchet and vitest exit code to green, with explanation.

Evidence: `src/lib/__tests__/audit-academic-p2-cp3.test.ts` (overlay on the candidate; not runnable against the pre-CP3 base).
