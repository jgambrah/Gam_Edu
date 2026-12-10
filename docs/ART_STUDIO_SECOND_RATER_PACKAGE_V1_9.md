# GAM EDU — Art Studio Phase A Second-Rater Educational Package (`art-studio-phase-a/1.9`)

- **Schema Version:** `art-studio-phase-a/1.9`
- **Raw JSON Export:** `docs/art-studio-phase-a-package.json`
- **JSON SHA-256 (LF UTF-8):** `baf1d195f069b084445c93835d7e7069444b1d144cbc722c7ab507ca82781c85`
- **Guided Projects:** 9 | **Free Draw Templates:** 3

## Assessment Model

- **Layer A (Construction):** Guided Practice Completed vs Assisted Completion (deterministic gradeArtProgram with ±0.5 px dimensional/side-length precision; guided build alone NEVER awards Independent Mastery)
- **Layer B (Conceptual + Reassessment):** Concept Understood vs Reassessment Passed vs Assisted Review (per-project session-persisted deterministic conceptualCheck MCQ, max 2 tries; immediate disclosure tracking on 2nd miss survives project switching; fresh equivalent reassessmentCheck bounded to 2 tries)
- **Layer C (Independent Transfer):** Independent Transfer (fresh unfamiliar transferChallenge with Hints, Debug Tip & Worked Example hidden)
- **Formative Reflection:** explainPrompt explicitly labelled non-auto-scored formative reflection

## Guided Projects (9)

### P1: Square Garden Path (`art-primary-square-garden`)

- **Tier / Level:** PRIMARY (Primary (Basic 4–6)) | **Concept Focus:** Steps in order, 90° turns, and Repeat loops
- **Curriculum Alignment:** Sequencing, repetition loops, and properties of squares (90° right angles) (NaCCA Primary Computing (Basic 4–6) & Primary Mathematics, status: `pending-verification`) — Pending verification against official NaCCA syllabus documents; no indicator codes claimed.
- **1. Understand:** A square has 4 equal sides and 4 square corners. The 4th side brings the turtle back to the start spot (closes the shape). The 4th 90° turn finishes the full 360° turn so the turtle faces the same way again.
- **2. Predict:** The starter repeats 3 times. Before you click Run, how many sides will it draw, and will the fence close?
- **3. Modify & Observe:** Run the starter first and count the sides on the grid. Then test a larger Repeat count so the last side meets the start.
- **Debug Tip:** If one side is missing, check your Repeat count and make sure every corner turn is 90°.
- **Prerequisites:** Know what a square looks like (4 equal sides and 4 square corners). | Know that a full turn all the way around is 360°.
- **Learning Objectives & Evidence Layers:**
  - Obj 0: Use a Repeat loop to draw 4 equal sides without writing the same blocks 4 times. — `[construction, transfer, formative-reflection]`
  - Obj 1: Explain how the 4th side brings the turtle back to the start spot (closes the shape) while the 4th 90° turn makes it face the same way again (360° full turn). — `[construction, conceptual, transfer, formative-reflection]`
- **Worked Example (Distinct from Challenge):** **Two-Side Corner (L-Shape)** — See how Repeat 2 draws two sides and stops halfway around a square:
  1. Repeat 2 times: Forward 60, Turn Left 90°.
  2. Round 1 draws the bottom edge and faces up (90°).
  3. Round 2 draws the right edge and faces left (180°).
  - *Key Takeaway:* Each repeat adds 1 side and 90° of turning. The 4th side brings the turtle back to the start spot, and the 4th 90° turn makes it face the same way again (360°).
- **Progressive Hints:**
  - Hint 1 *(Non-disclosing)*: Look at the gap in the fence after you click Run. Count how many sides are drawn and how many are missing.
  - Hint 2 *(Non-disclosing)*: Open the Repeat block and check its repeat number. Each repeat draws 1 side and makes 1 corner turn.
  - Hint 3 *(Exact-answer disclosure — marks Assisted Completion)*: Change the Repeat count from 3 to 4 so the turtle draws all 4 sides and turns 360° in total.
- **Primary Conceptual Check** (Assesses Obj `[1]`, Correct: Option 3):
  - *Q:* When a turtle finishes the last side of a closed shape, what does the final corner turn do?
  - 1. It draws one extra overlapping line along the bottom edge of the shape. *(71 chars)*
  - 2. It moves the turtle back to the start spot at (0, 0) again. *(59 chars)*
  - 3. It finishes the 360° turn to face the start way. **[CORRECT]** *(48 chars)*
  - 4. It resets the pen colour and width back to the starter defaults. *(64 chars)*
  - *Explanation:* The last side brings the turtle back to the start spot, and the final corner turn finishes the full 360° turn so the turtle faces its starting direction.
- **Fresh Equivalent Reassessment Check** (Assesses Obj `[1]`, Correct: Option 1):
  - *Q:* A turtle draws 3 sides of a square and turns 90° three times. What still needs to happen to finish the square and face the start way?
  - 1. Draw 1 more side and turn 90° once more. **[CORRECT]** *(40 chars)*
  - 2. Draw 2 more sides and turn 180° at the final corner to reverse. *(63 chars)*
  - 3. Lift the pen and jump straight back to (0, 0) without turning. *(62 chars)*
  - 4. Change Repeat from 3 to 5. *(26 chars)*
  - *Explanation:* The 4th side closes the gap back to the start spot, and the 4th 90° turn completes the full 360° rotation.
- **Independent Transfer Challenge:** **Garden Rectangle (120 × 60)** (Assesses Obj `[0, 1]`)
  - *Prompt:* Use a Repeat loop to finish a closed rectangle with long sides of 120 and short sides of 60, without using Hint 3.
  - *Goal Spec:* `{"minSegments":4,"maxSegments":4,"requireRepeat":true,"requireClosedShape":true,"expectedNetTurnDegrees":360,"requireEqualTurns":true,"minDistinctSideLengths":2,"expectedBoundingDims":{"major":120,"minor":60,"tolerancePx":0.5}}`
- **Main Goal Spec:** `{"minSegments":4,"maxSegments":4,"requireRepeat":true,"requireClosedShape":true,"expectedNetTurnDegrees":360,"requireEqualSides":true,"requireEqualTurns":true,"minBoundingWidth":90,"minBoundingHeight":90}`
- **Explain & Reflect (Non-Auto-Scored):** Suppose you want to draw two squares side by side without lifting the pen. What goes wrong if you skip the 4th 90° turn before starting the second square?
- **Independent Creative Challenge:** Switch to Free Draw and build a giant square garden with side length 140 in your favourite colour, then add a smaller square path inside it.
- **Master Extension:** Make the garden bigger with side length 120, pick Emerald green, and test whether turning right 90° also draws a closed square.

### P2: Two-Colour Triangle Pennant (`art-primary-colourful-triangle`)

