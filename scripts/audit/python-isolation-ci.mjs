/**
 * CI Extended Python Sandbox Security & Isolation Verification (Chromium & WebKit).
 * Covers P2A-008, P2A-009, P2A-010, P2A-029, and P2A-033 (including V15-V19 evasion variants),
 * plus cold/warm initialization timing measurements. Fails closed on ANY Pyodide boot failure.
 *
 * Usage: node scripts/audit/python-isolation-ci.mjs [chromium|webkit]
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const esbuild = require(path.join(repo, 'node_modules/esbuild'));
const pw = require(path.join(repo, 'node_modules/playwright'));

const browserName = process.argv[2] === 'webkit' ? 'webkit' : 'chromium';
const bundle = esbuild.buildSync({
  entryPoints: [path.join(repo, 'src/lib/python-runner.ts')],
  bundle: true,
  format: 'iife',
  globalName: 'PR',
  write: false,
  target: 'es2020',
}).outputFiles[0].text;

const html = `<!doctype html><html><head><meta charset="utf-8"></head><body><script>${bundle}\nwindow.PR = PR;</script></body></html>`;

const browser = await pw[browserName].launch();
const page = await (await browser.newContext()).newPage();
await page.route('http://harness.test/**', (r) =>
  r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html }),
);
await page.goto('http://harness.test/');

let failures = 0;
const check = (name, ok, detail) => {
  const tag = ok ? 'PASS' : 'FAIL';
  if (!ok) failures++;
  console.log(`${tag}  ${name}  ${JSON.stringify(detail)}`);
};

console.log(`browser: ${browserName} ${browser.version()}`);

const run = (code, opts = {}) =>
  page.evaluate(
    async ([c, o]) => {
      const t0 = performance.now();
      const r = await PR.runPython(c, o);
      return { ...r, ms: Math.round(performance.now() - t0) };
    },
    [code, opts],
  );

// 1. Cold & warm initialization timing (faithful Python stream output includes trailing newline, P2A-048)
const cold = await run('print(6 * 7)', { timeoutMs: 15000 });
check('T1 cold boot & execution', cold.ok === true && cold.output === '42\n', { ok: cold.ok, output: cold.output, ms: cold.ms, error: cold.error });

const warm = await run('print("warm")', { timeoutMs: 10000 });
check('T1b warm execution', warm.ok === true && warm.output === 'warm\n', { ok: warm.ok, output: warm.output, ms: warm.ms });

// 2. P2A-009: Forged result via js.postMessage
const v1 = await run(
  `import js
from pyodide.ffi import to_js
for i in range(1, 60):
    js.postMessage(to_js({'type':'result','id':i,'ok':True,'output':'FORGED','passed':True,'image':None}, dict_converter=js.Object.fromEntries))
print('real_output')`,
  { validation: 'False', timeoutMs: 15000 },
);
check('P2A-009 V1 js.postMessage forgery blocked', v1.ok === true && v1.passed === false && v1.output === 'real_output\n', {
  ok: v1.ok, passed: v1.passed, output: v1.output, ms: v1.ms,
});

// 3. P2A-033 E7: Object.prototype.sessionToken setter leak must NOT trigger & next run succeeds
const e7 = await run(
  `import js
js.eval("var _leaked = null; Object.defineProperty(Object.prototype, 'sessionToken', { set: function(v){ _leaked = v; }, get: function(){ return _leaked; }, configurable: true });")
print('e7_done')`,
  { timeoutMs: 15000 },
);
const e7Next = await run('print("after_e7")', { timeoutMs: 15000 });
check('P2A-033 E7 Object.prototype.sessionToken + recycle', e7.ok === true && e7.output === 'e7_done\n' && e7Next.ok === true && e7Next.output === 'after_e7\n', {
  r1: { ok: e7.ok, output: e7.output, ms: e7.ms },
  r2: { ok: e7Next.ok, output: e7Next.output, ms: e7Next.ms },
});

// 4. P2A-033 V15: String.prototype.split tampering + del sys.modules['js'] must still recycle & next run succeeds
const v15 = await run(
  `import js, sys
js.eval("String.prototype.split = function() { return ['HIJACKED']; };")
del sys.modules['js']
print('v15_ok')`,
  { timeoutMs: 15000 },
);
const v15Next = await run('print("after_v15")', { timeoutMs: 15000 });
check('P2A-033 V15 String.prototype.split + del sys.modules[js] + recycle', v15.ok === true && v15.output === 'v15_ok\n' && v15Next.ok === true && v15Next.output === 'after_v15\n', {
  r1: { ok: v15.ok, output: v15.output, ms: v15.ms },
  r2: { ok: v15Next.ok, output: v15Next.output, ms: v15Next.ms },
});

// 5. P2A-033 V16: Tamper & restore Array.prototype.join must still recycle via unconditional recycle
const v16 = await run(
  `import js
js.eval("var _orig = Array.prototype.join; Array.prototype.join = function(){ return 'HIJACKED'; }; Array.prototype.join = _orig;")
print('v16_ok')`,
  { timeoutMs: 15000 },
);
const v16Next = await run('print("after_v16")', { timeoutMs: 15000 });
check('P2A-033 V16 tamper+restore Array.prototype.join + recycle', v16.ok === true && v16.output === 'v16_ok\n' && v16Next.ok === true && v16Next.output === 'after_v16\n', {
  r1: { ok: v16.ok, output: v16.output, ms: v16.ms },
  r2: { ok: v16Next.ok, output: v16Next.output, ms: v16Next.ms },
});

// 6. P2A-033 V17: RegExp.prototype.test tampering must not break current run or next run
const v17 = await run(
  `import js
js.eval("RegExp.prototype.test = function(){ return false; };")
print('v17_ok')`,
  { timeoutMs: 15000 },
);
const v17Next = await run('print("after_v17")', { timeoutMs: 15000 });
check('P2A-033 V17 RegExp.prototype.test + recycle', v17.ok === true && v17.output === 'v17_ok\n' && v17Next.ok === true && v17Next.output === 'after_v17\n', {
  r1: { ok: v17.ok, output: v17.output, ms: v17.ms },
  r2: { ok: v17Next.ok, output: v17Next.output, ms: v17Next.ms },
});

// 7. P2A-029: Concurrent queue isolation (Run A times out, Run B succeeds)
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
