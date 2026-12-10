# Phase A historical defect register reconciliation (P2A-060 to P2A-099)

- **Method:** documentary only. Each finding's latest register row was checked against the existing audit reports and evidence. Light static checks were run on the f347bdb4 tree (grep only, no new tests).
- **Rules followed:**
  - Nothing is closed because time has passed or because unrelated code changed.
  - A finding is "Closed — independently verified" only where a named report or evidence file verified it.
- **Reference SHAs:**
  - 45653336 (Phase A acceptance)
  - 96a185cd (integrated verification)
  - ea7fd2f1 (final acceptance audit)
  - b7a496b2 (Checkpoints A–D)
  - e1e8e1f5 (Iteration 3 A–D)
  - 98869b00 (final closure, v3.2 30/30)
  - f347bdb4 (final evidence closure)
- **Report abbreviations:**
  - PAR = `PHASE3_PHASE_A_ACCEPTANCE_REPORT.md`
  - IVR = `PHASE3_PHASE_A_INTEGRATED_VERIFICATION_REPORT.md`
  - FAA = `PHASE_A_FINAL_ACCEPTANCE_AUDIT_ea7fd2f1_2026-12-08.md`
  - ECF = `PHASE_A_EDUCATIONAL_CONSOLIDATED_FINDINGS_2026-12-09.md`
  - CPA / CPB / CPCD = `PHASE_A_CORRECTIVE_ACCEPTANCE_CHECKPOINT_{A_SECURITY,B_EDUCATIONAL,CD_PERFORMANCE_INTEGRATED}_2026-12-09.md`
  - I3 = `PHASE_A_ITERATION3_ACCEPTANCE_ABCD_e1e8e1f5_2026-12-09.md`
  - FC = `PHASE_A_FINAL_CLOSURE_98869b00_2026-12-10.md`
  - FEC = `PHASE_A_FINAL_EVIDENCE_CLOSURE_f347bdb4_2026-12-10.md`
  - HO = `PHASE_A_CORRECTIVE_HANDOFF_f347bdb4_2026-12-10.md`

## 1. Reconciled register

