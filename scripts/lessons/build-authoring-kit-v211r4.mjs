/**
 * Reproducible, portable builder for GAM EDU Interactive Lesson Authoring Kit v2.11r4
 * (Phase B Consolidated Corrective Iteration 3 / H-03 — resolving CX03-01 through CX03-06).
 *
 * - Preserves v2.11, v2.11r2, v2.11r3, and all historical v2.4–v2.10r2 resources unchanged.
 * - Uses forward-slash ('/') ZIP entry paths exclusively (0 backslash, absolute, or '..' entries).
 * - Recomputes MANIFEST.json, CHECKSUMS.sha256, and raw .zip.sha256 sidecar deterministically.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const AUDIT_DIR = path.join(ROOT, 'docs', 'audit', '2026-12-17');
const SRC_ZIP = path.join(AUDIT_DIR, 'GAM-EDU-Interactive-Lesson-Authoring-Kit-v2.11r3.zip');
const OUT_ZIP = path.join(AUDIT_DIR, 'GAM-EDU-Interactive-Lesson-Authoring-Kit-v2.11r4.zip');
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

const ADDENDUM_MD = `# GAM EDU — Interactive Lesson Authoring Kit v2.11r4 Addendum (Step 5H Phase B — Corrective Iteration 3 / H-03)

**Kit Version:** \`2.11r4\` (Corrected cumulative successor to \`2.11r3\`, resolving all six CX-03 findings CX03-01 through CX03-06; preserves \`v2.4\`–\`v2.10r2\`, \`v2.11\`, \`v2.11r2\`, and \`v2.11r3\` archives unchanged)
**Date:** \`2026-12-18\`
**Milestone:** Step 5H Phase B — Shared Visual Execution Foundation (Corrective Iteration 3)
**Canonical Hashing & Packaging:** UTF-8 (no BOM) with LF (\`\\n\`) line endings for text/JSON/Markdown; raw archive bytes + \`.sha256\` sidecar for \`.zip\`; portable forward-slash (\`/\`) ZIP entry paths.

---

## 1. Verified Runtime Guarantees & Trust Boundary
- **Formative vs Verified Assessment (\`evidenceTrust\`):**
  - **Python traces (\`evidenceTrust: 'formative-untrusted'\`):** Untrusted educational diagnostics ONLY. \`canAwardMasteryEvidence()\` ALWAYS returns \`false\` for Python traces; first-try predictions yield \`formative-step-prediction\` (never verified summative mastery).
  - **Host-deterministic traces (\`evidenceTrust: 'host-deterministic'\`):** Pseudocode and Art Studio execute in host-controlled interpreters and are used for formative step-prediction practice.
- **Python (\`python-trace-adapter.ts\` + \`python-runner.ts\`):**
  - **Single-evaluation AST branch instrumentation (CX03-01):** Every \`ast.If.test\` is wrapped in \`_gam_vex_br(lineno, expr)\` so the ACTUAL executed branch decision is recorded ONCE without ever re-evaluating learner predicates — preserving short-circuiting, side effects, inline mutations (\`if x == 1: x = 2\`), inline calls (\`if pos(4): k = 1\`), multiline conditions, nested \`if\`/\`elif\`/\`else\`, and retaining BOTH \`controlFlow\` and \`stdoutDelta\` for inline prints (\`if True: print(5)\`).
  - **Pre-unwind exception context (CX03-05):** Captures the failing user frame (\`line\`, \`locals\`, full \`callStack\`) on \`event == 'exception'\` BEFORE stack unwind, clearing it on caught recovery so unhandled nested errors (e.g. \`<module> > g > f\`) display the exact failing function's locals and full stack without fictitious return frames.
  - **Out-of-band console-clean transport (CX03-06):** Final trace envelopes are delivered out-of-band via worker \`ns\` extraction (\`traceEnvelopeJson\`), never touching \`stdout\` or \`consoleOutput\`. No-print programs emit 0 bytes to \`output\` and \`consoleOutput\`.
- **Pseudocode & Art Studio:** Preserved unchanged (12/12 Pseudocode reference cases; 18/18 Art Studio pilot instances / 510 steps with 100% line & per-repeat iteration accuracy).

---

## 2. Prediction Validity, Persistent Attempt History & Exact Decimal Arithmetic
- **Obsolete Answer Protection (CX03-02):** \`InlineCodePlayground\` binds authored checkpoints to starter \`expectedSourceHash\` and \`expectedInputHash\`, and \`checkPredictionCheckpointAlignment\` verifies source/input hashes, target step/line existence, and target variable value consistency. Editing code or input suspends starter checkpoint grading with a clear \`"Exploring modified program"\` banner so obsolete answer keys can NEVER receive credit.
- **Persistent Attempt History (CX03-03):** Navigation \`Reset\`, \`Replay\`, \`Rerun\`, view switches, and \`Restore Starter\` NEVER erase prior wrong attempts or hint exposure for the same lesson/checkpoint scope. \`Wrong -> Reset -> Correct\` and \`Hint -> Reset -> Correct\` remain \`guided-completion\`. Fresh independence requires a genuinely new question or explicit reassessment (\`startFreshCheckpointReassessment\`).
- **Bounded Exact BigInt Decimal Arithmetic (CX03-04):** \`matchPredictionAnswer\` uses exact \`BigInt\` mantissa/exponent parsing (never IEEE-754 \`Number\` subtraction or \`parseInt\` exponents):
  - \`0.4\` vs \`0.3\` with inclusive \`numericTolerance: 0.1\` -> \`true\`.
  - Zero tolerance (\`0\`) requires exact canonical equality (\`10000000000000001\` vs \`10000000000000000\` -> \`false\`; \`1e-400\` vs \`0\` -> \`false\`).
  - Adjacent unsafe exponents (\`1e9007199254740993\` vs \`1e9007199254740992\`) remain distinct; oversized inputs (> 128 chars) and extreme scale spans (> 500) are rejected safely.

---

## 3. Schema, Production Gate & Complete Example
- \`v2.11/examples/phase-b-visual-execution-lesson.json\` is preserved schema-valid and verified directly in the real \`NarratedLessonPlayer\` for both Pseudocode (step 4 / line 5) and Python 3 (step 2 / line 3), including edit-and-rerun suspension and Reset attempt-history persistence.
- Phase B keys (\`enableVisualTrace\`, \`predictionCheckpoint\`, \`predictionCheckpoints\`) require \`minEngineVersion >= "1.1.0"\`; \`productionVersion\` stays \`"1.0.0"\`.
`;

const SINGLE_FILE_REF = `# GAM EDU — Single-File Authoring Reference (v2.11r4 Cumulative — Phase B Corrective Iteration 3 / H-03)

**Supersedes:** \`v2.11r3\` (preserved unchanged alongside \`v2.10r2\`, \`v2.11\`, and \`v2.11r2\`).
**Date:** \`2026-12-18\` | **Status:** Step 5H Phase B Corrective Iteration 3 candidate (pending independent acceptance); Student Enrichment remains Under Construction.

## Implemented & Verified in v2.11r4
1. **Python Branch, Exception & Console Integrity (CX03-01, CX03-05, CX03-06):**
   - Single-evaluation AST branch instrumentation (\`_gam_vex_br\`) records exact branch outcomes once without re-evaluating predicates and preserves \`stdoutDelta\` on inline prints.
   - Pre-unwind exception snapshots preserve failing line, locals, and full user call stack (\`<module> > g > f\`) with zero fictitious returns.
   - Out-of-band worker trace envelope transport guarantees zero trace metadata in learner \`output\` or \`consoleOutput\`.
2. **Prediction Validity & Persistent Attempt History (CX03-02, CX03-03):**
   - Authored checkpoints bind to starter source/input hashes and target state; editing code/input suspends starter grading with a clear exploration banner so obsolete keys can never receive credit.
   - Navigation Reset/Replay/Rerun/Restore Starter never clear prior wrong attempts or hint exposure (\`Wrong -> Reset -> Correct\` stays \`guided-completion\`).
3. **Bounded Exact BigInt Decimal Comparison (CX03-04):**
   - Exact decimal arithmetic with inclusive declared tolerances (\`0.4\` vs \`0.3\` at \`0.1\` passes; \`10000000000000001\` vs \`10000000000000000\` and \`1e-400\` vs \`0\` at \`0\` fail; unsafe exponents remain distinct).
4. **Formative Trust Boundary & Schema Gate:**
   - Python traces remain \`formative-untrusted\` (never mastery-eligible); Phase B keys require \`minEngineVersion >= "1.1.0"\` (production gate preserved at \`1.0.0\`).
`;

const srcBuf = fs.readFileSync(SRC_ZIP);
const entries = readZipEntries(srcBuf);
entries.set('v2.11/AUTHORING_KIT_V211_ADDENDUM.md', Buffer.from(ADDENDUM_MD, 'utf8'));
entries.set('CHATGPT-SINGLE-FILE-REFERENCE-v2.11.md', Buffer.from(SINGLE_FILE_REF, 'utf8'));

const manifest = JSON.parse(entries.get('MANIFEST.json').toString('utf8'));
manifest.kitVersion = '2.11r4';
manifest.generatedAt = '2026-12-18';
manifest.milestone = 'Step 5H Phase B — Consolidated Corrective Iteration 3 (H-03)';
if (Array.isArray(manifest.files)) {
  const byPath = new Map(manifest.files.map((f) => [f.path, f]));
  for (const rel of ['v2.11/AUTHORING_KIT_V211_ADDENDUM.md', 'CHATGPT-SINGLE-FILE-REFERENCE-v2.11.md']) {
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
fs.writeFileSync(OUT_SHA, `${outSha}  GAM-EDU-Interactive-Lesson-Authoring-Kit-v2.11r4.zip\n`, 'utf8');

console.log(`Built ${path.basename(OUT_ZIP)}: ${entries.size} entries, ${outZipBuf.length} bytes`);
console.log(`SHA-256: ${outSha}`);
