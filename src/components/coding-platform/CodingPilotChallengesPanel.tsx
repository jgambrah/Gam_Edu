'use client';

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Lightbulb,
  Loader2,
  Play,
  RotateCcw,
  Square,
  Terminal,
  XCircle,
} from 'lucide-react';
import {
  CODING_PLATFORM_PILOT_CHALLENGES,
  type CodingPilotChallenge,
} from '@/lib/coding-platform/pilot-challenges';
import { formatFriendlyCodingError } from '@/lib/coding-platform/execution-contract';
import { outputMatches, runPython, stopPython } from '@/lib/python-runner';
import { runPseudocode } from '@/lib/pseudocode-runner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { PythonRuntimeStatusBanner } from './PythonRuntimeStatusBanner';

type Mode = 'python' | 'pseudocode';

interface TestRunOutcome {
  label: string;
  stdin: string;
  expectedStdout: string;
  actualStdout: string;
  passed: boolean;
  error?: string;
}

export function CodingPilotChallengesPanel() {
  const [selectedId, setSelectedId] = useState<string>(CODING_PLATFORM_PILOT_CHALLENGES[0].id);
  const challenge: CodingPilotChallenge = useMemo(
    () => CODING_PLATFORM_PILOT_CHALLENGES.find((c) => c.id === selectedId) ?? CODING_PLATFORM_PILOT_CHALLENGES[0],
    [selectedId],
  );

  const [mode, setMode] = useState<Mode>('python');
  const [code, setCode] = useState<string>(challenge.pythonStarter);
  const [running, setRunning] = useState(false);
  const [activeRunId, setActiveRunId] = useState<number | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('Edit the buggy starter code, then click Run & Check.');
  const [testResults, setTestResults] = useState<TestRunOutcome[] | null>(null);
  const [friendlyErr, setFriendlyErr] = useState<string | null>(null);

  const selectChallenge = (next: CodingPilotChallenge, nextMode: Mode = mode) => {
    stopPython();
    setSelectedId(next.id);
    setMode(nextMode);
    setCode(nextMode === 'python' ? next.pythonStarter : next.pseudocodeStarter);
    setRunning(false);
    setActiveRunId(null);
    setTestResults(null);
    setFriendlyErr(null);
    setStatusMessage('Starter loaded — predict the bug, fix the code, then click Run & Check.');
  };

  const switchMode = (nextMode: Mode) => {
    selectChallenge(challenge, nextMode);
  };

  const handleReset = () => {
    stopPython();
    setCode(mode === 'python' ? challenge.pythonStarter : challenge.pseudocodeStarter);
    setRunning(false);
    setActiveRunId(null);
    setTestResults(null);
    setFriendlyErr(null);
    setStatusMessage('Reset to starter code — click Run & Check to test.');
  };

  const handleStop = () => {
    stopPython();
    setRunning(false);
    setActiveRunId(null);
    setStatusMessage('Execution stopped by user.');
  };

  const handleRunAndCheck = async () => {
    setRunning(true);
    setFriendlyErr(null);
    setTestResults(null);
    setStatusMessage(`Running ${challenge.publicTests.length} public test case(s)…`);

    const outcomes: TestRunOutcome[] = [];
    let firstErr: string | null = null;

    for (const tc of challenge.publicTests) {
      if (mode === 'python') {
        const res = await runPython(code, {
          stdin: tc.stdin,
          strictInput: true,
          timeoutMs: 6000,
          preStartTimeoutMs: 25000,
          onRunId: (id) => setActiveRunId(id),
        });
        const actual = res.output ?? '';
        const err = res.ok ? undefined : res.error;
        if (err && !firstErr) firstErr = err;
        outcomes.push({
          label: tc.name,
          stdin: tc.stdin,
          expectedStdout: tc.expectedStdout,
          actualStdout: actual,
          passed: res.ok && outputMatches(actual, tc.expectedStdout),
          error: err,
        });
        if (res.stoppedByUser) {
          setStatusMessage('Execution stopped by user.');
          break;
        }
      } else {
        const res = runPseudocode(code, tc.stdin);
        const actual = res.output.join('\n');
        const err = res.ok ? undefined : res.error;
        if (err && !firstErr) firstErr = err;
        outcomes.push({
          label: tc.name,
          stdin: tc.stdin,
          expectedStdout: tc.expectedStdout,
          actualStdout: actual,
          passed: res.ok && outputMatches(actual, tc.expectedStdout),
          error: err,
        });
      }
    }

    setTestResults(outcomes);
    if (firstErr) {
      const diag = formatFriendlyCodingError(firstErr);
      setFriendlyErr(diag ? `${diag.headline} ${diag.explanation} Tip: ${diag.fixHint}` : firstErr);
    }
    const passedCount = outcomes.filter((o) => o.passed).length;
    setStatusMessage(
      passedCount === challenge.publicTests.length
        ? `All ${passedCount}/${challenge.publicTests.length} practice tests passed!`
        : `${passedCount}/${challenge.publicTests.length} tests passed — review the expected output and debug your code.`,
    );
    setRunning(false);
    setActiveRunId(null);
  };

  const allPassed =
    testResults !== null &&
    testResults.length === challenge.publicTests.length &&
    testResults.every((t) => t.passed);

  return (
    <div className="space-y-5 rounded-3xl border border-slate-800 bg-slate-900/60 p-5 text-slate-100">
      {/* Pilot selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
            <Code2 className="h-5 w-5 text-indigo-400" />
            Guided Coding Pilot Challenges
          </h2>
          <p className="text-xs text-slate-300 mt-0.5">
            Predict, debug, and verify original Primary, JHS, and Advanced coding challenges in Python or Cambridge Pseudocode.
          </p>
        </div>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Coding pilot challenges">
          {CODING_PLATFORM_PILOT_CHALLENGES.map((item) => {
            const active = item.id === challenge.id;
            return (
              <Button
                key={item.id}
                type="button"
                size="sm"
                variant={active ? 'default' : 'outline'}
                onClick={() => selectChallenge(item)}
                className={
                  active
                    ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                    : 'border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800'
                }
              >
                {item.title}
              </Button>
            );
          })}
        </div>
      </div>

      {/* Learning cycle prompt */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-5 space-y-3 rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
          <div className="flex items-center justify-between gap-2">
            <Badge className="bg-indigo-600 text-white">{challenge.tierLabel}</Badge>
            <span className="text-xs text-slate-300">{challenge.conceptFocus}</span>
          </div>
          <h3 className="text-base font-bold text-white">{challenge.title}</h3>
          <p className="text-xs leading-relaxed text-slate-200">{challenge.understand}</p>

          <div className="rounded-xl border border-amber-500/30 bg-amber-950/30 p-3 text-xs text-amber-100">
            <span className="font-bold flex items-center gap-1.5 mb-1">
              <Lightbulb className="h-3.5 w-3.5 text-amber-300" /> Predict before running
            </span>
            {challenge.predictPrompt}
          </div>

          <div className="space-y-1.5 text-xs text-slate-300">
            <p><strong className="text-white">Experiment:</strong> {challenge.experimentHint}</p>
            <p><strong className="text-white">Debug tip:</strong> {challenge.debugTip}</p>
            <p><strong className="text-white">Explain:</strong> {challenge.explainPrompt}</p>
            <p><strong className="text-white">Master extension:</strong> {challenge.masterExtension}</p>
          </div>
        </div>

        {/* Editor & test runner */}
        <div className="lg:col-span-7 space-y-3 rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
          <PythonRuntimeStatusBanner isRunning={running} runId={activeRunId} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant={mode === 'python' ? 'default' : 'outline'}
                onClick={() => switchMode('python')}
                className={mode === 'python' ? 'bg-emerald-700 text-white hover:bg-emerald-600' : 'border-slate-700 text-slate-200'}
              >
                Python
              </Button>
              <Button
                type="button"
                size="sm"
                variant={mode === 'pseudocode' ? 'default' : 'outline'}
                onClick={() => switchMode('pseudocode')}
                className={mode === 'pseudocode' ? 'bg-violet-700 text-white hover:bg-violet-600' : 'border-slate-700 text-slate-200'}
              >
                Cambridge Pseudocode
              </Button>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={handleRunAndCheck}
                disabled={running}
                className="bg-indigo-600 text-white hover:bg-indigo-500"
              >
                {running ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Play className="mr-1.5 h-3.5 w-3.5" />}
                Run &amp; Check
              </Button>
              {running && mode === 'python' && (
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={handleStop}
                >
                  <Square className="mr-1.5 h-3.5 w-3.5" /> Stop
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleReset}
                className="border-slate-700 text-slate-200"
              >
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Reset
              </Button>
            </div>
          </div>

          <label htmlFor="coding-pilot-editor" className="sr-only">
            {challenge.title} {mode} code editor
          </label>
          <textarea
            id="coding-pilot-editor"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            rows={10}
            spellCheck={false}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-100 focus:border-indigo-400 focus:outline-none"
          />

          <div
            role="status"
            aria-live="polite"
            className={`rounded-xl border px-3 py-2 text-xs font-medium flex items-center justify-between gap-2 ${
              allPassed
                ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-100'
                : 'border-slate-700 bg-slate-900/80 text-slate-200'
            }`}
          >
            <span className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-indigo-300 shrink-0" />
              {statusMessage}
            </span>
            {testResults && (
              <span className="font-bold shrink-0">
                {allPassed ? 'Passed (Practice)' : 'Not yet'}
              </span>
            )}
          </div>

          {friendlyErr && (
            <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-xs text-rose-100">
              {friendlyErr}
            </div>
          )}

          {testResults && (
            <div className="space-y-2">
              {testResults.map((t, idx) => (
                <div
                  key={`${t.label}-${idx}`}
                  className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white flex items-center gap-1.5">
                      {t.passed ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                      ) : (
                        <XCircle className="h-4 w-4 text-rose-400" aria-hidden="true" />
                      )}
                      {t.label}
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                        t.passed ? 'bg-emerald-800 text-emerald-100' : 'bg-rose-900 text-rose-100'
                      }`}
                    >
                      {t.passed ? 'Passed' : 'Not yet'}
                    </span>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-2 font-mono text-[11px] text-slate-300 pt-1">
                    <div>Expected: <span className="text-emerald-300">{t.expectedStdout}</span></div>
                    <div>Got: <span className={t.passed ? 'text-emerald-300' : 'text-amber-300'}>{t.actualStdout || '(no output)'}</span></div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <p className="text-[11px] text-slate-400">
            Practice verification runs locally in your browser sandbox and provides formative feedback only.
          </p>
        </div>
      </div>
    </div>
  );
}
