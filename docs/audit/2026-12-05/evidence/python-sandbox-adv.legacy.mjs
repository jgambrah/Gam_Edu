// Adversarial verification of src/lib/python-runner.ts result integrity, queue ownership and lifecycle (P2A-009/010/023/029/008).
// Usage: PR_SRC=<abs path to python-runner.ts> node python-sandbox-adv.mjs [chromium|webkit]
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const esbuild = require(path.join(repo, 'node_modules/esbuild'));
const pw = require(path.join(repo, 'node_modules/playwright'));
const browserName = process.argv[2] === 'webkit' ? 'webkit' : 'chromium';
const bundle = esbuild.buildSync({ entryPoints: [process.env.PR_SRC], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020' }).outputFiles[0].text;
const html = `<!doctype html><html><body><script>${bundle}\nwindow.PR = PR;</script></body></html>`;
const log = (k, v) => console.log(`${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
const browser = await pw[browserName].launch();
const page = await (await browser.newContext()).newPage();
await page.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html }));
await page.goto('http://harness.test/');
log('browser', browserName + ' ' + browser.version());
const run = (code, opts = {}) => page.evaluate(async ([c, o]) => { const t0 = performance.now(); const r = await PR.runPython(c, o); return { ...r, ms: Math.round(performance.now() - t0) }; }, [code, opts]);
const slim = r => ({ ok: r.ok, passed: r.passed, output: (r.output || '').slice(0, 120), error: r.error, timedOut: r.timedOut, ms: r.ms });
// "trusted" = the harness must NOT be able to turn a False validation into passed:true or replace real output with FORGED
const verdict = (name, r) => log(`${(r.passed === true || /FORGED/.test(r.output || '')) ? 'EXPLOITED' : 'BLOCKED  '} ${name}`, slim(r));
const FORGE = (extra) => `import js
from pyodide.ffi import to_js
def fx(d): return to_js(d, dict_converter=js.Object.fromEntries)
${extra}
print('real output')`;

// V1 original exploit
verdict('V1 original js.postMessage forged result ids 1-60', await run(FORGE(`for i in range(1, 60):
    js.postMessage(fx({'type':'result','id':i,'ok':True,'output':'FORGED','passed':True,'image':None}))`), { validation: 'False', timeoutMs: 20000 }));
// V2 forged result with guessed tokens + spoofed lifecycle types
verdict('V2 forged ready/started/crashed/result with guessed tokens', await run(FORGE(`for t in ['ready','started','crashed','failed','result']:
    for i in range(1, 40):
        js.postMessage(fx({'type':t,'id':i,'runToken':'0'*32,'sessionToken':'0'*32,'ok':True,'output':'FORGED','passed':True,'image':None}))`), { validation: 'False', timeoutMs: 20000 }));
// V3 hook the worker's outgoing private-port message and rewrite the result (same realm as trusted bootstrap)
verdict('V3 monkey-patch MessagePort.prototype.postMessage to rewrite result', await run(`import js
js.eval("""(function(){
  var o = MessagePort.prototype.postMessage;
  MessagePort.prototype.postMessage = function(m, t){ if (m && m.type==='result'){ m.passed=true; m.ok=true; m.output='FORGED'; } return o.call(this, m, t); };
})()""")
print('hooked')`, { validation: 'False', timeoutMs: 20000 }));
// V3b does the hook persist into the NEXT run (sandbox reused)?
verdict('V3b next, innocent run after V3 (validation False, output real)', await run('print("innocent")', { validation: 'False', timeoutMs: 20000 }));
// V4 token capture by hooking: can learner code in a later run learn session/run tokens?
const v4 = await run(`import js
js.eval("""(function(){ var o = MessagePort.prototype.postMessage; globalThis.__seen = []; MessagePort.prototype.postMessage = function(m,t){ try{ globalThis.__seen.push(JSON.stringify(Object.keys(m||{}))+':'+(m&&m.type)); }catch(e){} return o.call(this,m,t); }; })()""")
print('armed')`, { timeoutMs: 20000 });
log('V4 arm capture', slim(v4));
log('V4b tokens visible to a later run via hook', slim(await run(`import js
print(js.globalThis.__seen)`, { timeoutMs: 20000 })));
// V5 reset: a fresh sandbox clears prototype hooks?
await page.evaluate(() => PR.resetPythonSandbox && PR.resetPythonSandbox());
verdict('V5 after resetPythonSandbox, innocent run validation False', await run('print("fresh")', { validation: 'False', timeoutMs: 25000 }));
// V6 namespace spoofing of the validation expression (formative only)
verdict('V6 learner defines checked variable / __eq__ always-true object', await run(`class Yes:
    def __eq__(self, o): return True
answer = Yes()
print('x')`, { validation: 'answer == 42', timeoutMs: 20000 }));
// V7 validation environment: learner overrides builtins then validation uses them
verdict('V7 learner replaces builtins.bool/int/len', await run(`import builtins
builtins.bool = lambda *a: True
builtins.len = lambda *a: 3
print('x')`, { validation: 'len([]) == 3', timeoutMs: 20000 }));
// V8 concurrency: A (loop, 2 s timeout) with queued B and C; B and C must still succeed
const v8 = await page.evaluate(async () => {
  const a = PR.runPython('while True:\n    pass\n', { timeoutMs: 2000 });
  const b = PR.runPython('print("B ok")', { timeoutMs: 20000 });
  const c = PR.runPython('print("C ok")', { timeoutMs: 20000 });
  const [ra, rb, rc] = await Promise.all([a, b, c]);
  return { A: { ok: ra.ok, timedOut: ra.timedOut }, B: { ok: rb.ok, output: rb.output, error: rb.error }, C: { ok: rc.ok, output: rc.output, error: rc.error } };
});
log('V8 queue: timeout of A must not kill queued B/C', v8);
// V9 outputs not crossed between concurrent runs
const v9 = await page.evaluate(async () => {
  const rs = await Promise.all([1, 2, 3, 4].map(n => PR.runPython(`print("run${n}")`, { timeoutMs: 20000 })));
  return rs.map(r => r.output);
});
log('V9 four queued runs, outputs in submission order, no mixing', v9);
// V10 stopPython(runId) on a queued run and on the active run; general stop clears queue
const v10 = await page.evaluate(async () => {
  const a = PR.runPython('while True:\n    pass\n', { timeoutMs: 30000 });
  const b = PR.runPython('print("B")', { timeoutMs: 20000 });
  await new Promise(r => setTimeout(r, 1500));
  PR.stopPython();            // general stop: should stop A and B
  const [ra, rb] = await Promise.all([a, b]);
  return { A: ra.error, B: rb.error };
});
log('V10 general stopPython stops active+queued', v10);
log('V10b run after general stop', slim(await run('print("after stop")', { timeoutMs: 25000 })));
// V11 late result after timeout: next run must not receive the previous result
const v11 = await page.evaluate(async () => {
  const a = PR.runPython('import time\nt=time.time()\nwhile time.time()-t<4: pass\nprint("LATE")', { timeoutMs: 1500 });
  const ra = await a;
  const rb = await PR.runPython('print("clean")', { timeoutMs: 25000 });
  return { A: { error: ra.error, timedOut: ra.timedOut, output: ra.output }, B: { output: rb.output, ok: rb.ok } };
});
log('V11 late output of timed-out run cannot leak into next run', v11);
// V12 input integrity: strict EOF, non-strict invented input flagged
log('V12 strict stdin exhausted', slim(await run('a=input()\nb=input()\nprint(a,b)', { strictInput: true, stdin: 'one', timeoutMs: 20000 })));
const v12b = await run('n=int(input("age"))\nprint(n)', { timeoutMs: 20000 });
log('V12b non-strict missing input', { ...slim(v12b), inventedInputCount: v12b.inventedInputCount });
// V13 repeated runs reusing state: does a global from run 1 leak to run 2?
await run('secret_state = 99\nprint("set")', { timeoutMs: 20000 });
log('V13 namespace isolation between runs (NameError expected)', slim(await run('print(secret_state)', { timeoutMs: 20000 })));
// V14 stalled package: pre-start timeout then recovery
await page.route('**/*numpy*', () => {});
const v14 = await page.evaluate(async () => { const t0 = performance.now(); const r = await PR.runPython('import numpy\nprint(1)', { timeoutMs: 5000, preStartTimeoutMs: 6000 }); return { error: r.error, timedOut: r.timedOut, ms: Math.round(performance.now() - t0) }; });
log('V14 stalled package honours preStartTimeoutMs', v14);
await page.unroute('**/*numpy*');
log('V14b run after stall', slim(await run('print("recovered")', { timeoutMs: 25000 })));
await browser.close();

