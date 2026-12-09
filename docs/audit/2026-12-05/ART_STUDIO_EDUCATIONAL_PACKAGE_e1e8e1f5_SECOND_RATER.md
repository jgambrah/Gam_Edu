# Art Studio educational package for second-rater review (candidate e1e8e1f5, schema art-studio-phase-a/1.4)

Source: `docs/art-studio-phase-a-package.json` on branch `phase-a/corrective-iteration-2` at SHA `b7a496b2d0dbb9bb057c96f08156f20845b4780c` (file SHA-256 `20365777f38284dbb8a72a7e91dc7c2a209fbee5ce7cdd83c00539bc71cae014`, generated 2026-12-09T12:12:16.319Z). Source-to-export: see Checkpoint ABCD report for this SHA. Text below is extracted verbatim by script (mkpkg13.cjs). Screenshots of the rendered UI at this SHA were NOT recaptured (UNVERIFIED rendering); this package is text-only.

Assessment model: Construction Accuracy (deterministic gradeArtProgram; Independent Mastery vs Assisted Completion) | Conceptual Understanding (deterministic conceptualCheck MCQ; construction alone cannot award conceptual mastery) | Independent Transfer (fresh equivalent transferChallenge without Hint 3; construction on main project alone cannot award transfer mastery) | explainPrompt explicitly labelled non-auto-scored formative reflection

Known open issues for rater attention (Claude, e1e8e1f5): P2A-106 (grader tolerances: P1 transfer accepts 115-125 x 55-65 for a 120 x 60 task and rejects the equivalent 60 x 120 orientation; P6 gaps accepted 17-23 for 'exact 20' and 7-13 for 10), P2A-107 (P4 transfer prompt says side 55; any size accepted). Previously raised and addressed by Gemini in this candidate (verify): P2A-102 (P5 transfer triangle now (-80,40),(-80,-60),(40,-60)), P2A-103 (P7 transfer now 10-fold 36 deg; P8 transfer now {9/2}), P2A-105 (MCQ distractors lengthened).


## art-primary-square-garden - Square Garden Path (Primary (Basic 4–6))

**Concept focus:** Steps in order, 90° turns, and Repeat loops

**Learning objectives**
- Use a Repeat loop to draw 4 equal sides without writing the same blocks 4 times.
- Explain how the 4th side brings the turtle back to the start spot (closes the shape) while the 4th 90° turn makes it face the same way again (360° full turn).

**Prerequisites**
- Know what a square looks like (4 equal sides and 4 square corners).
- Know that a full turn all the way around is 360°.

**Understand:** A square has 4 equal sides and 4 square corners. The 4th side brings the turtle back to the start spot (closes the shape). The 4th 90° turn finishes the full 360° turn so the turtle faces the same way again.

**Prediction question:** The starter repeats 3 times. Before you click Run, how many sides will it draw, and will the fence close?

**Experiment hint:** Run the starter first and count the sides on the grid. Then test a larger Repeat count so the last side meets the start.

**Progressive hints (Hint 3 sets Assisted Completion)**
1. Look at the gap in the fence after you click Run. Count how many sides are drawn and how many are missing.
2. Open the Repeat block and check its repeat number. Each repeat draws 1 side and makes 1 corner turn.
3. Change the Repeat count from 3 to 4 so the turtle draws all 4 sides and turns 360° in total.

**Debug tip:** If one side is missing, check your Repeat count and make sure every corner turn is 90°.

**Worked example - Two-Side Corner (L-Shape)**
- Repeat 2 times: Forward 60, Turn Left 90°.
- Round 1 draws the bottom edge and faces up (90°).
- Round 2 draws the right edge and faces left (180°).

Takeaway: Each repeat adds 1 side and 90° of turning. The 4th side brings the turtle back to the start spot, and the 4th 90° turn makes it face the same way again (360°).

**Independent challenge:** Switch to Free Draw and build a giant square garden with side length 140 in your favourite colour, then add a smaller square path inside it.

**Explain prompt (Explain & Reflect (Not Graded — Discuss with Your Teacher)):** Which step brings the turtle back to the start spot, and why do we still need the 4th 90° turn to face the start way again?

**Master extension:** Make the garden bigger with side length 120, pick Emerald green, and test whether turning right 90° also draws a closed square.

**Conceptual check (graded, max 2 attempts then explanation)**
Q: When a turtle finishes the last side of a closed shape, what does the final corner turn do?
    0) It draws one extra overlapping side along the bottom edge to make the fence thicker.
    1) It moves the turtle straight back to the start spot on the grid without turning.
  * 2) It finishes the full 360° turn so the turtle faces its start direction.
    3) It resets the pen colour and line width back to their starting values.
Explanation: The last side brings the turtle back to the start spot, and the final corner turn finishes the full 360° turn so the turtle faces its starting direction.
Assesses objectives: [1]

