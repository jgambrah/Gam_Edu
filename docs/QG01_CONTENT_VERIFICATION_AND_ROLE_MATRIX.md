# GAM EDU — QG-01 Content Verification, Role-Permission Matrix & Discrepancies

**Baseline:** `origin/fixed-version` (`6ab238cc5a32894f69e099e50466ffad1258bf71`)  
**Branch:** `feat/contextual-quick-guides`  
**Verified Date:** 18 December 2026

---

## 1. Guide Content Inventory (6 Priority Modules, 61 Topics)

| Module ID | Title | Route | Topics | Direct Info-Icon Deep-Links Wired |
|---|---|---|---|---|
| `teacher-appraisal` | Teacher Observation & Appraisal | `/dashboard/academics/observations` (+ `/dashboard/staff/performance`) | 12 | `understanding-scoring-and-coverage` (Assessed coverage) |
| `smart-bell` | Smart School Bell | `/dashboard/admin/smart-bell` | 9 | `temporary-bell-override` (Temporary Calendar Overrides) |
| `gradebook` | Gradebook | `/dashboard/academics/gradebook/manual-entry` | 8 | `academic-period-lock` (Term / Academic Period Lock) |
| `master-sheet` | Master Sheet | `/dashboard/reports/academics` | 11 | `recompile-snapshot` (Recompile Snapshot), `provisional-ranking` (Position / Provisional Ranking) |
| `report-card-manager` | Report Card Manager | `/dashboard/report-cards` | 11 | `update-and-resign` (Update & Re-Sign) |
| `bulk-billing` | Bulk Billing | `/dashboard/accounts` | 10 | `rate-not-configured` (Duplicates / Review — Rate Not Configured) |

---

## 2. Role-Permission Filtering Matrix

| Module | Teacher | HoD (Teacher + HoD designation) | Accountant | Administrator / Director |
|---|---|---|---|---|
| **Teacher Observation & Appraisal** | Overview, Self-Reflection, Scoring/Coverage, Acknowledgement/Progress, Appraisals overview, Printing, Confidentiality rules, Troubleshooting (hides Rubric Settings, Scheduling/Conducting, Confidential Drafts/Release, Follow-Up/Closing) | All Teacher topics + Scheduling/Conducting, Confidential Drafts/Release, Improvement Actions/Follow-Up (hides Rubric Settings — 403 on server) | Module restricted on page | Full guide including Rubric Settings & Supervision Settings |
| **Smart School Bell** | Module restricted on page | Module restricted on page | Module restricted on page | Full guide (9/9 topics) |
| **Gradebook** | Full active-term guide (explains active-term lock, closed-term lock, and delete restriction accurately) | Full active-term guide | Module not in Accountant nav | Full guide (including historical period switching & batch deletion) |
| **Master Sheet** | All 11 topics (notes class-teacher scope vs admin Entire School & snapshot saving) | All 11 topics | Module restricted on page | Full guide (all classes, Entire School, snapshot persistence, archived term unlock) |
| **Report Card Manager** | 8/11 topics — **hides** `publishing-reports`, `update-and-resign`, `version-history` | 8/11 topics — **hides** admin-only publish/amend/version topics | Module restricted on page | All 11 topics (including Bulk Publish, Update & Re-Sign, Version History) |
| **Bulk Billing** | Module restricted on page | Module restricted on page | All 10 topics (explicitly notes Approver-only Fee Schedule approval & custom charges; **omits Batch Reversal**) | All 10 topics (**omits Batch Reversal**) |

---

## 3. Content Verification Matrix (Topics Mapped to Live Source Code)

