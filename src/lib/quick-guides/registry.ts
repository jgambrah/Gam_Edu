import {
  QUICK_GUIDE_CATEGORY_LABELS,
  QUICK_GUIDE_CATEGORY_ORDER,
  type QuickGuideCategoryId,
  type QuickGuideModuleDefinition,
  type QuickGuideModuleId,
  type QuickGuideModuleMeta,
  type QuickGuideTopic,
} from './types';

/**
 * Lightweight central metadata catalog for all registered Quick Guides.
 * Module topic bodies are loaded lazily on demand via `loadQuickGuideModule()`
 * so unused guides never inflate initial page bundles or trigger database reads.
 * Also serves as the registry foundation for a future central Help Centre.
 */
export const QUICK_GUIDE_CATALOG: readonly QuickGuideModuleMeta[] = [
  {
    id: 'teacher-appraisal',
    title: 'Teacher Observation & Appraisal',
    subtitle: 'Classroom observations, rubrics, confidential feedback, and appraisals',
    route: '/dashboard/academics/observations',
    version: '1.0.0',
    lastVerified: '2026-12-18',
  },
  {
    id: 'smart-bell',
    title: 'Smart School Bell',
    subtitle: 'Bell schedules, templates, temporary overrides, and controller setup',
    route: '/dashboard/admin/smart-bell',
    version: '1.0.0',
    lastVerified: '2026-12-18',
  },
  {
    id: 'gradebook',
    title: 'Gradebook',
    subtitle: 'Continuous assessments, exam scores, weightings, and period locks',
    route: '/dashboard/academics/gradebook',
    version: '1.0.0',
    lastVerified: '2026-12-18',
  },
  {
    id: 'master-sheet',
    title: 'Master Sheet',
    subtitle: 'Class totals, averages, provisional ranking, snapshots, and exports',
    route: '/dashboard/reports/academics',
    version: '1.0.0',
    lastVerified: '2026-12-18',
  },
  {
    id: 'report-card-manager',
    title: 'Report Card Manager',
    subtitle: 'Remarks, signatures, publishing, version history, and printing',
    route: '/dashboard/report-cards',
    version: '1.0.0',
    lastVerified: '2026-12-18',
  },
  {
    id: 'bulk-billing',
    title: 'Bulk Billing',
    subtitle: 'Fee prerequisites, bill previews, posting, arrears, and term bills',
    route: '/dashboard/accounts',
    version: '1.0.0',
    lastVerified: '2026-12-18',
  },
] as const;

const QUICK_GUIDE_LOADERS: Record<
  QuickGuideModuleId,
  () => Promise<QuickGuideModuleDefinition>
> = {
  'teacher-appraisal': async () =>
    (await import('./modules/teacher-appraisal')).teacherAppraisalGuide,
  'smart-bell': async () =>
    (await import('./modules/smart-bell')).smartBellGuide,
  gradebook: async () =>
    (await import('./modules/gradebook')).gradebookGuide,
  'master-sheet': async () =>
    (await import('./modules/master-sheet')).masterSheetGuide,
  'report-card-manager': async () =>
    (await import('./modules/report-card-manager')).reportCardManagerGuide,
  'bulk-billing': async () =>
    (await import('./modules/bulk-billing')).bulkBillingGuide,
};

const moduleCache = new Map<QuickGuideModuleId, QuickGuideModuleDefinition>();

export function getQuickGuideMeta(
  moduleId: QuickGuideModuleId
): QuickGuideModuleMeta | undefined {
  return QUICK_GUIDE_CATALOG.find((m) => m.id === moduleId);
}

export async function loadQuickGuideModule(
  moduleId: QuickGuideModuleId
): Promise<QuickGuideModuleDefinition> {
  const cached = moduleCache.get(moduleId);
  if (cached) return cached;
  const loader = QUICK_GUIDE_LOADERS[moduleId];
  if (!loader) {
    throw new Error(`Unknown Quick Guide module: ${String(moduleId)}`);
  }
  const loaded = await loader();
  moduleCache.set(moduleId, loaded);
  return loaded;
}

