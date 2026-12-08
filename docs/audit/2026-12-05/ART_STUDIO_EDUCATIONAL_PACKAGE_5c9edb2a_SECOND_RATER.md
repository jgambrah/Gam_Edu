# Art Studio educational package for second-rater review (frozen candidate 5c9edb2a)

Source: `docs/art-studio-phase-a-package.json` (schema art-studio-phase-a/1.1, generated 2026-12-08T09:21:52.986Z) at frozen SHA 5c9edb2a, extracted verbatim by script. This is the learner-facing text as exported; the package omits `culturalNote` for P3, P6, P9 (P2A-083). First-rater verdicts are in EDUCATIONAL_SCORING_MATRIX_5c9edb2a_2026-12-08.md (unchanged, preserved for before/after comparison). "Answer key" = the reference solution program and the machine-checked goal. Limits: single expert rater; no learner, teacher or cultural-expert evidence.

Rater key to known issues: P2A-077 (P2 false analogy/answer leak), -078 (debug tip/worked example ungated), -079 (P5 quadrants), -080 (P8 signed readout), -081 (objectives not assessed), -082 (Primary vocabulary), -083 (misc).


## art-primary-square-garden — Square Garden Path (Primary (Basic 4–6))

**Concept focus:** Steps in order, 90° turns, and Repeat loops

**Learning objectives**
- Use a Repeat loop to draw 4 equal sides without writing the same blocks 4 times.
- Distinguish positional closure (4 sides returning to the start point) from heading/rotational completion (four 90° turns totaling 360° so the turtle faces its original direction).

**Prerequisites**
- Know what a square looks like (4 equal sides and 4 square corners).
- Know that a full turn all the way around is 360°.

**Understand:** A square has 4 equal sides and 4 square corners. The 4th side brings the turtle back to the start spot (closes the shape). The 4th 90° turn finishes the full 360° turn so the turtle faces the same way again.

**Prediction question:** The starter repeats 3 times. Before you click Run, how many sides will it draw, and will the fence close?

**Experiment hint:** Run the starter first and count the sides on the grid. Then test a larger Repeat count so the last side meets the start.

**Progressive hints (gated reveal; Hint 3 sets assisted)**
1. Look at the gap in the fence after you click Run. Count how many sides are drawn and how many are missing.
2. Open the Repeat block and check its repeat number. Each repeat draws 1 side and makes 1 corner turn.
3. Change the Repeat count from 3 to 4 so the turtle draws all 4 sides and turns 360° in total.

**Debug tip (ungated):** If one side is missing, check your Repeat count and make sure every corner turn is 90°.

**Worked example (ungated):** Two-Side Corner (L-Shape)
See how Repeat 2 draws two sides and stops halfway around a square:
- Repeat 2 times: Forward 60, Turn Left 90°.
- Round 1 draws the bottom edge and faces up (90°).
- Round 2 draws the right edge and faces left (180°).
Takeaway: Each repeat adds 1 side and 90° of turning. The 4th side closes the square’s position, and the 4th 90° turn completes the full 360° heading rotation.

**Independent challenge:** Switch to Free Draw and build a giant square garden with side length 140 in your favourite colour, then add a smaller square path inside it.

**Explain prompt (uncaptured, ungraded):** Which step brings the turtle back to the start spot, and why do we still need the 4th 90° turn to face the start way again?

**Master extension / creative extension:** Make the garden bigger with side length 120, pick Emerald green, and test whether turning right 90° also draws a closed square.

**Curriculum alignment (as exported):** {"status":"pending-verification","framework":"NaCCA Primary Computing (Basic 4–6) & Primary Mathematics","topicArea":"Sequencing, repetition loops, and properties of squares (90° right angles)","note":"Pending verification against official NaCCA syllabus documents; no indicator codes claimed."}

**Assessment criteria (goal, machine-checked):** `{"minSegments":4,"maxSegments":4,"requireRepeat":true,"requireClosedShape":true,"expectedNetTurnDegrees":360,"requireEqualSides":true,"requireEqualTurns":true,"minBoundingWidth":90,"minBoundingHeight":90}`

**Answer key — starter program**
```
setColor #4F46E5
setWidth 4
repeat 3 {
  forward 100
  turnLeft 90
}
```
**Answer key — solution program**
```
setColor #4F46E5
setWidth 4
repeat 4 {
  forward 100
  turnLeft 90
}
```
**Package verification claim:** `{"starterPassed":false,"solutionPassed":true,"solutionSegments":4}`

## art-primary-colourful-triangle — Two-Colour Triangle Pennant (Primary (Basic 4–6))

