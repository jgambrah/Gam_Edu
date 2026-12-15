# GAM EDU Classroom Observation — Ghana National Teachers' Standards (NTS) Alignment & Coordinated Deployment Plan

## 1. Alignment Matrix — Default 10-Domain Rubric vs. Ghana National Teachers' Standards (MoE / NTC, 2017)

| GAM EDU Observation Domain | Weight | Ghana NTS Domain & Sub-Standards | Practical Classroom Look-Fors |
|---|---:|---|---|
| **Lesson preparation** | 10% | **NTS 3 — Professional Practice (3a):** Plans and delivers varied and challenging lessons showing clear grasp of curriculum | Clear objectives, logical sequencing, prepared TLMs, anticipated learner difficulties |
| **Subject knowledge and accuracy** | 15% | **NTS 2 — Professional Knowledge (2b):** Comprehensive knowledge of official school curriculum and subject content | Accurate explanations, correct terminology & examples, misconception correction |
| **Teaching methodology** | 15% | **NTS 3 — Professional Practice (3e–3g):** Employs varied instructional strategies responsive to learner needs | Demonstrations, worked examples, guided/independent practice, adaptive pacing |
| **Learner engagement** | 15% | **NTS 3 — Professional Practice (3c, 3f):** Ensures active, equitable participation of all learners | Active participation, meaningful tasks, opportunities for independent learning |
| **Classroom management** | 10% | **NTS 3 — Professional Practice (3b, 3d):** Creates safe, encouraging, well-managed learning environment | Positive climate, respectful discipline, efficient time & transitions |
| **Critical thinking & problem-solving** | 10% | **NTS 3 — Professional Practice (3g–3h):** Promotes inquiry, reasoning, and higher-order thinking | Open-ended questions, thinking time, explaining reasoning, constructive use of mistakes |
| **Assessment for learning** | 10% | **NTS 3 — Professional Practice (3k–3o):** Integrates formative assessment and constructive feedback | Checks for understanding, misconception diagnosis, timely feedback, lesson adjustment |
| **Inclusive education & differentiation** | 5% | **NTS 1e, 2e, 3f:** Respects diversity, gender equity, and Special Educational Needs (SEN) | Differentiated support, accessible explanations, equitable calling & participation |
| **Teaching resources & appropriate ICT** | 5% | **NTS 3j:** Produces and uses appropriate teaching & learning materials (TLMs) and ICT where beneficial | Effective TLMs; **non-penalisation rule** when ICT is unavailable/unnecessary (`Not Applicable`) |
| **Professional conduct** | 5% | **NTS 1 — Professional Values & Attitudes (1a–1g):** Ethical conduct, care, respect, and reflection | Respectful communication, supportive relationships, fair classroom practice |
| **Total** | **100%** | Covers all 3 pillars of Ghana NTS (Values, Knowledge, Practice) | Customisable per school & age preset (Early Years, Primary, JHS, SHS) |

*(Note: Schools can edit weights and indicators per rubric version; historical released observations retain the exact rubric snapshot used at release.)*

---

## 2. Coordinated Deployment & Rollback Plan

### Required Deployment Order (Zero Downtime)
1. **Verify Existing Production Compatibility First:**
   - All existing `performanceReviews` queries already filter by `schoolId` (`where('schoolId', '==', schoolId)`).
   - All existing `lesson-plans` queries already filter by `schoolId` (and `teacherId` for Teachers).
   - Therefore, deploying the hardened `firestore.rules` is **100% backward-compatible** with the currently running production app.
2. **Option — Independent Urgent Security Release:**
   - Workstream A (`38264f28`) is isolated as its own commit and can be cherry-picked or deployed independently if the owner wants the `performanceReviews` & `lesson-plans` rules hardening live before the full Observation UI.
3. **Standard Full Release Sequence (Manual Owner Approval Required):**
   - Step 1: Merge `feat/integrated-teacher-observation` into `fixed-version` after Claude's independent acceptance.
   - Step 2: Promote the verified Vercel build manually.
   - Step 3: Deploy `firestore.rules` (`firebase deploy --only firestore:rules`) after confirming zero rules-test regressions.
   - *(Zero Cloud Functions deployments and zero destructive database migrations are required.)*

### Rollback Plan
- **Application Rollback:** Promote the previous known-good Vercel deployment (`52dc16c9`) in 1 click.
- **Rules Rollback:** Re-deploy `firestore.rules` from `52dc16c9` if any unexpected client query denial occurs (note: `classroomObservations` and `schoolObservationRubrics` are Admin SDK server-only, so rolling back the app leaves all newly written observation documents untouched and harmless).
