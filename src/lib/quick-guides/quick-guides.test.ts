import { describe, expect, it, beforeEach } from 'vitest';
import {
  QUICK_GUIDE_CATALOG,
  clearQuickGuideCache,
  filterGuideTopicsForRole,
  getQuickGuideMeta,
  groupTopicsByCategory,
  loadQuickGuideModule,
  resolveEffectiveRoles,
  searchGuideTopics,
} from './registry';
import { QUICK_GUIDE_CATEGORY_ORDER, type QuickGuideModuleId } from './types';

const ALL_MODULE_IDS: QuickGuideModuleId[] = [
  'teacher-appraisal',
  'smart-bell',
  'gradebook',
  'master-sheet',
  'report-card-manager',
  'bulk-billing',
];

describe('Quick Guides central registry & content integrity', () => {
  beforeEach(() => {
    clearQuickGuideCache();
  });

  it('registers all six priority modules with unique IDs and routes', () => {
    expect(QUICK_GUIDE_CATALOG.map((m) => m.id)).toEqual(ALL_MODULE_IDS);
    const routes = new Set(QUICK_GUIDE_CATALOG.map((m) => m.route));
    expect(routes.size).toBe(6);
    for (const id of ALL_MODULE_IDS) {
      expect(getQuickGuideMeta(id)?.id).toBe(id);
    }
  });

  it('loads all six modules lazily on demand with valid categories and unique topic IDs', async () => {
    const globalTopicIds = new Set<string>();
    for (const id of ALL_MODULE_IDS) {
      const mod = await loadQuickGuideModule(id);
      expect(mod.id).toBe(id);
      expect(mod.topics.length).toBeGreaterThanOrEqual(8);
      for (const topic of mod.topics) {
        expect(topic.id).toMatch(/^[a-z0-9-]+$/);
        expect(globalTopicIds.has(topic.id)).toBe(false);
        globalTopicIds.add(topic.id);
        expect(QUICK_GUIDE_CATEGORY_ORDER).toContain(topic.category);
        expect(topic.title.trim().length).toBeGreaterThan(3);
      }
    }
  });

  it('contains all six required inline info-icon deep-link topics', async () => {
    const expectedDeepLinks: Array<[QuickGuideModuleId, string]> = [
      ['master-sheet', 'provisional-ranking'],
      ['master-sheet', 'recompile-snapshot'],
      ['report-card-manager', 'update-and-resign'],
      ['gradebook', 'academic-period-lock'],
      ['smart-bell', 'temporary-bell-override'],
      ['bulk-billing', 'rate-not-configured'],
    ];

    for (const [moduleId, topicId] of expectedDeepLinks) {
      const mod = await loadQuickGuideModule(moduleId);
      expect(mod.topics.some((t) => t.id === topicId)).toBe(true);
    }
  });

  it('does NOT instruct schools to use Batch Reversal in Bulk Billing guide', async () => {
    const bulk = await loadQuickGuideModule('bulk-billing');
    const fullText = JSON.stringify(bulk).toLowerCase();
    expect(fullText).not.toContain('batch reversal');
    expect(fullText).not.toContain('reverse batch');
  });

  it('honestly documents Smart Bell incomplete pathways (Android/Siren/custom audio)', async () => {
    const bell = await loadQuickGuideModule('smart-bell');
    const fullText = JSON.stringify(bell).toLowerCase();
    expect(fullText).toContain('not yet available');
    expect(fullText).toContain('setup.bat');
    expect(fullText).toContain('pairing-config.json');
  });

  it('filters topics strictly by role without exposing admin-only workflows to teachers', async () => {
    const reportCards = await loadQuickGuideModule('report-card-manager');
    const teacherTopics = filterGuideTopicsForRole(
      reportCards.topics,
      resolveEffectiveRoles('Teacher')
    );
    const directorTopics = filterGuideTopicsForRole(
      reportCards.topics,
      resolveEffectiveRoles('Director')
    );

    expect(teacherTopics.some((t) => t.id === 'publishing-reports')).toBe(false);
    expect(teacherTopics.some((t) => t.id === 'update-and-resign')).toBe(false);
    expect(teacherTopics.some((t) => t.id === 'version-history')).toBe(false);
    expect(teacherTopics.some((t) => t.id === 'remarks-and-promotions')).toBe(true);

    expect(directorTopics.some((t) => t.id === 'publishing-reports')).toBe(true);
    expect(directorTopics.some((t) => t.id === 'update-and-resign')).toBe(true);
    expect(directorTopics.some((t) => t.id === 'version-history')).toBe(true);
  });

  it('recognises HoD designation on existing staff profiles for Teacher Observation guide', async () => {
    const obs = await loadQuickGuideModule('teacher-appraisal');
    const teacherRoles = resolveEffectiveRoles('Teacher', { designation: 'Mathematics Teacher' });
    const hodRoles = resolveEffectiveRoles('Teacher', { designation: 'Head of Department' });

    const teacherTopics = filterGuideTopicsForRole(obs.topics, teacherRoles);
    const hodTopics = filterGuideTopicsForRole(obs.topics, hodRoles);

    expect(teacherTopics.some((t) => t.id === 'configuring-rubrics')).toBe(false);
    expect(teacherTopics.some((t) => t.id === 'scheduling-and-conducting')).toBe(false);
    expect(teacherTopics.some((t) => t.id === 'self-reflection-teacher')).toBe(true);

    expect(hodTopics.some((t) => t.id === 'scheduling-and-conducting')).toBe(true);
    expect(hodTopics.some((t) => t.id === 'configuring-rubrics')).toBe(false);
  });

  it('searches topics across titles, steps, examples, and keywords and groups in canonical order', async () => {
    const master = await loadQuickGuideModule('master-sheet');
    const hits = searchGuideTopics(master.topics, 'provisional incomplete');
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits[0].id).toBe('provisional-ranking');

    const grouped = groupTopicsByCategory(master.topics);
    const categoryOrder = grouped.map((g) => g.category);
    const expectedSorted = [...categoryOrder].sort(
      (a, b) => QUICK_GUIDE_CATEGORY_ORDER.indexOf(a) - QUICK_GUIDE_CATEGORY_ORDER.indexOf(b)
    );
    expect(categoryOrder).toEqual(expectedSorted);
  });
});
