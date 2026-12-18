'use client';

import React from 'react';
import { Info } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { QuickGuideModuleId } from '@/lib/quick-guides/types';
import { useQuickGuide } from './QuickGuideProvider';

export interface QuickGuideInfoButtonProps {
  moduleId: QuickGuideModuleId;
  topicId: string;
  label: string;
  className?: string;
}

/**
 * Subtle context-sensitive info icon placed beside complex controls.
 * Clicking opens the Quick Guide directly to the relevant topic without
 * submitting forms or altering unsaved inputs.
 */
export function QuickGuideInfoButton({
  moduleId,
  topicId,
  label,
  className,
}: QuickGuideInfoButtonProps) {
  const { openGuide } = useQuickGuide();

  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        openGuide(moduleId, topicId);
      }}
      aria-label={`Quick Guide: ${label}`}
      title={`Quick Guide: ${label}`}
      data-testid={`quick-guide-info-${topicId}`}
      data-guide-module={moduleId}
      data-guide-topic={topicId}
      className={cn(
        'inline-flex items-center justify-center rounded-full p-1 print:hidden',
        'text-muted-foreground hover:text-primary hover:bg-primary/10',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
        'transition-colors align-middle shrink-0',
        className
      )}
    >
      <Info className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  );
}