**Concept focus:** 120° corner turns, Pen Down, and two pen colours

**Learning objectives**
- Distinguish the 60° inside corner of a triangle from the 120° outside turn the turtle must make.
- Use Pen Down and Set Colour to draw a closed 3-sided shape with 2 colours.

**Prerequisites**
- Completed Square Garden Path (Forward, Turn Left, Set Colour).
- Know that a straight line is 180° and a full turn is 360°.

**Understand:** A triangle with 3 equal sides has 3 sharp corners. To close in 3 turns, the turtle turns 120° each time because 3 × 120° = 360°.

**Prediction question:** The starter turns 60° at each corner and uses only red. Before you click Run, what shape do you think it will draw?

**Experiment hint:** Run the starter and notice why the sides open too wide. Test a bigger turn angle so the 3 sides meet, and swap one colour block so 2 colours show.

**Progressive hints (gated reveal; Hint 3 sets assisted)**
1. With 60° turns, 3 turns only add up to 180° (halfway around). A closed shape needs 360° in total.
2. Divide 360° by 3 corners to find the turn angle. Also look at the second Set Colour block before the last side.
3. Change both 60° turns to 120°, add a final 120° turn if you want the turtle to face right again, and change the second Set Colour block from red to amber.

**Debug tip (ungated):** If the shape looks like half a stop sign, your turn is too small. Try 180° minus 60° for each corner turn.

**Worked example (ungated):** Why 60° Turns Draw Half a Hexagon
Compare turning 60° vs turning 120° at a corner:
- Start facing right and go Forward 80.
- If you turn left 60°, you only bend slightly (180° − 60° = 120° inside corner).
- To make a sharp 60° inside corner, you must turn 180° − 60° = 120° outside.
Takeaway: The turtle always turns the outside angle. Smaller inside corners need bigger turtle turns!

**Independent challenge:** Draw a colourful flag banner made of 3 triangles in a row, each using a different pair of colours.

**Explain prompt (uncaptured, ungraded):** Why does the turtle turn 120° when the inside corner of the triangle is only 60°?

**Master extension / creative extension:** Try drawing the same triangle using a Repeat 3 loop, or change the side length to 140 for a larger pennant.

**Curriculum alignment (as exported):** {"status":"pending-verification","framework":"NaCCA Primary Computing (Basic 4–6) & Primary Mathematics","topicArea":"Angles on a straight line (180°), full turns (360°), and properties of triangles","note":"Pending verification against official NaCCA syllabus documents; no indicator codes claimed."}

**Assessment criteria (goal, machine-checked):** `{"minSegments":3,"maxSegments":3,"minDistinctColors":2,"requireClosedShape":true,"requireEqualSides":true,"requireEqualTurns":true,"minBoundingWidth":100}`

**Answer key — starter program**
```
penDown
setColor #DC2626
setWidth 4
forward 120
turnLeft 60
forward 120
turnLeft 60
setColor #DC2626
forward 120
```
**Answer key — solution program**
```
penDown
setColor #DC2626
setWidth 4
forward 120
turnLeft 120
forward 120
turnLeft 120
setColor #D97706
forward 120
turnLeft 120
```
**Package verification claim:** `{"starterPassed":false,"solutionPassed":true,"solutionSegments":3}`

## art-primary-adinkra-cross — Four-Way Cross Pattern (Primary (Basic 4–6))

**Concept focus:** Four matching arms, Backward steps, and Repeat loops

**Learning objectives**
- Use Forward and Backward steps of the same length so the turtle returns to the center.
- Build a 4-arm cross using Repeat loops and 2 colours, distinguishing 4-way geometric symmetry from colour symmetry.

**Prerequisites**
- Completed Square Garden Path and Two-Colour Triangle Pennant.
- Know that 4 quarter-turns of 90° make a full 360° circle.

**Understand:** A 4-way cross has 4 equal arms that point right, up, left, and down. Going Forward 80 then Backward 80 brings the turtle back to the center. The shape has 4-way turn symmetry, but because two next-door arms are amber and two are green, the colour pattern has only 1 mirror line.

**Prediction question:** The starter draws 3 arms in amber and stops early. Before you click Run, which direction will be missing an arm?

**Experiment hint:** Run the starter and see which side is empty. Update the second colour and second Repeat block so all 4 arms show in 2 colours.

**Progressive hints (gated reveal; Hint 3 sets assisted)**
1. Count the arms on the canvas: the first loop draws 2 arms (right and up), and the second loop draws only 1 arm (left).
2. Look at the second Set Colour block and the second Repeat count. Both need an update to finish the 4th arm in a new colour.
3. Change the second Set Colour block to Emerald green and change the second Repeat count from 1 to 2.

