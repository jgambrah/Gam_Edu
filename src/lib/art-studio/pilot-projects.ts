/**
 * Original Guided Creative Coding Pilot Projects for Art Studio (Phase A Refined).
 *
 * Differentiated across Primary (Basic 4–6), JHS (Basic 7–9), and Advanced (SHS / IGCSE) tiers.
 * Implements the Predict -> Execute -> Observe -> Modify -> Explain learning cycle.
 *
 * Integrity & Pedagogical Guarantees:
 * - Every starterProgram is genuinely incomplete or deliberately buggy and MUST FAIL grading on open (P2A-002).
 * - Every solutionProgram passes 100% of deterministic geometric & constraint checks.
 * - Mathematically equivalent solutions (e.g. turning right instead of left) are accepted.
 * - Progressive hints withhold the exact answer initially (P2A-072); exact steps are revealed only on request.
 * - Each project introduces at most 1 new command type vs earlier projects (P2A-073).
 * - Every learner-facing mathematical statement is verified true (P2A-067, P2A-069).
 * - Original Ghanaian-inspired patterns are clearly attributed as original designs without historical authenticity claims (P2A-066, P2A-068).
 * - Curriculum alignment is explicitly marked pending verification until official syllabus documents are supplied (P2A-070).
 */

import type { ArtChallengeGoal, ArtCommandNode } from './turtle-engine';

export type LearnerTier = 'primary' | 'jhs' | 'advanced';

export interface ArtWorkedExample {
  title: string;
  description: string;
  steps: string[];
  takeaway: string;
}

export interface ArtCurriculumAlignment {
  status: 'pending-verification' | 'verified';
  framework: string;
  topicArea: string;
  note: string;
}

export interface ArtCulturalNote {
  kind: 'original-geometric-inspired';
  statement: string;
}

/** Layer B (P2A-081): Deterministic conceptual understanding check separate from construction grading. */
export interface ArtConceptualCheck {
  question: string;
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  explanation: string;
  /** Zero-based indices into `learningObjectives` deterministically assessed by this check. */
  assessesObjectives: number[];
}

/** Layer C (P2A-081): Fresh equivalent transfer challenge (distinct values/orientation) graded without disclosure. */
export interface ArtTransferChallenge {
  title: string;
  prompt: string;
  starterProgram: ArtCommandNode[];
  solutionProgram: ArtCommandNode[];
  goal: ArtChallengeGoal;
  assessesObjectives: number[];
}

export interface ArtObjectiveAssessmentMap {
  objectiveIndex: number;
  objectiveText: string;
  evidenceLayers: Array<'construction' | 'conceptual' | 'transfer' | 'formative-reflection'>;
}

export interface ArtPilotProject {
  id: string;
  tier: LearnerTier;
  tierLabel: string;
  title: string;
  conceptFocus: string;
  learningObjectives: string[];
  prerequisites: string[];
  understand: string;
  predictPrompt: string;
  experimentHint: string;
  progressiveHints: [string, string, string];
  debugTip: string;
  workedExample: ArtWorkedExample;
  independentChallenge: string;
  /** Open-ended formative reflection prompt (explicitly non-auto-scored; self-check / teacher discussion). */
  explainPrompt: string;
  masterExtension: string;
  curriculumAlignment: ArtCurriculumAlignment;
  culturalNote?: ArtCulturalNote;
  conceptualCheck: ArtConceptualCheck;
  transferChallenge: ArtTransferChallenge;
  starterProgram: ArtCommandNode[];
  solutionProgram: ArtCommandNode[];
  goal: ArtChallengeGoal;
}

