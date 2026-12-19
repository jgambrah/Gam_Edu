/**
 * Original Guided Coding Platform Pilot Challenges (Step 5H-R1).
 *
 * Differentiated across Primary, JHS, and Advanced learners.
 * Schema-compliant with `code-playground` 1.0.0 (`expectedStdout`, P2A-011).
 * Both Python and Pseudocode starters are intentionally buggy so starters fail >= 1 test
 * while reference solutions pass 100% of public tests.
 */

import type { CodePlaygroundInteractiveConfig } from '@/lib/narrated-lessons/interactive-schema';

export type CodingChallengeTier = 'primary' | 'jhs' | 'advanced';

export interface CodingPilotChallenge {
  id: string;
  tier: CodingChallengeTier;
  tierLabel: string;
  title: string;
  conceptFocus: string;
  understand: string;
  predictPrompt: string;
  experimentHint: string;
  debugTip: string;
  explainPrompt: string;
  masterExtension: string;
  pythonStarter: string;
  pythonSolution: string;
  pseudocodeStarter: string;
  pseudocodeSolution: string;
  publicTests: Array<{
    name: string;
    stdin: string;
    expectedStdout: string;
  }>;
}

export const CODING_PLATFORM_PILOT_CHALLENGES: CodingPilotChallenge[] = [
  {
    id: 'code-primary-canteen-receipt',
    tier: 'primary',
    tierLabel: 'Primary (Basic 4–6)',
    title: 'Canteen Snack Total',
    conceptFocus: 'Input, variables, multiplication, and clear output',
    understand: 'Programs take inputs, store them in named variables, compute a result, and print the output.',
    predictPrompt: 'If a meat pie costs 6 cedis and you buy 4 pies, what does the buggy starter print instead of 24?',
    experimentHint: 'Run with inputs 6 and 4, spot why it prints 10, then fix + to *.',
    debugTip: 'Remember input() returns text, so wrap it in int(input()) before multiplying!',
    explainPrompt: 'What happens if you multiply "6" * 4 without int() in Python?',
    masterExtension: 'Add a 2-cedi juice price to the total and print both the subtotal and final total.',
    pythonStarter: 'price = int(input())\nqty = int(input())\n# Fix the calculation below\ntotal = price + qty\nprint("Total:", total)\n',
    pythonSolution: 'price = int(input())\nqty = int(input())\ntotal = price * qty\nprint("Total:", total)\n',
    pseudocodeStarter: 'DECLARE Price, Qty, Total : INTEGER\nINPUT Price\nINPUT Qty\n// Fix the calculation below\nTotal \u2190 Price + Qty\nOUTPUT "Total:", Total\n',
    pseudocodeSolution: 'DECLARE Price, Qty, Total : INTEGER\nINPUT Price\nINPUT Qty\nTotal \u2190 Price * Qty\nOUTPUT "Total:", Total\n',
    publicTests: [
      { name: '4 pies at 6 cedis', stdin: '6\n4', expectedStdout: 'Total: 24' },
      { name: '3 snacks at 12 cedis', stdin: '12\n3', expectedStdout: 'Total: 36' },
      { name: '0 items (boundary)', stdin: '15\n0', expectedStdout: 'Total: 0' },
    ],
  },
  {
    id: 'code-jhs-grade-classifier',
    tier: 'jhs',
    tierLabel: 'JHS (Basic 7–9)',
    title: 'Score Band Classifier',
    conceptFocus: 'Selection (if / elif / else) and boundary testing',
    understand: 'Ordered if/elif/else branches test conditions from top to bottom and run only the first matching branch.',
    predictPrompt: 'What does the starter print for exact boundary score 80? Check > vs >=!',
    experimentHint: 'Test boundary scores 80, 79, 50, and 49 in the Input box.',
    debugTip: 'Change `score > 80` to `score >= 80` so an exact score of 80 earns Distinction.',
    explainPrompt: 'Why must `score >= 80` be checked BEFORE `score >= 50`?',
    masterExtension: 'Reject invalid scores (< 0 or > 100) with "Invalid" before checking the bands.',
    pythonStarter: 'score = int(input())\nif score > 80:\n    print("Distinction")\nelif score >= 50:\n    print("Pass")\nelse:\n    print("Retry")\n',
    pythonSolution: 'score = int(input())\nif score >= 80:\n    print("Distinction")\nelif score >= 50:\n    print("Pass")\nelse:\n    print("Retry")\n',
    pseudocodeStarter: 'DECLARE Score : INTEGER\nINPUT Score\nIF Score > 80 THEN\n  OUTPUT "Distinction"\nELSE\n  IF Score >= 50 THEN\n    OUTPUT "Pass"\n  ELSE\n    OUTPUT "Retry"\n  ENDIF\nENDIF\n',
    pseudocodeSolution: 'DECLARE Score : INTEGER\nINPUT Score\nIF Score >= 80 THEN\n  OUTPUT "Distinction"\nELSE\n  IF Score >= 50 THEN\n    OUTPUT "Pass"\n  ELSE\n    OUTPUT "Retry"\n  ENDIF\nENDIF\n',
    publicTests: [
      { name: 'Maximum score 100', stdin: '100', expectedStdout: 'Distinction' },
      { name: 'Boundary 80 (Distinction)', stdin: '80', expectedStdout: 'Distinction' },
      { name: 'Adjacent 79 (Pass)', stdin: '79', expectedStdout: 'Pass' },
      { name: 'Boundary 50 (Pass)', stdin: '50', expectedStdout: 'Pass' },
      { name: 'Adjacent 49 (Retry)', stdin: '49', expectedStdout: 'Retry' },
      { name: 'Minimum score 0', stdin: '0', expectedStdout: 'Retry' },
    ],
  },
  {
    id: 'code-advanced-bounded-accumulator',
    tier: 'advanced',
    tierLabel: 'Advanced (SHS / IGCSE)',
    title: 'Even-Number Running Sum Debugger',
    conceptFocus: 'Count-controlled loops, modulo filtering, and off-by-one debugging',
    understand: 'In Python, `range(1, n + 1)` includes `n`, whereas `range(1, n)` stops at `n - 1`.',
    predictPrompt: 'For n = 6, the even numbers from 1 to 6 are 2, 4, 6 (sum = 12). What does the buggy starter print?',
    experimentHint: 'Run with n = 6 and observe why 6 is missing from the sum.',
    debugTip: 'Check the upper bound of range(1, n) — remember range stops one before the stop value!',
    explainPrompt: 'How does `i % 2 == 0` test whether an integer is even?',
    masterExtension: 'Also print the count of even numbers alongside their sum.',
    pythonStarter: 'n = int(input())\ntotal = 0\nfor i in range(1, n):\n    if i % 2 == 0:\n        total += i\nprint(total)\n',
    pythonSolution: 'n = int(input())\ntotal = 0\nfor i in range(1, n + 1):\n    if i % 2 == 0:\n        total += i\nprint(total)\n',
    pseudocodeStarter: 'DECLARE N, I, Total : INTEGER\nINPUT N\nTotal \u2190 0\nFOR I \u2190 1 TO N - 1\n  IF I MOD 2 = 0 THEN\n    Total \u2190 Total + I\n  ENDIF\nNEXT I\nOUTPUT Total\n',
    pseudocodeSolution: 'DECLARE N, I, Total : INTEGER\nINPUT N\nTotal \u2190 0\nFOR I \u2190 1 TO N\n  IF I MOD 2 = 0 THEN\n    Total \u2190 Total + I\n  ENDIF\nNEXT I\nOUTPUT Total\n',
    publicTests: [
      { name: 'Up to 6 (2+4+6)', stdin: '6', expectedStdout: '12' },
      { name: 'Up to 5 (2+4)', stdin: '5', expectedStdout: '6' },
      { name: 'Up to 10 (2+4+6+8+10)', stdin: '10', expectedStdout: '30' },
      { name: 'Up to 1 (none)', stdin: '1', expectedStdout: '0' },
    ],
  },
];

/**
 * Adapts a CodingPilotChallenge into a strictly schema-valid `code-playground` 1.0.0
 * interactive configuration consumable directly by `InteractiveEngineRegistry` & `InlineCodePlayground`.
 */
export function toCodePlaygroundConfig(ch: CodingPilotChallenge): CodePlaygroundInteractiveConfig {
  return {
    id: ch.id,
    engine: 'code-playground',
    schemaVersion: 1,
    minEngineVersion: '1.0.0',
    title: ch.title,
    instructions: `${ch.understand} ${ch.predictPrompt}`,
    accessibilityLabel: `${ch.title} interactive coding challenge`,
    fallbackText: `${ch.title}: ${ch.understand} Hint: ${ch.debugTip}`,
    languages: ['python', 'pseudocode'],
    pythonStarter: ch.pythonStarter,
    pseudocodeStarter: ch.pseudocodeStarter,
    publicTests: ch.publicTests.map((t) => ({
      stdin: t.stdin,
      expectedStdout: t.expectedStdout,
    })),
    hints: [ch.experimentHint, ch.debugTip],
  };
}