**Debug tip (ungated):** Each arm uses Forward 80 then Backward 80 (2 lines). Four arms make 8 lines and 4 turns of 90° make 360°.

**Worked example (ungated):** Two-Arm Straight Bar
See how Forward and Backward draw two opposite arms from the center (0, 0):
- Forward 60 draws the right arm to (60, 0).
- Backward 60 retraces back to the center (0, 0).
- Turn Left 180°, Forward 60, Backward 60 draws the left arm and returns to (0, 0).
Takeaway: Using Forward and Backward with the same distance always brings the turtle home to the center.

**Independent challenge:** Create an 8-arm star in Free Draw by changing the turn to 45° and repeating 8 times in two alternating colours.

**Explain prompt (uncaptured, ungraded):** Why does Forward 80 then Backward 80 keep the turtle at (0, 0)? How is the shape symmetry (4 equal arms) different from the colour symmetry (2 amber arms, 2 green arms)?

**Master extension / creative extension:** Add a shorter inner cross with 40-step arms in a third colour by turning 45° first.

**Curriculum alignment (as exported):** {"status":"pending-verification","framework":"NaCCA Primary Computing (Basic 4–6) & Primary Mathematics","topicArea":"Quarter turns (90°), symmetry, and loop repetition","note":"Pending verification against official NaCCA syllabus documents; no indicator codes claimed."}

**Assessment criteria (goal, machine-checked):** `{"minSegments":8,"maxSegments":8,"requireRepeat":true,"minDistinctColors":2,"expectedNetTurnDegrees":360,"minBoundingWidth":150,"minBoundingHeight":150,"targetPoints":[{"x":80,"y":0},{"x":0,"y":80},{"x":-80,"y":0},{"x":0,"y":-80}]}`

**Answer key — starter program**
```
setColor #D97706
setWidth 5
repeat 2 {
  forward 80
  backward 80
  turnLeft 90
}
setColor #D97706
repeat 1 {
  forward 80
  backward 80
  turnLeft 90
}
```
**Answer key — solution program**
```
setColor #D97706
setWidth 5
repeat 2 {
  forward 80
  backward 80
  turnLeft 90
}
setColor #16A34A
repeat 2 {
  forward 80
  backward 80
  turnLeft 90
}
```
**Package verification claim:** `{"starterPassed":false,"solutionPassed":true,"solutionSegments":8}`

## art-jhs-hexagon-kente — Regular Hexagon Tile (JHS (Basic 7–9))

**Concept focus:** Regular polygons (360° ÷ n), Pen Up, and loop-to-Python correspondence

**Learning objectives**
- Apply the exterior-angle rule (360° ÷ n) to close any regular n-sided polygon.
- Use Pen Up after completing a shape so future moves do not leave unwanted trails.
- Relate a Repeat 6 block directly to Python `for _ in range(6):`.

**Prerequisites**
- Comfortable with Repeat loops and 360° total turning from Primary projects.
- Basic integer division (360 ÷ 6).

**Understand:** Any regular n-sided polygon turns 360° ÷ n at each vertex so the turtle completes one full rotation. Adding Pen Up at the end lifts the pen cleanly.

**Prediction question:** The starter turns 45° six times (only 270° total). Before clicking Run, predict how much of a full loop is missing and whether the ends will meet.

**Experiment hint:** Run the starter and inspect the gap. Use the 360° ÷ n rule for n = 6 to test a new turn angle inside the Repeat block.

**Progressive hints (gated reveal; Hint 3 sets assisted)**
1. The turtle currently turns 6 × 45° = 270°, which is 90° short of a full 360° closed loop.
2. For a regular 6-sided polygon, divide 360° by 6 to find each exterior turn angle.
3. Change Turn Left 45° inside the Repeat 6 block to Turn Left 60° so 6 × 60° = 360°.

**Debug tip (ungated):** Check the total turn readout: a closed regular hexagon must draw 6 equal sides and turn 360° in total.

**Worked example (ungated):** Regular Pentagon (n = 5)
Apply the 360° ÷ n rule to a 5-sided polygon:
- Number of sides: n = 5.
- Exterior turn angle: 360° ÷ 5 = 72°.
- Repeat 5 { Forward 70; Turn Left 72° } closes the pentagon, then Pen Up lifts the pen.
Takeaway: Every regular polygon follows one rule: sides × exterior turn = 360°.

**Independent challenge:** Use the 360° ÷ n rule in Free Draw to build a regular octagon (n = 8) and a regular nonagon (n = 9) side by side.

