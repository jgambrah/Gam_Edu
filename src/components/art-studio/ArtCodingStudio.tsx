'use client';

import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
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
  Redo2,
  RotateCcw,
  Sparkles,
  Square,
  StepForward,
  Trash2,
  Undo2,
  XCircle,
} from 'lucide-react';
import {
  ART_PALETTE,
  ART_STUDIO_LIMITS,
  buildArtVisualExecutionTrace,
  createInitialTurtleState,
  emitPseudocodeTurtle,
  emitPythonTurtleCode,
  executeArtProgram,
  gradeArtProgram,
  type ArtCommandNode,
  type ArtExecutionResult,
  type TurtleState,
} from '@/lib/art-studio/turtle-engine';

const VisualExecutionInspector = dynamic(
  () => import('@/components/coding-platform/VisualExecutionInspector'),
  { ssr: false },
);
import {
  ART_FREE_DRAW_TEMPLATES,
  ART_STUDIO_PILOT_PROJECTS,
  type ArtFreeDrawTemplate,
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

function toSvgX(x: number): number {
  return ART_STUDIO_LIMITS.canvasWidth / 2 + x;
}
function toSvgY(y: number): number {
  return ART_STUDIO_LIMITS.canvasHeight / 2 - y;
}

/**
 * Accessible string-draft numeric input (P2A-014):
 * Allows typing '-' and multi-digit negative numbers cleanly without resetting to 0,
 * validates against min/max on commit/blur, and reports inline errors cleanly.
 */
function NumericField({
  value,
  min,
  max,
  integerOnly = false,
  ariaLabel,
  onCommit,
  onInvalid,
  className = 'w-16 min-h-[44px] rounded-md border border-slate-300 px-2 py-2 text-xs font-mono text-slate-900',
}: {
  value: number;
  min: number;
  max: number;
  integerOnly?: boolean;
  ariaLabel: string;
  onCommit: (next: number) => void;
  onInvalid: (msg: string | null) => void;
  className?: string;
}) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const tryCommit = (raw: string, isBlur: boolean) => {
    const trimmed = raw.trim();
    if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.') {
      if (isBlur) {
        setDraft(String(value));
        onInvalid(null);
      }
      return;
    }
    const parsed = integerOnly ? Number.parseInt(trimmed, 10) : Number(trimmed);
    if (!Number.isFinite(parsed) || (integerOnly && String(parsed) !== trimmed && !/^-?\d+$/.test(trimmed))) {
      onInvalid(`${ariaLabel}: please enter a valid number.`);
      return;
    }
    if (parsed < min || parsed > max) {
      onInvalid(`${ariaLabel}: must be between ${min} and ${max}.`);
      if (isBlur) {
        const clamped = Math.max(min, Math.min(max, parsed));
        onCommit(clamped);
        setDraft(String(clamped));
      }
      return;
    }
    onInvalid(null);
    onCommit(parsed);
  };

  return (
    <input
      type="text"
      inputMode="numeric"
      aria-label={ariaLabel}
      value={draft}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        tryCommit(next, false);
      }}
      onBlur={() => tryCommit(draft, true)}
      className={className}
    />
  );
}

const MAX_UNDO_HISTORY = 25;

export interface ArtCodingStudioProps {
  initialProjectId?: string;
}

// U3: Hoisted static SVG coordinate grid (zero array/element allocations per render)
const STATIC_SVG_GRID = (
  <g stroke="#E2E8F0" strokeWidth="1">
    {[0, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600].map((gx) => (
      <line key={`gx-${gx}`} x1={gx} y1={0} x2={gx} y2={ART_STUDIO_LIMITS.canvasHeight} />
    ))}
    {[10, 60, 110, 160, 210, 260, 310, 360, 410].map((gy) => (
      <line key={`gy-${gy}`} x1={0} y1={gy} x2={ART_STUDIO_LIMITS.canvasWidth} y2={gy} />
    ))}
    <line x1={300} y1={0} x2={300} y2={420} stroke="#CBD5E1" strokeWidth="1.5" strokeDasharray="4 4" />
    <line x1={0} y1={210} x2={600} y2={210} stroke="#CBD5E1" strokeWidth="1.5" strokeDasharray="4 4" />
    <text x={306} y={224} fontSize="11" fill="#64748B" fontFamily="monospace">(0,0)</text>
  </g>
);

