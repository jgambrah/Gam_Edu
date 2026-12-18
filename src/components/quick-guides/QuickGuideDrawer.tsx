'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Lightbulb,
  Loader2,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useRole } from '@/context/role-context';
import {
  filterGuideTopicsForRole,
  groupTopicsByCategory,
  loadQuickGuideModule,
  resolveEffectiveRoles,
  searchGuideTopics,
} from '@/lib/quick-guides/registry';
import type {
  QuickGuideModuleDefinition,
  QuickGuideTopic,
} from '@/lib/quick-guides/types';
import { cn } from '@/lib/utils';
import { useQuickGuide } from './QuickGuideProvider';

export interface QuickGuideDrawerProps {
  roleOverride?: string | null;
  profileOverride?: Record<string, unknown> | null;
}

export function QuickGuideDrawer({
  roleOverride,
  profileOverride,
}: QuickGuideDrawerProps) {
  const { isOpen, activeModuleId, activeTopicId, closeGuide } = useQuickGuide();
  const roleCtx = useRole();

  const effectiveRoles = useMemo(() => {
    const resolvedRole = roleOverride !== undefined ? roleOverride : roleCtx.role;
    const resolvedProfile =
      profileOverride !== undefined ? profileOverride : roleCtx.profile;
    return resolveEffectiveRoles(resolvedRole, resolvedProfile);
  }, [roleOverride, profileOverride, roleCtx.role, roleCtx.profile]);

  const [guide, setGuide] = useState<QuickGuideModuleDefinition | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedTopicIds, setExpandedTopicIds] = useState<Set<string>>(
    () => new Set()
  );

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  // Lazy-load the requested module guide on demand (0 Firestore reads)
  useEffect(() => {
    if (!isOpen || !activeModuleId) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    loadQuickGuideModule(activeModuleId)
      .then((mod) => {
        if (cancelled) return;
        setGuide(mod);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setLoadError('Unable to load this Quick Guide right now.');
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, activeModuleId]);

  const roleFilteredTopics = useMemo(() => {
    if (!guide) return [];
    return filterGuideTopicsForRole(guide.topics, effectiveRoles);
  }, [guide, effectiveRoles]);

  const allowedActiveTopicId = useMemo(() => {
    if (!activeTopicId) return null;
    return roleFilteredTopics.some((t) => t.id === activeTopicId)
      ? activeTopicId
      : null;
  }, [activeTopicId, roleFilteredTopics]);

  // Reset search when switching modules; auto-expand direct topic ONLY if allowed for current role
  useEffect(() => {
    if (!isOpen) return;
    setSearchQuery('');
    if (allowedActiveTopicId) {
      setExpandedTopicIds(new Set([allowedActiveTopicId]));
    } else {
      setExpandedTopicIds(new Set());
    }
  }, [isOpen, activeModuleId, allowedActiveTopicId]);

  // Move focus cleanly into the drawer when opened
  useEffect(() => {
    if (!isOpen) return;
    const id = window.requestAnimationFrame(() => {
      if (searchInputRef.current) {
        searchInputRef.current.focus();
      } else if (closeButtonRef.current) {
        closeButtonRef.current.focus();
      }
    });
    return () => window.cancelAnimationFrame(id);
  }, [isOpen, activeModuleId]);

  // Scroll directly to the requested topic once loaded (only when role-authorised)
  useEffect(() => {
    if (!isOpen || !allowedActiveTopicId || loading || !guide) return;
    const id = window.requestAnimationFrame(() => {
      const el = document.getElementById(`quick-guide-topic-${allowedActiveTopicId}`);
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
    return () => window.cancelAnimationFrame(id);
  }, [isOpen, allowedActiveTopicId, loading, guide]);

  // Close cleanly on Escape key (capture phase so nested dialogs stay intact)
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeGuide();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, closeGuide]);

  const matchedTopics = useMemo(
    () => searchGuideTopics(roleFilteredTopics, searchQuery),
    [roleFilteredTopics, searchQuery]
  );

  const groupedCategories = useMemo(
    () => groupTopicsByCategory(matchedTopics),
    [matchedTopics]
  );

  const allMatchedExpanded = useMemo(() => {
    if (matchedTopics.length === 0) return false;
    return matchedTopics.every((t) => expandedTopicIds.has(t.id));
  }, [matchedTopics, expandedTopicIds]);

  const toggleAllMatched = () => {
    if (allMatchedExpanded) {
      setExpandedTopicIds(new Set());
    } else {
      setExpandedTopicIds(new Set(matchedTopics.map((t) => t.id)));
    }
  };

  const toggleTopic = (topicId: string) => {
    setExpandedTopicIds((prev) => {
      const next = new Set(prev);
      if (next.has(topicId)) {
        next.delete(topicId);
      } else {
        next.add(topicId);
      }
      return next;
    });
  };

  if (!isOpen || !activeModuleId) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-[90] pointer-events-none"
      data-testid="quick-guide-layer"
    >
      {/* Subtle click-outside scrim on mobile/tablet; light and non-jarring */}
      <div
        aria-hidden="true"
        onClick={closeGuide}
        data-testid="quick-guide-backdrop"
        className="fixed inset-0 bg-black/25 dark:bg-black/50 backdrop-blur-[1px] pointer-events-auto md:bg-black/10 md:backdrop-blur-none"
      />

      {/* Responsive panel: Mobile bottom sheet | Tablet adaptive side panel | Desktop 360px right panel */}
      <aside
        id="gam-edu-quick-guide-drawer"
        role="dialog"
        aria-modal="false"
        aria-label={guide ? `${guide.title} Quick Guide` : 'Quick Guide'}
        data-testid="quick-guide-drawer"
        className={cn(
          'pointer-events-auto fixed flex flex-col bg-card text-card-foreground shadow-2xl overflow-x-hidden',
          'border-border animate-in slide-in-from-bottom-2 md:slide-in-from-right-2 duration-150',
          // Mobile: expandable bottom sheet
          'inset-x-0 bottom-0 max-h-[84vh] rounded-t-2xl border-t',
          // Tablet & Desktop: compact right-side panel (350px tablet, 360px desktop within 340-380px)
          'md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:h-full md:w-[350px] lg:w-[360px] md:rounded-none md:border-t-0 md:border-l'
        )}
      >
        {/* Mobile grab handle */}
        <div
          className="flex justify-center pt-2 pb-1 bg-card md:hidden"
          aria-hidden="true"
        >
          <div className="h-1 w-10 rounded-full bg-muted-foreground/30" />
        </div>

        {/* Sticky header */}
        <div
          data-testid="quick-guide-header"
          className="flex items-start justify-between gap-3 px-4 pt-3.5 pb-3 border-b border-border bg-card text-card-foreground shrink-0"
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Quick Guide</span>
            </div>
            <h2
              data-testid="quick-guide-title"
              className="mt-1 text-base font-bold leading-snug text-card-foreground truncate"
            >
              {guide ? guide.title : 'Loading guide...'}
            </h2>
            {guide?.subtitle && (
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground line-clamp-2">
                {guide.subtitle}
              </p>
            )}
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={closeGuide}
            aria-label="Close Quick Guide"
            aria-keyshortcuts="Escape"
            data-testid="quick-guide-close"
            className="inline-flex h-10 w-10 md:h-8 md:w-8 items-center justify-center rounded-md text-muted-foreground hover:text-card-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring shrink-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Search bar */}
        <div className="px-4 py-2.5 border-b border-border bg-muted/60 shrink-0">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="text"
              role="searchbox"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search topics, buttons, or issues..."
              aria-label="Search Quick Guide topics"
              data-testid="quick-guide-search"
              className="w-full h-9 rounded-md border border-border bg-card pl-8 pr-8 text-[13px] text-card-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                data-testid="quick-guide-search-clear"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-card-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          <div
            aria-live="polite"
            className="mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="truncate font-medium">
                {loading
                  ? 'Loading topics...'
                  : `${matchedTopics.length} ${
                      matchedTopics.length === 1 ? 'topic' : 'topics'
                    }`}
              </span>
              {!loading && matchedTopics.length > 0 && (
                <button
                  type="button"
                  onClick={toggleAllMatched}
                  data-testid="quick-guide-toggle-all"
                  className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring rounded px-0.5 shrink-0"
                >
                  {allMatchedExpanded ? 'Collapse all' : 'Expand all'}
                </button>
              )}
            </div>
            {effectiveRoles.length > 0 && (
              <span
                data-testid="quick-guide-role-badge"
                className="truncate max-w-[140px] font-medium"
                title={effectiveRoles.join(' · ')}
              >
                Role: {effectiveRoles.join(' · ')}
              </span>
            )}
          </div>
        </div>

        {/* Scrollable body */}
        <div
          className="flex-1 overflow-y-auto px-4 py-3.5 space-y-4 overscroll-contain bg-background text-foreground"
          data-testid="quick-guide-body"
        >
          {loading && (
            <div className="flex items-center justify-center py-10 text-muted-foreground gap-2 text-xs">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Loading Quick Guide...</span>
            </div>
          )}

          {!loading && loadError && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
            >
              {loadError}
            </div>
          )}

          {!loading && !loadError && groupedCategories.length === 0 && (
            <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
              {searchQuery.trim() ? (
                <>
                  <p className="font-medium text-foreground">
                    No matching topics found
                  </p>
                  <p className="mt-1">
                    Try a shorter word such as a button name or clear your search.
                  </p>
                </>
              ) : (
                <p>No guide topics are available for your current role on this page.</p>
              )}
            </div>
          )}

          {!loading &&
            !loadError &&
            groupedCategories.map((group) => (
              <section
                key={group.category}
                aria-labelledby={`quick-guide-cat-${group.category}`}
                className="space-y-1.5"
              >
                <h3
                  id={`quick-guide-cat-${group.category}`}
                  className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-muted-foreground px-0.5"
                >
                  <span>{group.label}</span>
                  <span className="text-[11px] font-medium tabular-nums">
                    {group.topics.length}
                  </span>
                </h3>
                <div className="rounded-lg border border-border divide-y divide-border bg-card dark:bg-slate-900 overflow-hidden shadow-xs">
                  {group.topics.map((topic) => (
                    <TopicAccordionItem
                      key={topic.id}
                      topic={topic}
                      isExpanded={expandedTopicIds.has(topic.id)}
                      isHighlighted={allowedActiveTopicId === topic.id}
                      onToggle={() => toggleTopic(topic.id)}
                    />
                  ))}
                </div>
              </section>
            ))}
        </div>

        {/* Compact footer */}
        <div className="px-4 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] border-t border-border bg-muted/60 text-xs text-muted-foreground flex items-center justify-between shrink-0">
          <span>Press Esc to close</span>
          {guide && <span className="font-mono text-[11px]">v{guide.version}</span>}
        </div>
      </aside>
    </div>
  );
}

