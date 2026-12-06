'use client';

import React, { useEffect, useState } from 'react';
import { Loader2, RefreshCw, XCircle } from 'lucide-react';
import { onPythonStatus, stopPython, type PythonStatusEvent } from '@/lib/python-runner';

export interface PythonRuntimeStatusBannerProps {
  /** Only show banner while an execution or warmup is active (or retrying/downloading). */
  isRunning?: boolean;
  className?: string;
}

/**
 * Reusable learner-visible Python runtime loading, progress, retry, and cancel banner (P2A-060).
 * Subscribes to `onPythonStatus()` from `python-runner.ts` so slow-link downloads (~5.37 MB wire / ~60 s at 0.8 Mbps)
 * show live MB progress, automatic retry feedback, and an immediate 44px Cancel control.
 */
export function PythonRuntimeStatusBanner({ isRunning = false, className = '' }: PythonRuntimeStatusBannerProps) {
  const [status, setStatus] = useState<PythonStatusEvent | null>(null);

  useEffect(() => {
    return onPythonStatus((ev) => {
      if (ev.phase === 'ready') {
        setStatus(null);
      } else {
        setStatus(ev);
      }
    });
  }, []);

  const visible =
    status !== null &&
    (status.phase === 'downloading' ||
      status.phase === 'initializing' ||
      status.phase === 'retrying' ||
      (status.phase === 'failed' && isRunning));

  if (!visible || !status) return null;

  const isRetrying = status.phase === 'retrying';

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="python-runtime-status-banner"
      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
        isRetrying
          ? 'border-amber-300 bg-amber-50 text-amber-900'
          : 'border-indigo-200 bg-indigo-50 text-indigo-900'
      } ${className}`}
    >
      <div className="flex items-center gap-2 font-semibold">
        {isRetrying ? (
          <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-amber-700" aria-hidden="true" />
        ) : (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-indigo-700" aria-hidden="true" />
        )}
        <span>{status.message}</span>
      </div>
      <button
        type="button"
        onClick={() => {
          stopPython();
          setStatus(null);
        }}
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50"
      >
        <XCircle className="h-4 w-4" aria-hidden="true" />
        Cancel
      </button>
    </div>
  );
}
