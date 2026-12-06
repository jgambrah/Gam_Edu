// Iteration 12: every shipped lesson/mission reference code must satisfy its own requirements under the audited technique validator; valid-alternative and bypass probes.
// Usage: node iter12-technique-check.mjs <abs path of audited worktree>
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'; import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url); const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const esb = require(path.join(repo, 'node_modules/esbuild')); const W = process.argv[2]; const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'i12-'));
const load = async (rel, n) => { const o = path.join(tmp, n + '.mjs'); esb.buildSync({ entryPoints: [path.join(W, rel)], bundle: true, format: 'esm', outfile: o, platform: 'node', logLevel: 'silent' }); return import(pathToFileURL(o).href); };
const A = await load('src/lib/python-academy-data.ts', 'a'), T = await load('src/lib/coding-platform/technique-validator.ts', 't'), L = await load('src/lib/logic-lab-data.ts', 'l');
const has = T.hasRequiredTechnique; let fails = 0; const rec = (st, id, d) => { if (st === 'FAIL') fails++; console.log(`${st.padEnd(5)} ${id}${d ? ' :: ' + d : ''}`); };
const les = A.PYTHON_ACADEMY_CURRICULUM.flatMap(p => p.mainTopics.flatMap(t => t.lessons)); let n = 0, bad = [];
for (const l of les) for (const t of l.mustUse || []) { n++; if (!has(l.startingCode, t)) bad.push(l.id + ' ' + JSON.stringify(t)); }
rec(bad.length ? 'FAIL' : 'PASS', `academy starters satisfy own mustUse (${les.length} lessons, ${n} tokens)`, bad.join('; '));
const C8 = await load('src/lib/python-ch8-missions.ts', 'c8'); const c8 = C8.IGCSE_CH8_PYTHON_PHASE.mainTopics.flatMap(t => t.lessons); let n8 = 0, bad8 = [];
for (const l of c8) for (const t of l.mustUse || []) { n8++; if (!has(l.startingCode, t)) bad8.push(l.id + ' ' + JSON.stringify(t)); }
rec(bad8.length ? 'FAIL' : 'PASS', `IGCSE Ch8 starters satisfy own mustUse (${c8.length} lessons, ${n8} tokens)`, bad8.join('; ')); console.log('ch8 ids: ' + c8.map(l => l.id + '[' + (l.title || '') + ']').join(' | '));
console.log('logic-lab exports: ' + Object.keys(L).join(','));
const missions = (L.CURRICULUM || []).flatMap(c => c.missions || c.items || []); console.log('missions found: ' + missions.length);
const alt = [
  ['import math', 'from math import sqrt\nprint(sqrt(16))', true], ['class Dog:', 'class Dog(object):\n    pass\nprint(1)', true], ['1 / 0', 'try:\n    1/0\nexcept:\n    pass', true],
  ['except:', 'try:\n    1/0\nexcept Exception:\n    pass', true], ['int(', 'x = "5"\nprint(f"{int(x)}")', true], ['remove(', 'a=[1]\na.remove(1)', true], ['pop(', 'a=[1]\na.pop()', true],
  ["'w'", 'open("f","w")', true], ["'w'", 'x = 1  # \'w\'', false], ['[:]', 'x=[1,2]\ny=x[:]', true], ['[:]', 'x=[1,2]\ny=x[:2]', true], ['[:]', 'first_two = ["sam", "bob"]', false], ['[:]', 'if True:\n    pass', false], ['[:]', 'd = {"a": 1}', false], ['[:]', 'x=[1,2,3]\ny=x[1:]', true], ['[:]', 'print("[:]")', false], ['[:]', 'x=[1]\ny=x[0]', false], ['int(', 'print(15)', false], ['int(', 'print("int(x)")', false],
  ['while', 'print("while")', false], ['for', 'forward=1', false], ['def', 'default=1', false], ['print(', 'from pprint import pprint\npprint(1)', false], ['#', 'x="a#b"', false], ['#', 'x=1 # c', true],
  ['randint(', 'import random\nrandom.randint(1,10)', true], ['randint(', 'print("randint(")', false], ['open(', 'f=open("a","w")', true], ['open(', 'print("open(")', false], ['[0]', 'print("Python"[0])', true], ['[0]', 'print("[0]")', false],
];
for (const [t, c, want] of alt) { const g = has(c, t); rec(g === want ? 'PASS' : 'FAIL', `${JSON.stringify(t)} on ${JSON.stringify(c).slice(0, 48)}`, `want=${want} got=${g}`); }
const sl = les.find(l => l.id === 'p3-1-5'); if (sl) { console.log('p3-1-5 task: ' + sl.task + ' | mustUse ' + JSON.stringify(sl.mustUse) + ' | starter ' + JSON.stringify(sl.startingCode)); }
console.log('tally fails=' + fails); process.exit(fails ? 1 : 0);
