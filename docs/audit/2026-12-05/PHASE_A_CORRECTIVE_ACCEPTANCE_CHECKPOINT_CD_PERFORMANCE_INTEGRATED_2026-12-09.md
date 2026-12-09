# Phase A Corrective Iteration 2 — Checkpoints C (performance) and D (integrated recommendation)

Auditor: Claude. Date: 2026-12-09. Candidate `b7a496b2d0dbb9bb057c96f08156f20845b4780c`. Companion reports: Checkpoint A (security) and B (educational) in this directory.

## C. Performance (measured vs reported vs unavailable)
Machine: the audit workstation, Chromium 159 / WebKit 27.2 under Playwright, headless, no throttling. Single machine, single day: indicative, not school-network or device evidence.

| Item | Status | Evidence |
|---|---|---|
| Python boot + plain run (fresh worker) | MEASURED | Chromium 2.4-3.1 s, WebKit 2.6-4.1 s per run in probes (`evidence/p2a093-097-candidate-b7a496b2/legit.*.json`); harness REC1: the worker is recycled after every run in both browsers (`nonceSurvivedEveryRun` all false), so every run pays boot |
| NumPy first import | MEASURED | 5.3 s Chromium, 4.1 s WebKit |
| Matplotlib first import + plot | MEASURED | 9.4 s Chromium, 7.7 s WebKit (above a 3 s objective; library-load cost) |
| pygal shim / pygame shim / educational helpers | MEASURED | pygal 8.7 s / 7.1 s; pygame 3.2 s / 2.6 s; helpers 3.2 s |
| Gemini-reported: Python cold 3,676 ms; standby-ready p95 10 ms; back-to-back p95 3,844 ms (objective 3 s) | REPORTED, not re-measured | consistent in order of magnitude with the measurements above |
| Gemini-reported: U3 double-rAF p95 71.5 ms vs 50 ms objective | REPORTED, not re-measured; not compared with single-rAF per instruction | UNVERIFIED |
| WebKit repeated-run memory drift | NOT MEASURED (UNAVAILABLE here: no Web Inspector memory API in this harness) | unavailable, not a failure |
| Standby expiry/cleanup | PARTIAL: recovery after attacks and repeated runs functioned; expiry timing not measured | UNVERIFIED |
| Combined memory (Python + Art Studio + narrated lesson) | NOT MEASURED | UNVERIFIED |
| Bundle cost | NOT MEASURED this round | UNVERIFIED |
| School-network and physical-device performance | UNAVAILABLE (no device/network lab) | UNVERIFIED; owner-run pilot required |

**Recommendation (not an approval):** lifecycle-specific budgets are justified, because one number cannot honestly cover (1) cold boot, (2) standby-ready run, (3) back-to-back run, which currently pays a full worker recycle, and (4) first library import (NumPy/Matplotlib). The owner should approve separate budgets only after repeated-run measurements on at least one low-end physical device and a school-like network. Until then every missed objective stays an open performance finding, not a pass.

## TypeScript / build / CI readiness
- `node scripts/audit/tsc-report.mjs --ratchet`: **OK, 351 <= 351** on the candidate; `tsc --noEmit` reports no errors in files the candidate touched (`art-studio`, `python-runner`, `curriculum-metadata`). The repo still carries 351 pre-existing errors, so TS is not clean, only ratcheted.
- Local tests: 32/32 relevant vitest tests pass (Checkpoint B). Remote CI (five jobs) cannot be queried from this machine (no `gh`): UNVERIFIED.
- **Final CI SHA:** not `b7a496b2`. P2A-093, P2A-085, P2A-102 and P2A-103 require a further Gemini commit, so the five-job workflow (Foundation verification, Physics Workbench E2E, Firestore and Storage rules, Python sandbox E2E across Chromium/Firefox/WebKit, mandatory adversarial verification) must run on the SHA of the next corrective candidate. Cancelled, skipped or inconclusive jobs are not acceptable. The owner dispatches it after coordinator approval.

## D. Integrated recommendation and six verdicts
| Verdict | Result |
|---|---|
| Technical accuracy | CONDITIONAL: grader/engine accurate except 7 genuine false accepts (P1, P6 transfer) and the P5 transfer quadrant claim |
| Educational quality | NOT ACCEPTED (conditional) until D2, 14a, 14c, 14d and MCQ length cues are fixed (Checkpoint B) |
| Curriculum alignment | CONDITIONAL: honest `pending-verification`; dangling registered record refs; no teacher/expert validation |
| Security | CONDITIONAL, not accepted: P2A-097 mitigated (Chromium, WebKit); P2A-093 open via closure-cell tampering (G5); Firefox UNVERIFIED; no new High/Critical |
| Performance | NOT ACCEPTED as unqualified: objectives missed or unmeasured; lifecycle budgets recommended for owner decision |
| Production readiness | NOT READY. No merge into fixed-version, no Vercel promotion, no seeding or publication. Student Enrichment remains Under Construction |

### Outstanding findings
| ID | Sev | Component | Agent | Correction | Acceptance |
|---|---|---|---|---|---|
| P2A-093 | Medium | python-runner meta-path blocker | GEMINI_BUILD | Native/unreachable blocker state; add G5 test | BRG2 PASS in Chromium, WebKit, Firefox with harness v3.1 |
| P2A-097 | (mitigated) | nested realms | CLAUDE verifies | Run Firefox | NW1 PASS in 3 browsers; CI Python job green |
| P2A-101 | Low | top-level await | GEMINI_BUILD | Disclose or restore via safe wrapper | Documented behaviour; test |
| P2A-102 | Medium | P5 transfer text | GEMINI_BUILD | Correct title/prompt or vertex | Test verifies quadrant claim |
| P2A-103 | Medium | transfers P7, P8 | GEMINI_BUILD | Distinct transfer parameters | Automated distinctness check |
| P2A-085 | Medium | P1/P6 transfer grader | GEMINI_BUILD | Reject the 7 genuine false accepts | Fault replay: 0 genuine false accepts |
| P2A-105 | Low | MCQ | GEMINI_BUILD | Option-length balance, limit/shuffle retries | Test: correct option not longest |
| P2A-104 | Low | metadata refs | JOINT_REVIEW | Resolvable verification records | Test on candidate tree |
| P2A-087 | Low | P4 Python correspondence | OWNER_DECISION | Accept as formative or add graded item | Owner decision |
| Perf objectives | – | python/U3 | OWNER_DECISION | Lifecycle budgets after device/network data | Owner-approved budgets with measurements |

Governance observed: no merge into fixed-version, no promotion, no seeding or publication, no Phase B; Pronunciation PR #3 and UniERP untouched; earlier evidence preserved; pushed without force.