**Transfer challenge - Garden Rectangle (120 × 60)**
Use a Repeat loop to finish a closed rectangle with long sides of 120 and short sides of 60, without using Hint 3.
Goal: `{"minSegments":4,"maxSegments":4,"requireRepeat":true,"requireClosedShape":true,"expectedNetTurnDegrees":360,"requireEqualTurns":true,"minDistinctSideLengths":2,"minBoundingWidth":115,"maxBoundingWidth":125,"minBoundingHeight":55,"maxBoundingHeight":65}`
Transfer starter:
- setColor (color=#16A34A)
- setWidth (width=4)
- repeat (times=1)
  - forward (steps=120)
  - turnLeft (degrees=90)
  - forward (steps=60)
  - turnLeft (degrees=90)

**Objective assessment map:** [{"objectiveIndex":0,"objectiveText":"Use a Repeat loop to draw 4 equal sides without writing the same blocks 4 times.","evidenceLayers":["construction","transfer","formative-reflection"]},{"objectiveIndex":1,"objectiveText":"Explain how the 4th side brings the turtle back to the start spot (closes the shape) while the 4th 90° turn makes it face the same way again (360° full turn).","evidenceLayers":["construction","conceptual","transfer","formative-reflection"]}]
**Disclosure policy:** {"exactAnswerPaths":["progressiveHints[2]"],"nonDisclosingControls":["experimentHint","debugTip","workedExample","conceptualCheck"],"resetClearsDisclosureForSameProject":false,"independentTransferPath":"transferChallenge (structurally distinct problem; Hints, Debug Tip & Worked Example hidden)"}
**Curriculum alignment:** {"status":"pending-verification","framework":"NaCCA Primary Computing (Basic 4–6) & Primary Mathematics","topicArea":"Sequencing, repetition loops, and properties of squares (90° right angles)","note":"Pending verification against official NaCCA syllabus documents; no indicator codes claimed."}

**Main starter**
- setColor (color=#4F46E5)
- setWidth (width=4)
- repeat (times=3)
  - forward (steps=100)
  - turnLeft (degrees=90)
**Main solution**
- setColor (color=#4F46E5)
- setWidth (width=4)
- repeat (times=4)
  - forward (steps=100)
  - turnLeft (degrees=90)
**Main goal:** `{"minSegments":4,"maxSegments":4,"requireRepeat":true,"requireClosedShape":true,"expectedNetTurnDegrees":360,"requireEqualSides":true,"requireEqualTurns":true,"minBoundingWidth":90,"minBoundingHeight":90}`

## art-primary-colourful-triangle - Two-Colour Triangle Pennant (Primary (Basic 4–6))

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

**Progressive hints (Hint 3 sets Assisted Completion)**
1. With 60° turns, 3 turns only add up to 180° (halfway around). A closed shape needs 360° in total.
2. Divide 360° by 3 corners to find the turn angle. Also look at the second Set Colour block before the last side.
3. Change both 60° turns to 120°, add a final 120° turn if you want the turtle to face right again, and change the second Set Colour block from red to amber.

**Debug tip:** If the 3 sides look like half a regular hexagon instead of a closed triangle, each corner turn is too small. Watch the Net Turn readout and check how much turning is still missing from 360°.

**Worked example - Inside Corners vs Outside Turtle Turns (Square & Pentagon)**
- Square (4 sides): each inside corner is 90°, so the turtle turns 180° − 90° = 90° outside (4 × 90° = 360°).
- Regular pentagon (5 sides): each inside corner is 108°, so the turtle turns 180° − 108° = 72° outside.
- Five turns of 72° add up to 5 × 72° = 360°, closing the pentagon cleanly.

Takeaway: The turtle always turns the outside angle (180° minus the inside corner). Sharper inside corners need bigger turtle turns!

**Independent challenge:** Draw a colourful flag banner made of 3 triangles in a row, each using a different pair of colours.

**Explain prompt (Explain & Reflect (Not Graded — Discuss with Your Teacher)):** Why does the turtle turn 120° when the inside corner of the triangle is only 60°?

**Master extension:** Try drawing the same triangle using a Repeat 3 loop, or change the side length to 140 for a larger pennant.

**Conceptual check (graded, max 2 attempts then explanation)**
Q: When a shape has a sharper inside corner, what happens to the outside turn the turtle makes?
    0) The turtle makes a much smaller outside turn so the sides stay closer to a wide curve.
  * 1) The turtle makes a bigger outside turn so both angles total 180°.
    2) The turtle always turns the exact same number of degrees as the inside corner.
    3) The turtle skips turning at the corner and steps backward along the previous side.
Explanation: At every corner, inside angle plus outside turn equals a straight line (180°), so a sharper inside corner needs a bigger outside turn.
Assesses objectives: [0]

