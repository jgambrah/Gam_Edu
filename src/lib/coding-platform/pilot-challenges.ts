/**
 * Original Guided Coding Platform Pilot Challenges (Step 5H).
 *
 * Differentiated across Primary, JHS, and Advanced learners.
 * Compatible with Python Academy, Logic Lab, and InlineCodePlayground (`code-playground` 1.0.0).
 * Supports the learning cycle:
 * Understand -> Predict -> Experiment -> Execute -> Observe -> Debug -> Explain -> Master.
 */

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
  publicTests: Array<{
    name: string;
    stdin: string;
    expectedOutput: string;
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
    predictPrompt: 'If a meat pie costs 6 cedis and you buy 4 pies, what should the program print?',
    experimentHint: 'Run with inputs 6 and 4, then test with 12 and 3.',
    debugTip: 'Remember input() returns text, so wrap it in int(input()) before multiplying!',
    explainPrompt: 'What happens if you multiply "6" * 4 without int() in Python?',
    masterExtension: 'Add a 2-cedi juice price to the total and print both the subtotal and final total.',
    pythonStarter: 'price = int(input())\nqty = int(input())\n# Fix the calculation below\ntotal = price + qty\nprint("Total:", total)\n',
    pythonSolution: 'price = int(input())\nqty = int(input())\ntotal = price * qty\nprint("Total:", total)\n',
    pseudocodeStarter: 'DECLARE Price, Qty, Total : INTEGER\nINPUT Price\nINPUT Qty\nTotal ← Price * Qty\nOUTPUT "Total:", Total\n',
    publicTests: [
      { name: '4 pies at 6 cedis', stdin: '6\n4', expectedOutput: 'Total: 24' },
      { name: '3 snacks at 12 cedis', stdin: '12\n3', expectedOutput: 'Total: 36' },
    ],
  },
  {
    id: 'code-jhs-grade-classifier',
    tier: 'jhs',
    tierLabel: 'JHS (Basic 7–9)',
    title: 'Score Band Classifier',
    conceptFocus: 'Selection (if / elif / else) and boundary testing',
    understand: 'Ordered if/elif/else branches test conditions from top to bottom and run only the first matching branch.',
    predictPrompt: 'What should print for scores 85, 65, and 42? Check the exact boundary at 80 and 50!',
    experimentHint: 'Test boundary scores 80, 79, 50, and 49 in the Input box.',
    debugTip: 'Check whether >= or > is needed so that an exact score of 80 earns Distinction.',
    explainPrompt: 'Why must `score >= 80` be checked BEFORE `score >= 50`?',
    masterExtension: 'Reject invalid scores (< 0 or > 100) with "Invalid" before checking the bands.',
    pythonStarter: 'score = int(input())\nif score > 80:\n    print("Distinction")\nelif score >= 50:\n    print("Pass")\nelse:\n    print("Retry")\n',
    pythonSolution: 'score = int(input())\nif score >= 80:\n    print("Distinction")\nelif score >= 50:\n    print("Pass")\nelse:\n    print("Retry")\n',
    pseudocodeStarter: 'DECLARE Score : INTEGER\nINPUT Score\nIF Score >= 80 THEN\n  OUTPUT "Distinction"\nELSE\n  IF Score >= 50 THEN\n    OUTPUT "Pass"\n  ELSE\n    OUTPUT "Retry"\n  ENDIF\nENDIF\n',
    publicTests: [
      { name: 'Boundary 80', stdin: '80', expectedOutput: 'Distinction' },
      { name: 'Mid pass 62', stdin: '62', expectedOutput: 'Pass' },
      { name: 'Below pass 49', stdin: '49', expectedOutput: 'Retry' },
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
    pseudocodeStarter: 'DECLARE N, I, Total : INTEGER\nINPUT N\nTotal ← 0\nFOR I ← 1 TO N\n  IF I MOD 2 = 0 THEN\n    Total ← Total + I\n  ENDIF\nNEXT I\nOUTPUT Total\n',
    publicTests: [
      { name: 'Up to 6 (2+4+6)', stdin: '6', expectedOutput: '12' },
      { name: 'Up to 10 (2+4+6+8+10)', stdin: '10', expectedOutput: '30' },
      { name: 'Up to 1 (none)', stdin: '1', expectedOutput: '0' },
    ],
  },
];
