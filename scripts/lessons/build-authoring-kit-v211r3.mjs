/**
 * Reproducible, portable builder for GAM EDU Interactive Lesson Authoring Kit v2.11r3
 * (Phase B Consolidated Corrective Iteration 2).
 *
 * - Preserves v2.11 and v2.11r2 archives and all historical v2.4–v2.10r2 kit resources unchanged.
 * - Uses forward-slash ('/') ZIP entry paths exclusively (0 backslash, absolute, or '..' entries).
 * - Recomputes MANIFEST.json, CHECKSUMS.sha256, and raw .zip.sha256 sidecar deterministically.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const AUDIT_DIR = path.join(ROOT, 'docs', 'audit', '2026-12-17');
const SRC_ZIP = path.join(AUDIT_DIR, 'GAM-EDU-Interactive-Lesson-Authoring-Kit-v2.11r2.zip');
const OUT_ZIP = path.join(AUDIT_DIR, 'GAM-EDU-Interactive-Lesson-Authoring-Kit-v2.11r3.zip');
const OUT_SHA = `${OUT_ZIP}.sha256`;

function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

// Minimal deterministic ZIP reader (supports stored=0 & deflate=8 entries)
function readZipEntries(zipBuf) {
  let eocd = -1;
  for (let i = zipBuf.length - 22; i >= Math.max(0, zipBuf.length - 65558); i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Invalid ZIP: EOCD not found.');
  const totalEntries = zipBuf.readUInt16LE(eocd + 10);
  const cdOffset = zipBuf.readUInt32LE(eocd + 16);
  const entries = new Map();
  let pos = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (zipBuf.readUInt32LE(pos) !== 0x02014b50) throw new Error('Invalid central directory header.');
    const method = zipBuf.readUInt16LE(pos + 10);
    const compSize = zipBuf.readUInt32LE(pos + 20);
    const nameLen = zipBuf.readUInt16LE(pos + 28);
    const extraLen = zipBuf.readUInt16LE(pos + 30);
    const commentLen = zipBuf.readUInt16LE(pos + 32);
    const localOffset = zipBuf.readUInt32LE(pos + 42);
    const name = zipBuf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8').replace(/\\/g, '/');
    pos += 46 + nameLen + extraLen + commentLen;

    const lNameLen = zipBuf.readUInt16LE(localOffset + 26);
    const lExtraLen = zipBuf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const compData = zipBuf.subarray(dataStart, dataStart + compSize);
    let data;
    if (method === 0) {
      data = Buffer.from(compData);
    } else if (method === 8) {
      data = zlib.inflateRawSync(compData);
    } else {
      throw new Error(`Unsupported ZIP compression method ${method} for ${name}`);
    }
    if (!name.endsWith('/')) {
      entries.set(name, data);
    }
  }
  return entries;
}

// CRC-32 table
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Deterministic ZIP writer (fixed DOS timestamp 2026-12-18 00:00:00, forward-slash UTF-8 paths)
function writeZipEntries(entriesMap) {
  const names = [...entriesMap.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const localParts = [];
  const cdParts = [];
  let offset = 0;
  const dosTime = 0x0000;
  const dosDate = ((2026 - 1980) << 9) | (12 << 5) | 18;

  for (const name of names) {
    if (name.includes('\\') || name.startsWith('/') || name.includes('..')) {
      throw new Error(`Non-portable ZIP path rejected: ${name}`);
    }
    const raw = entriesMap.get(name);
    const nameBuf = Buffer.from(name, 'utf8');
    const comp = zlib.deflateRawSync(raw, { level: 9 });
    const useDeflate = comp.length < raw.length;
    const payload = useDeflate ? comp : raw;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(raw);

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0x0800, 6); // UTF-8
    lh.writeUInt16LE(method, 8);
    lh.writeUInt16LE(dosTime, 10);
    lh.writeUInt16LE(dosDate, 12);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(payload.length, 18);
    lh.writeUInt32LE(raw.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);

    localParts.push(lh, nameBuf, payload);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt16LE(dosTime, 12);
    cd.writeUInt16LE(dosDate, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(payload.length, 20);
    cd.writeUInt32LE(raw.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offset, 42);

    cdParts.push(cd, nameBuf);
    offset += lh.length + nameBuf.length + payload.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(names.length, 8);
  eocd.writeUInt16LE(names.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

const EXAMPLE_LESSON = {
  lessonId: 'phase-b-visual-execution-pilot-lesson',
  schemaVersion: '1.0',
  meta: {
    title: 'Step 5H Phase B — Shared Visual Execution Pilot Lesson (Python & Pseudocode)',
    topic: 'Counted Accumulator Loops and Step-by-Step Execution Tracing',
    curriculum: 'cambridge',
    class: 'JHS 3 / IGCSE 0478',
    subject: 'Computer Science',
    term: 1,
    contentStandard: 'Cambridge IGCSE 0478 / NaCCA JHS Computing — Iteration & Trace Tables',
    indicators: ['CS-LOOP-TRACE-01'],
    narrationWordCount: 65,
    estimatedNarrationMinutes: 1,
    estimatedTotalMinutes: 8,
  },
  learningOutcomes: [
    'Predict how an accumulator variable updates after each iteration of a counted loop.',
    'Compare step-by-step execution traces across Python 3 and Cambridge Pseudocode.',
  ],
  pronunciationGuide: [],
  vocabulary: [
    {
      term: 'Accumulator',
      studentFriendlyMeaning: 'A variable that keeps a running total as a loop repeats.',
      pronunciationNote: 'uh-KYOO-myoo-lay-ter',
      firstUsedInSlide: 'vex-s01',
    },
  ],
  misconceptionsAddressed: [
    {
      misconception: 'Assuming the loop counter stops at the upper bound without adding the final value, or confusing iteration 1 with iteration 2.',
      slideId: 'vex-s01',
      howAddressed: 'Learners predict Total after the first loop addition before inspecting the revealed trace frame.',
    },
  ],
  slides: [
    {
      id: 'vex-s01',
      order: 1,
      title: 'Predict & Trace Counted Accumulator Loop',
      purpose: 'Practice predicting accumulator state before stepping through the execution trace in Python 3 and Cambridge Pseudocode.',
      onScreenText: [
        'Trace how Total starts at 0 and adds I on each pass through the loop.',
        'Submit your prediction at the checkpoint before inspecting the revealed state.',
      ],
      visual: {
        type: 'svg',
        description: 'Accumulator loop flow diagram showing Total initialised to 0 and updated across iterations 1, 2, and 3.',
        labels: ['Total = 0', 'Add I (1, 2, 3)', 'Output 6'],
        altText: 'Diagram of a counted loop accumulating 1 + 2 + 3 into Total = 6.',
        svgCode: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 120" role="img" aria-label="Counted accumulator loop flow"><rect x="12" y="34" width="110" height="48" rx="10" fill="#eef2ff" stroke="#4f46e5" stroke-width="2"/><text x="67" y="63" text-anchor="middle" font-size="13" font-family="sans-serif" fill="#1e1b4b">Total = 0</text><rect x="154" y="34" width="124" height="48" rx="10" fill="#ecfeff" stroke="#0891b2" stroke-width="2"/><text x="216" y="63" text-anchor="middle" font-size="13" font-family="sans-serif" fill="#164e63">Total += I (1..3)</text><rect x="308" y="34" width="100" height="48" rx="10" fill="#ecfdf5" stroke="#059669" stroke-width="2"/><text x="358" y="63" text-anchor="middle" font-size="13" font-family="sans-serif" fill="#064e3b">Output 6</text><path d="M122 58 L154 58 M278 58 L308 58" stroke="#475569" stroke-width="2"/></svg>',
        imagePrompt: null,
      },
      narration: {
        ttsStyleInstruction: 'Clear, encouraging Ghanaian classroom explanation.',
        script: 'Before you run this counted loop, trace the accumulator carefully. Start with Total equal to zero, then predict what Total holds immediately after the first loop addition when I is one.',
        estSeconds: 18,
        pauseCues: ['Pause before clicking Check Prediction.'],
      },
      keyIdeas: [
        'Each trace frame shows variable values immediately after the highlighted line executes.',
        'Python visual traces are formative practice diagnostics and do not award summative mastery.',
      ],
      indicatorIds: ['CS-LOOP-TRACE-01'],
      askTeacherContext: {
        summary: 'Counted accumulator loop summing 1 + 2 + 3 in Python 3 and Cambridge Pseudocode.',
        seedFaqs: [
          {
            q: 'Why does range(1, 4) stop at 3 in Python?',
            a: 'In Python, range(1, 4) starts at 1 and stops before 4, producing 1, 2, and 3.',
          },
        ],
        outOfScopeRule: 'Stay focused on tracing loops, variables, and accumulators.',
      },
      teacherNote: 'Use the per-language prediction checkpoints to verify learners trace iteration 1 before seeing iteration 2.',
      interactive: [
        {
          id: 'vex-act-01-accumulator',
          engine: 'code-playground',
          schemaVersion: 1,
          minEngineVersion: '1.1.0',
          title: 'Step-by-Step Accumulator Trace',
          instructions: 'Run the program with Visual Trace enabled, step to the checkpoint, and predict Total after the first loop addition.',
          accessibilityLabel: 'Interactive Python and Pseudocode visual execution tracer',
          fallbackText: 'Loop sums 1 + 2 + 3: after iteration 1 Total=1, after iteration 2 Total=3, after iteration 3 Total=6.',
          languages: ['python', 'pseudocode'],
          pythonStarter: 'total = 0\nfor i in range(1, 4):\n    total = total + i\nprint(total)\n',
          pseudocodeStarter: 'DECLARE Total : INTEGER\nDECLARE I : INTEGER\nTotal <- 0\nFOR I <- 1 TO 3\nTotal <- Total + I\nNEXT I\nOUTPUT Total\n',
          enableVisualTrace: true,
          predictionCheckpoints: {
            python: {
              id: 'vex-cp-py-1',
              targetStepIndex: 2,
              targetLine: 3,
              prompt: 'What will total equal immediately after the first loop addition (i = 1)?',
              variableName: 'total',
              expectedValue: '1',
              hint: 'Before line 3 runs for the first time, total is 0 and i is 1. Compute 0 + 1.',
              interactionMode: 'deduction',
              matchMode: 'exact-numeric',
            },
            pseudocode: {
              id: 'vex-cp-ps-1',
              targetStepIndex: 4,
              targetLine: 5,
              prompt: 'What will Total equal immediately after the first loop addition (I = 1)?',
              variableName: 'total',
              expectedValue: '1',
              hint: 'Before line 5 runs for the first time, Total is 0 and I is 1. Compute 0 + 1.',
              interactionMode: 'deduction',
              matchMode: 'exact-numeric',
            },
          },
        },
      ],
    },
  ],
  checkpoints: [
    {
      id: 'cp-loop-01',
      afterSlideId: 'vex-s01',
      retryRule: 'Review the trace table and try again.',
      items: [
        {
          id: 'cp-loop-01-q1',
          type: 'mcq',
          question: 'What final value is printed after the loop finishes summing 1, 2, and 3?',
          options: [
            { id: 'a', text: '3' },
            { id: 'b', text: '6' },
            { id: 'c', text: '10' },
          ],
          correctOptionId: 'b',
          explanation: 'The accumulator adds 1 + 2 + 3 = 6.',
          onWrong: [
            {
              optionId: 'a',
              hintText: '3 is the final value of the counter I, not the running Total.',
              misconceptionTargeted: 'Confusing loop counter with accumulator.',
            },
            {
              optionId: 'c',
              hintText: 'range(1, 4) stops at 3, so 4 is not added.',
              misconceptionTargeted: 'Off-by-one upper bound in Python range().',
            },
          ],
          indicatorId: 'CS-LOOP-TRACE-01',
          cognitiveLevel: 'Apply',
        },
      ],
    },
  ],
  masteryCheck: {
    passMark: 1,
    items: [
      {
        id: 'mc-loop-01-q1',
        type: 'mcq',
        question: 'If Total starts at 0 and the loop adds 1, 2, 3, what is Total after iteration 2?',
        options: [
          { id: 'a', text: '1' },
          { id: 'b', text: '3' },
          { id: 'c', text: '6' },
        ],
        correctOptionId: 'b',
        explanation: 'After iteration 1 Total is 1; adding 2 on iteration 2 gives 3.',
        onWrong: [
          {
            optionId: 'a',
            hintText: '1 is Total after iteration 1. Add the second counter value (2).',
            misconceptionTargeted: 'Stopping trace after iteration 1.',
          },
          {
            optionId: 'c',
            hintText: '6 is the final Total after iteration 3, not iteration 2.',
            misconceptionTargeted: 'Skipping intermediate loop state.',
          },
        ],
        indicatorId: 'CS-LOOP-TRACE-01',
        cognitiveLevel: 'Apply',
      },
    ],
  },
  summary: {
    recapScript: 'Tracing each statement after it executes helps you verify how loop counters and accumulators evolve step by step.',
    takeaways: [
      'Predict the next state before stepping forward to build independent tracing fluency.',
      'Use exact comparison policies matched to the learning objective.',
    ],
  },
  coverageMatrix: [
    {
      indicatorId: 'CS-LOOP-TRACE-01',
      slides: ['vex-s01'],
      checkpointItems: ['cp-loop-01-q1', 'mc-loop-01-q1'],
    },
  ],
  verifyFlags: [],
};

const ADDENDUM_MD = `# GAM EDU — Interactive Lesson Authoring Kit v2.11r3 Addendum (Step 5H Phase B — Corrective Iteration 2)

**Kit Version:** \`2.11r3\` (Corrected cumulative successor to \`2.11r2\`, resolving all C-12 blockers and High findings; preserves \`v2.4\`–\`v2.10r2\`, \`v2.11\`, and \`v2.11r2\` archives unchanged)
**Date:** \`2026-12-18\`
**Milestone:** Step 5H Phase B — Shared Visual Execution Foundation (Corrective Iteration 2)
**Canonical Hashing & Packaging:** UTF-8 (no BOM) with LF (\`\\n\`) line endings for text/JSON/Markdown; raw archive bytes + \`.sha256\` sidecar for \`.zip\`; portable forward-slash (\`/\`) ZIP entry paths.

---

## 1. Honest Runtime Scope & Trust Boundary (Formative vs Verified Assessment)
- **Architectural Trust Boundary (\`evidenceTrust\`):**
  - **Learner-generated Python traces (\`evidenceTrust: 'formative-untrusted'\`):** Executed inside the opaque-origin Pyodide sandbox in the same Python process as learner code. Same-process learner code can inspect or attempt to modify tracer closures/frames; therefore, Python visual traces are **untrusted formative educational diagnostics ONLY**. \`canAwardMasteryEvidence()\` ALWAYS returns \`false\` for Python traces, and first-try deductions yield \`formative-step-prediction\` (never verified summative mastery).
  - **Host-deterministic traces (\`evidenceTrust: 'host-deterministic'\`):** Pseudocode (\`pseudocode-runner.ts\`) and Art Studio (\`turtle-engine.ts\`) execute in host-controlled interpreters where learner code cannot mutate trace memory; in Phase B they are still used strictly for formative step-prediction practice.
  - **Sandbox isolation preserved unchanged:** Tracing runs inside the existing opaque-origin iframe + Web Worker with restrictive CSP and \`P2A-093\` bridge lockdown (11/11 capability probes blocked, 0 attacker contacts).
- **Python (\`src/lib/python-runner.ts\` + \`src/lib/coding-platform/python-trace-adapter.ts\`):**
  - True \`'after-line'\` snapshots across straight-line code AND function calls: caller's pending line stays intact across callees so \`r = dbl(4)\`, last-line \`r = fact(4)\`, \`add(nums)\`, and \`if pos(3):\` are snapshotted AFTER the call completes.
  - AST-driven loop & branch analysis (\`ast.parse\`): loop exit checks are never counted as extra iterations, nested loop counters reset per enclosing iteration, and \`branchTaken\` uses exact AST body line ranges (handling comment gaps, inline \`if\`, and calls in conditions).
  - Exception honesty: raising lines are not shown as completed, unwinding functions are not captioned \`"returned None"\`, and error frames carry their exact line number.
  - Clean learner view: skips internal comprehension (\`<listcomp>\`, etc.) and class-body frames; uses C-builtin \`str.__repr__\` without ever calling user \`__repr__\`.
  - Academy compatibility: strips trace sentinels from BOTH \`output\` and \`consoleOutput\`; preserves \`validation\` in the learner namespace; binary-search-trims trace payloads below output caps so valid large programs remain \`ok: true\` with honest \`status: 'truncated'\`; streams partial snapshots so timeout/cancel retain captured frames.
- **Cambridge Pseudocode (\`src/lib/pseudocode-runner.ts\`):**
  - \`runPseudocode(source, stdin, { captureTrace: true })\` traces \`DECLARE\`, \`CONSTANT\`, assignments, \`INPUT\`, \`OUTPUT\` (\`stdoutDelta\`), \`IF/ELSE\` (\`branch\`), inner \`FOR\`/\`WHILE\`/\`REPEAT\` iterations (\`loop-iter\`), \`PROCEDURE\`/\`FUNCTION\` calls & returns, recursion, and 1D/2D \`ARRAY\` snapshots.
- **Art Studio (\`src/lib/art-studio/turtle-engine.ts\`):**
  - \`buildArtVisualExecutionTrace(program, result)\` maps every frame to its 1-based line in \`emitPythonTurtleCode(program)\`, computes per-enclosing-repeat iteration counts (\`1 <= iteration <= maxIterationsHint\` across all nested repeats), and diffs frame 0 against \`createInitialTurtleState()\`.

---

## 2. Explicit Answer Comparison Policies & Attempt Tiering
- **Supported \`matchMode\` values (NO undocumented universal float tolerance):**
  - \`'exact-string'\`: exact case-sensitive string comparison.
  - \`'exact-numeric'\`: exact numeric representation equality (\`12\` === \`12\`, \`12.0\` !== \`12\`).
  - \`'numeric'\` / \`'numeric-equivalence'\`: lossless arbitrary-precision decimal equivalence (\`12\` == \`12.0\` == \`1.2e1\`, \`-0\` == \`0\`; rejects \`0.3\` vs \`0.30000000000000004\` and \`10000000000000000\` vs \`10000000000000001\`).
  - \`'strict-type'\`: exact trimmed token match (\`12\` !== \`12.0\` !== \`"12"\`).
  - \`'approximate-numeric'\`: explicitly configured approximate numeric comparison REQUIRING a non-negative \`numericTolerance\` (fails closed if omitted).
  - \`'boolean'\`: explicit \`True\`/\`False\` or \`true\`/\`false\` (rejects \`1\`/\`0\`).
  - \`'collection'\`: order- and case-preserving structured collection match accepting both Python \`'...'\` and \`"..."\` string quotes.
  - \`'auto'\` (default): infers policy from \`expectedValue\` without case-folding strings or applying silent float tolerance.
- **Attempt Tiering & Non-Disclosure:**
  - Unanswered deduction checkpoints clamp \`Step Forward\`, \`Play\`, \`Step Scrubber\`, \`End\` key, \`Low-Data Table\`, and \`onNarrationSync\`, and hide variables, iteration badges, and call-stack arguments at the locked step.
  - Correct answers after hints OR after any prior wrong attempt are classified as \`guided-completion\`, never \`independent-step-prediction\`.

---

## 3. Schema Validation, Production Gate & Authoring Example
- \`code-playground\` supports \`enableVisualTrace?: boolean\`, \`predictionCheckpoint?: PredictionCheckpoint\`, and per-language \`predictionCheckpoints?: { python?: PredictionCheckpoint; pseudocode?: PredictionCheckpoint }\`.
- All checkpoint fields are strictly type- and allowlist-validated (non-string \`expectedValue\`, non-integer \`targetStepIndex\`, unknown keys, or missing \`numericTolerance\` for \`approximate-numeric\` are rejected with clear errors).
- **Production Gate:** Using any Phase B key (\`enableVisualTrace\`, \`predictionCheckpoint\`, \`predictionCheckpoints\`) REQUIRES \`minEngineVersion >= "1.1.0"\`. Because \`productionVersion\` remains \`"1.0.0"\`, production publish validation rejects Phase B lessons unless \`allowDevOnlyEngines: true\` is explicitly passed.
- Complete schema-valid \`NarratedLesson\` example: \`v2.11/examples/phase-b-visual-execution-lesson.json\` (renders directly in \`NarratedLessonPlayer\` with accurate per-language checkpoints for both Python and Pseudocode).

---

## 4. Hard Binary Limits, Browser Coverage & Verified Commands
- Limits: \`500\` steps, \`24\` locals, \`120\` char preview, \`16\` stack depth, \`32\` collection items, \`200_000\` stdout chars, \`512 KiB\` (\`524_288\` bytes) UTF-8 trace payload (\`155_000\` byte stdout transport budget in Python), \`256 MiB\` Pyodide WASM ceiling, \`0\` AI credits, \`0\` Firestore writes.
- \`KIT-N1\` & \`SCHEMA-IM1\` remain CLOSED.
- Browser coverage (reported honestly and separately from physical devices): Chromium desktop/tablet/mobile-emulated viewports locally and in CI; real-Pyodide trace suite across Chromium, Firefox, and WebKit in CI job \`e2e-python-sandbox\`. Physical Safari/iOS and school-device testing are NOT equated with browser emulation.
- Verified commands:
  \`\`\`bash
  npx vitest run src/lib/coding-platform/visual-execution.oracle.test.ts src/components/coding-platform/VisualExecutionInspector.test.tsx
  node tests/e2e/harness/build.mjs
  npx playwright test -c playwright.engines.config.ts tests/e2e/engines/visual-execution-phase-b.spec.ts --project=desktop-chromium
  node scripts/audit/tsc-report.mjs --ratchet
  \`\`\`
`;

const SINGLE_FILE_REF = `# GAM EDU — Single-File Authoring Reference (v2.11r3 Cumulative — Phase B Corrective Iteration 2)

**Supersedes:** \`v2.11r2\` (preserved unchanged alongside \`v2.10r2\` and \`v2.11\`).
**Date:** \`2026-12-18\` | **Status:** Step 5H Phase B Corrective Iteration 2 candidate (pending independent Claude verification); Student Enrichment remains Under Construction.

## Implemented & Verified in v2.11r3
1. **Shared Visual Execution Contract (\`visual-execution.ts\` + \`VisualExecutionInspector.tsx\`):**
   - **Formative vs Verified Assessment Trust Boundary:** Python traces carry \`evidenceTrust: 'formative-untrusted'\` and are NEVER mastery-eligible (\`canAwardMasteryEvidence() === false\`); first-try deductions yield \`formative-step-prediction\`.
   - **Python (\`python-trace-adapter.ts\` + \`python-runner.ts\`):** True \`'after-line'\` timing across function calls, AST-driven loop counts & branch outcomes, accurate exception presentation, stripped \`output\` & \`consoleOutput\`, preserved Academy \`validation\`, binary-search payload budgeting keeping valid large programs \`ok: true\`, and streamed partial frames on timeout/cancel.
   - **Pseudocode (\`pseudocode-runner.ts\`):** 12/12 verified (\`FOR\`/\`WHILE\`/\`REPEAT\`, \`IF\`/\`ELSE\`, \`FUNCTION\`/\`PROCEDURE\`, recursion, arrays, errors, cap).
   - **Art Studio (\`turtle-engine.ts\`):** 100% Python line mapping + mathematically consistent per-enclosing-repeat iteration counts across all 9 guided projects + initial-state frame 0 diffing.
2. **Explicit Answer Matching & Attempt Tiering:**
   - Explicit policies: \`exact-string\`, \`exact-numeric\`, \`numeric\`/\`numeric-equivalence\` (lossless arbitrary-precision decimal, NO silent \`1e-9\` tolerance), \`strict-type\`, \`approximate-numeric\` (requires explicit \`numericTolerance\`), \`boolean\`, \`collection\` (accepts Python \`'...'\` and \`"..."\`), \`auto\`.
   - Wrong-attempt counting prevents retry guessing from earning \`independent-step-prediction\`.
3. **Strict Schema, Production Gate & Complete Example:**
   - \`v2.11/examples/phase-b-visual-execution-lesson.json\` is a complete \`NarratedLesson\` with per-language \`predictionCheckpoints\` (\`python\` step 2 / line 3, \`pseudocode\` step 4 / line 5), verified through the real \`NarratedLessonPlayer\`.
   - Phase B keys require \`minEngineVersion >= "1.1.0"\` (enforced by \`interactive-schema.ts\`; production gate preserved at \`1.0.0\`).
`;

const srcBuf = fs.readFileSync(SRC_ZIP);
const entries = readZipEntries(srcBuf);

// Replace ONLY the v2.11r3 updated files + MANIFEST.json + CHECKSUMS.sha256
entries.set('v2.11/examples/phase-b-visual-execution-lesson.json', Buffer.from(JSON.stringify(EXAMPLE_LESSON, null, 2) + '\n', 'utf8'));
entries.set('v2.11/AUTHORING_KIT_V211_ADDENDUM.md', Buffer.from(ADDENDUM_MD, 'utf8'));
entries.set('CHATGPT-SINGLE-FILE-REFERENCE-v2.11.md', Buffer.from(SINGLE_FILE_REF, 'utf8'));

// Update MANIFEST.json
const manifest = JSON.parse(entries.get('MANIFEST.json').toString('utf8'));
manifest.kitVersion = '2.11r3';
manifest.generatedAt = '2026-12-18';
manifest.milestone = 'Step 5H Phase B — Consolidated Corrective Iteration 2';
if (Array.isArray(manifest.files)) {
  const byPath = new Map(manifest.files.map((f) => [f.path, f]));
  for (const rel of ['v2.11/examples/phase-b-visual-execution-lesson.json', 'v2.11/AUTHORING_KIT_V211_ADDENDUM.md', 'CHATGPT-SINGLE-FILE-REFERENCE-v2.11.md']) {
    const buf = entries.get(rel);
    const rec = byPath.get(rel);
    if (rec) {
      rec.bytes = buf.length;
      rec.sha256 = sha256Hex(buf);
    } else {
      manifest.files.push({ path: rel, bytes: buf.length, sha256: sha256Hex(buf) });
    }
  }
}
entries.set('MANIFEST.json', Buffer.from(JSON.stringify(manifest, null, 2) + '\n', 'utf8'));

// Rebuild CHECKSUMS.sha256 over all entries except CHECKSUMS.sha256 itself
entries.delete('CHECKSUMS.sha256');
const sortedNames = [...entries.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
const checksumLines = sortedNames.map((name) => `${sha256Hex(entries.get(name))}  ${name}`);
entries.set('CHECKSUMS.sha256', Buffer.from(checksumLines.join('\n') + '\n', 'utf8'));

const outZipBuf = writeZipEntries(entries);
fs.writeFileSync(OUT_ZIP, outZipBuf);
const outSha = sha256Hex(outZipBuf);
fs.writeFileSync(OUT_SHA, `${outSha}  GAM-EDU-Interactive-Lesson-Authoring-Kit-v2.11r3.zip\n`, 'utf8');

console.log(`Built ${path.basename(OUT_ZIP)}: ${entries.size} entries, ${outZipBuf.length} bytes`);
console.log(`SHA-256: ${outSha}`);
