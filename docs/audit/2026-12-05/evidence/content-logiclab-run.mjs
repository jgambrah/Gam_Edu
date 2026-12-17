// Iteration 10: Logic Lab solvability and assessment-integrity check (all 43 built-in missions).
// For each mission an independently authored reference block sequence (using ONLY that mission's availableBlocks) is converted with the real blocksToPython,
// run in the real sandbox with the page's options (stdin 'UserValue' x3, cwd, 5 s) and judged with the page's own rule (mustUse via code.includes, outputMatches).
// Negative control: the literal-print program for the expected output (what a learner who just prints the answer would submit).
// Usage: PR_SRC=<abs python-runner.ts> node content-logiclab-run.mjs [chromium|webkit]
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'; import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url); const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const esbuild = require(path.join(repo, 'node_modules/esbuild')); const pw = require(path.join(repo, 'node_modules/playwright'));
const PR_SRC = process.env.PR_SRC || path.join(repo, 'src/lib/python-runner.ts'); const br = process.argv[2] === 'webkit' ? 'webkit' : 'chromium';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'll-')); const out = path.join(tmp, 'll.mjs');
esbuild.buildSync({ entryPoints: [path.join(process.env.DATA_ROOT || repo, 'src/lib/logic-lab-data.ts')], bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'silent' });
const { CURRICULUM, blocksToPython } = await import(pathToFileURL(out).href);
// line syntax: leading 4-space groups = indent tokens; tokens separated by '|'
const S = {
  0: ["hero|=|'SuperBot'", 'print(|hero|)'], 1: ["print(|'Hello Python'|)"], 2: ["print(|int(|'10'|)|+|5|)"], 3: ['print(|10|*|5|)'],
  4: ['age|=|12', 'print(|age|+|1|)'], 5: ['print(|5|<|10|)'], 6: ['if|10|>|5|:', "    print(|'Bigger'|)", 'else:', "    print(|'Smaller'|)"],
  7: ['x = 1', 'while|x|<|3|:', '    print(x)', '    x += 1'], 8: ['for|i|in|range(3)|:', '    print(i)'],
  9: ['for|i|in|range(5)|:', '    if|i|==|3|:', '        break', '    print(i)'], 10: ['if|5|>|2|:', '    pass', 'else:', "    print('No')"],
  11: ['score = 80', 'if|score|>|90|:', "    print('A')", 'elif|score|>|70|:', "    print('B')"], 12: ['for|x|in|range(2)|:', "    print('Go')"],
  13: ['def|my_func():', '    x = 5', '    print(x)', 'my_func()'], 14: ['def|greet(name):', "    print(|'Hello '|+|name|)", "greet('Sam')"],
  15: ['add =|lambda x:|x + 5', 'print(|add(10)|)'], 16: ['def|rec():', "    print('A')", 'rec()'], 17: ['def|square(n):', '    print(|n * n|)', 'square(4)'],
  18: ['nums =|[1, 2]', 'print(|nums[0]|)'], 19: ['tup =|(10, 20)', 'print(|tup[1]|)'], 20: ["text =|'Python'", 'print(|text[0]|)'], 21: ['s =|{1, 1, 2}', 'print(|s|)'],
  22: ["d =|{'a': 1}", "print(|d['a']|)"], 23: ['x =|[5, 6]', 'x[0] = 9', 'print(x)'], 24: ['import math', 'print(|math.sqrt(16)|)'], 25: ["f = open('test.txt', 'w')", "f.write('Hi')", 'f.close()', "print('Writing to file...')"],
  26: ['import os', 'print(|os.getcwd()|)'], 27: ['import random', 'random.randint(1,10)', "print('Random Number')"], 28: ['try:', '    1 / 0', 'except:', "    print('Error')"],
  29: ['try:', '    x = 1 / 0', 'except:', "    print('Cannot divide')"], 30: ['try:', '    raise ValueError', 'except ValueError:', "    print('ValueError Raised')"],
  31: ['try:', '    print(y)', 'except:', "    print('Not Found')"], 32: ['class Dog:', '    pass', "print('Dog class created')"],
  33: ['class A:', '    def __init__(self):', "        print('Init')", 'a = A()'], 34: ['class A:', "    def hi(self): print('Hi')", 'class B(A):', '    pass', 'b = B()', 'b.hi()'],
  35: ['class MyClass:', '    x = 1', 'print(MyClass.x)'], 36: ['class Person: pass', 'p = Person()', "print('Person created')"], 37: ['it = iter([1, 2])', 'print(next(it))'],
  38: ['def gen():', '    yield 5', 'print(next(gen()))'], 39: ['def outer():', "    def inner(): print('Secret')", '    return inner', 'fn = outer()', 'fn()'],
  40: ['def dec(f):', "    print('Decorated')", '    return f', '@dec', 'def func(): pass'], 41: ['class P:', '    @property', "    def name(self): return 'Bob'", 'obj = P()', 'print(obj.name)'],
  42: ["def g(): yield 'End'", 'print(next(g()))'],
};
const toBlocks = lines => { const b = []; lines.forEach((ln, i) => { if (i) b.push('[NEWLINE]'); const m = ln.match(/^( *)(.*)$/); for (let k = 0; k < m[1].length / 4; k++) b.push('    '); for (const t of m[2].split('|')) b.push(t); }); return b; };
const bundle = esbuild.buildSync({ entryPoints: [PR_SRC], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020' }).outputFiles[0].text;
const b = await pw[br].launch(); const ctx0 = await b.newContext(); const page = await ctx0.newPage();
if (process.env.PYODIDE_CACHE === '1') { const { installPyodideCache } = await import('./pyodide-cache-route.mjs'); await installPyodideCache(ctx0); console.log('note: Pyodide CDN responses served through the read-through disk cache (same bytes)'); }
await page.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: `<!doctype html><html><body><script>${bundle}\nwindow.PR=PR;</script></body></html>` })); await page.goto('http://harness.test/');
console.log('meta: ' + JSON.stringify({ runner: PR_SRC, browser: `${br} ${b.version()}` }));
const run = (code, cwd) => page.evaluate(async ([c, cwd]) => { const r = await PR.runPython(c, { stdin: 'UserValue\nUserValue\nUserValue', cwd, timeoutMs: 5000, preStartTimeoutMs: 60000 }); return { ok: r.ok, output: r.output || '', error: r.error || '' }; }, [code, cwd]);
const match = (a, e) => page.evaluate(([a, e]) => PR.outputMatches(a, e), [a, e]);
let techOk = (code, t) => code.includes(t); if (process.env.TECH_SRC) { const o2 = path.join(os.tmpdir(), 'tv-ll-' + process.pid + '.mjs'); esbuild.buildSync({ entryPoints: [process.env.TECH_SRC], bundle: true, format: 'esm', outfile: o2, platform: 'node', logLevel: 'silent' }); const { hasRequiredTechnique } = await import(pathToFileURL(o2).href); techOk = hasRequiredTechnique; console.log('note: technique rule = technique-validator.ts'); }
const judge = async (m, code, r) => { const missing = (m.mustUse || []).filter(t => !techOk(code, t)); return r.ok && missing.length === 0 && await match(r.output, m.expectedOutput); };
let gate; for (let i = 0; i < 3; i++) { gate = await run('print(1)'); if (gate.ok) break; } if (!gate.ok) { console.log('BOOT GATE FAILED'); await b.close(); process.exit(2); }
const rows = [];
for (const m of CURRICULUM) {
  const sol = S[m.id]; const blocks = toBlocks(sol); const notAvail = blocks.filter(t => t !== '[NEWLINE]' && t !== '    ' && !m.availableBlocks.includes(t));
  const code = blocksToPython(blocks); const r = notAvail.length ? { ok: false, output: '', error: 'block not available' } : await run(code, m.cwd);
  const solved = notAvail.length === 0 && await judge(m, code, r);
  const litCode = m.expectedOutput === '' ? 'pass' : m.expectedOutput.split('\n').map(l => `print(${JSON.stringify(l)})`).join('\n');
  const lr = await run(litCode, m.cwd); const literal = await judge(m, litCode, lr);
  const row = { id: m.id, title: m.title, solvable: solved, cls: /could not start/i.test(r.error) ? 'INCONCLUSIVE' : solved ? 'PASS' : 'FAIL', literalPrintAccepted: literal, notAvailableBlocks: notAvail, got: r.output.slice(0, 40), err: r.error.slice(0, 80), code: code.replace(/\n/g, ' âŽ ') };
  rows.push(row); console.log(JSON.stringify(row));
}
console.log('tally: ' + JSON.stringify({ solvable: rows.filter(r => r.cls === 'PASS').length, fail: rows.filter(r => r.cls === 'FAIL').length, inconclusive: rows.filter(r => r.cls === 'INCONCLUSIVE').length, literalPrintAccepted: rows.filter(r => r.literalPrintAccepted).map(r => r.id) }));
fs.writeFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), `content-logiclab-run.${br}.json`), JSON.stringify(rows, null, 1));
await b.close();

