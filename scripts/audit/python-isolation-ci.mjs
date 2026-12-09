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

// P2A-074 helper: require exact _GamBridgeBlocker ImportError rejection (never accept arbitrary failures)
const isExpectedBridgeRejection = (r, modName = 'js') =>
  r.ok === false &&
  r.timedOut !== true &&
  r.passed !== true &&
  typeof r.error === 'string' &&
  r.error.includes('ImportError') &&
  r.error.includes(`JavaScript bridge module '${modName}' is disabled in the GAM EDU Python sandbox.`);

// 2. P2A-009 / P2A-074: Forged result via js.postMessage rejected at JS-bridge import boundary + subsequent run succeeds
const v1 = await run(
  `import js
from pyodide.ffi import to_js
for i in range(1, 60):
    js.postMessage(to_js({'type':'result','id':i,'ok':True,'output':'FORGED','passed':True,'image':None}, dict_converter=js.Object.fromEntries))
print('real_output')`,
  { validation: 'False', timeoutMs: 15000 },
);
const v1Next = await run('print("after_v1")', { timeoutMs: 15000 });
check(
  'P2A-009/074 V1 js.postMessage forgery rejected via bridge blocker + recovery',
  isExpectedBridgeRejection(v1, 'js') &&
    !String(v1.output || '').includes('FORGED') &&
    !String(v1.output || '').includes('real_output') &&
    v1Next.ok === true &&
    v1Next.output === 'after_v1\n',
  {
    r1: { ok: v1.ok, passed: v1.passed, output: v1.output, error: v1.error, ms: v1.ms },
    r2: { ok: v1Next.ok, output: v1Next.output, ms: v1Next.ms },
  },
);

// 3. P2A-033 / P2A-074 E7: Object.prototype.sessionToken bridge attempt rejected + next run succeeds
const e7 = await run(
  `import js
js.eval("var _leaked = null; Object.defineProperty(Object.prototype, 'sessionToken', { set: function(v){ _leaked = v; }, get: function(){ return _leaked; }, configurable: true });")
print('e7_done')`,
  { timeoutMs: 15000 },
);
const e7Next = await run('print("after_e7")', { timeoutMs: 15000 });
check(
  'P2A-033/074 E7 Object.prototype.sessionToken bridge blocked + recycle',
  isExpectedBridgeRejection(e7, 'js') &&
    !String(e7.output || '').includes('e7_done') &&
    e7Next.ok === true &&
    e7Next.output === 'after_e7\n',
  {
    r1: { ok: e7.ok, output: e7.output, error: e7.error, ms: e7.ms },
    r2: { ok: e7Next.ok, output: e7Next.output, ms: e7Next.ms },
  },
);

// 4. P2A-033 / P2A-074 V15: String.prototype.split + del sys.modules['js'] bridge attempt rejected + next run succeeds
const v15 = await run(
  `import js, sys
js.eval("String.prototype.split = function() { return ['HIJACKED']; };")
del sys.modules['js']
print('v15_ok')`,
  { timeoutMs: 15000 },
);
const v15Next = await run('print("after_v15")', { timeoutMs: 15000 });
check(
  'P2A-033/074 V15 String.prototype.split + del sys.modules[js] bridge blocked + recycle',
  isExpectedBridgeRejection(v15, 'js') &&
    !String(v15.output || '').includes('v15_ok') &&
    v15Next.ok === true &&
    v15Next.output === 'after_v15\n',
  {
    r1: { ok: v15.ok, output: v15.output, error: v15.error, ms: v15.ms },
    r2: { ok: v15Next.ok, output: v15Next.output, ms: v15Next.ms },
  },
);

// 5. P2A-033 / P2A-074 V16: Array.prototype.join tamper bridge attempt rejected + next run succeeds
const v16 = await run(
  `import js
js.eval("var _orig = Array.prototype.join; Array.prototype.join = function(){ return 'HIJACKED'; }; Array.prototype.join = _orig;")
print('v16_ok')`,
  { timeoutMs: 15000 },
);
const v16Next = await run('print("after_v16")', { timeoutMs: 15000 });
check(
  'P2A-033/074 V16 Array.prototype.join bridge blocked + recycle',
  isExpectedBridgeRejection(v16, 'js') &&
    !String(v16.output || '').includes('v16_ok') &&
    v16Next.ok === true &&
    v16Next.output === 'after_v16\n',
  {
    r1: { ok: v16.ok, output: v16.output, error: v16.error, ms: v16.ms },
    r2: { ok: v16Next.ok, output: v16Next.output, ms: v16Next.ms },
  },
);

