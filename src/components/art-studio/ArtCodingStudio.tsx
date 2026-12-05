'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Code2,
  Download,
  Grid,
  Palette,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Square,
  StepForward,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  ART_PALETTE,
  ART_STUDIO_LIMITS,
  createInitialTurtleState,
  emitPseudocodeTurtle,
  emitPythonTurtleCode,
  executeArtProgram,
  gradeArtProgram,
  type ArtCommandNode,
  type ArtExecutionResult,
  type TurtleState,
} from '@/lib/art-studio/turtle-engine';
import {
  ART_STUDIO_PILOT_PROJECTS,
  type ArtPilotProject,
  type LearnerTier,
} from '@/lib/art-studio/pilot-projects';

function cloneProgram(nodes: ArtCommandNode[]): ArtCommandNode[] {
  return nodes.map((n) =>
    n.type === 'repeat' ? { ...n, body: cloneProgram(n.body) } : { ...n },
  );
}

let uidCounter = 1;
function nextId(prefix = 'cmd'): string {
  uidCounter += 1;
  return `${prefix}-${uidCounter}`;
}

/** Converts turtle coordinates (origin at center, +y up) to SVG coordinates (origin top-left, +y down). */
function toSvgX(x: number): number {
  return ART_STUDIO_LIMITS.canvasWidth / 2 + x;
}
function toSvgY(y: number): number {
  return ART_STUDIO_LIMITS.canvasHeight / 2 - y;
}

export interface ArtCodingStudioProps {
  initialProjectId?: string;
}