export const ART_STUDIO_PILOT_PROJECTS: ArtPilotProject[] = [
  {
    id: 'art-primary-square-garden',
    tier: 'primary',
    tierLabel: 'Primary (Basic 4–6)',
    title: 'Square Garden Path',
    conceptFocus: 'Steps in order, 90° turns, and Repeat loops',
    learningObjectives: [
      'Use a Repeat loop to draw 4 equal sides without writing the same blocks 4 times.',
      'Explain how the 4th side brings the turtle back to the start spot (closes the shape) while the 4th 90° turn makes it face the same way again (360° full turn).',
    ],
    prerequisites: [
      'Know what a square looks like (4 equal sides and 4 square corners).',
      'Know that a full turn all the way around is 360°.',
    ],
    understand:
      'A square has 4 equal sides and 4 square corners. The 4th side brings the turtle back to the start spot (closes the shape). The 4th 90° turn finishes the full 360° turn so the turtle faces the same way again.',
    predictPrompt:
      'The starter repeats 3 times. Before you click Run, how many sides will it draw, and will the fence close?',
    experimentHint:
      'Run the starter first and count the sides on the grid. Then test a larger Repeat count so the last side meets the start.',
    progressiveHints: [
      'Look at the gap in the fence after you click Run. Count how many sides are drawn and how many are missing.',
      'Open the Repeat block and check its repeat number. Each repeat draws 1 side and makes 1 corner turn.',
      'Change the Repeat count from 3 to 4 so the turtle draws all 4 sides and turns 360° in total.',
    ],
    debugTip:
      'If one side is missing, check your Repeat count and make sure every corner turn is 90°.',
    workedExample: {
      title: 'Two-Side Corner (L-Shape)',
      description: 'See how Repeat 2 draws two sides and stops halfway around a square:',
      steps: [
        'Repeat 2 times: Forward 60, Turn Left 90°.',
        'Round 1 draws the bottom edge and faces up (90°).',
        'Round 2 draws the right edge and faces left (180°).',
      ],
      takeaway: 'Each repeat adds 1 side and 90° of turning. The 4th side brings the turtle back to the start spot, and the 4th 90° turn makes it face the same way again (360°).',
    },
    independentChallenge:
      'Switch to Free Draw and build a giant square garden with side length 140 in your favourite colour, then add a smaller square path inside it.',
    explainPrompt:
      'Which step brings the turtle back to the start spot, and why do we still need the 4th 90° turn to face the start way again?',
    masterExtension:
      'Make the garden bigger with side length 120, pick Emerald green, and test whether turning right 90° also draws a closed square.',
    curriculumAlignment: {
      status: 'pending-verification',
      framework: 'NaCCA Primary Computing (Basic 4–6) & Primary Mathematics',
      topicArea: 'Sequencing, repetition loops, and properties of squares (90° right angles)',
      note: 'Pending verification against official NaCCA syllabus documents; no indicator codes claimed.',
    },
    conceptualCheck: {
      question: 'After drawing the 4th side of the square, why does the turtle still make a 4th 90° turn?',
      options: [
        'Because the 4th side has not reached the start spot yet.',
        'To finish the full 360° turn so the turtle faces the same way it started.',
        'To draw a 5th side around the garden.',
        'Because Repeat loops only work with odd numbers.',
      ],
      correctIndex: 1,
      explanation: 'The 4th side already brings the turtle back to the start spot; the 4th 90° turn finishes 4 × 90° = 360° so the turtle faces the same way again.',
      assessesObjectives: [1],
    },
    transferChallenge: {
      title: 'Right-Turn Mini Square (Side 70)',
      prompt: 'Build a closed 70-unit square turning RIGHT 90° using a Repeat loop, without using Hint 3.',
      starterProgram: [
        { id: 'sqt-1', type: 'setColor', color: '#16A34A' },
        { id: 'sqt-2', type: 'setWidth', width: 4 },
        {
          id: 'sqt-3',
          type: 'repeat',
          times: 2,
          body: [
            { id: 'sqt-4', type: 'forward', steps: 70 },
            { id: 'sqt-5', type: 'turnRight', degrees: 90 },
          ],
        },
      ],
      solutionProgram: [
        { id: 'sqt-1', type: 'setColor', color: '#16A34A' },
        { id: 'sqt-2', type: 'setWidth', width: 4 },
        {
          id: 'sqt-3',
          type: 'repeat',
          times: 4,
          body: [
            { id: 'sqt-4', type: 'forward', steps: 70 },
            { id: 'sqt-5', type: 'turnRight', degrees: 90 },
          ],
        },
      ],
      goal: {
        minSegments: 4,
        maxSegments: 4,
        requireRepeat: true,
        requireClosedShape: true,
        expectedNetTurnDegrees: 360,
        requireEqualSides: true,
        requireEqualTurns: true,
        minBoundingWidth: 65,
        minBoundingHeight: 65,
      },
      assessesObjectives: [0, 1],
    },
    starterProgram: [
      { id: 'sq-1', type: 'setColor', color: '#4F46E5' },
      { id: 'sq-2', type: 'setWidth', width: 4 },
      {
        id: 'sq-3',
        type: 'repeat',
        times: 3,
        body: [
          { id: 'sq-4', type: 'forward', steps: 100 },
          { id: 'sq-5', type: 'turnLeft', degrees: 90 },
        ],
      },
    ],
    solutionProgram: [
      { id: 'sq-1', type: 'setColor', color: '#4F46E5' },
      { id: 'sq-2', type: 'setWidth', width: 4 },
      {
        id: 'sq-3',
        type: 'repeat',
        times: 4,
        body: [
          { id: 'sq-4', type: 'forward', steps: 100 },
          { id: 'sq-5', type: 'turnLeft', degrees: 90 },
        ],
      },
    ],
    goal: {
      minSegments: 4,
      maxSegments: 4,
      requireRepeat: true,
      requireClosedShape: true,
      expectedNetTurnDegrees: 360,
      requireEqualSides: true,
      requireEqualTurns: true,
      minBoundingWidth: 90,
      minBoundingHeight: 90,
    },
  },
  {
    id: 'art-primary-colourful-triangle',
    tier: 'primary',
    tierLabel: 'Primary (Basic 4–6)',
    title: 'Two-Colour Triangle Pennant',
    conceptFocus: '120° corner turns, Pen Down, and two pen colours',
    learningObjectives: [
      'Distinguish the 60° inside corner of a triangle from the 120° outside turn the turtle must make.',
      'Use Pen Down and Set Colour to draw a closed 3-sided shape with 2 colours.',
    ],
    prerequisites: [
      'Completed Square Garden Path (Forward, Turn Left, Set Colour).',
      'Know that a straight line is 180° and a full turn is 360°.',
    ],
    understand:
      'A triangle with 3 equal sides has 3 sharp corners. To close in 3 turns, the turtle turns 120° each time because 3 × 120° = 360°.',
    predictPrompt:
      'The starter turns 60° at each corner and uses only red. Before you click Run, what shape do you think it will draw?',
    experimentHint:
      'Run the starter and notice why the sides open too wide. Test a bigger turn angle so the 3 sides meet, and swap one colour block so 2 colours show.',
    progressiveHints: [
      'With 60° turns, 3 turns only add up to 180° (halfway around). A closed shape needs 360° in total.',
      'Divide 360° by 3 corners to find the turn angle. Also look at the second Set Colour block before the last side.',
      'Change both 60° turns to 120°, add a final 120° turn if you want the turtle to face right again, and change the second Set Colour block from red to amber.',
    ],
    debugTip:
      'If the 3 sides look like half a regular hexagon instead of a closed triangle, each corner turn is too small. Watch the Net Turn readout and check how much turning is still missing from 360°.',
    workedExample: {
      title: 'Inside Corners vs Outside Turtle Turns (Square & Pentagon)',
      description: 'Compare inside corners and outside turtle turns on two different closed shapes:',
      steps: [
        'Square (4 sides): each inside corner is 90°, so the turtle turns 180° − 90° = 90° outside (4 × 90° = 360°).',
        'Regular pentagon (5 sides): each inside corner is 108°, so the turtle turns 180° − 108° = 72° outside.',
        'Five turns of 72° add up to 5 × 72° = 360°, closing the pentagon cleanly.',
      ],
      takeaway: 'The turtle always turns the outside angle (180° minus the inside corner). Sharper inside corners need bigger turtle turns!',
    },
    independentChallenge:
      'Draw a colourful flag banner made of 3 triangles in a row, each using a different pair of colours.',
    explainPrompt:
      'Why does the turtle turn 120° when the inside corner of the triangle is only 60°?',
    masterExtension:
      'Try drawing the same triangle using a Repeat 3 loop, or change the side length to 140 for a larger pennant.',
    curriculumAlignment: {
      status: 'pending-verification',
      framework: 'NaCCA Primary Computing (Basic 4–6) & Primary Mathematics',
      topicArea: 'Angles on a straight line (180°), full turns (360°), and properties of triangles',
      note: 'Pending verification against official NaCCA syllabus documents; no indicator codes claimed.',
    },
    conceptualCheck: {
      question: 'An equal-sided triangle has 60° inside corners. Why must the turtle turn 120° at each corner instead of 60°?',
      options: [
        'Because turning 60° three times only turns 180° (half a hexagon); the turtle turns the outside angle 180° − 60° = 120° so 3 turns reach 360°.',
        'Because a triangle has 6 sides.',
        'Because the turtle can only turn in steps of 100°.',
        'Because 60° turns draw a closed square.',
      ],
      correctIndex: 0,
      explanation: 'At every corner, inside angle + outside turn = 180°. For a 60° inside corner, the outside turn is 120°, and 3 × 120° = 360°.',
      assessesObjectives: [0],
    },
    transferChallenge: {
      title: 'Right-Turn Two-Colour Triangle (Side 100)',
      prompt: 'Draw a closed 3-sided equal triangle of side 100 turning RIGHT in 2 colours, without using Hint 3.',
      starterProgram: [
        { id: 'trt-0', type: 'penDown' },
        { id: 'trt-1', type: 'setColor', color: '#0284C7' },
        { id: 'trt-2', type: 'setWidth', width: 4 },
        { id: 'trt-3', type: 'forward', steps: 100 },
        { id: 'trt-4', type: 'turnRight', degrees: 90 },
        { id: 'trt-5', type: 'forward', steps: 100 },
        { id: 'trt-6', type: 'turnRight', degrees: 90 },
        { id: 'trt-7', type: 'setColor', color: '#16A34A' },
        { id: 'trt-8', type: 'forward', steps: 100 },
      ],
      solutionProgram: [
        { id: 'trt-0', type: 'penDown' },
        { id: 'trt-1', type: 'setColor', color: '#0284C7' },
        { id: 'trt-2', type: 'setWidth', width: 4 },
        { id: 'trt-3', type: 'forward', steps: 100 },
        { id: 'trt-4', type: 'turnRight', degrees: 120 },
        { id: 'trt-5', type: 'forward', steps: 100 },
        { id: 'trt-6', type: 'turnRight', degrees: 120 },
        { id: 'trt-7', type: 'setColor', color: '#16A34A' },
        { id: 'trt-8', type: 'forward', steps: 100 },
        { id: 'trt-9', type: 'turnRight', degrees: 120 },
      ],
      goal: {
        minSegments: 3,
        maxSegments: 3,
        minDistinctColors: 2,
        requireClosedShape: true,
        requireEqualSides: true,
        requireEqualTurns: true,
        minBoundingWidth: 90,
      },
      assessesObjectives: [0, 1],
    },
    starterProgram: [
      { id: 'tr-0', type: 'penDown' },
      { id: 'tr-1', type: 'setColor', color: '#DC2626' },
      { id: 'tr-2', type: 'setWidth', width: 4 },
      { id: 'tr-3', type: 'forward', steps: 120 },
      { id: 'tr-4', type: 'turnLeft', degrees: 60 },
      { id: 'tr-5', type: 'forward', steps: 120 },
      { id: 'tr-6', type: 'turnLeft', degrees: 60 },
      { id: 'tr-7', type: 'setColor', color: '#DC2626' },
      { id: 'tr-8', type: 'forward', steps: 120 },
    ],
    solutionProgram: [
      { id: 'tr-0', type: 'penDown' },
      { id: 'tr-1', type: 'setColor', color: '#DC2626' },
      { id: 'tr-2', type: 'setWidth', width: 4 },
      { id: 'tr-3', type: 'forward', steps: 120 },
      { id: 'tr-4', type: 'turnLeft', degrees: 120 },
      { id: 'tr-5', type: 'forward', steps: 120 },
      { id: 'tr-6', type: 'turnLeft', degrees: 120 },
      { id: 'tr-7', type: 'setColor', color: '#D97706' },
      { id: 'tr-8', type: 'forward', steps: 120 },
      { id: 'tr-9', type: 'turnLeft', degrees: 120 },
    ],
    goal: {
      minSegments: 3,
      maxSegments: 3,
      minDistinctColors: 2,
      requireClosedShape: true,
      requireEqualSides: true,
      requireEqualTurns: true,
      minBoundingWidth: 100,
    },
  },
  {
    id: 'art-primary-adinkra-cross',
    tier: 'primary',
    tierLabel: 'Primary (Basic 4–6)',
    title: 'Four-Way Cross Pattern',
    conceptFocus: 'Four matching arms, Backward steps, and Repeat loops',
    learningObjectives: [
      'Use Forward and Backward steps of the same length so the turtle returns to the center.',
      'Build a 4-arm cross with Repeat loops and 2 colours, and tell apart 4-way shape symmetry from 2-colour symmetry.',
    ],
    prerequisites: [
      'Completed Square Garden Path and Two-Colour Triangle Pennant.',
      'Know that 4 quarter-turns of 90° make a full 360° circle.',
    ],
    understand:
      'A 4-way cross has 4 equal arms that point right, up, left, and down. Going Forward 80 then Backward 80 brings the turtle back to the center. The shape has 4-way turn symmetry, but because two next-door arms are amber and two are green, the colour pattern has only 1 mirror line.',
    predictPrompt:
      'The starter draws 3 arms in amber and stops early. Before you click Run, which direction will be missing an arm?',
    experimentHint:
      'Run the starter and see which side is empty. Update the second colour and second Repeat block so all 4 arms show in 2 colours.',
    progressiveHints: [
      'Count the arms on the canvas: the first loop draws 2 arms (right and up), and the second loop draws only 1 arm (left).',
      'Look at the second Set Colour block and the second Repeat count. Both need an update to finish the 4th arm in a new colour.',
      'Change the second Set Colour block to Emerald green and change the second Repeat count from 1 to 2.',
    ],
    debugTip:
      'Count the lines on the canvas: each arm needs one step out and one matching step back, and 4 quarter-turns complete 360°.',
    workedExample: {
      title: 'Two-Arm Straight Bar',
      description: 'See how Forward and Backward draw two opposite arms from the center (0, 0):',
      steps: [
        'Forward 60 draws the right arm to (60, 0).',
        'Backward 60 retraces back to the center (0, 0).',
        'Turn Left 180°, Forward 60, Backward 60 draws the left arm and returns to (0, 0).',
      ],
      takeaway: 'Using Forward and Backward with the same distance always brings the turtle home to the center.',
    },
    independentChallenge:
      'Create an 8-arm star in Free Draw by changing the turn to 45° and repeating 8 times in two alternating colours.',
    explainPrompt:
      'Look at your finished 4-arm cross. If you fold it across a mirror line, do the shape symmetry and the colour symmetry match along the same number of fold lines? Why or why not?',
    masterExtension:
      'Add a shorter inner cross with 40-step arms in a third colour by turning 45° first.',
    curriculumAlignment: {
      status: 'pending-verification',
      framework: 'NaCCA Primary Computing (Basic 4–6) & Primary Mathematics',
      topicArea: 'Quarter turns (90°), symmetry, and loop repetition',
      note: 'Pending verification against official NaCCA syllabus documents; no indicator codes claimed.',
    },
    culturalNote: {
      kind: 'original-geometric-inspired',
      statement:
        'Original geometric cross pattern created for coding practice; not a historical Adinkra symbol and no specific cultural source is claimed.',
    },
    conceptualCheck: {
      question: 'Why does the 4-arm cross have 4-way shape symmetry, but only 1 mirror line when you also match its colours (right & up amber; left & down green)?',
      options: [
        'Because the 4 arms have different lengths.',
        'Because turning by 90° keeps the cross outline identical, but moves amber arms onto green arms; only the diagonal fold swaps amber with amber and green with green.',
        'Because Backward steps erase colour.',
        'Because a cross has no mirror lines at all.',
      ],
      correctIndex: 1,
      explanation: 'All 4 arms have equal length (4-way shape symmetry), but two next-door amber arms and two next-door green arms only match across one diagonal fold line (y = x).',
      assessesObjectives: [1],
    },
    transferChallenge: {
      title: 'Compact 4-Way Cross (Arm Length 60, Right Turns)',
      prompt: 'Draw a 4-arm cross of arm length 60 turning RIGHT 90° in 2 colours using Repeat loops, without Hint 3.',
      starterProgram: [
        { id: 'adt-1', type: 'setColor', color: '#4F46E5' },
        { id: 'adt-2', type: 'setWidth', width: 5 },
        {
          id: 'adt-3',
          type: 'repeat',
          times: 2,
          body: [
            { id: 'adt-4', type: 'forward', steps: 60 },
            { id: 'adt-5', type: 'backward', steps: 60 },
            { id: 'adt-6', type: 'turnRight', degrees: 90 },
          ],
        },
        { id: 'adt-7', type: 'setColor', color: '#E11D48' },
        {
          id: 'adt-8',
          type: 'repeat',
          times: 1,
          body: [
            { id: 'adt-9', type: 'forward', steps: 60 },
            { id: 'adt-10', type: 'backward', steps: 60 },
            { id: 'adt-11', type: 'turnRight', degrees: 90 },
          ],
        },
      ],
      solutionProgram: [
        { id: 'adt-1', type: 'setColor', color: '#4F46E5' },
        { id: 'adt-2', type: 'setWidth', width: 5 },
        {
          id: 'adt-3',
          type: 'repeat',
          times: 2,
          body: [
            { id: 'adt-4', type: 'forward', steps: 60 },
            { id: 'adt-5', type: 'backward', steps: 60 },
            { id: 'adt-6', type: 'turnRight', degrees: 90 },
          ],
        },
        { id: 'adt-7', type: 'setColor', color: '#E11D48' },
        {
          id: 'adt-8',
          type: 'repeat',
          times: 2,
          body: [
            { id: 'adt-9', type: 'forward', steps: 60 },
            { id: 'adt-10', type: 'backward', steps: 60 },
            { id: 'adt-11', type: 'turnRight', degrees: 90 },
          ],
        },
      ],
      goal: {
        minSegments: 8,
        maxSegments: 8,
        requireRepeat: true,
        minDistinctColors: 2,
        expectedNetTurnDegrees: 360,
        minBoundingWidth: 110,
        minBoundingHeight: 110,
        targetPoints: [
          { x: 60, y: 0 },
          { x: 0, y: -60 },
          { x: -60, y: 0 },
          { x: 0, y: 60 },
        ],
      },
      assessesObjectives: [0, 1],
    },
    starterProgram: [
      { id: 'ad-1', type: 'setColor', color: '#D97706' },
      { id: 'ad-2', type: 'setWidth', width: 5 },
      {
        id: 'ad-3',
        type: 'repeat',
        times: 2,
        body: [
          { id: 'ad-4', type: 'forward', steps: 80 },
          { id: 'ad-5', type: 'backward', steps: 80 },
          { id: 'ad-6', type: 'turnLeft', degrees: 90 },
        ],
      },
      { id: 'ad-7', type: 'setColor', color: '#D97706' },
      {
        id: 'ad-8',
        type: 'repeat',
        times: 1,
        body: [
          { id: 'ad-9', type: 'forward', steps: 80 },
          { id: 'ad-10', type: 'backward', steps: 80 },
          { id: 'ad-11', type: 'turnLeft', degrees: 90 },
        ],
      },
    ],
    solutionProgram: [
      { id: 'ad-1', type: 'setColor', color: '#D97706' },
      { id: 'ad-2', type: 'setWidth', width: 5 },
      {
        id: 'ad-3',
        type: 'repeat',
        times: 2,
        body: [
          { id: 'ad-4', type: 'forward', steps: 80 },
          { id: 'ad-5', type: 'backward', steps: 80 },
          { id: 'ad-6', type: 'turnLeft', degrees: 90 },
        ],
      },
      { id: 'ad-7', type: 'setColor', color: '#16A34A' },
      {
        id: 'ad-8',
        type: 'repeat',
        times: 2,
        body: [
          { id: 'ad-9', type: 'forward', steps: 80 },
          { id: 'ad-10', type: 'backward', steps: 80 },
          { id: 'ad-11', type: 'turnLeft', degrees: 90 },
        ],
      },
    ],
    goal: {
      minSegments: 8,
      maxSegments: 8,
      requireRepeat: true,
      minDistinctColors: 2,
      expectedNetTurnDegrees: 360,
      minBoundingWidth: 150,
      minBoundingHeight: 150,
      targetPoints: [
        { x: 80, y: 0 },
        { x: 0, y: 80 },
        { x: -80, y: 0 },
        { x: 0, y: -80 },
      ],
    },
  },
  {
    id: 'art-jhs-hexagon-kente',
    tier: 'jhs',
    tierLabel: 'JHS (Basic 7–9)',
    title: 'Regular Hexagon Tile',
    conceptFocus: 'Regular polygons (360° ÷ n), Pen Up, and loop-to-Python correspondence',
    learningObjectives: [
      'Apply the exterior-angle rule (360° ÷ n) to close any regular n-sided polygon.',
      'Use Pen Up after completing a shape so future moves do not leave unwanted trails.',
      'Relate a Repeat 6 block directly to Python `for _ in range(6):`.',
    ],
    prerequisites: [
      'Comfortable with Repeat loops and 360° total turning from Primary projects.',
      'Basic integer division (360 ÷ 6).',
    ],
    understand:
      'Any regular n-sided polygon turns 360° ÷ n at each vertex so the turtle completes one full rotation. Adding Pen Up at the end lifts the pen cleanly.',
    predictPrompt:
      'The starter turns 45° six times (only 270° total). Before clicking Run, predict how much of a full loop is missing and whether the ends will meet.',
    experimentHint:
      'Run the starter and inspect the gap. Use the 360° ÷ n rule for n = 6 to test a new turn angle inside the Repeat block.',
    progressiveHints: [
      'The turtle currently turns 6 × 45° = 270°, which is 90° short of a full 360° closed loop.',
      'For a regular 6-sided polygon, divide 360° by 6 to find each exterior turn angle.',
      'Change Turn Left 45° inside the Repeat 6 block to Turn Left 60° so 6 × 60° = 360°.',
    ],
    debugTip:
      'Check the total turn readout: a closed regular hexagon must draw 6 equal sides and turn 360° in total.',
    workedExample: {
      title: 'Regular Pentagon (n = 5)',
      description: 'Apply the 360° ÷ n rule to a 5-sided polygon:',
      steps: [
        'Number of sides: n = 5.',
        'Exterior turn angle: 360° ÷ 5 = 72°.',
        'Repeat 5 { Forward 70; Turn Left 72° } closes the pentagon, then Pen Up lifts the pen.',
      ],
      takeaway: 'Every regular polygon follows one rule: sides × exterior turn = 360°.',
    },
    independentChallenge:
      'Use the 360° ÷ n rule in Free Draw to build a regular octagon (n = 8) and a regular nonagon (n = 9) side by side.',
    explainPrompt:
      'Compare the Visual blocks with the Python preview: how does Repeat 6 map to `for _ in range(6):`?',
    masterExtension:
      'Wrap your hexagon in an outer Repeat 6 loop with a 60° turn to make an overlapping 6-petal flower. To translate each hexagon into a true honeycomb with no gaps or overlaps, random shifts will not work: shift the next column right by 1.5 × side (112.5) and stagger up or down by (√3 ÷ 2) × side (≈ 65), and shift vertical neighbours by √3 × side (≈ 130).',
    curriculumAlignment: {
      status: 'pending-verification',
      framework: 'NaCCA JHS Computing (Basic 7–9) & JHS Mathematics',
      topicArea: 'Exterior angles of regular polygons (360° ÷ n) and counted iteration loops',
      note: 'Pending verification against official NaCCA syllabus documents; no indicator codes claimed.',
    },
    conceptualCheck: {
      question: 'In Python, `for _ in range(6):` matches `Repeat 6`. Why is `t.penup()` placed AFTER the loop rather than inside it?',
      options: [
        'Placing Pen Up inside the loop would lift the pen after the 1st side so sides 2–6 would not draw; placing it after the loop lifts the pen cleanly once all 6 sides finish.',
        'Because Python does not allow Pen Up inside loops.',
        'Because Pen Up changes the turn angle from 45° to 60°.',
        'Because hexagons only have 5 sides.',
      ],
      correctIndex: 0,
      explanation: 'Placing Pen Up after the Repeat 6 loop ensures all 6 sides draw while lifting the pen cleanly before any future move.',
      assessesObjectives: [0, 1, 2],
    },
    transferChallenge: {
      title: 'Regular Octagon Tile (n = 8) with Clean Pen Up',
      prompt: 'Apply 360° ÷ n to close a regular 8-sided octagon (side 55) and lift the pen cleanly at the end, without Hint 3.',
      starterProgram: [
        { id: 'hxt-1', type: 'setColor', color: '#0284C7' },
        { id: 'hxt-2', type: 'setWidth', width: 3 },
        {
          id: 'hxt-3',
          type: 'repeat',
          times: 8,
          body: [
            { id: 'hxt-4', type: 'forward', steps: 55 },
            { id: 'hxt-5', type: 'turnLeft', degrees: 60 },
          ],
        },
        { id: 'hxt-6', type: 'penUp' },
      ],
      solutionProgram: [
        { id: 'hxt-1', type: 'setColor', color: '#0284C7' },
        { id: 'hxt-2', type: 'setWidth', width: 3 },
        {
          id: 'hxt-3',
          type: 'repeat',
          times: 8,
          body: [
            { id: 'hxt-4', type: 'forward', steps: 55 },
            { id: 'hxt-5', type: 'turnLeft', degrees: 45 },
          ],
        },
        { id: 'hxt-6', type: 'penUp' },
      ],
      goal: {
        minSegments: 8,
        maxSegments: 8,
        recommendedRepeat: true,
        requireClosedShape: true,
        expectedNetTurnDegrees: 360,
        requireEqualSides: true,
        requireEqualTurns: true,
        requirePenUpAtEnd: true,
        minBoundingWidth: 110,
      },
      assessesObjectives: [0, 1, 2],
    },
    starterProgram: [
      { id: 'hx-1', type: 'setColor', color: '#D97706' },
      { id: 'hx-2', type: 'setWidth', width: 3 },
      {
        id: 'hx-3',
        type: 'repeat',
        times: 6,
        body: [
          { id: 'hx-4', type: 'forward', steps: 75 },
          { id: 'hx-5', type: 'turnLeft', degrees: 45 },
        ],
      },
      { id: 'hx-6', type: 'penUp' },
    ],
    solutionProgram: [
      { id: 'hx-1', type: 'setColor', color: '#D97706' },
      { id: 'hx-2', type: 'setWidth', width: 3 },
      {
        id: 'hx-3',
        type: 'repeat',
        times: 6,
        body: [
          { id: 'hx-4', type: 'forward', steps: 75 },
          { id: 'hx-5', type: 'turnLeft', degrees: 60 },
        ],
      },
      { id: 'hx-6', type: 'penUp' },
    ],
    goal: {
      minSegments: 6,
      maxSegments: 6,
      recommendedRepeat: true,
      requireClosedShape: true,
      expectedNetTurnDegrees: 360,
      requireEqualSides: true,
      requireEqualTurns: true,
      requirePenUpAtEnd: true,
      minBoundingWidth: 120,
    },
  },
  {
    id: 'art-jhs-coordinate-diamond',
    tier: 'jhs',
    tierLabel: 'JHS (Basic 7–9)',
    title: 'Four-Quadrant Coordinate Diamond',
    conceptFocus: 'Cartesian Go To (x, y), negative coordinates, and Lift-Move-Draw pen control',
    learningObjectives: [
      'Distinguish the 4 vertices lying ON the x- and y-axes ((0, 100), (100, 0), (0, -100), (-100, 0)) from the 4 slanted sides whose interiors lie one in each quadrant (I–IV), so the full diamond spans all four quadrants.',
      'Combine Pen Up, Go To (x, y), and Pen Down ("Lift → Move → Draw") to start a shape away from the origin.',
    ],
    prerequisites: [
      'Completed Two-Colour Triangle Pennant (Pen Down) and Regular Hexagon Tile (Pen Up).',
      'Basic Cartesian plane: x runs left (−) to right (+); y runs down (−) to up (+).',
    ],
    understand:
      'Go To (x, y) moves the turtle right to a grid point. The 4 corners lie ON the x- and y-axes (not inside any quadrant). Each slanted side joins two axis corners so its interior lies inside one quadrant, and together the 4 sides enclose an area spanning all four quadrants. Use Pen Up → Go To → Pen Down to jump without leaving a line from (0, 0).',
    predictPrompt:
      'The starter plots (0, 100) → (100, 0) → (0, -100) → (-100, 0) and stops. Before clicking Run, which coordinate must you visit last to close the diamond?',
    experimentHint:
      'Step through the starter blocks and watch the Pos (x, y) readout. Add one Go To block at the end so the fourth edge returns to the starting vertex.',
    progressiveHints: [
      'Look at the first point where Pen Down starts drawing: (0, 100). The starter currently ends at (-100, 0).',
      'To close any polygon plotted with Go To, the final Go To block must match the first drawn vertex.',
      'Click "+ Go To (x,y)" and set x = 0, y = 100 so the fourth side connects (-100, 0) back to (0, 100).',
    ],
    debugTip:
      'Step through your Go To blocks and check the Pos (x, y) readout: to close a polygon plotted by coordinates, the last point visited must match the first vertex where Pen Down started.',
    workedExample: {
      title: 'Lift → Move → Draw: A Horizontal Line Above the Origin',
      description: 'How the 3-step pen pattern moves without leaving a stray line from (0, 0):',
      steps: [
        '1. Lift: Pen Up (stops drawing while moving).',
        '2. Move: Go To (-50, 40) (jumps cleanly to the left endpoint).',
        '3. Draw: Pen Down, then Go To (50, 40) (draws a clean 100-unit horizontal segment).',
      ],
      takeaway: 'Always lift the pen before jumping to a new starting coordinate, then put Pen Down before drawing.',
    },
    independentChallenge:
      'Draw two nested diamonds centered at (0, 0) using coordinates (±100, 0)/(0, ±100) and (±50, 0)/(0, ±50) in contrasting colours without any connecting line between them.',
    explainPrompt:
      'Why use Pen Up before the first Go To? Why do the 4 corners lie ON the axes instead of inside a quadrant, while each slanted side’s interior lies inside a single quadrant?',
    masterExtension:
      'Add horizontal and vertical axis diagonals inside the diamond using Pen Up, Go To, and Pen Down.',
    curriculumAlignment: {
      status: 'pending-verification',
      framework: 'NaCCA JHS Computing (Basic 7–9) & JHS Mathematics',
      topicArea: 'Four-quadrant Cartesian coordinates and absolute positioning commands',
      note: 'Pending verification against official NaCCA syllabus documents; no indicator codes claimed.',
    },
    conceptualCheck: {
      question: 'Which statement accurately describes the vertex (0, 100) and the slanted side connecting (0, 100) to (100, 0)?',
      options: [
        'Both the vertex and the side lie strictly inside Quadrant I.',
        'The vertex (0, 100) lies ON the positive y-axis (not inside any quadrant), while the interior of the slanted side from (0, 100) to (100, 0) lies inside Quadrant I.',
        'The slanted side crosses all four quadrants by itself.',
        'The vertex (0, 100) lies on the x-axis.',
      ],
      correctIndex: 1,
      explanation: 'Points with x = 0 or y = 0 lie ON the axes. Each slanted side connects two adjacent axis vertices, so its interior lies in one quadrant (I, II, III, or IV).',
      assessesObjectives: [0, 1],
    },
    transferChallenge: {
      title: 'Compact Coordinate Diamond (±60)',
      prompt: 'Close a smaller four-quadrant diamond with axis vertices at ±60 using Lift → Move → Draw, without Hint 3.',
      starterProgram: [
        { id: 'dmt-1', type: 'setColor', color: '#7C3AED' },
        { id: 'dmt-2', type: 'setWidth', width: 3 },
        { id: 'dmt-3', type: 'penUp' },
        { id: 'dmt-4', type: 'goto', x: 0, y: 60 },
        { id: 'dmt-5', type: 'penDown' },
        { id: 'dmt-6', type: 'goto', x: 60, y: 0 },
        { id: 'dmt-7', type: 'goto', x: 0, y: -60 },
        { id: 'dmt-8', type: 'goto', x: -60, y: 0 },
      ],
      solutionProgram: [
        { id: 'dmt-1', type: 'setColor', color: '#7C3AED' },
        { id: 'dmt-2', type: 'setWidth', width: 3 },
        { id: 'dmt-3', type: 'penUp' },
        { id: 'dmt-4', type: 'goto', x: 0, y: 60 },
        { id: 'dmt-5', type: 'penDown' },
        { id: 'dmt-6', type: 'goto', x: 60, y: 0 },
        { id: 'dmt-7', type: 'goto', x: 0, y: -60 },
        { id: 'dmt-8', type: 'goto', x: -60, y: 0 },
        { id: 'dmt-9', type: 'goto', x: 0, y: 60 },
      ],
      goal: {
        minSegments: 4,
        maxSegments: 4,
        requireClosedShape: true,
        requireEqualSides: true,
        requireEqualTurns: true,
        targetPoints: [
          { x: 0, y: 60 },
          { x: 60, y: 0 },
          { x: 0, y: -60 },
          { x: -60, y: 0 },
        ],
      },
      assessesObjectives: [0, 1],
    },
    starterProgram: [
      { id: 'dm-1', type: 'setColor', color: '#0284C7' },
      { id: 'dm-2', type: 'setWidth', width: 3 },
      { id: 'dm-3', type: 'penUp' },
      { id: 'dm-4', type: 'goto', x: 0, y: 100 },
      { id: 'dm-5', type: 'penDown' },
      { id: 'dm-6', type: 'goto', x: 100, y: 0 },
      { id: 'dm-7', type: 'goto', x: 0, y: -100 },
      { id: 'dm-8', type: 'goto', x: -100, y: 0 },
    ],
    solutionProgram: [
      { id: 'dm-1', type: 'setColor', color: '#0284C7' },
      { id: 'dm-2', type: 'setWidth', width: 3 },
      { id: 'dm-3', type: 'penUp' },
      { id: 'dm-4', type: 'goto', x: 0, y: 100 },
      { id: 'dm-5', type: 'penDown' },
      { id: 'dm-6', type: 'goto', x: 100, y: 0 },
      { id: 'dm-7', type: 'goto', x: 0, y: -100 },
      { id: 'dm-8', type: 'goto', x: -100, y: 0 },
      { id: 'dm-9', type: 'goto', x: 0, y: 100 },
    ],
    goal: {
      minSegments: 4,
      maxSegments: 4,
      requireClosedShape: true,
      requireEqualSides: true,
      requireEqualTurns: true,
      targetPoints: [
        { x: 0, y: 100 },
        { x: 100, y: 0 },
        { x: 0, y: -100 },
        { x: -100, y: 0 },
      ],
    },
  },
  {
    id: 'art-jhs-kente-band',
    tier: 'jhs',
    tierLabel: 'JHS (Basic 7–9)',
    title: 'Woven Geometric Tile Band',
    conceptFocus: 'Coordinate translation, spacing arithmetic, alternating colours, and modular loops',
    learningObjectives: [
      'Calculate uniform horizontal spacing using tile width plus gap (70 + 10 = +80 stride).',
      'Combine Pen Up / Go To / Pen Down with Repeat loops to translate identical geometric tiles.',
    ],
    prerequisites: [
      'Completed Four-Quadrant Coordinate Diamond (Pen Up, Go To, Pen Down).',
      'Signed integer addition (e.g. -120 + 80 = -40).',
    ],
    understand:
      'This original strip places three 70-unit square tiles side by side along y = -35, shifting the starting x-coordinate by +80 each time to leave a 10-unit gap.',
    predictPrompt:
      'Tile 1 starts at x = -120 and Tile 2 starts at x = -40 (each 70 wide, with a 10-unit gap). Where must Tile 3 start so the 3-tile band spans x = -120 to x = +110?',
    experimentHint:
      'Run the starter and notice that Tile 3 overlaps Tile 2 and reuses green. Adjust Tile 3’s starting x-coordinate and colour so all 3 tiles sit cleanly in a row.',
    progressiveHints: [
      'Check the spacing pattern: Tile 1 starts at -120; Tile 2 starts at -120 + 80 = -40. Add +80 again for Tile 3.',
      'Check the right edge arithmetic: if Tile 3 starts at x = 40 and has width 70, its right edge lands at 40 + 70 = +110.',
      'In Tile 3’s blocks, change Go To (0, -35) to Go To (40, -35) and change its Set Colour from Emerald to Crimson (#DC2626).',
    ],
    debugTip:
      'Each square tile draws 4 lines. Check that your band draws 12 lines in 3 distinct colours and that each new tile shifts right by tile width + gap without overlapping.',
    workedExample: {
      title: 'Two Spaced 50-Unit Tiles',
      description: 'Calculate the starting x-coordinate for two 50-unit tiles with a 10-unit gap:',
      steps: [
        'Tile 1 starts at x = -60 and ends at -60 + 50 = -10.',
        'Add a 10-unit gap: Tile 2 starts at -10 + 10 = 0 (stride = 50 + 10 = +60).',
        'Tile 2 ends at 0 + 50 = +50, so the full 2-tile band spans -60 to +50 (width 110).',
      ],
      takeaway: 'Stride = tile width + gap. Total band right edge = last tile start + tile width.',
    },
    independentChallenge:
      'Build a 4-tile horizontal band in Free Draw using 50-unit tiles with 15-unit gaps and a repeating 2-colour pattern.',
    explainPrompt:
      'How does shifting the starting x-coordinate by +80 leave a 10-unit gap between 70-unit tiles, and why does the band end at +110 rather than +120?',
    masterExtension:
      'Add a matching diagonal stripe across each of the three tiles using Pen Up, Go To, and Pen Down.',
    curriculumAlignment: {
      status: 'pending-verification',
      framework: 'NaCCA JHS Computing (Basic 7–9) & JHS Mathematics',
      topicArea: 'Horizontal translation on the coordinate plane, modular repetition, and signed arithmetic',
      note: 'Pending verification against official NaCCA syllabus documents; no indicator codes claimed.',
    },
    culturalNote: {
      kind: 'original-geometric-inspired',
      statement:
        'Original geometric strip layout created for coding practice; not a historical Kente weave and no specific cultural source is claimed.',
    },
    conceptualCheck: {
      question: 'Three 70-unit square tiles start at x = -120 with a 10-unit gap between tiles. Why does the right edge of the 3rd tile land at +110 rather than +120?',
      options: [
        'Because each stride is 70 + 10 = +80, so Tile 3 starts at -120 + 160 = +40, and its right edge is 40 + 70 = +110 (the trailing 10-unit gap is after Tile 3).',
        'Because 3 × 70 = 240.',
        'Because Pen Up shrinks each square by 10 pixels.',
        'Because negative x-coordinates double the gap.',
      ],
      correctIndex: 0,
      explanation: 'Stride = width + gap = 80. Tile 1 spans [-120, -50], Tile 2 spans [-40, +30], and Tile 3 spans [+40, +110] — total width 230 (3 × 70 + 2 × 10).',
      assessesObjectives: [0, 1],
    },
    transferChallenge: {
      title: 'Two-Tile Spaced Band (60-Unit Tiles, 20-Unit Gap)',
      prompt: 'Shift the second 60-unit tile cleanly to leave a 20-unit gap (stride = +80) in 2 distinct colours, without Hint 3.',
      starterProgram: [
        { id: 'ktt-1', type: 'setWidth', width: 4 },
        { id: 'ktt-2', type: 'penUp' },
        { id: 'ktt-3', type: 'goto', x: -80, y: -30 },
        { id: 'ktt-4', type: 'penDown' },
        { id: 'ktt-5', type: 'setColor', color: '#4F46E5' },
        {
          id: 'ktt-6',
          type: 'repeat',
          times: 4,
          body: [
            { id: 'ktt-7', type: 'forward', steps: 60 },
            { id: 'ktt-8', type: 'turnLeft', degrees: 90 },
          ],
        },
        { id: 'ktt-9', type: 'penUp' },
        { id: 'ktt-10', type: 'goto', x: -40, y: -30 },
        { id: 'ktt-11', type: 'penDown' },
        { id: 'ktt-12', type: 'setColor', color: '#D97706' },
        {
          id: 'ktt-13',
          type: 'repeat',
          times: 4,
          body: [
            { id: 'ktt-14', type: 'forward', steps: 60 },
            { id: 'ktt-15', type: 'turnLeft', degrees: 90 },
          ],
        },
      ],
      solutionProgram: [
        { id: 'ktt-1', type: 'setWidth', width: 4 },
        { id: 'ktt-2', type: 'penUp' },
        { id: 'ktt-3', type: 'goto', x: -80, y: -30 },
        { id: 'ktt-4', type: 'penDown' },
        { id: 'ktt-5', type: 'setColor', color: '#4F46E5' },
        {
          id: 'ktt-6',
          type: 'repeat',
          times: 4,
          body: [
            { id: 'ktt-7', type: 'forward', steps: 60 },
            { id: 'ktt-8', type: 'turnLeft', degrees: 90 },
          ],
        },
        { id: 'ktt-9', type: 'penUp' },
        { id: 'ktt-10', type: 'goto', x: 0, y: -30 },
        { id: 'ktt-11', type: 'penDown' },
        { id: 'ktt-12', type: 'setColor', color: '#D97706' },
        {
          id: 'ktt-13',
          type: 'repeat',
          times: 4,
          body: [
            { id: 'ktt-14', type: 'forward', steps: 60 },
            { id: 'ktt-15', type: 'turnLeft', degrees: 90 },
          ],
        },
      ],
      goal: {
        minSegments: 8,
        maxSegments: 8,
        requireRepeat: true,
        minDistinctColors: 2,
        minBoundingWidth: 135,
        minBoundingHeight: 55,
        targetPoints: [
          { x: -80, y: -30 },
          { x: 0, y: -30 },
        ],
      },
      assessesObjectives: [0, 1],
    },
    starterProgram: [
      { id: 'kt-1', type: 'setWidth', width: 4 },
      { id: 'kt-2', type: 'penUp' },
      { id: 'kt-3', type: 'goto', x: -120, y: -35 },
      { id: 'kt-4', type: 'penDown' },
      { id: 'kt-5', type: 'setColor', color: '#D97706' },
      {
        id: 'kt-6',
        type: 'repeat',
        times: 4,
        body: [
          { id: 'kt-7', type: 'forward', steps: 70 },
          { id: 'kt-8', type: 'turnLeft', degrees: 90 },
        ],
      },
      { id: 'kt-9', type: 'penUp' },
      { id: 'kt-10', type: 'goto', x: -40, y: -35 },
      { id: 'kt-11', type: 'penDown' },
      { id: 'kt-12', type: 'setColor', color: '#16A34A' },
      {
        id: 'kt-13',
        type: 'repeat',
        times: 4,
        body: [
          { id: 'kt-14', type: 'forward', steps: 70 },
          { id: 'kt-15', type: 'turnLeft', degrees: 90 },
        ],
      },
      { id: 'kt-16', type: 'penUp' },
      { id: 'kt-17', type: 'goto', x: 0, y: -35 },
      { id: 'kt-18', type: 'penDown' },
      { id: 'kt-19', type: 'setColor', color: '#16A34A' },
      {
        id: 'kt-20',
        type: 'repeat',
        times: 4,
        body: [
          { id: 'kt-21', type: 'forward', steps: 70 },
          { id: 'kt-22', type: 'turnLeft', degrees: 90 },
        ],
      },
    ],
    solutionProgram: [
      { id: 'kt-1', type: 'setWidth', width: 4 },
      { id: 'kt-2', type: 'penUp' },
      { id: 'kt-3', type: 'goto', x: -120, y: -35 },
      { id: 'kt-4', type: 'penDown' },
      { id: 'kt-5', type: 'setColor', color: '#D97706' },
      {
        id: 'kt-6',
        type: 'repeat',
        times: 4,
        body: [
          { id: 'kt-7', type: 'forward', steps: 70 },
          { id: 'kt-8', type: 'turnLeft', degrees: 90 },
        ],
      },
      { id: 'kt-9', type: 'penUp' },
      { id: 'kt-10', type: 'goto', x: -40, y: -35 },
      { id: 'kt-11', type: 'penDown' },
      { id: 'kt-12', type: 'setColor', color: '#16A34A' },
      {
        id: 'kt-13',
        type: 'repeat',
        times: 4,
        body: [
          { id: 'kt-14', type: 'forward', steps: 70 },
          { id: 'kt-15', type: 'turnLeft', degrees: 90 },
        ],
      },
      { id: 'kt-16', type: 'penUp' },
      { id: 'kt-17', type: 'goto', x: 40, y: -35 },
      { id: 'kt-18', type: 'penDown' },
      { id: 'kt-19', type: 'setColor', color: '#DC2626' },
      {
        id: 'kt-20',
        type: 'repeat',
        times: 4,
        body: [
          { id: 'kt-21', type: 'forward', steps: 70 },
          { id: 'kt-22', type: 'turnLeft', degrees: 90 },
        ],
      },
    ],
    goal: {
      minSegments: 12,
      maxSegments: 12,
      requireRepeat: true,
      minDistinctColors: 3,
      minBoundingWidth: 220,
      minBoundingHeight: 65,
      targetPoints: [
        { x: -120, y: -35 },
        { x: -40, y: -35 },
        { x: 40, y: -35 },
      ],
    },
  },
  {
    id: 'art-advanced-rosette-mandala',
    tier: 'advanced',
    tierLabel: 'Advanced (SHS / 0478 & 9618)',
    title: 'Nested-Loop Geometric Rosette',
    conceptFocus: 'Nested repetition, rotational completion (360° ÷ k), and decomposition',
    learningObjectives: [
      'Decompose a complex rosette into an inner polygon loop and an outer rotation loop.',
      'Distinguish positional closure (each inner square already returns to (0, 0)) from full 360° heading and rotational completion (outer repeats × outer turn = 360°).',
    ],
    prerequisites: [
      'Mastery of single Repeat loops and regular polygons (360° ÷ n).',
      'Completed Regular Hexagon Tile and Woven Geometric Tile Band.',
    ],
    understand:
      'Each inner square loop already returns to (0, 0) (position closed) and turns 4 × 90° = 360° (heading restored). The outer loop then turns 30° before the next square, so 12 repeats (12 × 30° = 360°) finish a full turn around the center.',
    predictPrompt:
      'The starter runs the outer loop 6 times with a 30° turn (180° total, 24 lines). Each square already ends back at (0, 0). How many outer repeats of 30° finish a full 360° turn?',
    experimentHint:
      'Run the starter and observe the half-rosette. Use the rule outer repeats × outer turn = 360° to adjust the outer Repeat count.',
    progressiveHints: [
      'Each outer iteration rotates the square by 30°. Currently 6 × 30° = 180°, covering only half the circle.',
      'Solve k × 30° = 360° to find the required outer loop count k.',
      'Change the outer Repeat count from 6 to 12 so all 12 rotated squares (48 segments) complete the 360° rosette.',
    ],
    debugTip:
      'Keep the inner square intact (Repeat 4, 90°) and verify outer repeats × 30° = 360°.',
    workedExample: {
      title: '4-Fold Rotated Triangle Rosette',
      description: 'How an inner shape loop nests inside an outer rotation loop:',
      steps: [
        'Inner loop: Repeat 3 { Forward 60; Turn Left 120° } draws one closed triangle.',
        'Outer rotation: Turn Left 90° rotates the starting heading by a quarter turn.',
        'Outer loop: Repeat 4 runs the inner triangle 4 times (4 × 90° = 360°, 4 × 3 = 12 total lines).',
      ],
      takeaway: 'Nested loops separate "what shape to draw" (inner) from "how many rotated copies" (outer).',
    },
    independentChallenge:
      'Design an original 10-fold rosette in Free Draw using a regular pentagon (Repeat 5, 72°) as the inner shape and compute the exact outer turn angle.',
    explainPrompt:
      'If you change the outer Repeat count to 8, what outer turn angle keeps full 360° symmetry, and how many total lines will be drawn?',
    masterExtension:
      'Inspect the generated Python code to see how nested indentation corresponds to the outer and inner Repeat blocks, then test a 18-fold rosette with 20° turns.',
    curriculumAlignment: {
      status: 'pending-verification',
      framework: 'NaCCA SHS Computing; Cambridge 0478 IGCSE; Cambridge 9618 AS & A Level',
      topicArea: 'Nested iteration, rotational symmetry, and loop-count complexity (outer × inner)',
      note: 'Pending verification against official NaCCA and Cambridge syllabus documents; no indicator codes claimed.',
    },
    conceptualCheck: {
      question: 'After 6 outer repeats of 30°, the turtle is already back at (0, 0). Why is the rosette still incomplete?',
      options: [
        'Because each square returns to (0, 0) (positional closure), but 6 × 30° = 180° covers only half a full 360° rotational turn.',
        'Because the inner square did not close.',
        'Because nested loops always draw 100 lines.',
        'Because 30° cannot divide 360° evenly.',
      ],
      correctIndex: 0,
      explanation: 'Positional closure at (0, 0) happens after every single inner square; full rotational symmetry requires outer repeats × outer turn = 360° (12 × 30°).',
      assessesObjectives: [0, 1],
    },
    transferChallenge: {
      title: '8-Fold Square Rosette (45° Outer Turn)',
      prompt: 'Complete an 8-fold square rosette (outer turn 45°, 32 total segments) so outer repeats × 45° = 360°, without Hint 3.',
      starterProgram: [
        { id: 'rst-1', type: 'setColor', color: '#0284C7' },
        { id: 'rst-2', type: 'setWidth', width: 2 },
        {
          id: 'rst-3',
          type: 'repeat',
          times: 4,
          body: [
            {
              id: 'rst-4',
              type: 'repeat',
              times: 4,
              body: [
                { id: 'rst-5', type: 'forward', steps: 65 },
                { id: 'rst-6', type: 'turnLeft', degrees: 90 },
              ],
            },
            { id: 'rst-7', type: 'turnLeft', degrees: 45 },
          ],
        },
      ],
      solutionProgram: [
        { id: 'rst-1', type: 'setColor', color: '#0284C7' },
        { id: 'rst-2', type: 'setWidth', width: 2 },
        {
          id: 'rst-3',
          type: 'repeat',
          times: 8,
          body: [
            {
              id: 'rst-4',
              type: 'repeat',
              times: 4,
              body: [
                { id: 'rst-5', type: 'forward', steps: 65 },
                { id: 'rst-6', type: 'turnLeft', degrees: 90 },
              ],
            },
            { id: 'rst-7', type: 'turnLeft', degrees: 45 },
          ],
        },
      ],
      goal: {
        minSegments: 32,
        requireRepeat: true,
        requireRosettePattern: true,
        minDistinctVertices: 16,
        minBoundingWidth: 120,
        minBoundingHeight: 120,
      },
      assessesObjectives: [0, 1],
    },
    starterProgram: [
      { id: 'rs-1', type: 'setColor', color: '#7C3AED' },
      { id: 'rs-2', type: 'setWidth', width: 2 },
      {
        id: 'rs-3',
        type: 'repeat',
        times: 6,
        body: [
          {
            id: 'rs-4',
            type: 'repeat',
            times: 4,
            body: [
              { id: 'rs-5', type: 'forward', steps: 75 },
              { id: 'rs-6', type: 'turnLeft', degrees: 90 },
            ],
          },
          { id: 'rs-7', type: 'turnLeft', degrees: 30 },
        ],
      },
    ],
    solutionProgram: [
      { id: 'rs-1', type: 'setColor', color: '#7C3AED' },
      { id: 'rs-2', type: 'setWidth', width: 2 },
      {
        id: 'rs-3',
        type: 'repeat',
        times: 12,
        body: [
          {
            id: 'rs-4',
            type: 'repeat',
            times: 4,
            body: [
              { id: 'rs-5', type: 'forward', steps: 75 },
              { id: 'rs-6', type: 'turnLeft', degrees: 90 },
            ],
          },
          { id: 'rs-7', type: 'turnLeft', degrees: 30 },
        ],
      },
    ],
    goal: {
      minSegments: 48,
      requireRepeat: true,
      requireRosettePattern: true,
      minDistinctVertices: 24,
      minBoundingWidth: 140,
      minBoundingHeight: 140,
    },
  },
  {
    id: 'art-advanced-star-polygon',
    tier: 'advanced',
    tierLabel: 'Advanced (SHS / 0478 & 9618)',
    title: 'Five-Pointed Star Polygon',
    conceptFocus: 'Self-intersecting star polygons (144° × 5 = 720°), gcd(n, k), and Turn Right',
    learningObjectives: [
      'Generalise the polygon turning theorem to star polygons: turn = (k × 360°) ÷ n.',
      'Explain why gcd(n, k) = 1 visits all n distinct vertices in one continuous star, whereas gcd(n, k) = d > 1 closes early after n ÷ d vertices and retraces repeated vertices d times.',
    ],
    prerequisites: [
      'Regular polygon turning theorem (360° ÷ n).',
      'Pen Up / Go To / Pen Down positioning.',
    ],
    understand:
      'A regular pentagon completes 1 full rotation (360° ÷ 5 = 72°). A 5-pointed star polygon ({5/2}) crosses its own edges and completes 2 full rotations (720°) in 5 turns.',
    predictPrompt:
      'The starter turns right 72° five times (360° total — a pentagon). Before running, compute the turn angle needed for 2 full rotations (720°) in 5 steps.',
    experimentHint:
      'Run the starter to see the pentagon. Adjust the Turn Right angle so the turtle completes 2 full rotations (720°) across its 5 edges.',
    progressiveHints: [
      'Notice the challenge check says a pentagon only turns 360° and its edges do not cross.',
      'Divide 2 full rotations (720°) by 5 points to find the exterior turning angle of a 5-pointed star.',
      'Change Turn Right 72° inside the Repeat 5 block to Turn Right 144° (5 × 144° = 720°).',
    ],
    debugTip:
      'Turn Right records a negative signed Net Turn (starter shows −360°). Verify the Net Turn readout reaches −720° (magnitude 720°, two full clockwise turns) and that all 5 edges cross cleanly.',
    workedExample: {
      title: 'Eight-Pointed Star Polygon ({8/3})',
      description: 'Apply the star-polygon formula (k × 360°) ÷ n with n = 8 points and k = 3 full rotations:',
      steps: [
        'Choose k = 3 full rotations (3 × 360° = 1080°), because 3 and 8 share no common factor.',
        'Compute turn angle: 1080° ÷ 8 = 135°.',
        'Repeat 8 { Forward 110; Turn Right 135° } traces an 8-pointed star in one continuous path.',
      ],
      takeaway: 'When gcd(n, k) = 1 (with 1 < k < n/2), turning (k × 360°) ÷ n visits all n distinct vertices in one continuous {n/k} star. When gcd(n, k) = d > 1, the path closes after n ÷ d vertices and repeats those same vertices d times.',
    },
    independentChallenge:
      'In Free Draw, draw a crimson 5-pointed star inside a sky-blue regular pentagon, or test a 9-pointed star using k = 2 (80°) vs k = 4 (160°).',
    explainPrompt:
      'For a 7-pointed star, 2 full turns give 720° ÷ 7 ≈ 102.9° ({7/2}) and 3 full turns give 1080° ÷ 7 ≈ 154.3° ({7/3}). Why are there two distinct 7-pointed stars?',
    masterExtension:
      'Test gcd(n, k) > 1 with n = 6, k = 2 (turn = 120°): since gcd(6, 2) = 2, the turtle visits only 6 ÷ 2 = 3 distinct vertices and retraces the same triangle twice (repeated vertices) instead of drawing a 6-pointed star. To draw a compound {6/2} hexagram, lift the pen and draw 2 rotated triangles.',
    curriculumAlignment: {
      status: 'pending-verification',
      framework: 'NaCCA SHS Mathematics / Computing; Cambridge 0478 IGCSE; Cambridge 9618 AS & A Level',
      topicArea: 'Generalised turning angles (k × 360° ÷ n), coprime ratios gcd(n, k) = 1, and iterative geometry',
      note: 'Pending verification against official NaCCA and Cambridge syllabus documents; no indicator codes claimed.',
    },
    conceptualCheck: {
      question: 'Why does Repeat 6 with Turn Right 120° (k = 2, n = 6) fail to draw a single 6-pointed star, whereas {5/2} draws a complete 5-pointed star?',
      options: [
        'Because gcd(6, 2) = 2 > 1, so the path closes early after 6 ÷ 2 = 3 distinct vertices and retraces the same triangle twice; gcd(5, 2) = 1 visits all 5 distinct vertices.',
        'Because 120° is not an integer.',
        'Because Turn Right cannot draw stars.',
        'Because 6-sided shapes cannot cross themselves.',
      ],
      correctIndex: 0,
      explanation: 'When gcd(n, k) = d > 1, the loop closes after n ÷ d vertices and retraces them d times. Coprime pairs gcd(n, k) = 1 visit all n distinct vertices in one continuous star.',
      assessesObjectives: [0, 1],
    },
    transferChallenge: {
      title: 'Left-Turn Five-Pointed Star (+720° Anticlockwise)',
      prompt: 'Draw a 5-pointed star (side 130) turning LEFT so signed Net Turn reaches +720°, without Hint 3.',
      starterProgram: [
        { id: 'stt-1', type: 'setColor', color: '#4F46E5' },
        { id: 'stt-2', type: 'setWidth', width: 3 },
        { id: 'stt-3', type: 'penUp' },
        { id: 'stt-4', type: 'goto', x: -65, y: -20 },
        { id: 'stt-5', type: 'penDown' },
        {
          id: 'stt-6',
          type: 'repeat',
          times: 5,
          body: [
            { id: 'stt-7', type: 'forward', steps: 130 },
            { id: 'stt-8', type: 'turnLeft', degrees: 72 },
          ],
        },
      ],
      solutionProgram: [
        { id: 'stt-1', type: 'setColor', color: '#4F46E5' },
        { id: 'stt-2', type: 'setWidth', width: 3 },
        { id: 'stt-3', type: 'penUp' },
        { id: 'stt-4', type: 'goto', x: -65, y: -20 },
        { id: 'stt-5', type: 'penDown' },
        {
          id: 'stt-6',
          type: 'repeat',
          times: 5,
          body: [
            { id: 'stt-7', type: 'forward', steps: 130 },
            { id: 'stt-8', type: 'turnLeft', degrees: 144 },
          ],
        },
      ],
      goal: {
        minSegments: 5,
        maxSegments: 5,
        recommendedRepeat: true,
        requireClosedShape: true,
        expectedNetTurnDegrees: 720,
        requireEqualSides: true,
        requireEqualTurns: true,
        requireStarCrossing: true,
        minBoundingWidth: 120,
      },
      assessesObjectives: [0, 1],
    },
    starterProgram: [
      { id: 'st-1', type: 'setColor', color: '#E11D48' },
      { id: 'st-2', type: 'setWidth', width: 3 },
      { id: 'st-3', type: 'penUp' },
      { id: 'st-4', type: 'goto', x: -75, y: 20 },
      { id: 'st-5', type: 'penDown' },
      {
        id: 'st-6',
        type: 'repeat',
        times: 5,
        body: [
          { id: 'st-7', type: 'forward', steps: 150 },
          { id: 'st-8', type: 'turnRight', degrees: 72 },
        ],
      },
    ],
    solutionProgram: [
      { id: 'st-1', type: 'setColor', color: '#E11D48' },
      { id: 'st-2', type: 'setWidth', width: 3 },
      { id: 'st-3', type: 'penUp' },
      { id: 'st-4', type: 'goto', x: -75, y: 20 },
      { id: 'st-5', type: 'penDown' },
      {
        id: 'st-6',
        type: 'repeat',
        times: 5,
        body: [
          { id: 'st-7', type: 'forward', steps: 150 },
          { id: 'st-8', type: 'turnRight', degrees: 144 },
        ],
      },
    ],
    goal: {
      minSegments: 5,
      maxSegments: 5,
      recommendedRepeat: true,
      requireClosedShape: true,
      expectedNetTurnDegrees: 720,
      requireEqualSides: true,
      requireEqualTurns: true,
      requireStarCrossing: true,
      minBoundingWidth: 140,
    },
  },
  {
    id: 'art-advanced-adinkra-sunburst',
    tier: 'advanced',
    tierLabel: 'Advanced (SHS / 0478 & 9618)',
    title: 'Golden Sunburst Rosette',
    conceptFocus: 'Nested equilateral-triangle loops, 12-fold rotational completion (30°), and trace prediction',
    learningObjectives: [
      'Compose an equilateral triangle loop (Repeat 3, 120°) inside a 12-fold outer rotation loop (30°).',
      'Distinguish positional closure at (0, 0) (achieved after every single triangle) from full 360° heading and rotational completion (12 × 30° = 360°, 36 total segments).',
    ],
    prerequisites: [
      'Completed Nested-Loop Geometric Rosette.',
      'Equilateral triangle exterior angle (120°) and 360° rotational symmetry.',
    ],
    understand:
      'Each inner triangle (Repeat 3, 120°) already ends back at (0, 0) and completes a 360° turn. The outer loop turns 30° after each triangle, so 12 repeats (12 × 30° = 360°) finish a full turn with 36 lines.',
    predictPrompt:
      'The starter runs 6 outer repeats of 30° (180°, 18 lines). Each triangle already closes at (0, 0). How many outer repeats finish a full 360° turn, and how many lines draw?',
    experimentHint:
      'Run the starter and inspect the half-sunburst. Adjust the outer Repeat count so the triangles wrap all the way around 360°.',
    progressiveHints: [
      'With 6 outer repeats of 30°, the triangles cover only 180° (half the circle) and draw 6 × 3 = 18 lines.',
      'Compute 360° ÷ 30° to find the full outer repeat count, and multiply by 3 sides per triangle to check total lines.',
      'Change the outer Repeat count from 6 to 12 so 12 × 30° = 360° and 12 × 3 = 36 lines complete the rosette.',
    ],
    debugTip:
      'Keep the inner loop at Repeat 3 with 120° turns. Make sure the outer loop reaches 360° at 30° per turn.',
    workedExample: {
      title: '6-Fold Rotated Square Burst',
      description: 'Compare how changing the outer count and angle maintains 360° symmetry:',
      steps: [
        'Inner loop: Repeat 4 { Forward 60; Turn Left 90° } draws one square.',
        'Outer step: Turn Left 60° rotates each copy by one-sixth of a full circle.',
        'Outer loop: Repeat 6 completes 6 × 60° = 360° with 6 × 4 = 24 segments.',
      ],
      takeaway: 'Any inner closed polygon can be turned into a k-fold rosette by rotating 360° ÷ k after each copy.',
    },
    independentChallenge:
      'Design a two-layer sunburst in Free Draw: draw a 12-fold amber triangle burst (size 95), then overlay a 6-fold emerald triangle burst (size 60) rotated by 15°.',
    explainPrompt:
      'Why do 12 triangles turned by 30° form a balanced 12-point ring around the center, and how many lines do they draw?',
    masterExtension:
      'Swap the inner triangle for a pentagon (Repeat 5, 72°). Predict the new total line count before you click Run.',
    curriculumAlignment: {
      status: 'pending-verification',
      framework: 'NaCCA SHS Computing; Cambridge 0478 IGCSE; Cambridge 9618 AS & A Level',
      topicArea: 'Nested iteration, rotational composition, and quantitative trace prediction',
      note: 'Pending verification against official NaCCA and Cambridge syllabus documents; no indicator codes claimed.',
    },
    culturalNote: {
      kind: 'original-geometric-inspired',
      statement:
        'Original geometric sunburst pattern created for coding practice; not a historical Adinkra symbol and no specific cultural source is claimed.',
    },
    conceptualCheck: {
      question: 'In Golden Sunburst Rosette, each inner triangle returns to (0, 0) in 3 segments. How many total segments are drawn when 12 triangles rotate by 30° each to complete 360°?',
      options: [
        '15 segments (12 + 3).',
        '36 segments (12 outer repeats × 3 inner triangle sides = 36, with 12 × 30° = 360° outer rotation).',
        '18 segments (6 × 3).',
        '48 segments (12 × 4).',
      ],
      correctIndex: 1,
      explanation: 'Nested loop count multiplies: 12 outer rotations × 3 inner triangle sides = 36 segments, while 12 × 30° = 360° completes the full sunburst ring.',
      assessesObjectives: [0, 1],
    },
    transferChallenge: {
      title: '9-Fold Triangle Sunburst (40° Outer Turn)',
      prompt: 'Compose a 9-fold equilateral-triangle sunburst (outer turn 40°, 27 segments total) so outer repeats × 40° = 360°, without Hint 3.',
      starterProgram: [
        { id: 'sbt-1', type: 'setColor', color: '#16A34A' },
        { id: 'sbt-2', type: 'setWidth', width: 2 },
        {
          id: 'sbt-3',
          type: 'repeat',
          times: 4,
          body: [
            {
              id: 'sbt-4',
              type: 'repeat',
              times: 3,
              body: [
                { id: 'sbt-5', type: 'forward', steps: 80 },
                { id: 'sbt-6', type: 'turnLeft', degrees: 120 },
              ],
            },
            { id: 'sbt-7', type: 'turnLeft', degrees: 40 },
          ],
        },
      ],
      solutionProgram: [
        { id: 'sbt-1', type: 'setColor', color: '#16A34A' },
        { id: 'sbt-2', type: 'setWidth', width: 2 },
        {
          id: 'sbt-3',
          type: 'repeat',
          times: 9,
          body: [
            {
              id: 'sbt-4',
              type: 'repeat',
              times: 3,
              body: [
                { id: 'sbt-5', type: 'forward', steps: 80 },
                { id: 'sbt-6', type: 'turnLeft', degrees: 120 },
              ],
            },
            { id: 'sbt-7', type: 'turnLeft', degrees: 40 },
          ],
        },
      ],
      goal: {
        minSegments: 27,
        requireRepeat: true,
        requireRosettePattern: true,
        minDistinctVertices: 10,
        minBoundingWidth: 120,
        minBoundingHeight: 120,
      },
      assessesObjectives: [0, 1],
    },
    starterProgram: [
      { id: 'sb-1', type: 'setColor', color: '#D97706' },
      { id: 'sb-2', type: 'setWidth', width: 2 },
      {
        id: 'sb-3',
        type: 'repeat',
        times: 6,
        body: [
          {
            id: 'sb-4',
            type: 'repeat',
            times: 3,
            body: [
              { id: 'sb-5', type: 'forward', steps: 95 },
              { id: 'sb-6', type: 'turnLeft', degrees: 120 },
            ],
          },
          { id: 'sb-7', type: 'turnLeft', degrees: 30 },
        ],
      },
    ],
    solutionProgram: [
      { id: 'sb-1', type: 'setColor', color: '#D97706' },
      { id: 'sb-2', type: 'setWidth', width: 2 },
      {
        id: 'sb-3',
        type: 'repeat',
        times: 12,
        body: [
          {
            id: 'sb-4',
            type: 'repeat',
            times: 3,
            body: [
              { id: 'sb-5', type: 'forward', steps: 95 },
              { id: 'sb-6', type: 'turnLeft', degrees: 120 },
            ],
          },
          { id: 'sb-7', type: 'turnLeft', degrees: 30 },
        ],
      },
    ],
    goal: {
      minSegments: 36,
      requireRepeat: true,
      requireRosettePattern: true,
      minDistinctVertices: 13,
      minBoundingWidth: 150,
      minBoundingHeight: 150,
    },
  },
];