**Explain prompt (uncaptured, ungraded):** Compare the Visual blocks with the Python preview: how does Repeat 6 map to `for _ in range(6):`?

**Master extension / creative extension:** Wrap your hexagon in an outer Repeat 6 loop with a 60° turn to make an overlapping 6-petal flower. To translate each hexagon into a true honeycomb with no gaps or overlaps, random shifts will not work: shift the next column right by 1.5 × side (112.5) and stagger up or down by (√3 ÷ 2) × side (≈ 65), and shift vertical neighbours by √3 × side (≈ 130).

**Curriculum alignment (as exported):** {"status":"pending-verification","framework":"NaCCA JHS Computing (Basic 7–9) & JHS Mathematics","topicArea":"Exterior angles of regular polygons (360° ÷ n) and counted iteration loops","note":"Pending verification against official NaCCA syllabus documents; no indicator codes claimed."}

**Assessment criteria (goal, machine-checked):** `{"minSegments":6,"maxSegments":6,"recommendedRepeat":true,"requireClosedShape":true,"expectedNetTurnDegrees":360,"requireEqualSides":true,"requireEqualTurns":true,"minBoundingWidth":120}`

**Answer key — starter program**
```
setColor #D97706
setWidth 3
repeat 6 {
  forward 75
  turnLeft 45
}
penUp
```
**Answer key — solution program**
```
setColor #D97706
setWidth 3
repeat 6 {
  forward 75
  turnLeft 60
}
penUp
```
**Package verification claim:** `{"starterPassed":false,"solutionPassed":true,"solutionSegments":6}`

## art-jhs-coordinate-diamond — Four-Quadrant Coordinate Diamond (JHS (Basic 7–9))

**Concept focus:** Cartesian Go To (x, y), negative coordinates, and Lift-Move-Draw pen control

**Learning objectives**
- Distinguish vertices lying ON the x- and y-axes ((0, 100), (100, 0), (0, -100), (-100, 0)) from the diagonal edges and interior regions that pass through all four quadrants (I–IV).
- Combine Pen Up, Go To (x, y), and Pen Down ("Lift → Move → Draw") to start a shape away from the origin.

**Prerequisites**
- Familiar with Pen Down (Primary 2) and Pen Up (JHS 1).
- Basic Cartesian plane: x runs left (−) to right (+); y runs down (−) to up (+).

**Understand:** Go To (x, y) moves the turtle right to a grid point. The 4 corners lie ON the x- and y-axes (not inside a quadrant), while the 4 slanted sides and inside area cross all four quadrants. Use Pen Up → Go To → Pen Down to jump without leaving a line from (0, 0).

**Prediction question:** The starter plots (0, 100) → (100, 0) → (0, -100) → (-100, 0) and stops. Before clicking Run, which coordinate must you visit last to close the diamond?

**Experiment hint:** Step through the starter blocks and watch the Pos (x, y) readout. Add one Go To block at the end so the fourth edge returns to the starting vertex.

**Progressive hints (gated reveal; Hint 3 sets assisted)**
1. Look at the first point where Pen Down starts drawing: (0, 100). The starter currently ends at (-100, 0).
2. To close any polygon plotted with Go To, the final Go To block must match the first drawn vertex.
3. Click "+ Go To (x,y)" and set x = 0, y = 100 so the fourth side connects (-100, 0) back to (0, 100).

**Debug tip (ungated):** Verify all four corners are visited in order: (0, 100), (100, 0), (0, -100), (-100, 0), then back to (0, 100).

**Worked example (ungated):** Lift → Move → Draw: A Horizontal Line Above the Origin
How the 3-step pen pattern moves without leaving a stray line from (0, 0):
- 1. Lift: Pen Up (stops drawing while moving).
- 2. Move: Go To (-50, 40) (jumps cleanly to the left endpoint).
- 3. Draw: Pen Down, then Go To (50, 40) (draws a clean 100-unit horizontal segment).
Takeaway: Always lift the pen before jumping to a new starting coordinate, then put Pen Down before drawing.

**Independent challenge:** Draw two nested diamonds centered at (0, 0) using coordinates (±100, 0)/(0, ±100) and (±50, 0)/(0, ±50) in contrasting colours without any connecting line between them.

**Explain prompt (uncaptured, ungraded):** Why use Pen Up before Go To (0, 100)? Why are the 4 corners ON the axes instead of inside the quadrants, even though the sides cross all four quadrants?

**Master extension / creative extension:** Add horizontal and vertical axis diagonals inside the diamond using Pen Up, Go To, and Pen Down.

