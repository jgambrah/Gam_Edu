/**
 * Shared Coding & Drawing Execution Contract (Step 5H Foundation).
 *
 * Provides reusable, language-agnostic interfaces for:
 * - Student-friendly diagnostics (syntax, runtime, timeout, input errors)
 * - Deterministic drawing command interfaces shared between Art Studio and future Code Playground bridges
 * - Future-ready optional execution trace hooks (without requiring the full advanced tracer in Step 5H)
 *
 * Security: Pure TypeScript types and deterministic string formatting only.
 * Zero eval(), zero new Function(), zero network or Firestore access.
 */

export type CodingLanguage = 'python' | 'pseudocode' | 'sql' | 'art-blocks';

export type DiagnosticCategory =
  | 'syntax'
  | 'name'
  | 'indentation'
  | 'type'
  | 'value'
  | 'math'
  | 'index'
  | 'input'
  | 'timeout'
  | 'limit'
  | 'security'
  | 'runtime';

export interface CodingDiagnostic {
  category: DiagnosticCategory;
  rawError: string;
  headline: string;
  explanation: string;
  fixHint: string;
  line?: number;
}

/**
 * Future-ready execution trace event interface.
 * Foundation engines may emit lightweight step events (e.g. Art Studio drawing steps)
 * while full Python/Pseudocode line-by-line tracing remains a separately gated future extension.
 */
export interface ExecutionTraceEvent {
  stepIndex: number;
  commandId?: string;
  line?: number;
  label: string;
  detail?: string;
}

export interface ExecutionTraceHook {
  maxEvents: number;
  onEvent?: (event: ExecutionTraceEvent) => void;
}

export interface SharedCodingResult {
  language: CodingLanguage;
  ok: boolean;
  stdout: string;
  diagnostic?: CodingDiagnostic | null;
  timedOut?: boolean;
  stoppedByUser?: boolean;
  passed?: boolean | null;
  traceEvents?: ExecutionTraceEvent[];
  /** Optional Phase B bounded visual execution trace (backward-compatible; omitted when trace capture is off). */
  visualTrace?: import('./visual-execution').VisualExecutionTrace;
}

export interface DrawingPoint {
  x: number;
  y: number;
}

export interface DrawingSegment {
  from: DrawingPoint;
  to: DrawingPoint;
  color: string;
  width: number;
  stepIndex: number;
}

export const DRAWING_COMMAND_TYPES = [
  'forward',
  'backward',
  'turnRight',
  'turnLeft',
  'penUp',
  'penDown',
  'setColor',
  'setWidth',
  'goto',
  'setHeading',
  'clear',
  'repeat',
] as const;

export type DrawingCommandType = (typeof DRAWING_COMMAND_TYPES)[number];

export interface DrawingCommandInterface {
  id: string;
  type: DrawingCommandType;
}

/**
 * Translates raw sandbox / interpreter error strings into clear, age-appropriate
 * student diagnostics with an actionable next step.
 */
export function formatFriendlyCodingError(rawError: string | undefined | null): CodingDiagnostic | null {
  if (!rawError || !rawError.trim()) return null;
  const raw = rawError.trim();
  const lineMatch = raw.match(/line\s+(\d+)/i);
  const line = lineMatch ? Number.parseInt(lineMatch[1], 10) : undefined;
  const lineSuffix = line ? ` on line ${line}` : '';

  if (/stopped by user|execution stopped/i.test(raw)) {
    return {
      category: 'timeout',
      rawError: raw,
      headline: 'Program stopped',
      explanation: 'You stopped the program before it finished running.',
      fixHint: 'Edit your code or click Run when you are ready to try again.',
      line,
    };
  }

  if (/took too long|ran for too long|timed?\s*out|loop that never ends|step limit|too many steps/i.test(raw)) {
    return {
      category: 'timeout',
      rawError: raw,
      headline: 'Program took too long (possible infinite loop)',
      explanation: 'Your code ran for longer than the safe classroom time or step limit.',
      fixHint: 'Check your while/repeat loops to make sure the counter changes and the stop condition is reached.',
      line,
    };
  }

  if (/IndentationError/i.test(raw)) {
    return {
      category: 'indentation',
      rawError: raw,
      headline: `Indentation mistake${lineSuffix}`,
      explanation: 'Python uses spaces at the start of a line to group code inside if, for, while, or def blocks.',
      fixHint: 'Use 4 spaces consistently after a colon (:), and keep lines in the same block aligned.',
      line,
    };
  }

  if (/SyntaxError/i.test(raw)) {
    return {
      category: 'syntax',
      rawError: raw,
      headline: `Syntax mistake${lineSuffix}`,
      explanation: 'Python could not understand the structure of that line.',
      fixHint: 'Check for a missing colon (:), unclosed quote (" or \'), or unmatched bracket ( ).',
      line,
    };
  }

  if (/NameError/i.test(raw)) {
    const varMatch = raw.match(/name '([^']+)' is not defined/i);
    const varName = varMatch ? `'${varMatch[1]}'` : 'a variable';
    return {
      category: 'name',
      rawError: raw,
      headline: `Unknown name ${varName}${lineSuffix}`,
      explanation: `You used ${varName} before giving it a value, or its spelling/capitalisation differs.`,
      fixHint: `Check the spelling of ${varName} and make sure it is assigned before this line.`,
      line,
    };
  }

  if (/ZeroDivisionError/i.test(raw)) {
    return {
      category: 'math',
      rawError: raw,
      headline: `Division by zero${lineSuffix}`,
      explanation: 'In mathematics and computing, dividing a number by 0 is undefined.',
      fixHint: 'Check the divisor with an if statement (for example: if count != 0:) before dividing.',
      line,
    };
  }

  if (/EOFError/i.test(raw)) {
    return {
      category: 'input',
      rawError: raw,
      headline: `Missing input value${lineSuffix}`,
      explanation: 'Your program called input() more times than the number of lines in the Input box.',
      fixHint: 'Add one input value per line in the Program Input box before clicking Run.',
      line,
    };
  }

  if (/TypeError/i.test(raw)) {
    return {
      category: 'type',
      rawError: raw,
      headline: `Incompatible data types${lineSuffix}`,
      explanation: 'You combined two different types (such as adding text and a number) in an unsupported way.',
      fixHint: 'Convert numbers with int() or float(), or convert to text with str() before joining.',
      line,
    };
  }

  if (/ValueError/i.test(raw)) {
    return {
      category: 'value',
      rawError: raw,
      headline: `Invalid value${lineSuffix}`,
      explanation: 'A function received the right type, but a value it could not convert or use.',
      fixHint: 'Check that inputs passed to int() or float() contain valid numbers.',
      line,
    };
  }

  if (/IndexError/i.test(raw)) {
    return {
      category: 'index',
      rawError: raw,
      headline: `List index out of range${lineSuffix}`,
      explanation: 'Your code tried to read a position that does not exist in the list or string.',
      fixHint: 'Remember Python lists start at index 0 and end at len(items) - 1.',
      line,
    };
  }

  if (/too long|exceeds|limit|disabled|safely/i.test(raw)) {
    return {
      category: 'limit',
      rawError: raw,
      headline: 'Safe sandbox limit reached',
      explanation: raw,
      fixHint: 'Keep programs concise and within the classroom resource limits.',
      line,
    };
  }

  return {
    category: 'runtime',
    rawError: raw,
    headline: `Runtime error${lineSuffix}`,
    explanation: raw,
    fixHint: 'Read the line mentioned above, trace your variables step by step, and test with a smaller example.',
    line,
  };
}
