# GAM EDU — QG-02 Visual Review Index

**Branch:** `feat/contextual-quick-guides-refinement`  
**Captured:** 18 December 2026 (Authenticated Chromium against isolated local Firebase Auth + Firestore emulators, synthetic data only: `syn-school-qg01`, `Synthetic QG Academy`, `Kwesi Director`)  
**Downloadable Package:** `docs/evidence/qg02-visual-review/QG02_VISUAL_REVIEW_PACKAGE.zip` (also uploaded as a GitHub Actions CI artifact `academics-app-emulator-e2e-evidence` on every CI run)

---

## Screenshot Inventory (23 Verified Captures)

| Module / Scenario | Viewport | State | File in ZIP / CI Artifact |
|---|---|---|---|
| **Teacher Observation & Appraisal** | 1366×800 | Collapsed (default) | `teacher-appraisal-1366-collapsed.png` |
| **Teacher Observation & Appraisal** | 1366×800 | Expanded (`permissions-and-confidentiality`) | `teacher-appraisal-1366-expanded.png` |
| **Teacher Observation & Appraisal** | 390×844 | Mobile bottom sheet | `teacher-appraisal-390-mobile.png` |
| **Smart School Bell** | 1366×800 | Collapsed (default) | `smart-bell-1366-collapsed.png` |
| **Smart School Bell** | 1366×800 | Expanded (`temporary-bell-override`) | `smart-bell-1366-expanded.png` |
| **Smart School Bell** | 390×844 | Mobile bottom sheet | `smart-bell-390-mobile.png` |
| **Gradebook** | 1366×800 | Collapsed (default) | `gradebook-1366-collapsed.png` |
| **Gradebook** | 1366×800 | Expanded (`academic-period-lock`) | `gradebook-1366-expanded.png` |
| **Gradebook** | 390×844 | Mobile bottom sheet | `gradebook-390-mobile.png` |
| **Gradebook** | 1366×800 | Inline Info-Icon deep-link (`Term` lock icon) | `gradebook-info-icon-deep-link.png` |
| **Gradebook** | 768×1024 | Tablet side panel | `gradebook-expanded-tablet-768.png` |
| **Gradebook** | 360×780 | Small mobile bottom sheet (zero overflow) | `gradebook-expanded-small-mobile-360.png` |
| **Gradebook** | 1366×800 | Dark mode (visual defect caught & fixed in `QuickGuideDrawer.tsx`) | `gradebook-expanded-dark-mode.png` |
| **Master Sheet** | 1366×800 | Collapsed (default) | `master-sheet-1366-collapsed.png` |
| **Master Sheet** | 1366×800 | Expanded (`provisional-ranking`) | `master-sheet-1366-expanded.png` |
| **Master Sheet** | 1366×800 | Live search (`Recompile Snapshot`) | `master-sheet-search-results.png` |
| **Master Sheet** | 390×844 | Mobile bottom sheet | `master-sheet-390-mobile.png` |
| **Report Card Manager** | 1366×800 | Collapsed (default) | `report-card-manager-1366-collapsed.png` |
| **Report Card Manager** | 1366×800 | Expanded (`update-and-resign`) | `report-card-manager-1366-expanded.png` |
| **Report Card Manager** | 390×844 | Mobile bottom sheet | `report-card-manager-390-mobile.png` |
| **Bulk Billing** | 1366×800 | Collapsed (default) | `bulk-billing-1366-collapsed.png` |
| **Bulk Billing** | 1366×800 | Expanded (`rate-not-configured`) | `bulk-billing-1366-expanded.png` |
| **Bulk Billing** | 390×844 | Mobile bottom sheet | `bulk-billing-390-mobile.png` |

---

## Visual Inspection Findings Applied in QG-02

1. **Dark-Mode Surface Contrast Fix (`QuickGuideDrawer.tsx`):** Visual inspection of `gradebook-expanded-dark-mode.png` revealed that `bg-background` remained light under `html.dark` while `text-foreground` turned light, hiding the drawer header title. Fixed with explicit `bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100` surfaces and borders.
2. **Header Button Anti-Wrap & Print Hiding (`QuickGuideButton.tsx`, `QuickGuideInfoButton.tsx`, `accounts/page.tsx`):** Added `whitespace-nowrap print:hidden` and removed awkward `ml-2` wrap indentation on Accounts hero header.
3. **Search & Role Scope Clarity (`QuickGuideDrawer.tsx`):** Added `Expand all` / `Collapse all` toggle, category topic counts, full role badge (`Role: Teacher · HoD`), strict role guard on `allowedActiveTopicId`, and `44px` mobile touch targets.
4. **Focus Restoration Hardening (`QuickGuideProvider.tsx`):** Prevented `openGuide` from overwriting `lastTriggerRef` when focus is already inside `#gam-edu-quick-guide-drawer`.
