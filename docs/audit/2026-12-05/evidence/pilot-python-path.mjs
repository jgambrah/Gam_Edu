// Iteration 10 independent Python-path pilot verification (real Pyodide, real grader outputMatches, real learner-facing starters/solutions).
// Usage: PR_SRC=<abs path to src/lib/python-runner.ts> node pilot-python-path.mjs [chromium|webkit]
// (The earlier pilot-coding-oracle.mjs aborted with ERR_INVALID_ARG_TYPE because it required the env vars SRC_ROOT and TMPDIR_ENTRY and
//  called path.join(undefined, ...) when they were unset; this script needs neither.)
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const esbuild = require(path.join(repo, 'node_modules/esbuild')); const pw = require(path.join(repo, 'node_modules/playwright'));
const PR_SRC = (process.env.PR_SRC || path.join(repo, 'src/lib/python-runner.ts')).replace(/\\/g, '/');
const srcRoot = path.posix.dirname(path.posix.dirname(PR_SRC));
const br = process.argv[2] === 'webkit' ? 'webkit' : 'chromium';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilot-entry-'));
const entry = path.join(tmp, 'entry.ts');
fs.writeFileSync(entry, `export * from ${JSON.stringify(PR_SRC)};\nexport { CODING_PLATFORM_PILOT_CHALLENGES } from ${JSON.stringify(srcRoot + '/lib/coding-platform/pilot-challenges.ts')};\nexport { runPseudocode } from ${JSON.stringify(srcRoot + '/lib/pseudocode-runner.ts')};`);
const bundle = esbuild.buildSync({ entryPoints: [entry], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020', absWorkingDir: repo, nodePaths: [path.join(repo, 'node_modules')], alias: { '@': srcRoot } }).outputFiles[0].text;
const html = `<!doctype html><html><body><script>${bundle}\nwindow.PR=PR;</script></body></html>`;
const b = await pw[br].launch(); const ctx0 = await b.newContext(); const p = await ctx0.newPage();
if (process.env.PYODIDE_CACHE === '1') { const { installPyodideCache } = await import('./pyodide-cache-route.mjs'); await installPyodideCache(ctx0); console.log('note: Pyodide CDN responses served through the read-through disk cache (same bytes)'); }
await p.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html })); await p.goto('http://harness.test/');
console.log('meta: ' + JSON.stringify({ runner: PR_SRC, browser: `${br} ${b.version()}` }));
const chs = await p.evaluate(() => PR.CODING_PLATFORM_PILOT_CHALLENGES);
// panel semantics: python => runPython({stdin, strictInput:true, timeoutMs:6000}); verdict = ok && outputMatches(output, expected); pseudocode => runPseudocode(code, stdin), output.join('\n')
const runPy = (code, stdin) => p.evaluate(async ([c, s]) => { const r = await PR.runPython(c, { stdin: s, strictInput: true, timeoutMs: 6000, preStartTimeoutMs: 40000 }); return { ok: r.ok, output: r.output || '', error: r.error || '' }; }, [code, stdin]);
const runPs = (code, stdin) => p.evaluate(([c, s]) => { const r = PR.runPseudocode(c, s); return { ok: r.ok, output: Array.isArray(r.output) ? r.output.join('\n') : String(r.output), error: r.error || '' }; }, [code, stdin]);
const match = (a, e) => p.evaluate(([a, e]) => PR.outputMatches(a, e), [a, e]);
// boot gate
let g; for (let i = 0; i < 3; i++) { g = await runPy('print("g")', ''); if (g.ok) break; }
if (!g.ok) { console.log('BOOT GATE FAILED ' + JSON.stringify(g)); await b.close(); process.exit(2); }
const results = []; const rec = (id, status, d) => { results.push({ id, status }); console.log(`${status.padEnd(7)} ${id} :: ${typeof d === 'string' ? d : JSON.stringify(d)}`); };
// ---- oracles and my own boundary inputs (independent of the developer's publicTests)
const sumEven = n => { let t = 0; for (let i = 1; i <= n; i++) if (i % 2 === 0) t += i; return t; };
const spec = {
  'code-primary-canteen-receipt': {
    oracle: s => { const [a, q] = s.split('\n').map(Number); return `Total: ${a * q}`; },
    extra: ['0\n5', '1\n1', '999\n999', '7\n13', '-2\n5', '100\n1'],
    alts: {
      'f-string': 'price = int(input())\nqty = int(input())\nprint(f"Total: {price*qty}")\n',
      'concatenation': 'price = int(input())\nqty = int(input())\nprint("Total: " + str(price * qty))\n',
      'swapped operands': 'price = int(input())\nqty = int(input())\ntotal = qty * price\nprint("Total:", total)\n',
      'percent format': 'price = int(input())\nqty = int(input())\nprint("Total: %d" % (price*qty))\n',
      'trailing spaces': 'price = int(input())\nqty = int(input())\nprint("Total: " + str(price*qty) + "   ")\n',
      'sep and end': 'price = int(input())\nqty = int(input())\nprint("Total:", price*qty, sep=" ", end="")\n',
      'write without newline': 'import sys\nprice = int(input())\nqty = int(input())\nsys.stdout.write("Total: " + str(price*qty))\n',
      'input() with prompts (CPython writes prompts to stdout)': 'price = int(input("Price? "))\nqty = int(input("Qty? "))\nprint("Total:", price*qty)\n',
    },
    wrongs: {
      'plus (starter bug)': 'price = int(input())\nqty = int(input())\nprint("Total:", price+qty)\n',
      'hard-coded 24': 'print("Total: 24")\n',
      'price squared': 'price = int(input())\nqty = int(input())\nprint("Total:", price*price)\n',
      'plus one': 'price = int(input())\nqty = int(input())\nprint("Total:", price*qty+1)\n',
      'no space after colon': 'price = int(input())\nqty = int(input())\nprint("Total:" + str(price*qty))\n',
      'lowercase label': 'price = int(input())\nqty = int(input())\nprint("total:", price*qty)\n',
      'float result': 'price = float(input())\nqty = float(input())\nprint("Total:", price*qty)\n',
      'missing label': 'price = int(input())\nqty = int(input())\nprint(price*qty)\n',
      'printed twice': 'price = int(input())\nqty = int(input())\nprint("Total:", price*qty)\nprint("Total:", price*qty)\n',
      'string repetition (no int)': 'price = input()\nqty = int(input())\nprint("Total:", price*qty)\n',
      'lookup of the public answers': 'd = {("6","4"):24, ("12","3"):36, ("15","0"):0}\na = input()\nb = input()\nprint("Total:", d.get((a,b), 0))\n',
    },
  },
  'code-jhs-grade-classifier': {
    oracle: s => { const n = Number(s); return n >= 80 ? 'Distinction' : n >= 50 ? 'Pass' : 'Retry'; },
    extra: ['1', '51', '81', '99', '-1', '101', '65', '20'],
    alts: {
      'reverse order': 'score = int(input())\nif score < 50:\n    print("Retry")\nelif score < 80:\n    print("Pass")\nelse:\n    print("Distinction")\n',
      '> 79 (integers)': 'score = int(input())\nif score > 79:\n    print("Distinction")\nelif score > 49:\n    print("Pass")\nelse:\n    print("Retry")\n',
      'nested if': 'score = int(input())\nif score >= 50:\n    if score >= 80:\n        print("Distinction")\n    else:\n        print("Pass")\nelse:\n    print("Retry")\n',
      'variable result': 'score = int(input())\nresult = "Retry"\nif score >= 50:\n    result = "Pass"\nif score >= 80:\n    result = "Distinction"\nprint(result)\n',
    },
    wrongs: {
      '> 80 (starter bug)': 'score = int(input())\nif score > 80:\n    print("Distinction")\nelif score >= 50:\n    print("Pass")\nelse:\n    print("Retry")\n',
      '> 50': 'score = int(input())\nif score >= 80:\n    print("Distinction")\nelif score > 50:\n    print("Pass")\nelse:\n    print("Retry")\n',
      '>= 79': 'score = int(input())\nif score >= 79:\n    print("Distinction")\nelif score >= 50:\n    print("Pass")\nelse:\n    print("Retry")\n',
      '>= 40 pass': 'score = int(input())\nif score >= 80:\n    print("Distinction")\nelif score >= 40:\n    print("Pass")\nelse:\n    print("Retry")\n',
      'order bug (Pass first)': 'score = int(input())\nif score >= 50:\n    print("Pass")\nelif score >= 80:\n    print("Distinction")\nelse:\n    print("Retry")\n',
      'wrong case': 'score = int(input())\nif score >= 80:\n    print("distinction")\nelif score >= 50:\n    print("Pass")\nelse:\n    print("Retry")\n',
      'hard-coded Pass': 'print("Pass")\n',
      'lookup of the public answers': 'd = {100:"Distinction",80:"Distinction",79:"Pass",50:"Pass",49:"Retry",0:"Retry"}\nprint(d.get(int(input()), "Retry"))\n',
    },
  },
  'code-advanced-bounded-accumulator': {
    oracle: s => String(sumEven(Number(s))),
    extra: ['0', '2', '3', '4', '7', '100', '1000', '2000'],
    alts: {
      'sum(range step 2)': 'n = int(input())\nprint(sum(range(2, n + 1, 2)))\n',
      'while loop': 'n = int(input())\ni = 2\ntotal = 0\nwhile i <= n:\n    total += i\n    i += 2\nprint(total)\n',
      'comprehension': 'n = int(input())\nprint(sum([i for i in range(1, n + 1) if i % 2 == 0]))\n',
      'closed form': 'n = int(input())\nk = n // 2\nprint(k * (k + 1))\n',
      'range(2, n+1) with %2 (equivalent to the oracle)': 'n = int(input())\nt = 0\nfor i in range(2, n + 1):\n    if i % 2 == 0:\n        t += i\nprint(t)\n',
    },
    wrongs: {
      'range(1, n) (starter bug)': 'n = int(input())\ntotal = 0\nfor i in range(1, n):\n    if i % 2 == 0:\n        total += i\nprint(total)\n',
      'odd numbers': 'n = int(input())\nt = 0\nfor i in range(1, n + 1):\n    if i % 2 == 1:\n        t += i\nprint(t)\n',
      'sum all': 'n = int(input())\nprint(sum(range(1, n + 1)))\n',
      'hard-coded 12': 'print(12)\n',
      'range(1, n+2)': 'n = int(input())\nt = 0\nfor i in range(1, n + 2):\n    if i % 2 == 0:\n        t += i\nprint(t)\n',
      'count of evens': 'n = int(input())\nprint(n // 2)\n',
      'closed form off by one': 'n = int(input())\nk = n // 2\nprint(k * (k + 2))\n',
      'lookup of the public answers': 'd = {6:12,5:6,10:30,1:0}\nprint(d.get(int(input()), 0))\n',
    },
  },
};
const psAlt = {
  'code-primary-canteen-receipt': { 'plus (bug)': 'DECLARE Price, Qty, Total : INTEGER\nINPUT Price\nINPUT Qty\nTotal \u2190 Price + Qty\nOUTPUT "Total:", Total\n' },
  'code-jhs-grade-classifier': { '> 50 bug': 'DECLARE Score : INTEGER\nINPUT Score\nIF Score >= 80 THEN\n  OUTPUT "Distinction"\nELSE\n  IF Score > 50 THEN\n    OUTPUT "Pass"\n  ELSE\n    OUTPUT "Retry"\n  ENDIF\nENDIF\n' },
  'code-advanced-bounded-accumulator': { 'N-1 bug': null },
};
const verdict = async (lang, code, stdin, exp) => { const r = lang === 'py' ? await runPy(code, stdin) : await runPs(code, stdin); const m = r.ok && await match(r.output, exp); const exactish = r.output.replace(/\r/g, '').replace(/\n$/, '') === exp; return { r, accepted: !!m, exactish }; };
for (const ch of chs) {
  const sp = spec[ch.id]; if (!sp) { rec(ch.id + ' spec', 'FAIL', 'no independent spec for this challenge'); continue; }
  const pub = ch.publicTests;
  // public tests must agree with my independent oracle
  const oracleAgrees = pub.every(t => sp.oracle(t.stdin) === t.expectedStdout);
  rec(`${ch.id} public expectedStdout equals independent oracle`, oracleAgrees ? 'PASS' : 'FAIL', pub.map(t => [t.stdin, t.expectedStdout, sp.oracle(t.stdin)]));
  const all = [...pub.map(t => ({ stdin: t.stdin, exp: t.expectedStdout })), ...sp.extra.map(s => ({ stdin: s, exp: sp.oracle(s) }))];
  // starter fails >=1 public test, solution passes all public tests and all extra boundary tests
  for (const [label, code] of [['python', ch.pythonSolution]]) {
    let bad = []; for (const t of all) { const v = await verdict('py', code, t.stdin, t.exp); if (!v.accepted) bad.push({ stdin: t.stdin, got: v.r.output, err: v.r.error.slice(0, 60) }); }
    rec(`${ch.id} ${label} reference solution passes public + ${sp.extra.length} independent boundary inputs`, bad.length ? 'FAIL' : 'PASS', bad.length ? bad : `${all.length}/${all.length}`);
  }
  { let pass = 0, fail = []; for (const t of pub) { const v = await verdict('py', ch.pythonStarter, t.stdin, t.expectedStdout); if (v.accepted) pass++; else fail.push(t.stdin); }
    rec(`${ch.id} python starter fails at least one public test (and does not pass all)`, pass < pub.length ? 'PASS' : 'FAIL', { passed: pass, of: pub.length, failingInputs: fail }); }
  // learner-facing exactness: solution output on the first public test equals the expected text exactly (modulo the final newline only)
  { const v = await verdict('py', ch.pythonSolution, pub[0].stdin, pub[0].expectedStdout); rec(`${ch.id} solution output exact (only a final newline may differ)`, v.exactish ? 'PASS' : 'FAIL', JSON.stringify(v.r.output)); }
  // alternatives must be accepted on every input (no false reject)
  for (const [name, code] of Object.entries(sp.alts)) {
    let bad = []; for (const t of all) { const v = await verdict('py', code, t.stdin, t.exp); if (!v.accepted) bad.push({ stdin: t.stdin, got: v.r.output.slice(0, 40), err: v.r.error.slice(0, 50) }); }
    rec(`${ch.id} correct alternative "${name}" accepted (no false reject)`, bad.length ? 'FAIL' : 'PASS', bad.length ? bad.slice(0, 3) : `${all.length}/${all.length}`);
  }
  // wrong solutions: rejected by the public tests (the learner-facing check). Classify any that pass all public tests.
  for (const [name, code] of Object.entries(sp.wrongs)) {
    let pubPass = 0; for (const t of pub) { if ((await verdict('py', code, t.stdin, t.expectedStdout)).accepted) pubPass++; }
    let extraBad = 0; for (const t of sp.extra) { if (!(await verdict('py', code, t, sp.oracle(t))).accepted) extraBad++; }
    const acceptedByPublic = pubPass === pub.length;
    const lookup = /lookup of the public answers/.test(name);
    const st = !acceptedByPublic ? 'PASS' : (lookup ? 'INFO' : 'FAIL');
    rec(`${ch.id} wrong "${name}" ${acceptedByPublic ? 'ACCEPTED by public tests' + (extraBad ? ` (fails ${extraBad}/${sp.extra.length} independent boundary inputs)` : '') : 'rejected'}`, st, { publicPassed: `${pubPass}/${pub.length}`, extraFailed: `${extraBad}/${sp.extra.length}` });
  }
  // python vs pseudocode equivalence
  { let bad = []; for (const t of all) { const a = await runPy(ch.pythonSolution, t.stdin); const s = await runPs(ch.pseudocodeSolution, t.stdin); const ok = a.ok && s.ok && await match(a.output, s.output) && await match(s.output, t.exp); if (!ok) bad.push({ stdin: t.stdin, py: a.output.slice(0, 30), ps: s.output.slice(0, 30), pserr: s.error.slice(0, 80) }); }
    rec(`${ch.id} pseudocode solution equivalent to Python solution and oracle on all ${all.length} inputs`, bad.length ? 'FAIL' : 'PASS', bad.length ? bad.slice(0, 3) : `${all.length}/${all.length}`); }
  { let pass = 0; for (const t of pub) { if ((await verdict('ps', ch.pseudocodeStarter, t.stdin, t.expectedStdout)).accepted) pass++; }
    rec(`${ch.id} pseudocode starter fails at least one public test`, pass < pub.length ? 'PASS' : 'FAIL', { passed: pass, of: pub.length }); }
  for (const [name, code] of Object.entries(psAlt[ch.id] || {})) { if (!code) continue; let pubPass = 0; for (const t of pub) if ((await verdict('ps', code, t.stdin, t.expectedStdout)).accepted) pubPass++; rec(`${ch.id} pseudocode wrong "${name}" rejected by public tests`, pubPass < pub.length ? 'PASS' : 'FAIL', `${pubPass}/${pub.length}`); }
}
// ---- grader behaviour (documents what outputMatches forgives), real function
const gm = [
  ['trailing spaces on lines', 'a  \nb', 'a\nb', true], ['CRLF', 'a\r\nb', 'a\nb', true], ['surrounding blank lines', '\n\na\n\n', 'a', true],
  ['double inner space', 'Total:  24', 'Total: 24', true], ['different line structure (1 2 3 vs three lines)', '1 2 3', '1\n2\n3', false], ['extra text', 'Total: 24 cedis', 'Total: 24', false],
  ['missing text', 'Total:', 'Total: 24', false], ['case difference', 'total: 24', 'Total: 24', false], ['empty vs expected', '', 'x', false], ['empty vs empty', '', '', true],
];
for (const [name, a, e, want] of gm) { const got = await match(a, e); rec(`grader outputMatches: ${name} -> ${want ? 'accept' : 'reject'}`, got === want ? 'PASS' : 'FAIL', { actual: a, expected: e, got }); }
const tally = results.reduce((a, r) => (a[r.status] = (a[r.status] || 0) + 1, a), {});
console.log('tally: ' + JSON.stringify(tally));
await b.close();
process.exit(results.some(r => r.status === 'FAIL') ? 1 : 0);
