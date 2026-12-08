# Art Studio educational package (art-studio-phase-a/1.2) at ea7fd2f1 — second-rater handoff

Generated from docs/art-studio-phase-a-package.json at ea7fd2f1d708da1ee845c697adaf35f2b958f1b7. Single-rater audit; no teacher, cultural-expert or learner validation exists. Lines: OBJ objectives, PRE prerequisites, MAP evidence layers per objective, CC conceptual check (starred option is the key; [n] is the option length), TC transfer challenge with goal, DISC disclosure policy, DEBUG debug tip, WE worked example, EXPLAIN reflection prompt, PRED predict prompt, HINTS (three, the last states the exact answer), CULT cultural note, ALIGN curriculum alignment.

```text
{
 "layerA": "Construction Accuracy (deterministic gradeArtProgram; Independent Mastery vs Assisted Completion)",
 "layerB": "Conceptual Understanding (deterministic conceptualCheck MCQ; construction alone cannot award conceptual mastery)",
 "layerC": "Independent Transfer (fresh equivalent transferChallenge without Hint 3; construction on main project alone cannot award transfer mastery)",
 "formativeReflection": "explainPrompt explicitly labelled non-auto-scored formative reflection"
}

=== art-primary-square-garden
OBJ: 0:Use a Repeat loop to draw 4 equal sides without writing the same blocks 4 times. | 1:Explain how the 4th side brings the turtle back to the start spot (closes the shape) while the 4th 90° turn makes it face the same way again (360° full turn).
PRE: Know what a square looks like (4 equal sides and 4 square corners). | Know that a full turn all the way around is 360°.
MAP: [["construction","transfer","formative-reflection"],["construction","conceptual","transfer","formative-reflection"]]
CC q: After drawing the 4th side of the square, why does the turtle still make a 4th 90° turn?
   0[56] Because the 4th side has not reached the start spot yet.
  *1[73] To finish the full 360° turn so the turtle faces the same way it started.
   2[37] To draw a 5th side around the garden.
   3[48] Because Repeat loops only work with odd numbers.
  expl: The 4th side already brings the turtle back to the start spot; the 4th 90° turn finishes 4 × 90° = 360° so the turtle faces the same way again. | assesses [ 1 ]
TC: Right-Turn Mini Square (Side 70) | Build a closed 70-unit square turning RIGHT 90° using a Repeat loop, without using Hint 3. | assesses [ 0, 1 ] | goal {"minSegments":4,"maxSegments":4,"requireRepeat":true,"requireClosedShape":true,"expectedNetTurnDegrees":360,"requireEqualSides":true,"requireEqualTurns":true,"minBoundingWidth":65,"minBoundingHeight":65}
DISC: {"exactAnswerPaths":["progressiveHints[2]"],"nonDisclosingControls":["experimentHint","debugTip","workedExample"],"resetClearsDisclosureForSameProject":false,"independentTransferPath":"transferChallenge (fresh equivalent problem, Hint 3 disabled)"}
DEBUG: If one side is missing, check your Repeat count and make sure every corner turn is 90°.
WE: Two-Side Corner (L-Shape) :: Repeat 2 times: Forward 60, Turn Left 90°. / Round 1 draws the bottom edge and faces up (90°). / Round 2 draws the right edge and faces left (180°). :: Each repeat adds 1 side and 90° of turning. The 4th side brings the turtle back to the start spot, and the 4th 90° turn makes it face the same way again (360°).
EXPLAIN: Which step brings the turtle back to the start spot, and why do we still need the 4th 90° turn to face the start way again?  | LABEL: Formative Reflection (Self-Check / Teacher Discussion — Not Auto-Scored)
PRED: The starter repeats 3 times. Before you click Run, how many sides will it draw, and will the fence close?
HINTS: Look at the gap in the fence after you click Run. Count how many sides are drawn and how many are missing. || Open the Repeat block and check its repeat number. Each repeat draws 1 side and makes 1 corner turn. || Change the Repeat count from 3 to 4 so the turtle draws all 4 sides and turns 360° in total.
CULT: null | ALIGN: {"status":"pending-verification","framework":"NaCCA Primary Computing (Basic 4–6) & Primary Mathematics","topicArea":"Sequencing, repetition loops, and properties of squares (90° right angles)","note":"Pending verification against official NaCCA syllabus documents; no indicator codes claimed."}

=== art-primary-colourful-triangle
OBJ: 0:Distinguish the 60° inside corner of a triangle from the 120° outside turn the turtle must make. | 1:Use Pen Down and Set Colour to draw a closed 3-sided shape with 2 colours.
PRE: Completed Square Garden Path (Forward, Turn Left, Set Colour). | Know that a straight line is 180° and a full turn is 360°.
MAP: [["construction","conceptual","transfer","formative-reflection"],["construction","transfer","formative-reflection"]]
CC q: An equal-sided triangle has 60° inside corners. Why must the turtle turn 120° at each corner instead of 60°?
  *0[141] Because turning 60° three times only turns 180° (half a hexagon); the turtle turns the outside angle 180° − 60° = 120° so 3 turns reach 360°.
   1[31] Because a triangle has 6 sides.
   2[50] Because the turtle can only turn in steps of 100°.
   3[39] Because 60° turns draw a closed square.
  expl: At every corner, inside angle + outside turn = 180°. For a 60° inside corner, the outside turn is 120°, and 3 × 120° = 360°. | assesses [ 0 ]
TC: Right-Turn Two-Colour Triangle (Side 100) | Draw a closed 3-sided equal triangle of side 100 turning RIGHT in 2 colours, without using Hint 3. | assesses [ 0, 1 ] | goal {"minSegments":3,"maxSegments":3,"minDistinctColors":2,"requireClosedShape":true,"requireEqualSides":true,"requireEqualTurns":true,"minBoundingWidth":90}
DISC: {"exactAnswerPaths":["progressiveHints[2]"],"nonDisclosingControls":["experimentHint","debugTip","workedExample"],"resetClearsDisclosureForSameProject":false,"independentTransferPath":"transferChallenge (fresh equivalent problem, Hint 3 disabled)"}
DEBUG: If the 3 sides look like half a regular hexagon instead of a closed triangle, each corner turn is too small. Watch the Net Turn readout and check how much turning is still missing from 360°.
WE: Inside Corners vs Outside Turtle Turns (Square & Pentagon) :: Square (4 sides): each inside corner is 90°, so the turtle turns 180° − 90° = 90° outside (4 × 90° = 360°). / Regular pentagon (5 sides): each inside corner is 108°, so the turtle turns 180° − 108° = 72° outside. / Five turns of 72° add up to 5 × 72° = 360°, closing the pentagon cleanly. :: The turtle always turns the outside angle (180° minus the inside corner). Sharper inside corners need bigger turtle turns!
EXPLAIN: Why does the turtle turn 120° when the inside corner of the triangle is only 60°?  | LABEL: Formative Reflection (Self-Check / Teacher Discussion — Not Auto-Scored)
PRED: The starter turns 60° at each corner and uses only red. Before you click Run, what shape do you think it will draw?
HINTS: With 60° turns, 3 turns only add up to 180° (halfway around). A closed shape needs 360° in total. || Divide 360° by 3 corners to find the turn angle. Also look at the second Set Colour block before the last side. || Change both 60° turns to 120°, add a final 120° turn if you want the turtle to face right again, and change the second Set Colour block from red to amber.
CULT: null | ALIGN: {"status":"pending-verification","framework":"NaCCA Primary Computing (Basic 4–6) & Primary Mathematics","topicArea":"Angles on a straight line (180°), full turns (360°), and properties of triangles","note":"Pending verification against official NaCCA syllabus documents; no indicator codes claimed."

=== art-primary-adinkra-cross
OBJ: 0:Use Forward and Backward steps of the same length so the turtle returns to the center. | 1:Build a 4-arm cross with Repeat loops and 2 colours, and tell apart 4-way shape symmetry from 2-colour symmetry.
PRE: Completed Square Garden Path and Two-Colour Triangle Pennant. | Know that 4 quarter-turns of 90° make a full 360° circle.
MAP: [["construction","transfer","formative-reflection"],["construction","conceptual","transfer","formative-reflection"]]
CC q: Why does the 4-arm cross have 4-way shape symmetry, but only 1 mirror line when you also match its colours (right & up amber; left & down green)?
   0[42] Because the 4 arms have different lengths.
  *1[163] Because turning by 90° keeps the cross outline identical, but moves amber arms onto green arms; only the diagonal fold swaps amber with amber and green with green.
   2[36] Because Backward steps erase colour.
   3[43] Because a cross has no mirror lines at all.
  expl: All 4 arms have equal length (4-way shape symmetry), but two next-door amber arms and two next-door green arms only match across one diagonal fold line (y = x). | assesses [ 1 ]
TC: Compact 4-Way Cross (Arm Length 60, Right Turns) | Draw a 4-arm cross of arm length 60 turning RIGHT 90° in 2 colours using Repeat loops, without Hint 3. | assesses [ 0, 1 ] | goal {"minSegments":8,"maxSegments":8,"requireRepeat":true,"minDistinctColors":2,"expectedNetTurnDegrees":360,"minBoundingWidth":110,"minBoundingHeight":110,"targetPoints":[{"x":60,"y":0},{"x":0,"y":-60},{"x":-60,"y":0},{"x":0,"y":60}]}
DISC: {"exactAnswerPaths":["progressiveHints[2]"],"nonDisclosingControls":["experimentHint","debugTip","workedExample"],"resetClearsDisclosureForSameProject":false,"independentTransferPath":"transferChallenge (fresh equivalent problem, Hint 3 disabled)"}
DEBUG: Count the lines on the canvas: each arm needs one step out and one matching step back, and 4 quarter-turns complete 360°.
WE: Two-Arm Straight Bar :: Forward 60 draws the right arm to (60, 0). / Backward 60 retraces back to the center (0, 0). / Turn Left 180°, Forward 60, Backward 60 draws the left arm and returns to (0, 0). :: Using Forward and Backward with the same distance always brings the turtle home to the center.
EXPLAIN: Look at your finished 4-arm cross. If you fold it across a mirror line, do the shape symmetry and the colour symmetry match along the same number of fold lines? Why or why not?  | LABEL: Formative Reflection (Self-Check / Teacher Discussion — Not Auto-Scored)
PRED: The starter draws 3 arms in amber and stops early. Before you click Run, which direction will be missing an arm?
HINTS: Count the arms on the canvas: the first loop draws 2 arms (right and up), and the second loop draws only 1 arm (left). || Look at the second Set Colour block and the second Repeat count. Both need an update to finish the 4th arm in a new colour. || Change the second Set Colour block to Emerald green and change the second Repeat count from 1 to 2.
CULT: {"kind":"original-geometric-inspired","statement":"Original geometric cross pattern created for coding practice; not a historical Adinkra symbol and no specific cultural source is claimed."} | ALIGN: {"status":"pending-verification","framework":"NaCCA Primary Computing (Basic 4–6) & Primary Mathematics","topicArea":"Quarter turns (90°), symmetry, and loop repetition","note":"Pending verification against official NaCCA syllabus documents; no indicator codes claimed."}

=== art-jhs-hexagon-kente
OBJ: 0:Apply the exterior-angle rule (360° ÷ n) to close any regular n-sided polygon. | 1:Use Pen Up after completing a shape so future moves do not leave unwanted trails. | 2:Relate a Repeat 6 block directly to Python `for _ in range(6):`.
PRE: Comfortable with Repeat loops and 360° total turning from Primary projects. | Basic integer division (360 ÷ 6).
MAP: [["construction","conceptual","transfer","formative-reflection"],["construction","conceptual","transfer","formative-reflection"],["construction","conceptual","transfer","formative-reflection"]]
CC q: In Python, `for _ in range(6):` matches `Repeat 6`. Why is `t.penup()` placed AFTER the loop rather than inside it?
  *0[170] Placing Pen Up inside the loop would lift the pen after the 1st side so sides 2–6 would not draw; placing it after the loop lifts the pen cleanly once all 6 sides finish.
   1[50] Because Python does not allow Pen Up inside loops.
   2[54] Because Pen Up changes the turn angle from 45° to 60°.
   3[35] Because hexagons only have 5 sides.
  expl: Placing Pen Up after the Repeat 6 loop ensures all 6 sides draw while lifting the pen cleanly before any future move. | assesses [ 0, 1, 2 ]
TC: Regular Octagon Tile (n = 8) with Clean Pen Up | Apply 360° ÷ n to close a regular 8-sided octagon (side 55) and lift the pen cleanly at the end, without Hint 3. | assesses [ 0, 1, 2 ] | goal {"minSegments":8,"maxSegments":8,"recommendedRepeat":true,"requireClosedShape":true,"expectedNetTurnDegrees":360,"requireEqualSides":true,"requireEqualTurns":true,"requirePenUpAtEnd":true,"minBoundingWidth":110}
DISC: {"exactAnswerPaths":["progressiveHints[2]"],"nonDisclosingControls":["experimentHint","debugTip","workedExample"],"resetClearsDisclosureForSameProject":false,"independentTransferPath":"transferChallenge (fresh equivalent problem, Hint 3 disabled)"}
DEBUG: Check the total turn readout: a closed regular hexagon must draw 6 equal sides and turn 360° in total.
WE: Regular Pentagon (n = 5) :: Number of sides: n = 5. / Exterior turn angle: 360° ÷ 5 = 72°. / Repeat 5 { Forward 70; Turn Left 72° } closes the pentagon, then Pen Up lifts the pen. :: Every regular polygon follows one rule: sides × exterior turn = 360°.
EXPLAIN: Compare the Visual blocks with the Python preview: how does Repeat 6 map to `for _ in range(6):`?  | LABEL: Formative Reflection (Self-Check / Teacher Discussion — Not Auto-Scored)
PRED: The starter turns 45° six times (only 270° total). Before clicking Run, predict how much of a full loop is missing and whether the ends will meet.
HINTS: The turtle currently turns 6 × 45° = 270°, which is 90° short of a full 360° closed loop. || For a regular 6-sided polygon, divide 360° by 6 to find each exterior turn angle. || Change Turn Left 45° inside the Repeat 6 block to Turn Left 60° so 6 × 60° = 360°.
CULT: null | ALIGN: {"status":"pending-verification","framework":"NaCCA JHS Computing (Basic 7–9) & JHS Mathematics","topicArea":"Exterior angles of regular polygons (360° ÷ n) and counted iteration loops","note":"Pending verification against official NaCCA syllabus documents; no indicator codes claimed."}

=== art-jhs-coordinate-diamond
OBJ: 0:Distinguish the 4 vertices lying ON the x- and y-axes ((0, 100), (100, 0), (0, -100), (-100, 0)) from the 4 slanted sides whose interiors lie one in each quadrant (I–IV), so the full diamond spans all four quadrants. | 1:Combine Pen Up, Go To (x, y), and Pen Down ("Lift → Move → Draw") to start a shape away from the origin.
PRE: Completed Two-Colour Triangle Pennant (Pen Down) and Regular Hexagon Tile (Pen Up). | Basic Cartesian plane: x runs left (−) to right (+); y runs down (−) to up (+).
MAP: [["construction","conceptual","transfer","formative-reflection"],["construction","conceptual","transfer","formative-reflection"]]
CC q: Which statement accurately describes the vertex (0, 100) and the slanted side connecting (0, 100) to (100, 0)?
   0[60] Both the vertex and the side lie strictly inside Quadrant I.
  *1[163] The vertex (0, 100) lies ON the positive y-axis (not inside any quadrant), while the interior of the slanted side from (0, 100) to (100, 0) lies inside Quadrant I.
   2[54] The slanted side crosses all four quadrants by itself.
   3[39] The vertex (0, 100) lies on the x-axis.
  expl: Points with x = 0 or y = 0 lie ON the axes. Each slanted side connects two adjacent axis vertices, so its interior lies in one quadrant (I, II, III, or IV). | assesses [ 0, 1 ]
TC: Compact Coordinate Diamond (±60) | Close a smaller four-quadrant diamond with axis vertices at ±60 using Lift → Move → Draw, without Hint 3. | assesses [ 0, 1 ] | goal {"minSegments":4,"maxSegments":4,"requireClosedShape":true,"requireEqualSides":true,"requireEqualTurns":true,"targetPoints":[{"x":0,"y":60},{"x":60,"y":0},{"x":0,"y":-60},{"x":-60,"y":0}]}
DISC: {"exactAnswerPaths":["progressiveHints[2]"],"nonDisclosingControls":["experimentHint","debugTip","workedExample"],"resetClearsDisclosureForSameProject":false,"independentTransferPath":"transferChallenge (fresh equivalent problem, Hint 3 disabled)"}
DEBUG: Step through your Go To blocks and check the Pos (x, y) readout: to close a polygon plotted by coordinates, the last point visited must match the first vertex where Pen Down started.
WE: Lift → Move → Draw: A Horizontal Line Above the Origin :: 1. Lift: Pen Up (stops drawing while moving). / 2. Move: Go To (-50, 40) (jumps cleanly to the left endpoint). / 3. Draw: Pen Down, then Go To (50, 40) (draws a clean 100-unit horizontal segment). :: Always lift the pen before jumping to a new starting coordinate, then put Pen Down before drawing.
EXPLAIN: Why use Pen Up before the first Go To? Why do the 4 corners lie ON the axes instead of inside a quadrant, while each slanted side’s interior lies inside a single quadrant?  | LABEL: Formative Reflection (Self-Check / Teacher Discussion — Not Auto-Scored)
PRED: The starter plots (0, 100) → (100, 0) → (0, -100) → (-100, 0) and stops. Before clicking Run, which coordinate must you visit last to close the diamond?
HINTS: Look at the first point where Pen Down starts drawing: (0, 100). The starter currently ends at (-100, 0). || To close any polygon plotted with Go To, the final Go To block must match the first drawn vertex. || Click "+ Go To (x,y)" and set x = 0, y = 100 so the fourth side connects (-100, 0) back to (0, 100).
CULT: null | ALIGN: {"status":"pending-verification","framework":"NaCCA JHS Computing (Basic 7–9) & JHS Mathematics","topicArea":"Four-quadrant Cartesian coordinates and absolute positioning commands","note":"Pending verification against official NaCCA syllabus documents; no indicator codes claimed."}

=== art-jhs-kente-band
OBJ: 0:Calculate uniform horizontal spacing using tile width plus gap (70 + 10 = +80 stride). | 1:Combine Pen Up / Go To / Pen Down with Repeat loops to translate identical geometric tiles.
PRE: Completed Four-Quadrant Coordinate Diamond (Pen Up, Go To, Pen Down). | Signed integer addition (e.g. -120 + 80 = -40).
MAP: [["construction","conceptual","transfer","formative-reflection"],["construction","conceptual","transfer","formative-reflection"]]
CC q: Three 70-unit square tiles start at x = -120 with a 10-unit gap between tiles. Why does the right edge of the 3rd tile land at +110 rather than +120?
  *0[156] Because each stride is 70 + 10 = +80, so Tile 3 starts at -120 + 160 = +40, and its right edge is 40 + 70 = +110 (the trailing 10-unit gap is after Tile 3).
   1[21] Because 3 × 70 = 240.
   2[48] Because Pen Up shrinks each square by 10 pixels.
   3[46] Because negative x-coordinates double the gap.
  expl: Stride = width + gap = 80. Tile 1 spans [-120, -50], Tile 2 spans [-40, +30], and Tile 3 spans [+40, +110] — total width 230 (3 × 70 + 2 × 10). | assesses [ 0, 1 ]
TC: Two-Tile Spaced Band (60-Unit Tiles, 20-Unit Gap) | Shift the second 60-unit tile cleanly to leave a 20-unit gap (stride = +80) in 2 distinct colours, without Hint 3. | assesses [ 0, 1 ] | goal {"minSegments":8,"maxSegments":8,"requireRepeat":true,"minDistinctColors":2,"minBoundingWidth":135,"minBoundingHeight":55,"targetPoints":[{"x":-80,"y":-30},{"x":0,"y":-30}]}
DISC: {"exactAnswerPaths":["progressiveHints[2]"],"nonDisclosingControls":["experimentHint","debugTip","workedExample"],"resetClearsDisclosureForSameProject":false,"independentTransferPath":"transferChallenge (fresh equivalent problem, Hint 3 disabled)"}
DEBUG: Each square tile draws 4 lines. Check that your band draws 12 lines in 3 distinct colours and that each new tile shifts right by tile width + gap without overlapping.
WE: Two Spaced 50-Unit Tiles :: Tile 1 starts at x = -60 and ends at -60 + 50 = -10. / Add a 10-unit gap: Tile 2 starts at -10 + 10 = 0 (stride = 50 + 10 = +60). / Tile 2 ends at 0 + 50 = +50, so the full 2-tile band spans -60 to +50 (width 110). :: Stride = tile width + gap. Total band right edge = last tile start + tile width.
EXPLAIN: How does shifting the starting x-coordinate by +80 leave a 10-unit gap between 70-unit tiles, and why does the band end at +110 rather than +120?  | LABEL: Formative Reflection (Self-Check / Teacher Discussion — Not Auto-Scored)
PRED: Tile 1 starts at x = -120 and Tile 2 starts at x = -40 (each 70 wide, with a 10-unit gap). Where must Tile 3 start so the 3-tile band spans x = -120 to x = +110?
HINTS: Check the spacing pattern: Tile 1 starts at -120; Tile 2 starts at -120 + 80 = -40. Add +80 again for Tile 3. || Check the right edge arithmetic: if Tile 3 starts at x = 40 and has width 70, its right edge lands at 40 + 70 = +110. || In Tile 3’s blocks, change Go To (0, -35) to Go To (40, -35) and change its Set Colour from Emerald to Crimson (#DC2626).
CULT: {"kind":"original-geometric-inspired","statement":"Original geometric strip layout created for coding practice; not a historical Kente weave and no specific cultural source is claimed."} | ALIGN: {"status":"pending-verification","framework":"NaCCA JHS Computing (Basic 7–9) & JHS Mathematics","topicArea":"Horizontal translation on the coordinate plane, modular repetition, and signed arithmetic","note":"Pending verification against official NaCCA syllabus documents; no indicator codes claimed.

=== art-advanced-rosette-mandala
OBJ: 0:Decompose a complex rosette into an inner polygon loop and an outer rotation loop. | 1:Distinguish positional closure (each inner square already returns to (0, 0)) from full 360° heading and rotational completion (outer repeats × outer turn = 360°).
PRE: Mastery of single Repeat loops and regular polygons (360° ÷ n). | Completed Regular Hexagon Tile and Woven Geometric Tile Band.
MAP: [["construction","conceptual","transfer","formative-reflection"],["construction","conceptual","transfer","formative-reflection"]]
CC q: After 6 outer repeats of 30°, the turtle is already back at (0, 0). Why is the rosette still incomplete?
  *0[124] Because each square returns to (0, 0) (positional closure), but 6 × 30° = 180° covers only half a full 360° rotational turn.
   1[39] Because the inner square did not close.
   2[43] Because nested loops always draw 100 lines.
   3[38] Because 30° cannot divide 360° evenly.
  expl: Positional closure at (0, 0) happens after every single inner square; full rotational symmetry requires outer repeats × outer turn = 360° (12 × 30°). | assesses [ 0, 1 ]
TC: 8-Fold Square Rosette (45° Outer Turn) | Complete an 8-fold square rosette (outer turn 45°, 32 total segments) so outer repeats × 45° = 360°, without Hint 3. | assesses [ 0, 1 ] | goal {"minSegments":32,"requireRepeat":true,"requireRosettePattern":true,"minDistinctVertices":16,"minBoundingWidth":120,"minBoundingHeight":120}
DISC: {"exactAnswerPaths":["progressiveHints[2]"],"nonDisclosingControls":["experimentHint","debugTip","workedExample"],"resetClearsDisclosureForSameProject":false,"independentTransferPath":"transferChallenge (fresh equivalent problem, Hint 3 disabled)"}
DEBUG: Keep the inner square intact (Repeat 4, 90°) and verify outer repeats × 30° = 360°.
WE: 4-Fold Rotated Triangle Rosette :: Inner loop: Repeat 3 { Forward 60; Turn Left 120° } draws one closed triangle. / Outer rotation: Turn Left 90° rotates the starting heading by a quarter turn. / Outer loop: Repeat 4 runs the inner triangle 4 times (4 × 90° = 360°, 4 × 3 = 12 total lines). :: Nested loops separate "what shape to draw" (inner) from "how many rotated copies" (outer).
EXPLAIN: If you change the outer Repeat count to 8, what outer turn angle keeps full 360° symmetry, and how many total lines will be drawn?  | LABEL: Formative Reflection (Self-Check / Teacher Discussion — Not Auto-Scored)
PRED: The starter runs the outer loop 6 times with a 30° turn (180° total, 24 lines). Each square already ends back at (0, 0). How many outer repeats of 30° finish a full 360° turn?
HINTS: Each outer iteration rotates the square by 30°. Currently 6 × 30° = 180°, covering only half the circle. || Solve k × 30° = 360° to find the required outer loop count k. || Change the outer Repeat count from 6 to 12 so all 12 rotated squares (48 segments) complete the 360° rosette.
CULT: null | ALIGN: {"status":"pending-verification","framework":"NaCCA SHS Computing; Cambridge 0478 IGCSE; Cambridge 9618 AS & A Level","topicArea":"Nested iteration, rotational symmetry, and loop-count complexity (outer × inner)","note":"Pending verification against official NaCCA and Cambridge syllabus documents; n

=== art-advanced-star-polygon
OBJ: 0:Generalise the polygon turning theorem to star polygons: turn = (k × 360°) ÷ n. | 1:Explain why gcd(n, k) = 1 visits all n distinct vertices in one continuous star, whereas gcd(n, k) = d > 1 closes early after n ÷ d vertices and retraces repeated vertices d times.
PRE: Regular polygon turning theorem (360° ÷ n). | Pen Up / Go To / Pen Down positioning.
MAP: [["construction","conceptual","transfer","formative-reflection"],["construction","conceptual","transfer","formative-reflection"]]
CC q: Why does Repeat 6 with Turn Right 120° (k = 2, n = 6) fail to draw a single 6-pointed star, whereas {5/2} draws a complete 5-pointed star?
  *0[169] Because gcd(6, 2) = 2 > 1, so the path closes early after 6 ÷ 2 = 3 distinct vertices and retraces the same triangle twice; gcd(5, 2) = 1 visits all 5 distinct vertices.
   1[31] Because 120° is not an integer.
   2[37] Because Turn Right cannot draw stars.
   3[47] Because 6-sided shapes cannot cross themselves.
  expl: When gcd(n, k) = d > 1, the loop closes after n ÷ d vertices and retraces them d times. Coprime pairs gcd(n, k) = 1 visit all n distinct vertices in one continuous star. | assesses [ 0, 1 ]
TC: Left-Turn Five-Pointed Star (+720° Anticlockwise) | Draw a 5-pointed star (side 130) turning LEFT so signed Net Turn reaches +720°, without Hint 3. | assesses [ 0, 1 ] | goal {"minSegments":5,"maxSegments":5,"recommendedRepeat":true,"requireClosedShape":true,"expectedNetTurnDegrees":720,"requireEqualSides":true,"requireEqualTurns":true,"requireStarCrossing":true,"minBoundingWidth":120}
DISC: {"exactAnswerPaths":["progressiveHints[2]"],"nonDisclosingControls":["experimentHint","debugTip","workedExample"],"resetClearsDisclosureForSameProject":false,"independentTransferPath":"transferChallenge (fresh equivalent problem, Hint 3 disabled)"}
DEBUG: Turn Right records a negative signed Net Turn (starter shows −360°). Verify the Net Turn readout reaches −720° (magnitude 720°, two full clockwise turns) and that all 5 edges cross cleanly.
WE: Eight-Pointed Star Polygon ({8/3}) :: Choose k = 3 full rotations (3 × 360° = 1080°), because 3 and 8 share no common factor. / Compute turn angle: 1080° ÷ 8 = 135°. / Repeat 8 { Forward 110; Turn Right 135° } traces an 8-pointed star in one continuous path. :: When gcd(n, k) = 1 (with 1 < k < n/2), turning (k × 360°) ÷ n visits all n distinct vertices in one continuous {n/k} star. When gcd(n, k) = d > 1, the path closes after n ÷ d vertices and repeats those same vertices d times.
EXPLAIN: For a 7-pointed star, 2 full turns give 720° ÷ 7 ≈ 102.9° ({7/2}) and 3 full turns give 1080° ÷ 7 ≈ 154.3° ({7/3}). Why are there two distinct 7-pointed stars?  | LABEL: Formative Reflection (Self-Check / Teacher Discussion — Not Auto-Scored)
PRED: The starter turns right 72° five times (360° total — a pentagon). Before running, compute the turn angle needed for 2 full rotations (720°) in 5 steps.
HINTS: Notice the challenge check says a pentagon only turns 360° and its edges do not cross. || Divide 2 full rotations (720°) by 5 points to find the exterior turning angle of a 5-pointed star. || Change Turn Right 72° inside the Repeat 5 block to Turn Right 144° (5 × 144° = 720°).
CULT: null | ALIGN: {"status":"pending-verification","framework":"NaCCA SHS Mathematics / Computing; Cambridge 0478 IGCSE; Cambridge 9618 AS & A Level","topicArea":"Generalised turning angles (k × 360° ÷ n), coprime ratios gcd(n, k) = 1, and iterative geometry","note":"Pending verification against official NaCCA and Ca

=== art-advanced-adinkra-sunburst
OBJ: 0:Compose an equilateral triangle loop (Repeat 3, 120°) inside a 12-fold outer rotation loop (30°). | 1:Distinguish positional closure at (0, 0) (achieved after every single triangle) from full 360° heading and rotational completion (12 × 30° = 360°, 36 total segments).
PRE: Completed Nested-Loop Geometric Rosette. | Equilateral triangle exterior angle (120°) and 360° rotational symmetry.
MAP: [["construction","conceptual","transfer","formative-reflection"],["construction","conceptual","transfer","formative-reflection"]]
CC q: In Golden Sunburst Rosette, each inner triangle returns to (0, 0) in 3 segments. How many total segments are drawn when 12 triangles rotate by 30° each to complete 360°?
   0[21] 15 segments (12 + 3).
  *1[98] 36 segments (12 outer repeats × 3 inner triangle sides = 36, with 12 × 30° = 360° outer rotation).
   2[20] 18 segments (6 × 3).
   3[21] 48 segments (12 × 4).
  expl: Nested loop count multiplies: 12 outer rotations × 3 inner triangle sides = 36 segments, while 12 × 30° = 360° completes the full sunburst ring. | assesses [ 0, 1 ]
TC: 9-Fold Triangle Sunburst (40° Outer Turn) | Compose a 9-fold equilateral-triangle sunburst (outer turn 40°, 27 segments total) so outer repeats × 40° = 360°, without Hint 3. | assesses [ 0, 1 ] | goal {"minSegments":27,"requireRepeat":true,"requireRosettePattern":true,"minDistinctVertices":10,"minBoundingWidth":120,"minBoundingHeight":120}
DISC: {"exactAnswerPaths":["progressiveHints[2]"],"nonDisclosingControls":["experimentHint","debugTip","workedExample"],"resetClearsDisclosureForSameProject":false,"independentTransferPath":"transferChallenge (fresh equivalent problem, Hint 3 disabled)"}
DEBUG: Keep the inner loop at Repeat 3 with 120° turns. Make sure the outer loop reaches 360° at 30° per turn.
WE: 6-Fold Rotated Square Burst :: Inner loop: Repeat 4 { Forward 60; Turn Left 90° } draws one square. / Outer step: Turn Left 60° rotates each copy by one-sixth of a full circle. / Outer loop: Repeat 6 completes 6 × 60° = 360° with 6 × 4 = 24 segments. :: Any inner closed polygon can be turned into a k-fold rosette by rotating 360° ÷ k after each copy.
EXPLAIN: Why do 12 triangles turned by 30° form a balanced 12-point ring around the center, and how many lines do they draw?  | LABEL: Formative Reflection (Self-Check / Teacher Discussion — Not Auto-Scored)
PRED: The starter runs 6 outer repeats of 30° (180°, 18 lines). Each triangle already closes at (0, 0). How many outer repeats finish a full 360° turn, and how many lines draw?
HINTS: With 6 outer repeats of 30°, the triangles cover only 180° (half the circle) and draw 6 × 3 = 18 lines. || Compute 360° ÷ 30° to find the full outer repeat count, and multiply by 3 sides per triangle to check total lines. || Change the outer Repeat count from 6 to 12 so 12 × 30° = 360° and 12 × 3 = 36 lines complete the rosette.
CULT: {"kind":"original-geometric-inspired","statement":"Original geometric sunburst pattern created for coding practice; not a historical Adinkra symbol and no specific cultural source is claimed."} | ALIGN: {"status":"pending-verification","framework":"NaCCA SHS Computing; Cambridge 0478 IGCSE; Cambridge 9618 AS & A Level","topicArea":"Nested iteration, rotational composition, and quantitative trace prediction","note":"Pending verification against official NaCCA and Cambridge syllabus documents; no ind
```
