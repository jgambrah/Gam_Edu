'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Code2, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

export const MONACO_LOCAL_VS_PATH = '/vendor/monaco/vs';
export const DEFAULT_EDITOR_LOAD_TIMEOUT_MS = 8_000;

export type EditorMode = 'loading' | 'monaco' | 'fallback';
export type EditorFallbackReason = 'timeout' | 'load-error' | 'manual';

export interface ResilientPythonEditorProps {
  value: string;
  onChange: (nextCode: string) => void;
  vsPath?: string;
  loadTimeoutMs?: number;
  /** Optional loader override for deterministic unit tests. */
  loadMonacoOverride?: (vsPath: string, timeoutMs: number) => Promise<any>;
  /** Optional Monaco component override for deterministic unit tests. */
  monacoComponentOverride?: React.ComponentType<any>;
}

declare global {
  interface Window {
    __gamMonacoInstance?: any;
    monaco?: any;
    require?: any;
  }
}

/**
 * Retryable local AMD loader for Monaco (`public/vendor/monaco/vs/loader.js`).
 * Avoids `@monaco-editor/loader`'s permanent rejected-promise cache so learners can
 * retry cleanly after a transient offline or slow-connection failure (C13-06).
 */
export function loadLocalMonaco(
  vsPath: string = MONACO_LOCAL_VS_PATH,
  timeoutMs: number = DEFAULT_EDITOR_LOAD_TIMEOUT_MS,
): Promise<any> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('SSR'));
  }
  if (window.__gamMonacoInstance) {
    return Promise.resolve(window.__gamMonacoInstance);
  }
  if (window.monaco?.editor) {
    window.__gamMonacoInstance = window.monaco;
    return Promise.resolve(window.monaco);
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    let scriptEl: HTMLScriptElement | null = null;

    const finish = (ok: boolean, val: any) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (!ok && scriptEl && scriptEl.parentNode) {
        scriptEl.parentNode.removeChild(scriptEl);
      }
      if (ok) resolve(val);
      else reject(val);
    };

    const timer = window.setTimeout(() => {
      finish(false, new Error('EDITOR_LOAD_TIMEOUT'));
    }, Math.max(200, timeoutMs));

    const bootAmd = () => {
      try {
        const amdRequire = window.require;
        if (!amdRequire || typeof amdRequire.config !== 'function') {
          finish(false, new Error('EDITOR_AMD_LOADER_MISSING'));
          return;
        }
        amdRequire.config({ paths: { vs: vsPath } });
        amdRequire(
          ['vs/editor/editor.main'],
          (monacoMod: any) => {
            const monacoApi = monacoMod?.editor ? monacoMod : window.monaco;
            if (monacoApi?.editor) {
              window.__gamMonacoInstance = monacoApi;
              finish(true, monacoApi);
            } else {
              finish(false, new Error('EDITOR_API_UNAVAILABLE'));
            }
          },
          (err: unknown) => {
            finish(false, err instanceof Error ? err : new Error('EDITOR_MODULE_LOAD_ERROR'));
          },
        );
      } catch (err) {
        finish(false, err instanceof Error ? err : new Error('EDITOR_BOOT_ERROR'));
      }
    };

    if (window.require && typeof window.require.config === 'function') {
      bootAmd();
      return;
    }

    scriptEl = document.createElement('script');
    scriptEl.src = `${vsPath.replace(/\/$/, '')}/loader.js`;
    scriptEl.async = true;
    scriptEl.dataset.gamMonacoLoader = 'true';
    scriptEl.onload = () => bootAmd();
    scriptEl.onerror = () => finish(false, new Error('EDITOR_SCRIPT_LOAD_ERROR'));
    document.head.appendChild(scriptEl);
  });
}

