/**
 * Original Guided Creative Coding Pilot Projects for Art Studio (Step 5H).
 *
 * Differentiated across Primary, JHS, and Advanced tiers.
 * Supports the 8-stage learning cycle:
 * Understand -> Predict -> Experiment -> Execute -> Observe -> Debug -> Explain -> Master.
 *
 * Every project is 100% original and uses deterministic local grading (zero paid AI).
 */

import type { ArtChallengeGoal, ArtCommandNode } from './turtle-engine';

export type LearnerTier = 'primary' | 'jhs' | 'advanced';

export interface ArtPilotProject {
  id: string;
  tier: LearnerTier;
  tierLabel: string;
  title: string;
  conceptFocus: string;
  understand: string;
  predictPrompt: string;
  experimentHint: string;
  debugTip: string;
  explainPrompt: string;
  masterExtension: string;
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
    conceptFocus: 'Sequence, 90° turns, and Repeat loops',
    understand: 'A square has 4 equal sides and 4 right-angle turns of 90 degrees (4 × 90° = 360°).',
    predictPrompt: 'Before clicking Run: if the turtle walks 100 steps and turns left 90° four times, where will it finish?',
    experimentHint: 'Try changing the Repeat count from 3 to 4 so the fourth side closes the garden fence.',
    debugTip: 'If your square is open on one side, check that Repeat runs 4 times and each turn is 90°.',
    explainPrompt: 'Why does turning 90° four times bring the turtle back to its starting heading?',
    masterExtension: 'Change the side length to 120 and pick Emerald (#16A34A) for a bigger garden!',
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
      minBoundingWidth: 90,
      minBoundingHeight: 90,
    },
  },
  {
    id: 'art-primary-colourful-triangle',
    tier: 'primary',
    tierLabel: 'Primary (Basic 4–6)',
    title: 'Two-Colour Triangle Pennant',
    conceptFocus: 'Exterior angles (120°), pen colours, and coordinates',
    understand: 'An equilateral triangle turns 120° at each corner because 3 × 120° = 360°.',
    predictPrompt: 'Why do we turn 120° instead of 60° to draw an equilateral triangle?',
    experimentHint: 'Add a second colour before the third side so the pennant has 2 colours.',
    debugTip: 'If the triangle looks like a hexagon half, change 60° to 120°!',
    explainPrompt: 'What is the difference between the inside angle (60°) and the turtle turning angle (120°)?',
    masterExtension: 'Use Pen Up + Go To to place a second smaller triangle next to the first.',
    starterProgram: [
      { id: 'tr-1', type: 'setColor', color: '#DC2626' },
      { id: 'tr-2', type: 'setWidth', width: 4 },
      { id: 'tr-3', type: 'forward', steps: 120 },
      { id: 'tr-4', type: 'turnLeft', degrees: 120 },
      { id: 'tr-5', type: 'forward', steps: 120 },
      { id: 'tr-6', type: 'turnLeft', degrees: 120 },
      { id: 'tr-7', type: 'setColor', color: '#D97706' },
      { id: 'tr-8', type: 'forward', steps: 120 },
    ],
    solutionProgram: [
      { id: 'tr-1', type: 'setColor', color: '#DC2626' },
      { id: 'tr-2', type: 'setWidth', width: 4 },
      { id: 'tr-3', type: 'forward', steps: 120 },
      { id: 'tr-4', type: 'turnLeft', degrees: 120 },
      { id: 'tr-5', type: 'forward', steps: 120 },
      { id: 'tr-6', type: 'turnLeft', degrees: 120 },
      { id: 'tr-7', type: 'setColor', color: '#D97706' },
      { id: 'tr-8', type: 'forward', steps: 120 },
    ],
    goal: {
      minSegments: 3,
      minDistinctColors: 2,
      requireClosedShape: true,
      minBoundingWidth: 100,
    },
  },
  {
    id: 'art-jhs-hexagon-kente',
    tier: 'jhs',
    tierLabel: 'JHS (Basic 7–9)',
    title: 'Hexagon Kente Tile',
    conceptFocus: 'Regular polygons (360° ÷ n) and loop efficiency',
    understand: 'Any regular n-sided polygon uses an exterior turn of 360° ÷ n. For a hexagon (n = 6), turn 60°.',
    predictPrompt: 'Predict how many sides and what turning angle create a closed regular hexagon.',
    experimentHint: 'Fix the turning angle inside the Repeat 6 block from 45° to 60° and watch it close!',
    debugTip: 'Total turn for a closed polygon must equal 360° (6 × 60° = 360°).',
    explainPrompt: 'Compare the Visual blocks with the Python preview: how does Repeat 6 map to `for _ in range(6):`?',
    masterExtension: 'Wrap the hexagon in an outer Repeat 6 loop with a 60° turn to weave a Kente honeycomb!',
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
    ],
    goal: {
      minSegments: 6,
      maxSegments: 6,
      requireRepeat: true,
      requireClosedShape: true,
      minBoundingWidth: 120,
    },
  },
  {
    id: 'art-jhs-coordinate-diamond',
    tier: 'jhs',
    tierLabel: 'JHS (Basic 7–9)',
    title: 'Four-Quadrant Coordinate Diamond',
    conceptFocus: 'Cartesian coordinates (x, y), pen control, and symmetry',
    understand: 'Using Go To (x, y) lets you plot vertices directly across all four quadrants around the origin (0, 0).',
    predictPrompt: 'Which four quadrants do the edges between (0, 100), (100, 0), (0, -100), and (-100, 0) cross?',
    experimentHint: 'Use Pen Up before moving to the first corner (0, 100), then Pen Down to draw all 4 edges.',
    debugTip: 'Remember to return to (0, 100) at the end so the diamond closes cleanly.',
    explainPrompt: 'Why did we lift the pen before going to (0, 100)?',
    masterExtension: 'Add a second inner diamond at (±50, 0) and (0, ±50) in a contrasting colour.',
    starterProgram: [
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
      requireClosedShape: true,
      targetPoints: [
        { x: 0, y: 100 },
        { x: 100, y: 0 },
        { x: 0, y: -100 },
        { x: -100, y: 0 },
      ],
    },
  },
  {
    id: 'art-advanced-rosette-mandala',
    tier: 'advanced',
    tierLabel: 'Advanced (SHS / IGCSE)',
    title: 'Nested-Loop Geometric Rosette',
    conceptFocus: 'Nested repetition, rotational symmetry (360° ÷ k), and decomposition',
    understand: 'A nested loop repeats a complete shape (inner loop) while rotating its heading by 360° ÷ k (outer loop).',
    predictPrompt: 'How many total line segments are drawn by an outer Repeat 12 containing an inner Repeat 4 square?',
    experimentHint: 'Run Step-by-Step first, then adjust the outer repeat from 12 × 30° to 18 × 20° to compare density.',
    debugTip: 'Ensure outer repeats × outer turn = 360° for balanced rotational symmetry.',
    explainPrompt: 'How many total segments does `repeat 12 { repeat 4 { forward 70; turnLeft 90 }; turnLeft 30 }` draw?',
    masterExtension: 'Switch the inner square to a pentagon (Repeat 5, 72°) and add a second colour layer!',
    starterProgram: [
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
      minBoundingWidth: 140,
      minBoundingHeight: 140,
    },
  },
  {
    id: 'art-advanced-star-polygon',
    tier: 'advanced',
    tierLabel: 'Advanced (SHS / IGCSE)',
    title: 'Five-Pointed Star Polygon',
    conceptFocus: 'Non-convex turning angles (144° × 5 = 720° = 2 full turns)',
    understand: 'A 5-pointed star completes TWO full rotations (720°) in 5 edges, so each turn is 720° ÷ 5 = 144°.',
    predictPrompt: 'Why does a 5-pointed star turn 144° instead of 72°?',
    experimentHint: 'Fix the turning angle from 72° (pentagon) to 144° (star) and watch the lines cross cleanly!',
    debugTip: '5 × 144° = 720°, which is exactly 2 full turns back to the starting heading.',
    explainPrompt: 'How could you calculate the turning angle for a 7-pointed star (2 full turns ÷ 7)?',
    masterExtension: 'Draw a crimson star inside a sky-blue pentagon using Pen Up and Go To.',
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
      requireRepeat: true,
      requireClosedShape: true,
      minBoundingWidth: 140,
    },
  },
];