- **Tier / Level:** PRIMARY (Primary (Basic 4–6)) | **Concept Focus:** 120° corner turns, Pen Down, and two pen colours
- **Curriculum Alignment:** Angles on a straight line (180°), full turns (360°), and properties of triangles (NaCCA Primary Computing (Basic 4–6) & Primary Mathematics, status: `pending-verification`) — Pending verification against official NaCCA syllabus documents; no indicator codes claimed.
- **1. Understand:** A triangle with 3 equal sides has 3 sharp corners. To close in 3 turns, the turtle turns 120° each time because 3 × 120° = 360°.
- **2. Predict:** The starter turns 60° at each corner and uses only red. Before you click Run, what shape do you think it will draw?
- **3. Modify & Observe:** Run the starter and notice why the sides open too wide. Test a bigger turn angle so the 3 sides meet, and swap one colour block so 2 colours show.
- **Debug Tip:** If the 3 sides look like half a regular hexagon instead of a closed triangle, each corner turn is too small. Watch the Net Turn readout and check how much turning is still missing from 360°.
- **Prerequisites:** Completed Square Garden Path (Forward, Turn Left, Set Colour). | Know that a straight line is 180° and a full turn is 360°.
- **Learning Objectives & Evidence Layers:**
  - Obj 0: Distinguish the 60° inside corner of a triangle from the 120° outside turn the turtle must make. — `[construction, conceptual, transfer, formative-reflection]`
  - Obj 1: Use Pen Down and Set Colour to draw a closed 3-sided shape with 2 colours. — `[construction, transfer, formative-reflection]`
- **Worked Example (Distinct from Challenge):** **Inside Corners vs Outside Turtle Turns (Square & Octagon)** — Compare inside corners and outside turtle turns on two different simple regular shapes:
  1. Square (4 sides): each inside corner is 90°, so the turtle turns 180° − 90° = 90° outside (4 × 90° = 360°).
  2. Regular octagon (8 sides): each inside corner is 135°, so the turtle turns 180° − 135° = 45° outside.
  3. Eight turns of 45° add up to 8 × 45° = 360°, closing the octagon cleanly.
  - *Key Takeaway:* For any simple convex polygon, the turtle turns the outside angle (180° minus the inside corner). Sharper inside corners need bigger turtle turns!
- **Progressive Hints:**
  - Hint 1 *(Non-disclosing)*: The starter only makes two 60° turns (120° total across 3 sides), leaving the shape open like half a regular hexagon. A closed triangle needs 360° across all 3 corners.
  - Hint 2 *(Non-disclosing)*: Divide 360° by 3 corners to find the turn angle. Also look at the second Set Colour block before the last side.
  - Hint 3 *(Exact-answer disclosure — marks Assisted Completion)*: Change both 60° turns to 120°, add a final 120° turn if you want the turtle to face right again, and change the second Set Colour block from red to amber.
- **Primary Conceptual Check** (Assesses Obj `[0]`, Correct: Option 2):
  - *Q:* On a simple convex shape, when an inside corner is sharper, what happens to the outside turn the turtle makes?
  - 1. The turtle makes a smaller outside turn. *(40 chars)*
  - 2. The turtle makes a bigger outside turn so both angles total 180°. **[CORRECT]** *(65 chars)*
  - 3. The turtle turns the exact same inside angle. *(45 chars)*
  - 4. The turn stays the same, since every shape turns 360° in total. *(63 chars)*
  - *Explanation:* At every corner of a simple convex polygon, inside angle plus outside turn equals a straight line (180°), so a sharper inside corner needs a bigger outside turn.
- **Fresh Equivalent Reassessment Check** (Assesses Obj `[0]`, Correct: Option 2):
  - *Q:* A simple regular shape has 108° inside corners. What outside turn angle must the turtle make at each corner?
  - 1. 108°, matching the inside corner angle directly. *(48 chars)*
  - 2. 72° (since 180° − 108° = 72°). **[CORRECT]** *(30 chars)*
  - 3. 36°, because 360° divided by 10 equals 36°. *(43 chars)*
  - 4. 90°, because regular shapes always turn 90°. *(44 chars)*
  - *Explanation:* For a simple convex polygon, inside angle + outside turn = 180°, so 180° − 108° = 72°.
- **Independent Transfer Challenge:** **Two-Colour Regular Pentagon (5 Equal Sides)** (Assesses Obj `[0, 1]`)
  - *Prompt:* Draw a closed 5-sided shape with equal sides of 75 in 2 colours by finding the equal corner turn that totals 360°, without Hint 3.
  - *Goal Spec:* `{"minSegments":5,"maxSegments":5,"minDistinctColors":2,"requireClosedShape":true,"expectedNetTurnDegrees":360,"requireEqualSides":true,"requireEqualTurns":true,"expectedSideLengthPx":{"target":75,"tolerancePx":0.5}}`
- **Main Goal Spec:** `{"minSegments":3,"maxSegments":3,"minDistinctColors":2,"requireClosedShape":true,"requireEqualSides":true,"requireEqualTurns":true,"minBoundingWidth":100}`
- **Explain & Reflect (Non-Auto-Scored):** A classmate tries to draw a 10-sided regular decagon whose inside corners are 144°. They type Turn Left 144° and the lines cross over. How would you help them find the right turn?
- **Independent Creative Challenge:** Draw a colourful flag banner made of 3 triangles in a row, each using a different pair of colours.
- **Master Extension:** Try drawing the same triangle using a Repeat 3 loop, or change the side length to 140 for a larger pennant.

### P3: Four-Way Cross Pattern (`art-primary-adinkra-cross`)

- **Tier / Level:** PRIMARY (Primary (Basic 4–6)) | **Concept Focus:** Four matching arms, Backward steps, and Repeat loops
- **Curriculum Alignment:** Quarter turns (90°), symmetry, and loop repetition (NaCCA Primary Computing (Basic 4–6) & Primary Mathematics, status: `pending-verification`) — Pending verification against official NaCCA syllabus documents; no indicator codes claimed.
- **Cultural / Design Note:** Original geometric cross pattern created for coding practice; not a historical Adinkra symbol and no specific cultural source is claimed.
- **1. Understand:** A 4-way cross has 4 equal arms pointing right, up, left, and down. Forward 80 then right away Backward 80 brings the turtle back to the center. The plain outline matches on 4 turns and 4 folds (rotational and reflection symmetry). With 2 amber arms beside 2 green arms, the colours match on only 1 diagonal fold and a full 360° turn.
- **2. Predict:** The starter draws 3 arms in amber and stops early. Before you click Run, which direction will be missing an arm?
- **3. Modify & Observe:** Run the starter and see which side is empty. Update the second colour and second Repeat block so all 4 arms show in 2 colours.
- **Debug Tip:** Count the lines on the canvas: each arm needs one step out and one matching step back, and 4 quarter-turns complete 360°.
- **Prerequisites:** Completed Square Garden Path and Two-Colour Triangle Pennant. | Know that 4 quarter-turns of 90° make a full 360° circle.
- **Learning Objectives & Evidence Layers:**
  - Obj 0: Use Forward and Backward steps of the same length so the turtle returns to the center. — `[construction, transfer, formative-reflection]`
  - Obj 1: Build a 4-arm cross with Repeat loops and 2 colours, and tell apart 4-way shape symmetry from 2-colour symmetry. — `[construction, conceptual, transfer, formative-reflection]`
- **Worked Example (Distinct from Challenge):** **Two-Arm Straight Bar** — See how Forward and Backward draw two opposite arms from the center (0, 0):
  1. Forward 60 draws the right arm to (60, 0).
  2. Backward 60 retraces back to the center (0, 0).
  3. Turn Left 180°, Forward 60, Backward 60 draws the left arm and returns to (0, 0).
  - *Key Takeaway:* Using Forward followed immediately by Backward with the same distance (with no turn in between) brings the turtle back to the center.
