import type { SlideInteractiveConfig } from './interactive-schema';

export interface LessonMeta {
  title?: string;
  topic?: string;
  curriculum?: 'ges' | 'cambridge';
  class: string;
  subject: string;
  term: number;
  contentStandard: string;
  indicators: string[];
  narrationWordCount: number;
  estimatedNarrationMinutes: number;
  estimatedTotalMinutes: number;
}

export interface PronunciationEntry {
  term: string;
  respelling: string;
  languageOrContext: string;
  slides: string[];
}

export interface VocabularyEntry {
  term: string;
  studentFriendlyMeaning: string;
  pronunciationNote: string;
  firstUsedInSlide: string;
}

export interface MisconceptionEntry {
  misconception: string;
  slideId: string;
  howAddressed: string;
}

export interface SlideVisual {
  type: 'svg' | 'illustration';
  description: string;
  labels: string[];
  altText: string;
  svgCode: string | null;
  imagePrompt: string | null;
  imageUrl?: string;
}

export type AudioSource = 'tts' | 'human';

export interface SlideNarration {
  ttsStyleInstruction: string;
  script: string;
  ttsText?: string;
  audioSource?: AudioSource;
  audioUrl?: string;
  estSeconds: number;
  pauseCues: string[];
}

export interface SeedFaq {
  q: string;
  a: string;
}

export interface AskTeacherContext {
  summary: string;
  seedFaqs: SeedFaq[];
  outOfScopeRule: string;
}

export type CueStyle = 'ring' | 'arrow' | 'spotlight' | 'chip';

export type CueTarget =
  | { type: 'region'; x: number; y: number; w: number; h: number }
  | { type: 'chip'; index: number };

export interface PointerCue {
  id: string;
  sentenceIndex: number;
  startSec: number;
  endSec: number;
  style: CueStyle;
  target: CueTarget;
  label?: string;
  needsHumanCheck?: boolean;
}

export type TimingMethod = 'forced-align' | 'silence-detect' | 'estimated';

export interface LessonSection {
  id: string;
  order: number;
  title: string;
  goal: string;
  indicatorIds: string[];
  slideIds: string[];
  stopPoints?: string[];
  checkpointId?: string | null;
  masteryCheck?: boolean;
  estimatedMinutes?: number;
  resumable?: boolean;
}

export interface VisualRevealStep {
  /** 1-based step index matching SVG class `reveal-step-<step>` */
  step: number;
  /** Audio timestamp (seconds) when this step reveals */
  atSec: number;
  /** Short student-facing label shown in the live step indicator pill */
  label?: string;
}

export type WhiteboardEvent =
  | {
      id: string;
      atSec: number;
      type: 'plot';
      x: number;
      y: number;
      label?: string;
      color?: string;
      marker?: 'dot' | 'cross';
      traceAxes?: boolean;
      note?: string;
    }
  | {
      id: string;
      atSec: number;
      type: 'drawLine';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      label?: string;
      color?: string;
      dashed?: boolean;
      note?: string;
    }
  | {
      id: string;
      atSec: number;
      type: 'estimate';
      direction: 'xToY' | 'yToX';
      x: number;
      y: number;
      label?: string;
      note?: string;
    }
  | {
      id: string;
      atSec: number;
      type: 'callout';
      text: string;
      tone?: 'info' | 'success' | 'warning' | 'danger';
    };

export interface ScatterWhiteboardConfig {
  kind: 'scatter-plot';
  title: string;
  subtitle?: string;
  pillText?: string;
  notepadTitle?: string;
  xLabel: string;
  yLabel: string;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  xTicks: number[];
  yTicks: number[];
  /** Optional static background points already on the grid at t=0 (e.g. for line-of-best-fit slides) */
  initialPoints?: Array<{ x: number; y: number; color?: string; marker?: 'dot' | 'cross' }>;
  /** Optional static fitted line already on the grid at t=0 (e.g. for estimate slides) */
  initialLine?: { x1: number; y1: number; x2: number; y2: number; color?: string };
  events: WhiteboardEvent[];
}

export interface PieSliceEvent {
  id: string;
  atSec: number;
  label: string;
  value: number;
  color: string;
  displayValue?: string;
  note?: string;
}

export interface PieWhiteboardConfig {
  kind: 'pie-chart';
  title: string;
  subtitle?: string;
  pillText?: string;
  notepadTitle?: string;
  total: number;
  slices: PieSliceEvent[];
  callouts?: Array<{ id: string; atSec: number; text: string; tone?: 'info' | 'success' | 'warning' | 'danger' }>;
}

