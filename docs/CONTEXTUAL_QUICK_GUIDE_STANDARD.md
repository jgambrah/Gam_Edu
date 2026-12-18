# GAM EDU — Contextual Quick Guide Developer Standard

**Status:** Mandatory for all new and majorly updated GAM EDU dashboard modules  
**Established:** 18 December 2026 (QG-01)  
**Scope:** Core school management, academics, finance, administration, and staff modules

---

## 1. Purpose

Every complex GAM EDU module must ship with a concise, accurate, role-aware **Contextual Quick Guide** so school administrators, teachers, and finance staff can operate the feature independently without recurring support or AI costs.

## 2. Architectural Rules

1. **Zero Recurring Costs & Zero Database Reads:** Guide content MUST be static TypeScript modules under `src/lib/quick-guides/modules/<module-id>.ts`. Never query Firestore, invoke Cloud Functions, or call AI endpoints to render a Quick Guide.
2. **Lazy On-Demand Loading:** Register lightweight metadata in `QUICK_GUIDE_CATALOG` and a dynamic `import()` loader in `QUICK_GUIDE_LOADERS` inside `src/lib/quick-guides/registry.ts`. Never inline large help paragraphs inside page components.
3. **Stable Identifiers:**
   - Use kebab-case `QuickGuideModuleId` values (e.g. `'master-sheet'`, `'bulk-billing'`).
   - Use stable kebab-case `topic.id` values (e.g. `'provisional-ranking'`, `'rate-not-configured'`) so inline `<QuickGuideInfoButton>` triggers, future Help Centre links, and optional future interactive walkthroughs never break.
4. **Core Module Isolation:** `src/lib/quick-guides/` and `src/components/quick-guides/` must NEVER import from Student Enrichment engines (`narrated-lessons`, `coding-club`, `python-runner`, `pseudocode-runner`, `boolean-logic`, `sql-practice`).

## 3. UI Placement & Behaviour Requirements

1. **Header Trigger:** Place `<QuickGuideButton moduleId="..." />` neatly in the page header alongside existing actions.
   - Must be **collapsed by default** (no automatic pop-ups, no compulsory onboarding, no large instructional banners).
2. **Inline Context Triggers:** Place `<QuickGuideInfoButton moduleId="..." topicId="..." label="..." />` selectively beside genuinely complex controls (such as Provisional Ranking, Recompile Snapshot, Update & Re-Sign, Academic Period Lock, Temporary Bell Override, or Rate Not Configured). Avoid visual clutter.
3. **State Preservation:** Opening, searching, expanding, or closing the Quick Guide must NEVER unmount the page, close an open dialog, submit a form, or clear unsaved user inputs.
4. **Responsive & Accessible:**
   - Desktop: right-side panel (`340–380px` wide).
   - Tablet: adaptive collapsible right-side panel.
   - Mobile: expandable bottom sheet with comfortable touch targets.
   - Must support `Escape` to close, focus management, ARIA dialog/accordion semantics, independent scrolling, and dark/light modes.

## 4. Content Authoring Standards

1. **Inspect Code First:** Verify every route, button label, tab name, role check, and operational limitation directly in the application source before writing guide steps. Never describe incomplete or unimplemented features as operational.
2. **Organise by Standard Categories:** Use the canonical `QuickGuideCategoryId` buckets:
   - `getting-started` (Getting Started)
   - `how-to` (How to Perform a Task)
   - `understanding-results` (Understanding the Results)
   - `common-mistakes` (Common Mistakes)
   - `troubleshooting` (Troubleshooting)
   - `faq` (Frequently Asked Questions)
   - `permissions` (Important Permissions and Restrictions)
3. **Plain, Actionable English:** Use short numbered `steps`, exact button labels, practical `example` callouts, helpful `tip` notes, clear `warning` notices, and `expectedResult` statements.
4. **Role-Aware Filtering:** Tag restricted procedures with `allowedRoles` matching GAM EDU's existing `useRole()` permissions. Never expose confidential records, credentials, internal security internals, or administrator-only actions to unauthorised roles, and never create new access privileges in the guide layer.

## 5. Module Completion Checklist (Definition of Done)

Before marking any new or substantially updated GAM EDU module complete:

- [ ] Guide module created in `src/lib/quick-guides/modules/<module-id>.ts` and registered in `src/lib/quick-guides/registry.ts`.
- [ ] `<QuickGuideButton moduleId="..." />` placed cleanly in the module's page header.
- [ ] Relevant complex controls wired with `<QuickGuideInfoButton />`.
- [ ] Every documented button, tab, permission, and limitation verified against live source code.
- [ ] Unit tests (`src/lib/quick-guides/quick-guides.test.ts`) updated to cover the new module ID, deep-link topics, and role filtering.
- [ ] Zero horizontal overflow and zero unsaved-form-state loss verified in desktop, tablet, and mobile viewports.