export interface ArtFreeDrawTemplate {
  id: string;
  label: string;
  description: string;
  culturalNote?: ArtCulturalNote;
  program: ArtCommandNode[];
}

export const ART_FREE_DRAW_TEMPLATES: ArtFreeDrawTemplate[] = [
  {
    id: 'blank',
    label: 'Blank Canvas',
    description: 'Start from origin (0, 0) with a completely blank canvas and invent your own pattern.',
    program: [],
  },
  {
    id: 'kente-motif',
    label: 'Rotated Square Rosette',
    description: 'Original geometric rosette of eight rotated squares (45° steps) ready to customize and recolour.',
    culturalNote: {
      kind: 'original-geometric-inspired',
      statement: 'Original geometric rosette pattern (8 rotated squares); not a historical Kente motif.',
    },
    program: [
      { id: 'kf-1', type: 'setWidth', width: 3 },
      { id: 'kf-2', type: 'setColor', color: '#D97706' },
      {
        id: 'kf-3',
        type: 'repeat',
        times: 8,
        body: [
          {
            id: 'kf-4',
            type: 'repeat',
            times: 4,
            body: [
              { id: 'kf-5', type: 'forward', steps: 65 },
              { id: 'kf-6', type: 'turnLeft', degrees: 90 },
            ],
          },
          { id: 'kf-7', type: 'turnLeft', degrees: 45 },
        ],
      },
    ],
  },
  {
    id: 'adinkra-star',
    label: 'Eight-Pointed Geometric Star',
    description: 'Original {8/3} star polygon (8 turns of 135° = 1080°) you can recolour and rescale.',
    culturalNote: {
      kind: 'original-geometric-inspired',
      statement: 'Original {8/3} geometric star polygon; not a historical Adinkra symbol.',
    },
    program: [
      { id: 'as-1', type: 'setColor', color: '#16A34A' },
      { id: 'as-2', type: 'setWidth', width: 3 },
      {
        id: 'as-3',
        type: 'repeat',
        times: 8,
        body: [
          { id: 'as-4', type: 'forward', steps: 110 },
          { id: 'as-5', type: 'turnLeft', degrees: 135 },
        ],
      },
    ],
  },
];
