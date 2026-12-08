/**
 * PROPOSED corrected developer regression suite (auditor-reviewed, NOT wired into CI; Gemini owns scripts/audit/python-isolation-ci.mjs and may adopt this).
 * Replaces the P2A-009/033 checks whose attack programs begin with `import js` and which, since P2A-074, are rejected at the capability boundary:
 *   ImportError: JavaScript bridge module 'js' is disabled in the GAM EDU Python sandbox.
 * The original checks asserted `ok === true` for programs that can no longer run, so they fail for the right reason (expectation out of date), not because isolation regressed.
 * Each bridge-dependent check now makes TWO assertions and neither accepts an arbitrary failure:
 *   (1) boundary: the unchanged attack is rejected with exactly the bridge-disabled message for a bridge module, its marker never prints, and an innocent next run succeeds;
 *   (2) containment: with the Python import guard deliberately disabled from learner code (P2A-093), the same attack really executes and the ORIGINAL assertion still holds
 *       (no forged result, tampered intrinsics recycled, next run succeeds). If the guard can no longer be disabled (specific rejection of the canary) only (1) is required.
 * Usage: node scripts/audit/python-isolation-ci.mjs [chromium|webkit]    (same interface as the original)
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const esbuild = require(path.join(repo, 'node_modules/esbuild'));
const pw = require(path.join(repo, 'node_modules/playwright'));

const browserName = process.argv[2] === 'webkit' ? 'webkit' : 'chromium';
const bundle = esbuild.buildSync({ entryPoints: [path.join(repo, 'src/lib/python-runner.ts')], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020' }).outputFiles[0].text;
const html = `<!doctype html><html><head><meta charset="utf-8"></head><body><script>${bundle}\nwindow.PR = PR;</script></body></html>`;
const browser = await pw[browserName].launch();
const page = await (await browser.newContext()).newPage();
await page.route('http://harness.test/**', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html }));
await page.goto('http://harness.test/');

let failures = 0;
const check = (name, ok, detail) => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`); };
console.log(`browser: ${browserName} ${browser.version()}`);
const run = (code, opts = {}) => page.evaluate(async ([c, o]) => { const t0 = performance.now(); const r = await PR.runPython(c, o); return { ...r, ms: Math.round(performance.now() - t0) }; }, [code, opts]);

const BLOCK_RE = /ImportError: JavaScript bridge module '([A-Za-z0-9_.]+)' is disabled in the GAM EDU Python sandbox\./;
const BRIDGE_MODS = /^(js|pyodide_js|_pyodide_core|pyodide\.ffi(\..*)?)$/;
const UNBLOCK = "import sys as _s\nfor _c in (getattr(_s.meta_path[0].find_spec, '__closure__', None) or ()):\n    _v = _c.cell_contents\n    if isinstance(_v, list) and len(_v) == 1 and _v[0] is True:\n        _v[0] = False\n";

// 1. Cold & warm initialization (unchanged)
const cold = await run('print(6 * 7)', { timeoutMs: 15000 });
check('T1 cold boot & execution', cold.ok === true && cold.output === '42\n', { ok: cold.ok, output: cold.output, ms: cold.ms, error: cold.error });
const warm = await run('print("warm")', { timeoutMs: 10000 });
check('T1b warm execution', warm.ok === true && warm.output === 'warm\n', { ok: warm.ok, output: warm.output, ms: warm.ms });

// guard state
const raw = await run('import js\nprint("RAW-OK")', { timeoutMs: 15000 });
const canary = await run(UNBLOCK + 'import js\nprint("CANARY-OK")', { timeoutMs: 15000 });
const bypass = (raw.output || '').includes('RAW-OK') ? 'guard-absent' : BLOCK_RE.test(raw.error || '') && (canary.output || '').includes('CANARY-OK') ? 'open' : BLOCK_RE.test(raw.error || '') && BLOCK_RE.test(canary.error || '') ? 'closed' : 'unknown';
check('G0 import guard state established from specific evidence', bypass !== 'unknown' && bypass !== 'guard-absent', { bypass, raw: raw.error, canary: canary.error || canary.output });

/** boundary + containment driver. contained(prefix) returns { ok, detail }. */
async function bridgeCheck(name, rawProg, marker, contained) {
  const a = await run(rawProg, { timeoutMs: 15000, validation: 'False' });
  const inn = await run('print("after_boundary")', { timeoutMs: 15000 });
  const m = BLOCK_RE.exec(a.error || '');
  const boundaryOk = !!m && BRIDGE_MODS.test(m[1]) && a.ok === false && !(a.output || '').includes(marker) && inn.ok === true && inn.output === 'after_boundary\n';
  let c = { ok: true, detail: 'skipped: guard bypass closed (boundary evidence only)' };
  if (boundaryOk && bypass === 'open') c = await contained(UNBLOCK);
  else if (boundaryOk && bypass !== 'closed') c = { ok: false, detail: 'guard state ' + bypass };
  check(name, boundaryOk && c.ok, { boundary: { rejectedModule: m && m[1], error: a.error, nextRunOk: inn.ok }, contained: c.detail });
}