export function ArtCodingStudio({ initialProjectId }: ArtCodingStudioProps) {
  const initialProject =
    ART_STUDIO_PILOT_PROJECTS.find((p) => p.id === initialProjectId) ??
    ART_STUDIO_PILOT_PROJECTS[0];

  const [tierFilter, setTierFilter] = useState<'all' | LearnerTier>('all');
  const [selectedProject, setSelectedProject] = useState<ArtPilotProject>(initialProject);
  const [program, setProgram] = useState<ArtCommandNode[]>(() =>
    cloneProgram(initialProject.starterProgram),
  );
  const [showGrid, setShowGrid] = useState(true);
  const [codeTab, setCodeTab] = useState<'python' | 'pseudocode'>('python');
  const [statusMessage, setStatusMessage] = useState<string>('Ready. Click Run or Step to draw.');
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);

  // Playback / stepping state
  const [execResult, setExecResult] = useState<ArtExecutionResult>(() =>
    executeArtProgram(initialProject.starterProgram),
  );
  const [visibleSteps, setVisibleSteps] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const playTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPlayback = useCallback(() => {
    if (playTimerRef.current) {
      clearInterval(playTimerRef.current);
      playTimerRef.current = null;
    }
    setIsPlaying(false);
  }, []);

  useEffect(() => stopPlayback, [stopPlayback]);

  // Re-evaluate deterministic AST whenever program changes
  useEffect(() => {
    const res = executeArtProgram(program);
    setExecResult(res);
    setVisibleSteps(res.trace.length);
  }, [program]);

  const loadProject = (proj: ArtPilotProject) => {
    stopPlayback();
    setSelectedProject(proj);
    const next = cloneProgram(proj.starterProgram);
    setProgram(next);
    setExportFeedback(null);
    setStatusMessage(`Loaded project: ${proj.title}. Predict the result, then click Run or Step.`);
  };

  const handleRunAnimated = () => {
    stopPlayback();
    const res = executeArtProgram(program);
    setExecResult(res);
    if (!res.ok) {
      setStatusMessage(res.error ?? 'Program hit a safe resource limit.');
      setVisibleSteps(res.trace.length);
      return;
    }
    if (res.trace.length === 0) {
      setVisibleSteps(0);
      setStatusMessage('Add at least one drawing command, then click Run.');
      return;
    }
    // Respect reduced-motion preference by rendering immediately
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || res.trace.length > 180) {
      setVisibleSteps(res.trace.length);
      setStatusMessage(`Completed ${res.executedSteps} steps (${res.segments.length} lines drawn).`);
      return;
    }

    setVisibleSteps(0);
    setIsPlaying(true);
    setStatusMessage('Running drawing commands...');
    let current = 0;
    playTimerRef.current = setInterval(() => {
      current += 1;
      setVisibleSteps(current);
      if (current >= res.trace.length) {
        stopPlayback();
        setStatusMessage(`Completed ${res.executedSteps} steps (${res.segments.length} lines drawn).`);
      }
    }, Math.max(35, Math.min(260, Math.floor(1400 / res.trace.length))));
  };

  const handleStep = () => {
    stopPlayback();
    if (execResult.trace.length === 0) return;
    const next = visibleSteps >= execResult.trace.length ? 1 : visibleSteps + 1;
    setVisibleSteps(next);
    const step = execResult.trace[next - 1];
    if (step) {
      setStatusMessage(`Step ${next}/${execResult.trace.length}: ${step.label}${step.detail ? ` — ${step.detail}` : ''}`);
    }
  };

  const handleStop = () => {
    stopPlayback();
    setStatusMessage(`Stopped at step ${visibleSteps}/${execResult.trace.length}.`);
  };

  const handleReset = () => {
    stopPlayback();
    setVisibleSteps(0);
    setStatusMessage('Canvas reset to origin (0, 0). Click Run or Step to draw.');
  };

  const handleRestoreStarter = () => {
    stopPlayback();
    setProgram(cloneProgram(selectedProject.starterProgram));
    setStatusMessage(`Restored starter blocks for ${selectedProject.title}.`);
  };

  const handleExportPng = () => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = ART_STUDIO_LIMITS.canvasWidth * 2;
      canvas.height = ART_STUDIO_LIMITS.canvasHeight * 2;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        setExportFeedback('Export unavailable: 2D canvas context not supported.');
        return;
      }
      ctx.scale(2, 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, ART_STUDIO_LIMITS.canvasWidth, ART_STUDIO_LIMITS.canvasHeight);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const seg of visibleSegments) {
        ctx.strokeStyle = seg.color;
        ctx.lineWidth = seg.width;
        ctx.beginPath();
        ctx.moveTo(toSvgX(seg.from.x), toSvgY(seg.from.y));
        ctx.lineTo(toSvgX(seg.to.x), toSvgY(seg.to.y));
        ctx.stroke();
      }
      const url = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.download = `gam-edu-art-${selectedProject.id}.png`;
      link.href = url;
      link.click();
      setExportFeedback('Exported PNG image cleanly to your device.');
    } catch {
      setExportFeedback('PNG export failed in this browser environment.');
    }
  };

  // Block editor mutations (top-level and inside repeat loops)
  const addCommand = (type: ArtCommandNode['type']) => {
    let node: ArtCommandNode;
    switch (type) {
      case 'forward':
        node = { id: nextId('fwd'), type: 'forward', steps: 80 };
        break;
      case 'backward':
        node = { id: nextId('bwd'), type: 'backward', steps: 60 };
        break;
      case 'turnRight':
        node = { id: nextId('tr'), type: 'turnRight', degrees: 90 };
        break;
      case 'turnLeft':
        node = { id: nextId('tl'), type: 'turnLeft', degrees: 90 };
        break;
      case 'penUp':
        node = { id: nextId('pu'), type: 'penUp' };
        break;
      case 'penDown':
        node = { id: nextId('pd'), type: 'penDown' };
        break;
      case 'setColor':
        node = { id: nextId('col'), type: 'setColor', color: '#16A34A' };
        break;
      case 'setWidth':
        node = { id: nextId('w'), type: 'setWidth', width: 4 };
        break;
      case 'goto':
        node = { id: nextId('gt'), type: 'goto', x: 0, y: 0 };
        break;
      case 'setHeading':
        node = { id: nextId('hd'), type: 'setHeading', degrees: 0 };
        break;
      case 'clear':
        node = { id: nextId('clr'), type: 'clear' };
        break;
      case 'repeat':
        node = {
          id: nextId('rep'),
          type: 'repeat',
          times: 4,
          body: [
            { id: nextId('fwd'), type: 'forward', steps: 80 },
            { id: nextId('tl'), type: 'turnLeft', degrees: 90 },
          ],
        };
        break;
    }
    setProgram((prev) => [...prev, node]);
  };

  const updateNodeById = (
    nodes: ArtCommandNode[],
    id: string,
    updater: (node: ArtCommandNode) => ArtCommandNode,
  ): ArtCommandNode[] =>
    nodes.map((n) => {
      if (n.id === id) return updater(n);
      if (n.type === 'repeat') return { ...n, body: updateNodeById(n.body, id, updater) };
      return n;
    });

  const removeNodeById = (nodes: ArtCommandNode[], id: string): ArtCommandNode[] =>
    nodes
      .filter((n) => n.id !== id)
      .map((n) => (n.type === 'repeat' ? { ...n, body: removeNodeById(n.body, id) } : n));

  const moveTopLevel = (index: number, delta: -1 | 1) => {
    setProgram((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const visibleSegments = useMemo(() => {
    if (visibleSteps <= 0) return [];
    const lastStep = execResult.trace[Math.min(visibleSteps, execResult.trace.length) - 1];
    const segCount = lastStep ? lastStep.segmentCountAfter : execResult.segments.length;
    return execResult.segments.slice(0, segCount);
  }, [execResult, visibleSteps]);

  const currentTurtle: TurtleState = useMemo(() => {
    if (visibleSteps <= 0 || execResult.trace.length === 0) return createInitialTurtleState();
    return execResult.trace[Math.min(visibleSteps, execResult.trace.length) - 1].stateAfter;
  }, [execResult, visibleSteps]);

  const activeCommandId =
    visibleSteps > 0 && execResult.trace[visibleSteps - 1]
      ? execResult.trace[visibleSteps - 1].commandId
      : undefined;

  const grade = useMemo(
    () => gradeArtProgram(execResult, selectedProject.goal),
    [execResult, selectedProject.goal],
  );

  const pythonPreview = useMemo(() => emitPythonTurtleCode(program), [program]);
  const pseudocodePreview = useMemo(() => emitPseudocodeTurtle(program), [program]);

  const filteredProjects = useMemo(
    () =>
      tierFilter === 'all'
        ? ART_STUDIO_PILOT_PROJECTS
        : ART_STUDIO_PILOT_PROJECTS.filter((p) => p.tier === tierFilter),
    [tierFilter],
  );

  const renderCommandRow = (node: ArtCommandNode, idx: number, depth: number, total: number) => {
    const isActive = activeCommandId === node.id;
    return (
      <div
        key={node.id}
        style={{ marginLeft: depth * 14 }}
        className={`rounded-xl border px-2.5 py-2 text-xs transition-colors ${
          isActive
            ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-300'
            : 'border-slate-200 bg-white'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-800">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-slate-100 text-[10px] font-bold text-slate-600">
              {idx + 1}
            </span>
            {node.type === 'forward' && (
              <label className="flex items-center gap-1.5">
                <span className="text-indigo-700">Forward</span>
                <input
                  type="number"
                  aria-label={`Forward steps for block ${idx + 1}`}
                  min={-400}
                  max={400}
                  value={node.steps}
                  onChange={(e) => {
                    const val = Number(e.target.value) || 0;
                    setProgram((prev) =>
                      updateNodeById(prev, node.id, (n) =>
                        n.type === 'forward' ? { ...n, steps: val } : n,
                      ),
                    );
                  }}
                  className="w-16 rounded-md border border-slate-300 px-1.5 py-0.5 text-xs font-mono text-slate-900"
                />
                <span className="text-slate-500">px</span>
              </label>
            )}
            {node.type === 'backward' && (
              <label className="flex items-center gap-1.5">
                <span className="text-indigo-700">Backward</span>
                <input
                  type="number"
                  aria-label={`Backward steps for block ${idx + 1}`}
                  min={-400}
                  max={400}
                  value={node.steps}
                  onChange={(e) => {
                    const val = Number(e.target.value) || 0;
                    setProgram((prev) =>
                      updateNodeById(prev, node.id, (n) =>
                        n.type === 'backward' ? { ...n, steps: val } : n,
                      ),
                    );
                  }}
                  className="w-16 rounded-md border border-slate-300 px-1.5 py-0.5 text-xs font-mono text-slate-900"
                />
                <span className="text-slate-500">px</span>
              </label>
            )}
            {(node.type === 'turnLeft' || node.type === 'turnRight' || node.type === 'setHeading') && (
              <label className="flex items-center gap-1.5">
                <span className="text-amber-700">
                  {node.type === 'turnLeft'
                    ? 'Turn Left'
                    : node.type === 'turnRight'
                      ? 'Turn Right'
                      : 'Face'}
                </span>
                <input
                  type="number"
                  aria-label={`Degrees for block ${idx + 1}`}
                  min={-720}
                  max={720}
                  value={node.degrees}
                  onChange={(e) => {
                    const val = Number(e.target.value) || 0;
                    setProgram((prev) =>
                      updateNodeById(prev, node.id, (n) =>
                        n.type === 'turnLeft' || n.type === 'turnRight' || n.type === 'setHeading'
                          ? { ...n, degrees: val }
                          : n,
                      ),
                    );
                  }}
                  className="w-16 rounded-md border border-slate-300 px-1.5 py-0.5 text-xs font-mono text-slate-900"
                />
                <span className="text-slate-500">°</span>
              </label>
            )}
            {node.type === 'setColor' && (
              <label className="flex items-center gap-1.5">
                <span className="text-emerald-700">Colour</span>
                <select
                  aria-label={`Pen colour for block ${idx + 1}`}
                  value={node.color.toUpperCase()}
                  onChange={(e) => {
                    const val = e.target.value;
                    setProgram((prev) =>
                      updateNodeById(prev, node.id, (n) =>
                        n.type === 'setColor' ? { ...n, color: val } : n,
                      ),
                    );
                  }}
                  className="rounded-md border border-slate-300 bg-white px-1.5 py-0.5 text-xs text-slate-900"
                >
                  {ART_PALETTE.map((c) => (
                    <option key={c.hex} value={c.hex}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <span
                  className="inline-block h-3.5 w-3.5 rounded-full border border-slate-300"
                  style={{ backgroundColor: node.color }}
                />
              </label>
            )}
            {node.type === 'setWidth' && (
              <label className="flex items-center gap-1.5">
                <span className="text-emerald-700">Pen Width</span>
                <input
                  type="number"
                  aria-label={`Pen width for block ${idx + 1}`}
                  min={1}
                  max={16}
                  value={node.width}
                  onChange={(e) => {
                    const val = Math.max(1, Math.min(16, Number(e.target.value) || 1));
                    setProgram((prev) =>
                      updateNodeById(prev, node.id, (n) =>
                        n.type === 'setWidth' ? { ...n, width: val } : n,
                      ),
                    );
                  }}
                  className="w-14 rounded-md border border-slate-300 px-1.5 py-0.5 text-xs font-mono text-slate-900"
                />
                <span className="text-slate-500">px</span>
              </label>
            )}
            {node.type === 'goto' && (
              <div className="flex items-center gap-1">
                <span className="text-sky-700">Go To</span>
                <input
                  type="number"
                  aria-label={`X coordinate for block ${idx + 1}`}
                  min={-300}
                  max={300}
                  value={node.x}
                  onChange={(e) => {
                    const val = Number(e.target.value) || 0;
                    setProgram((prev) =>
                      updateNodeById(prev, node.id, (n) =>
                        n.type === 'goto' ? { ...n, x: val } : n,
                      ),
                    );
                  }}
                  className="w-14 rounded-md border border-slate-300 px-1 py-0.5 text-xs font-mono text-slate-900"
                />
                <span>,</span>
                <input
                  type="number"
                  aria-label={`Y coordinate for block ${idx + 1}`}
                  min={-210}
                  max={210}
                  value={node.y}
                  onChange={(e) => {
                    const val = Number(e.target.value) || 0;
                    setProgram((prev) =>
                      updateNodeById(prev, node.id, (n) =>
                        n.type === 'goto' ? { ...n, y: val } : n,
                      ),
                    );
                  }}
                  className="w-14 rounded-md border border-slate-300 px-1 py-0.5 text-xs font-mono text-slate-900"
                />
              </div>
            )}
            {node.type === 'penUp' && <span className="text-slate-700">Pen Up (move without drawing)</span>}
            {node.type === 'penDown' && <span className="text-slate-700">Pen Down (draw lines)</span>}
            {node.type === 'clear' && <span className="text-rose-700">Clear Canvas</span>}
            {node.type === 'repeat' && (
              <label className="flex items-center gap-1.5">
                <span className="text-violet-700">Repeat</span>
                <input
                  type="number"
                  aria-label={`Repeat count for block ${idx + 1}`}
                  min={1}
                  max={360}
                  value={node.times}
                  onChange={(e) => {
                    const val = Math.max(1, Math.min(360, Math.floor(Number(e.target.value) || 1)));
                    setProgram((prev) =>
                      updateNodeById(prev, node.id, (n) =>
                        n.type === 'repeat' ? { ...n, times: val } : n,
                      ),
                    );
                  }}
                  className="w-14 rounded-md border border-violet-300 bg-violet-50 px-1.5 py-0.5 text-xs font-mono text-violet-900"
                />
                <span className="text-violet-700">times</span>
              </label>
            )}
          </div>

          <div className="flex items-center gap-1">
            {depth === 0 && (
              <>
                <button
                  type="button"
                  aria-label={`Move block ${idx + 1} up`}
                  disabled={idx === 0}
                  onClick={() => moveTopLevel(idx, -1)}
                  className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={`Move block ${idx + 1} down`}
                  disabled={idx === total - 1}
                  onClick={() => moveTopLevel(idx, 1)}
                  className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
              </>
            )}
            <button
              type="button"
              aria-label={`Delete block ${idx + 1}`}
              onClick={() => setProgram((prev) => removeNodeById(prev, node.id))}
              className="rounded p-1 text-rose-600 hover:bg-rose-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {node.type === 'repeat' && (
          <div className="mt-2 space-y-1.5 border-l-2 border-violet-300 pl-2">
            {node.body.map((child, cIdx) =>
              renderCommandRow(child, cIdx, depth + 1, node.body.length),
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <section
      aria-label="Art and Turtle Creative Coding Studio"
      className="space-y-4 rounded-3xl border border-slate-200 bg-white p-4 text-slate-900 shadow-sm sm:p-6"
    >
      {/* Header & Project Picker */}
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-700">
            <Palette className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">
              Art &amp; Turtle Coding Studio
            </h2>
            <p className="text-xs text-slate-600">
              Deterministic visual-to-text creative coding • Shapes, angles, coordinates &amp; loops
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter projects by learner level">
          {(['all', 'primary', 'jhs', 'advanced'] as const).map((tier) => (
            <button
              key={tier}
              type="button"
              onClick={() => setTierFilter(tier)}
              className={`rounded-full px-3 py-1 text-xs font-bold capitalize transition-colors ${
                tierFilter === tier
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {tier === 'all' ? 'All Levels' : tier === 'jhs' ? 'JHS' : tier}
            </button>
          ))}
        </div>
      </div>

      {/* Pilot Project Selector */}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {filteredProjects.map((proj) => {
          const active = proj.id === selectedProject.id;
          return (
            <button
              key={proj.id}
              type="button"
              onClick={() => loadProject(proj)}
              className={`rounded-2xl border p-3 text-left transition-all ${
                active
                  ? 'border-indigo-500 bg-indigo-50/70 shadow-sm'
                  : 'border-slate-200 bg-slate-50/50 hover:border-indigo-300'
              }`}
            >
              <span className="inline-block rounded-full bg-white px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-indigo-700 border border-indigo-100">
                {proj.tierLabel}
              </span>
              <p className="mt-1 text-sm font-bold text-slate-900">{proj.title}</p>
              <p className="mt-0.5 text-[11px] text-slate-600">{proj.conceptFocus}</p>
            </button>
          );
        })}
      </div>

      {/* Guided Learning Cycle Banner */}
      <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-3.5 text-xs text-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-extrabold text-indigo-950 flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-indigo-600" />
            {selectedProject.title} — Guided Discovery Cycle
          </p>
          <button
            type="button"
            onClick={handleRestoreStarter}
            className="rounded-lg border border-indigo-300 bg-white px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
          >
            Restore Starter
          </button>
        </div>
        <div className="mt-2 grid gap-2 md:grid-cols-3">
          <div>
            <span className="font-bold text-indigo-900">1. Understand:</span> {selectedProject.understand}
          </div>
          <div>
            <span className="font-bold text-indigo-900">2. Predict:</span> {selectedProject.predictPrompt}
          </div>
          <div>
            <span className="font-bold text-indigo-900">3. Experiment &amp; Debug:</span> {selectedProject.experimentHint}
          </div>
        </div>
      </div>

      {/* Main Workspace: Left Block Editor + Right Canvas & Correspondence */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left: Command Palette & Structured Block List */}
        <div className="space-y-3 lg:col-span-5">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
            <p className="mb-2 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              Add Drawing Command
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['forward', '+ Forward'],
                  ['turnLeft', '+ Turn Left'],
                  ['turnRight', '+ Turn Right'],
                  ['repeat', '+ Repeat Loop'],
                  ['setColor', '+ Colour'],
                  ['setWidth', '+ Width'],
                  ['penUp', '+ Pen Up'],
                  ['penDown', '+ Pen Down'],
                  ['goto', '+ Go To (x,y)'],
                ] as const
              ).map(([type, label]) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => addCommand(type)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:border-indigo-400 hover:bg-indigo-50"
                >
                  <Plus className="h-3 w-3 text-indigo-600" />
                  {label.replace(/^\+\s*/, '')}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[420px] space-y-2 overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                Program Blocks ({program.length})
              </span>
              <button
                type="button"
                onClick={() => setProgram([])}
                className="text-[11px] font-semibold text-rose-600 hover:underline"
              >
                Clear blocks
              </button>
            </div>
            {program.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No blocks yet. Add a drawing command above to begin.
              </p>
            ) : (
              program.map((node, idx) => renderCommandRow(node, idx, 0, program.length))
            )}
          </div>
        </div>

        {/* Right: Responsive Drawing Canvas + Controls + Correspondence + Grading */}
        <div className="space-y-3 lg:col-span-7">
          {/* Accessible Execution Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleRunAnimated}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-700"
              >
                <Play className="h-3.5 w-3.5" /> Run
              </button>
              <button
                type="button"
                onClick={handleStep}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-white px-3 py-1.5 text-xs font-bold text-indigo-800 hover:bg-indigo-50"
              >
                <StepForward className="h-3.5 w-3.5" /> Step
              </button>
              <button
                type="button"
                onClick={handleStop}
                disabled={!isPlaying}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-40"
              >
                <Square className="h-3.5 w-3.5" /> Stop
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowGrid((g) => !g)}
                aria-pressed={showGrid}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Grid className="h-3.5 w-3.5" /> {showGrid ? 'Grid On' : 'Grid Off'}
              </button>
              <button
                type="button"
                onClick={handleExportPng}
                className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
              >
                <Download className="h-3.5 w-3.5" /> Export PNG
              </button>
            </div>
          </div>

          {/* Responsive SVG Drawing Stage */}
          <div className="overflow-hidden rounded-2xl border-2 border-slate-200 bg-white shadow-inner">
            <svg
              viewBox={`0 0 ${ART_STUDIO_LIMITS.canvasWidth} ${ART_STUDIO_LIMITS.canvasHeight}`}
              className="h-auto w-full block"
              role="img"
              aria-label={`Art Studio canvas showing ${visibleSegments.length} drawn segments`}
            >
              <rect
                x={0}
                y={0}
                width={ART_STUDIO_LIMITS.canvasWidth}
                height={ART_STUDIO_LIMITS.canvasHeight}
                fill="#FFFFFF"
              />
              {showGrid && (
                <g stroke="#E2E8F0" strokeWidth="1">
                  {Array.from({ length: 13 }, (_, i) => i * 50).map((gx) => (
                    <line key={`gx-${gx}`} x1={gx} y1={0} x2={gx} y2={ART_STUDIO_LIMITS.canvasHeight} />
                  ))}
                  {Array.from({ length: 9 }, (_, i) => i * 50 + 10).map((gy) => (
                    <line key={`gy-${gy}`} x1={0} y1={gy} x2={ART_STUDIO_LIMITS.canvasWidth} y2={gy} />
                  ))}
                  {/* Origin Axes */}
                  <line x1={300} y1={0} x2={300} y2={420} stroke="#CBD5E1" strokeWidth="1.5" strokeDasharray="4 4" />
                  <line x1={0} y1={210} x2={600} y2={210} stroke="#CBD5E1" strokeWidth="1.5" strokeDasharray="4 4" />
                  <text x={306} y={224} fontSize="10" fill="#64748B" fontFamily="monospace">(0,0)</text>
                </g>
              )}

              {/* Drawn Turtle Segments */}
              {visibleSegments.map((seg, idx) => (
                <line
                  key={`seg-${idx}`}
                  x1={toSvgX(seg.from.x)}
                  y1={toSvgY(seg.from.y)}
                  x2={toSvgX(seg.to.x)}
                  y2={toSvgY(seg.to.y)}
                  stroke={seg.color}
                  strokeWidth={seg.width}
                  strokeLinecap="round"
                />
              ))}

              {/* Live Turtle Cursor */}
              <g
                transform={`translate(${toSvgX(currentTurtle.x)}, ${toSvgY(currentTurtle.y)}) rotate(${-currentTurtle.heading})`}
              >
                <polygon
                  points="10,0 -7,-6 -4,0 -7,6"
                  fill={currentTurtle.penDown ? currentTurtle.color : '#94A3B8'}
                  stroke="#0F172A"
                  strokeWidth="1.2"
                />
              </g>
            </svg>
          </div>

          {/* Live Accessible Status & Telemetry */}
          <div
            role="status"
            aria-live="polite"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
          >
            <span className="font-medium text-slate-700">{statusMessage}</span>
            <span className="font-mono text-[11px] text-slate-600">
              Pos: ({currentTurtle.x}, {currentTurtle.y}) • Heading: {currentTurtle.heading}° • Pen:{' '}
              {currentTurtle.penDown ? 'Down' : 'Up'}
            </span>
          </div>

          {exportFeedback && (
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
              {exportFeedback}
            </p>
          )}

          {/* Deterministic Challenge Feedback */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                Challenge Check (Deterministic)
              </p>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  grade.passed
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {grade.passed ? 'Challenge Mastered!' : 'In Progress'}
              </span>
            </div>
            <ul className="mt-2 space-y-1 text-xs">
              {grade.checks.map((chk, idx) => (
                <li key={idx} className="flex items-center gap-1.5">
                  {chk.passed ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                  )}
                  <span className="font-semibold text-slate-800">{chk.label}:</span>
                  <span className="text-slate-600">{chk.detail}</span>
                </li>
              ))}
            </ul>
            <div className="mt-2.5 border-t border-slate-100 pt-2 text-[11px] text-slate-600 space-y-1">
              <p><strong>Explain:</strong> {selectedProject.explainPrompt}</p>
              <p><strong>Master Extension:</strong> {selectedProject.masterExtension}</p>
            </div>
          </div>

          {/* Visual-to-Text Correspondence Panel */}
          <div className="rounded-2xl border border-slate-200 bg-slate-900 p-3 text-slate-100">
            <div className="mb-2 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-300">
                <Code2 className="h-4 w-4" /> Visual-to-Text Code Correspondence (Read-Only)
              </span>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setCodeTab('python')}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                    codeTab === 'python' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  Python
                </button>
                <button
                  type="button"
                  onClick={() => setCodeTab('pseudocode')}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                    codeTab === 'pseudocode' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  Pseudocode
                </button>
              </div>
            </div>
            <pre className="max-h-40 overflow-auto rounded-xl bg-slate-950 p-2.5 font-mono text-[11px] leading-relaxed text-emerald-300">
              {codeTab === 'python' ? pythonPreview : pseudocodePreview}
            </pre>
          </div>
        </div>
      </div>
    </section>
  );
}
