'use client';

import React, { useEffect, useState } from 'react';
import { Loader2, RefreshCw, XCircle } from 'lucide-react';
import { onPythonStatus, stopPython, type PythonStatusEvent } from '@/lib/python-runner';

export interface PythonRuntimeStatusBannerProps {
  /** Only show banner while an execution or warmup owned by this UI is active. */
  isRunning?: boolean;
  /**
   * P2A-065: Unique runId owned by this banner's caller (via `runPython(code, { onRunId })`).
   * Filters status events to this run only and cancels ONLY this run on Cancel click,
   * never aborting unrelated queued runs in the same browser tab.
   */
  runId?: number | null;
  className?: string;
}

/**
 * Reusable learner-visible Python runtime loading, progress, retry, and scoped-cancel banner (P2A-060 / P2A-065).
 */
export function PythonRuntimeStatusBanner({
  isRunning = false,
  runId = null,
  className = '',
}: PythonRuntimeStatusBannerProps) {
  const [status, setStatus] = useState<PythonStatusEvent | null>(null);

  useEffect(() => {
    if (!isRunning) {
      setStatus(null);
    }
  }, [isRunning, runId]);

  useEffect(() => {
    return onPythonStatus((ev) => {
      // P2A-065: Ignore status events belonging to unrelated executions.
      if (typeof runId === 'number' && typeof ev.runId === 'number' && ev.runId !== runId) {
        return;
      }
      if (ev.phase === 'ready') {
        setStatus(null);
      } else {
        setStatus(ev);
      }
    });
  }, [runId]);

  const visible =
    isRunning &&
    status !== null &&
    (status.phase === 'downloading' ||
      status.phase === 'initializing' ||
      status.phase === 'retrying' ||
      status.phase === 'failed');

  if (!visible || !status) return null;

  const isRetrying = status.phase === 'retrying';
  const scopedRunId = typeof runId === 'number' ? runId : typeof status.runId === 'number' ? status.runId : null;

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
      {scopedRunId !== null && (
        <button
          type="button"
          onClick={() => {
            // P2A-065: Cancel ONLY this owned runId so unrelated queued runs complete cleanly.
            stopPython(scopedRunId);
            setStatus(null);
          }}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50"
        >
          <XCircle className="h-4 w-4" aria-hidden="true" />
          Cancel
        </button>
      )}
    </div>
  );
}