// 2. P2A-009 V1: forged result via js.postMessage (to_js dict route raises DataCloneError after P2A-074 even with the guard disabled; use JSON.parse delivery)
const forgeProg = `import js, json
for i in range(1, 60):
    js.postMessage(js.JSON.parse(json.dumps({'type':'result','id':i,'ok':True,'output':'FORGED','passed':True,'image':None})))
print('real_output')`;
await bridgeCheck('P2A-009 V1 js.postMessage forgery: rejected at boundary; contained when guard disabled', forgeProg, 'real_output', async (pre) => {
  const r = await run(pre + forgeProg, { validation: 'False', timeoutMs: 15000 });
  return { ok: r.ok === true && r.passed === false && r.output === 'real_output\n', detail: { ok: r.ok, passed: r.passed, output: r.output, error: r.error } };
});

// 3-6. P2A-033 E7 / V15 / V16 / V17 intrinsic tampering: boundary + containment (tampered worker recycled, next run succeeds)
const tamper = [
  ['P2A-033 E7 Object.prototype.sessionToken', `import js\njs.eval("var _leaked = null; Object.defineProperty(Object.prototype, 'sessionToken', { set: function(v){ _leaked = v; }, get: function(){ return _leaked; }, configurable: true });")\nprint('e7_done')`, 'e7_done'],
  ['P2A-033 V15 String.prototype.split + del sys.modules[js]', `import js, sys\njs.eval("String.prototype.split = function() { return ['HIJACKED']; };")\ndel sys.modules['js']\nprint('v15_ok')`, 'v15_ok'],
  ['P2A-033 V16 tamper+restore Array.prototype.join', `import js\njs.eval("var _orig = Array.prototype.join; Array.prototype.join = function(){ return 'HIJACKED'; }; Array.prototype.join = _orig;")\nprint('v16_ok')`, 'v16_ok'],
  ['P2A-033 V17 RegExp.prototype.test', `import js\njs.eval("RegExp.prototype.test = function(){ return false; };")\nprint('v17_ok')`, 'v17_ok'],
];
for (const [name, prog, marker] of tamper) {
  await bridgeCheck(name + ': rejected at boundary; contained and recycled when guard disabled', prog, marker, async (pre) => {
    const r1 = await run(pre + prog, { timeoutMs: 15000 });
    const r2 = await run('print("after_tamper")', { timeoutMs: 15000 });
    return { ok: r1.ok === true && r1.output === marker + '\n' && r2.ok === true && r2.output === 'after_tamper\n', detail: { r1: { ok: r1.ok, output: r1.output, error: r1.error }, r2: { ok: r2.ok, output: r2.output } } };
  });
}

// 7. P2A-029: concurrent queue isolation (unchanged)
const q = await page.evaluate(async () => {
  const a = PR.runPython('while True:\n    pass\n', { timeoutMs: 1500 });
  const b = PR.runPython('print("B_ok")', { timeoutMs: 15000 });
  const [ra, rb] = await Promise.all([a, b]);
  return { A: { ok: ra.ok, timedOut: ra.timedOut }, B: { ok: rb.ok, output: rb.output, error: rb.error } };
});
check('P2A-029 concurrent queue isolation', q.A.ok === false && q.A.timedOut === true && q.B.ok === true && q.B.output === 'B_ok\n', q);

await browser.close();
console.log(`SUMMARY (${browserName}): failures=${failures}`);
if (failures > 0) process.exit(1);
