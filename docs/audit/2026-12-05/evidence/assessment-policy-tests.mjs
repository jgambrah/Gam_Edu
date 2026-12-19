// Iteration 11: independent positive/negative/mutation tests for output comparison (P2A-051) and technique requirements ("mustUse", P2A-050).
// Pure Node (no browser): outputMatches is bundled from the runner under test; the two page rules for mustUse are re-implemented VERBATIM from
//   python-academy/page.tsx (comments stripped except for '#'; String.includes) and logic-lab/page.tsx (String.includes on the raw code).
// Usage: PR_SRC=<abs python-runner.ts> node assessment-policy-tests.mjs
// Desired verdicts are from the stated policy intent (a technique requirement must be satisfied by the technique, not by a look-alike substring; output
// comparison may forgive spacing within a line but not line structure). POLICY rows are recorded, not scored.
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'; import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url); const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const esbuild = require(path.join(repo, 'node_modules/esbuild'));
const PR_SRC = process.env.PR_SRC || path.join(repo, 'src/lib/python-runner.ts');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ap-')); const out = path.join(tmp, 'pr.mjs');
esbuild.buildSync({ entryPoints: [PR_SRC], bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'silent' });
const { outputMatches } = await import(pathToFileURL(out).href);
console.log('meta: ' + JSON.stringify({ runner: PR_SRC }));
const results = []; const rec = (id, st, d) => { results.push({ id, st }); console.log(`${st.padEnd(6)} ${id}${d ? ' :: ' + d : ''}`); };
// ---------- A. output comparison (outputMatches). want: 'accept' | 'reject' | 'policy'
const O = [
  ['trailing newline', 'a\n', 'a', 'accept'], ['CRLF', 'a\r\nb', 'a\nb', 'accept'], ['trailing spaces on lines', 'a  \nb\t', 'a\nb', 'accept'], ['surrounding blank lines', '\n\na\n\n', 'a', 'accept'],
  ['double inner space', 'Total:  24', 'Total: 24', 'accept'], ['identical multi-line', '1\n2\n3', '1\n2\n3', 'accept'], ['empty vs empty', '', '', 'accept'], ['unicode identical', 'h\u00e9llo \u2713', 'h\u00e9llo \u2713', 'accept'],
  ['single line vs three lines', '1 2 3', '1\n2\n3', 'reject'], ['three lines vs single line', '1\n2\n3', '1 2 3', 'reject'], ['two lines vs one line (words)', 'hello\nworld', 'hello world', 'reject'],
  ['extra text', 'Total: 24 cedis', 'Total: 24', 'reject'], ['missing text', 'Total:', 'Total: 24', 'reject'], ['case difference', 'total: 24', 'Total: 24', 'reject'], ['different number', 'Total: 25', 'Total: 24', 'reject'],
  ['float vs int text', '3.0', '3', 'reject'], ['float noise', '0.30000000000000004', '0.3', 'reject'], ['empty actual', '', 'x', 'reject'], ['empty expected, text actual', 'x', '', 'reject'],
  ['extra blank line inside', 'a\n\nb', 'a\nb', 'reject'], ['missing blank line inside', 'a\nb', 'a\n\nb', 'reject'], ['lines in wrong order', 'b\na', 'a\nb', 'reject'], ['leading spaces on a line (indentation) differ', '  a', 'a', 'policy'],
  ['tab vs space inside a line', 'a\tb', 'a b', 'policy'], ['whitespace-only vs empty', '   ', '', 'policy'], ['NFC vs NFD accent', 'e\u0301', '\u00e9', 'policy'], ['prompt text echoed before the answer', 'Price? Qty? Total: 24', 'Total: 24', 'reject'],
];
for (const [n, a, e, want] of O) { const got = outputMatches(a, e); if (want === 'policy') rec('output ' + n, 'POLICY', `outputMatches=${got}`); else rec('output ' + n + ` -> ${want}`, (got === (want === 'accept')) ? 'PASS' : 'FAIL', `got=${got}`); }
// ---------- B. technique requirement rules as implemented
const stripComments = code => code.split('\n').map(l => l.replace(/#.*$/, '')).join('\n');
let academy = (code, t) => (t === '#' ? code : stripComments(code)).includes(t);
let logic = (code, t) => code.includes(t);
let techMode = 'legacy-page-rules';
if (process.env.TECH_SRC) { const o2 = path.join(tmp, 'tv.mjs'); esbuild.buildSync({ entryPoints: [process.env.TECH_SRC], bundle: true, format: 'esm', outfile: o2, platform: 'node', logLevel: 'silent' }); const { hasRequiredTechnique } = await import(pathToFileURL(o2).href); academy = (c, t) => hasRequiredTechnique(c, t); logic = academy; techMode = 'technique-validator.ts (both pages call it)'; console.log('meta: ' + JSON.stringify({ techMode })); }

// desired verdict = the technique really appears (hand-labelled per case)
const M = [
  // [name, token, code, desired]
  ['int( not satisfied by print(', 'int(', 'print(15)', false], ['int( satisfied by a real int() call', 'int(', 'x = int("5")\nprint(x + 1)', true], ['int( inside f-string expression', 'int(', 'x = "5"\nprint(f"{int(x)}")', true],
  ['int( only in a comment', 'int(', 'print(15)  # int(x)', false], ['int( only in a string literal', 'int(', 'print("int(x)")', false], ['int( not satisfied by isinstance(x, int)', 'int(', 'x = 5\nprint(isinstance(x, int))', false],
  ['int( not satisfied by point(', 'int(', 'def point(a):\n    return a\nprint(point(15))', false], ['int ( with space is a real call', 'int(', 'x = int ("5")\nprint(x)', true],
  ['while not satisfied by a string', 'while', 'print("while")', false], ['while not satisfied by an identifier', 'while', 'awhile = 1\nprint(awhile)', false], ['while real loop', 'while', 'x = 1\nwhile x < 3:\n    x += 1', true],
  ['for not satisfied by "format"', 'for', 'print("format")', false], ['for not satisfied by identifier forward', 'for', 'forward = 1\nprint(forward)', false], ['for real loop', 'for', 'for i in range(3):\n    print(i)', true],
  ['for satisfied by comprehension (valid technique for p3-1-7)', 'for', 'print([i * i for i in range(3)])', true],
  ['if not satisfied by "elif" alone', 'if', 'x = 1\nif False:\n    pass\nelif x:\n    print(1)', true], ['if not satisfied by identifier diff', 'if', 'diff = 1\nprint(diff)', false],
  ['def not satisfied by default identifier', 'def', 'default = 1\nprint(default)', false], ['def real function', 'def', 'def f():\n    print(1)\nf()', true],
  ['elif satisfied only by a real elif', 'elif', 'x = 1\nif x > 5:\n    print("a")\nelse:\n    print("b")', false],
  ['import math satisfied by from-import alternative (valid approach)', 'import math', 'from math import sqrt\nprint(sqrt(16))', true], ['import math in a comment', 'import math', 'print(4.0)  # import math', false],
  ['class Dog: satisfied by class Dog(object):', 'class Dog:', 'class Dog(object):\n    pass\nprint("Dog class created")', true], ['class Dog: real', 'class Dog:', 'class Dog:\n    pass', true],
  ['1 / 0 satisfied by 1/0 (valid spacing)', '1 / 0', 'try:\n    1/0\nexcept:\n    print("Error")', true],
  ['except: satisfied by except Exception: (valid approach)', 'except:', 'try:\n    1/0\nexcept Exception:\n    print("x")', true],
  ['print( real call', 'print(', 'print("hi")', true], ['print( only in a string', 'print(', 'x = "print("', false], ['print( not satisfied by pprint(', 'print(', 'from pprint import pprint\npprint(1)', false],
  ['.get( real call', '.get(', 'd = {"a": 1}\nprint(d.get("a"))', true], ['.get( only in a comment', '.get(', 'print(1)  # d.get(', false],
  ['lambda real', 'lambda', 'f = lambda x: x + 1\nprint(f(1))', true], ['lambda only in a string', 'lambda', 'print("lambda")', false],
  ['yield real', 'yield', 'def g():\n    yield 5\nprint(next(g()))', true], ['yield only in a comment', 'yield', 'print(5)  # yield', false],
  ['range( real', 'range(', 'for i in range(3):\n    print(i)', true], ['range( not satisfied by arrange(', 'range(', 'def arrange(a):\n    return a\nprint(arrange(1))', false],
  ['try: real', 'try:', 'try:\n    1/0\nexcept:\n    pass', true], ['try: only in a string', 'try:', 'print("try:")', false],
];
let bad = { academy: 0, logic: 0 };
for (const [n, t, code, want] of M) {
  for (const [name, f] of [['academy-rule', academy], ['logic-rule', logic]]) { const got = f(code, t); const ok = got === want; if (!ok) bad[name.split('-')[0]]++; rec(`mustUse ${name}: ${n}`, ok ? 'PASS' : 'FAIL', `desired=${want} got=${got}`); }
}
// ---------- C. bypass audit across all 90 real requirement tokens
const inv = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'content-inventory.json'), 'utf8'));
const toks = new Map(); const add = (t, id) => toks.set(t, (toks.get(t) || []).concat(id));
for (const m of inv.logicLab) for (const t of (m.mustUse || [])) add(t, 'LL' + m.id); for (const l of inv.pythonAcademy) for (const t of (l.mustUse || [])) add(t, l.id);
let strBypass = 0, comBypassLogic = 0, comBypassAcademy = 0; const exs = [];
for (const [t] of toks) { const asString = `print(${JSON.stringify(t)})`; const asComment = `print(1)  # ${t}`; if (academy(asString, t) && logic(asString, t)) strBypass++; if (logic(asComment, t)) comBypassLogic++; if (academy(asComment, t) && t !== '#') comBypassAcademy++; }
rec('bypass audit: tokens (distinct)', 'INFO', String(toks.size));
rec('bypass audit: tokens satisfied by merely printing them inside a string literal (both page rules)', strBypass === 0 ? 'PASS' : 'FAIL', `${strBypass}/${toks.size}`);
rec('bypass audit: tokens satisfied by a comment under the Logic Lab rule (comments not stripped)', comBypassLogic === 0 ? 'PASS' : 'FAIL', `${comBypassLogic}/${toks.size}`);
rec('bypass audit: tokens satisfied by a comment under the Academy rule (comments stripped)', comBypassAcademy === 0 ? 'PASS' : 'FAIL', `${comBypassAcademy}/${toks.size}`);
// substring containment: token that is a substring of a very common different construct
const common = ['print(', 'input(', 'int(', 'str(', 'float(', 'range(', 'len(', 'sorted(', 'elif ', 'else:', 'format(', 'default', 'import ', 'from ', 'return', 'class ', 'def ', 'while ', 'for ', 'if '];
const sub = []; for (const [t, ids] of toks) for (const c of common) if (c !== t && c.includes(t) && t.length >= 2) sub.push(`${JSON.stringify(t)} in ${JSON.stringify(c)} (${ids.join(',')})`);
rec('substring look-alikes between real tokens and common constructs', sub.length ? 'FAIL' : 'PASS', sub.join('; '));
// ---------- D. regression guard: each lesson's own starter (a known-valid solution) must satisfy that lesson's own requirements
const selfFail = []; for (const l of inv.pythonAcademy) for (const t of (l.mustUse || [])) if (!academy(l.startingCode, t)) selfFail.push(l.id + ' needs ' + JSON.stringify(t)); rec('valid starter rejected by its own mustUse (Academy)', selfFail.length ? 'FAIL' : 'PASS', selfFail.join('; '));
const t = results.reduce((a, r) => (a[r.st] = (a[r.st] || 0) + 1, a), {}); console.log('tally: ' + JSON.stringify(t) + ' mustUse mismatches: ' + JSON.stringify(bad));
process.exit(results.some(r => r.st === 'FAIL') ? 1 : 0);