- **Progressive Hints:**
  - Hint 1 *(Non-disclosing)*: Count the arms on the canvas: the first loop draws 2 arms (right and up), and the second loop draws only 1 arm (left).
  - Hint 2 *(Non-disclosing)*: Look at the second Set Colour block and the second Repeat count. Both need an update to finish the 4th arm in a new colour.
  - Hint 3 *(Exact-answer disclosure — marks Assisted Completion)*: Change the second Set Colour block to Emerald green and change the second Repeat count from 1 to 2.
- **Primary Conceptual Check** (Assesses Obj `[1]`, Correct: Option 4):
  - *Q:* Why can a 4-arm cross have 4-way shape symmetry but fewer mirror lines when coloured in 2 colours?
  - 1. Turning 90° changes each arm length when the turtle retraces back. *(66 chars)*
  - 2. Both diagonal folds still match colours, so only the 2 straight folds are lost. *(79 chars)*
  - 3. A 4-arm cross has no mirror fold lines. *(39 chars)*
  - 4. Most folds put amber onto green; just 1 diagonal fold matches. **[CORRECT]** *(62 chars)*
  - *Explanation:* The outline has 4-way rotational symmetry and 4 mirror lines, but adjacent 2-colour arms only match across 1 diagonal mirror line and need a full 360° turn to match colours again.
- **Fresh Equivalent Reassessment Check** (Assesses Obj `[1]`, Correct: Option 3):
  - *Q:* If you colour opposite arms (right & left) red and (up & down) blue on a 4-arm cross, how does its rotational symmetry change?
  - 1. It loses all mirror fold lines on the grid. *(43 chars)*
  - 2. It still matches colours after every 90° turn. *(46 chars)*
  - 3. It matches colours after a 180° half-turn (2-way rotational symmetry). **[CORRECT]** *(70 chars)*
  - 4. It matches colours only after a full 360° turn. *(47 chars)*
  - *Explanation:* A 90° turn swaps red onto blue, while a 180° turn maps red onto red and blue onto blue (2-way colour rotational symmetry).
- **Independent Transfer Challenge:** **Six-Arm Pinwheel Pattern (60° Spoke Turns)** (Assesses Obj `[0, 1]`)
  - *Prompt:* Draw 6 evenly spaced arms of length 70 from the center in 2 colours using Repeat loops, without Hint 3.
  - *Goal Spec:* `{"minSegments":12,"maxSegments":12,"requireRepeat":true,"minDistinctColors":2,"minBoundingWidth":130,"minBoundingHeight":115,"targetPoints":[{"x":70,"y":0},{"x":35,"y":61},{"x":-35,"y":61},{"x":-70,"y":0},{"x":-35,"y":-61},{"x":35,"y":-61}]}`
- **Main Goal Spec:** `{"minSegments":8,"maxSegments":8,"requireRepeat":true,"minDistinctColors":2,"expectedNetTurnDegrees":360,"minBoundingWidth":150,"minBoundingHeight":150,"targetPoints":[{"x":80,"y":0},{"x":0,"y":80},{"x":-80,"y":0},{"x":0,"y":-80}]}`
- **Explain & Reflect (Non-Auto-Scored):** Now colour 3 arms amber and only 1 arm green. How do the shape symmetry and colour symmetry change from two amber arms side by side?
- **Independent Creative Challenge:** Create an 8-arm star in Free Draw by changing the turn to 45° and repeating 8 times in two alternating colours.
- **Master Extension:** Add a shorter inner cross with 40-step arms in a third colour by turning 45° first.

### P4: Regular Hexagon Tile (`art-jhs-hexagon-kente`)

- **Tier / Level:** JHS (JHS (Basic 7–9)) | **Concept Focus:** Regular polygons (360° ÷ n), Pen Up, and loop-to-Python correspondence
- **Curriculum Alignment:** Exterior angles of regular polygons (360° ÷ n) and counted iteration loops (NaCCA JHS Computing (Basic 7–9) & JHS Mathematics, status: `pending-verification`) — Pending verification against official NaCCA syllabus documents; no indicator codes claimed.
- **Cultural / Design Note:** Original regular-hexagon tile created for geometry and coding practice; not a historical Kente motif and no cultural source is claimed.
- **1. Understand:** For any simple convex regular n-sided shape, the turtle turns 360° ÷ n at each corner. That makes one full turn. Adding Pen Up at the end lifts the pen cleanly.
- **2. Predict:** The starter turns 45° six times (only 270° total). Before clicking Run, predict how much of a full loop is missing and whether the ends will meet.
- **3. Modify & Observe:** Run the starter and inspect the gap. Use the 360° ÷ n rule for n = 6 to test a new turn angle inside the Repeat block.
- **Debug Tip:** Check the total turn readout: a closed regular hexagon must draw 6 equal sides, turn 360° in total, and end with Pen Up.
- **Prerequisites:** Comfortable with Repeat loops and 360° total turning from Primary projects. | Basic integer division (360 ÷ 6).
- **Learning Objectives & Evidence Layers:**
  - Obj 0: Apply the exterior-angle rule (360° ÷ n) to close any regular n-sided polygon. — `[construction, transfer, formative-reflection]`
  - Obj 1: Use Pen Up after completing a shape so future moves do not leave unwanted trails. — `[construction, conceptual, transfer, formative-reflection]`
  - Obj 2: Relate a Repeat 6 block directly to Python `for _ in range(6):`. — `[conceptual, formative-reflection]`
- **Worked Example (Distinct from Challenge):** **Regular Pentagon (n = 5)** — Apply the 360° ÷ n rule to a simple 5-sided regular polygon:
  1. Number of sides: n = 5.
  2. Exterior turn angle: 360° ÷ 5 = 72°.
  3. Repeat 5 { Forward 70; Turn Left 72° } closes the pentagon, then Pen Up lifts the pen.
  - *Key Takeaway:* Every simple convex regular polygon follows one rule: sides × exterior turn = 360°.
- **Progressive Hints:**
  - Hint 1 *(Non-disclosing)*: The turtle currently turns 6 × 45° = 270°, which is 90° short of a full 360° closed loop.
  - Hint 2 *(Non-disclosing)*: For a simple regular 6-sided polygon, divide 360° by 6 to find each exterior turn angle.
  - Hint 3 *(Exact-answer disclosure — marks Assisted Completion)*: Change Turn Left 45° inside the Repeat 6 block to Turn Left 60° so 6 × 60° = 360°.
- **Primary Conceptual Check** (Assesses Obj `[1, 2]`, Correct: Option 1):
  - *Q:* In Python, `for _ in range(6):` runs the indented body 6 times (matching Repeat 6). Why must `t.penup()` be unindented AFTER that loop?
  - 1. Indented inside the loop it lifts the pen after side 1 so later sides stay blank. **[CORRECT]** *(81 chars)*
  - 2. Indented inside the loop it draws twice as many sides. *(54 chars)*
  - 3. Python forbids calling `t.penup()` inside a `for` loop. *(55 chars)*
  - 4. Unindenting `t.penup()` changes the turn angle. *(47 chars)*
  - *Explanation:* Python indentation defines the loop body: `for _ in range(6):` repeats indented lines 6 times, while unindented `t.penup()` runs once after all 6 sides finish.
