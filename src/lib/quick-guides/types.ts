export type QuickGuideModuleId =
  | 'teacher-appraisal'
  | 'smart-bell'
  | 'gradebook'
  | 'master-sheet'
  | 'report-card-manager'
  | 'bulk-billing';

export type QuickGuideCategoryId =
  | 'getting-started'
  | 'how-to'
  | 'understanding-results'
  | 'common-mistakes'
  | 'troubleshooting'
  | 'faq'
  | 'permissions';

export const QUICK_GUIDE_CATEGORY_ORDER: readonly QuickGuideCategoryId[] = [
  'getting-started',
  'how-to',
  'understanding-results',
  'common-mistakes',
  'troubleshooting',
  'faq',
  'permissions',
] as const;

export const QUICK_GUIDE_CATEGORY_LABELS: Record<QuickGuideCategoryId, string> = {
  'getting-started': 'Getting Started',
  'how-to': 'How to Perform a Task',
  'understanding-results': 'Understanding the Results',
  'common-mistakes': 'Common Mistakes',
  troubleshooting: 'Troubleshooting',
  faq: 'Frequently Asked Questions',
  permissions: 'Important Permissions and Restrictions',
};

/**
 * Optional future-ready step descriptor for interactive walkthroughs.
 * Not rendered in QG-01; retained in the schema so future walkthroughs
 * can bind directly to existing stable topic IDs.
 */
export interface QuickGuideWalkthroughStep {
  selector?: string;
  title: string;
  body: string;
}

export interface QuickGuideTopic {
  /** Stable kebab-case topic identifier (used for direct info-icon deep-links and future Help Centre). */
  id: string;
  category: QuickGuideCategoryId;
  title: string;
  summary?: string;
  /** Short, numbered procedural steps using exact application button names. */
  steps?: string[];
  /** Practical school-based example. */
  example?: string;
  /** Helpful tip for administrators or teachers. */
  tip?: string;
  /** Important caution or operational restriction. */
  warning?: string;
  /** Expected observable outcome after following the steps. */
  expectedResult?: string;
  /** Additional search keywords (not shown as raw text, used for matching). */
  keywords?: string[];
  /**
   * Role-aware visibility filter.
   * When omitted or empty, the topic is visible to any authenticated user who can access the module.
   * When provided, at least one of the user's effective roles must match (case-insensitive).
   */
  allowedRoles?: string[];
  /** Optional future walkthrough hooks (not rendered in QG-01). */
  walkthroughSteps?: QuickGuideWalkthroughStep[];
}

export interface QuickGuideModuleMeta {
  id: QuickGuideModuleId;
  title: string;
  subtitle: string;
  route: string;
  version: string;
  lastVerified: string;
  allowedRoles?: string[];
}

export interface QuickGuideModuleDefinition extends QuickGuideModuleMeta {
  topics: QuickGuideTopic[];
}
