'use client';

/**
 * Step 5H Phase B — Shared Visual Execution Inspector (Python, Pseudocode, Art Studio).
 *
 * - Pure deterministic replay over an immutable `VisualExecutionTrace` (0 AI credits, 0 Firestore reads/writes).
 * - WCAG 2.2 AA/AAA touch targets (`min-h-[44px] min-w-[44px]`), keyboard navigation, visible focus,
 *   `aria-live="polite"` step narration, non-colour-only "Updated" badges, and 0 page-level horizontal overflow.
 * - Supports Predict → Execute → Observe → Explain → Apply with strict non-disclosure in deduction mode.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildDeterministicStepCaption,
  buildLowDataTraceTable,
  canAwardMasteryEvidence,
  checkPredictionCheckpointAlignment,
  clampStepIndex,
  evaluatePredictionCheckpoint,
  getCheckpointAttemptHistory,
  isTraceStale,
  recordCheckpointHintUsed,
  recordCheckpointWrongAttempt,
  type NarrationSyncEvent,
  type PredictionCheckpoint,
  type PredictionEvaluationResult,
  type VisualExecutionTrace,
} from '@/lib/coding-platform/visual-execution';

export interface VisualExecutionInspectorProps {
  /** Current learner source code (used for synchronised line highlighting and stale-trace detection). */
  sourceCode: string;
  /** Current learner stdin (used for stale-trace detection). */
  stdin?: string;
  /** Captured immutable visual execution trace (null before first run). */
  trace: VisualExecutionTrace | null;
  /** Optional Predict-Next-State checkpoint for guided discovery / deduction. */
  predictionCheckpoint?: PredictionCheckpoint;
  /** CX03-03: Stable lesson/activity/runtime scope key for persistent attempt history across Reset/Rerun/navigation. */
  assessmentScopeKey?: string;
  /** Optional narration synchronisation hook called whenever the active step changes. */
  onNarrationSync?: (event: NarrationSyncEvent) => void;
  /** Optional title for the inspector region. */
  title?: string;
}

const SPEEDS = [
  { id: 'slow', label: 'Slow', ms: 1200 },
  { id: 'normal', label: 'Normal', ms: 650 },
  { id: 'fast', label: 'Fast', ms: 280 },
] as const;