- **Fresh Equivalent Reassessment Check** (Assesses Obj `[1, 2]`, Correct: Option 1):
  - *Q:* Which Python structure matches a Repeat 5 block with Forward 50 and Turn Left 72° inside, followed by Pen Up outside?
  - 1. Indent `t.forward(50)` and `t.left(72)` inside `for _ in range(5):`, then unindent `t.penup()`. **[CORRECT]** *(95 chars)*
  - 2. Indent `t.forward(50)`, `t.left(72)`, and `t.penup()` together inside `for _ in range(5):` so the pen lifts every turn. *(119 chars)*
  - 3. Use `for _ in range(72):` and repeat Forward 50 five times. *(59 chars)*
  - 4. Write `t.penup()` before `for _ in range(5):`. *(46 chars)*
  - *Explanation:* Counted iteration maps Repeat N directly to `for _ in range(N):`, and only commands outside the loop body stay unindented.
- **Independent Transfer Challenge:** **Regular Octagon Tile (n = 8) with Clean Pen Up** (Assesses Obj `[0, 1]`)
  - *Prompt:* Apply 360° ÷ n to close a regular 8-sided octagon (side 55) and add Pen Up after the loop so the pen lifts cleanly, without Hint 3.
  - *Goal Spec:* `{"minSegments":8,"maxSegments":8,"recommendedRepeat":true,"requireClosedShape":true,"expectedNetTurnDegrees":360,"requireEqualSides":true,"requireEqualTurns":true,"requirePenUpAtEnd":true,"expectedSideLengthPx":{"target":55,"tolerancePx":0.5}}`
- **Main Goal Spec:** `{"minSegments":6,"maxSegments":6,"recommendedRepeat":true,"requireClosedShape":true,"expectedNetTurnDegrees":360,"requireEqualSides":true,"requireEqualTurns":true,"requirePenUpAtEnd":true,"minBoundingWidth":120}`
- **Explain & Reflect (Non-Auto-Scored):** Compare the Visual blocks with the Python preview: how does Repeat 6 map to `for _ in range(6):`?
- **Independent Creative Challenge:** Use the 360° ÷ n rule in Free Draw to build a regular octagon (n = 8) and a regular nonagon (n = 9) side by side.
- **Master Extension:** Wrap your hexagon in an outer Repeat 6 loop with a 60° turn to make an overlapping 6-petal flower. To translate each hexagon into a true honeycomb with no gaps or overlaps, random shifts will not work: shift the next column right by 1.5 × side (112.5) and stagger up or down by (√3 ÷ 2) × side (≈ 65), and shift vertical neighbours by √3 × side (≈ 130).

### P5: Four-Quadrant Coordinate Diamond (`art-jhs-coordinate-diamond`)

- **Tier / Level:** JHS (JHS (Basic 7–9)) | **Concept Focus:** Cartesian Go To (x, y), negative coordinates, and Lift-Move-Draw pen control
- **Curriculum Alignment:** Four-quadrant Cartesian coordinates and absolute positioning commands (NaCCA JHS Computing (Basic 7–9) & JHS Mathematics, status: `pending-verification`) — Pending verification against official NaCCA syllabus documents; no indicator codes claimed.
- **1. Understand:** Go To (x, y) moves the turtle right to a grid point. The 4 corners lie ON the x- and y-axes (not inside any quadrant). Each slanted side joins two axis corners so its interior lies inside one quadrant, and together the 4 sides enclose an area spanning all four quadrants. Use Pen Up → Go To → Pen Down to jump without leaving a line from (0, 0).
- **2. Predict:** The starter plots (0, 100) → (100, 0) → (0, -100) → (-100, 0) and stops. Before clicking Run, which coordinate must you visit last to close the diamond?
- **3. Modify & Observe:** Step through the starter blocks and watch the Pos (x, y) readout. Add one Go To block at the end so the fourth edge returns to the starting vertex.
- **Debug Tip:** Step through your Go To blocks and check the Pos (x, y) readout: to close a polygon plotted by coordinates, the last point visited must match the first vertex where Pen Down started.
- **Prerequisites:** Completed Two-Colour Triangle Pennant (Pen Down) and Regular Hexagon Tile (Pen Up). | Basic Cartesian plane: x runs left (−) to right (+); y runs down (−) to up (+).
- **Learning Objectives & Evidence Layers:**
  - Obj 0: Distinguish the 4 vertices lying ON the x- and y-axes ((0, 100), (100, 0), (0, -100), (-100, 0)) from the 4 slanted sides whose interiors lie one in each quadrant (I–IV), so the full diamond spans all four quadrants. — `[construction, conceptual, transfer, formative-reflection]`
  - Obj 1: Combine Pen Up, Go To (x, y), and Pen Down ("Lift → Move → Draw") to start a shape away from the origin. — `[construction, transfer, formative-reflection]`
- **Worked Example (Distinct from Challenge):** **Lift → Move → Draw: A Horizontal Line Above the Origin** — How the 3-step pen pattern moves without leaving a stray line from (0, 0):
  1. 1. Lift: Pen Up (stops drawing while moving).
  2. 2. Move: Go To (-50, 40) (jumps cleanly to the left endpoint).
  3. 3. Draw: Pen Down, then Go To (50, 40) (draws a clean 100-unit horizontal segment).
  - *Key Takeaway:* Always lift the pen before jumping to a new starting coordinate, then put Pen Down before drawing.
- **Progressive Hints:**
  - Hint 1 *(Non-disclosing)*: Look at the first point where Pen Down starts drawing: (0, 100). The starter currently ends at (-100, 0).
  - Hint 2 *(Non-disclosing)*: To close any polygon plotted with Go To, the final Go To block must match the first drawn vertex.
  - Hint 3 *(Exact-answer disclosure — marks Assisted Completion)*: Click "+ Go To (x,y)" and set x = 0, y = 100 so the fourth side connects (-100, 0) back to (0, 100).
- **Primary Conceptual Check** (Assesses Obj `[0]`, Correct: Option 3):
  - *Q:* Where do a point like (0, 80) and the slanted segment from (0, 80) to (80, 0) sit on the grid?
  - 1. Both the point (0, 80) and the slanted segment sit strictly inside Quadrant I. *(78 chars)*
  - 2. The point sits on the horizontal x-axis and the segment stays on the axis. *(74 chars)*
  - 3. The point is on the +y-axis; the segment interior is in Quadrant I. **[CORRECT]** *(67 chars)*
  - 4. Both the point and segment lie on the x-axis. *(45 chars)*
  - *Explanation:* Points with x = 0 or y = 0 lie ON the axes. A slanted segment joining two adjacent axis points has its interior inside one quadrant.