| Module | Topic ID(s) | Verified Source File(s) & Lines | Verified Controls / Behaviour |
|---|---|---|---|
| **Teacher Observation & Appraisal** | `configuring-rubrics`, `scheduling-and-conducting`, `self-reflection-teacher`, `understanding-scoring-and-coverage`, `confidential-drafts-and-releasing`, `improvement-actions-and-followup`, `teacher-acknowledgement-and-progress`, `printing-and-reporting-observations` | `src/app/dashboard/academics/observations/page.tsx:52-76, 779-812, 870-1704`; `src/lib/observations/rubrics.ts:731,749`; `src/lib/observations/report-html.ts:55-334` | `Formal Observation`, `Quick Walkthrough`, `Log Self-Reflection`, `Save Scheduled`, `Save Confidential Draft`, `Release Feedback to Teacher`, `Continue Draft`, `Save Action Progress Only`, `Acknowledge & Save Reflection`, `Controlled Audit-Logged Rating Correction`, `Save Versioned Rubric`, `Print / PDF` |
| **Teacher Observation & Appraisal** | `permissions-and-confidentiality`, `troubleshooting-observations` | `src/lib/observations/server.ts:94-270`; `src/app/api/observations/route.ts:50-166`; `src/app/api/observations/[id]/route.ts:122-570`; `docs/audit/2026-12-18/CX02_CONFIDENTIALITY_CORRECTION_REPORT.md` | CX-02 server-only `observationSupervisionAssignments`, HoD denied other observers' drafts/scheduled visits, Teachers see only own released observations or own self-reflections |
| **Teacher Observation & Appraisal** | `appraisals-and-amendments` | `src/app/dashboard/staff/performance/page.tsx:415-432, 631-673, 829`; `src/app/api/staff/performance/amend`; `src/app/api/staff/performance/acknowledge` | `Log Evaluation Review`, frozen `Classroom Observation Evidence (Read-Only)`, `Submit Staff Appraisal`, `Amend Appraisal`, `Print Appraisal`, version-locked `Acknowledge Receipt` |
| **Smart School Bell** | `required-equipment-and-connections`, `windows-controller-installation`, `controller-pairing`, `offline-behaviour-and-restarting` | `src/app/dashboard/admin/smart-bell/page.tsx:93, 445-487, 1273-1420`; `public/downloads/GAM_EDU_SmartSchoolBell_Windows_Controller.zip`; `tools/smart-bell-controller/controller.mjs`; `docs/SMART_SCHOOL_BELL_INSTALLATION_GUIDE.md` | Real downloadable v1.1.0 ZIP (`Download Windows Controller (.zip)`), Node.js 18+ LTS prerequisite, `setup.bat`, `Generate Secure Pairing Bundle`, `Download pairing-config.json`, `Set Primary`, `Revoke`, 14-day offline lease, Desktop shortcut `"GAM EDU Smart Bell Controls"` (`127.0.0.1:47821`) |
| **Smart School Bell** | `creating-schedules-and-templates`, `temporary-bell-override`, `manual-ring-test-and-emergency-controls`, `troubleshooting-smart-bell`, `permissions-smart-bell` | `src/app/dashboard/admin/smart-bell/page.tsx:592-1210`; `src/lib/smart-bell/engine.ts:131-307, 451-515` | `Automatic Bells ON/OFF`, `Control Station View`, `Add from Template`, `Save All Schedule Changes`, `Temporary Calendar Overrides`, `Add Override`, `Test Sound`, `Ring Now`, `Stop Sound`, `Pause Schedule`, `Skip Next Bell`, `Mute 30m` |
| **Gradebook** | All 8 topics (`getting-started-gradebook` .. `permissions-gradebook`) | `src/app/dashboard/academics/gradebook/page.tsx:1-8`; `src/app/dashboard/academics/gradebook/manual-entry/page.tsx:314-472, 960-1533, 2340-4501`; `src/lib/assessment-validation.ts:76-121` | `End of Term (SBA)`, `Mid-Term`, `Mock Exams`, `Single Assessment`, `Configure Proportions`, `Max Scores`, `Add Test Column`, `Auto-Fill Remarks`, `Save All Matrix Scores`, `Reload marks`, `Edit Batch`, `Delete`, `termLocked` (`"This term is closed — marks are locked for teachers."`) |
| **Master Sheet** | All 11 topics (`getting-started-master-sheet` .. `permissions-master-sheet`) | `src/app/dashboard/reports/academics/page.tsx:306-341, 502-569, 1350-1919, 2171-3356`; `src/lib/academic-ranking.ts:35-227`; `src/lib/academic-csv-export.ts` | `Filter Selection`, `Generate Analytics`, `Overview Dashboard`, `Master List`, `Refresh`, `Recompile Snapshot`, `Print Record`, `Export Excel / CSV`, `Provisional #N (Incomplete)`, `Official Locked Config`, `Request Term Correction / Re-Sync` |
| **Report Card Manager** | All 11 topics (`getting-started-report-cards` .. `permissions-report-cards`) | `src/app/dashboard/report-cards/page.tsx:24-55`; `src/app/dashboard/report-cards/report-card-manager.tsx:362-437, 1642-2893`; `src/app/dashboard/report-cards/signing/page.tsx:27-183`; `src/app/dashboard/admin/school-profile/page.tsx:761-830` | `Compile All Drafts`, `Class Status Summary`, `Save Draft`, `Published (Locked)`, `Sign & Publish`, `Bulk Publish Drafts`, `Update & Re-Sign`, `Version History`, `Download PDF`, `Download Combined PDF`, `Close Term (Academics)`, `Authorize & Sign` |
| **Bulk Billing** | All 10 topics (`getting-started-bulk-billing` .. `permissions-bulk-billing`) | `src/app/dashboard/accounts/page.tsx:3801-3802, 4548-4554, 5466-6657`; `src/components/dashboard/finance/BulkBillStudentsDialog.tsx:60-727`; `src/components/dashboard/finance/BulkTermBillDialog.tsx:178-287`; `src/lib/bulk-billing-preview.ts:231-622`; `src/lib/billing-post-service.ts:45-47`; `src/lib/term-bill.ts:134-244` | `Bulk Bill Students`, `1. Period`..`4. Authoritative Preview`, `Generate Authoritative Preview`, `Confirm & Post Charges`, `Rate Not Configured` (`needs_review`), `duplicate_conflict`, `Print / Download Term Bills (Bulk)`, `Brought Forward` / `Term Charges` / `Net Payable` |