interface TopicAccordionItemProps {
  topic: QuickGuideTopic;
  isExpanded: boolean;
  isHighlighted: boolean;
  onToggle: () => void;
}

function TopicAccordionItem({
  topic,
  isExpanded,
  isHighlighted,
  onToggle,
}: TopicAccordionItemProps) {
  const panelId = `quick-guide-panel-${topic.id}`;
  return (
    <div
      id={`quick-guide-topic-${topic.id}`}
      data-testid={`quick-guide-topic-${topic.id}`}
      className={cn(
        'transition-colors',
        isHighlighted && 'bg-primary/5 dark:bg-primary/10'
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isExpanded}
        aria-controls={panelId}
        data-testid={`quick-guide-topic-btn-${topic.id}`}
        className="w-full flex items-center justify-between gap-2.5 px-3.5 py-3 min-h-[44px] md:min-h-0 md:py-2.5 text-left text-[13px] font-semibold text-card-foreground hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className="leading-snug break-words">{topic.title}</span>
        <ChevronDown
          className={cn(
            'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150',
            isExpanded && 'rotate-180 text-indigo-600 dark:text-indigo-400'
          )}
          aria-hidden="true"
        />
      </button>

      {isExpanded && (
        <div
          id={panelId}
          role="region"
          aria-label={topic.title}
          data-testid={`quick-guide-topic-panel-${topic.id}`}
          className="px-3.5 pb-3.5 pt-2.5 text-[13px] leading-[1.6] text-card-foreground/90 space-y-3 border-t border-border bg-muted/25 dark:bg-slate-950/70"
        >
          {topic.summary && (
            <p className="text-[13px] leading-[1.6] text-card-foreground">{topic.summary}</p>
          )}

          {topic.steps && topic.steps.length > 0 && (
            <ol className="list-decimal pl-5 space-y-2 text-[13px] leading-[1.6] text-card-foreground">
              {topic.steps.map((step, idx) => (
                <li key={idx} className="pl-1">
                  {step}
                </li>
              ))}
            </ol>
          )}

          {topic.example && (
            <div className="rounded-md border border-blue-200 bg-blue-50 dark:border-blue-800/80 dark:bg-blue-950/60 p-3 text-blue-950 dark:text-blue-100">
              <div className="flex items-center gap-1.5 font-bold text-[11px] uppercase tracking-wider mb-1 text-blue-800 dark:text-blue-300">
                <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>School Example</span>
              </div>
              <p className="text-[12.5px] leading-relaxed">{topic.example}</p>
            </div>
          )}

          {topic.tip && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 dark:border-emerald-800/80 dark:bg-emerald-950/60 p-3 text-emerald-950 dark:text-emerald-100">
              <div className="flex items-center gap-1.5 font-bold text-[11px] uppercase tracking-wider mb-1 text-emerald-800 dark:text-emerald-300">
                <Lightbulb className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Tip</span>
              </div>
              <p className="text-[12.5px] leading-relaxed">{topic.tip}</p>
            </div>
          )}

          {topic.warning && (
            <div className="rounded-md border border-amber-300 bg-amber-50 dark:border-amber-700/80 dark:bg-amber-950/60 p-3 text-amber-950 dark:text-amber-100">
              <div className="flex items-center gap-1.5 font-bold text-[11px] uppercase tracking-wider mb-1 text-amber-800 dark:text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Important</span>
              </div>
              <p className="text-[12.5px] leading-relaxed">{topic.warning}</p>
            </div>
          )}

          {topic.expectedResult && (
            <div className="rounded-md border border-border bg-muted/60 dark:bg-slate-900 p-3 text-card-foreground">
              <div className="flex items-center gap-1.5 font-bold text-[11px] uppercase tracking-wider text-muted-foreground mb-1">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                <span>Expected Result</span>
              </div>
              <p className="text-[12.5px] leading-relaxed">{topic.expectedResult}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
