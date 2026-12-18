'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { usePathname } from 'next/navigation';
import type { QuickGuideModuleId } from '@/lib/quick-guides/types';
import { QuickGuideDrawer } from './QuickGuideDrawer';

export interface QuickGuideContextValue {
  isOpen: boolean;
  activeModuleId: QuickGuideModuleId | null;
  activeTopicId: string | null;
  openGuide: (moduleId: QuickGuideModuleId, topicId?: string) => void;
  closeGuide: () => void;
  toggleGuide: (moduleId: QuickGuideModuleId) => void;
}

const QuickGuideContext = createContext<QuickGuideContextValue | null>(null);

export interface QuickGuideProviderProps {
  children: React.ReactNode;
  /** Optional role override for standalone component/harness tests. */
  roleOverride?: string | null;
  /** Optional profile override for standalone component/harness tests. */
  profileOverride?: Record<string, unknown> | null;
}

export function QuickGuideProvider({
  children,
  roleOverride,
  profileOverride,
}: QuickGuideProviderProps) {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [activeModuleId, setActiveModuleId] = useState<QuickGuideModuleId | null>(
    null
  );
  const [activeTopicId, setActiveTopicId] = useState<string | null>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const prevPathnameRef = useRef<string | null>(pathname);

  const openGuide = useCallback(
    (moduleId: QuickGuideModuleId, topicId?: string) => {
      if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
        const drawerEl = document.getElementById('gam-edu-quick-guide-drawer');
        if (!drawerEl || !drawerEl.contains(document.activeElement)) {
          lastTriggerRef.current = document.activeElement;
        }
      }
      setActiveModuleId(moduleId);
      setActiveTopicId(topicId ?? null);
      setIsOpen(true);
    },
    []
  );

  const closeGuide = useCallback(() => {
    setIsOpen(false);
    setActiveTopicId(null);
    const trigger = lastTriggerRef.current;
    if (trigger && typeof trigger.focus === 'function' && trigger.isConnected) {
      // Restore focus after drawer unmounts
      window.requestAnimationFrame(() => {
        try {
          trigger.focus();
        } catch {
          // Ignore focus errors if trigger became unfocusable
        }
      });
    }
  }, []);

  const toggleGuide = useCallback(
    (moduleId: QuickGuideModuleId) => {
      if (isOpen && activeModuleId === moduleId) {
        closeGuide();
      } else {
        openGuide(moduleId);
      }
    },
    [isOpen, activeModuleId, closeGuide, openGuide]
  );

  // Close drawer cleanly on route navigation so help never lingers across pages
  useEffect(() => {
    if (prevPathnameRef.current !== pathname) {
      prevPathnameRef.current = pathname;
      setIsOpen(false);
      setActiveTopicId(null);
    }
  }, [pathname]);

  const value = useMemo<QuickGuideContextValue>(
    () => ({
      isOpen,
      activeModuleId,
      activeTopicId,
      openGuide,
      closeGuide,
      toggleGuide,
    }),
    [isOpen, activeModuleId, activeTopicId, openGuide, closeGuide, toggleGuide]
  );

  return (
    <QuickGuideContext.Provider value={value}>
      {children}
      <QuickGuideDrawer
        roleOverride={roleOverride}
        profileOverride={profileOverride}
      />
    </QuickGuideContext.Provider>
  );
}

export function useQuickGuide(): QuickGuideContextValue {
  const ctx = useContext(QuickGuideContext);
  if (!ctx) {
    throw new Error('useQuickGuide must be used within a QuickGuideProvider');
  }
  return ctx;
}