---

## 4. Documented Operational Limitations & Discrepancies Discovered (Not Silently Altered)

Per QG-01 Section 9, the following existing application discrepancies were discovered during source inspection and recorded here **without silently modifying application logic**:

1. **Smart School Bell — Unimplemented Features:**
   - **Pathway B (Dedicated Android Device)** is `"Architectural Provision"` only (no Android app exists).
   - **Pathway C (Physical Electric Siren)** is `"Future Hardware Adapter"` only (no relay driver exists).
   - **Custom Prerecorded Announcements Upload:** UI text mentions `"Reusable Prerecorded Announcements (max 2 MB, 30s)"`, but there is no upload UI, upload API, or controller audio download logic; only the 8 built-in synthesized sounds operate end-to-end.
   - **Weekday / Per-Entry Volume Editor:** `DAY_LABELS` is defined in `smart-bell/page.tsx:64` but unused in the Schedule Editor UI.
   - **Override Validation:** Selecting `Use Alternative Schedule` without choosing a schedule still saves an override with an empty `scheduleId`.
   - **Role Mismatch (UI vs API):** UI restricts page to `Director` | `Administrator`, while `requireSchoolAdmin` on the API also allows `Principal`, `Headmaster`, `Head Teacher`, `Owner`.
2. **Teacher Observation & Appraisal:**
   - **Rubric Settings Tab Visibility:** Rendered for all `isManagement` roles (`observations/page.tsx:874`), but `api/observations/rubrics` enforces `canManageRubrics` (so HoDs / un-elevated deputies receive HTTP 403 on Save).
   - **Teacher Direct Tab Click:** Clicking `Conduct Observation` directly (rather than `Log Self-Reflection`) leaves `teacherId` empty because the Teacher dropdown is hidden for non-management.
   - **Lesson Delivery Evidence UI:** Supported in API and print HTML, but no form inputs exist in `observations/page.tsx`.
3. **Gradebook:**
   - **Closed-Term Banner Placement:** `termLocked` renders only inside `Recorded Batches in Ledger` near the bottom of the page rather than at the top of the entry matrix.
   - **Non-Scored Statuses (`absent`/`exempt`/`deferred`/`not_conducted`):** Supported in `assessment-validation.ts`, not exposed in `manual-entry/page.tsx` UI.
   - **Teacher Clearing Saved Marks:** Clearing a previously saved score attempts Firestore `delete`, which fails with `permission-denied` for Teachers (handled by toast `"Cleared Marks Not Removed"`).
4. **Master Sheet:**
   - **Broken Link in Archived Empty State (`reports/academics/page.tsx:2059`):** Links to `/dashboard/report-cards/student-parent-view`, which is a component rather than a page route.
   - **Teacher Class Scope:** Limited to `classes.teacherId === user.uid` (narrower than Report Card Manager's timetable/subject-teacher scope).
5. **Report Card Manager:**
   - **Signature Enforcement Mismatch:** `/dashboard/report-cards/signing` blocks signing without a Headmaster signature image, whereas `ReportCardManager` permits publishing with `headmasterSignatureUrl: null`.
   - **Version History Preview:** `"Inspect / Print Preserved Version"` displays raw JSON in `<pre>` rather than rendering `<ReportCardTemplate>`.
   - **Unused Archived Card Helper:** `fetchArchivedReportCard` in `student-parent-view.tsx` and `my-reports/page.tsx` is defined but not called.
6. **Bulk Billing (Finance Freeze Respected):**
   - **Posting Release Gate:** `POST /api/finance/billing/post` (`mode: 'bulk'`) returns HTTP `503` read-only mode unless `GAM_EDU_ENABLE_BULK_BILLING_POST=true` is enabled by the owner.
   - **Batch Reversal:** Exists in code (`Batch History` tab / `POST /api/finance/billing/reverse`), gated behind `GAM_EDU_ENABLE_BULK_BILLING_POST`; intentionally omitted from Quick Guide instructions while separate acceptance remains outstanding.
   - **Legacy `"Batch Bill Class (General)"` (`BulkBillingForm`):** Calls `/api/finance/billing/post` without a signed `previewToken` (409 rejection); Quick Guide directs schools to use the main `Bulk Bill Students` flow.
   - **Accounts Page `canAccess` vs Backend Guard:** `accounts/page.tsx:4548` checks `Director` / `Accountant` only, excluding `Administrator` from opening `/dashboard/accounts` even though `finance-guard.ts` allows `Administrator`.
   - **Custom Charge Switch Visibility:** Visible to `Accountant` in Step 3 UI, rejected with HTTP 400 on Preview by server (`bulk-billing-preview.ts:325`).