export interface WaffleBlockEvent {
  id: string;
  atSec: number;
  label: string;
  cells: number;
  color: string;
  note?: string;
}

export interface WaffleWhiteboardConfig {
  kind: 'waffle-grid';
  title: string;
  subtitle?: string;
  pillText?: string;
  notepadTitle?: string;
  /** Optional second comparison waffle grid (e.g. Group A vs Group B) */
  compareLabel?: string;
  gridLabel?: string;
  blocks: WaffleBlockEvent[];
  compareBlocks?: WaffleBlockEvent[];
  callouts?: Array<{ id: string; atSec: number; text: string; tone?: 'info' | 'success' | 'warning' | 'danger' }>;
}

export interface BarEvent {
  id: string;
  atSec: number;
  label: string;
  value: number;
  color: string;
  note?: string;
}

export interface BarWhiteboardConfig {
  kind: 'bar-chart';
  title: string;
  subtitle?: string;
  pillText?: string;
  notepadTitle?: string;
  xLabel: string;
  yLabel: string;
  yMax: number;
  yTicks: number[];
  bars: BarEvent[];
  callouts?: Array<{ id: string; atSec: number; text: string; tone?: 'info' | 'success' | 'warning' | 'danger' }>;
}

export interface VennRegionEvent {
  id: string;
  atSec: number;
  region: 'left' | 'both' | 'right' | 'outside';
  value: number;
  label?: string;
  note?: string;
}

export interface VennWhiteboardConfig {
  kind: 'venn-diagram';
  title: string;
  subtitle?: string;
  pillText?: string;
  notepadTitle?: string;
  leftTitle: string;
  rightTitle: string;
  outsideTitle?: string;
  regions: VennRegionEvent[];
  callouts?: Array<{ id: string; atSec: number; text: string; tone?: 'info' | 'success' | 'warning' | 'danger' }>;
}

export interface AlgebraStepEvent {
  id: string;
  atSec: number;
  /** Math expression shown on the chalkboard line, e.g. "3x + 5 = 20" or "10% = 21 ÷ 3 = 7" */
  expr: string;
  /** Optional short operation pill shown on the right of the line, e.g. "÷ 3", "− 5", "Check ✓" */
  opTag?: string;
  /** Visual emphasis for the step line */
  tone?: 'info' | 'success' | 'warning' | 'danger';
  /** Optional student-friendly explanation ticked off in the right-hand Teacher Notepad */
  note?: string;
}

export interface AlgebraStepsWhiteboardConfig {
  kind: 'algebra-steps';
  title: string;
  subtitle?: string;
  pillText?: string;
  notepadTitle?: string;
  /** Pinned problem statement shown at the top of the chalkboard from t=0 */
  problem: string;
  steps: AlgebraStepEvent[];
}

export type NumberLineEvent =
  | {
      id: string;
      atSec: number;
      type: 'point';
      value: number;
      label?: string;
      color?: string;
      tone?: 'info' | 'success' | 'warning' | 'danger';
      note?: string;
    }
  | {
      id: string;
      atSec: number;
      type: 'jump';
      from: number;
      to: number;
      label?: string;
      color?: string;
      arcDir?: 'up' | 'down';
      tone?: 'info' | 'success' | 'warning' | 'danger';
      note?: string;
    }
  | {
      id: string;
      atSec: number;
      type: 'gap';
      from: number;
      to: number;
      label?: string;
      color?: string;
      tone?: 'info' | 'success' | 'warning' | 'danger';
      note?: string;
    }
  | {
      id: string;
      atSec: number;
      type: 'range';
      from: number;
      to: number;
      label?: string;
      color?: string;
      tone?: 'info' | 'success' | 'warning' | 'danger';
      note?: string;
    };

export interface NumberLineWhiteboardConfig {
  kind: 'number-line';
  title: string;
  subtitle?: string;
  pillText?: string;
  notepadTitle?: string;
  problem?: string;
  min: number;
  max: number;
  step: number;
  tickLabels?: Record<string, string>;
  leftCue?: string;
  rightCue?: string;
  unit?: string;
  events: NumberLineEvent[];
}

export type LiveGraphWhiteboardConfig =
  | ScatterWhiteboardConfig
  | PieWhiteboardConfig
  | WaffleWhiteboardConfig
  | BarWhiteboardConfig
  | VennWhiteboardConfig
  | AlgebraStepsWhiteboardConfig
  | NumberLineWhiteboardConfig;