**Transfer challenge - Two-Colour Regular Pentagon (5 Equal Sides)**
Draw a closed 5-sided shape with equal sides of 75 in 2 colours by finding the equal corner turn that totals 360°, without Hint 3.
Goal: `{"minSegments":5,"maxSegments":5,"minDistinctColors":2,"requireClosedShape":true,"expectedNetTurnDegrees":360,"requireEqualSides":true,"requireEqualTurns":true,"minBoundingWidth":100}`
Transfer starter:
- penDown
- setColor (color=#0284C7)
- setWidth (width=4)
- forward (steps=75)
- turnLeft (degrees=90)
- forward (steps=75)
- turnLeft (degrees=90)
- forward (steps=75)
- turnLeft (degrees=90)
- setColor (color=#0284C7)
- forward (steps=75)
- turnLeft (degrees=90)
- forward (steps=75)

**Objective assessment map:** [{"objectiveIndex":0,"objectiveText":"Distinguish the 60° inside corner of a triangle from the 120° outside turn the turtle must make.","evidenceLayers":["construction","conceptual","transfer","formative-reflection"]},{"objectiveIndex":1,"objectiveText":"Use Pen Down and Set Colour to draw a closed 3-sided shape with 2 colours.","evidenceLayers":["construction","transfer","formative-reflection"]}]
**Disclosure policy:** {"exactAnswerPaths":["progressiveHints[2]"],"nonDisclosingControls":["experimentHint","debugTip","workedExample","conceptualCheck"],"resetClearsDisclosureForSameProject":false,"independentTransferPath":"transferChallenge (structurally distinct problem; Hints, Debug Tip & Worked Example hidden)"}
**Curriculum alignment:** {"status":"pending-verification","framework":"NaCCA Primary Computing (Basic 4–6) & Primary Mathematics","topicArea":"Angles on a straight line (180°), full turns (360°), and properties of triangles","note":"Pending verification against official NaCCA syllabus documents; no indicator codes claimed."}

**Main starter**
- penDown
- setColor (color=#DC2626)
- setWidth (width=4)
- forward (steps=120)
- turnLeft (degrees=60)
- forward (steps=120)
- turnLeft (degrees=60)
- setColor (color=#DC2626)
- forward (steps=120)
**Main solution**
- penDown
- setColor (color=#DC2626)
- setWidth (width=4)
- forward (steps=120)
- turnLeft (degrees=120)
- forward (steps=120)
- turnLeft (degrees=120)
- setColor (color=#D97706)
- forward (steps=120)
- turnLeft (degrees=120)
**Main goal:** `{"minSegments":3,"maxSegments":3,"minDistinctColors":2,"requireClosedShape":true,"requireEqualSides":true,"requireEqualTurns":true,"minBoundingWidth":100}`

## art-primary-adinkra-cross - Four-Way Cross Pattern (Primary (Basic 4–6))

**Concept focus:** Four matching arms, Backward steps, and Repeat loops

**Learning objectives**
- Use Forward and Backward steps of the same length so the turtle returns to the center.
- Build a 4-arm cross with Repeat loops and 2 colours, and tell apart 4-way shape symmetry from 2-colour symmetry.

**Prerequisites**
- Completed Square Garden Path and Two-Colour Triangle Pennant.
- Know that 4 quarter-turns of 90° make a full 360° circle.

**Understand:** A 4-way cross has 4 equal arms that point right, up, left, and down. Going Forward 80 then Backward 80 brings the turtle back to the center. The shape has 4-way turn symmetry, but because two next-door arms are amber and two are green, the colour pattern has only 1 mirror line.

**Prediction question:** The starter draws 3 arms in amber and stops early. Before you click Run, which direction will be missing an arm?

**Experiment hint:** Run the starter and see which side is empty. Update the second colour and second Repeat block so all 4 arms show in 2 colours.

**Progressive hints (Hint 3 sets Assisted Completion)**
1. Count the arms on the canvas: the first loop draws 2 arms (right and up), and the second loop draws only 1 arm (left).
2. Look at the second Set Colour block and the second Repeat count. Both need an update to finish the 4th arm in a new colour.
3. Change the second Set Colour block to Emerald green and change the second Repeat count from 1 to 2.

**Debug tip:** Count the lines on the canvas: each arm needs one step out and one matching step back, and 4 quarter-turns complete 360°.

**Worked example - Two-Arm Straight Bar**
- Forward 60 draws the right arm to (60, 0).
- Backward 60 retraces back to the center (0, 0).
- Turn Left 180°, Forward 60, Backward 60 draws the left arm and returns to (0, 0).

Takeaway: Using Forward and Backward with the same distance always brings the turtle home to the center.

**Independent challenge:** Create an 8-arm star in Free Draw by changing the turn to 45° and repeating 8 times in two alternating colours.

**Explain prompt (Explain & Reflect (Not Graded — Discuss with Your Teacher)):** Look at your finished 4-arm cross. If you fold it across a mirror line, do the shape symmetry and the colour symmetry match along the same number of fold lines? Why or why not?

**Master extension:** Add a shorter inner cross with 40-step arms in a third colour by turning 45° first.

**Conceptual check (graded, max 2 attempts then explanation)**
Q: Why can a 4-arm cross have 4-way shape symmetry but fewer mirror lines when coloured in 2 colours?
    0) Because turning by 90° changes the length of each arm when the turtle retraces back to center.
    1) Because Backward steps erase colour from half of the arms whenever a Repeat loop runs twice.
    2) Because a 4-arm cross outline has rotational turns but never has any mirror fold lines.
  * 3) Because a turn matches the outline while moving one colour onto another.
Explanation: All 4 arms have equal length (4-way shape symmetry), but turning can land an amber arm onto a green arm, leaving fewer colour-matching folds.
Assesses objectives: [1]

**Transfer challenge - Six-Arm Pinwheel Pattern (60° Spoke Turns)**
Draw 6 evenly spaced arms of length 70 from the center in 2 colours using Repeat loops, without Hint 3.
Goal: `{"minSegments":12,"maxSegments":12,"requireRepeat":true,"minDistinctColors":2,"minBoundingWidth":130,"minBoundingHeight":115,"targetPoints":[{"x":70,"y":0},{"x":35,"y":61},{"x":-35,"y":61},{"x":-70,"y":0},{"x":-35,"y":-61},{"x":35,"y":-61}]}`
Transfer starter:
- setColor (color=#4F46E5)
- setWidth (width=5)
- repeat (times=3)
  - forward (steps=70)
  - backward (steps=70)
  - turnLeft (degrees=60)
- setColor (color=#4F46E5)
- repeat (times=1)
  - forward (steps=70)
  - backward (steps=70)
  - turnLeft (degrees=60)

**Objective assessment map:** [{"objectiveIndex":0,"objectiveText":"Use Forward and Backward steps of the same length so the turtle returns to the center.","evidenceLayers":["construction","transfer","formative-reflection"]},{"objectiveIndex":1,"objectiveText":"Build a 4-arm cross with Repeat loops and 2 colours, and tell apart 4-way shape symmetry from 2-colour symmetry.","evidenceLayers":["construction","conceptual","transfer","formative-reflection"]}]
**Disclosure policy:** {"exactAnswerPaths":["progressiveHints[2]"],"nonDisclosingControls":["experimentHint","debugTip","workedExample","conceptualCheck"],"resetClearsDisclosureForSameProject":false,"independentTransferPath":"transferChallenge (structurally distinct problem; Hints, Debug Tip & Worked Example hidden)"}
**Curriculum alignment:** {"status":"pending-verification","framework":"NaCCA Primary Computing (Basic 4–6) & Primary Mathematics","topicArea":"Quarter turns (90°), symmetry, and loop repetition","note":"Pending verification against official NaCCA syllabus documents; no indicator codes claimed."}

**Main starter**
- setColor (color=#D97706)
- setWidth (width=5)
- repeat (times=2)
  - forward (steps=80)
  - backward (steps=80)
  - turnLeft (degrees=90)
- setColor (color=#D97706)
- repeat (times=1)
  - forward (steps=80)
  - backward (steps=80)
  - turnLeft (degrees=90)
**Main solution**
- setColor (color=#D97706)
- setWidth (width=5)
- repeat (times=2)
  - forward (steps=80)
  - backward (steps=80)
  - turnLeft (degrees=90)
- setColor (color=#16A34A)
- repeat (times=2)
  - forward (steps=80)
  - backward (steps=80)
  - turnLeft (degrees=90)
**Main goal:** `{"minSegments":8,"maxSegments":8,"requireRepeat":true,"minDistinctColors":2,"expectedNetTurnDegrees":360,"minBoundingWidth":150,"minBoundingHeight":150,"targetPoints":[{"x":80,"y":0},{"x":0,"y":80},{"x":-80,"y":0},{"x":0,"y":-80}]}`

## art-jhs-hexagon-kente - Regular Hexagon Tile (JHS (Basic 7–9))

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

**Progressive hints (Hint 3 sets Assisted Completion)**
1. The turtle currently turns 6 × 45° = 270°, which is 90° short of a full 360° closed loop.
2. For a regular 6-sided polygon, divide 360° by 6 to find each exterior turn angle.
3. Change Turn Left 45° inside the Repeat 6 block to Turn Left 60° so 6 × 60° = 360°.

**Debug tip:** Check the total turn readout: a closed regular hexagon must draw 6 equal sides and turn 360° in total.

**Worked example - Regular Pentagon (n = 5)**
- Number of sides: n = 5.
- Exterior turn angle: 360° ÷ 5 = 72°.
- Repeat 5 { Forward 70; Turn Left 72° } closes the pentagon, then Pen Up lifts the pen.

Takeaway: Every regular polygon follows one rule: sides × exterior turn = 360°.

**Independent challenge:** Use the 360° ÷ n rule in Free Draw to build a regular octagon (n = 8) and a regular nonagon (n = 9) side by side.

**Explain prompt (Explain & Reflect (Not Graded — Discuss with Your Teacher)):** Compare the Visual blocks with the Python preview: how does Repeat 6 map to `for _ in range(6):`?

**Master extension:** Wrap your hexagon in an outer Repeat 6 loop with a 60° turn to make an overlapping 6-petal flower. To translate each hexagon into a true honeycomb with no gaps or overlaps, random shifts will not work: shift the next column right by 1.5 × side (112.5) and stagger up or down by (√3 ÷ 2) × side (≈ 65), and shift vertical neighbours by √3 × side (≈ 130).

**Conceptual check (graded, max 2 attempts then explanation)**
Q: Why should Pen Up (`t.penup()`) be placed AFTER a polygon loop rather than inside the loop?
  * 0) Inside the loop it lifts the pen after side 1 so later sides stay blank.
    1) Inside the loop it doubles the total number of sides drawn by repeating every move twice.
    2) Python raises a syntax error whenever `t.penup()` appears indented inside a `for` loop body.
    3) Placing it inside the loop reverses every Turn Left angle into a Turn Right angle.
Explanation: Placing Pen Up after the Repeat loop ensures every side draws first, then lifts the pen cleanly before any later move.
Assesses objectives: [1]

**Transfer challenge - Regular Octagon Tile (n = 8) with Clean Pen Up**
Apply 360° ÷ n to close a regular 8-sided octagon (side 55) and add Pen Up after the loop so the pen lifts cleanly, without Hint 3.
Goal: `{"minSegments":8,"maxSegments":8,"recommendedRepeat":true,"requireClosedShape":true,"expectedNetTurnDegrees":360,"requireEqualSides":true,"requireEqualTurns":true,"requirePenUpAtEnd":true,"minBoundingWidth":110}`
Transfer starter:
- setColor (color=#0284C7)
- setWidth (width=3)
- repeat (times=8)
  - forward (steps=55)
  - turnLeft (degrees=60)

**Objective assessment map:** [{"objectiveIndex":0,"objectiveText":"Apply the exterior-angle rule (360° ÷ n) to close any regular n-sided polygon.","evidenceLayers":["construction","transfer","formative-reflection"]},{"objectiveIndex":1,"objectiveText":"Use Pen Up after completing a shape so future moves do not leave unwanted trails.","evidenceLayers":["construction","conceptual","transfer","formative-reflection"]},{"objectiveIndex":2,"objectiveText":"Relate a Repeat 6 block directly to Python `for _ in range(6):`.","evidenceLayers":["formative-reflection"]}]
**Disclosure policy:** {"exactAnswerPaths":["progressiveHints[2]"],"nonDisclosingControls":["experimentHint","debugTip","workedExample","conceptualCheck"],"resetClearsDisclosureForSameProject":false,"independentTransferPath":"transferChallenge (structurally distinct problem; Hints, Debug Tip & Worked Example hidden)"}
**Curriculum alignment:** {"status":"pending-verification","framework":"NaCCA JHS Computing (Basic 7–9) & JHS Mathematics","topicArea":"Exterior angles of regular polygons (360° ÷ n) and counted iteration loops","note":"Pending verification against official NaCCA syllabus documents; no indicator codes claimed."}

**Main starter**
- setColor (color=#D97706)
- setWidth (width=3)
- repeat (times=6)
  - forward (steps=75)
  - turnLeft (degrees=45)
**Main solution**
- setColor (color=#D97706)
- setWidth (width=3)
- repeat (times=6)
  - forward (steps=75)
  - turnLeft (degrees=60)
- penUp
**Main goal:** `{"minSegments":6,"maxSegments":6,"recommendedRepeat":true,"requireClosedShape":true,"expectedNetTurnDegrees":360,"requireEqualSides":true,"requireEqualTurns":true,"requirePenUpAtEnd":true,"minBoundingWidth":120}`

## art-jhs-coordinate-diamond - Four-Quadrant Coordinate Diamond (JHS (Basic 7–9))

**Concept focus:** Cartesian Go To (x, y), negative coordinates, and Lift-Move-Draw pen control

**Learning objectives**
- Distinguish the 4 vertices lying ON the x- and y-axes ((0, 100), (100, 0), (0, -100), (-100, 0)) from the 4 slanted sides whose interiors lie one in each quadrant (I–IV), so the full diamond spans all four quadrants.
- Combine Pen Up, Go To (x, y), and Pen Down ("Lift → Move → Draw") to start a shape away from the origin.

**Prerequisites**
- Completed Two-Colour Triangle Pennant (Pen Down) and Regular Hexagon Tile (Pen Up).
- Basic Cartesian plane: x runs left (−) to right (+); y runs down (−) to up (+).

**Understand:** Go To (x, y) moves the turtle right to a grid point. The 4 corners lie ON the x- and y-axes (not inside any quadrant). Each slanted side joins two axis corners so its interior lies inside one quadrant, and together the 4 sides enclose an area spanning all four quadrants. Use Pen Up → Go To → Pen Down to jump without leaving a line from (0, 0).

**Prediction question:** The starter plots (0, 100) → (100, 0) → (0, -100) → (-100, 0) and stops. Before clicking Run, which coordinate must you visit last to close the diamond?

**Experiment hint:** Step through the starter blocks and watch the Pos (x, y) readout. Add one Go To block at the end so the fourth edge returns to the starting vertex.

**Progressive hints (Hint 3 sets Assisted Completion)**
1. Look at the first point where Pen Down starts drawing: (0, 100). The starter currently ends at (-100, 0).
2. To close any polygon plotted with Go To, the final Go To block must match the first drawn vertex.
3. Click "+ Go To (x,y)" and set x = 0, y = 100 so the fourth side connects (-100, 0) back to (0, 100).

**Debug tip:** Step through your Go To blocks and check the Pos (x, y) readout: to close a polygon plotted by coordinates, the last point visited must match the first vertex where Pen Down started.

**Worked example - Lift → Move → Draw: A Horizontal Line Above the Origin**
- 1. Lift: Pen Up (stops drawing while moving).
- 2. Move: Go To (-50, 40) (jumps cleanly to the left endpoint).
- 3. Draw: Pen Down, then Go To (50, 40) (draws a clean 100-unit horizontal segment).

Takeaway: Always lift the pen before jumping to a new starting coordinate, then put Pen Down before drawing.

**Independent challenge:** Draw two nested diamonds centered at (0, 0) using coordinates (±100, 0)/(0, ±100) and (±50, 0)/(0, ±50) in contrasting colours without any connecting line between them.

**Explain prompt (Explain & Reflect (Not Graded — Discuss with Your Teacher)):** Why use Pen Up before the first Go To? Why do the 4 corners lie ON the axes instead of inside a quadrant, while each slanted side’s interior lies inside a single quadrant?

**Master extension:** Add horizontal and vertical axis diagonals inside the diamond using Pen Up, Go To, and Pen Down.

**Conceptual check (graded, max 2 attempts then explanation)**
Q: Where do a point like (0, 80) and the slanted segment from (0, 80) to (80, 0) sit on the grid?
    0) Both the point (0, 80) and the entire slanted segment sit strictly inside Quadrant I away from both axes.
    1) The point sits on the horizontal x-axis, and the slanted segment crosses all four quadrants before stopping.
  * 2) The point sits on the positive y-axis, and the segment interior lies in Quadrant I.
    3) Both the point and the slanted segment lie completely along the horizontal x-axis where y equals zero.
Explanation: Points with x = 0 or y = 0 lie ON the axes. A slanted segment joining two adjacent axis points has its interior inside one quadrant.
Assesses objectives: [0]

**Transfer challenge - Three-Quadrant Coordinate Right Triangle (Q2–Q4)**
Close a right triangle whose vertices sit in Quadrants II (-80, 40), III (-80, -60), and IV (40, -60) without entering Quadrant I, using Lift → Move → Draw and no Hint 3.
Goal: `{"minSegments":3,"maxSegments":3,"requireClosedShape":true,"minBoundingWidth":115,"maxBoundingWidth":125,"minBoundingHeight":95,"maxBoundingHeight":105,"targetPoints":[{"x":-80,"y":-60},{"x":40,"y":-60},{"x":-80,"y":40}]}`
Transfer starter:
- setColor (color=#7C3AED)
- setWidth (width=3)
- penUp
- goto (x=-80, y=-60)
- penDown
- goto (x=40, y=-60)
- goto (x=-80, y=40)

**Objective assessment map:** [{"objectiveIndex":0,"objectiveText":"Distinguish the 4 vertices lying ON the x- and y-axes ((0, 100), (100, 0), (0, -100), (-100, 0)) from the 4 slanted sides whose interiors lie one in each quadrant (I–IV), so the full diamond spans all four quadrants.","evidenceLayers":["construction","conceptual","transfer","formative-reflection"]},{"objectiveIndex":1,"objectiveText":"Combine Pen Up, Go To (x, y), and Pen Down (\"Lift → Move → Draw\") to start a shape away from the origin.","evidenceLayers":["construction","transfer","formative-reflection"]}]
**Disclosure policy:** {"exactAnswerPaths":["progressiveHints[2]"],"nonDisclosingControls":["experimentHint","debugTip","workedExample","conceptualCheck"],"resetClearsDisclosureForSameProject":false,"independentTransferPath":"transferChallenge (structurally distinct problem; Hints, Debug Tip & Worked Example hidden)"}
**Curriculum alignment:** {"status":"pending-verification","framework":"NaCCA JHS Computing (Basic 7–9) & JHS Mathematics","topicArea":"Four-quadrant Cartesian coordinates and absolute positioning commands","note":"Pending verification against official NaCCA syllabus documents; no indicator codes claimed."}

**Main starter**
- setColor (color=#0284C7)
- setWidth (width=3)
- penUp
- goto (x=0, y=100)
- penDown
- goto (x=100, y=0)
- goto (x=0, y=-100)
- goto (x=-100, y=0)
**Main solution**
- setColor (color=#0284C7)
- setWidth (width=3)
- penUp
- goto (x=0, y=100)
- penDown
- goto (x=100, y=0)
- goto (x=0, y=-100)
- goto (x=-100, y=0)
- goto (x=0, y=100)
**Main goal:** `{"minSegments":4,"maxSegments":4,"requireClosedShape":true,"requireEqualSides":true,"requireEqualTurns":true,"targetPoints":[{"x":0,"y":100},{"x":100,"y":0},{"x":0,"y":-100},{"x":-100,"y":0}]}`

## art-jhs-kente-band - Woven Geometric Tile Band (JHS (Basic 7–9))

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

**Progressive hints (Hint 3 sets Assisted Completion)**
1. Check the spacing pattern: Tile 1 starts at -120; Tile 2 starts at -120 + 80 = -40. Add +80 again for Tile 3.
2. Check the right edge arithmetic: if Tile 3 starts at x = 40 and has width 70, its right edge lands at 40 + 70 = +110.
3. In Tile 3’s blocks, change Go To (0, -35) to Go To (40, -35) and change its Set Colour from Emerald to Crimson (#DC2626).

**Debug tip:** Each square tile draws 4 lines. Check that your band draws 12 lines in 3 distinct colours and that each new tile shifts right by tile width + gap without overlapping.

**Worked example - Two Spaced 50-Unit Tiles**
- Tile 1 starts at x = -60 and ends at -60 + 50 = -10.
- Add a 10-unit gap: Tile 2 starts at -10 + 10 = 0 (stride = 50 + 10 = +60).
- Tile 2 ends at 0 + 50 = +50, so the full 2-tile band spans -60 to +50 (width 110).

Takeaway: Stride = tile width + gap. Total band right edge = last tile start + tile width.

**Independent challenge:** Build a 4-tile horizontal band in Free Draw using 50-unit tiles with 15-unit gaps and a repeating 2-colour pattern.

**Explain prompt (Explain & Reflect (Not Graded — Discuss with Your Teacher)):** How does shifting the starting x-coordinate by +80 leave a 10-unit gap between 70-unit tiles, and why does the band end at +110 rather than +120?

**Master extension:** Add a matching diagonal stripe across each of the three tiles using Pen Up, Go To, and Pen Down.

**Conceptual check (graded, max 2 attempts then explanation)**
Q: If three 50-unit square tiles sit in a row with a 15-unit gap between tiles, why is the total band width 180 rather than 195?
    0) Because starting at a negative x-coordinate automatically shortens the first tile width by 15 units.
    1) Because Pen Up shrinks each square tile by one full gap width whenever the turtle jumps horizontally.
    2) Because three square tiles placed in a horizontal row always include three interior gaps between them.
  * 3) Because three tiles have only two gaps between them (3×50 + 2×15 = 180).
Explanation: Three tiles have only two interior gaps between them: total width = 3 × 50 + 2 × 15 = 180, with no trailing gap counted after the final tile.
Assesses objectives: [0]

**Transfer challenge - Two-Tile Spaced Band (60-Unit Tiles, 20-Unit Gap)**
Shift the second 60-unit square tile cleanly along y = -30 to leave an exact 20-unit gap between the two tiles in 2 distinct colours, without Hint 3.
Goal: `{"minSegments":8,"maxSegments":8,"requireRepeat":true,"minDistinctColors":2,"requireAllTilesClosedPolygons":{"tileCount":2,"sidesPerTile":4,"equalSides":true,"equalTurns":true,"uniformTileSize":true,"minGapPx":17,"maxGapPx":23,"requireHorizontalAlignment":true},"minBoundingWidth":136,"maxBoundingWidth":144,"minBoundingHeight":56,"maxBoundingHeight":64,"targetPoints":[{"x":-80,"y":-30},{"x":0,"y":-30}]}`
Transfer starter:
- setWidth (width=4)
- penUp
- goto (x=-80, y=-30)
- penDown
- setColor (color=#4F46E5)
- repeat (times=4)
  - forward (steps=60)
  - turnLeft (degrees=90)
- penUp
- goto (x=-40, y=-30)
- penDown
- setColor (color=#D97706)
- repeat (times=4)
  - forward (steps=60)
  - turnLeft (degrees=90)

**Objective assessment map:** [{"objectiveIndex":0,"objectiveText":"Calculate uniform horizontal spacing using tile width plus gap (70 + 10 = +80 stride).","evidenceLayers":["construction","conceptual","transfer","formative-reflection"]},{"objectiveIndex":1,"objectiveText":"Combine Pen Up / Go To / Pen Down with Repeat loops to translate identical geometric tiles.","evidenceLayers":["construction","transfer","formative-reflection"]}]
**Disclosure policy:** {"exactAnswerPaths":["progressiveHints[2]"],"nonDisclosingControls":["experimentHint","debugTip","workedExample","conceptualCheck"],"resetClearsDisclosureForSameProject":false,"independentTransferPath":"transferChallenge (structurally distinct problem; Hints, Debug Tip & Worked Example hidden)"}
**Curriculum alignment:** {"status":"pending-verification","framework":"NaCCA JHS Computing (Basic 7–9) & JHS Mathematics","topicArea":"Horizontal translation on the coordinate plane, modular repetition, and signed arithmetic","note":"Pending verification against official NaCCA syllabus documents; no indicator codes claimed."}

**Main starter**
- setWidth (width=4)
- penUp
- goto (x=-120, y=-35)
- penDown
- setColor (color=#D97706)
- repeat (times=4)
  - forward (steps=70)
  - turnLeft (degrees=90)
- penUp
- goto (x=-40, y=-35)
- penDown
- setColor (color=#16A34A)
- repeat (times=4)
  - forward (steps=70)
  - turnLeft (degrees=90)
- penUp
- goto (x=0, y=-35)
- penDown
- setColor (color=#16A34A)
- repeat (times=4)
  - forward (steps=70)
  - turnLeft (degrees=90)
**Main solution**
- setWidth (width=4)
- penUp
- goto (x=-120, y=-35)
- penDown
- setColor (color=#D97706)
- repeat (times=4)
  - forward (steps=70)
  - turnLeft (degrees=90)
- penUp
- goto (x=-40, y=-35)
- penDown
- setColor (color=#16A34A)
- repeat (times=4)
  - forward (steps=70)
  - turnLeft (degrees=90)
- penUp
- goto (x=40, y=-35)
- penDown
- setColor (color=#DC2626)
- repeat (times=4)
  - forward (steps=70)
  - turnLeft (degrees=90)
**Main goal:** `{"minSegments":12,"maxSegments":12,"requireRepeat":true,"minDistinctColors":3,"requireAllTilesClosedPolygons":{"tileCount":3,"sidesPerTile":4,"equalSides":true,"equalTurns":true,"uniformTileSize":true,"minGapPx":7,"maxGapPx":13,"requireHorizontalAlignment":true},"minBoundingWidth":226,"maxBoundingWidth":234,"minBoundingHeight":66,"maxBoundingHeight":74,"targetPoints":[{"x":-120,"y":-35},{"x":-40,"y":-35},{"x":40,"y":-35}]}`

## art-advanced-rosette-mandala - Nested-Loop Geometric Rosette (Advanced (SHS / 0478 & 9618))

**Concept focus:** Nested repetition, rotational completion (360° ÷ k), and decomposition

**Learning objectives**
- Decompose a complex rosette into an inner polygon loop and an outer rotation loop.
- Distinguish positional closure (each inner square already returns to (0, 0)) from full 360° heading and rotational completion (outer repeats × outer turn = 360°).

**Prerequisites**
- Mastery of single Repeat loops and regular polygons (360° ÷ n).
- Completed Regular Hexagon Tile and Woven Geometric Tile Band.

**Understand:** Each inner square loop already returns to (0, 0) (position closed) and turns 4 × 90° = 360° (heading restored). The outer loop then turns 30° before the next square, so 12 repeats (12 × 30° = 360°) finish a full turn around the center.

**Prediction question:** The starter runs the outer loop 6 times with a 30° turn (180° total, 24 lines). Each square already ends back at (0, 0). How many outer repeats of 30° finish a full 360° turn?

**Experiment hint:** Run the starter and observe the half-rosette. Use the rule outer repeats × outer turn = 360° to adjust the outer Repeat count.

**Progressive hints (Hint 3 sets Assisted Completion)**
1. Each outer iteration rotates the square by 30°. Currently 6 × 30° = 180°, covering only half the circle.
2. Solve k × 30° = 360° to find the required outer loop count k.
3. Change the outer Repeat count from 6 to 12 so all 12 rotated squares (48 segments) complete the 360° rosette.

**Debug tip:** Keep the inner square intact (Repeat 4, 90°) and verify outer repeats × 30° = 360°.

**Worked example - 4-Fold Rotated Triangle Rosette**
- Inner loop: Repeat 3 { Forward 60; Turn Left 120° } draws one closed triangle.
- Outer rotation: Turn Left 90° rotates the starting heading by a quarter turn.
- Outer loop: Repeat 4 runs the inner triangle 4 times (4 × 90° = 360°, 4 × 3 = 12 total lines).

Takeaway: Nested loops separate "what shape to draw" (inner) from "how many rotated copies" (outer).

**Independent challenge:** Design an original 10-fold rosette in Free Draw using a regular pentagon (Repeat 5, 72°) as the inner shape and compute the exact outer turn angle.

**Explain prompt (Explain & Reflect (Not Graded — Discuss with Your Teacher)):** If you change the outer Repeat count to 6, what outer turn angle keeps full 360° symmetry, and how many total lines will be drawn?

**Master extension:** Inspect the generated Python code to see how nested indentation corresponds to the outer and inner Repeat blocks, then test an 18-fold rosette with 20° turns.

**Conceptual check (graded, max 2 attempts then explanation)**
Q: After 5 outer repeats of a 40° turn around closed inner squares, the turtle is back at (0, 0). Why is the rosette incomplete?
    0) Because the inner square loops drifted away from the origin and failed to close their fourth edges.
  * 1) Because positional closure happened, but 5×40° = 200° is short of 360°.
    2) Because 40° cannot divide 360° evenly into a whole number of outer rosette repetitions.
    3) Because nested Repeat loops in turtle graphics are capped at 180° of total outer rotation.
Explanation: Each inner square returns to (0, 0) (positional closure), but full rotational symmetry requires the outer turns to total 360°.
Assesses objectives: [1]

**Transfer challenge - 10-Fold Square Rosette (36° Outer Turn)**
Complete a 10-fold square rosette (outer turn 36°) so the rotated squares wrap all the way around 360°, without Hint 3.
Goal: `{"minSegments":40,"maxSegments":40,"requireRepeat":true,"requireRosettePattern":true,"requireRosettePetals":{"petalCount":10,"sidesPerPetal":4,"outerTurnDegrees":36,"innerEqualSides":true,"innerEqualTurns":true},"minDistinctVertices":20,"minBoundingWidth":120,"minBoundingHeight":120}`
Transfer starter:
- setColor (color=#0284C7)
- setWidth (width=2)
- repeat (times=5)
  - repeat (times=4)
    - forward (steps=65)
    - turnLeft (degrees=90)
  - turnLeft (degrees=36)

**Objective assessment map:** [{"objectiveIndex":0,"objectiveText":"Decompose a complex rosette into an inner polygon loop and an outer rotation loop.","evidenceLayers":["construction","transfer","formative-reflection"]},{"objectiveIndex":1,"objectiveText":"Distinguish positional closure (each inner square already returns to (0, 0)) from full 360° heading and rotational completion (outer repeats × outer turn = 360°).","evidenceLayers":["construction","conceptual","transfer","formative-reflection"]}]
**Disclosure policy:** {"exactAnswerPaths":["progressiveHints[2]"],"nonDisclosingControls":["experimentHint","debugTip","workedExample","conceptualCheck"],"resetClearsDisclosureForSameProject":false,"independentTransferPath":"transferChallenge (structurally distinct problem; Hints, Debug Tip & Worked Example hidden)"}
**Curriculum alignment:** {"status":"pending-verification","framework":"NaCCA SHS Computing; Cambridge 0478 IGCSE; Cambridge 9618 AS & A Level","topicArea":"Nested iteration, rotational symmetry, and loop-count complexity (outer × inner)","note":"Pending verification against official NaCCA and Cambridge syllabus documents; no indicator codes claimed."}

**Main starter**
- setColor (color=#7C3AED)
- setWidth (width=2)
- repeat (times=6)
  - repeat (times=4)
    - forward (steps=75)
    - turnLeft (degrees=90)
  - turnLeft (degrees=30)
**Main solution**
- setColor (color=#7C3AED)
- setWidth (width=2)
- repeat (times=12)
  - repeat (times=4)
    - forward (steps=75)
    - turnLeft (degrees=90)
  - turnLeft (degrees=30)
**Main goal:** `{"minSegments":48,"maxSegments":48,"requireRepeat":true,"requireRosettePattern":true,"requireRosettePetals":{"petalCount":12,"sidesPerPetal":4,"outerTurnDegrees":30,"innerEqualSides":true,"innerEqualTurns":true},"minDistinctVertices":24,"minBoundingWidth":140,"minBoundingHeight":140}`

## art-advanced-star-polygon - Five-Pointed Star Polygon (Advanced (SHS / 0478 & 9618))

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

**Progressive hints (Hint 3 sets Assisted Completion)**
1. Notice the challenge check says a pentagon only turns 360° and its edges do not cross.
2. Divide 2 full rotations (720°) by 5 points to find the exterior turning angle of a 5-pointed star.
3. Change Turn Right 72° inside the Repeat 5 block to Turn Right 144° (5 × 144° = 720°).

**Debug tip:** Turn Right records a negative signed Net Turn (starter shows −360°). Verify the Net Turn readout reaches −720° (magnitude 720°, two full clockwise turns) and that all 5 edges cross cleanly.

**Worked example - Eight-Pointed Star Polygon ({8/3})**
- Choose k = 3 full rotations (3 × 360° = 1080°), because 3 and 8 share no common factor.
- Compute turn angle: 1080° ÷ 8 = 135°.
- Repeat 8 { Forward 110; Turn Right 135° } traces an 8-pointed star in one continuous path.

Takeaway: When gcd(n, k) = 1 (with 1 < k < n/2), turning (k × 360°) ÷ n visits all n distinct vertices in one continuous {n/k} star. When gcd(n, k) = d > 1, the path closes after n ÷ d vertices and repeats those same vertices d times.

**Independent challenge:** In Free Draw, draw a crimson 5-pointed star inside a sky-blue regular pentagon, or test an 11-pointed star using k = 3 vs k = 4.

**Explain prompt (Explain & Reflect (Not Graded — Discuss with Your Teacher)):** For a 7-pointed star, 2 full turns give 720° ÷ 7 ≈ 102.9° ({7/2}) and 3 full turns give 1080° ÷ 7 ≈ 154.3° ({7/3}). Why are there two distinct 7-pointed stars?

**Master extension:** Test gcd(n, k) > 1 with n = 6, k = 2 (turn = 120°): since gcd(6, 2) = 2, the turtle visits only 6 ÷ 2 = 3 distinct vertices and retraces the same triangle twice (repeated vertices) instead of drawing a 6-pointed star. To draw a compound {6/2} hexagram, lift the pen and draw 2 rotated triangles.

**Conceptual check (graded, max 2 attempts then explanation)**
Q: Why does Repeat 6 with a 120° turn (n = 6, k = 2) fail to trace a single 6-pointed star, unlike {7/2}?
    0) Because 120° is too small an exterior turn angle for any polygon edge to cross another drawn edge.
    1) Because Turn Right clockwise rotations cannot generate self-intersecting star polygons on a grid.
  * 2) Because gcd(6, 2) = 2 closes after 3 vertices and retraces them twice.
    3) Because even-sided star polygons can never return to the starting vertex after a single loop.
Explanation: When gcd(n, k) = d > 1, the loop closes early after n ÷ d vertices and retraces them d times. Coprime pairs gcd(n, k) = 1 visit all n distinct vertices.
Assesses objectives: [1]

**Transfer challenge - Nine-Pointed Star Polygon ({9/2})**
Turn the starter nonagon into a continuous 9-pointed {9/2} star polygon (2 full rotations across 9 equal edges), without Hint 3.
Goal: `{"minSegments":9,"maxSegments":9,"recommendedRepeat":true,"requireClosedShape":true,"expectedNetTurnDegrees":720,"requireEqualSides":true,"requireEqualTurns":true,"requireStarCrossing":true,"minBoundingWidth":120}`
Transfer starter:
- setColor (color=#4F46E5)
- setWidth (width=3)
- penUp
- goto (x=-55, y=35)
- penDown
- repeat (times=9)
  - forward (steps=100)
  - turnRight (degrees=40)

**Objective assessment map:** [{"objectiveIndex":0,"objectiveText":"Generalise the polygon turning theorem to star polygons: turn = (k × 360°) ÷ n.","evidenceLayers":["construction","transfer","formative-reflection"]},{"objectiveIndex":1,"objectiveText":"Explain why gcd(n, k) = 1 visits all n distinct vertices in one continuous star, whereas gcd(n, k) = d > 1 closes early after n ÷ d vertices and retraces repeated vertices d times.","evidenceLayers":["construction","conceptual","transfer","formative-reflection"]}]
**Disclosure policy:** {"exactAnswerPaths":["progressiveHints[2]"],"nonDisclosingControls":["experimentHint","debugTip","workedExample","conceptualCheck"],"resetClearsDisclosureForSameProject":false,"independentTransferPath":"transferChallenge (structurally distinct problem; Hints, Debug Tip & Worked Example hidden)"}
**Curriculum alignment:** {"status":"pending-verification","framework":"NaCCA SHS Mathematics / Computing; Cambridge 0478 IGCSE; Cambridge 9618 AS & A Level","topicArea":"Generalised turning angles (k × 360° ÷ n), coprime ratios gcd(n, k) = 1, and iterative geometry","note":"Pending verification against official NaCCA and Cambridge syllabus documents; no indicator codes claimed."}

**Main starter**
- setColor (color=#E11D48)
- setWidth (width=3)
- penUp
- goto (x=-75, y=20)
- penDown
- repeat (times=5)
  - forward (steps=150)
  - turnRight (degrees=72)
**Main solution**
- setColor (color=#E11D48)
- setWidth (width=3)
- penUp
- goto (x=-75, y=20)
- penDown
- repeat (times=5)
  - forward (steps=150)
  - turnRight (degrees=144)
**Main goal:** `{"minSegments":5,"maxSegments":5,"recommendedRepeat":true,"requireClosedShape":true,"expectedNetTurnDegrees":720,"requireEqualSides":true,"requireEqualTurns":true,"requireStarCrossing":true,"minBoundingWidth":140}`

## art-advanced-adinkra-sunburst - Golden Sunburst Rosette (Advanced (SHS / 0478 & 9618))

**Concept focus:** Nested equilateral-triangle loops, 12-fold rotational completion (30°), and trace prediction

**Learning objectives**
- Compose an equilateral triangle loop (Repeat 3, 120°) inside a 12-fold outer rotation loop (30°).
- Distinguish positional closure at (0, 0) (achieved after every single triangle) from full 360° heading and rotational completion (12 × 30° = 360°, 36 total segments).

**Prerequisites**
- Completed Nested-Loop Geometric Rosette.
- Equilateral triangle exterior angle (120°) and 360° rotational symmetry.

**Understand:** Each inner triangle (Repeat 3, 120°) already ends back at (0, 0) and completes a 360° turn. The outer loop turns 30° after each triangle, so 12 repeats (12 × 30° = 360°) finish a full turn with 36 lines.

**Prediction question:** The starter runs 6 outer repeats of 30° (180°, 18 lines). Each triangle already closes at (0, 0). How many outer repeats finish a full 360° turn, and how many lines draw?

**Experiment hint:** Run the starter and inspect the half-sunburst. Adjust the outer Repeat count so the triangles wrap all the way around 360°.

**Progressive hints (Hint 3 sets Assisted Completion)**
1. With 6 outer repeats of 30°, the triangles cover only 180° (half the circle) and draw 6 × 3 = 18 lines.
2. Compute 360° ÷ 30° to find the full outer repeat count, and multiply by 3 sides per triangle to check total lines.
3. Change the outer Repeat count from 6 to 12 so 12 × 30° = 360° and 12 × 3 = 36 lines complete the rosette.

**Debug tip:** Keep the inner loop at Repeat 3 with 120° turns. Make sure the outer loop reaches 360° at 30° per turn.

**Worked example - 6-Fold Rotated Square Burst**
- Inner loop: Repeat 4 { Forward 60; Turn Left 90° } draws one square.
- Outer step: Turn Left 60° rotates each copy by one-sixth of a full circle.
- Outer loop: Repeat 6 completes 6 × 60° = 360° with 6 × 4 = 24 segments.

Takeaway: Any inner closed polygon can be turned into a k-fold rosette by rotating 360° ÷ k after each copy.

**Independent challenge:** Design a two-layer sunburst in Free Draw: draw a 12-fold amber triangle burst (size 95), then overlay a 6-fold emerald triangle burst (size 60) rotated by 15°.

**Explain prompt (Explain & Reflect (Not Graded — Discuss with Your Teacher)):** Why do 12 triangles turned by 30° form a balanced 12-point ring around the center, and how many lines do they draw?

**Master extension:** Swap the inner triangle for a pentagon (Repeat 5, 72°). Predict the new total line count before you click Run.

**Conceptual check (graded, max 2 attempts then explanation)**
Q: An outer loop repeats 8 times around an inner 5-sided pentagon loop. How many total segments are drawn?
  * 0) 40 segments, because nested loop counts multiply (8 × 5 = 40).
    1) 13 segments, because nested loop counts add together (8 + 5 = 13).
    2) 25 segments, because only the inner pentagon loop draws segments.
    3) 64 segments, because the outer loop squares its own repeat count.
Explanation: Nested loop iterations multiply: running a 5-sided inner loop 8 times draws 8 × 5 = 40 segments in total.
Assesses objectives: [0]

**Transfer challenge - 9-Fold Triangle Sunburst (40° Outer Turn)**
Compose a 9-fold equilateral-triangle sunburst (outer turn 40°) so the rotated triangles wrap cleanly around 360°, without Hint 3.
Goal: `{"minSegments":27,"maxSegments":27,"requireRepeat":true,"requireRosettePattern":true,"requireRosettePetals":{"petalCount":9,"sidesPerPetal":3,"outerTurnDegrees":40,"innerEqualSides":true,"innerEqualTurns":true},"minDistinctVertices":10,"minBoundingWidth":120,"minBoundingHeight":120}`
Transfer starter:
- setColor (color=#16A34A)
- setWidth (width=2)
- repeat (times=4)
  - repeat (times=3)
    - forward (steps=80)
    - turnLeft (degrees=120)
  - turnLeft (degrees=40)

**Objective assessment map:** [{"objectiveIndex":0,"objectiveText":"Compose an equilateral triangle loop (Repeat 3, 120°) inside a 12-fold outer rotation loop (30°).","evidenceLayers":["construction","conceptual","transfer","formative-reflection"]},{"objectiveIndex":1,"objectiveText":"Distinguish positional closure at (0, 0) (achieved after every single triangle) from full 360° heading and rotational completion (12 × 30° = 360°, 36 total segments).","evidenceLayers":["construction","transfer","formative-reflection"]}]
**Disclosure policy:** {"exactAnswerPaths":["progressiveHints[2]"],"nonDisclosingControls":["experimentHint","debugTip","workedExample","conceptualCheck"],"resetClearsDisclosureForSameProject":false,"independentTransferPath":"transferChallenge (structurally distinct problem; Hints, Debug Tip & Worked Example hidden)"}
**Curriculum alignment:** {"status":"pending-verification","framework":"NaCCA SHS Computing; Cambridge 0478 IGCSE; Cambridge 9618 AS & A Level","topicArea":"Nested iteration, rotational composition, and quantitative trace prediction","note":"Pending verification against official NaCCA and Cambridge syllabus documents; no indicator codes claimed."}

**Main starter**
- setColor (color=#D97706)
- setWidth (width=2)
- repeat (times=6)
  - repeat (times=3)
    - forward (steps=95)
    - turnLeft (degrees=120)
  - turnLeft (degrees=30)
**Main solution**
- setColor (color=#D97706)
- setWidth (width=2)
- repeat (times=12)
  - repeat (times=3)
    - forward (steps=95)
    - turnLeft (degrees=120)
  - turnLeft (degrees=30)
**Main goal:** `{"minSegments":36,"maxSegments":36,"requireRepeat":true,"requireRosettePattern":true,"requireRosettePetals":{"petalCount":12,"sidesPerPetal":3,"outerTurnDegrees":30,"innerEqualSides":true,"innerEqualTurns":true},"minDistinctVertices":13,"minBoundingWidth":150,"minBoundingHeight":150}`

## Free Draw templates (3)

### blank - Blank Canvas
Start from origin (0, 0) with a completely blank canvas and invent your own pattern.


### kente-motif - Rotated Square Rosette
Original geometric rosette of eight rotated squares (45° steps) ready to customize and recolour.
- setWidth (width=3)
- setColor (color=#D97706)
- repeat (times=8)
  - repeat (times=4)
    - forward (steps=65)
    - turnLeft (degrees=90)
  - turnLeft (degrees=45)

### adinkra-star - Eight-Pointed Geometric Star
Original {8/3} star polygon (8 turns of 135° = 1080°) you can recolour and rescale.
- setColor (color=#16A34A)
- setWidth (width=3)
- repeat (times=8)
  - forward (steps=110)
  - turnLeft (degrees=135)