export default function ResilientPythonEditor({
  value,
  onChange,
  vsPath = MONACO_LOCAL_VS_PATH,
  loadTimeoutMs = DEFAULT_EDITOR_LOAD_TIMEOUT_MS,
  loadMonacoOverride,
  monacoComponentOverride,
}: ResilientPythonEditorProps) {
  const [mode, setMode] = useState<EditorMode>('loading');
  const [fallbackReason, setFallbackReason] = useState<EditorFallbackReason | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [MonacoEditorComp, setMonacoEditorComp] = useState<React.ComponentType<any> | null>(
    () => monacoComponentOverride ?? null,
  );
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    setMode('loading');
    setFallbackReason(null);

    const loaderFn = loadMonacoOverride ?? loadLocalMonaco;
    loaderFn(vsPath, loadTimeoutMs)
      .then(async (monacoApi) => {
        if (cancelled) return;
        if (monacoComponentOverride) {
          setMonacoEditorComp(() => monacoComponentOverride);
          setMode('monaco');
          return;
        }
        const reactMonaco = await import('@monaco-editor/react');
        if (cancelled) return;
        reactMonaco.loader.config({ monaco: monacoApi });
        setMonacoEditorComp(() => reactMonaco.default);
        setMode('monaco');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : '';
        setFallbackReason(msg.includes('TIMEOUT') ? 'timeout' : 'load-error');
        setMode('fallback');
      });

    return () => {
      cancelled = true;
    };
  }, [attempt, vsPath, loadTimeoutMs, loadMonacoOverride, monacoComponentOverride]);

  const handleRetry = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);

  const handleSwitchToBasic = useCallback(() => {
    setFallbackReason('manual');
    setMode('fallback');
  }, []);

  const handleTextareaKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        const el = e.currentTarget;
        const start = el.selectionStart;
        const end = el.selectionEnd;
        if (e.shiftKey) {
          const before = value.slice(0, start);
          const lineStart = before.lastIndexOf('\n') + 1;
          const linePrefix = value.slice(lineStart, start);
          const spacesToRemove = linePrefix.startsWith('    ')
            ? 4
            : linePrefix.startsWith('  ')
              ? 2
              : linePrefix.startsWith('\t')
                ? 1
                : 0;
          if (spacesToRemove > 0) {
            const next = value.slice(0, lineStart) + value.slice(lineStart + spacesToRemove);
            onChange(next);
            window.requestAnimationFrame(() => {
              el.selectionStart = Math.max(lineStart, start - spacesToRemove);
              el.selectionEnd = Math.max(lineStart, end - spacesToRemove);
            });
          }
        } else {
          const next = value.slice(0, start) + '    ' + value.slice(end);
          onChange(next);
          window.requestAnimationFrame(() => {
            el.selectionStart = start + 4;
            el.selectionEnd = start + 4;
          });
        }
      }
    },
    [value, onChange],
  );

  if (mode === 'monaco' && MonacoEditorComp) {
    return (
      <div className="h-full w-full flex flex-col" data-testid="python-monaco-editor">
        <MonacoEditorComp
          height="100%"
          defaultLanguage="python"
          theme="vs-dark"
          value={value}
          onChange={(v: string | undefined) => onChange(v ?? '')}
          options={{
            fontSize: 15,
            minimap: { enabled: false },
            padding: { top: 15 },
            automaticLayout: true,
            scrollBeyondLastLine: false,
            lineNumbers: 'on',
            fontFamily: 'monospace',
          }}
        />
      </div>
    );
  }

  if (mode === 'loading') {
    return (
      <div
        className="h-full min-h-[300px] w-full flex flex-col items-center justify-center gap-3 bg-slate-950 text-slate-300 px-4 text-center"
        data-testid="python-editor-loading"
        role="status"
        aria-live="polite"
      >
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-400" aria-hidden="true" />
          <span>Loading Python code editor...</span>
        </div>
        <p className="text-xs text-slate-400 max-w-sm">
          If your connection is slow or offline, this switches automatically to the lightweight basic editor without losing your code.
        </p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={handleSwitchToBasic}
          data-testid="python-editor-use-basic"
          className="h-9 px-3 text-xs bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800 hover:text-white"
        >
          <Code2 className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
          Use basic editor now
        </Button>
      </div>
    );
  }

  const reasonText =
    fallbackReason === 'timeout'
      ? 'Rich editor timed out while loading.'
      : fallbackReason === 'manual'
        ? 'Basic editor selected.'
        : 'Rich editor assets could not load.';

  return (
    <div className="h-full min-h-[300px] w-full flex flex-col bg-[#1e1e1e]" data-testid="python-fallback-editor-wrapper">
      <div
        data-testid="python-editor-fallback-banner"
        role="status"
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-amber-950/70 border-b border-amber-700/60 text-amber-100 text-xs"
      >
        <div className="flex items-center gap-2 min-w-0">
          <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" aria-hidden="true" />
          <span className="leading-snug">
            <strong>Basic editor active:</strong> {reasonText} Your code is safe, saved locally, and ready to edit or run.
          </span>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={handleRetry}
          data-testid="python-editor-retry"
          className="h-8 px-2.5 text-xs bg-amber-900/60 border-amber-600/70 text-amber-50 hover:bg-amber-800 hover:text-white shrink-0"
        >
          <RefreshCw className="h-3 w-3 mr-1" aria-hidden="true" />
          Retry rich editor
        </Button>
      </div>
      <textarea
        ref={textareaRef}
        aria-label="Python code editor"
        data-testid="python-fallback-editor"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleTextareaKeyDown}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        className="flex-1 w-full min-h-[260px] resize-none bg-[#1e1e1e] text-slate-100 font-mono text-sm sm:text-[15px] leading-relaxed p-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500"
        placeholder="# Write your Python code here..."
      />
    </div>
  );
}
