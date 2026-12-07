/**
 * Original Guided Creative Coding Pilot Projects for Art Studio (Step 5H-R1).
 *
 * Differentiated across Primary, JHS, and Advanced tiers.
 * Supports the 8-stage learning cycle:
 * Understand -> Predict -> Experiment -> Execute -> Observe -> Debug -> Explain -> Master.
 *
 * Integrity Guarantee (P2A-002):
 * - Every starterProgram is genuinely incomplete or deliberately buggy and MUST FAIL grading on open.
 * - Every solutionProgram passes 100% of deterministic geometric & constraint checks.
 * - Mathematically equivalent solutions (e.g. turning right instead of left) are accepted.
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
    predictPrompt: 'Before clicking Run: the starter repeats only 3 times. How many sides will be drawn, and will the fence close?',
    experimentHint: 'Change the Repeat count from 3 to 4 so the fourth side closes the garden fence.',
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
    conceptFocus: 'Exterior angles (120°), pen colours, and closing polygons',
    understand: 'An equilateral triangle turns 120° at each corner because 3 × 120° = 360°.',
    predictPrompt: 'The starter turns 60° and uses only 1 colour. Predict what shape it draws before clicking Run!',
    experimentHint: 'Change both 60° turns to 120° and change the colour before the third side so your triangle closes with 2 colours.',
    debugTip: 'If the triangle looks like half a hexagon, remember the exterior turn is 180° − 60° = 120°!',
    explainPrompt: 'What is the difference between the inside angle (60°) and the turtle turning angle (120°)?',
    masterExtension: 'Use Pen Up + Go To to place a second smaller triangle next to the first.',
    starterProgram: [
      { id: 'tr-1', type: 'setColor', color: '#DC2626' },
      { id: 'tr-2', type: 'setWidth', width: 4 },
      { id: 'tr-3', type: 'forward', steps: 120 },
      { id: 'tr-4', type: 'turnLeft', degrees: 60 },
      { id: 'tr-5', type: 'forward', steps: 120 },
      { id: 'tr-6', type: 'turnLeft', degrees: 60 },
      { id: 'tr-7', type: 'forward', steps: 120 },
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
    id: 'art-jhs-hexagon-kente',
    tier: 'jhs',
    tierLabel: 'JHS (Basic 7–9)',
    title: 'Hexagon Kente Tile',
    conceptFocus: 'Regular polygons (360° ÷ n) and loop efficiency',
    understand: 'Any regular n-sided polygon uses an exterior turn of 360° ÷ n. For a hexagon (n = 6), turn 60°.',
    predictPrompt: 'The starter turns 45° six times (only 270° total). Predict where the hexagon will stop!',
    experimentHint: 'Fix the turning angle inside the Repeat 6 block from 45° to 60° and watch it close!',
    debugTip: 'Total turn for a closed polygon must equal 360° (6 × 60° = 360°).',
    explainPrompt: 'Compare the Visual blocks with the Python preview: how does Repeat 6 map to `for _ in range(6):`?',
    masterExtension: 'Use "+ Repeat" inside an outer Repeat 6 loop with a 60° turn to weave a Kente honeycomb!',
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
      recommendedRepeat: true,
      requireClosedShape: true,
      expectedNetTurnDegrees: 360,
      requireEqualSides: true,
      requireEqualTurns: true,
      minBoundingWidth: 120,
    },
  },
  {
    id: 'art-jhs-coordinate-diamond',
    tier: 'jhs',
    tierLabel: 'JHS (Basic 7–9)',
    title: 'Four-Quadrant Coordinate Diamond',
    conceptFocus: 'Cartesian coordinates (x, y), negative coordinates, and pen control',
    understand: 'Using Go To (x, y) lets you plot vertices directly across all four quadrants around the origin (0, 0).',
    predictPrompt: 'The starter stops at (-100, 0). Which coordinate must you add last to close the diamond?',
    experimentHint: 'Add a final Go To (0, 100) block so the fourth edge closes the diamond cleanly.',
    debugTip: 'Check all four vertices: (0, 100), (100, 0), (0, -100), and (-100, 0), then return to (0, 100).',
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
    id: 'art-advanced-rosette-mandala',
    tier: 'advanced',
    tierLabel: 'Advanced (SHS / IGCSE)',
    title: 'Nested-Loop Geometric Rosette',
    conceptFocus: 'Nested repetition, rotational symmetry (360° ÷ k), and decomposition',
    understand: 'A nested loop repeats a complete shape (inner loop) while rotating its heading by 360° ÷ k (outer loop).',
    predictPrompt: 'The starter only draws 6 rotated squares (24 segments). How many outer repeats of 30° complete a full 360° rosette?',
    experimentHint: 'Change the outer Repeat from 6 to 12 (12 × 30° = 360°) to complete all 48 lines of the rosette!',
    debugTip: 'Ensure outer repeats × outer turn = 360° for full rotational symmetry.',
    explainPrompt: 'How many total segments does `repeat 12 { repeat 4 { forward 75; turnLeft 90 }; turnLeft 30 }` draw?',
    masterExtension: 'Add a Colour block inside the outer loop or switch the inner square to a pentagon (Repeat 5, 72°)!',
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
    tierLabel: 'Advanced (SHS / IGCSE)',
    title: 'Five-Pointed Star Polygon',
    conceptFocus: 'Non-convex turning angles (144° × 5 = 720° = 2 full turns)',
    understand: 'A 5-pointed star completes TWO full rotations (720°) in 5 edges, so each turn is 720° ÷ 5 = 144°.',
    predictPrompt: 'The starter turns 72° (total 360° — a regular pentagon). Why does a 5-pointed star need 144° instead?',
    experimentHint: 'Fix the turning angle from 72° (pentagon) to 144° (star) so the total turning reaches 720°!',
    debugTip: '5 × 144° = 720° (2 full turns). A pentagon only turns 360° and will NOT pass the star check.',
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
      recommendedRepeat: true,
      requireClosedShape: true,
      expectedNetTurnDegrees: 720,
      requireEqualSides: true,
      requireEqualTurns: true,
      requireStarCrossing: true,
      minBoundingWidth: 140,
    },
  },
  // --- PHASE A ORIGINAL GHANAIAN-INSPIRED GEOMETRIC EXPANSION (Projects 7-9, P2A-066) ---
  {
    id: 'art-primary-adinkra-cross',
    tier: 'primary',
    tierLabel: 'Primary (Basic 4–6)',
    title: 'Four-Way Symmetry Cross (Ghanaian-Inspired)',
    conceptFocus: 'Original Ghanaian-inspired 4-way rotational symmetry, Forward/Backward arms, and Repeat loops',
    understand: 'This original geometric pattern is inspired by four-way rotational symmetry common in Ghanaian textile and stamp design: 4 equal arms spaced by 90° turns (4 × 90° = 360°).',
    predictPrompt: 'The starter only repeats 2 times (drawing 2 arms). How many repeats complete all 4 symmetric arms of the cross?',
    experimentHint: 'Change the Repeat count from 2 to 4 and add a second colour so all 4 arms shine!',
    debugTip: 'Each arm draws Forward 80 then Backward 80 (2 segments per arm). 4 arms = 8 segments and 4 × 90° = 360°.',
    explainPrompt: 'Why does going Forward 80 and then Backward 80 keep the turtle centered at the origin (0, 0)?',
    masterExtension: 'Add an inner 45°-rotated cross in Amber (#D97706) using Set Heading 45 to create an 8-point star!',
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
    id: 'art-jhs-kente-band',
    tier: 'jhs',
    tierLabel: 'JHS (Basic 7–9)',
    title: 'Woven Geometric Tile Band (Ghanaian-Inspired)',
    conceptFocus: 'Coordinate translation, Pen Up/Down, alternating colours, and modular Repeat blocks',
    understand: 'This original geometric strip is inspired by Ghanaian woven-strip cloth layouts: repeating geometric blocks placed side by side along the x-axis using Pen Up + Go To (x, y).',
    predictPrompt: 'The starter draws only 2 tiles (Amber at x = -120 and Emerald at x = -40). Where should the 3rd Crimson tile start so the band spans -120 to +120?',
    experimentHint: 'Add Pen Up, Go To (40, -35), Pen Down, Set Color Crimson (#DC2626), and a Repeat 4 square of 70 steps!',
    debugTip: 'Each tile is a 70×70 square (4 segments). Three tiles = 12 segments total across 3 distinct colours.',
    explainPrompt: 'How does changing the starting x-coordinate by +80 each time leave a neat 10-pixel gap between 70-pixel tiles?',
    masterExtension: 'Add diagonal stripes inside each woven tile using Go To coordinates!',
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
    id: 'art-advanced-adinkra-sunburst',
    tier: 'advanced',
    tierLabel: 'Advanced (SHS / IGCSE)',
    title: 'Golden Sunburst Geometric Rosette',
    conceptFocus: 'Nested triangular loops, 12-fold rotational symmetry (30°), and geometric decomposition',
    understand: 'This original Ghanaian-inspired sunburst composes an inner equilateral triangle (Repeat 3, 120°) inside an outer 12-fold rotation (Repeat 12, 30°) to form a 36-segment rosette.',
    predictPrompt: 'The starter only rotates 6 times (180° half-sunburst, 18 segments). Predict how many outer repeats of 30° complete the full 360° Golden Sunburst!',
    experimentHint: 'Change the outer Repeat from 6 to 12 (12 × 30° = 360°) to weave all 12 symmetric golden rays.',
    debugTip: 'Check that the inner loop draws a closed triangle (Repeat 3, 120°) and the outer loop runs 12 times with a 30° turn.',
    explainPrompt: 'Why do 12 equilateral triangles rotated by 30° produce crossing rays that form a central 12-sided star?',
    masterExtension: 'Change the inner triangle to a pentagon (Repeat 5, 72°) or switch to Emerald (#16A34A) for a bold two-tone burst!',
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
  program: ArtCommandNode[];
}

export const ART_FREE_DRAW_TEMPLATES: ArtFreeDrawTemplate[] = [
  {
    id: 'blank',
    label: 'Blank Canvas',
    description: 'Start from origin (0, 0) with a clean pen and invent your own pattern.',
    program: [
      { id: 'fd-1', type: 'setColor', color: '#4F46E5' },
      { id: 'fd-2', type: 'setWidth', width: 3 },
      { id: 'fd-3', type: 'forward', steps: 80 },
    ],
  },
  {
    id: 'kente-motif',
    label: 'Rotated Square Rosette',
    description: 'Eight rotated squares in golden amber ready to customize and recolour.',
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
    description: 'An original eight-pointed star (135° turns) you can recolour and rescale.',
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