export function clearQuickGuideCache(): void {
  moduleCache.clear();
}

/**
 * Derives effective role labels from GAM EDU's existing `useRole()` state
 * without introducing any new access privileges.
 */
export function resolveEffectiveRoles(
  role: string | null | undefined,
  profile?: Record<string, unknown> | null
): string[] {
  const roles = new Set<string>();
  if (typeof role === 'string' && role.trim()) {
    roles.add(role.trim());
  }
  const profileRole =
    profile && typeof profile.role === 'string' ? profile.role.trim() : '';
  if (profileRole) {
    roles.add(profileRole);
  }
  // Detect HoD designation if present on the existing staff profile
  const designation =
    profile && typeof profile.designation === 'string'
      ? profile.designation.trim().toLowerCase()
      : '';
  const jobTitle =
    profile && typeof profile.jobTitle === 'string'
      ? profile.jobTitle.trim().toLowerCase()
      : '';
  const isHodFlag =
    Boolean(profile && profile.isHoD === true) ||
    Boolean(profile && profile.isHod === true) ||
    Boolean(profile && profile.isDepartmentHead === true) ||
    designation.includes('hod') ||
    designation.includes('head of department') ||
    jobTitle.includes('hod') ||
    jobTitle.includes('head of department');
  if (isHodFlag) {
    roles.add('HoD');
  }
  return Array.from(roles);
}

export function isTopicVisibleForRoles(
  topic: QuickGuideTopic,
  effectiveRoles: readonly string[]
): boolean {
  if (!topic.allowedRoles || topic.allowedRoles.length === 0) {
    return true;
  }
  if (effectiveRoles.length === 0) {
    return false;
  }
  const normalizedUserRoles = new Set(effectiveRoles.map((r) => r.toLowerCase()));
  return topic.allowedRoles.some((allowed) =>
    normalizedUserRoles.has(allowed.toLowerCase())
  );
}

export function filterGuideTopicsForRole(
  topics: readonly QuickGuideTopic[],
  effectiveRoles: readonly string[]
): QuickGuideTopic[] {
  return topics.filter((topic) => isTopicVisibleForRoles(topic, effectiveRoles));
}

export function searchGuideTopics(
  topics: readonly QuickGuideTopic[],
  rawQuery: string
): QuickGuideTopic[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [...topics];
  const terms = q.split(/\s+/).filter(Boolean);
  return topics.filter((topic) => {
    const haystack = [
      topic.title,
      topic.summary ?? '',
      QUICK_GUIDE_CATEGORY_LABELS[topic.category] ?? '',
      ...(topic.steps ?? []),
      topic.example ?? '',
      topic.tip ?? '',
      topic.warning ?? '',
      topic.expectedResult ?? '',
      ...(topic.keywords ?? []),
    ]
      .join(' ')
      .toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

export interface GroupedQuickGuideCategory {
  category: QuickGuideCategoryId;
  label: string;
  topics: QuickGuideTopic[];
}

export function groupTopicsByCategory(
  topics: readonly QuickGuideTopic[]
): GroupedQuickGuideCategory[] {
  const buckets = new Map<QuickGuideCategoryId, QuickGuideTopic[]>();
  for (const topic of topics) {
    const existing = buckets.get(topic.category);
    if (existing) {
      existing.push(topic);
    } else {
      buckets.set(topic.category, [topic]);
    }
  }
  const result: GroupedQuickGuideCategory[] = [];
  for (const cat of QUICK_GUIDE_CATEGORY_ORDER) {
    const list = buckets.get(cat);
    if (list && list.length > 0) {
      result.push({
        category: cat,
        label: QUICK_GUIDE_CATEGORY_LABELS[cat],
        topics: list,
      });
    }
  }
  return result;
}