export function ArtCodingStudio({ initialProjectId }: ArtCodingStudioProps) {
  const initialProject =
    ART_STUDIO_PILOT_PROJECTS.find((p) => p.id === initialProjectId) ??
    ART_STUDIO_PILOT_PROJECTS[0];

  const [studioMode, setStudioMode] = useState<'guided' | 'free'>('guided');
  const [tierFilter, setTierFilter] = useState<'all' | LearnerTier>('all');
  const [selectedProject, setSelectedProject] = useState<ArtPilotProject>(initialProject);
  const [predictionNote, setPredictionNote] = useState<string>('');
  const [showDebugTip, setShowDebugTip] = useState<boolean>(false);
  const [revealedHintCount, setRevealedHintCount] = useState<number>(0);
  // P2A-078: Persist exact-answer disclosure per project so Restore Starter / Reset on the same project
  // cannot clear disclosure and award Independent Mastery; learners earn Independent Transfer Mastery on the fresh transfer challenge.
  const [disclosedProjectIds, setDisclosedProjectIds] = useState<string[]>([]);
  const usedExactHint = disclosedProjectIds.includes(selectedProject.id);
  const [showWorkedExample, setShowWorkedExample] = useState<boolean>(false);
  const [showObjectives, setShowObjectives] = useState<boolean>(false);
  // P2A-081, P2A-086, P2A-105 & D14b: Per-project deterministic assessment state map
  // (scoped to current in-memory browser session — zero Firestore writes or AI calls;
  // switching projects, Restore Starter, or entering/exiting Transfer NEVER erases attempts or assistance history).
  type ProjectConceptState = {
    choice: number | null;
    checked: boolean;
    attempts: number;
    inReassessment: boolean;
    primaryDisclosed: boolean;
    reassessDisclosed: boolean;
    primaryMastered: boolean;
    reassessPassed: boolean;
  };
  const EMPTY_CONCEPT_STATE: ProjectConceptState = {
    choice: null,
    checked: false,
    attempts: 0,
    inReassessment: false,
    primaryDisclosed: false,
    reassessDisclosed: false,
    primaryMastered: false,
    reassessPassed: false,
  };
  const [conceptStateByProject, setConceptStateByProject] = useState<Record<string, ProjectConceptState>>({});
  const curConcept = conceptStateByProject[selectedProject.id] ?? EMPTY_CONCEPT_STATE;
  const updateConceptByKey = (key: string, updater: (prev: ProjectConceptState) => ProjectConceptState) => {
    setConceptStateByProject((map) => ({
      ...map,
      [key]: updater(map[key] ?? EMPTY_CONCEPT_STATE),
    }));
  };
  const updateCurConcept = (updater: (prev: ProjectConceptState) => ProjectConceptState) => {
    updateConceptByKey(selectedProject.id, updater);
  };
  const MAX_CONCEPT_ATTEMPTS = 2;
  const [inTransferMode, setInTransferMode] = useState<boolean>(false);
  const [masteredTransferIds, setMasteredTransferIds] = useState<string[]>([]);
  const [program, setProgram] = useState<ArtCommandNode[]>(() =>
    cloneProgram(initialProject.starterProgram),
  );
  const [undoStack, setUndoStack] = useState<ArtCommandNode[][]>([]);
  const [redoStack, setRedoStack] = useState<ArtCommandNode[][]>([]);
  const [inputError, setInputError] = useState<string | null>(null);
  const [showGrid, setShowGrid] = useState(true);
  const [showVisualTrace, setShowVisualTrace] = useState(false);
  const [codeTab, setCodeTab] = useState<'python' | 'pseudocode'>('python');
  const [statusMessage, setStatusMessage] = useState<string>('Ready. Click Run or Step to draw.');
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);

  // U1: Pure, deterministic, synchronous execution-result derivation (eliminates useEffect double-render cascade)
  const execResult: ArtExecutionResult = useMemo(() => executeArtProgram(program), [program]);
  const [stepOverride, setStepOverride] = useState<number | null>(null);
  const [hasExecutedOverride, setHasExecutedOverride] = useState<boolean | null>(null);
  const visibleSteps =
    stepOverride === null ? execResult.trace.length : Math.min(stepOverride, execResult.trace.length);
  const hasExecuted =
    hasExecutedOverride === null ? execResult.trace.length > 0 : hasExecutedOverride;
  const effectiveStatusMessage =
    !execResult.ok && execResult.error ? execResult.error : statusMessage;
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

  const commitProgram = (updater: (prev: ArtCommandNode[]) => ArtCommandNode[]) => {
    stopPlayback();
    setStepOverride(null);
    setHasExecutedOverride(null);
    setProgram((prev) => {
      const next = updater(prev);
      setUndoStack((u) => [...u.slice(-(MAX_UNDO_HISTORY - 1)), cloneProgram(prev)]);
      setRedoStack([]);
      return next;
    });
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    stopPlayback();
    const prevSnap = undoStack[undoStack.length - 1];
    setRedoStack((r) => [...r.slice(-(MAX_UNDO_HISTORY - 1)), cloneProgram(program)]);
    setUndoStack((u) => u.slice(0, -1));
    setStepOverride(null);
    setHasExecutedOverride(null);
    setProgram(cloneProgram(prevSnap));
    setInputError(null);
    setStatusMessage('Undid last block change.');
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    stopPlayback();
    const nextSnap = redoStack[redoStack.length - 1];
    setUndoStack((u) => [...u.slice(-(MAX_UNDO_HISTORY - 1)), cloneProgram(program)]);
    setRedoStack((r) => r.slice(0, -1));
    setStepOverride(null);
    setHasExecutedOverride(null);
    setProgram(cloneProgram(nextSnap));
    setInputError(null);
    setStatusMessage('Redid block change.');
  };

  const loadProject = (proj: ArtPilotProject) => {
    stopPlayback();
    setStudioMode('guided');
    setSelectedProject(proj);
    setPredictionNote('');
    setShowDebugTip(false);
    setRevealedHintCount(0);
    setShowWorkedExample(false);
    setShowObjectives(false);
    // D14b: Do NOT reset conceptStateByProject[proj.id], disclosedProjectIds, or masteredTransferIds on project switch.
    setInTransferMode(false);
    setUndoStack([]);
    setRedoStack([]);
    setInputError(null);
    setExportFeedback(null);
    setStepOverride(null);
    setHasExecutedOverride(null);
    setProgram(cloneProgram(proj.starterProgram));
    setStatusMessage(`Loaded project: ${proj.title}. Predict the result, then click Run or Step.`);
  };

  const loadFreeDrawTemplate = (tpl: ArtFreeDrawTemplate) => {
    stopPlayback();
    setStudioMode('free');
    setUndoStack([]);
    setRedoStack([]);
    setInputError(null);
    setExportFeedback(null);
    setStepOverride(null);
    setHasExecutedOverride(null);
    setProgram(cloneProgram(tpl.program));
    setStatusMessage(`Free Draw: loaded "${tpl.label}". Edit blocks, Step, or Run to experiment freely.`);
  };

  const handleRunAnimated = () => {
    stopPlayback();
    const res = execResult;
    setHasExecutedOverride(true);
    if (!res.ok) {
      setStatusMessage(res.error ?? 'Program hit a safe resource limit.');
      setStepOverride(res.trace.length);
      return;
    }
    if (res.trace.length === 0) {
      setStepOverride(0);
      setStatusMessage('Add at least one drawing command, then click Run.');
      return;
    }
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || res.trace.length > 180) {
      setStepOverride(res.trace.length);
      setStatusMessage(`Completed ${res.executedSteps} steps (${res.segments.length} lines drawn).`);
      return;
    }

    setStepOverride(0);
    setIsPlaying(true);
    setStatusMessage('Running drawing commands...');
    let current = 0;
    playTimerRef.current = setInterval(() => {
      current += 1;
      setStepOverride(current);
      if (current >= res.trace.length) {
        stopPlayback();
        setStatusMessage(`Completed ${res.executedSteps} steps (${res.segments.length} lines drawn).`);
      }
    }, Math.max(35, Math.min(260, Math.floor(1400 / res.trace.length))));
  };

  const handleStep = () => {
    stopPlayback();
    if (execResult.trace.length === 0) return;
    setHasExecutedOverride(true);
    const next = visibleSteps >= execResult.trace.length ? 1 : visibleSteps + 1;
    setStepOverride(next);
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
    setStepOverride(0);
    setHasExecutedOverride(false);
    setStatusMessage('Canvas reset to origin (0, 0). Click Run or Step to draw.');
  };

  const handleRestoreStarter = () => {
    stopPlayback();
    setInputError(null);
    setRevealedHintCount(0);
    // Note (P2A-078): Do NOT clear disclosedProjectIds on Restore Starter; resetting after seeing Hint 3
    // does not retroactively grant Independent Mastery on the same project.
    const starter = inTransferMode ? selectedProject.transferChallenge.starterProgram : selectedProject.starterProgram;
    commitProgram(() => cloneProgram(starter));
    setStatusMessage(
      inTransferMode
        ? `Restored transfer starter blocks for ${selectedProject.transferChallenge.title}.`
        : `Restored starter blocks for ${selectedProject.title}.`,
    );
  };

  const handleEnterTransferMode = () => {
    stopPlayback();
    setInTransferMode(true);
    setRevealedHintCount(0);
    setShowDebugTip(false);
    setUndoStack([]);
    setRedoStack([]);
    setInputError(null);
    setStepOverride(null);
    setHasExecutedOverride(null);
    setProgram(cloneProgram(selectedProject.transferChallenge.starterProgram));
    setStatusMessage(`Independent Transfer: ${selectedProject.transferChallenge.title}. Solve without hints!`);
  };

  const handleExitTransferMode = () => {
    stopPlayback();
    setInTransferMode(false);
    setUndoStack([]);
    setRedoStack([]);
    setInputError(null);
    setStepOverride(null);
    setHasExecutedOverride(null);
    setProgram(cloneProgram(selectedProject.starterProgram));
    setStatusMessage(`Returned to guided project: ${selectedProject.title}.`);
  };

  const handleExportPng = () => {
    // Export from full executed result so a freshly reset canvas still exports the program's drawing (P2A-018)
    const exportSegs = execResult.segments;
    if (exportSegs.length === 0) {
      setExportFeedback('Nothing to export yet — add drawing blocks that draw at least one line.');
      return;
    }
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
      for (const seg of exportSegs) {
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
      setExportFeedback(`PNG download started (gam-edu-art-${selectedProject.id}.png).`);
    } catch {
      setExportFeedback('PNG export failed in this browser environment.');
    }
  };

  const createCommandNode = (type: ArtCommandNode['type']): ArtCommandNode => {
    switch (type) {
      case 'forward':
        return { id: nextId('fwd'), type: 'forward', steps: 80 };
      case 'backward':
        return { id: nextId('bwd'), type: 'backward', steps: 60 };
      case 'turnRight':
        return { id: nextId('tr'), type: 'turnRight', degrees: 90 };
      case 'turnLeft':
        return { id: nextId('tl'), type: 'turnLeft', degrees: 90 };
      case 'penUp':
        return { id: nextId('pu'), type: 'penUp' };
      case 'penDown':
        return { id: nextId('pd'), type: 'penDown' };
      case 'setColor':
        return { id: nextId('col'), type: 'setColor', color: '#16A34A' };
      case 'setWidth':
        return { id: nextId('w'), type: 'setWidth', width: 4 };
      case 'goto':
        return { id: nextId('gt'), type: 'goto', x: 0, y: 0 };
      case 'setHeading':
        return { id: nextId('hd'), type: 'setHeading', degrees: 0 };
      case 'clear':
        return { id: nextId('clr'), type: 'clear' };
      case 'repeat':
        return {
          id: nextId('rep'),
          type: 'repeat',
          times: 4,
          body: [
            { id: nextId('fwd'), type: 'forward', steps: 80 },
            { id: nextId('tl'), type: 'turnLeft', degrees: 90 },
          ],
        };
    }
  };

  const addCommand = (type: ArtCommandNode['type']) => {
    commitProgram((prev) => [...prev, createCommandNode(type)]);
  };

  const addInsideRepeat = (repeatId: string, type: ArtCommandNode['type']) => {
    const child = createCommandNode(type);
    const appendToRepeat = (nodes: ArtCommandNode[]): ArtCommandNode[] =>
      nodes.map((n) => {
        if (n.type === 'repeat') {
          if (n.id === repeatId) return { ...n, body: [...n.body, child] };
          return { ...n, body: appendToRepeat(n.body) };
        }
        return n;
      });
    commitProgram(appendToRepeat);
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

  const moveNodeInList = (
    nodes: ArtCommandNode[],
    parentRepeatId: string | null,
    index: number,
    delta: -1 | 1,
  ): ArtCommandNode[] => {
    if (parentRepeatId === null) {
      const target = index + delta;
      if (target < 0 || target >= nodes.length) return nodes;
      const copy = [...nodes];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    }
    return nodes.map((n) => {
      if (n.type === 'repeat') {
        if (n.id === parentRepeatId) {
          return { ...n, body: moveNodeInList(n.body, null, index, delta) };
        }
        return { ...n, body: moveNodeInList(n.body, parentRepeatId, index, delta) };
      }
      return n;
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

  const activeGoal = inTransferMode ? selectedProject.transferChallenge.goal : selectedProject.goal;
  const grade = useMemo(
    () => gradeArtProgram(execResult, activeGoal),
    [execResult, activeGoal],
  );
  const showMastered = hasExecuted && visibleSteps > 0 && grade.passed;
  const completionTier: 'guided-practice-completed' | 'assisted' | null =
    !inTransferMode && showMastered
      ? usedExactHint
        ? 'assisted'
        : 'guided-practice-completed'
      : null;

  const inConceptReassessment = curConcept.inReassessment;
  const activeConceptCheck = inConceptReassessment
    ? selectedProject.reassessmentCheck
    : selectedProject.conceptualCheck;
  const conceptualAssisted = curConcept.primaryDisclosed;
  const activeCheckDisclosed = inConceptReassessment
    ? curConcept.reassessDisclosed
    : curConcept.primaryDisclosed;
  const conceptualStatus:
    | 'unanswered'
    | 'not-yet'
    | 'assisted-review'
    | 'concept-understood'
    | 'reassessment-passed' = curConcept.reassessPassed
    ? 'reassessment-passed'
    : !inConceptReassessment && curConcept.primaryMastered
      ? 'concept-understood'
      : !curConcept.checked
        ? 'unanswered'
        : curConcept.choice === activeConceptCheck.correctIndex
          ? activeCheckDisclosed
            ? 'assisted-review'
            : inConceptReassessment
              ? 'reassessment-passed'
              : 'concept-understood'
          : 'not-yet';
  const extraConceptChecks = selectedProject.additionalConceptualChecks ?? [];
  const extraConceptsMastered = extraConceptChecks.every((extra) => {
    const st = conceptStateByProject[`${selectedProject.id}::${extra.id}`];
    return Boolean(st && (st.primaryMastered || st.reassessPassed));
  });
  const conceptualMastered =
    (curConcept.primaryMastered || curConcept.reassessPassed) && extraConceptsMastered;

  const transferMastered =
    masteredTransferIds.includes(selectedProject.id) || (inTransferMode && showMastered);
  const independentMasteryEarned = conceptualMastered && transferMastered;

  useEffect(() => {
    if (inTransferMode && showMastered && !masteredTransferIds.includes(selectedProject.id)) {
      setMasteredTransferIds((prev) =>
        prev.includes(selectedProject.id) ? prev : [...prev, selectedProject.id],
      );
    }
  }, [inTransferMode, showMastered, selectedProject.id, masteredTransferIds]);

  const formatSignedNetTurn = (deg: number): string => {
    const rounded = Math.round(deg);
    if (rounded === 0) return '0°';
    if (rounded < 0) return `−${Math.abs(rounded)}° (${Math.abs(rounded)}° right)`;
    return `+${rounded}° (${rounded}° left)`;
  };

  // U2 + U3: Lazy active-tab visual-to-text emission deferred off the immediate project-switch paint frame
  const deferredProgramForCode = useDeferredValue(program);
  const emittedCode = useMemo(
    () => (codeTab === 'python' ? emitPythonTurtleCode(deferredProgramForCode) : emitPseudocodeTurtle(deferredProgramForCode)),
    [deferredProgramForCode, codeTab],
  );

  const filteredProjects = useMemo(
    () =>
      tierFilter === 'all'
        ? ART_STUDIO_PILOT_PROJECTS
        : ART_STUDIO_PILOT_PROJECTS.filter((p) => p.tier === tierFilter),
    [tierFilter],
  );

  const renderCommandRow = (
    node: ArtCommandNode,
    idx: number,
    depth: number,
    total: number,
    parentRepeatId: string | null,
  ) => {
    const isActive = activeCommandId === node.id;
    return (
      <div
        key={node.id}
        style={{ marginLeft: Math.min(depth * 10, 30) }}
        className={`min-w-0 max-w-full rounded-xl border px-2.5 py-2 text-xs transition-colors ${isActive
          ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-300'
          : 'border-slate-200 bg-white'
          }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-800">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-slate-100 text-[11px] font-bold text-slate-600">
              {idx + 1}
            </span>
            {isActive && (
              <span className="inline-flex items-center rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                Active
              </span>
            )}
            {node.type === 'forward' && (
              <div className="flex items-center gap-1.5">
                <span className="text-indigo-700">Forward</span>
                <NumericField
                  ariaLabel={`Forward steps for block ${idx + 1}`}
                  min={-ART_STUDIO_LIMITS.maxMoveSteps}
                  max={ART_STUDIO_LIMITS.maxMoveSteps}
                  value={node.steps}
                  onInvalid={setInputError}
                  onCommit={(val) =>
                    commitProgram((prev) =>
                      updateNodeById(prev, node.id, (n) =>
                        n.type === 'forward' ? { ...n, steps: val } : n,
                      ),
                    )
                  }
                />
                <span className="text-slate-500">px</span>
              </div>
            )}
            {node.type === 'backward' && (
              <div className="flex items-center gap-1.5">
                <span className="text-indigo-700">Backward</span>
                <NumericField
                  ariaLabel={`Backward steps for block ${idx + 1}`}
                  min={-ART_STUDIO_LIMITS.maxMoveSteps}
                  max={ART_STUDIO_LIMITS.maxMoveSteps}
                  value={node.steps}
                  onInvalid={setInputError}
                  onCommit={(val) =>
                    commitProgram((prev) =>
                      updateNodeById(prev, node.id, (n) =>
                        n.type === 'backward' ? { ...n, steps: val } : n,
                      ),
                    )
                  }
                />
                <span className="text-slate-500">px</span>
              </div>
            )}
            {(node.type === 'turnLeft' || node.type === 'turnRight' || node.type === 'setHeading') && (
              <div className="flex items-center gap-1.5">
                <span className="text-amber-800">
                  {node.type === 'turnLeft'
                    ? 'Turn Left'
                    : node.type === 'turnRight'
                      ? 'Turn Right'
                      : 'Face'}
                </span>
                <NumericField
                  ariaLabel={`Degrees for block ${idx + 1}`}
                  min={-ART_STUDIO_LIMITS.maxTurnDegrees}
                  max={ART_STUDIO_LIMITS.maxTurnDegrees}
                  value={node.degrees}
                  onInvalid={setInputError}
                  onCommit={(val) =>
                    commitProgram((prev) =>
                      updateNodeById(prev, node.id, (n) =>
                        n.type === 'turnLeft' || n.type === 'turnRight' || n.type === 'setHeading'
                          ? { ...n, degrees: val }
                          : n,
                      ),
                    )
                  }
                />
                <span className="text-slate-500">°</span>
              </div>
            )}
            {node.type === 'setColor' && (
              <label className="flex items-center gap-1.5">
                <span className="text-emerald-700">Colour</span>
                <select
                  aria-label={`Pen colour for block ${idx + 1}`}
                  value={node.color.toUpperCase()}
                  onChange={(e) => {
                    const val = e.target.value;
                    commitProgram((prev) =>
                      updateNodeById(prev, node.id, (n) =>
                        n.type === 'setColor' ? { ...n, color: val } : n,
                      ),
                    );
                  }}
                  className="min-h-[44px] rounded-md border border-slate-300 bg-white px-2 py-2 text-xs text-slate-900"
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
              <div className="flex items-center gap-1.5">
                <span className="text-emerald-700">Pen Width</span>
                <NumericField
                  ariaLabel={`Pen width for block ${idx + 1}`}
                  min={ART_STUDIO_LIMITS.minPenWidth}
                  max={ART_STUDIO_LIMITS.maxPenWidth}
                  integerOnly
                  value={node.width}
                  onInvalid={setInputError}
                  onCommit={(val) =>
                    commitProgram((prev) =>
                      updateNodeById(prev, node.id, (n) =>
                        n.type === 'setWidth' ? { ...n, width: val } : n,
                      ),
                    )
                  }
                />
                <span className="text-slate-500">px</span>
              </div>
            )}
            {node.type === 'goto' && (
              <div className="flex items-center gap-1">
                <span className="text-sky-700">Go To</span>
                <NumericField
                  ariaLabel={`X coordinate for block ${idx + 1}`}
                  min={-ART_STUDIO_LIMITS.maxLogicalCoord}
                  max={ART_STUDIO_LIMITS.maxLogicalCoord}
                  value={node.x}
                  onInvalid={setInputError}
                  onCommit={(val) =>
                    commitProgram((prev) =>
                      updateNodeById(prev, node.id, (n) =>
                        n.type === 'goto' ? { ...n, x: val } : n,
                      ),
                    )
                  }
                />
                <span>,</span>
                <NumericField
                  ariaLabel={`Y coordinate for block ${idx + 1}`}
                  min={-ART_STUDIO_LIMITS.maxLogicalCoord}
                  max={ART_STUDIO_LIMITS.maxLogicalCoord}
                  value={node.y}
                  onInvalid={setInputError}
                  onCommit={(val) =>
                    commitProgram((prev) =>
                      updateNodeById(prev, node.id, (n) =>
                        n.type === 'goto' ? { ...n, y: val } : n,
                      ),
                    )
                  }
                />
              </div>
            )}
            {node.type === 'penUp' && <span className="text-slate-700">Pen Up (move without drawing)</span>}
            {node.type === 'penDown' && <span className="text-slate-700">Pen Down (draw lines)</span>}
            {node.type === 'clear' && <span className="text-rose-700">Clear Canvas</span>}
            {node.type === 'repeat' && (
              <div className="flex items-center gap-1.5">
                <span className="text-violet-700">Repeat</span>
                <NumericField
                  ariaLabel={`Repeat count for block ${idx + 1}`}
                  min={1}
                  max={ART_STUDIO_LIMITS.maxRepeatCount}
                  integerOnly
                  value={node.times}
                  onInvalid={setInputError}
                  onCommit={(val) =>
                    commitProgram((prev) =>
                      updateNodeById(prev, node.id, (n) =>
                        n.type === 'repeat' ? { ...n, times: val } : n,
                      ),
                    )
                  }
                  className="w-16 min-h-[44px] rounded-md border border-violet-300 bg-violet-50 px-2 py-2 text-xs font-mono text-violet-900"
                />
                <span className="text-violet-700">times</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label={`Move block ${idx + 1} up`}
              disabled={idx === 0}
              onClick={() => commitProgram((prev) => moveNodeInList(prev, parentRepeatId, idx, -1))}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label={`Move block ${idx + 1} down`}
              disabled={idx === total - 1}
              onClick={() => commitProgram((prev) => moveNodeInList(prev, parentRepeatId, idx, 1))}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30"
            >
              <ArrowDown className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label={`Delete block ${idx + 1}`}
              onClick={() => commitProgram((prev) => removeNodeById(prev, node.id))}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-rose-700 hover:bg-rose-50"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {node.type === 'repeat' && (
          <div className="mt-2 space-y-1.5 border-l-2 border-violet-300 pl-2">
            {node.body.map((child, cIdx) =>
              renderCommandRow(child, cIdx, depth + 1, node.body.length, node.id),
            )}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-xs font-bold text-violet-800">Add inside Repeat:</span>
              {(
                [
                  ['forward', 'Forward'],
                  ['turnLeft', 'Turn Left'],
                  ['turnRight', 'Turn Right'],
                  ['setColor', 'Colour'],
                  ...(depth + 1 < ART_STUDIO_LIMITS.maxRepeatNesting ? ([['repeat', 'Repeat']] as const) : []),
                ] as Array<[ArtCommandNode['type'], string]>
              ).map(([t, lbl]) => (
                <button
                  key={t}
                  type="button"
                  aria-label={`Add ${lbl} inside Repeat`}
                  onClick={() => addInsideRepeat(node.id, t)}
                  className="min-h-[44px] rounded-lg border border-violet-300 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-900 hover:bg-violet-100"
                >
                  + {lbl}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <section
      aria-label="Art and Turtle Creative Coding Studio"
      className="min-w-0 max-w-full space-y-4 overflow-x-clip rounded-3xl border border-slate-200 bg-white p-3 text-slate-900 shadow-sm sm:p-6"
    >
      <button
        type="button"
        onClick={() => {
          const target = document.getElementById('art-studio-run-controls');
          if (target) {
            target.focus();
            target.scrollIntoView?.({ block: 'nearest' });
          }
        }}
        className="sr-only focus:not-sr-only focus:inline-flex focus:min-h-[44px] focus:items-center focus:rounded-lg focus:bg-indigo-700 focus:px-4 focus:py-2 focus:text-xs focus:font-bold focus:text-white focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:ring-offset-2"
      >
        Skip to Run controls
      </button>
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

        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1 rounded-2xl bg-slate-100 p-1 sm:rounded-full" role="group" aria-label="Studio mode">
            <button
              type="button"
              onClick={() => setStudioMode('guided')}
              className={`min-h-[44px] rounded-full px-3.5 py-2 text-xs font-bold transition-colors ${studioMode === 'guided'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-200'
                }`}
            >
              Guided Projects ({ART_STUDIO_PILOT_PROJECTS.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setStudioMode('free');
                setStatusMessage('Free Draw mode: experiment with shapes, colours, coordinates & loops freely.');
              }}
              className={`min-h-[44px] rounded-full px-3.5 py-2 text-xs font-bold transition-colors ${studioMode === 'free'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-200'
                }`}
            >
              Free Draw &amp; Experiment
            </button>
          </div>
          {studioMode === 'guided' && (
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter projects by learner level">
              {(['all', 'primary', 'jhs', 'advanced'] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setTierFilter(tier)}
                  className={`min-h-[44px] rounded-full px-3.5 py-2 text-xs font-bold capitalize transition-colors ${tierFilter === tier
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                >
                  {tier === 'all' ? 'All Levels' : tier === 'jhs' ? 'JHS' : tier}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Project Selector (Guided) or Creative Starter Stamps (Free Draw) */}
      {studioMode === 'guided' ? (
        <>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {filteredProjects.map((proj) => {
              const active = proj.id === selectedProject.id;
              return (
                <button
                  key={proj.id}
                  type="button"
                  onClick={() => loadProject(proj)}
                  className={`rounded-2xl border p-3 text-left transition-all ${active
                    ? 'border-indigo-500 bg-indigo-50/70 shadow-sm'
                    : 'border-slate-200 bg-slate-50/50 hover:border-indigo-300'
                    }`}
                >
                  <span className="inline-block rounded-full border border-indigo-100 bg-white px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-indigo-700">
                    {proj.tierLabel}
                  </span>
                  <p className="mt-1 text-sm font-bold text-slate-900">{proj.title}</p>
                  <p className="mt-0.5 text-xs text-slate-600">{proj.conceptFocus}</p>
                </button>
              );
            })}
          </div>

          {/* Guided Learning Cycle Banner (Predict -> Execute -> Observe -> Modify -> Explain) */}
          <div className="min-w-0 max-w-full rounded-2xl border border-indigo-200 bg-indigo-50/60 p-3.5 text-xs text-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 font-extrabold text-indigo-950">
                  <Sparkles className="h-4 w-4 shrink-0 text-indigo-600" />
                  <span>{selectedProject.title} — Predict → Execute → Observe → Modify → Explain</span>
                </p>
                <p className="mt-0.5 text-[11px] text-indigo-900/80">
                  {selectedProject.curriculumAlignment.framework} ({selectedProject.curriculumAlignment.status === 'verified' ? 'Verified' : 'Alignment pending verification'})
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowObjectives((v) => !v)}
                  aria-expanded={showObjectives}
                  className="min-h-[44px] rounded-lg border border-indigo-300 bg-white px-3 py-2 text-xs font-bold text-indigo-800 hover:bg-indigo-100"
                >
                  {showObjectives ? 'Hide Goals' : 'Goals & Prereqs'}
                </button>
                {!inTransferMode && (
                  <button
                    type="button"
                    onClick={() => setShowWorkedExample((v) => !v)}
                    aria-expanded={showWorkedExample}
                    className="min-h-[44px] rounded-lg border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-900 hover:bg-sky-100"
                  >
                    {showWorkedExample ? 'Hide Example' : 'Worked Example'}
                  </button>
                )}
                {!inTransferMode && (
                  <button
                    type="button"
                    onClick={() =>
                      setRevealedHintCount((c) => {
                        const next = c >= selectedProject.progressiveHints.length ? 0 : c + 1;
                        if (next >= selectedProject.progressiveHints.length) {
                          setDisclosedProjectIds((prev) =>
                            prev.includes(selectedProject.id) ? prev : [...prev, selectedProject.id],
                          );
                        }
                        return next;
                      })
                    }
                    className="min-h-[44px] rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
                  >
                    {revealedHintCount === 0
                      ? 'Show Hint (1/3)'
                      : revealedHintCount < selectedProject.progressiveHints.length
                        ? `Next Hint (${revealedHintCount + 1}/${selectedProject.progressiveHints.length})`
                        : 'Hide Hints'}
                  </button>
                )}
                {!inTransferMode && (
                  <button
                    type="button"
                    onClick={() => setShowDebugTip((v) => !v)}
                    className="min-h-[44px] rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100"
                  >
                    {showDebugTip ? 'Hide Debug Tip' : 'Debug Tip'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleRestoreStarter}
                  className="min-h-[44px] rounded-lg border border-indigo-300 bg-white px-3 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
                >
                  Restore Starter
                </button>
              </div>
            </div>
            {inTransferMode ? (
              <div className="mt-2 rounded-xl border border-emerald-200 bg-emerald-50/80 p-2.5 text-xs text-emerald-950">
                <p className="font-bold">
                  Bonus Challenge: {selectedProject.transferChallenge.title}
                </p>
                <p className="mt-1 text-emerald-900">{selectedProject.transferChallenge.prompt}</p>
                <p className="mt-1 text-[11px] text-emerald-800">
                  Hints, Debug Tip, and Worked Example are hidden during the bonus challenge so you can test your own understanding.
                </p>
              </div>
            ) : (
              <div className="mt-2 grid min-w-0 gap-2 md:grid-cols-3">
                <div className="min-w-0">
                  <span className="font-bold text-indigo-900">1. Understand:</span> {selectedProject.understand}
                </div>
                <div className="min-w-0">
                  <span className="font-bold text-indigo-900">2. Predict:</span> {selectedProject.predictPrompt}
                </div>
                <div className="min-w-0">
                  <span className="font-bold text-indigo-900">3. Modify &amp; Observe:</span> {selectedProject.experimentHint}
                </div>
              </div>
            )}
            {selectedProject.culturalNote && (
              <p className="mt-2 rounded-lg border border-indigo-200/80 bg-white/80 px-2.5 py-1.5 text-[11px] text-slate-700">
                <strong>Design Note:</strong> {selectedProject.culturalNote.statement}
              </p>
            )}
            <div className="mt-2.5 flex min-w-0 flex-col gap-2 border-t border-indigo-200/70 pt-2 sm:flex-row sm:items-center">
              <label htmlFor="art-prediction-input" className="shrink-0 font-bold text-indigo-950">
                My Prediction:
              </label>
              <input
                id="art-prediction-input"
                type="text"
                value={predictionNote}
                onChange={(e) => setPredictionNote(e.target.value)}
                placeholder="Type what you expect to happen before clicking Run..."
                className="min-h-[44px] w-full min-w-0 flex-1 rounded-lg border border-indigo-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400"
              />
            </div>
            {showObjectives && (
              <div className="mt-2 grid min-w-0 gap-2 rounded-xl border border-indigo-200 bg-white p-3 sm:grid-cols-2">
                <div className="min-w-0">
                  <p className="font-bold text-indigo-950">Learning Objectives</p>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-700">
                    {selectedProject.learningObjectives.map((obj, idx) => (
                      <li key={idx}>{obj}</li>
                    ))}
                  </ul>
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-indigo-950">Prerequisites</p>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-700">
                    {selectedProject.prerequisites.map((pre, idx) => (
                      <li key={idx}>{pre}</li>
                    ))}
                  </ul>
                  <p className="mt-2 text-[11px] text-slate-500">
                    <strong>Curriculum:</strong> {selectedProject.curriculumAlignment.topicArea} ({selectedProject.curriculumAlignment.note})
                  </p>
                </div>
              </div>
            )}
            {!inTransferMode && showWorkedExample && (
              <div className="mt-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-950">
                <p className="font-bold">Worked Example (Distinct from Challenge): {selectedProject.workedExample.title}</p>
                <p className="mt-1 text-sky-900">{selectedProject.workedExample.description}</p>
                <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-sky-900">
                  {selectedProject.workedExample.steps.map((s, idx) => (
                    <li key={idx}>{s}</li>
                  ))}
                </ol>
                <p className="mt-1.5 font-semibold text-sky-950">
                  Key Takeaway: {selectedProject.workedExample.takeaway}
                </p>
              </div>
            )}
            {!inTransferMode && revealedHintCount > 0 && (
              <div className="mt-2 space-y-1 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950">
                <p className="font-bold">
                  Progressive Hints ({revealedHintCount} of {selectedProject.progressiveHints.length})
                </p>
                {selectedProject.progressiveHints.slice(0, revealedHintCount).map((hint, idx) => (
                  <p key={idx}>
                    <strong>Hint {idx + 1}:</strong> {hint}
                  </p>
                ))}
              </div>
            )}
            {!inTransferMode && showDebugTip && (
              <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-950">
                <strong>Debug Tip:</strong> {selectedProject.debugTip}
              </p>
            )}
          </div>
        </>
      ) : (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3.5 text-xs text-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 font-extrabold text-emerald-950">
                <Sparkles className="h-4 w-4 text-emerald-600" />
                Free Draw &amp; Creative Experimentation Canvas
              </p>
              <p className="mt-0.5 text-slate-700">
                Pick a starter stamp or build from scratch. Watch each block highlight as your turtle draws, inspect the live Python/Pseudocode, and export your artwork as PNG!
              </p>
            </div>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {ART_FREE_DRAW_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => loadFreeDrawTemplate(tpl)}
                className="min-h-[44px] rounded-xl border border-emerald-200 bg-white p-3 text-left hover:border-emerald-400 hover:bg-emerald-50/40"
              >
                <p className="text-xs font-bold text-emerald-950">{tpl.label}</p>
                <p className="mt-0.5 text-[11px] text-slate-600">{tpl.description}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <div className="grid min-w-0 gap-5 lg:grid-cols-12">
        {/* Left: Command Palette & Structured Block List */}
        <div className="min-w-0 space-y-3 lg:col-span-5">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
            <p className="mb-2 text-xs font-extrabold uppercase tracking-wider text-slate-600">
              Add Drawing Command
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['forward', 'Forward'],
                  ['backward', 'Backward'],
                  ['turnLeft', 'Turn Left'],
                  ['turnRight', 'Turn Right'],
                  ['repeat', 'Repeat Loop'],
                  ['setColor', 'Colour'],
                  ['setWidth', 'Width'],
                  ['penUp', 'Pen Up'],
                  ['penDown', 'Pen Down'],
                  ['goto', 'Go To (x,y)'],
                  ['setHeading', 'Face'],
                  ['clear', 'Clear'],
                ] as const
              ).map(([type, label]) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => addCommand(type)}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:border-indigo-400 hover:bg-indigo-50"
                >
                  <Plus className="h-3 w-3 text-indigo-600" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          {inputError && (
            <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
              {inputError}
            </div>
          )}

          <div className="max-h-[440px] space-y-2 overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                Program Blocks ({program.length})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Undo block edit"
                  disabled={undoStack.length === 0}
                  onClick={handleUndo}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-40"
                >
                  <Undo2 className="h-3.5 w-3.5" /> Undo
                </button>
                <button
                  type="button"
                  aria-label="Redo block edit"
                  disabled={redoStack.length === 0}
                  onClick={handleRedo}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-40"
                >
                  <Redo2 className="h-3.5 w-3.5" /> Redo
                </button>
                <button
                  type="button"
                  onClick={() => commitProgram(() => [])}
                  className="min-h-[44px] rounded-lg px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 hover:underline"
                >
                  Clear blocks
                </button>
              </div>
            </div>
            {program.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No blocks yet. Add a drawing command above to begin.
              </p>
            ) : (
              program.map((node, idx) => renderCommandRow(node, idx, 0, program.length, null))
            )}
          </div>
        </div>

        {/* Right: Responsive Drawing Canvas + Controls + Correspondence + Grading */}
        <div className="min-w-0 space-y-3 lg:col-span-7">
          <div
            id="art-studio-run-controls"
            tabIndex={-1}
            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:ring-offset-2"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleRunAnimated}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700"
              >
                <Play className="h-3.5 w-3.5" /> Run
              </button>
              <button
                type="button"
                onClick={handleStep}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-indigo-300 bg-white px-3.5 py-2 text-xs font-bold text-indigo-800 hover:bg-indigo-50"
              >
                <StepForward className="h-3.5 w-3.5" /> Step
              </button>
              <button
                type="button"
                onClick={handleStop}
                disabled={!isPlaying}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-40"
              >
                <Square className="h-3.5 w-3.5" /> Stop
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowGrid((g) => !g)}
                aria-pressed={showGrid}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Grid className="h-3.5 w-3.5" /> {showGrid ? 'Grid On' : 'Grid Off'}
              </button>
              <button
                type="button"
                onClick={() => setShowVisualTrace((v) => !v)}
                aria-pressed={showVisualTrace}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-indigo-300 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-900 hover:bg-indigo-100"
              >
                {showVisualTrace ? 'Hide Visual Trace' : 'Visual Trace'}
              </button>
              <button
                type="button"
                onClick={handleExportPng}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
              >
                <Download className="h-3.5 w-3.5" /> Export PNG
              </button>
            </div>
          </div>

          {showVisualTrace && (
            <VisualExecutionInspector
              sourceCode={emitPythonTurtleCode(program)}
              trace={buildArtVisualExecutionTrace(program, execResult)}
              title="Art Studio Visual Execution Trace"
            />
          )}

          <div className="min-w-0 max-w-full overflow-hidden rounded-2xl border-2 border-slate-200 bg-white shadow-inner">
            <svg
              viewBox={`0 0 ${ART_STUDIO_LIMITS.canvasWidth} ${ART_STUDIO_LIMITS.canvasHeight}`}
              className="block h-auto w-full max-w-full overflow-hidden"
              role="img"
              aria-label={`Art Studio canvas: ${visibleSegments.length} lines drawn, turtle at (${currentTurtle.x}, ${currentTurtle.y}), heading ${currentTurtle.heading} degrees`}
            >
              <rect
                x={0}
                y={0}
                width={ART_STUDIO_LIMITS.canvasWidth}
                height={ART_STUDIO_LIMITS.canvasHeight}
                fill="#FFFFFF"
              />
              {showGrid && STATIC_SVG_GRID}

              {visibleSegments.map((seg, idx) => {
                const isLatestActive =
                  (isPlaying || (visibleSteps > 0 && visibleSteps < execResult.trace.length)) &&
                  idx === visibleSegments.length - 1;
                const x1 = toSvgX(seg.from.x);
                const y1 = toSvgY(seg.from.y);
                const x2 = toSvgX(seg.to.x);
                const y2 = toSvgY(seg.to.y);
                if (!isLatestActive) {
                  return (
                    <line
                      key={`seg-${idx}`}
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={seg.color}
                      strokeWidth={seg.width}
                      strokeLinecap="round"
                    />
                  );
                }
                return (
                  <g key={`seg-${idx}`}>
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="#F59E0B"
                      strokeWidth={seg.width + 5}
                      strokeLinecap="round"
                      opacity={0.45}
                    />
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={seg.color}
                      strokeWidth={seg.width}
                      strokeLinecap="round"
                    />
                  </g>
                );
              })}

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

          <div
            role="status"
            aria-live="polite"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
          >
            <span className="font-medium text-slate-700">{effectiveStatusMessage}</span>
            <span className="font-mono text-xs text-slate-600">
              Pos: ({currentTurtle.x}, {currentTurtle.y}) • Heading: {currentTurtle.heading}° • Pen:{' '}
              {currentTurtle.penDown ? 'Down' : 'Up'}
            </span>
          </div>

          {execResult.offViewportSegments > 0 && (
            <p className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-900">
              Note: {execResult.offViewportSegments} line{execResult.offViewportSegments === 1 ? '' : 's'} extended past the visible viewport edge (clipped visually; logical coordinates remain exact).
            </p>
          )}

          {exportFeedback && (
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
              {exportFeedback}
            </p>
          )}

          {/* Deterministic Challenge Feedback (Guided) or Creative Summary (Free Draw) */}
          {studioMode === 'free' ? (
            <div className="rounded-2xl border border-emerald-200 bg-white p-3 text-xs text-slate-700">
              <div className="flex items-center justify-between">
                <p className="font-extrabold uppercase tracking-wider text-emerald-800">
                  Free Draw Creative Telemetry
                </p>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                  Open Sandbox
                </span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-slate-50 p-2">
                  <p className="text-[11px] text-slate-500">Lines Drawn</p>
                  <p className="text-sm font-extrabold text-slate-900">{execResult.segments.length}</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-2">
                  <p className="text-[11px] text-slate-500">Colours Used</p>
                  <p className="text-sm font-extrabold text-slate-900">{execResult.distinctColors.length}</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-2">
                  <p className="text-[11px] text-slate-500">Net Turn (Signed)</p>
                  <p className="text-sm font-extrabold text-slate-900">{formatSignedNetTurn(execResult.netTurnDegrees)}</p>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                  {inTransferMode
                    ? `Bonus Challenge: ${selectedProject.transferChallenge.title}`
                    : 'Build Check'}
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                    Net Turn: {formatSignedNetTurn(execResult.netTurnDegrees)}
                  </span>
                  <span
                    data-completion-tier={
                      inTransferMode
                        ? transferMastered
                          ? 'independent-transfer'
                          : 'in-progress'
                        : completionTier ?? 'in-progress'
                    }
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${!hasExecuted || visibleSteps === 0
                      ? 'bg-slate-100 text-slate-700'
                      : inTransferMode && transferMastered
                        ? 'bg-emerald-100 text-emerald-800'
                        : completionTier === 'guided-practice-completed'
                          ? 'bg-emerald-100 text-emerald-800'
                          : completionTier === 'assisted'
                            ? 'bg-sky-100 text-sky-900'
                            : 'bg-amber-100 text-amber-800'
                      }`}
                  >
                    {!hasExecuted || visibleSteps === 0
                      ? 'Reset — click Run to check'
                      : inTransferMode && transferMastered
                        ? 'Independent Transfer'
                        : completionTier === 'guided-practice-completed'
                          ? 'Guided Practice Completed'
                          : completionTier === 'assisted'
                            ? 'Assisted Completion'
                            : 'In Progress'}
                  </span>
                  {independentMasteryEarned && (
                    <span
                      data-independent-mastery="true"
                      className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-xs font-bold text-white"
                    >
                      Independent Mastery
                    </span>
                  )}
                </div>
              </div>
              {!inTransferMode && completionTier === 'assisted' && (
                <p className="mt-2 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] font-medium text-sky-950">
                  Great work completing this with guided help (Hint 3 disclosed). To demonstrate independent mastery without hints, try the fresh <strong>Independent Transfer Challenge</strong> below!
                </p>
              )}
              <ul className="mt-2 space-y-1.5 text-xs">
                {grade.checks.map((chk, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    {chk.passed ? (
                      <CheckCircle2 aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    ) : (
                      <XCircle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                    )}
                    <span>
                      <span
                        className={`mr-1.5 inline-block rounded px-1.5 py-0.5 text-[11px] font-bold ${chk.passed ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'
                          }`}
                      >
                        {chk.passed ? 'Passed' : 'Not yet'}
                      </span>
                      <strong className="text-slate-800">{chk.label}:</strong>{' '}
                      <span className="text-slate-600">{chk.detail}</span>
                    </span>
                  </li>
                ))}
              </ul>
              {grade.techniqueHints && grade.techniqueHints.length > 0 && (
                <div
                  role="note"
                  aria-label="Programming technique suggestion"
                  className="mt-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-900"
                >
                  {grade.techniqueHints.map((hint, idx) => (
                    <p key={idx}>{hint}</p>
                  ))}
                </div>
              )}
              {/* Layer B: Deterministic Conceptual Understanding Check (P2A-081, P2A-086, P2A-089, P2A-105, D14b) */}
              <div
                className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-2.5 text-xs"
                data-conceptual-status={conceptualStatus}
                data-concept-mode={inConceptReassessment ? 'reassessment' : 'primary'}
                data-concept-assisted-history={conceptualAssisted ? 'true' : 'false'}
                data-independent-mastery={independentMasteryEarned ? 'true' : 'false'}
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <p className="font-extrabold text-indigo-950">
                    {inConceptReassessment ? 'Fresh Concept Check (Reassessment)' : 'Quick Concept Check'}
                  </p>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                      conceptualStatus === 'concept-understood' || conceptualStatus === 'reassessment-passed'
                        ? 'bg-emerald-100 text-emerald-800'
                        : conceptualStatus === 'assisted-review'
                          ? 'bg-sky-100 text-sky-900'
                          : conceptualStatus === 'not-yet'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {conceptualStatus === 'reassessment-passed'
                      ? 'Reassessment Passed'
                      : conceptualStatus === 'concept-understood'
                        ? 'Concept Understood'
                        : conceptualStatus === 'assisted-review'
                          ? 'Assisted Review'
                          : conceptualStatus === 'not-yet'
                            ? curConcept.attempts >= MAX_CONCEPT_ATTEMPTS
                              ? 'Review explanation below'
                              : `Try again (${MAX_CONCEPT_ATTEMPTS - curConcept.attempts} try left)`
                            : 'Not answered yet'}
                  </span>
                </div>
                <p className="mt-1 font-medium text-slate-800">{activeConceptCheck.question}</p>
                <div className="mt-1.5 space-y-1">
                  {activeConceptCheck.options.map((opt, idx) => (
                    <label
                      key={idx}
                      className="flex min-h-[36px] cursor-pointer items-start gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-800 hover:border-indigo-300"
                    >
                      <input
                        type="radio"
                        name={`concept-${selectedProject.id}-${inConceptReassessment ? 're' : 'main'}`}
                        checked={curConcept.choice === idx}
                        disabled={
                          conceptualStatus === 'concept-understood' ||
                          conceptualStatus === 'reassessment-passed' ||
                          conceptualStatus === 'assisted-review' ||
                          curConcept.attempts >= MAX_CONCEPT_ATTEMPTS
                        }
                        onChange={() => {
                          updateCurConcept((prev) => ({ ...prev, choice: idx, checked: false }));
                        }}
                        className="mt-0.5"
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {curConcept.attempts >= MAX_CONCEPT_ATTEMPTS &&
                  conceptualStatus !== 'concept-understood' &&
                  conceptualStatus !== 'reassessment-passed' &&
                  conceptualStatus !== 'assisted-review' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          updateCurConcept((prev) => ({
                            ...prev,
                            choice: null,
                            checked: false,
                            attempts: 0,
                            primaryDisclosed: prev.inReassessment ? prev.primaryDisclosed : true,
                            reassessDisclosed: prev.inReassessment ? true : prev.reassessDisclosed,
                          }));
                        }}
                        className="min-h-[44px] rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-bold text-indigo-800 hover:bg-indigo-50"
                      >
                        Review &amp; Try Again
                      </button>
                      {!inConceptReassessment && (
                        <button
                          type="button"
                          onClick={() => {
                            updateCurConcept((prev) => ({
                              ...prev,
                              inReassessment: true,
                              primaryDisclosed: true,
                              choice: null,
                              checked: false,
                              attempts: 0,
                            }));
                          }}
                          className="min-h-[44px] rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                        >
                          Try Fresh Concept Check
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={
                          curConcept.choice === null ||
                          conceptualStatus === 'concept-understood' ||
                          conceptualStatus === 'reassessment-passed' ||
                          conceptualStatus === 'assisted-review'
                        }
                        onClick={() => {
                          updateCurConcept((prev) => {
                            const nextAttempts = prev.attempts + 1;
                            const isCorrect = prev.choice === activeConceptCheck.correctIndex;
                            const exhaustedNow = !isCorrect && nextAttempts >= MAX_CONCEPT_ATTEMPTS;
                            return {
                              ...prev,
                              checked: true,
                              attempts: nextAttempts,
                              primaryDisclosed: prev.primaryDisclosed || (!prev.inReassessment && exhaustedNow),
                              reassessDisclosed: prev.reassessDisclosed || (prev.inReassessment && exhaustedNow),
                              primaryMastered: prev.primaryMastered || (!prev.inReassessment && isCorrect && !prev.primaryDisclosed),
                              reassessPassed: prev.reassessPassed || (prev.inReassessment && isCorrect && !prev.reassessDisclosed),
                            };
                          });
                        }}
                        className="min-h-[44px] rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                      >
                        Check Answer
                      </button>
                      {!inConceptReassessment && conceptualStatus === 'assisted-review' && (
                        <button
                          type="button"
                          onClick={() => {
                            updateCurConcept((prev) => ({
                              ...prev,
                              inReassessment: true,
                              primaryDisclosed: true,
                              choice: null,
                              checked: false,
                              attempts: 0,
                            }));
                          }}
                          className="min-h-[44px] rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                        >
                          Try Fresh Concept Check
                        </button>
                      )}
                    </>
                  )}
                  {(curConcept.checked || activeCheckDisclosed) && (
                    <span className="text-[11px] font-medium text-slate-700">
                      {conceptualStatus === 'concept-understood' ||
                      conceptualStatus === 'reassessment-passed' ||
                      conceptualStatus === 'assisted-review' ||
                      curConcept.attempts >= MAX_CONCEPT_ATTEMPTS ||
                      activeCheckDisclosed
                        ? activeConceptCheck.explanation
                        : 'Not quite — think about the shape rules and try one more time.'}
                    </span>
                  )}
                </div>
              </div>

              {/* Layer B (P2A-087 Option A): Dedicated additional objective checks (when a project assesses multiple distinct conceptual objectives) */}
              {extraConceptChecks.map((extra) => {
                const stateKey = `${selectedProject.id}::${extra.id}`;
                const st = conceptStateByProject[stateKey] ?? EMPTY_CONCEPT_STATE;
                const inRe = st.inReassessment;
                const activeChk = inRe ? extra.reassessment : extra.primary;
                const activeDisclosed = inRe ? st.reassessDisclosed : st.primaryDisclosed;
                const stStatus:
                  | 'unanswered'
                  | 'not-yet'
                  | 'assisted-review'
                  | 'concept-understood'
                  | 'reassessment-passed' = st.reassessPassed
                  ? 'reassessment-passed'
                  : !inRe && st.primaryMastered
                    ? 'concept-understood'
                    : !st.checked
                      ? 'unanswered'
                      : st.choice === activeChk.correctIndex
                        ? activeDisclosed
                          ? 'assisted-review'
                          : inRe
                            ? 'reassessment-passed'
                            : 'concept-understood'
                        : 'not-yet';
                return (
                  <div
                    key={extra.id}
                    className="mt-2.5 rounded-xl border border-indigo-200 bg-indigo-50/50 p-2.5 text-xs"
                    data-concept-check-id={extra.id}
                    data-conceptual-status={stStatus}
                    data-concept-mode={inRe ? 'reassessment' : 'primary'}
                    data-concept-assisted-history={st.primaryDisclosed ? 'true' : 'false'}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <p className="font-extrabold text-indigo-950">
                        {inRe ? `${extra.label} (Reassessment)` : extra.label}
                      </p>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          stStatus === 'concept-understood' || stStatus === 'reassessment-passed'
                            ? 'bg-emerald-100 text-emerald-800'
                            : stStatus === 'assisted-review'
                              ? 'bg-sky-100 text-sky-900'
                              : stStatus === 'not-yet'
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {stStatus === 'reassessment-passed'
                          ? 'Reassessment Passed'
                          : stStatus === 'concept-understood'
                            ? 'Concept Understood'
                            : stStatus === 'assisted-review'
                              ? 'Assisted Review'
                              : stStatus === 'not-yet'
                                ? st.attempts >= MAX_CONCEPT_ATTEMPTS
                                  ? 'Review explanation below'
                                  : `Try again (${MAX_CONCEPT_ATTEMPTS - st.attempts} try left)`
                                : 'Not answered yet'}
                      </span>
                    </div>
                    <p className="mt-1 font-medium text-slate-800">{activeChk.question}</p>
                    <div className="mt-1.5 space-y-1">
                      {activeChk.options.map((opt, idx) => (
                        <label
                          key={idx}
                          className="flex min-h-[36px] cursor-pointer items-start gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-800 hover:border-indigo-300"
                        >
                          <input
                            type="radio"
                            name={`concept-${selectedProject.id}-${extra.id}-${inRe ? 're' : 'main'}`}
                            checked={st.choice === idx}
                            disabled={
                              stStatus === 'concept-understood' ||
                              stStatus === 'reassessment-passed' ||
                              stStatus === 'assisted-review' ||
                              st.attempts >= MAX_CONCEPT_ATTEMPTS
                            }
                            onChange={() => {
                              updateConceptByKey(stateKey, (prev) => ({
                                ...prev,
                                choice: idx,
                                checked: false,
                              }));
                            }}
                            className="mt-0.5"
                          />
                          <span>{opt}</span>
                        </label>
                      ))}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {st.attempts >= MAX_CONCEPT_ATTEMPTS &&
                      stStatus !== 'concept-understood' &&
                      stStatus !== 'reassessment-passed' &&
                      stStatus !== 'assisted-review' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              updateConceptByKey(stateKey, (prev) => ({
                                ...prev,
                                choice: null,
                                checked: false,
                                attempts: 0,
                                primaryDisclosed: prev.inReassessment ? prev.primaryDisclosed : true,
                                reassessDisclosed: prev.inReassessment ? true : prev.reassessDisclosed,
                              }));
                            }}
                            className="min-h-[44px] rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-bold text-indigo-800 hover:bg-indigo-50"
                          >
                            Review &amp; Try Again
                          </button>
                          {!inRe && (
                            <button
                              type="button"
                              onClick={() => {
                                updateConceptByKey(stateKey, (prev) => ({
                                  ...prev,
                                  inReassessment: true,
                                  primaryDisclosed: true,
                                  choice: null,
                                  checked: false,
                                  attempts: 0,
                                }));
                              }}
                              className="min-h-[44px] rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                            >
                              Try Fresh Concept Check
                            </button>
                          )}
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={
                              st.choice === null ||
                              stStatus === 'concept-understood' ||
                              stStatus === 'reassessment-passed' ||
                              stStatus === 'assisted-review'
                            }
                            onClick={() => {
                              updateConceptByKey(stateKey, (prev) => {
                                const nextAttempts = prev.attempts + 1;
                                const isCorrect = prev.choice === activeChk.correctIndex;
                                const exhaustedNow = !isCorrect && nextAttempts >= MAX_CONCEPT_ATTEMPTS;
                                return {
                                  ...prev,
                                  checked: true,
                                  attempts: nextAttempts,
                                  primaryDisclosed: prev.primaryDisclosed || (!prev.inReassessment && exhaustedNow),
                                  reassessDisclosed: prev.reassessDisclosed || (prev.inReassessment && exhaustedNow),
                                  primaryMastered:
                                    prev.primaryMastered || (!prev.inReassessment && isCorrect && !prev.primaryDisclosed),
                                  reassessPassed:
                                    prev.reassessPassed || (prev.inReassessment && isCorrect && !prev.reassessDisclosed),
                                };
                              });
                            }}
                            className="min-h-[44px] rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                          >
                            Check Answer
                          </button>
                          {!inRe && stStatus === 'assisted-review' && (
                            <button
                              type="button"
                              onClick={() => {
                                updateConceptByKey(stateKey, (prev) => ({
                                  ...prev,
                                  inReassessment: true,
                                  primaryDisclosed: true,
                                  choice: null,
                                  checked: false,
                                  attempts: 0,
                                }));
                              }}
                              className="min-h-[44px] rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                            >
                              Try Fresh Concept Check
                            </button>
                          )}
                        </>
                      )}
                      {(st.checked || activeDisclosed) && (
                        <span className="text-[11px] font-medium text-slate-700">
                          {stStatus === 'concept-understood' ||
                          stStatus === 'reassessment-passed' ||
                          stStatus === 'assisted-review' ||
                          st.attempts >= MAX_CONCEPT_ATTEMPTS ||
                          activeDisclosed
                            ? activeChk.explanation
                            : 'Not quite — compare the Repeat block and indented Python loop body and try one more time.'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Layer C: Independent Transfer Challenge Launcher (P2A-081, P2A-089) */}
              <div
                className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-2.5 text-xs"
                data-transfer-status={transferMastered ? 'independent-transfer' : 'in-progress'}
              >
                <div className="min-w-0 flex-1">
                  <p className="font-extrabold text-emerald-950">
                    Bonus Challenge: {selectedProject.transferChallenge.title}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-700">{selectedProject.transferChallenge.prompt}</p>
                </div>
                {inTransferMode ? (
                  <button
                    type="button"
                    onClick={handleExitTransferMode}
                    className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
                  >
                    Back to Guided Project
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleEnterTransferMode}
                    className="min-h-[44px] rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    {transferMastered ? 'Replay Bonus Challenge' : 'Try Bonus Challenge'}
                  </button>
                )}
              </div>

              <div className="mt-2.5 space-y-1.5 border-t border-slate-100 pt-2 text-xs text-slate-600">
                <p>
                  <strong>Explain &amp; Reflect (Not Graded — Discuss with Your Teacher):</strong>{' '}
                  {selectedProject.explainPrompt}
                </p>
                <p><strong>Independent Creative Challenge:</strong> {selectedProject.independentChallenge}</p>
                <p><strong>Master Extension:</strong> {selectedProject.masterExtension}</p>
              </div>
            </div>
          )}

          {/* Visual-to-Text Correspondence Panel */}
          <div className="min-w-0 max-w-full rounded-2xl border border-slate-200 bg-slate-900 p-3 text-slate-100">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-300">
                <Code2 className="h-4 w-4" /> Visual-to-Text Code Correspondence (Read-Only)
              </span>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setCodeTab('python')}
                  className={`min-h-[44px] rounded-md px-3 py-2 text-xs font-bold ${codeTab === 'python' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-200'
                    }`}
                >
                  Python
                </button>
                <button
                  type="button"
                  onClick={() => setCodeTab('pseudocode')}
                  className={`min-h-[44px] rounded-md px-3 py-2 text-xs font-bold ${codeTab === 'pseudocode' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-200'
                    }`}
                >
                  Pseudocode
                </button>
              </div>
            </div>
            <pre
              tabIndex={0}
              aria-label="Generated code preview"
              className="max-h-44 min-w-0 max-w-full overflow-auto rounded-xl bg-slate-950 p-2.5 font-mono text-xs leading-relaxed text-emerald-300 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              {emittedCode}
            </pre>
          </div>
        </div>
      </div>
    </section>
  );
}