- **Fresh Equivalent Reassessment Check** (Assesses Obj `[0]`, Correct: Option 4):
  - *Q:* Where do the point (-50, 0) and the slanted segment from (-50, 0) to (0, -50) sit on the grid?
  - 1. Both the point (-50, 0) and the segment sit on the vertical y-axis. *(67 chars)*
  - 2. Both the point (-50, 0) and the segment sit strictly inside Quadrant II. *(72 chars)*
  - 3. The slanted segment passes through all four quadrants on the grid. *(66 chars)*
  - 4. The point is on the −x-axis; the segment interior is in Q III. **[CORRECT]** *(62 chars)*
  - *Explanation:* (-50, 0) has y = 0 so it lies on the negative x-axis; every interior point between (-50, 0) and (0, -50) has x < 0 and y < 0 (Quadrant III).
- **Independent Transfer Challenge:** **Three-Quadrant Coordinate Right Triangle (Q2–Q4)** (Assesses Obj `[0, 1]`)
  - *Prompt:* Close a right triangle whose vertices sit in Quadrants II (-80, 40), III (-80, -60), and IV (40, -60) without entering Quadrant I, using Lift → Move → Draw and no Hint 3.
  - *Goal Spec:* `{"minSegments":3,"maxSegments":3,"requireClosedShape":true,"minBoundingWidth":119.5,"maxBoundingWidth":120.5,"minBoundingHeight":99.5,"maxBoundingHeight":100.5,"targetPoints":[{"x":-80,"y":-60},{"x":40,"y":-60},{"x":-80,"y":40}]}`
- **Main Goal Spec:** `{"minSegments":4,"maxSegments":4,"requireClosedShape":true,"requireEqualSides":true,"requireEqualTurns":true,"targetPoints":[{"x":0,"y":100},{"x":100,"y":0},{"x":0,"y":-100},{"x":-100,"y":0}]}`
- **Explain & Reflect (Non-Auto-Scored):** If you shift every diamond corner right by +20 (adding 20 to each x-coordinate), which corners move off the axes into quadrants, and which side of the grid now holds more of the shape? Explain why.
- **Independent Creative Challenge:** Draw two nested diamonds centered at (0, 0) using coordinates (±100, 0)/(0, ±100) and (±50, 0)/(0, ±50) in contrasting colours without any connecting line between them.
- **Master Extension:** Add horizontal and vertical axis diagonals inside the diamond using Pen Up, Go To, and Pen Down.

### P6: Woven Geometric Tile Band (`art-jhs-kente-band`)

- **Tier / Level:** JHS (JHS (Basic 7–9)) | **Concept Focus:** Coordinate translation, spacing arithmetic, alternating colours, and modular loops
- **Curriculum Alignment:** Horizontal translation on the coordinate plane, modular repetition, and signed arithmetic (NaCCA JHS Computing (Basic 7–9) & JHS Mathematics, status: `pending-verification`) — Pending verification against official NaCCA syllabus documents; no indicator codes claimed.
- **Cultural / Design Note:** Original geometric strip layout created for coding practice; not a historical Kente weave and no specific cultural source is claimed.
- **1. Understand:** This original strip places three 70-unit square tiles side by side along y = -35, shifting the starting x-coordinate by +80 each time to leave a 10-unit gap.
- **2. Predict:** Tile 1 starts at x = -120 and Tile 2 starts at x = -40 (each 70 wide, with a 10-unit gap). Where must Tile 3 start so the 3-tile band spans x = -120 to x = +110?
- **3. Modify & Observe:** Run the starter and notice that Tile 3 overlaps Tile 2 and reuses green. Adjust Tile 3’s starting x-coordinate and colour so all 3 tiles sit cleanly in a row.
- **Debug Tip:** Each square tile draws 4 lines. Check that your band draws 12 lines in 3 distinct colours and that each new tile shifts right by tile width + gap without overlapping.
- **Prerequisites:** Completed Four-Quadrant Coordinate Diamond (Pen Up, Go To, Pen Down). | Signed integer addition (e.g. -120 + 80 = -40).
- **Learning Objectives & Evidence Layers:**
  - Obj 0: Calculate uniform horizontal spacing using tile width plus gap (70 + 10 = +80 stride). — `[construction, conceptual, transfer, formative-reflection]`
  - Obj 1: Combine Pen Up / Go To / Pen Down with Repeat loops to translate identical geometric tiles. — `[construction, transfer, formative-reflection]`
- **Worked Example (Distinct from Challenge):** **Two Spaced 50-Unit Tiles** — Calculate the starting x-coordinate for two 50-unit tiles with a 10-unit gap:
  1. Tile 1 starts at x = -60 and ends at -60 + 50 = -10.
  2. Add a 10-unit gap: Tile 2 starts at -10 + 10 = 0 (stride = 50 + 10 = +60).
  3. Tile 2 ends at 0 + 50 = +50, so the full 2-tile band spans -60 to +50 (width 110).
  - *Key Takeaway:* Stride = tile width + gap. Total band right edge = last tile start + tile width.
