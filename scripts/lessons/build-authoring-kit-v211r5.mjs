/**
 * Reproducible, portable builder for GAM EDU Interactive Lesson Authoring Kit v2.11r5
 * (Step 5H Phase B Final Consolidated Closure / H-04 — resolving C13-01 through C13-07
 *  and adding the 6-stage Educational Transfer Progression example lesson).
 *
 * - Preserves v2.11r4 and all historical v2.4–v2.11r3 archives unchanged.
 * - Uses forward-slash ('/') ZIP entry paths exclusively (0 backslash, absolute, or '..' entries).
 * - Recomputes MANIFEST.json, CHECKSUMS.sha256, and raw .zip.sha256 sidecar deterministically.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const AUDIT_DIR_KIT = path.join(ROOT, 'docs', 'audit', '2026-12-17');
const AUDIT_DIR_H04 = path.join(ROOT, 'docs', 'audit', '2026-12-19');
const SRC_ZIP = path.join(AUDIT_DIR_KIT, 'GAM-EDU-Interactive-Lesson-Authoring-Kit-v2.11r4.zip');
const OUT_ZIP = path.join(AUDIT_DIR_KIT, 'GAM-EDU-Interactive-Lesson-Authoring-Kit-v2.11r5.zip');
const OUT_SHA = `${OUT_ZIP}.sha256`;

function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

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
    const data = method === 0 ? Buffer.from(compData) : zlib.inflateRawSync(compData);
    if (!name.endsWith('/')) entries.set(name, data);
  }
  return entries;
}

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

function writeZipEntries(entriesMap) {
  const names = [...entriesMap.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const localParts = [];
  const cdParts = [];
  let offset = 0;
  const dosTime = 0x0000;
  const dosDate = ((2026 - 1980) << 9) | (12 << 5) | 19;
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
    lh.writeUInt16LE(0x0800, 6);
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
    title: 'Step 5H Phase B — Counted Accumulator Loops & Transfer Challenge (Python & Pseudocode)',
    topic: 'Counted Accumulator Loops, Step-by-Step Execution Tracing, and Real-World Transfer',
    curriculum: 'cambridge',
    class: 'JHS 3 / IGCSE 0478',
    subject: 'Computer Science',
    term: 1,
    contentStandard: 'Cambridge IGCSE 0478 / NaCCA JHS Computing — Iteration, Trace Tables, and Problem Transfer',
    indicators: ['CS-LOOP-TRACE-01', 'CS-LOOP-TRANSFER-02'],
    narrationWordCount: 285,
    estimatedNarrationMinutes: 3,
    estimatedTotalMinutes: 18,
  },
  learningOutcomes: [
    'Explain the three parts of an accumulator pattern: initialisation before the loop, update inside the loop, and output after the loop.',
    'Predict intermediate accumulator values before revealing execution trace frames in Python 3 and Cambridge Pseudocode.',
    'Transfer the accumulator pattern to an unfamiliar real-world problem (school canteen sales with an opening cash float).',
    'Diagnose and explain why resetting an accumulator inside a loop produces an incorrect total.',
  ],
  pronunciationGuide: [
    { term: 'Accumulator', phonetic: 'uh-KYOO-myoo-lay-ter', note: 'Stress on the second syllable.' },
    { term: 'Iteration', phonetic: 'ih-tuh-RAY-shun', note: 'One single pass through a loop body.' },
  ],
  vocabulary: [
    {
      term: 'Accumulator',
      studentFriendlyMeaning: 'A variable that starts at an initial value and keeps a running total as a loop repeats.',
      pronunciationNote: 'uh-KYOO-myoo-lay-ter',
      firstUsedInSlide: 'vex-s01',
    },
    {
      term: 'Initialisation',
      studentFriendlyMeaning: 'Setting a variable to its starting value before a loop begins.',
      pronunciationNote: 'ih-nish-uh-ly-ZAY-shun',
      firstUsedInSlide: 'vex-s01',
    },
    {
      term: 'Opening Float',
      studentFriendlyMeaning: 'The starting cash kept in a canteen box before the first sale of the day.',
      pronunciationNote: 'OH-puh-ning flote',
      firstUsedInSlide: 'vex-s05',
    },
  ],
  misconceptionsAddressed: [
    {
      misconception: 'Assuming the loop counter stops at the upper bound without adding the final value, or confusing the loop counter with the running total.',
      slideId: 'vex-s02',
      howAddressed: 'Learners predict total after iteration 1 before inspecting the revealed trace frame, with targeted feedback for common wrong answers.',
    },
    {
      misconception: 'Forgetting a non-zero starting value (opening float or starting points) when tracing an accumulator.',
      slideId: 'vex-s05',
      howAddressed: 'Learners trace a Ghanaian school canteen sales accumulator starting at GHc 15 and receive explicit feedback if they omit the opening float.',
    },
    {
      misconception: 'Initialising the accumulator inside the loop body instead of before the loop.',
      slideId: 'vex-s06',
      howAddressed: 'Learners compare a buggy inside-loop reset with the correct pattern and explain why prior iterations are overwritten.',
    },
  ],
  slides: [
    {
      id: 'vex-s01',
      order: 1,
      title: '1. Concept Introduction — What Is an Accumulator?',
      purpose: 'Introduce the three-part accumulator pattern using an everyday classroom analogy before writing code.',
      onScreenText: [
        'An accumulator is a variable that builds up a running total step by step inside a loop.',
        'Every accumulator needs three parts: (1) Initialise before the loop, (2) Update inside the loop, (3) Use or output after the loop.',
      ],
      visual: {
        type: 'svg',
        description: 'Three-stage accumulator pattern diagram: Initialise before loop -> Update each iteration -> Output final total.',
        labels: ['1. Initialise (Before Loop)', '2. Update (Inside Loop)', '3. Output (After Loop)'],
        altText: 'Diagram showing the three parts of an accumulator: initialisation before the loop, repeated addition inside the loop, and final output after the loop.',
        svgCode: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 460 120" role="img" aria-label="Three-part accumulator pattern"><rect x="10" y="30" width="130" height="56" rx="10" fill="#eef2ff" stroke="#4f46e5" stroke-width="2"/><text x="75" y="54" text-anchor="middle" font-size="12" font-family="sans-serif" fill="#1e1b4b">1. Initialise</text><text x="75" y="72" text-anchor="middle" font-size="11" font-family="sans-serif" fill="#4338ca">Before loop</text><rect x="165" y="30" width="130" height="56" rx="10" fill="#ecfeff" stroke="#0891b2" stroke-width="2"/><text x="230" y="54" text-anchor="middle" font-size="12" font-family="sans-serif" fill="#164e63">2. Update</text><text x="230" y="72" text-anchor="middle" font-size="11" font-family="sans-serif" fill="#0e7490">Each iteration</text><rect x="320" y="30" width="130" height="56" rx="10" fill="#ecfdf5" stroke="#059669" stroke-width="2"/><text x="385" y="54" text-anchor="middle" font-size="12" font-family="sans-serif" fill="#064e3b">3. Output</text><text x="385" y="72" text-anchor="middle" font-size="11" font-family="sans-serif" fill="#047857">After loop</text><path d="M140 58 L165 58 M295 58 L320 58" stroke="#475569" stroke-width="2"/></svg>',
        imagePrompt: null,
      },
      narration: {
        ttsStyleInstruction: 'Warm, clear Ghanaian classroom explanation.',
        script: 'Imagine collecting exercise books from each row in class. Before you start, your stack holds zero books. At each row, you add that row to your running total. In programming, a variable that keeps a running total like this is called an accumulator.',
        estSeconds: 18,
        pauseCues: ['Pause and ask learners to name another daily running total.'],
      },
      keyIdeas: [
        'Initialise the accumulator ONCE before the loop starts.',
        'Each pass through the loop reads the old total, adds the new amount, and stores the updated total.',
      ],
      indicatorIds: ['CS-LOOP-TRACE-01'],
      askTeacherContext: {
        summary: 'Concept introduction to the three-part accumulator pattern.',
        seedFaqs: [
          {
            q: 'Does an accumulator always have to start at 0?',
            a: 'Not always! When summing from scratch it starts at 0, but when there is already a starting amount (like an opening cash float) it starts at that value.',
          },
        ],
        outOfScopeRule: 'Stay focused on accumulators, loops, and tracing.',
      },
      teacherNote: 'Connect the accumulator concept to everyday running totals before introducing code syntax.',
    },
    {
      id: 'vex-s02',
      order: 2,
      title: '2. Worked Demonstration — Trace Total = Total + I',
      purpose: 'Demonstrate step-by-step execution tracing in Python 3 and Cambridge Pseudocode with a first-iteration prediction checkpoint.',
      onScreenText: [
        'Trace how Total starts at 0 and adds I on each pass (1, 2, 3).',
        'Predict Total immediately after the first loop addition before inspecting the revealed trace frame.',
      ],
      visual: {
        type: 'svg',
        description: 'Worked demonstration trace flow showing Total = 0 -> Total += I (1, 2, 3) -> Output 6.',
        labels: ['Total = 0', 'Add I (1, 2, 3)', 'Output 6'],
        altText: 'Diagram of a counted loop accumulating 1 + 2 + 3 into Total = 6.',
        svgCode: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 120" role="img" aria-label="Counted accumulator loop flow"><rect x="12" y="34" width="110" height="48" rx="10" fill="#eef2ff" stroke="#4f46e5" stroke-width="2"/><text x="67" y="63" text-anchor="middle" font-size="13" font-family="sans-serif" fill="#1e1b4b">Total = 0</text><rect x="154" y="34" width="124" height="48" rx="10" fill="#ecfeff" stroke="#0891b2" stroke-width="2"/><text x="216" y="63" text-anchor="middle" font-size="13" font-family="sans-serif" fill="#164e63">Total += I (1..3)</text><rect x="308" y="34" width="100" height="48" rx="10" fill="#ecfdf5" stroke="#059669" stroke-width="2"/><text x="358" y="63" text-anchor="middle" font-size="13" font-family="sans-serif" fill="#064e3b">Output 6</text><path d="M122 58 L154 58 M278 58 L308 58" stroke="#475569" stroke-width="2"/></svg>',
        imagePrompt: null,
      },
      narration: {
        ttsStyleInstruction: 'Clear, encouraging Ghanaian classroom explanation.',
        script: 'Now watch our worked example. Total starts at zero, and the loop adds I for one, two, and three. Before you step past line three, predict what Total holds immediately after the first addition when I is one.',
        estSeconds: 18,
        pauseCues: ['Pause before clicking Check Prediction.'],
      },
      keyIdeas: [
        'Each trace frame shows variable values immediately after the highlighted line executes.',
        'Python visual traces are formative practice diagnostics and never award verified summative mastery.',
      ],
      indicatorIds: ['CS-LOOP-TRACE-01'],
      askTeacherContext: {
        summary: 'Worked example summing 1 + 2 + 3 in Python 3 and Cambridge Pseudocode.',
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
          title: 'Worked Demo: Step-by-Step Accumulator Trace',
          instructions: 'Run the program with Visual Trace enabled, step to the checkpoint, and predict Total after the first loop addition.',
          accessibilityLabel: 'Interactive Python and Pseudocode visual execution tracer for worked accumulator example',
          fallbackText: 'Loop sums 1 + 2 + 3: after iteration 1 Total=1, after iteration 2 Total=3, after iteration 3 Total=6.',
          languages: ['python', 'pseudocode'],
          pythonStarter: 'total = 0\nfor i in range(1, 4):\n    total = total + i\nprint(total)\n',
          pseudocodeStarter: 'DECLARE Total : INTEGER\nDECLARE I : INTEGER\nTotal <- 0\nFOR I <- 1 TO 3\nTotal <- Total + I\nNEXT I\nOUTPUT Total\n',
          enableVisualTrace: true,
          predictionCheckpoints: {
            python: {
              id: 'vex-cp-py-1',
              questionVersion: 'v2',
              opportunityId: 'worked-demo',
              targetStepIndex: 2,
              targetLine: 3,
              prompt: 'What will total equal immediately after the first loop addition (i = 1)?',
              variableName: 'total',
              expectedValue: '1',
              hint: 'Before line 3 runs for the first time, total is 0 and i is 1. Compute 0 + 1.',
              interactionMode: 'deduction',
              matchMode: 'exact-numeric',
              misconceptions: [
                {
                  wrongValue: '0',
                  feedback: '0 is the starting value before line 3 runs. Add the current loop counter i to total.',
                },
                {
                  wrongValue: '3',
                  feedback: '3 is the value after the second pass. This checkpoint pauses immediately after the first pass.',
                },
                {
                  wrongValue: '6',
                  feedback: '6 is the final total after all passes finish. Predict the value right after the first pass.',
                },
              ],
            },
            pseudocode: {
              id: 'vex-cp-ps-1',
              questionVersion: 'v2',
              opportunityId: 'worked-demo',
              targetStepIndex: 4,
              targetLine: 5,
              prompt: 'What will Total equal immediately after the first loop addition (I = 1)?',
              variableName: 'total',
              expectedValue: '1',
              hint: 'Before line 5 runs for the first time, Total is 0 and I is 1. Compute 0 + 1.',
              interactionMode: 'deduction',
              matchMode: 'exact-numeric',
              misconceptions: [
                {
                  wrongValue: '0',
                  feedback: '0 is the starting value before line 5 runs. Add the current loop counter I to Total.',
                },
                {
                  wrongValue: '3',
                  feedback: '3 is Total after the second pass. Predict the value right after the first pass.',
                },
                {
                  wrongValue: '6',
                  feedback: '6 is the final Total after all passes finish. Predict the value right after the first pass.',
                },
              ],
            },
          },
        },
      ],
    },
    {
      id: 'vex-s03',
      order: 3,
      title: '3. Guided Experimentation — Change Start & Upper Bound',
      purpose: 'Encourage exploratory modification of the loop bounds and starting value without penalising exploration.',
      onScreenText: [
        'In the previous playground, try changing total = 0 to total = 10, or range(1, 4) to range(1, 5), and re-run with Visual Trace.',
        'Notice that when you edit starter code, the player switches to "Exploring modified program" so exploration is never misgraded against obsolete answers.',
      ],
      visual: {
        type: 'svg',
        description: 'Comparison table showing how changing start value or upper bound shifts the running total.',
        labels: ['Original: 0 + 1+2+3 = 6', 'Start at 10: 10 + 1+2+3 = 16', 'Bound to 4: 0 + 1+2+3+4 = 10'],
        altText: 'Diagram comparing three loop experiments: original total 6, starting at 10 gives 16, extending upper bound to 4 gives 10.',
        svgCode: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 460 120" role="img" aria-label="Guided experimentation outcomes"><rect x="10" y="24" width="136" height="72" rx="10" fill="#f8fafc" stroke="#64748b" stroke-width="2"/><text x="78" y="52" text-anchor="middle" font-size="11" font-family="sans-serif" fill="#0f172a">Original</text><text x="78" y="74" text-anchor="middle" font-size="11" font-family="sans-serif" fill="#475569">0 + 1+2+3 = 6</text><rect x="162" y="24" width="136" height="72" rx="10" fill="#fefce8" stroke="#ca8a04" stroke-width="2"/><text x="230" y="52" text-anchor="middle" font-size="11" font-family="sans-serif" fill="#713f12">Start = 10</text><text x="230" y="74" text-anchor="middle" font-size="11" font-family="sans-serif" fill="#854d0e">10 + 6 = 16</text><rect x="314" y="24" width="136" height="72" rx="10" fill="#f0fdf4" stroke="#16a34a" stroke-width="2"/><text x="382" y="52" text-anchor="middle" font-size="11" font-family="sans-serif" fill="#14532d">Upper = 4</text><text x="382" y="74" text-anchor="middle" font-size="11" font-family="sans-serif" fill="#15803d">0 + 1..4 = 10</text></svg>',
        imagePrompt: null,
      },
      narration: {
        ttsStyleInstruction: 'Encouraging inquiry-focused tone.',
        script: 'Good programmers test "what if" questions. What happens if Total starts at ten instead of zero? Every single trace frame shifts up by ten! Safe exploration lets you test ideas freely before tackling an independent challenge.',
        estSeconds: 16,
        pauseCues: ['Encourage learners to predict the shifted total before editing.'],
      },
      keyIdeas: [
        'Exploratory learning is distinct from independent prediction and is never penalised.',
        'Changing the initial value shifts every subsequent accumulator state by the same offset.',
      ],
      indicatorIds: ['CS-LOOP-TRACE-01'],
      askTeacherContext: {
        summary: 'Guided experimentation with initial value and loop upper bound.',
        seedFaqs: [
          {
            q: 'Why did the checkpoint pause grading when I edited the code?',
            a: 'Editing the code changes the program output, so the old starter answer key no longer applies. You can explore freely and click Restore Starter whenever you want to return.',
          },
        ],
        outOfScopeRule: 'Stay focused on loop experimentation and trace tables.',
      },
      teacherNote: 'Allow 2–3 minutes for learners to experiment with different initial values and bounds.',
    },
    {
      id: 'vex-s04',
      order: 4,
      title: '4. Independent Practice — Fixed-Step Quiz Points',
      purpose: 'Provide a fresh independent prediction opportunity with a non-zero starting value and constant increment.',
      onScreenText: [
        'A quiz team starts with 2 bonus points and earns 3 points in each of 3 rounds.',
        'Trace the program independently and predict Points immediately after Round 2.',
      ],
      visual: {
        type: 'svg',
        description: 'Quiz points accumulator starting at 2 and adding 3 per round across 3 rounds.',
        labels: ['Start: 2', 'Round 1: 5', 'Round 2: ?', 'Round 3: 11'],
        altText: 'Number line showing quiz points starting at 2, rising to 5 after round 1, a question mark after round 2, and 11 after round 3.',
        svgCode: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 460 110" role="img" aria-label="Quiz points accumulator progression"><rect x="10" y="30" width="95" height="48" rx="8" fill="#eef2ff" stroke="#4f46e5" stroke-width="2"/><text x="57" y="59" text-anchor="middle" font-size="12" font-family="sans-serif" fill="#1e1b4b">Start: 2</text><rect x="125" y="30" width="95" height="48" rx="8" fill="#ecfeff" stroke="#0891b2" stroke-width="2"/><text x="172" y="59" text-anchor="middle" font-size="12" font-family="sans-serif" fill="#164e63">R1: 2+3=5</text><rect x="240" y="30" width="95" height="48" rx="8" fill="#fef3c7" stroke="#d97706" stroke-width="2"/><text x="287" y="59" text-anchor="middle" font-size="12" font-family="sans-serif" fill="#78350f">R2: ?</text><rect x="355" y="30" width="95" height="48" rx="8" fill="#ecfdf5" stroke="#059669" stroke-width="2"/><text x="402" y="59" text-anchor="middle" font-size="12" font-family="sans-serif" fill="#064e3b">R3: 11</text></svg>',
        imagePrompt: null,
      },
      narration: {
        ttsStyleInstruction: 'Calm, encouraging assessment tone.',
        script: 'Now try a fresh independent practice problem. A quiz team starts with two bonus points and earns three points in each of three rounds. Trace carefully and predict Points immediately after round two.',
        estSeconds: 16,
        pauseCues: ['Let learners solve without hints first.'],
      },
      keyIdeas: [
        'This activity is a distinct independent prediction opportunity from the worked example.',
        'Remember to include the starting value (2) before adding each round.',
      ],
      indicatorIds: ['CS-LOOP-TRACE-01'],
      askTeacherContext: {
        summary: 'Independent practice tracing a fixed-step accumulator starting at 2.',
        seedFaqs: [
          {
            q: 'Does round_num get added to points here?',
            a: 'No! Look closely at the update line: it adds the constant 3 on every iteration, not the loop counter.',
          },
        ],
        outOfScopeRule: 'Stay focused on tracing accumulators.',
      },
      teacherNote: 'Check whether learners mistakenly add the loop counter instead of the constant 3.',
      interactive: [
        {
          id: 'vex-act-02-practice',
          engine: 'code-playground',
          schemaVersion: 1,
          minEngineVersion: '1.1.0',
          title: 'Independent Practice: Quiz Points Accumulator',
          instructions: 'Run with Visual Trace enabled, step to the checkpoint after Round 2, and predict Points without hints.',
          accessibilityLabel: 'Independent practice visual execution tracer for quiz points accumulator',
          fallbackText: 'Starts at 2; after Round 1 Points=5; after Round 2 Points=8; after Round 3 Points=11.',
          languages: ['python', 'pseudocode'],
          pythonStarter: 'points = 2\nfor round_num in range(1, 4):\n    points = points + 3\nprint(points)\n',
          pseudocodeStarter: 'DECLARE Points : INTEGER\nDECLARE RoundNum : INTEGER\nPoints <- 2\nFOR RoundNum <- 1 TO 3\nPoints <- Points + 3\nNEXT RoundNum\nOUTPUT Points\n',
          enableVisualTrace: true,
          predictionCheckpoints: {
            python: {
              id: 'vex-cp-py-practice',
              questionVersion: 'v1',
              opportunityId: 'independent-practice',
              targetStepIndex: 4,
              targetLine: 3,
              prompt: 'What will points equal immediately after Round 2 (round_num = 2)?',
              variableName: 'points',
              expectedValue: '8',
              hint: 'Start at 2, add 3 for Round 1 (5), then add 3 again for Round 2.',
              interactionMode: 'deduction',
              matchMode: 'exact-numeric',
              misconceptions: [
                {
                  wrongValue: '5',
                  feedback: '5 is points after Round 1 (2 + 3). This checkpoint pauses after Round 2.',
                },
                {
                  wrongValue: '6',
                  feedback: '2 × 3 = 6 counts the two rounds, but forgot the 2 starting bonus points!',
                },
                {
                  wrongValue: '11',
                  feedback: '11 is the final total after all 3 rounds. Predict the value right after Round 2.',
                },
              ],
            },
            pseudocode: {
              id: 'vex-cp-ps-practice',
              questionVersion: 'v1',
              opportunityId: 'independent-practice',
              targetStepIndex: 6,
              targetLine: 5,
              prompt: 'What will Points equal immediately after Round 2 (RoundNum = 2)?',
              variableName: 'points',
              expectedValue: '8',
              hint: 'Start at 2, add 3 for Round 1 (5), then add 3 again for Round 2.',
              interactionMode: 'deduction',
              matchMode: 'exact-numeric',
              misconceptions: [
                {
                  wrongValue: '5',
                  feedback: '5 is Points after Round 1 (2 + 3). This checkpoint pauses after Round 2.',
                },
                {
                  wrongValue: '6',
                  feedback: '2 × 3 = 6 counts the two rounds, but forgot the 2 starting bonus points!',
                },
                {
                  wrongValue: '11',
                  feedback: '11 is the final total after all 3 rounds. Predict the value right after Round 2.',
                },
              ],
            },
          },
        },
      ],
    },
    {
      id: 'vex-s05',
      order: 5,
      title: '5. Transfer Challenge — School Canteen Sales',
      purpose: 'Transfer the accumulator pattern to an unfamiliar practical Ghanaian school canteen scenario with an opening cash float.',
      onScreenText: [
        'At break time, the school canteen cash box starts with a GH₵ 15 opening float.',
        'Four students each buy a plate of waakye for GH₵ 12. Trace the canteen sales program and predict sales immediately after the 3rd plate is sold.',
      ],
      visual: {
        type: 'svg',
        description: 'School canteen cash box starting at GHc 15 and adding GHc 12 per plate across 4 plates.',
        labels: ['Float: GHc 15', '+GHc 12 per plate (4 plates)', 'Predict after Plate 3'],
        altText: 'Diagram of school canteen cash box starting with GHc 15 opening float and adding GHc 12 for each of 4 plates of waakye.',
        svgCode: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 460 120" role="img" aria-label="School canteen sales accumulator"><rect x="10" y="28" width="132" height="60" rx="10" fill="#fef3c7" stroke="#d97706" stroke-width="2"/><text x="76" y="54" text-anchor="middle" font-size="12" font-family="sans-serif" fill="#78350f">Opening Float</text><text x="76" y="74" text-anchor="middle" font-size="12" font-family="sans-serif" fill="#92400e">GHc 15</text><rect x="164" y="28" width="144" height="60" rx="10" fill="#ecfeff" stroke="#0891b2" stroke-width="2"/><text x="236" y="54" text-anchor="middle" font-size="12" font-family="sans-serif" fill="#164e63">Each Waakye Sale</text><text x="236" y="74" text-anchor="middle" font-size="12" font-family="sans-serif" fill="#0e7490">+ GHc 12 (Plates 1..4)</text><rect x="330" y="28" width="120" height="60" rx="10" fill="#ecfdf5" stroke="#059669" stroke-width="2"/><text x="390" y="54" text-anchor="middle" font-size="12" font-family="sans-serif" fill="#064e3b">Checkpoint</text><text x="390" y="74" text-anchor="middle" font-size="12" font-family="sans-serif" fill="#047857">After Plate 3 = ?</text><path d="M142 58 L164 58 M308 58 L330 58" stroke="#475569" stroke-width="2"/></svg>',
        imagePrompt: null,
      },
      narration: {
        ttsStyleInstruction: 'Engaging real-world Ghanaian school context.',
        script: 'Now apply what you know to a brand-new setting: the school canteen. The cash box starts the morning with a fifteen-cedi opening float. Four learners each buy a twelve-cedi plate of waakye. Trace the loop and predict the cash box total right after the third plate is sold.',
        estSeconds: 20,
        pauseCues: ['Remind learners not to forget the opening float.'],
      },
      keyIdeas: [
        'Transfer means applying the same accumulator pattern to a new real-world context with different numbers and variable names.',
        'Always check the initial value before counting iterations.',
      ],
      indicatorIds: ['CS-LOOP-TRANSFER-02'],
      askTeacherContext: {
        summary: 'Transfer challenge applying accumulators to school canteen sales with an opening float.',
        seedFaqs: [
          {
            q: 'Why does sales start at 15 instead of 0?',
            a: 'The canteen already had a GHc 15 opening float in the cash box for giving change before the first plate was sold.',
          },
        ],
        outOfScopeRule: 'Stay focused on modelling canteen sales with a counted accumulator.',
      },
      teacherNote: 'This transfer task tests whether learners genuinely apply the accumulator pattern rather than repeating 1+2+3.',
      interactive: [
        {
          id: 'vex-act-03-canteen-transfer',
          engine: 'code-playground',
          schemaVersion: 1,
          minEngineVersion: '1.1.0',
          title: 'Transfer Challenge: School Canteen Sales Accumulator',
          instructions: 'Run with Visual Trace enabled, step to the checkpoint immediately after Plate 3, and predict the cash box total (sales).',
          accessibilityLabel: 'Transfer challenge visual execution tracer for school canteen sales accumulator',
          fallbackText: 'Starts at GHc 15 float; Plate 1 -> 27, Plate 2 -> 39, Plate 3 -> 51, Plate 4 -> 63.',
          languages: ['python', 'pseudocode'],
          pythonStarter: 'sales = 15\nfor plate in range(1, 5):\n    sales = sales + 12\nprint(sales)\n',
          pseudocodeStarter: 'DECLARE Sales : INTEGER\nDECLARE Plate : INTEGER\nSales <- 15\nFOR Plate <- 1 TO 4\nSales <- Sales + 12\nNEXT Plate\nOUTPUT Sales\n',
          enableVisualTrace: true,
          predictionCheckpoints: {
            python: {
              id: 'vex-cp-py-transfer',
              questionVersion: 'v1',
              opportunityId: 'transfer-canteen',
              targetStepIndex: 6,
              targetLine: 3,
              prompt: 'What is in the canteen cash box (sales) immediately after the 3rd plate is sold (plate = 3)?',
              variableName: 'sales',
              expectedValue: '51',
              hint: 'Start with the GHc 15 opening float, then add GHc 12 three times: 15 + 12 + 12 + 12.',
              interactionMode: 'deduction',
              matchMode: 'exact-numeric',
              misconceptions: [
                {
                  wrongValue: '36',
                  feedback: 'You computed 3 × 12 = 36 for the three plates, but forgot the GHc 15 opening float already in sales before the loop started.',
                },
                {
                  wrongValue: '27',
                  feedback: '27 is sales after only 1 plate (15 + 12). Trace two more plates to reach plate = 3.',
                },
                {
                  wrongValue: '39',
                  feedback: '39 is sales after 2 plates (15 + 12 + 12). Add one more GHc 12 plate for iteration 3.',
                },
                {
                  wrongValue: '63',
                  feedback: '63 is the final total after all 4 plates. The checkpoint pauses right after plate 3.',
                },
              ],
            },
            pseudocode: {
              id: 'vex-cp-ps-transfer',
              questionVersion: 'v1',
              opportunityId: 'transfer-canteen',
              targetStepIndex: 8,
              targetLine: 5,
              prompt: 'What is in the canteen cash box (Sales) immediately after the 3rd plate is sold (Plate = 3)?',
              variableName: 'sales',
              expectedValue: '51',
              hint: 'Start with the GHc 15 opening float, then add GHc 12 three times: 15 + 12 + 12 + 12.',
              interactionMode: 'deduction',
              matchMode: 'exact-numeric',
              misconceptions: [
                {
                  wrongValue: '36',
                  feedback: 'You computed 3 × 12 = 36 for the three plates, but forgot the GHc 15 opening float already in Sales before the loop started.',
                },
                {
                  wrongValue: '27',
                  feedback: '27 is Sales after only 1 plate (15 + 12). Trace two more plates to reach Plate = 3.',
                },
                {
                  wrongValue: '39',
                  feedback: '39 is Sales after 2 plates (15 + 12 + 12). Add one more GHc 12 plate for iteration 3.',
                },
                {
                  wrongValue: '63',
                  feedback: '63 is the final total after all 4 plates. The checkpoint pauses right after Plate 3.',
                },
              ],
            },
          },
        },
      ],
    },
    {
      id: 'vex-s06',
      order: 6,
      title: '6. Higher-Order Reasoning — Spot the Inside-Loop Reset Bug',
      purpose: 'Develop debugging and explanation skills by contrasting correct initialisation with resetting the accumulator inside the loop.',
      onScreenText: [
        'A student wrote: for plate in range(1, 5): sales = 15; sales = sales + 12.',
        'Instead of GH₵ 63, the program prints GH₵ 27! Why did resetting sales = 15 inside the loop break the running total?',
      ],
      visual: {
        type: 'svg',
        description: 'Side-by-side comparison of buggy inside-loop reset (prints 27) versus correct before-loop initialisation (prints 63).',
        labels: ['Buggy: sales = 15 inside loop -> 27', 'Correct: sales = 15 before loop -> 63'],
        altText: 'Comparison diagram: placing sales = 15 inside the loop overwrites previous sales and outputs 27, whereas placing it before the loop accumulates to 63.',
        svgCode: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 460 120" role="img" aria-label="Inside-loop reset bug comparison"><rect x="10" y="20" width="210" height="80" rx="10" fill="#fef2f2" stroke="#dc2626" stroke-width="2"/><text x="115" y="46" text-anchor="middle" font-size="12" font-family="sans-serif" fill="#991b1b">Buggy (Inside Loop)</text><text x="115" y="68" text-anchor="middle" font-size="11" font-family="sans-serif" fill="#7f1d1d">Resets sales=15 each pass</text><text x="115" y="86" text-anchor="middle" font-size="11" font-family="sans-serif" fill="#b91c1c">Output: 27 (3 plates lost!)</text><rect x="240" y="20" width="210" height="80" rx="10" fill="#f0fdf4" stroke="#16a34a" stroke-width="2"/><text x="345" y="46" text-anchor="middle" font-size="12" font-family="sans-serif" fill="#14532d">Correct (Before Loop)</text><text x="345" y="68" text-anchor="middle" font-size="11" font-family="sans-serif" fill="#166534">Initialises sales=15 once</text><text x="345" y="86" text-anchor="middle" font-size="11" font-family="sans-serif" fill="#15803d">Output: 63 (All 4 plates)</text></svg>',
        imagePrompt: null,
      },
      narration: {
        ttsStyleInstruction: 'Reflective, analytical classroom tone.',
        script: 'Here is a classic bug even experienced coders make: putting sales equals fifteen inside the loop. Every time a new plate is sold, the cash box gets wiped back to fifteen before adding twelve, so only the very last sale survives. Always initialise an accumulator before the loop begins.',
        estSeconds: 20,
        pauseCues: ['Ask learners to explain the fix in their own words before completing the mastery check.'],
      },
      keyIdeas: [
        'Initialising an accumulator inside a loop erases all earlier iterations on every pass.',
        'Explaining WHY a trace fails demonstrates deeper understanding than memorising one output.',
      ],
      indicatorIds: ['CS-LOOP-TRACE-01', 'CS-LOOP-TRANSFER-02'],
      askTeacherContext: {
        summary: 'Debugging the inside-loop accumulator initialisation bug.',
        seedFaqs: [
          {
            q: 'How can a trace table help me spot an inside-loop reset bug?',
            a: 'In a trace table, you will immediately see the accumulator drop back to its starting value on iteration 2 instead of continuing to grow.',
          },
        ],
        outOfScopeRule: 'Stay focused on diagnosing loop and accumulator bugs.',
      },
      teacherNote: 'Use this slide for pair-share explanation before the mastery check.',
    },
  ],
  checkpoints: [
    {
      id: 'cp-loop-01',
      afterSlideId: 'vex-s02',
      retryRule: 'Review the worked trace table and try again.',
      items: [
        {
          id: 'cp-loop-01-q1',
          type: 'mcq',
          question: 'In the worked example (total = 0; for i in range(1, 4): total = total + i), what final value is printed?',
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
              hintText: '3 is the final value of the counter i, not the running total.',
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
    {
      id: 'cp-canteen-transfer',
      afterSlideId: 'vex-s05',
      retryRule: 'Re-check the opening float and the price per item, then try again.',
      items: [
        {
          id: 'cp-canteen-transfer-q1',
          type: 'mcq',
          question: 'A snack stall starts with a GH₵ 20 float and sells 3 meat pies at GH₵ 8 each using an accumulator loop. What is the final total?',
          options: [
            { id: 'a', text: 'GH₵ 24' },
            { id: 'b', text: 'GH₵ 36' },
            { id: 'c', text: 'GH₵ 44' },
          ],
          correctOptionId: 'c',
          explanation: 'Start with the GH₵ 20 float and add GH₵ 8 three times: 20 + 8 + 8 + 8 = GH₵ 44.',
          onWrong: [
            {
              optionId: 'a',
              hintText: 'GH₵ 24 is 3 × 8, which omits the GH₵ 20 opening float.',
              misconceptionTargeted: 'Omitting non-zero initial value in accumulator transfer.',
            },
            {
              optionId: 'b',
              hintText: 'GH₵ 36 adds only 2 meat pies (20 + 16). Count all 3 meat pies.',
              misconceptionTargeted: 'Off-by-one iteration count.',
            },
          ],
          indicatorId: 'CS-LOOP-TRANSFER-02',
          cognitiveLevel: 'Apply',
        },
      ],
    },
  ],
  masteryCheck: {
    passMark: 2,
    items: [
      {
        id: 'mc-loop-01-q1',
        type: 'mcq',
        question: 'If Total starts at 0 and a loop adds 1, 2, 3, what is Total after iteration 2?',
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
      {
        id: 'mc-loop-02-transfer',
        type: 'mcq',
        question: 'Transfer: A school library shelf already has 10 books. Each of 4 classes returns 5 books in a loop (books = books + 5). How many books are on the shelf immediately after the 2nd class returns its books?',
        options: [
          { id: 'a', text: '10' },
          { id: 'b', text: '15' },
          { id: 'c', text: '20' },
          { id: 'd', text: '30' },
        ],
        correctOptionId: 'c',
        explanation: 'Start with 10 books; after class 1 there are 15; after class 2 there are 20.',
        onWrong: [
          {
            optionId: 'a',
            hintText: '10 is either the starting count or 2 × 5 without the starting 10 books.',
            misconceptionTargeted: 'Forgetting starting accumulator value in transfer context.',
          },
          {
            optionId: 'b',
            hintText: '15 is the count after class 1. Add 5 more for class 2.',
            misconceptionTargeted: 'Off-by-one intermediate trace.',
          },
          {
            optionId: 'd',
            hintText: '30 is the final count after all 4 classes. The question asks for after class 2.',
            misconceptionTargeted: 'Jumping to final loop output.',
          },
        ],
        indicatorId: 'CS-LOOP-TRANSFER-02',
        cognitiveLevel: 'Analyze',
      },
      {
        id: 'mc-loop-03-reasoning',
        type: 'mcq',
        question: 'Higher-Order Reasoning: A student puts "sales = 15" INSIDE a 4-iteration loop before "sales = sales + 12". Why does the program print 27 instead of 63?',
        options: [
          { id: 'a', text: 'Because Python loops can only add numbers once.' },
          { id: 'b', text: 'Because resetting sales = 15 on every iteration erases the previous running total, keeping only the last pass (15 + 12 = 27).' },
          { id: 'c', text: 'Because range(1, 5) only runs once.' },
        ],
        correctOptionId: 'b',
        explanation: 'Placing initialisation inside the loop overwrites sales back to 15 on each iteration, so the previous plates are lost.',
        onWrong: [
          {
            optionId: 'a',
            hintText: 'Loops can add on every pass — look at what "sales = 15" does at the start of each pass.',
            misconceptionTargeted: 'Misattributing logic error to language limitation.',
          },
          {
            optionId: 'c',
            hintText: 'range(1, 5) runs 4 times (1, 2, 3, 4), but each pass resets sales to 15.',
            misconceptionTargeted: 'Confusing loop count with inside-loop reset.',
          },
        ],
        indicatorId: 'CS-LOOP-TRANSFER-02',
        cognitiveLevel: 'Evaluate',
      },
    ],
  },
  summary: {
    recapScript: 'An accumulator starts with an initial value before the loop, updates on every iteration, and holds the final running total after the loop finishes. Transferring this pattern to new problems like school canteen sales and spotting inside-loop reset bugs builds genuine independent mastery.',
    takeaways: [
      'Always initialise an accumulator BEFORE the loop, never inside it.',
      'Include any non-zero starting value (like an opening cash float) when tracing.',
      'Predict intermediate states before inspecting the revealed trace frame.',
    ],
  },
  coverageMatrix: [
    {
      indicatorId: 'CS-LOOP-TRACE-01',
      slides: ['vex-s01', 'vex-s02', 'vex-s03', 'vex-s04', 'vex-s06'],
      checkpointItems: ['cp-loop-01-q1', 'mc-loop-01-q1'],
    },
    {
      indicatorId: 'CS-LOOP-TRANSFER-02',
      slides: ['vex-s05', 'vex-s06'],
      checkpointItems: ['cp-canteen-transfer-q1', 'mc-loop-02-transfer', 'mc-loop-03-reasoning'],
    },
  ],
  verifyFlags: [],
};

const ADDENDUM_MD = `# GAM EDU — Interactive Lesson Authoring Kit v2.11r5 Addendum (Step 5H Phase B Final Closure / H-04)

**Kit Version:** \`2.11r5\` (Cumulative successor to \`2.11r4\`, resolving all seven C-13 findings C13-01 through C13-07 and upgrading the pilot example lesson with a 6-stage educational transfer progression; preserves \`v2.4\`–\`v2.11r4\` archives unchanged)
**Date:** \`2026-12-19\`
**Milestone:** Step 5H Phase B — Final Consolidated Engineering & Educational Closure (H-04)
**Canonical Hashing & Packaging:** UTF-8 (no BOM) with LF (\`\\n\`) line endings for text/JSON/Markdown; raw archive bytes + \`.sha256\` sidecar for \`.zip\`; portable forward-slash (\`/\`) ZIP entry paths.

---

## 1. Durable Learner-Scoped Assessment History & Terminology (C13-01, C13-05)
- **Stable Scoping Key:** Every checkpoint attempt history is keyed by:
  \`schoolId | learnerId | lessonId | activityId | runtime | checkpointId | questionVersion | opportunityId\`
  (built via \`buildDurableAssessmentKey\`).
- **Actual Storage Behaviour (Honest Contract):**
  - **Authenticated learners (school learners and independent subscribers):** Persisted in browser \`localStorage\` (prefix \`gam_edu:vex_cp_v2:\`) with a write-through in-memory cache so attempt history survives page reloads, navigation, and browser restarts on the same device without storing PII (no names, emails, or raw answers — only opaque key, attempt count, hint/disclosure flags, and timestamp).
  - **Anonymous / signed-out preview sessions:** Scoped to per-tab \`sessionStorage\` with a random session nonce so shared computers never contaminate signed-in learners.
  - **Shared-Computer Isolation (C13-01):** Learner A, Learner B (same school), and Learner C (different school) each receive distinct keys; signing out and signing in as another learner in the same browser tab never leaks or contaminates attempt history.
- **Formative Continuity vs Verified Mastery (Trust Boundary):**
  - Client-side persistence carries \`trustLevel: 'client-formative-cache'\` and supports formative continuity ONLY.
  - **Never treat client-controlled persistence as authoritative evidence of verified summative mastery.**
  - Python visual traces always emit \`evidenceTrust: 'formative-untrusted'\` (\`canAwardMasteryEvidence() === false\`).
- **Five Distinct Pedagogical States:**
  1. **Exploratory learning:** Modifying starter code/input suspends starter checkpoint grading (\`"Exploring modified program"\`) without penalty.
  2. **Guided practice (\`guided-completion\`):** Succeeding after a prior wrong attempt, hint, or answer disclosure on the same checkpoint opportunity.
  3. **Independent prediction (\`formative-step-prediction\`):** First-attempt correct prediction on a fresh checkpoint with zero hints/disclosures.
  4. **Independent reassessment:** Requires a genuinely new, authorised assessment opportunity (distinct \`opportunityId\` or \`questionVersion\`, or explicit \`startFreshCheckpointReassessment\`). Navigation \`Reset\`, \`Replay\`, \`Rerun\`, \`Restore Starter\`, component remounting, and page reloads NEVER erase prior wrong attempts or grant false independence.
  5. **Verified mastery:** Reserved strictly for server-verified or host-controlled summative pathways — never granted from client-side formative caches or untrusted Python traces.

---

## 2. Python Execution Semantics, Exception Fidelity & Numerical Bounds (C13-02, C13-03, C13-04, C13-07)
- **Exception Attribution (C13-02):** Verified across all 8 exception variants (bare \`raise\`, \`finally\` propagation, nested caller re-raise, \`with\`-statement \`__exit__\` returning \`False\` and \`True\`, new exception raised inside \`except\`, nested \`finally\` + re-raise, and genuine \`return\` before a subsequent module error).
- **Plain Run vs Traced Run \`__name__\` Consistency (C13-03):** Both plain Run and traced Run execute learner scripts with \`__name__ == '__main__'\`, matching standard CPython script execution so \`if __name__ == "__main__":\` behaves identically in both modes.
- **Clean Learner Namespace (C13-04):** The AST branch helper \`_gam_vex_br\` is injected into \`builtins\` only during traced \`exec()\` and removed in \`finally:\`; it never appears in \`globals()\`, \`dir()\`, or learner variable panels.
- **Bounded Exact BigInt Decimal Comparison & \`unsupported-range\` (C13-07):**
  - \`matchPredictionAnswer\` / \`compareExactDecimalWithinTolerance\` uses exact \`BigInt\` decimal arithmetic with inclusive tolerance bounds and preserves all existing boundary controls (128-char cap, 500-decade approximate scale span limit, adjacent unsafe exponent distinction).
  - When an approximate comparison exceeds the deliberate 500-decade resource bound, the evaluator returns the explicit tier \`'unsupported-range'\` (\`matched: false, unsupportedRange: true\`) — neither awarding mastery nor falsely marking a learner's answer mathematically incorrect.

---

## 3. Resilient Python Academy Editor & Connectivity Guidance (C13-06)
- **Local Version-Pinned Monaco Assets:** \`ResilientPythonEditor\` loads Monaco from locally served \`/vendor/monaco/vs\` (synced from \`monaco-editor@0.55.1\` at build time) rather than an external CDN, avoiding blocked-CDN indefinite spinners.
- **Bounded Timeout & Accessible Fallback:** If Monaco fails to load or exceeds the 8-second timeout (or when the learner clicks \`"Use basic editor now"\`), the editor cleanly transitions to a keyboard-accessible monospace \`<textarea>\` fallback (with Tab/Shift+Tab indentation), preserves all learner code, and provides an explicit \`"Retry rich editor"\` control.
- **Independent Pyodide Runtime Status:** Editor availability and Python execution availability are handled independently. When Pyodide is unreachable/offline, learners receive an honest connectivity notice (\`"Python runtime offline — you can keep editing your code and retry when connected"\`) with a \`"Retry Python"\` button while continuing to draft code uninterrupted. Do not claim full offline Python execution unless Pyodide assets are cached/verified locally.

---

## 4. Six-Stage Educational Transfer Progression & Misconception Feedback
- Authored lessons using Phase B Visual Execution SHOULD follow the 6-stage progression demonstrated in \`v2.11/examples/phase-b-visual-execution-lesson.json\`:
  1. Concept introduction (\`vex-s01\`)
  2. Worked demonstration (\`vex-s02\`)
  3. Guided experimentation (\`vex-s03\`)
  4. Independent practice (\`vex-s04\`)
  5. Transfer to an unfamiliar practical context — e.g. Ghanaian school canteen sales with opening float (\`vex-s05\`)
  6. Higher-order reasoning & bug diagnosis (\`vex-s06\`)
- Checkpoints support optional \`misconceptions: [{ wrongValue, feedback }]\` to deliver targeted, non-disclosing misconception feedback without revealing \`expectedValue\`.
- Phase B keys require \`minEngineVersion >= "1.1.0"\`; \`productionVersion\` stays \`"1.0.0"\`. Backward compatibility with all existing \`1.0.0\` lessons is preserved.
`;

const SINGLE_FILE_REF = `# GAM EDU — Single-File Authoring Reference (v2.11r5 Cumulative — Phase B Final Closure / H-04)

**Supersedes:** \`v2.11r4\` (preserved unchanged alongside \`v2.4\`–\`v2.11r3\`).
**Date:** \`2026-12-19\` | **Status:** Step 5H Phase B Final Closure candidate (H-04, pending independent acceptance); Student Enrichment remains Under Construction.

## Implemented & Verified in v2.11r5
1. **Learner-Scoped Durable Formative History (C13-01, C13-05):**
   - Keyed by \`schoolId | learnerId | lessonId | activityId | runtime | checkpointId | questionVersion | opportunityId\`.
   - Persisted in \`localStorage\` for authenticated learners (zero PII, \`trustLevel: 'client-formative-cache'\`) and per-tab \`sessionStorage\` for anonymous sessions.
   - Survives reloads, navigation, and restarts; Reset/Replay/Rerun/Restore Starter never create false independence; shared-computer account switches stay strictly isolated.
   - Client persistence is formative continuity ONLY — never authoritative evidence of verified summative mastery.
2. **Python Execution Semantics & Exception Integrity (C13-02, C13-03, C13-04):**
   - All 8 exception variants verified in real Pyodide (bare re-raise, \`finally\`, nested caller, \`with\`-statement propagate/suppress, handler exception, nested \`finally\`, genuine \`return\`).
   - \`__name__ == '__main__'\` matches across plain Run and traced Run.
   - \`_gam_vex_br\` is hidden from \`globals()\`, \`dir()\`, and learner variable frames.
3. **Explicit \`unsupported-range\` Numerical Tier (C13-07):**
   - Preserves exact \`BigInt\` decimal arithmetic and the 500-decade resource cap; comparisons exceeding the resource bound return \`tier: 'unsupported-range'\` (neither mastery nor unfair penalty).
4. **Resilient Python Academy Editor (C13-06):**
   - Locally served version-pinned Monaco (\`/vendor/monaco/vs\`), 8s bounded timeout, accessible \`<textarea>\` fallback, explicit retry, full code preservation, and independent Pyodide connectivity/retry notice.
5. **6-Stage Educational Transfer Example & Misconception Feedback:**
   - \`v2.11/examples/phase-b-visual-execution-lesson.json\` upgraded to 6 slides (Concept Intro -> Worked Demo -> Guided Experimentation -> Independent Practice -> School Canteen Transfer -> Inside-Loop Reset Reasoning) with authored \`misconceptions\` feedback and verified Python + Pseudocode trace indices.
`;

fs.mkdirSync(AUDIT_DIR_H04, { recursive: true });
const exampleJsonStr = JSON.stringify(EXAMPLE_LESSON, null, 2) + '\n';
fs.writeFileSync(path.join(AUDIT_DIR_H04, 'phase-b-visual-execution-lesson.v211r5.json'), exampleJsonStr, 'utf8');

const srcBuf = fs.readFileSync(SRC_ZIP);
const entries = readZipEntries(srcBuf);
entries.set('v2.11/AUTHORING_KIT_V211_ADDENDUM.md', Buffer.from(ADDENDUM_MD, 'utf8'));
entries.set('CHATGPT-SINGLE-FILE-REFERENCE-v2.11.md', Buffer.from(SINGLE_FILE_REF, 'utf8'));
entries.set('v2.11/examples/phase-b-visual-execution-lesson.json', Buffer.from(exampleJsonStr, 'utf8'));

const manifest = JSON.parse(entries.get('MANIFEST.json').toString('utf8'));
manifest.kitVersion = '2.11r5';
manifest.generatedAt = '2026-12-19';
manifest.milestone = 'Step 5H Phase B — Final Consolidated Engineering & Educational Closure (H-04)';
if (Array.isArray(manifest.files)) {
  const byPath = new Map(manifest.files.map((f) => [f.path, f]));
  for (const rel of [
    'v2.11/AUTHORING_KIT_V211_ADDENDUM.md',
    'CHATGPT-SINGLE-FILE-REFERENCE-v2.11.md',
    'v2.11/examples/phase-b-visual-execution-lesson.json',
  ]) {
    const buf = entries.get(rel);
    const rec = byPath.get(rel);
    if (rec) {
      rec.bytes = buf.length;
      rec.sha256 = sha256Hex(buf);
    }
  }
}
entries.set('MANIFEST.json', Buffer.from(JSON.stringify(manifest, null, 2) + '\n', 'utf8'));

entries.delete('CHECKSUMS.sha256');
const sortedNames = [...entries.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
const checksumLines = sortedNames.map((name) => `${sha256Hex(entries.get(name))}  ${name}`);
entries.set('CHECKSUMS.sha256', Buffer.from(checksumLines.join('\n') + '\n', 'utf8'));

const outZipBuf = writeZipEntries(entries);
fs.writeFileSync(OUT_ZIP, outZipBuf);
const outSha = sha256Hex(outZipBuf);
fs.writeFileSync(OUT_SHA, `${outSha}  GAM-EDU-Interactive-Lesson-Authoring-Kit-v2.11r5.zip\n`, 'utf8');

console.log(`Built ${path.basename(OUT_ZIP)}: ${entries.size} entries, ${outZipBuf.length} bytes`);
console.log(`SHA-256: ${outSha}`);