**Curriculum alignment (as exported):** {"status":"pending-verification","framework":"NaCCA JHS Computing (Basic 7–9) & JHS Mathematics","topicArea":"Four-quadrant Cartesian coordinates and absolute positioning commands","note":"Pending verification against official NaCCA syllabus documents; no indicator codes claimed."}

**Assessment criteria (goal, machine-checked):** `{"minSegments":4,"maxSegments":4,"requireClosedShape":true,"requireEqualSides":true,"requireEqualTurns":true,"targetPoints":[{"x":0,"y":100},{"x":100,"y":0},{"x":0,"y":-100},{"x":-100,"y":0}]}`

**Answer key — starter program**
```
setColor #0284C7
setWidth 3
penUp
goto 0,100
penDown
goto 100,0
goto 0,-100
goto -100,0
```
**Answer key — solution program**
```
setColor #0284C7
setWidth 3
penUp
goto 0,100
penDown
goto 100,0
goto 0,-100
goto -100,0
goto 0,100
```
**Package verification claim:** `{"starterPassed":false,"solutionPassed":true,"solutionSegments":4}`

## art-jhs-kente-band — Woven Geometric Tile Band (JHS (Basic 7–9))

**Concept focus:** Coordinate translation, spacing arithmetic, alternating colours, and modular loops

**Learning objectives**
- Calculate uniform horizontal spacing using tile width plus gap (70 + 10 = +80 stride).
- Combine Pen Up / Go To / Pen Down with Repeat loops to translate identical geometric tiles.

**Prerequisites**
- Completed Four-Quadrant Coordinate Diamond (Pen Up, Go To, Pen Down).
- Signed integer addition (e.g. -120 + 80 = -40).

**Understand:** This original strip places three 70-unit square tiles side by side along y = -35, shifting the starting x-coordinate by +80 each time to leave a 10-unit gap.

**Prediction question:** Tile 1 starts at x = -120 and Tile 2 starts at x = -40 (each 70 wide, with a 10-unit gap). Where must Tile 3 start so the 3-tile band spans x = -120 to x = +110?

**Experiment hint:** Run the starter and notice that Tile 3 overlaps Tile 2 and reuses green. Adjust Tile 3’s starting x-coordinate and colour so all 3 tiles sit cleanly in a row.

