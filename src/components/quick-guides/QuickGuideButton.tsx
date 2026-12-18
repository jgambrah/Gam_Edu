'use client';

import React from 'react';
import { BookOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { QuickGuideModuleId } from '@/lib/quick-guides/types';
import { useQuickGuide } from './QuickGuideProvider';

export interface QuickGuideButtonProps {
  moduleId: QuickGuideModuleId;
  className?: string;
}

/**
 * Compact, unobtrusive header trigger button for Contextual Quick Guides.
 * Collapsed by default; toggles the Quick Guide panel without affecting
 * unsaved form values, selections, or page layout.
 */
export function QuickGuideButton({
  moduleId,
  className,
}: QuickGuideButtonProps) {
  const { isOpen, activeModuleId, toggleGuide } = useQuickGuide();
  const isThisOpen = isOpen && activeModuleId === moduleId;

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={() => toggleGuide(moduleId)}
      aria-expanded={isThisOpen}
      aria-controls="gam-edu-quick-guide-drawer"
      aria-label="Quick Guide"
      data-testid="quick-guide-trigger"
      data-guide-module={moduleId}
      className={cn(
        'inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium whitespace-nowrap print:hidden',
        'bg-background/90 hover:bg-accent text-foreground border-border/80',
        'shadow-xs transition-colors shrink-0',
        isThisOpen &&
          'border-primary/60 bg-primary/10 text-primary dark:bg-primary/20',
        className
      )}
    >
      <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Quick Guide</span>
    </Button>
  );
}