- **Progressive Hints:**
  - Hint 1 *(Non-disclosing)*: Check the spacing pattern: Tile 1 starts at -120; Tile 2 starts at -120 + 80 = -40. Add one full stride (tile width + gap) again for Tile 3.
  - Hint 2 *(Non-disclosing)*: Check the right-edge arithmetic: add one stride to Tile 2’s starting x-coordinate (-40), and verify that Tile 3’s new start + 70 lands on +110.
  - Hint 3 *(Exact-answer disclosure — marks Assisted Completion)*: In Tile 3’s blocks, change Go To (0, -35) to Go To (40, -35) and change its Set Colour from Emerald to Crimson (#DC2626).
- **Primary Conceptual Check** (Assesses Obj `[0]`, Correct: Option 4):
  - *Q:* If three 50-unit square tiles sit in a row with a 15-unit gap between tiles, why is the total band width 180 rather than 195?
  - 1. Because starting at a negative x-coordinate automatically shortens the first tile width by 15 units. *(100 chars)*
  - 2. Because Pen Up shrinks each tile. *(33 chars)*
  - 3. Because three tiles need three gaps. *(36 chars)*
  - 4. Because three tiles have only two gaps between them (3×50 + 2×15 = 180). **[CORRECT]** *(72 chars)*
  - *Explanation:* Three tiles have only two interior gaps between them: total width = 3 × 50 + 2 × 15 = 180, with no trailing gap counted after the final tile.
- **Fresh Equivalent Reassessment Check** (Assesses Obj `[0]`, Correct: Option 2):
  - *Q:* Four 40-unit square tiles sit in a horizontal row with a 10-unit gap between neighbours. What is the total band width?
  - 1. 200 units, counting four full strides including an extra gap after the last tile. *(81 chars)*
  - 2. 190 units (4 × 40 + 3 × 10 = 190). **[CORRECT]** *(34 chars)*
  - 3. 160 units (four tiles of 40 units with no gaps counted). *(56 chars)*
  - 4. 170 units (one gap total). *(26 chars)*
  - *Explanation:* Four tiles have 3 interior gaps between them: 4 × 40 + 3 × 10 = 190 units.
- **Independent Transfer Challenge:** **Two-Tile Spaced Band (60-Unit Tiles, 20-Unit Gap)** (Assesses Obj `[0, 1]`)
  - *Prompt:* Shift the second 60-unit square tile cleanly along y = -30 to leave an exact 20-unit gap between the two tiles in 2 distinct colours, without Hint 3.
  - *Goal Spec:* `{"minSegments":8,"maxSegments":8,"requireRepeat":true,"minDistinctColors":2,"requireAllTilesClosedPolygons":{"tileCount":2,"sidesPerTile":4,"equalSides":true,"equalTurns":true,"uniformTileSize":true,"minGapPx":19.5,"maxGapPx":20.5,"requireHorizontalAlignment":true},"minBoundingWidth":139.5,"maxBoundingWidth":140.5,"minBoundingHeight":59.5,"maxBoundingHeight":60.5,"targetPoints":[{"x":-80,"y":-30},{"x":0,"y":-30}]}`
- **Main Goal Spec:** `{"minSegments":12,"maxSegments":12,"requireRepeat":true,"minDistinctColors":3,"requireAllTilesClosedPolygons":{"tileCount":3,"sidesPerTile":4,"equalSides":true,"equalTurns":true,"uniformTileSize":true,"minGapPx":9.5,"maxGapPx":10.5,"requireHorizontalAlignment":true},"minBoundingWidth":229.5,"maxBoundingWidth":230.5,"minBoundingHeight":69.5,"maxBoundingHeight":70.5,"targetPoints":[{"x":-120,"y":-35},{"x":-40,"y":-35},{"x":40,"y":-35}]}`
- **Explain & Reflect (Non-Auto-Scored):** How does shifting the starting x-coordinate by +80 leave a 10-unit gap between 70-unit tiles, and why does the band end at +110 rather than +120?
- **Independent Creative Challenge:** Build a 4-tile horizontal band in Free Draw using 50-unit tiles with 15-unit gaps and a repeating 2-colour pattern.
- **Master Extension:** Add a matching diagonal stripe across each of the three tiles using Pen Up, Go To, and Pen Down.

### P7: Nested-Loop Geometric Rosette (`art-advanced-rosette-mandala`)

- **Tier / Level:** ADVANCED (Advanced (SHS / 0478 & 9618)) | **Concept Focus:** Nested repetition, rotational completion (360° ÷ k), and decomposition
- **Curriculum Alignment:** Nested iteration, rotational symmetry, and loop-count complexity (outer × inner) (NaCCA SHS Computing; Cambridge 0478 IGCSE; Cambridge 9618 AS & A Level, status: `pending-verification`) — Pending verification against official NaCCA and Cambridge syllabus documents; no indicator codes claimed.
- **1. Understand:** Each inner square loop already returns to (0, 0) (position closed) and turns 4 × 90° = 360° (heading restored). The outer loop then adds a 30° outer rotation before the next square, so 12 outer repeats (12 × 30° = 360° of outer-loop rotation, separate from the inner squares’ accumulated turning) finish a full rosette around the center.
- **2. Predict:** The starter runs the outer loop 6 times with a 30° turn (180° total, 24 lines). Each square already ends back at (0, 0). How many outer repeats of 30° finish a full 360° turn?
- **3. Modify & Observe:** Run the starter and observe the half-rosette. Use the rule outer repeats × outer turn = 360° to adjust the outer Repeat count.
- **Debug Tip:** Keep the inner square intact (Repeat 4, 90°) and verify outer repeats × 30° = 360°.
- **Prerequisites:** Mastery of single Repeat loops and regular polygons (360° ÷ n). | Completed Regular Hexagon Tile and Woven Geometric Tile Band.
- **Learning Objectives & Evidence Layers:**
  - Obj 0: Decompose a complex rosette into an inner polygon loop and an outer rotation loop. — `[construction, transfer, formative-reflection]`
  - Obj 1: Distinguish positional closure (each inner square already returns to (0, 0)) from full 360° heading and rotational completion (outer repeats × outer turn = 360°). — `[construction, conceptual, transfer, formative-reflection]`
- **Worked Example (Distinct from Challenge):** **4-Fold Rotated Triangle Rosette** — How an inner shape loop nests inside an outer rotation loop:
  1. Inner loop: Repeat 3 { Forward 60; Turn Left 120° } draws one closed triangle.
  2. Outer rotation: Turn Left 90° rotates the starting heading by a quarter turn.
  3. Outer loop: Repeat 4 runs the inner triangle 4 times (4 × 90° = 360°, 4 × 3 = 12 total lines).
  - *Key Takeaway:* Nested loops separate "what shape to draw" (inner) from "how many rotated copies" (outer).
- **Progressive Hints:**
  - Hint 1 *(Non-disclosing)*: Each outer iteration rotates the square by 30°. Currently 6 × 30° = 180°, covering only half the circle.
  - Hint 2 *(Non-disclosing)*: Solve k × 30° = 360° to find the required outer loop count k.
  - Hint 3 *(Exact-answer disclosure — marks Assisted Completion)*: Change the outer Repeat count from 6 to 12 so all 12 rotated squares (48 segments) complete the 360° rosette.
- **Primary Conceptual Check** (Assesses Obj `[1]`, Correct: Option 2):
  - *Q:* After 5 outer repeats of a 40° turn around closed inner squares, the turtle is back at (0, 0). Why is the rosette incomplete?
  - 1. The inner square loops drifted away from (0, 0) and failed to close. *(68 chars)*
  - 2. Positional closure happened, but 5 × 40° = 200° < 360°. **[CORRECT]** *(55 chars)*
  - 3. A 40° outer turn cannot divide a full 360° circle evenly. *(57 chars)*
  - 4. Nested loops stop rotating once the outer turn reaches 180°. *(60 chars)*
  - *Explanation:* Each inner square returns to (0, 0) (positional closure), but full rotational symmetry requires the outer-loop turns to total 360°.
- **Fresh Equivalent Reassessment Check** (Assesses Obj `[1]`, Correct: Option 4):
  - *Q:* An outer loop rotates closed inner hexagons by 60° after each copy. How many outer repeats finish one full 360° rosette ring?
  - 1. 3 outer repeats, because 3 × 60° = 180° closes the rosette. *(59 chars)*
  - 2. 12 outer repeats, adding the inner hexagon’s turning to the outer turn. *(71 chars)*
  - 3. 36 outer repeats (6 × 6). *(25 chars)*
  - 4. 6 outer repeats (6 × 60° = 360°). **[CORRECT]** *(33 chars)*
  - *Explanation:* Each inner hexagon restores its own heading (360°), so the outer loop needs 360° ÷ 60° = 6 repeats.
- **Independent Transfer Challenge:** **10-Fold Square Rosette (36° Outer Turn)** (Assesses Obj `[0, 1]`)
  - *Prompt:* Complete a 10-fold square rosette (outer turn 36°) so the rotated squares wrap all the way around 360°, without Hint 3.
  - *Goal Spec:* `{"minSegments":40,"maxSegments":40,"requireRepeat":true,"requireRosettePattern":true,"requireRosettePetals":{"petalCount":10,"sidesPerPetal":4,"outerTurnDegrees":36,"innerEqualSides":true,"innerEqualTurns":true},"minDistinctVertices":20,"minBoundingWidth":120,"minBoundingHeight":120}`
- **Main Goal Spec:** `{"minSegments":48,"maxSegments":48,"requireRepeat":true,"requireRosettePattern":true,"requireRosettePetals":{"petalCount":12,"sidesPerPetal":4,"outerTurnDegrees":30,"innerEqualSides":true,"innerEqualTurns":true},"minDistinctVertices":24,"minBoundingWidth":140,"minBoundingHeight":140}`
- **Explain & Reflect (Non-Auto-Scored):** If you change the outer Repeat count to 8, what outer turn angle keeps full 360° symmetry, and how many total lines will be drawn?
- **Independent Creative Challenge:** Design an original 10-fold rosette in Free Draw using a regular pentagon (Repeat 5, 72°) as the inner shape and compute the exact outer turn angle.
- **Master Extension:** Inspect the generated Python code to see how nested indentation corresponds to the outer and inner Repeat blocks, then test an 18-fold rosette with 20° turns.

### P8: Five-Pointed Star Polygon (`art-advanced-star-polygon`)

- **Tier / Level:** ADVANCED (Advanced (SHS / 0478 & 9618)) | **Concept Focus:** Self-intersecting star polygons (144° × 5 = 720°), gcd(n, k), and Turn Right
- **Curriculum Alignment:** Generalised turning angles (k × 360° ÷ n), coprime ratios gcd(n, k) = 1, and iterative geometry (NaCCA SHS Mathematics / Computing; Cambridge 0478 IGCSE; Cambridge 9618 AS & A Level, status: `pending-verification`) — Pending verification against official NaCCA and Cambridge syllabus documents; no indicator codes claimed.
- **1. Understand:** A simple regular pentagon completes 1 full rotation (360° ÷ 5 = 72°). A 5-pointed star polygon ({5/2}) crosses its own edges and completes 2 full rotations (720°) in 5 turns. Here gcd(n, k) means the greatest common factor (the largest whole number that divides both n and k evenly): when gcd(n, k) = 1, one continuous path visits all n points.
- **2. Predict:** The starter turns right 72° five times (360° total — a pentagon). Before running, compute the turn angle needed for 2 full rotations (720°) in 5 steps.
- **3. Modify & Observe:** Run the starter to see the pentagon. Adjust the Turn Right angle so the turtle completes 2 full rotations (720°) across its 5 edges.
- **Debug Tip:** Turn Right records a negative signed Net Turn (starter shows −360°). Verify the Net Turn readout reaches −720° (magnitude 720°, two full clockwise turns) and that all 5 edges cross cleanly.
- **Prerequisites:** Regular polygon turning theorem (360° ÷ n). | Pen Up / Go To / Pen Down positioning.
- **Learning Objectives & Evidence Layers:**
  - Obj 0: Generalise the polygon turning theorem to star polygons: turn = (k × 360°) ÷ n. — `[construction, transfer, formative-reflection]`
  - Obj 1: Explain why gcd(n, k) = 1 visits all n distinct vertices in one continuous star, whereas gcd(n, k) = d > 1 closes early after n ÷ d vertices and retraces repeated vertices d times. — `[construction, conceptual, transfer, formative-reflection]`
- **Worked Example (Distinct from Challenge):** **Eight-Pointed Star Polygon ({8/3})** — Apply the star-polygon formula (k × 360°) ÷ n with n = 8 points and k = 3 full rotations:
  1. Choose k = 3 full rotations (3 × 360° = 1080°), because 3 and 8 share no common factor.
  2. Compute turn angle: 1080° ÷ 8 = 135°.
  3. Repeat 8 { Forward 110; Turn Right 135° } traces an 8-pointed star in one continuous path.
  - *Key Takeaway:* When gcd(n, k) = 1 (with 1 < k < n/2), turning (k × 360°) ÷ n visits all n distinct vertices in one continuous {n/k} star. When gcd(n, k) = d > 1, the path closes after n ÷ d vertices and repeats those same vertices d times.
- **Progressive Hints:**
  - Hint 1 *(Non-disclosing)*: Notice the challenge check says a pentagon only turns 360° and its edges do not cross.
  - Hint 2 *(Non-disclosing)*: Divide 2 full rotations (720°) by 5 points to find the exterior turning angle of a 5-pointed star.
  - Hint 3 *(Exact-answer disclosure — marks Assisted Completion)*: Change Turn Right 72° inside the Repeat 5 block to Turn Right 144° (5 × 144° = 720°).
- **Primary Conceptual Check** (Assesses Obj `[1]`, Correct: Option 3):
  - *Q:* Why does Repeat 6 with a 120° turn (n = 6, k = 2) fail to trace a single 6-pointed star, unlike {7/2}?
  - 1. Because 120° is too small an exterior turn angle for any polygon edge to cross another drawn edge. *(98 chars)*
  - 2. Because Turn Right cannot draw stars. *(37 chars)*
  - 3. Because gcd(6, 2) = 2 closes after 3 vertices and retraces them twice. **[CORRECT]** *(70 chars)*
  - 4. Because even stars never close. *(31 chars)*
  - *Explanation:* The greatest common factor gcd(6, 2) = 2 > 1, so the path closes early after 6 ÷ 2 = 3 vertices and retraces them twice. Coprime pairs (gcd = 1) visit all n points.
- **Fresh Equivalent Reassessment Check** (Assesses Obj `[1]`, Correct: Option 3):
  - *Q:* Which pair (n points, k full rotations) traces ONE continuous star visiting all n vertices without retracing early?
  - 1. n = 8, k = 2 (gcd = 2, closes after 4 vertices). *(48 chars)*
  - 2. n = 9, k = 3 (gcd = 3, closes after 3 vertices). *(48 chars)*
  - 3. n = 7, k = 3 (gcd(7, 3) = 1, so it visits all 7 distinct vertices). **[CORRECT]** *(67 chars)*
  - 4. n = 10, k = 4 (gcd = 2, closes after 5 vertices). *(49 chars)*
  - *Explanation:* Only n = 7, k = 3 has greatest common factor gcd(7, 3) = 1, so the path visits all 7 distinct vertices.
- **Independent Transfer Challenge:** **Nine-Pointed Star Polygon ({9/2})** (Assesses Obj `[0, 1]`)
  - *Prompt:* Turn the starter nonagon into a continuous 9-pointed {9/2} star polygon (2 full rotations across 9 equal edges), without Hint 3.
  - *Goal Spec:* `{"minSegments":9,"maxSegments":9,"recommendedRepeat":true,"requireClosedShape":true,"expectedNetTurnDegrees":720,"requireEqualSides":true,"requireEqualTurns":true,"requireStarCrossing":true,"minBoundingWidth":120}`
- **Main Goal Spec:** `{"minSegments":5,"maxSegments":5,"recommendedRepeat":true,"requireClosedShape":true,"expectedNetTurnDegrees":720,"requireEqualSides":true,"requireEqualTurns":true,"requireStarCrossing":true,"minBoundingWidth":140}`
- **Explain & Reflect (Non-Auto-Scored):** For an 11-pointed star, k = 2 gives 720° ÷ 11 ≈ 65.5° ({11/2}) and k = 4 gives 1440° ÷ 11 ≈ 130.9° ({11/4}). Why do both trace distinct 11-pointed stars without retracing early?
- **Independent Creative Challenge:** In Free Draw, draw a crimson 5-pointed star inside a sky-blue regular pentagon, or test an 11-pointed star using k = 3 vs k = 4.
- **Master Extension:** Test gcd(n, k) > 1 with n = 6, k = 2 (turn = 120°): since gcd(6, 2) = 2, the turtle visits only 6 ÷ 2 = 3 distinct vertices and retraces the same triangle twice (repeated vertices) instead of drawing a 6-pointed star. To draw a compound {6/2} hexagram, lift the pen and draw 2 rotated triangles.

### P9: Golden Sunburst Rosette (`art-advanced-adinkra-sunburst`)

- **Tier / Level:** ADVANCED (Advanced (SHS / 0478 & 9618)) | **Concept Focus:** Nested equilateral-triangle loops, 12-fold rotational completion (30°), and trace prediction
- **Curriculum Alignment:** Nested iteration, rotational composition, and quantitative trace prediction (NaCCA SHS Computing; Cambridge 0478 IGCSE; Cambridge 9618 AS & A Level, status: `pending-verification`) — Pending verification against official NaCCA and Cambridge syllabus documents; no indicator codes claimed.
- **Cultural / Design Note:** Original geometric sunburst pattern created for coding practice; not a historical Adinkra symbol and no specific cultural source is claimed.
- **1. Understand:** Each inner triangle (Repeat 3, 120°) already ends back at (0, 0) and completes its own 360° turn. The outer loop then adds 30° of outer-loop rotation after each triangle, so 12 outer repeats (12 × 30° = 360° outer rotation, separate from the inner triangles’ accumulated turning) finish a full ring with 36 lines.
- **2. Predict:** The starter runs 6 outer repeats of 30° (180°, 18 lines). Each triangle already closes at (0, 0). How many outer repeats finish a full 360° turn, and how many lines draw?
- **3. Modify & Observe:** Run the starter and inspect the half-sunburst. Adjust the outer Repeat count so the triangles wrap all the way around 360°.
- **Debug Tip:** Keep the inner loop at Repeat 3 with 120° turns. Make sure the outer loop reaches 360° at 30° per turn.
- **Prerequisites:** Completed Nested-Loop Geometric Rosette. | Equilateral triangle exterior angle (120°) and 360° rotational symmetry.
- **Learning Objectives & Evidence Layers:**
  - Obj 0: Compose an equilateral triangle loop (Repeat 3, 120°) inside a 12-fold outer rotation loop (30°). — `[construction, conceptual, transfer, formative-reflection]`
  - Obj 1: Distinguish positional closure at (0, 0) (achieved after every single triangle) from full 360° heading and rotational completion (12 × 30° = 360°, 36 total segments). — `[construction, transfer, formative-reflection]`
- **Worked Example (Distinct from Challenge):** **6-Fold Rotated Square Burst** — Compare how changing the outer count and angle maintains 360° symmetry:
  1. Inner loop: Repeat 4 { Forward 60; Turn Left 90° } draws one square.
  2. Outer step: Turn Left 60° rotates each copy by one-sixth of a full circle.
  3. Outer loop: Repeat 6 completes 6 × 60° = 360° with 6 × 4 = 24 segments.
  - *Key Takeaway:* Any inner closed polygon can be turned into a k-fold rosette by rotating 360° ÷ k after each copy.
- **Progressive Hints:**
  - Hint 1 *(Non-disclosing)*: With 6 outer repeats of 30°, the triangles cover only 180° (half the circle) and draw 6 × 3 = 18 lines.
  - Hint 2 *(Non-disclosing)*: Compute 360° ÷ 30° to find the full outer repeat count, and multiply by 3 sides per triangle to check total lines.
  - Hint 3 *(Exact-answer disclosure — marks Assisted Completion)*: Change the outer Repeat count from 6 to 12 so 12 × 30° = 360° and 12 × 3 = 36 lines complete the rosette.
- **Primary Conceptual Check** (Assesses Obj `[0]`, Correct: Option 1):
  - *Q:* An outer loop repeats 8 times around an inner 5-sided pentagon loop. How many total segments are drawn?
  - 1. 40 segments (8 × 5 = 40). **[CORRECT]** *(25 chars)*
  - 2. 13 segments (8 + 5). *(20 chars)*
  - 3. 25 segments, because only the inner pentagon loop draws lines. *(62 chars)*
  - 4. 8 segments, because each outer repeat draws one pentagon as one shape. *(70 chars)*
  - *Explanation:* Nested loop iterations multiply: running a 5-sided inner loop 8 times draws 8 × 5 = 40 segments in total.
- **Fresh Equivalent Reassessment Check** (Assesses Obj `[0]`, Correct: Option 2):
  - *Q:* An outer loop repeats 6 times around an inner 4-sided square loop. How many total segments are drawn?
  - 1. 10 segments (adding 6 outer repeats plus 4 sides). *(50 chars)*
  - 2. 24 segments (6 × 4). **[CORRECT]** *(20 chars)*
  - 3. 16 segments (only the inner 4-sided square loop counts). *(56 chars)*
  - 4. 36 segments (6 × 6 outer repeats squared). *(42 chars)*
  - *Explanation:* Nested loops multiply: 6 outer repeats × 4 inner segments = 24 segments in total.
- **Independent Transfer Challenge:** **9-Fold Triangle Sunburst (40° Outer Turn)** (Assesses Obj `[0, 1]`)
  - *Prompt:* Compose a 9-fold equilateral-triangle sunburst (outer turn 40°) so the rotated triangles wrap cleanly around 360°, without Hint 3.
  - *Goal Spec:* `{"minSegments":27,"maxSegments":27,"requireRepeat":true,"requireRosettePattern":true,"requireRosettePetals":{"petalCount":9,"sidesPerPetal":3,"outerTurnDegrees":40,"innerEqualSides":true,"innerEqualTurns":true},"minDistinctVertices":10,"minBoundingWidth":120,"minBoundingHeight":120}`
- **Main Goal Spec:** `{"minSegments":36,"maxSegments":36,"requireRepeat":true,"requireRosettePattern":true,"requireRosettePetals":{"petalCount":12,"sidesPerPetal":3,"outerTurnDegrees":30,"innerEqualSides":true,"innerEqualTurns":true},"minDistinctVertices":13,"minBoundingWidth":150,"minBoundingHeight":150}`
- **Explain & Reflect (Non-Auto-Scored):** Compare two ways to make the sunburst denser: changing to 18 triangles turned by 20°, versus keeping 12 triangles and doubling each triangle’s side length. How do total segments drawn, angular spacing, and canvas footprint differ?
- **Independent Creative Challenge:** Design a two-layer sunburst in Free Draw: draw a 12-fold amber triangle burst (size 95), then overlay a 6-fold emerald triangle burst (size 60) rotated by 15°.
- **Master Extension:** Swap the inner triangle for a pentagon (Repeat 5, 72°). Predict the new total line count before you click Run.

## Free Draw Templates (3)

### Template 1: Blank Canvas (`blank`)
- **Description:** Start from origin (0, 0) with a completely blank canvas and invent your own pattern.
- **Starter Blocks:** 0 command node(s)

### Template 2: Rotated Square Rosette (`kente-motif`)
- **Description:** Original geometric rosette of eight rotated squares (45° steps) ready to customize and recolour.
- **Starter Blocks:** 3 command node(s)

### Template 3: Eight-Pointed Geometric Star (`adinkra-star`)
- **Description:** Original {8/3} star polygon (8 turns of 135° = 1080°) you can recolour and rescale.
- **Starter Blocks:** 3 command node(s)