**Progressive hints (gated reveal; Hint 3 sets assisted)**
1. Check the spacing pattern: Tile 1 starts at -120; Tile 2 starts at -120 + 80 = -40. Add +80 again for Tile 3.
2. Check the right edge arithmetic: if Tile 3 starts at x = 40 and has width 70, its right edge lands at 40 + 70 = +110.
3. In Tile 3’s blocks, change Go To (0, -35) to Go To (40, -35) and change its Set Colour from Emerald to Crimson (#DC2626).

**Debug tip (ungated):** Each 70×70 square draws 4 lines. Three non-overlapping tiles need 12 lines, 3 distinct colours, and starting points (-120, -35), (-40, -35), and (40, -35).

**Worked example (ungated):** Two Spaced 50-Unit Tiles
Calculate the starting x-coordinate for two 50-unit tiles with a 10-unit gap:
- Tile 1 starts at x = -60 and ends at -60 + 50 = -10.
- Add a 10-unit gap: Tile 2 starts at -10 + 10 = 0 (stride = 50 + 10 = +60).
- Tile 2 ends at 0 + 50 = +50, so the full 2-tile band spans -60 to +50 (width 110).
Takeaway: Stride = tile width + gap. Total band right edge = last tile start + tile width.

**Independent challenge:** Build a 4-tile horizontal band in Free Draw using 50-unit tiles with 15-unit gaps and a repeating 2-colour pattern.

**Explain prompt (uncaptured, ungraded):** How does shifting the starting x-coordinate by +80 leave a 10-unit gap between 70-unit tiles, and why does the band end at +110 rather than +120?

**Master extension / creative extension:** Add a matching diagonal stripe across each of the three tiles using Pen Up, Go To, and Pen Down.

**Curriculum alignment (as exported):** {"status":"pending-verification","framework":"NaCCA JHS Computing (Basic 7–9) & JHS Mathematics","topicArea":"Horizontal translation on the coordinate plane, modular repetition, and signed arithmetic","note":"Pending verification against official NaCCA syllabus documents; no indicator codes claimed."}

**Assessment criteria (goal, machine-checked):** `{"minSegments":12,"maxSegments":12,"requireRepeat":true,"minDistinctColors":3,"minBoundingWidth":220,"minBoundingHeight":65,"targetPoints":[{"x":-120,"y":-35},{"x":-40,"y":-35},{"x":40,"y":-35}]}`

**Answer key — starter program**
```
setWidth 4
penUp
goto -120,-35
penDown
setColor #D97706
repeat 4 {
  forward 70
  turnLeft 90
}
penUp
goto -40,-35
penDown
setColor #16A34A
repeat 4 {
  forward 70
  turnLeft 90
}
penUp
goto 0,-35
penDown
setColor #16A34A
repeat 4 {
  forward 70
  turnLeft 90
}
```
**Answer key — solution program**
```
setWidth 4
penUp
goto -120,-35
penDown
setColor #D97706
repeat 4 {
  forward 70
  turnLeft 90
}
penUp
goto -40,-35
penDown
setColor #16A34A
repeat 4 {
  forward 70
  turnLeft 90
}
penUp
goto 40,-35
penDown
setColor #DC2626
repeat 4 {
  forward 70
  turnLeft 90
}
```
**Package verification claim:** `{"starterPassed":false,"solutionPassed":true,"solutionSegments":12}`

## art-advanced-rosette-mandala — Nested-Loop Geometric Rosette (Advanced (SHS / 0478 & 9618))

**Concept focus:** Nested repetition, rotational completion (360° ÷ k), and decomposition

**Learning objectives**
- Decompose a complex rosette into an inner polygon loop and an outer rotation loop.
- Distinguish positional closure (each inner square already returns to (0, 0)) from full 360° heading and rotational completion (outer repeats × outer turn = 360°).

**Prerequisites**
- Mastery of single Repeat loops and regular polygons (360° ÷ n).
- Understanding of nested `for` loops in Python or pseudocode.

**Understand:** Each inner square loop already returns to (0, 0) (position closed) and turns 4 × 90° = 360° (heading restored). The outer loop then turns 30° before the next square, so 12 repeats (12 × 30° = 360°) finish a full turn around the center.

**Prediction question:** The starter runs the outer loop 6 times with a 30° turn (180° total, 24 lines). Each square already ends back at (0, 0). How many outer repeats of 30° finish a full 360° turn?

**Experiment hint:** Run the starter and observe the half-rosette. Use the rule outer repeats × outer turn = 360° to adjust the outer Repeat count.

**Progressive hints (gated reveal; Hint 3 sets assisted)**
1. Each outer iteration rotates the square by 30°. Currently 6 × 30° = 180°, covering only half the circle.
2. Solve k × 30° = 360° to find the required outer loop count k.
3. Change the outer Repeat count from 6 to 12 so all 12 rotated squares (48 segments) complete the 360° rosette.

**Debug tip (ungated):** Keep the inner square intact (Repeat 4, 90°) and verify outer repeats × 30° = 360°.

**Worked example (ungated):** 4-Fold Rotated Triangle Rosette
How an inner shape loop nests inside an outer rotation loop:
- Inner loop: Repeat 3 { Forward 60; Turn Left 120° } draws one closed triangle.
- Outer rotation: Turn Left 90° rotates the starting heading by a quarter turn.
- Outer loop: Repeat 4 runs the inner triangle 4 times (4 × 90° = 360°, 4 × 3 = 12 total lines).
Takeaway: Nested loops separate "what shape to draw" (inner) from "how many rotated copies" (outer).

**Independent challenge:** Design an original 10-fold rosette in Free Draw using a regular pentagon (Repeat 5, 72°) as the inner shape and compute the exact outer turn angle.

**Explain prompt (uncaptured, ungraded):** If you change the outer Repeat count to 8, what outer turn angle keeps full 360° symmetry, and how many total lines will be drawn?

**Master extension / creative extension:** Inspect the generated Python code to see how nested indentation corresponds to the outer and inner Repeat blocks, then test a 18-fold rosette with 20° turns.

**Curriculum alignment (as exported):** {"status":"pending-verification","framework":"NaCCA SHS Computing; Cambridge 0478 IGCSE; Cambridge 9618 AS & A Level","topicArea":"Nested iteration, rotational symmetry, and loop-count complexity (outer × inner)","note":"Pending verification against official NaCCA and Cambridge syllabus documents; no indicator codes claimed."}

**Assessment criteria (goal, machine-checked):** `{"minSegments":48,"requireRepeat":true,"requireRosettePattern":true,"minDistinctVertices":24,"minBoundingWidth":140,"minBoundingHeight":140}`

**Answer key — starter program**
```
setColor #7C3AED
setWidth 2
repeat 6 {
  repeat 4 {
    forward 75
    turnLeft 90
  }
  turnLeft 30
}
```
**Answer key — solution program**
```
setColor #7C3AED
setWidth 2
repeat 12 {
  repeat 4 {
    forward 75
    turnLeft 90
  }
  turnLeft 30
}
```
**Package verification claim:** `{"starterPassed":false,"solutionPassed":true,"solutionSegments":48}`

## art-advanced-star-polygon — Five-Pointed Star Polygon (Advanced (SHS / 0478 & 9618))

**Concept focus:** Self-intersecting star polygons (144° × 5 = 720°), gcd(n, k), and Turn Right

**Learning objectives**
- Generalise the polygon turning theorem to star polygons: turn = (k × 360°) ÷ n.
- Explain why gcd(n, k) = 1 visits all n distinct vertices in one continuous star, whereas gcd(n, k) = d > 1 closes early after n ÷ d vertices and retraces repeated vertices d times.

**Prerequisites**
- Regular polygon turning theorem (360° ÷ n).
- Pen Up / Go To / Pen Down positioning.

**Understand:** A regular pentagon completes 1 full rotation (360° ÷ 5 = 72°). A 5-pointed star polygon ({5/2}) crosses its own edges and completes 2 full rotations (720°) in 5 turns.

**Prediction question:** The starter turns right 72° five times (360° total — a pentagon). Before running, compute the turn angle needed for 2 full rotations (720°) in 5 steps.

**Experiment hint:** Run the starter to see the pentagon. Adjust the Turn Right angle so the turtle completes 2 full rotations (720°) across its 5 edges.

**Progressive hints (gated reveal; Hint 3 sets assisted)**
1. Notice the challenge check says a pentagon only turns 360° and its edges do not cross.
2. Divide 2 full rotations (720°) by 5 points to find the exterior turning angle of a 5-pointed star.
3. Change Turn Right 72° inside the Repeat 5 block to Turn Right 144° (5 × 144° = 720°).

**Debug tip (ungated):** Verify the Net Turn readout reaches 720° and the 5 edges intersect cleanly to form the star.

**Worked example (ungated):** Eight-Pointed Star Polygon ({8/3})
Apply the star-polygon formula (k × 360°) ÷ n with n = 8 points and k = 3 full rotations:
- Choose k = 3 full rotations (3 × 360° = 1080°), because 3 and 8 share no common factor.
- Compute turn angle: 1080° ÷ 8 = 135°.
- Repeat 8 { Forward 110; Turn Right 135° } traces an 8-pointed star in one continuous path.
Takeaway: When gcd(n, k) = 1 (with 1 < k < n/2), turning (k × 360°) ÷ n visits all n distinct vertices in one continuous {n/k} star. When gcd(n, k) = d > 1, the path closes after n ÷ d vertices and repeats those same vertices d times.

**Independent challenge:** In Free Draw, draw a crimson 5-pointed star inside a sky-blue regular pentagon, or test a 9-pointed star using k = 2 (80°) vs k = 4 (160°).

**Explain prompt (uncaptured, ungraded):** For a 7-pointed star, 2 full turns give 720° ÷ 7 ≈ 102.9° ({7/2}) and 3 full turns give 1080° ÷ 7 ≈ 154.3° ({7/3}). Why are there two distinct 7-pointed stars?

**Master extension / creative extension:** Test gcd(n, k) > 1 with n = 6, k = 2 (turn = 120°): since gcd(6, 2) = 2, the turtle visits only 6 ÷ 2 = 3 distinct vertices and retraces the same triangle twice (repeated vertices) instead of drawing a 6-pointed star. To draw a compound {6/2} hexagram, lift the pen and draw 2 rotated triangles.

**Curriculum alignment (as exported):** {"status":"pending-verification","framework":"NaCCA SHS Mathematics / Computing; Cambridge 0478 IGCSE; Cambridge 9618 AS & A Level","topicArea":"Generalised turning angles (k × 360° ÷ n), coprime ratios gcd(n, k) = 1, and iterative geometry","note":"Pending verification against official NaCCA and Cambridge syllabus documents; no indicator codes claimed."}

**Assessment criteria (goal, machine-checked):** `{"minSegments":5,"maxSegments":5,"recommendedRepeat":true,"requireClosedShape":true,"expectedNetTurnDegrees":720,"requireEqualSides":true,"requireEqualTurns":true,"requireStarCrossing":true,"minBoundingWidth":140}`

**Answer key — starter program**
```
setColor #E11D48
setWidth 3
penUp
goto -75,20
penDown
repeat 5 {
  forward 150
  turnRight 72
}
```
**Answer key — solution program**
```
setColor #E11D48
setWidth 3
penUp
goto -75,20
penDown
repeat 5 {
  forward 150
  turnRight 144
}
```
**Package verification claim:** `{"starterPassed":false,"solutionPassed":true,"solutionSegments":5}`

## art-advanced-adinkra-sunburst — Golden Sunburst Rosette (Advanced (SHS / 0478 & 9618))

**Concept focus:** Nested triangle loops, 12-fold rotational completion (30°), and scaling

**Learning objectives**
- Compose an equilateral triangle loop (Repeat 3, 120°) inside a 12-fold outer rotation loop (30°).
- Distinguish positional closure at (0, 0) (achieved after every single triangle) from full 360° heading and rotational completion (12 × 30° = 360°, 36 total segments).

**Prerequisites**
- Completed Nested-Loop Geometric Rosette.
- Equilateral triangle exterior angle (120°) and 360° rotational symmetry.

**Understand:** Each inner triangle (Repeat 3, 120°) already ends back at (0, 0) and completes a 360° turn. The outer loop turns 30° after each triangle, so 12 repeats (12 × 30° = 360°) finish a full turn with 36 lines.

**Prediction question:** The starter runs 6 outer repeats of 30° (180°, 18 lines). Each triangle already closes at (0, 0). How many outer repeats finish a full 360° turn, and how many lines draw?

**Experiment hint:** Run the starter and inspect the half-sunburst. Adjust the outer Repeat count so the triangles wrap all the way around 360°.

**Progressive hints (gated reveal; Hint 3 sets assisted)**
1. With 6 outer repeats of 30°, the triangles cover only 180° (half the circle) and draw 6 × 3 = 18 lines.
2. Compute 360° ÷ 30° to find the full outer repeat count, and multiply by 3 sides per triangle to check total lines.
3. Change the outer Repeat count from 6 to 12 so 12 × 30° = 360° and 12 × 3 = 36 lines complete the rosette.

**Debug tip (ungated):** Keep the inner loop at Repeat 3 with 120° turns. Make sure the outer loop reaches 360° at 30° per turn.

**Worked example (ungated):** 6-Fold Rotated Square Burst
Compare how changing the outer count and angle maintains 360° symmetry:
- Inner loop: Repeat 4 { Forward 60; Turn Left 90° } draws one square.
- Outer step: Turn Left 60° rotates each copy by one-sixth of a full circle.
- Outer loop: Repeat 6 completes 6 × 60° = 360° with 6 × 4 = 24 segments.
Takeaway: Any inner closed polygon can be turned into a k-fold rosette by rotating 360° ÷ k after each copy.

**Independent challenge:** Design a two-layer sunburst in Free Draw: draw a 12-fold amber triangle burst (size 95), then overlay a 6-fold emerald triangle burst (size 60) rotated by 15°.

**Explain prompt (uncaptured, ungraded):** Why do 12 triangles turned by 30° form a balanced 12-point ring around the center, and how many lines do they draw?

**Master extension / creative extension:** Swap the inner triangle for a pentagon (Repeat 5, 72°). Predict the new total line count before you click Run.

**Curriculum alignment (as exported):** {"status":"pending-verification","framework":"NaCCA SHS Computing; Cambridge 0478 IGCSE; Cambridge 9618 AS & A Level","topicArea":"Nested iteration, rotational composition, and quantitative trace prediction","note":"Pending verification against official NaCCA and Cambridge syllabus documents; no indicator codes claimed."}

**Assessment criteria (goal, machine-checked):** `{"minSegments":36,"requireRepeat":true,"requireRosettePattern":true,"minDistinctVertices":13,"minBoundingWidth":150,"minBoundingHeight":150}`

**Answer key — starter program**
```
setColor #D97706
setWidth 2
repeat 6 {
  repeat 3 {
    forward 95
    turnLeft 120
  }
  turnLeft 30
}
```
**Answer key — solution program**
```
setColor #D97706
setWidth 2
repeat 12 {
  repeat 3 {
    forward 95
    turnLeft 120
  }
  turnLeft 30
}
```
**Package verification claim:** `{"starterPassed":false,"solutionPassed":true,"solutionSegments":36}`

## Free Draw templates (3)

### blank — Blank Canvas
Start from origin (0, 0) with a clean pen and invent your own pattern.
```
setColor #4F46E5
setWidth 3
forward 80
```

### kente-motif — Rotated Square Rosette
Original geometric rosette of eight rotated squares (45° steps) ready to customize and recolour.
```
setWidth 3
setColor #D97706
repeat 8 {
  repeat 4 {
    forward 65
    turnLeft 90
  }
  turnLeft 45
}
```

### adinkra-star — Eight-Pointed Geometric Star
Original {8/3} star polygon (8 turns of 135° = 1080°) you can recolour and rescale.
```
setColor #16A34A
setWidth 3
repeat 8 {
  forward 110
  turnLeft 135
}
```