| ID | Title (short) | Previous register status | **Reconciled disposition** | Supporting reference |
|---|---|---|---|---|
| P2A-060 | Python loading feedback has no consumer | Partially resolved (45653336) | **Closed — independently verified** | PAR §4: loading, retry, failure and recovery verified. The cancel-scope residual was split out as P2A-065 (closed). At f347bdb4, `PythonRuntimeStatusBanner` (subscribes to `onPythonStatus`) is mounted in python-academy, logic-lab and CodingPilotChallengesPanel (static check). |
| P2A-061 | TurboWarp embed permissions/sandbox | Integrated at 96a185cd; fullscreen open (071) | **Closed — independently verified** (Firefox permissions-policy denial not directly measurable) | IVR row P2A-061: hardened and effective in Chromium and WebKit against live turbowarp.org. P2A-071 verification at ea7fd2f1/7bd1184e covers fullscreen and top-navigation blocking in 3 browsers. |
| P2A-062 | Worker memory unbounded | Open | **Developer-corrected; Chromium/WebKit verified; Firefox awaiting CI** | IVR §3: the 256 MiB WebAssembly ceiling was verified. Bridge residuals P2A-074, 093 and 097 were mitigated and verified in v3.2 30/30 (FC, Chromium and WebKit). Firefox coverage arrives with P2A-122 and the final CI (P2A-092). |
| P2A-063 | Roadmap A–E vs approved roadmap | Largely addressed (96a185cd) | **Deferred beyond Phase A** | IVR row P2A-063: the residual is per-extension approval wording for Phases B–D and is owner/coordinator text. It does not affect Phase A acceptance. |
| P2A-064 | 360 px layout overflow | Resolved (96a185cd) | **Closed — independently verified** | IVR; re-verified at f347bdb4 (FEC ui8 S11: scrollWidth 360). |
| P2A-065 | Banner Cancel cancels all runs | Resolved (96a185cd) | **Closed — independently verified** | IVR (run-scoped cancel verified). |
| P2A-066 | Preview "Zero-auth" label; unsourced cultural claims | Partly resolved | **Closed — superseded** | The label is absent at f347bdb4 (static grep: no "Zero-auth"). The cultural-claims part continues as P2A-068. |
| P2A-067 | Kente band predictPrompt −120..+120 | Open | **Closed — independently verified** | ECF: verified at ea7fd2f1 (prompt now "−120 to +110"; simulator confirms). The CSV row was never updated. |
| P2A-068 | Adinkra/Kente cultural claims | Open | **Deferred beyond Phase A** (owner to arrange expert review) | ECF: content inspection at ea7fd2f1 found no Gye Nyame/Nkyinkyim wording, and every named item carries the "original geometric-inspired, not historical" disclaimer. External cultural-expert validation has **not** occurred and is not claimed. |
| P2A-069 | Hexagon "Kente honeycomb" extension | Open | **Closed — independently verified** | ECF: verified at ea7fd2f1 (6-petal flower wording; translation offsets checked). |
| P2A-070 | No curriculum alignment metadata | Open | **Closed — superseded** | Superseded by P2A-075/076 (field present, verified at ea7fd2f1) and by the current P2A-109/121 (HO §2). |
| P2A-071 | TurboWarp fullscreen loss | Verified at ea7fd2f1/7bd1184e | **Closed — independently verified** | Register row (3 browsers for fullscreen and top navigation). |
| P2A-072 | Experiment hints state the exact fix | Open | **Closed — superseded** | Hints became progressive (0fa04f08). Hint 3 disclosure is recorded as assistance and blocks unassisted mastery: FEC ui8 S10 at f347bdb4; D14b accepted (P2A-084/113 closed). |
| P2A-073 | Reading level above tier | Open | **Closed — superseded** by P2A-116 (teacher validation) | FEC D3 9/9: FK estimates are within tier (expert estimate only). Teacher confirmation is tracked in HO §5. |
| P2A-074 | JS-bridge memory bypass | Mitigated (ea7fd2f1) | **Developer-corrected; Chromium/WebKit verified; Firefox awaiting CI** | Register row; v3.2 30/30 (FC). |
| P2A-075 | Alignment matrix over-claims | Verified (ea7fd2f1) | **Closed — superseded** by P2A-121 | The prerequisite-vs-partial re-labelling is in HO §2 C6. |
| P2A-076 | Metadata schema vs runtime | Verified, residual 091 | **Closed — independently verified** | ECF; the residual is tracked under P2A-091 → P2A-109. |
| P2A-077 | P2 "half a stop sign" | Verified closed | **Closed — independently verified** | ECF (ea7fd2f1). |
| P2A-078 | Mastery gating (Debug Tip / Worked Example) | Partially resolved | **Closed — superseded** by P2A-084/113 (both closed) | CPB §4 (084 verified); FEC ui8 S1–S10 (113/114 closed). |
| P2A-079 | P5 quadrant wording | Verified closed | **Closed — independently verified** | ECF (ea7fd2f1). |
| P2A-080 | P8 Net Turn sign | Verified closed | **Closed — independently verified** | ECF (ea7fd2f1). |
| P2A-081 | Assessment evidence validity | Partially resolved | **Closed — superseded** by P2A-085–088 | 085 closed (FC); 088 closed (CPB plus 102/103 closed); 086 → 110 (closed) and 119 (open, HO §1); 087 below. |
| P2A-082 | Primary vocabulary | Open (see 089) | **Closed — superseded** by P2A-089 | — |
| P2A-083 | Content nits / package export | Verified closed | **Closed — independently verified** | ECF (ea7fd2f1); export parity re-verified at f347bdb4 (FEC). |
| P2A-084 | Layer B discloses answers | Open | **Closed — independently verified** | CPB §4 (b7a496b2); FEC ui8/ui9 at f347bdb4: first-attempt feedback is generic on 18/18 items. |
| P2A-085 | Grader false accepts | Open | **Closed — independently verified** | FC: 351-case replay, 0 genuine false accepts; oracle 186/186 at 4de9f378. |
| P2A-086 | MCQ validity (length cue, distractors) | Open | **Closed — superseded** by P2A-110 (closed) and P2A-119 (open blocker) | HO §1. |
| P2A-087 | objectiveAssessmentMap over-claims | Open | **Accepted limitation — owner confirmation required** | CPB: the P4 Pen Up objective is now assessed conceptually. The P4 Python-correspondence objective is formative only, which CPCD routed to OWNER_DECISION. No owner decision is recorded, so this is accepted only if the owner confirms formative labelling. |
| P2A-088 | Transfer validity | Open | **Closed — independently verified** | CPB §4 (P1/P2/P3 verified); P5/P8 via P2A-102/103, closed at 98869b00 (FC). |
| P2A-089 | Primary-facing jargon labels | Open | **Closed — independently verified** | Rendered at f347bdb4 (FEC ui8, HO ui9): learners see "Quick Concept Check" and the plain-language status labels. "Layer B/C" remain only in source comments. |
| P2A-090 | Transfer mode shows main-project text | Open | **Closed — independently verified** | CPB §4 (transfer hides hints per component test); FEC ui8 S6 transfer flow rendered. |
| P2A-091 | Verification-ref validator too permissive | Open | **Closed — superseded** by P2A-109 | CPB §4: bogus refs are rejected (9 tests); dangling records became P2A-104 → P2A-109 (open, HO §2). |
| P2A-092 | No CI run for the exact SHA | Open | **Open — Phase A acceptance blocker** (owner action after the successor) | HO §6. |
| P2A-093 | Import guard bypassable | Open | **Developer-corrected; Chromium/WebKit verified; Firefox awaiting CI** | I3 (G5 closed at e1e8e1f5); FC v3.2 30/30 (BRG2 class). |
| P2A-094 | WebKit memory | Documented limitation | **Accepted limitation — owner confirmation required** (Safari/iOS unverified) | FEC §8b. |
| P2A-095 | Developer isolation harness | Verified 2e904664 | **Closed — independently verified** | Register row. |
| P2A-096 | Forged-message route | Closed (explained) | **Withdrawn** (harness artefact, not an application defect) | Register row. |
| P2A-097 | Nested Worker realms | Open | **Developer-corrected; Chromium/WebKit verified; Firefox awaiting CI** | CPA §1 (mitigated); FC v3.2 NW1 PASS. |
| P2A-098 | Transient boot failure in CI | Open | **Pending evidence reconciliation** | Seen once in 6 runs. The rerun policy is undecided (no retry in the workflow at f347bdb4). Assess in the final CI run: any INCONCLUSIVE still fails the gate. |
| P2A-099 | CRLF on harness/manifest | Open | **Closed — independently verified** | CPA (LF blob hash match); `.gitattributes` eol=lf for all three files is present at f347bdb4 (static check). |

