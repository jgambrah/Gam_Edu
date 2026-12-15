# GAM EDU Classroom Observation — Ghana National Teachers' Standards (NTS) Alignment & Coordinated Deployment Plan

> **Important Note on Weights & Indicators:** The National Teachers' Standards for Ghana (*Guidelines*, National Teaching Council, pp. 12–15) do **not** prescribe numerical weights. The percentage weights and classroom indicator wording in GAM EDU's default rubrics are **school-editable proposals** aligned to the official NTS sub-standards below.

## 1. Verified Alignment Matrix — GAM EDU 10-Domain Rubric vs. Ghana NTS (NTC Guidelines, pp. 12–15)

| GAM EDU Observation Domain | Proposed Weight | Verified Ghana NTS Citations | Differentiated Level Focus |
|---|---:|---|---|
| **Lesson preparation** | 10% | **NTS 3a; 2b–2c** | Early Years: play stations & stories; Primary/JHS/SHS: NaCCA/WASSCE indicators & sequencing |
| **Subject knowledge and accuracy** | 15% | **NTS 2b–2c; 3i; 3m** *(+ **2d** for Early Years & Primary)* | Early Years/Primary: foundational literacy, numeracy & Ghanaian-language bridging (**NTS 2d**); JHS/SHS: disciplinary accuracy |
| **Teaching methodology** | 15% | **NTS 3e; 3g; 3i** | Early Years: play-based/child-centred pedagogy; Primary: modelling; JHS/SHS: inquiry & seminar methods |
| **Learner engagement** | 15% | **NTS 3e; 3f; 3h** | Active hands-on participation, equitable calling, independent ownership |
| **Classroom management** | 10% | **NTS 3c; 3d** | Safe, nurturing routines (Early Years); respectful adolescent culture (JHS/SHS) |
| **Critical thinking, creativity & problem-solving** | 10% | **NTS 3e; 3h** | Open-ended questioning, thinking time, creativity, pattern recognition, constructive use of mistakes |
| **Assessment for learning** | 10% | **NTS 3k; 3l; 3m** | Early Years: observational play checks; Primary/JHS/SHS: diagnostic questioning & formative feedback |
| **Inclusive education & differentiation** | 5% | **NTS 2e–2f; 3f; 3g** | Developmental differentiation, SEN/gender equity, accessible explanations |
| **Teaching resources & appropriate ICT** | 5% | **NTS 3j** | Concrete TLMs/manipulatives; **non-penalisation rule** when ICT is unavailable/unnecessary (`Not Applicable`) |
| **Professional conduct** | 5% | **NTS 1d; 1f** | Ethical conduct, child safeguarding, respectful communication & fairness |
| **Total** | **100%** | Covers all 3 NTS pillars (Values, Knowledge, Practice) | Historical released observations preserve their original rubric snapshot |

---

## 2. Role & Assignment-Based Access Policy (TOBS-17)

| Role | Authorised Scope |
|---|---|
| **Director / Authorised Administrator** | School-wide oversight (all observations, rubrics, lesson plan reviews, and independent reviewer designation). |
| **Principal / Head of School / Head Teacher** | School-wide academic supervision **only when explicitly authorised** (`academicSupervisionAuthorized: true` or `supervisionScope: 'school'`); otherwise limited to assigned teachers/departments. |
| **Deputy Head / Vice Principal / Academic Coordinator** | Assigned academic supervisory scope (`assignedTeacherIds` / `assignedDepartments`), or school-wide only if explicitly authorised by Director. |
| **Head of Department** | Assigned department and assigned teachers **only** — cannot view unrelated teachers' observations or other observers' unreleased drafts. |
| **Assigned Observer** | Own assigned observations **only**. |
| **Teacher** | Own lesson plans, own **released** observations (never drafts), own appraisals, and self-reflection. Cannot review/approve own lesson plan. |
| **Other Staff (Accountant, Librarian, etc.)** | Own HR appraisals **only** — zero access to classroom observations. |
| **Parents, Students & Cross-School Users** | Strictly **denied** all access. |

---

## 3. Coordinated Deployment & Rollback Plan

1. **Zero Indexes & Zero Migrations Required:** Server queries use single-field `schoolId` or `schoolId + teacherId` equality; legacy records render cleanly as `legacy` without migration.
2. **Release Order (Manual Owner Approval Required):**
   - Promote verified Vercel build → wait for clients to refresh → deploy `firestore.rules` (both `firestore.rules` and `src/firestore.rules` verified byte-identical).
   - Urgent security rules (`performanceReviews` & `lesson-plans`) remain safely deployable independently of the new UI.
3. **Rollback:** Promote previous Vercel build; redeploy previous `firestore.rules` only if rolling back the app as well (never roll back rules while keeping the new app).