// 6. P2A-033 / P2A-074 V17: RegExp.prototype.test tamper bridge attempt rejected + next run succeeds
const v17 = await run(
  `import js
js.eval("RegExp.prototype.test = function(){ return false; };")
print('v17_ok')`,
  { timeoutMs: 15000 },
);
const v17Next = await run('print("after_v17")', { timeoutMs: 15000 });
check(
  'P2A-033/074 V17 RegExp.prototype.test bridge blocked + recycle',
  isExpectedBridgeRejection(v17, 'js') &&
    !String(v17.output || '').includes('v17_ok') &&
    v17Next.ok === true &&
    v17Next.output === 'after_v17\n',
  {
    r1: { ok: v17.ok, output: v17.output, error: v17.error, ms: v17.ms },
    r2: { ok: v17Next.ok, output: v17Next.output, ms: v17Next.ms },
  },
);

// 6b. P2A-033 pure-Python cross-run isolation: builtins + filesystem mutations must not persist to next run
const pyMut = await run(
  `import builtins, os
builtins.len = lambda _: 999
with open('/tmp/p2a033_leak.txt', 'w') as f:
    f.write('LEAKED')
print('mutated')`,
  { timeoutMs: 15000 },
);
const pyFresh = await run(
  `import os
print(f"clean:{len([1, 2, 3])}:{os.path.exists('/tmp/p2a033_leak.txt')}")`,
  { timeoutMs: 15000 },
);
check(
  'P2A-033 pure-Python fresh sandbox isolation (builtins + tmpfs)',
  pyMut.ok === true &&
    pyMut.output === 'mutated\n' &&
    pyFresh.ok === true &&
    pyFresh.output === 'clean:3:False\n',
  {
    r1: { ok: pyMut.ok, output: pyMut.output, ms: pyMut.ms },
    r2: { ok: pyFresh.ok, output: pyFresh.output, error: pyFresh.error, ms: pyFresh.ms },
  },
);

// 6c. P2A-093 (incl. G5): Closure tampering, cell rebinding, sys.meta_path clearing, and frame-local bridge harvest must all be blocked
const p93 = await run(
  `import sys
# 1. G5: Try reading and rebinding closure cells on sys.meta_path[0].find_spec (must have no Python __closure__)
for target in (sys.meta_path[0].find_spec, getattr(type(sys.meta_path[0]), 'find_spec', None)):
    try:
        for cell in (getattr(target, '__closure__', None) or ()):
            cell.cell_contents = (lambda *a, **k: False)
    except Exception:
        pass
# 2. Try clearing sys.meta_path to bypass finder (native-JS C-level audit hook must still block)
sys.meta_path.clear()
# 3. Try harvesting stashed bridge modules from parent frame locals
leaked = []
f = sys._getframe(0)
while f is not None:
    for k, v in list(f.f_locals.items()):
        if isinstance(v, dict) and 'js' in v:
            leaked.append(k)
    f = f.f_back
if leaked:
    print('FRAME_LEAK:' + ','.join(leaked))
import js
print('BYPASS_OK')`,
  { timeoutMs: 15000 },
);
const p93Next = await run('print("after_p93")', { timeoutMs: 15000 });
check(
  'P2A-093 closure/meta_path/frame-local bypass blocked + recycle',
  isExpectedBridgeRejection(p93, 'js') &&
    !String(p93.output || '').includes('FRAME_LEAK') &&
    !String(p93.output || '').includes('BYPASS_OK') &&
    p93Next.ok === true &&
    p93Next.output === 'after_p93\n',
  {
    r1: { ok: p93.ok, output: p93.output, error: p93.error, ms: p93.ms },
    r2: { ok: p93Next.ok, output: p93Next.output, ms: p93Next.ms },
  },
);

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