**Totals (40 rows):**

| Disposition | Count |
|---|---|
| Closed — independently verified | 19 |
| Closed — superseded | 10 |
| Developer-corrected, awaiting Firefox verification (CI) | 4 |
| Accepted limitation, owner confirmation required | 2 |
| Deferred beyond Phase A | 2 |
| Open blocker | 1 (P2A-092) |
| Pending evidence reconciliation | 1 (P2A-098) |
| Withdrawn | 1 |

Total: 40.

## 2. Genuinely unresolved Phase A acceptance blockers

None of the historical rows adds a new blocker. The complete blocker list is unchanged from HO:

1. **P2A-119:** four MCQ items (HO §1).
2. **P2A-109 / P2A-121:** curriculum record and alignment corrections C1–C8 (HO §2).
3. **P2A-122 → P2A-092:** Firefox CI configuration F1–F4, then the owner-dispatched 5-job CI on the successor SHA. This also completes Firefox verification of P2A-062, 074, 093 and 097.

**Owner confirmations needed (not blockers unless the owner declines):**
- P2A-087 (formative labelling of the P4 Python correspondence)
- P2A-094 (Safari/iOS memory unverified)
- P2A-123 (Chromium memory growth, conditional acceptance)
- P2A-120 (formally closed by the coordinator; no action)

**No additional testing is recommended.** P2A-098 will be observed in the final CI run, which is already planned.

## 3. Consolidated corrective handoff

`PHASE_A_CORRECTIVE_HANDOFF_f347bdb4_2026-12-10.md` (405004d6) remains complete and unchanged:
- the four MCQ items;
- C1–C8;
- F1–F4;
- the P3 teacher checklist with its explicit unvalidated status;
- dispositions.

The only update is that P2A-120 is formally closed by the coordinator.