export interface LessonSlide {
  id: string;
  order: number;
  sectionId?: string;
  title: string;
  purpose: string;
  onScreenText: string[];
  visual: SlideVisual;
  narration: SlideNarration;
  keyIdeas: string[];
  indicatorIds: string[];
  askTeacherContext: AskTeacherContext;
  teacherNote: string;
  timingMethod?: TimingMethod;
  audioHash?: string;
  cues?: PointerCue[];
  /** Optional progressive SVG reveal schedule synced to audio playback (class `reveal-step-<n>`). */
  revealSteps?: VisualRevealStep[];
  /** Optional live vector whiteboard animation config synced to audio playback (falls back to visual.svgCode). */
  whiteboard?: LiveGraphWhiteboardConfig;
  /** Optional versioned interactive activity config(s) resolved via InteractiveEngineRegistry (Step 3). */
  interactive?: SlideInteractiveConfig | SlideInteractiveConfig[];
}

export interface WrongFeedback {
  optionId?: string;
  hotspotId?: string;
  condition?: string;
  hintText: string;
  misconceptionTargeted: string;
}

export interface McqItem {
  id: string;
  type: 'mcq';
  question?: string;
  prompt?: string;
  options: Array<{ id: string; text: string }>;
  correctOptionId: string;
  explanation: string;
  onCorrect?: { text: string };
  onWrong: WrongFeedback[];
  indicatorId: string;
  cognitiveLevel: string;
}

export interface SequenceItem {
  id: string;
  type: 'sequence';
  prompt?: string;
  question?: string;
  items?: Array<{ id: string; text: string }>;
  steps?: Array<{ id: string; text: string }>;
  correctOrder: string[];
  explanation: string;
  onCorrect?: { text: string };
  onWrong: WrongFeedback[];
  indicatorId: string;
  cognitiveLevel: string;
}

export interface TapDiagramHotspot {
  id: string;
  label: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  w?: number;
  h?: number;
}

export interface TapDiagramItem {
  id: string;
  type: 'tapDiagram';
  diagramSlideId: string;
  playerNote?: string;
  question?: string;
  prompt?: string;
  hotspots: TapDiagramHotspot[];
  correctHotspotId: string;
  explanation: string;
  onCorrect?: { text: string };
  onWrong: WrongFeedback[];
  indicatorId: string;
  cognitiveLevel: string;
}

export type AssessmentItem = McqItem | SequenceItem | TapDiagramItem;

export interface LessonCheckpoint {
  id: string;
  sectionId?: string;
  afterSlide?: string;
  afterSlideId?: string;
  coversSlides?: string[];
  retryRule: string;
  items: AssessmentItem[];
}

export interface MasteryCheck {
  sectionId?: string;
  passMark: number;
  items: AssessmentItem[];
}

export interface LessonSummary {
  recapScript: string;
  recapAudioUrl?: string;
  takeaways: string[];
}

export interface ExtensionActivity {
  title: string;
  materials: string[];
  steps: string[];
  safetyNote: string;
  expectedObservation: string;
}

export interface CoverageMatrixRow {
  indicatorId: string;
  slides: string[];
  checkpointItems: string[];
}

export interface VerifyFlag {
  claim: string;
  slideId: string;
  reason: string;
}

export interface NarratedLesson {
  lessonId: string;
  schemaVersion: string;
  schemaExtensions?: string[];
  meta: LessonMeta;
  learningOutcomes: string[];
  sections?: LessonSection[];
  pronunciationGuide: PronunciationEntry[];
  vocabulary: VocabularyEntry[];
  misconceptionsAddressed: MisconceptionEntry[];
  slides: LessonSlide[];
  checkpoints: LessonCheckpoint[];
  masteryCheck: MasteryCheck;
  summary: LessonSummary;
  extensionActivity?: ExtensionActivity;
  coverageMatrix: CoverageMatrixRow[];
  verifyFlags: VerifyFlag[];
}

export const NARRATED_LESSON_CDN_BUCKET = 'gamedu-69888475-f5783.firebasestorage.app';
export const NARRATED_LESSON_CDN_PREFIX = 'story-spark-preview/narrated-lessons';

export function lessonMediaUrl(lessonId: string, relPath: string, versionHash?: string): string {
  if (/^https?:\/\//i.test(relPath)) return relPath;
  const objectPath = `${NARRATED_LESSON_CDN_PREFIX}/${lessonId}/${relPath.replace(/^\/+/, '')}`;
  const vParam = versionHash ? `&v=${encodeURIComponent(versionHash)}` : '';
  return `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(NARRATED_LESSON_CDN_BUCKET)}/o/${encodeURIComponent(objectPath)}?alt=media${vParam}`;
}