export function VisualExecutionInspector({
  sourceCode,
  stdin = '',
  trace,
  predictionCheckpoint,
  assessmentScopeKey,
  onNarrationSync,
  title = 'Visual Execution Inspector',
}: VisualExecutionInspectorProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedId, setSpeedId] = useState<'slow' | 'normal' | 'fast'>('normal');
  const [showLowDataTable, setShowLowDataTable] = useState(false);

  const assessmentKey = predictionCheckpoint
    ? `${assessmentScopeKey ?? trace?.language ?? 'default'}::${predictionCheckpoint.id}::${predictionCheckpoint.questionVersion ?? 'v1'}::${predictionCheckpoint.opportunityId ?? 'initial'}`
    : '';

  // Prediction checkpoint state (attempt history persists across Reset/Replay/Rerun/remount via session store; zero Firestore writes)
  const [predictionInput, setPredictionInput] = useState('');
  const [predictionHintsUsed, setPredictionHintsUsed] = useState(() =>
    assessmentKey ? getCheckpointAttemptHistory(assessmentKey).hintsUsed : false,
  );
  const [wrongAttempts, setWrongAttempts] = useState(() =>
    assessmentKey ? getCheckpointAttemptHistory(assessmentKey).wrongAttempts : 0,
  );
  const [predictionResult, setPredictionResult] = useState<PredictionEvaluationResult | null>(null);

  const playTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const totalFrames = trace?.frames.length ?? 0;
  const stale = useMemo(() => isTraceStale(trace, sourceCode, stdin), [trace, sourceCode, stdin]);
  const checkpointAlignment = useMemo(
    () =>
      predictionCheckpoint && trace
        ? checkPredictionCheckpointAlignment(predictionCheckpoint, trace)
        : { aligned: true },
    [predictionCheckpoint, trace],
  );
  const isCheckpointActive = Boolean(predictionCheckpoint && checkpointAlignment.aligned);

  // DB4: Compute the highest navigable step — NEVER allow scrubber, End key, Play, or direct jump past an unanswered deduction checkpoint.
  const isDeductionCheckpointPending = Boolean(
    isCheckpointActive &&
      predictionCheckpoint &&
      (predictionCheckpoint.interactionMode ?? 'deduction') === 'deduction' &&
      !predictionResult?.passed &&
      totalFrames > 0,
  );
  const maxAllowedStep = isDeductionCheckpointPending
    ? clampStepIndex(predictionCheckpoint!.targetStepIndex, totalFrames)
    : Math.max(0, totalFrames - 1);
  const safeIndex = Math.min(clampStepIndex(stepIndex, totalFrames), maxAllowedStep);
  const activeFrame = totalFrames > 0 && trace ? trace.frames[safeIndex] : null;
  const masteryEligible = useMemo(() => canAwardMasteryEvidence(trace, stale), [trace, stale]);

  // Sync persistent attempt history when switching checkpoints/scopes, NEVER wiping prior wrong attempts or hints on Rerun/Reset (CX03-03)
  const sessionId = trace?.executionSessionId ?? '';
  useEffect(() => {
    setStepIndex(0);
    setIsPlaying(false);
    setPredictionInput('');
    setPredictionResult(null);
    if (assessmentKey) {
      const hist = getCheckpointAttemptHistory(assessmentKey);
      setPredictionHintsUsed(hist.hintsUsed);
      setWrongAttempts(hist.wrongAttempts);
    } else {
      setPredictionHintsUsed(false);
      setWrongAttempts(0);
    }
  }, [sessionId, assessmentKey]);

  const stopPlayback = useCallback(() => {
    if (playTimerRef.current) {
      clearInterval(playTimerRef.current);
      playTimerRef.current = null;
    }
    setIsPlaying(false);
  }, []);

  useEffect(() => stopPlayback, [stopPlayback]);

  // Check whether the current step is gated by an unsolved deduction prediction checkpoint
  const isPredictionLockedAtCurrentStep = Boolean(
    isDeductionCheckpointPending &&
      activeFrame &&
      activeFrame.stepIndex === predictionCheckpoint!.targetStepIndex,
  );

  // Playback interval (stops automatically at maxAllowedStep or when hitting a locked prediction checkpoint)
  useEffect(() => {
    if (!isPlaying || totalFrames <= 1) return;
    if (isPredictionLockedAtCurrentStep || safeIndex >= maxAllowedStep) {
      stopPlayback();
      return;
    }
    const speedMs = SPEEDS.find((s) => s.id === speedId)?.ms ?? 650;
    playTimerRef.current = setInterval(() => {
      setStepIndex((prev) => {
        const next = Math.min(prev + 1, maxAllowedStep);
        if (next >= maxAllowedStep) {
          stopPlayback();
        }
        return next;
      });
    }, speedMs);
    return () => {
      if (playTimerRef.current) {
        clearInterval(playTimerRef.current);
        playTimerRef.current = null;
      }
    };
  }, [isPlaying, speedId, totalFrames, isPredictionLockedAtCurrentStep, safeIndex, maxAllowedStep, stopPlayback]);

  const activeCaption = useMemo(() => {
    if (!activeFrame) return 'Run your code to inspect step-by-step execution.';
    if (isPredictionLockedAtCurrentStep) {
      return 'Prediction checkpoint reached — submit your prediction before inspecting this step.';
    }
    return buildDeterministicStepCaption(activeFrame);
  }, [activeFrame, isPredictionLockedAtCurrentStep]);

  // Fire narration synchronisation hook when active frame changes
  useEffect(() => {
    if (!trace || !activeFrame || !onNarrationSync) return;
    onNarrationSync({
      executionSessionId: trace.executionSessionId,
      stepIndex: activeFrame.stepIndex,
      line: activeFrame.line,
      eventKind: activeFrame.eventKind,
      caption: activeCaption,
    });
  }, [trace, activeFrame, activeCaption, onNarrationSync]);

  const handleStepBack = useCallback(() => {
    stopPlayback();
    setStepIndex((prev) => clampStepIndex(prev - 1, totalFrames));
  }, [stopPlayback, totalFrames]);

  const handleStepForward = useCallback(() => {
    stopPlayback();
    if (isPredictionLockedAtCurrentStep) return;
    setStepIndex((prev) => Math.min(clampStepIndex(prev + 1, totalFrames), maxAllowedStep));
  }, [stopPlayback, totalFrames, isPredictionLockedAtCurrentStep, maxAllowedStep]);

  const handleReset = useCallback(() => {
    // CX03-03: Navigation Reset returns to step 0 and stops playback ONLY; it MUST NOT erase prior wrong attempts or hint exposure.
    stopPlayback();
    setStepIndex(0);
    setPredictionInput('');
    setPredictionResult(null);
  }, [stopPlayback]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      e.target instanceof HTMLSelectElement
    ) {
      return;
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      handleStepForward();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      handleStepBack();
    } else if (e.key === 'Home') {
      e.preventDefault();
      handleReset();
    } else if (e.key === 'End' && totalFrames > 0) {
      e.preventDefault();
      stopPlayback();
      // DB4: Never jump past an unanswered deduction checkpoint
      setStepIndex(maxAllowedStep);
    } else if (e.key === ' ' && totalFrames > 1) {
      e.preventDefault();
      if (isPlaying) stopPlayback();
      else if (!isPredictionLockedAtCurrentStep && safeIndex < maxAllowedStep) setIsPlaying(true);
    }
  };

  const handleCheckPrediction = () => {
    if (!predictionCheckpoint) return;
    const hist = assessmentKey ? getCheckpointAttemptHistory(assessmentKey) : { wrongAttempts, hintsUsed: predictionHintsUsed, revealed: false };
    const res = evaluatePredictionCheckpoint(predictionCheckpoint, predictionInput, {
      hintsUsed: predictionHintsUsed || hist.hintsUsed,
      revealed: hist.revealed,
      trace,
      isStale: stale,
      priorWrongAttempts: Math.max(wrongAttempts, hist.wrongAttempts),
    });
    if (!res.passed && res.outcomeTier === 'needs-work') {
      const updated = assessmentKey ? recordCheckpointWrongAttempt(assessmentKey) : { wrongAttempts: wrongAttempts + 1 };
      setWrongAttempts(updated.wrongAttempts);
    }
    setPredictionResult(res);
  };

  const codeLines = useMemo(() => sourceCode.replace(/\r\n/g, '\n').split('\n'), [sourceCode]);
  // DB4: Redact locked checkpoint step & hide all steps beyond it in Low-Data Table so Low-Data never leaks answers
  const lowDataTable = useMemo(() => {
    if (!trace) return '';
    if (!isDeductionCheckpointPending) return buildLowDataTraceTable(trace);
    const visibleFrames = trace.frames.slice(0, maxAllowedStep + 1).map((f) =>
      f.stepIndex === maxAllowedStep
        ? { ...f, locals: [], stdoutDelta: undefined, label: '[Prediction checkpoint — submit answer to reveal]' }
        : f,
    );
    return buildLowDataTraceTable({ ...trace, frames: visibleFrames });
  }, [trace, isDeductionCheckpointPending, maxAllowedStep]);

  return (
    <section
      aria-label={title}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      data-testid="visual-execution-inspector"
      data-trace-status={trace?.status ?? 'empty'}
      data-evidence-trust={trace?.evidenceTrust ?? 'none'}
      data-trace-stale={stale ? 'true' : 'false'}
      data-mastery-eligible={masteryEligible ? 'true' : 'false'}
      data-active-step={safeIndex}
      className="min-w-0 max-w-full rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:ring-offset-2"
    >
      {/* Header + Status Badges */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <div className="min-w-0">
          <h3 className="text-sm font-extrabold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-600">
            Predict → Execute → Observe → Explain → Apply · Replay is deterministic over captured snapshots
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {trace && (
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                trace.status === 'complete' && !stale
                  ? 'bg-emerald-100 text-emerald-900'
                  : 'bg-amber-100 text-amber-950'
              }`}
            >
              {stale ? 'Stale trace' : `Status: ${trace.status}`}
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowLowDataTable((v) => !v)}
            aria-pressed={showLowDataTable}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-600"
          >
            {showLowDataTable ? 'Visual View' : 'Low-Data Table'}
          </button>
        </div>
      </div>

      {/* Stale & Non-Complete Trace Banners */}
      {trace && stale && (
        <div
          role="alert"
          data-testid="stale-trace-banner"
          className="mt-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950"
        >
          Source or input edited — displayed trace is stale. Re-run your code to inspect updated execution (prediction and mastery credit are paused until re-run).
        </div>
      )}
      {trace && trace.status !== 'complete' && (
        <div
          role="status"
          data-testid="partial-trace-banner"
          className="mt-3 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-950"
        >
          Partial trace ({trace.status}): {trace.truncatedReason || 'Execution did not complete normally.'} Partial traces cannot count as complete execution or mastery evidence.
        </div>
      )}
      {trace && !stale && predictionCheckpoint && !checkpointAlignment.aligned && (
        <div
          role="status"
          data-testid="checkpoint-suspended-banner"
          className="mt-3 rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-950"
        >
          {checkpointAlignment.message || 'Exploring modified program — starter prediction checkpoint is paused.'}
        </div>
      )}
      {trace?.nonDeterministicSources && trace.nonDeterministicSources.length > 0 && (
        <div
          role="note"
          className="mt-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs text-sky-950"
        >
          Note: This program uses non-deterministic module(s) ({trace.nonDeterministicSources.join(', ')}). Stepping replays this captured run deterministically, while new runs may produce different values.
        </div>
      )}

      {/* Stepper Controls Bar (all >= 44x44px) */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleReset}
            disabled={totalFrames === 0}
            aria-label="Reset to first step"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-indigo-600"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={handleStepBack}
            disabled={totalFrames === 0 || safeIndex <= 0}
            aria-label="Step Back"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-indigo-600"
          >
            Back
          </button>
          <button
            type="button"
            onClick={() => (isPlaying ? stopPlayback() : setIsPlaying(true))}
            disabled={totalFrames <= 1 || isPredictionLockedAtCurrentStep}
            aria-label={isPlaying ? 'Pause playback' : 'Play execution'}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:ring-offset-1"
          >
            {isPlaying ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            onClick={handleStepForward}
            disabled={totalFrames === 0 || safeIndex >= totalFrames - 1 || isPredictionLockedAtCurrentStep}
            aria-label="Step Forward"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-indigo-300 bg-white px-3 py-2 text-xs font-bold text-indigo-900 hover:bg-indigo-50 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-indigo-600"
          >
            Next
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-slate-700" data-testid="step-counter">
            {totalFrames > 0 ? `Step ${safeIndex + 1} of ${totalFrames}` : 'No trace yet'}
          </span>
          <label className="sr-only" htmlFor="vex-speed-select">
            Playback speed
          </label>
          <select
            id="vex-speed-select"
            value={speedId}
            onChange={(e) => setSpeedId(e.target.value as 'slow' | 'normal' | 'fast')}
            className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-600"
          >
            {SPEEDS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Scrubber */}
      {totalFrames > 1 && (
        <div className="mt-2 px-1">
          <label htmlFor="vex-step-scrubber" className="sr-only">
            Scrub execution step
          </label>
          <input
            id="vex-step-scrubber"
            type="range"
            min={0}
            max={maxAllowedStep}
            value={safeIndex}
            disabled={maxAllowedStep === 0}
            onChange={(e) => {
              stopPlayback();
              setStepIndex(Math.min(clampStepIndex(Number(e.target.value), totalFrames), maxAllowedStep));
            }}
            className="h-11 w-full cursor-pointer accent-indigo-600"
          />
        </div>
      )}

      {/* Deterministic Step Caption (aria-live) */}
      <div
        role="status"
        aria-live="polite"
        data-testid="step-caption"
        className="mt-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-950"
      >
        {activeCaption}
      </div>

      {/* Prediction Checkpoint Panel (Predict → Execute → Observe → Explain → Apply) */}
      {isCheckpointActive && predictionCheckpoint && activeFrame && activeFrame.stepIndex === predictionCheckpoint.targetStepIndex && (
        <div
          data-testid="prediction-checkpoint"
          className="mt-3 rounded-xl border-2 border-indigo-300 bg-indigo-50/70 p-3 text-xs"
        >
          <p className="font-extrabold text-indigo-950">Predict Next State</p>
          <p className="mt-1 font-medium text-slate-800">{predictionCheckpoint.prompt}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <label htmlFor="vex-prediction-input" className="sr-only">
              Your prediction
            </label>
            <input
              id="vex-prediction-input"
              type="text"
              value={predictionInput}
              onChange={(e) => setPredictionInput(e.target.value)}
              placeholder="Enter your prediction…"
              className="min-h-[44px] min-w-[160px] flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
            <button
              type="button"
              onClick={handleCheckPrediction}
              disabled={!predictionInput.trim()}
              className="min-h-[44px] min-w-[44px] rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            >
              Check Prediction
            </button>
            <button
              type="button"
              onClick={() => {
                if (assessmentKey) recordCheckpointHintUsed(assessmentKey);
                setPredictionHintsUsed(true);
              }}
              className="min-h-[44px] min-w-[44px] rounded-xl border border-indigo-300 bg-white px-3 py-2 text-xs font-bold text-indigo-900 hover:bg-indigo-50 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            >
              Show Hint
            </button>
          </div>
          {predictionHintsUsed && (
            <p className="mt-2 rounded-lg bg-white px-2.5 py-1.5 text-xs text-slate-700" data-testid="prediction-hint">
              Hint: {predictionCheckpoint.hint}
            </p>
          )}
          {predictionResult && (
            <div
              role="status"
              data-testid="prediction-result"
              data-outcome-tier={predictionResult.outcomeTier}
              className={`mt-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                predictionResult.passed ? 'bg-emerald-100 text-emerald-950' : 'bg-amber-100 text-amber-950'
              }`}
            >
              <p>{predictionResult.outcomeLabel}</p>
              <p className="mt-0.5 font-normal">{predictionResult.feedback}</p>
            </div>
          )}
        </div>
      )}

      {/* Main Content: Low-Data Table OR Responsive 2-Column Visual View */}
      {showLowDataTable && trace ? (
        <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-slate-950 p-3">
          <pre
            data-testid="low-data-trace-table"
            className="whitespace-pre font-mono text-[11px] leading-relaxed text-slate-100"
          >
            {lowDataTable}
          </pre>
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-12">
          {/* Left: Synchronised Code Panel */}
          <div className="min-w-0 overflow-x-auto rounded-xl border border-slate-200 bg-slate-950 p-3 lg:col-span-6">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Synchronised Code ({trace?.language ?? 'source'})
            </p>
            <ol className="space-y-0.5 font-mono text-xs text-slate-100">
              {codeLines.map((lineText, idx) => {
                const lineNum = idx + 1;
                const isActive = activeFrame?.line === lineNum;
                return (
                  <li
                    key={lineNum}
                    aria-current={isActive ? 'step' : undefined}
                    data-active-line={isActive ? 'true' : 'false'}
                    className={`flex items-start gap-2 rounded px-1.5 py-0.5 ${
                      isActive ? 'bg-indigo-600/40 font-bold text-white ring-1 ring-indigo-400' : ''
                    }`}
                  >
                    <span className="w-6 shrink-0 select-none text-right text-slate-400">{lineNum}</span>
                    <span className="whitespace-pre">{lineText || ' '}</span>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Right: Variables, Value Snapshots, Control Flow & Call Stack */}
          <div className="min-w-0 space-y-3 lg:col-span-6">
            {/* Variables & Scope */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3" data-testid="variables-panel">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  Variables (Active Scope)
                </h4>
                {!isPredictionLockedAtCurrentStep && activeFrame?.controlFlow?.iteration !== undefined && (
                  <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-900">
                    Iteration {activeFrame.controlFlow.iteration}
                    {activeFrame.controlFlow.maxIterationsHint ? ` of ${activeFrame.controlFlow.maxIterationsHint}` : ''}
                  </span>
                )}
              </div>

              {isPredictionLockedAtCurrentStep ? (
                <p className="mt-2 text-xs text-slate-600" data-testid="variables-hidden-for-prediction">
                  Hidden until you submit your prediction for this step.
                </p>
              ) : !activeFrame || activeFrame.locals.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">No local variables in scope at this step.</p>
              ) : (
                <ul className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {activeFrame.locals.map((v) => (
                    <li
                      key={v.name}
                      data-var-name={v.name}
                      data-var-changed={v.changed ? 'true' : 'false'}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                        v.changed ? 'border-indigo-400 bg-indigo-50' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="font-mono font-bold text-slate-900">{v.name}</span>
                        <div className="flex items-center gap-1">
                          <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                            {v.typeTag}
                          </span>
                          {v.refId && (
                            <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-900">
                              {v.refId}
                            </span>
                          )}
                          {v.changed && (
                            <span className="rounded bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                              Updated
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="mt-1 break-all font-mono text-[11px] text-slate-800">{v.valuePreview}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Collections (Explicitly Labelled Value Snapshot) */}
            {!isPredictionLockedAtCurrentStep && activeFrame?.collectionViews && activeFrame.collectionViews.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3" data-testid="collections-panel">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  Collections (Value Snapshot)
                </h4>
                <div className="mt-2 space-y-2">
                  {activeFrame.collectionViews.map((col) => (
                    <div key={col.name} className="rounded-lg border border-slate-200 bg-white p-2">
                      <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                        <span className="font-mono font-bold text-slate-900">
                          {col.name} ({col.kind}, len={col.totalLength})
                        </span>
                        <span className="text-[10px] font-semibold text-slate-600">
                          Value Snapshot{col.refId ? ` · ${col.refId}` : ''}
                        </span>
                      </div>
                      <div className="mt-1.5 flex gap-1 overflow-x-auto pb-1">
                        {col.entries.map((entry) => (
                          <div
                            key={entry.key}
                            className={`shrink-0 rounded border px-2 py-1 text-center font-mono text-[11px] ${
                              entry.highlighted
                                ? 'border-indigo-400 bg-indigo-50 font-bold text-indigo-950'
                                : 'border-slate-200 bg-slate-50 text-slate-800'
                            }`}
                          >
                            <div className="text-[10px] text-slate-500">[{entry.key}]</div>
                            <div>{entry.valuePreview}</div>
                          </div>
                        ))}
                        {col.truncated && (
                          <div className="shrink-0 rounded border border-dashed border-slate-300 px-2 py-1 text-[11px] text-slate-500">
                            … (+{col.totalLength - col.entries.length} more)
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Call Stack */}
            {!isPredictionLockedAtCurrentStep && activeFrame && activeFrame.callStack.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3" data-testid="callstack-panel">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  Call Stack ({activeFrame.callStack.length})
                </h4>
                <ol className="mt-1.5 space-y-1">
                  {activeFrame.callStack.map((sf, idx) => (
                    <li
                      key={`${sf.fnName}-${sf.depth}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-[11px] text-slate-800"
                    >
                      <span>
                        {sf.fnName}({sf.argsPreview})
                      </span>
                      {sf.returnPreview !== undefined && !isPredictionLockedAtCurrentStep && (
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900">
                          returns {sf.returnPreview}
                        </span>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

export default VisualExecutionInspector;
