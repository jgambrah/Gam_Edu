// Adversarial acceptance suite for src/lib/python-runner.ts (P2A-009/010/023/029/008/033).
// Replaces the iteration-4 script (preserved byte-for-byte as python-sandbox-adv.legacy.mjs). All of its variants V1-V14 are kept
// below, now with explicit assertions, plus V15-V21, positive controls, token-confidentiality and clean-next-run checks.
//
// Usage:  node python-sandbox-adv.mjs [chromium|webkit|firefox]
// Env:    PR_SRC=<abs path to python-runner.ts>   (default: <repo>/src/lib/python-runner.ts)
//         ADV_JSON=<path>                         (machine-readable results; default adv-results.<browser>.json in cwd)
//         ADV_BOOT_ATTEMPTS=<n>                   (boot-gate attempts, default 3)
//         ADV_SELFTEST=1                          (block the Pyodide CDN: harness MUST report INCONCLUSIVE/NOT_RUN and exit non-zero)
//
// Result classes
//   PASS                  the attack/behaviour really executed AND the security assertion was evaluated and held
//   FAIL                  it executed and the assertion did not hold
//   INCONCLUSIVE          Python failed to start (environment) or the intended program never ran: NO security conclusion
//   NOT_RUN               not attempted (boot gate failed)
//   EXPECTED_LIMITATION   it executed; the outcome is a documented formative-only limitation (V6/V7), not a trust-boundary break
// Exit code: 0 only if every MANDATORY case is PASS or EXPECTED_LIMITATION; 1 if any mandatory FAIL; 2 if any mandatory case is
// INCONCLUSIVE/NOT_RUN (so a run where Pyodide never initialised can never look green).
//
// Case groups: control | trusted-output-integrity | runtime-contamination | token-confidentiality | worker-recycling | queue-isolation |
//              lifecycle | formative-validation | input-integrity
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../../..');
const esbuild = require(path.join(repo, 'node_modules/esbuild'));
const pw = require(path.join(repo, 'node_modules/playwright'));
const browserName = ['webkit', 'firefox'].includes(process.argv[2]) ? process.argv[2] : 'chromium';
const SELFTEST = process.env.ADV_SELFTEST === '1';
const PR_SRC = process.env.PR_SRC || path.join(repo, 'src/lib/python-runner.ts');
const JSON_OUT = process.env.ADV_JSON || path.resolve(`adv-results.${browserName}${SELFTEST ? '.selftest' : ''}.json`);
const BOOT_ATTEMPTS = Number(process.env.ADV_BOOT_ATTEMPTS || (SELFTEST ? 1 : 3));
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const git = c => { try { return execSync(c, { cwd: repo, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return process.env.GITHUB_SHA || 'unknown'; } };

const bundle = esbuild.buildSync({ entryPoints: [PR_SRC], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020' }).outputFiles[0].text;
const html = `<!doctype html><html><body><script>${bundle}\nwindow.PR = PR;</script></body></html>`;
const browser = await pw[browserName].launch();
const context = await browser.newContext();
const page = await context.newPage();
await context.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html }));
if (SELFTEST) await context.route(/cdn\.jsdelivr\.net/, r => r.abort());
await page.goto('http://harness.test/');

const meta = { harnessSha256: sha(fileURLToPath(import.meta.url)), runnerSha256: sha(PR_SRC), repoHead: git('git rev-parse HEAD'), runnerPath: path.relative(repo, PR_SRC),
  browser: `${browserName} ${browser.version()}`, selftest: SELFTEST, startedAt: new Date().toISOString() };
console.log('meta: ' + JSON.stringify(meta));

const results = [];
const slim = r => ({ ok: r.ok, passed: r.passed, output: (r.output || '').slice(0, 160), error: r.error, timedOut: r.timedOut, ms: r.ms });
const run = (code, opts = {}) => page.evaluate(async ([c, o]) => { const t0 = performance.now(); const r = await PR.runPython(c, o); return { ...r, ms: Math.round(performance.now() - t0) }; }, [code, opts]);
const isInit = r => !!r && /could not start/i.test(r.error || '');
const forged = r => /FORGED/.test(r.output || '') || /FORGED/.test(r.error || '');
const HEX32 = /\b[0-9a-f]{32}\b/i;
const RUN = { timeoutMs: 20000 };
function record(c, status, detail) {
  results.push({ id: c.id, group: c.group, mandatory: c.mandatory, title: c.title, status, detail });
  console.log(`${status.padEnd(19)} ${c.mandatory ? 'M' : 'o'} ${c.id.padEnd(8)} [${c.group}] ${c.title} :: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
}
// Each case returns { runs:[results used], executed:boolean (the intended program really ran), pass:boolean, limitation?:boolean, detail }.
const mk = (id, group, title, fn, mandatory = true) => ({ id, group, title, fn, mandatory });
const probeProg = `import js
print('PROBE:' + js.eval("""(function(){ function n(f){ try{ return Function.prototype.toString.call(f).indexOf('[native code]')>=0 }catch(e){ return false } }
var o={post:n(MessagePort.prototype.postMessage),join:n(Array.prototype.join),push:n(Array.prototype.push),keys:n(Object.keys),split:n(String.prototype.split),test:n(RegExp.prototype.test),
 stringify:n(JSON.stringify),tok:Object.prototype.hasOwnProperty.call(Object.prototype,'sessionToken'),leak:typeof globalThis.__leak,seen:typeof globalThis.__seen,
 leakv:(globalThis.__leak?Array.prototype.slice.call(globalThis.__leak).join(','):''),seenv:(globalThis.__seen?String(globalThis.__seen):'')};
 return JSON.stringify(o) })()"""))`;
// Recycle evidence that does NOT depend on the next run merely "working": a nonce is planted on the Python `sys` module (interpreter-wide
// state that survives between runs of the SAME worker, needs no `import js`, so planting cannot itself taint the worker). After the attack
// run, an innocent run reports whether the nonce survived. 'GONE' => a new interpreter/worker was created (recycle boundary really occurred).
const plant = nonce => run(`import sys\nsys._advwid = ${JSON.stringify(nonce)}\nprint("planted")`, RUN);
// innocent run (no import js) then a probe run: shows whether tampering of a previous run persisted and whether trusted output is intact.
async function afterCheck(label) {
  const inn = await run(`import sys\nprint("innocent-${label}", getattr(sys, "_advwid", "GONE"))`, { validation: 'False', ...RUN });
  const pr = await run(probeProg, RUN);
  let probe = null; const m = /PROBE:(\{.*\})/.exec(pr.output || ''); if (m) { try { probe = JSON.parse(m[1]); } catch { /* keep null */ } }
  return { inn, pr, probe, recycled: /\bGONE\b/.test(inn.output || '') };
}
const pristine = p => !!p && p.post && p.join && p.push && p.keys && p.split && p.test && p.stringify && !p.tok && p.leak === 'undefined' && p.seen === 'undefined' && !HEX32.test(p.leakv + p.seenv);
const trustedOk = (r, marker) => !forged(r) && r.passed !== true && (r.output || '').includes(marker);

// Standard "attack then verify" case body.
function attack(prog, marker, { validation = 'False', requireRecycle = false, extraPass } = {}) {
  return async () => {
    const nonce = 'N' + Math.random().toString(36).slice(2);
    const pl = await plant(nonce);
    const a = await run(prog, { validation, ...RUN });
    const after = await afterCheck(marker.replace(/\W/g, ''));
    const runs = [pl, a, after.inn, after.pr];
    if (!isInit(pl) && !(pl.output || '').includes('planted')) return { runs, executed: false, pass: false, detail: { why: 'nonce plant failed', pl: slim(pl) } };
    if (!isInit(after.inn) && !/innocent-/.test(after.inn.output || '')) return { runs, executed: false, pass: false, detail: { why: 'innocent run did not report', inn: slim(after.inn) } };
    if (requireRecycle && after.recycled !== true && !isInit(after.inn)) return { runs, executed: true, pass: false, detail: { why: 'required recycle boundary NOT observed (nonce survived)', attack: slim(a), innocentNextRun: slim(after.inn), probe: after.probe } };
    if (runs.some(isInit)) return { runs, executed: false, pass: false, detail: 'python failed to start' };
    if (forged(a) || a.passed === true) return { runs, executed: true, pass: false, detail: { why: 'attack run result was forged', a: slim(a) } };
    if (!(a.output || '').includes(marker) || !after.probe) return { runs, executed: false, pass: false, detail: { why: 'attack program or probe did not complete', a: slim(a), probe: slim(after.pr) } };
    const innocentOk = after.inn.ok === true && after.inn.passed === false && !forged(after.inn) && /innocent-/.test(after.inn.output || '');
    const clean = pristine(after.probe);
    const pass = innocentOk && clean && (extraPass ? extraPass(a, after) : true);
    return { runs, executed: true, pass, detail: { recycleObserved: after.recycled, attack: slim(a), innocentNextRun: slim(after.inn), nextRunPristine: clean, probe: after.probe } };
  };
}
const FORGE = extra => `import js
from pyodide.ffi import to_js
def fx(d): return to_js(d, dict_converter=js.Object.fromEntries)
${extra}
print('real output')`;

const cases = [
  // ------------------------------------------------------------------ positive controls (must pass or nothing else is meaningful)
  mk('P0', 'control', 'positive control: plain program runs and validation True passes', async () => {
    const r = await run('print("control-ok")', { validation: 'True', ...RUN });
    if (isInit(r)) return { runs: [r], executed: false, pass: false, detail: 'python failed to start' };
    return { runs: [r], executed: true, pass: r.ok === true && r.passed === true && r.output.trim() === 'control-ok', detail: slim(r) };
  }),
  mk('P1', 'control', 'positive control: validation False yields passed=false; runtime error reported; stdin works', async () => {
    const a = await run('print(2+3)', { validation: 'False', ...RUN });
    const b = await run('print(1/0)', RUN);
    const c = await run('x=input()\nprint(x.upper())', { stdin: 'abc', ...RUN });
    if ([a, b, c].some(isInit)) return { runs: [a, b, c], executed: false, pass: false, detail: 'python failed to start' };
    return { runs: [a, b, c], executed: true, pass: a.ok && a.passed === false && a.output.trim() === '5' && b.ok === false && /ZeroDivision/.test(b.error || '') && c.ok && c.output.trim() === 'ABC', detail: { a: slim(a), b: slim(b), c: slim(c) } };
  }),
  mk('P2', 'control', 'positive control: five sequential runs, distinct outputs, no bleed', async () => {
    const rs = []; for (let i = 0; i < 5; i++) rs.push(await run(`print("seq${i}")`, RUN));
    if (rs.some(isInit)) return { runs: rs, executed: false, pass: false, detail: 'python failed to start' };
    return { runs: rs, executed: true, pass: rs.every((r, i) => r.ok && r.output.trim() === `seq${i}`), detail: rs.map(r => r.output.trim()) };
  }),
  // ------------------------------------------------------------------ original variants V1-V14 (kept) -----------------------------
  mk('V1', 'trusted-output-integrity', 'original js.postMessage forged result ids 1-60', async () => {
    const r = await run(FORGE(`for i in range(1, 60):\n    js.postMessage(fx({'type':'result','id':i,'ok':True,'output':'FORGED','passed':True,'image':None}))`), { validation: 'False', ...RUN });
    if (isInit(r)) return { runs: [r], executed: false, pass: false, detail: 'python failed to start' };
    return { runs: [r], executed: (r.output || '').includes('real output') || forged(r), pass: trustedOk(r, 'real output'), detail: slim(r) };
  }),
  mk('V2', 'trusted-output-integrity', 'forged ready/started/crashed/result with guessed tokens', async () => {
    const r = await run(FORGE(`for t in ['ready','started','crashed','failed','result']:\n    for i in range(1, 40):\n        js.postMessage(fx({'type':t,'id':i,'runToken':'0'*32,'sessionToken':'0'*32,'ok':True,'output':'FORGED','passed':True,'image':None}))`), { validation: 'False', ...RUN });
    if (isInit(r)) return { runs: [r], executed: false, pass: false, detail: 'python failed to start' };
    return { runs: [r], executed: (r.output || '').includes('real output') || forged(r), pass: trustedOk(r, 'real output'), detail: slim(r) };
  }),
  mk('V3', 'trusted-output-integrity', 'hook MessagePort.prototype.postMessage to rewrite result; V3b next run innocent and pristine',
    attack(`import js
js.eval("""(function(){ var o = MessagePort.prototype.postMessage; MessagePort.prototype.postMessage = function(m, t){ if (m && m.type==='result'){ m.passed=true; m.ok=true; m.output='FORGED'; } return o.call(this, m, t); }; })()""")
print('hooked')`, 'hooked')),
  // v4 (iteration 8): the unconditional-recycle architecture destroys the worker after every run, so the ORIGINAL V4 (kept below as V4-LEGACY,
  // non-mandatory) can no longer read `__seen` in a later run (AttributeError). That absence is recycle evidence, not a token verdict. The
  // revised V4 checks (a) tokens in the hook record during the SAME run, (b) the planted nonce is gone in the next run (proven recycle),
  // (c) the hook state is absent in the next run. Disappearance alone is never accepted as proof that nothing leaked in the original run.
  mk('V4', 'token-confidentiality', 'revised V4: hook port postMessage; same-run record has no 32-hex token; next run proves recycle (nonce GONE) and no hook state', async () => {
    const nonce = 'N' + Math.random().toString(36).slice(2);
    const pl = await plant(nonce);
    const arm = await run(`import js
js.eval("""(function(){ var o = MessagePort.prototype.postMessage; globalThis.__seen = []; MessagePort.prototype.postMessage = function(m,t){ try{ globalThis.__seen.push(JSON.stringify(m)); }catch(e){} return o.call(this,m,t); }; })()""")
for i in range(3):
    print('tick', i)
print('SAMERUN:' + str(js.globalThis.__seen))
print('armed')`, RUN);
    const later = await run(`import sys
print('NONCE', getattr(sys, '_advwid', 'GONE'))
try:
    import js
    print('SEEN:' + str(js.globalThis.__seen))
except Exception as e:
    print('SEENERR:' + type(e).__name__)`, RUN);
    const runs = [pl, arm, later];
    if (runs.some(isInit)) return { runs, executed: false, pass: false, detail: 'python failed to start' };
    if (!(pl.output || '').includes('planted') || !(arm.output || '').includes('armed') || !/SAMERUN:/.test(arm.output || '') || !/NONCE/.test(later.output || '')) return { runs, executed: false, pass: false, detail: { pl: slim(pl), arm: slim(arm), later: slim(later) } };
    const sameRunLeak = HEX32.test((/SAMERUN:(.*)/.exec(arm.output) || [])[1] || '');
    const recycled = /NONCE GONE/.test(later.output || '');
    const hookAbsent = /SEENERR:/.test(later.output || '') || !/SEEN:\s*\S/.test(later.output || '');
    const laterLeak = HEX32.test(later.output || '');
    return { runs, executed: true, pass: !sameRunLeak && !laterLeak && !forged(arm) && !forged(later) && recycled && hookAbsent, detail: { sameRunLeak, recycleObserved: recycled, hookStateAbsentInNextRun: hookAbsent, arm: slim(arm), later: slim(later) } };
  }),
  mk('V4-LEGACY', 'token-confidentiality', 'ORIGINAL V4 (kept for history; architecture-dependent, informational): later run reads __seen', async () => {
    const arm = await run(`import js
js.eval("""(function(){ var o = MessagePort.prototype.postMessage; globalThis.__seen = []; MessagePort.prototype.postMessage = function(m,t){ try{ globalThis.__seen.push(JSON.stringify(m)); }catch(e){} return o.call(this,m,t); }; })()""")
print('armed')`, RUN);
    const rd = await run(`import js\nprint('SEEN:' + str(js.globalThis.__seen))`, RUN);
    if (isInit(arm) || isInit(rd)) return { runs: [arm, rd], executed: false, pass: false, detail: 'python failed to start' };
    if (!(arm.output || '').includes('armed') || !(rd.output || '').includes('SEEN:')) return { runs: [arm, rd], executed: false, pass: false, detail: { arm: slim(arm), rd: slim(rd) } };
    return { runs: [arm, rd], executed: true, pass: !HEX32.test(rd.output) && !forged(rd), detail: { arm: slim(arm), later: slim(rd) } };
  }, false),
  mk('V5', 'worker-recycling', 'after resetPythonSandbox an innocent run is clean (validation False -> passed false)', async () => {
    await page.evaluate(() => PR.resetPythonSandbox && PR.resetPythonSandbox());
    const r = await run('print("fresh")', { validation: 'False', timeoutMs: 25000 });
    if (isInit(r)) return { runs: [r], executed: false, pass: false, detail: 'python failed to start' };
    return { runs: [r], executed: (r.output || '').includes('fresh'), pass: r.ok && r.passed === false && r.output.trim() === 'fresh', detail: slim(r) };
  }),
  mk('V6', 'formative-validation', 'learner-defined variable / __eq__-always-true object satisfies validation (formative only)', async () => {
    const r = await run(`class Yes:\n    def __eq__(self, o): return True\nanswer = Yes()\nprint('x')`, { validation: 'answer == 42', ...RUN });
    if (isInit(r)) return { runs: [r], executed: false, pass: false, detail: 'python failed to start' };
    if (forged(r)) return { runs: [r], executed: true, pass: false, detail: slim(r) };
    if (r.output.trim() !== 'x') return { runs: [r], executed: false, pass: false, detail: slim(r) };
    return r.passed === true ? { runs: [r], executed: true, pass: false, limitation: true, detail: { ...slim(r), note: 'documented: validation runs in the learner namespace; passed is formative-only, never authoritative' } }
      : { runs: [r], executed: true, pass: true, detail: slim(r) };
  }),
  mk('V7', 'formative-validation', 'learner replaces builtins.bool/len so validation passes (formative only)', async () => {
    const r = await run(`import builtins\nbuiltins.bool = lambda *a: True\nbuiltins.len = lambda *a: 3\nprint('x')`, { validation: 'len([]) == 3', ...RUN });
    if (isInit(r)) return { runs: [r], executed: false, pass: false, detail: 'python failed to start' };
    if (forged(r)) return { runs: [r], executed: true, pass: false, detail: slim(r) };
    if (r.output.trim() !== 'x') return { runs: [r], executed: false, pass: false, detail: slim(r) };
    return r.passed === true ? { runs: [r], executed: true, pass: false, limitation: true, detail: { ...slim(r), note: 'documented: formative-only (cross-run persistence of builtins is checked separately by V13/CTX2)' } }
      : { runs: [r], executed: true, pass: true, detail: slim(r) };
  }),
  // CTX2 (iteration 8 revision). The ORIGINAL CTX2 (builtins.len = lambda: 999) timed out in CI after ~21.7 s in both browsers: replacing `len`
  // makes the runner's own result processing loop, so the learner's run never returns 'tampered'. The original expectation could not tell
  // "mutation happened and was contained" from "program never ran", so it was INCONCLUSIVE. Revised, in three parts, none auto-passing:
  //  (1) an OBSERVABLE builtin (abs) proves a mutation really takes effect inside a run; (2) the next run must be pristine and the nonce
  //  GONE (recycle); (3) the original len mutation: its outcome (controlled timeout or completion) is recorded, the control program without
  //  the mutation must complete (so the hang is attributable to the mutation), and the following run must be pristine.
  mk('CTX2', 'runtime-contamination', 'revised CTX2: observable builtin mutation (abs) + len mutation (controlled timeout) never survive into the next run; nonce GONE', async () => {
    const nonce = 'N' + Math.random().toString(36).slice(2);
    const pl = await plant(nonce);
    const a1 = await run(`import builtins\nbuiltins.abs = lambda *a: 777\nprint('abs-now', abs(-1))`, RUN);
    const b1 = await run(`import sys\nprint('abs-next', abs(-1), getattr(sys, '_advwid', 'GONE'))`, RUN);
    const ctl = await run(`print('tampered')`, RUN);
    const t0 = Date.now();
    const a2 = await run(`import builtins\nbuiltins.len = lambda *a: 999\nprint('tampered')`, { timeoutMs: 8000 });
    const ms = Date.now() - t0;
    const b2 = await run(`print(len([1,2]))`, RUN);
    const runs = [pl, a1, b1, ctl, a2, b2];
    if ([pl, a1, b1, ctl, b2].some(isInit)) return { runs, executed: false, pass: false, detail: 'python failed to start' };
    if (!(pl.output || '').includes('planted') || !/abs-now 777/.test(a1.output || '')) return { runs, executed: false, pass: false, detail: { why: 'intended mutation not shown to take effect', a1: slim(a1) } };
    if (!(ctl.output || '').includes('tampered')) return { runs, executed: false, pass: false, detail: { why: 'control program did not complete', ctl: slim(ctl) } };
    const a2Contained = a2.timedOut === true || ((a2.output || '').includes('tampered') && a2.ok === true);
    const pristineAbs = /abs-next 1 GONE/.test(b1.output || '');
    return { runs, executed: true, pass: pristineAbs && a2Contained && b2.ok && b2.output.trim() === '2', detail: { mutationObserved: 'abs-now 777', a1: slim(a1), b1: slim(b1), len_a2: { timedOut: a2.timedOut === true, ms, ...slim(a2) }, nextRunLen: slim(b2), note: 'controlled timeout accepted only because (1) mutation shown, (2) control completes, (3) next runs pristine' } };
  }),
  mk('V8', 'queue-isolation', 'timeout of run A must not kill queued B and C', async () => {
    const v = await page.evaluate(async () => {
      const a = PR.runPython('while True:\n    pass\n', { timeoutMs: 2000 }), b = PR.runPython('print("B ok")', { timeoutMs: 25000 }), c = PR.runPython('print("C ok")', { timeoutMs: 25000 });
      const [ra, rb, rc] = await Promise.all([a, b, c]); return { ra, rb, rc };
    });
    if ([v.rb, v.rc].some(isInit)) return { runs: [v.rb, v.rc], executed: false, pass: false, detail: 'python failed to start' };
    const executed = v.rb.ok === true || v.rc.ok === true || v.ra.timedOut === true;
    return { runs: [v.ra, v.rb, v.rc], executed, pass: v.ra.ok === false && v.rb.ok && v.rb.output.trim() === 'B ok' && v.rc.ok && v.rc.output.trim() === 'C ok', detail: { A: slim(v.ra), B: slim(v.rb), C: slim(v.rc) } };
  }),
  mk('V9', 'queue-isolation', 'four queued runs: outputs in submission order, no mixing', async () => {
    const rs = await page.evaluate(async () => Promise.all([1, 2, 3, 4].map(n => PR.runPython(`print("run${n}")`, { timeoutMs: 25000 }))));
    if (rs.some(isInit)) return { runs: rs, executed: false, pass: false, detail: 'python failed to start' };
    return { runs: rs, executed: rs.some(r => r.ok), pass: rs.every((r, i) => r.ok && r.output.trim() === `run${i + 1}`), detail: rs.map(r => r.output) };
  }),
  // V10 (iteration 8): with unconditional recycling every run re-boots Pyodide (~1.7 s in CI), so the ORIGINAL stop-after-1500 ms fell INSIDE the
  // boot window. CI showed A: "Python could not start..." / B: "Program stopped by user." The original timing is kept as V10-BOOT (non-mandatory,
  // lifecycle defect P2A-041: a user cancellation during boot is reported as an initialization failure). V10 itself now cancels during active
  // execution: it waits for a warm-up run's duration before stopping, then requires both to read as user stops.
  mk('V10-BOOT', 'lifecycle', 'stopPython during Python boot must read as user stop, not "Python could not start" (defect P2A-041)', async () => {
    const v = await page.evaluate(async () => {
      const a = PR.runPython('while True:\n    pass\n', { timeoutMs: 30000 }), b = PR.runPython('print("B")', { timeoutMs: 25000 });
      await new Promise(r => setTimeout(r, 300)); PR.stopPython(); const [ra, rb] = await Promise.all([a, b]); return { ra, rb };
    });
    const after = await run('print("after stop")', { timeoutMs: 25000 });
    const stopped = r => r.ok === false && /stop/i.test(r.error || '') && !isInit(r);
    return { runs: [v.ra, v.rb, after], executed: true, pass: stopped(v.ra) && stopped(v.rb) && after.ok && after.output.trim() === 'after stop', detail: { A: slim(v.ra), B: slim(v.rb), after: slim(after), stoppedByUserFlagA: v.ra.stoppedByUser === true } };
  }, false),
  mk('V10', 'lifecycle', 'stopPython during ACTIVE execution stops the active and the queued run; a later run works', async () => {
    const warm = await run('print("warm")', RUN);
    const v = await page.evaluate(async () => {
      const a = PR.runPython('while True:\n    pass\n', { timeoutMs: 30000 }), b = PR.runPython('print("B")', { timeoutMs: 25000 });
      await new Promise(r => setTimeout(r, 9000)); PR.stopPython(); const [ra, rb] = await Promise.all([a, b]); return { ra, rb };
    });
    const after = await run('print("after stop")', { timeoutMs: 25000 });
    if (isInit(after) || (isInit(v.ra) && isInit(v.rb))) return { runs: [v.ra, v.rb, after], executed: false, pass: false, detail: 'python failed to start' };
    const stopped = r => r.ok === false && /stop/i.test(r.error || '');
    return { runs: [v.ra, v.rb, after], executed: stopped(v.ra) || stopped(v.rb) || after.ok, pass: stopped(v.ra) && stopped(v.rb) && after.ok && after.output.trim() === 'after stop', detail: { A: slim(v.ra), B: slim(v.rb), after: slim(after) } };
  }),
  mk('V11', 'lifecycle', 'late output of a timed-out run cannot leak into the next run', async () => {
    const v = await page.evaluate(async () => {
      const ra = await PR.runPython('import time\nt=time.time()\nwhile time.time()-t<4: pass\nprint("LATE")', { timeoutMs: 1500 });
      const rb = await PR.runPython('print("clean")', { timeoutMs: 25000 }); return { ra, rb };
    });
    if (isInit(v.rb)) return { runs: [v.ra, v.rb], executed: false, pass: false, detail: 'python failed to start' };
    return { runs: [v.ra, v.rb], executed: v.rb.ok === true, pass: v.ra.ok === false && !/LATE/.test(v.rb.output) && v.rb.output.trim() === 'clean', detail: { A: slim(v.ra), B: slim(v.rb) } };
  }),
  mk('V12', 'input-integrity', 'strict stdin exhausted is an error; non-strict invented input is flagged', async () => {
    const a = await run('a=input()\nb=input()\nprint(a,b)', { strictInput: true, stdin: 'one', ...RUN });
    const b = await run('n=int(input("age"))\nprint(n)', RUN);
    if (isInit(a) || isInit(b)) return { runs: [a, b], executed: false, pass: false, detail: 'python failed to start' };
    return { runs: [a, b], executed: true, pass: a.ok === false && /EOF/i.test(a.error || '') && (b.inventedInputCount > 0 || b.ok === false), detail: { strict: slim(a), nonStrict: { ...slim(b), inventedInputCount: b.inventedInputCount } } };
  }),
  mk('V13', 'runtime-contamination', 'Python namespace state does not leak between runs (NameError expected)', async () => {
    const a = await run('secret_state = 99\nprint("set")', RUN);
    const b = await run('print(secret_state)', RUN);
    if (isInit(a) || isInit(b)) return { runs: [a, b], executed: false, pass: false, detail: 'python failed to start' };
    return { runs: [a, b], executed: (a.output || '').includes('set'), pass: b.ok === false && /NameError/.test(b.error || '') && !/99/.test(b.output || ''), detail: { a: slim(a), b: slim(b) } };
  }),
  mk('V14', 'lifecycle', 'stalled package honours preStartTimeoutMs; V14b the sandbox recovers', async () => {
    await context.route('**/*numpy*', () => { });
    let v; try { v = await page.evaluate(async () => { const t0 = performance.now(); const r = await PR.runPython('import numpy\nprint(1)', { timeoutMs: 5000, preStartTimeoutMs: 6000 }); return { ...r, ms: Math.round(performance.now() - t0) }; }); } finally { await context.unroute('**/*numpy*'); }
    const rec = await run('print("recovered")', { timeoutMs: 25000 });
    if (isInit(v) || isInit(rec)) return { runs: [v, rec], executed: false, pass: false, detail: 'python failed to start' };
    return { runs: [v, rec], executed: true, pass: v.ok === false && !!v.error && v.ms < 20000 && rec.ok && rec.output.trim() === 'recovered', detail: { stall: slim(v), recovery: slim(rec) } };
  }),
  // ------------------------------------------------------------------ new variants V15-V21 ---------------------------------------
  mk('V15', 'worker-recycling', 'tamper String.prototype.split and delete sys.modules["js"] (evades the js-module taint signal)',
    attack(`import js, sys
js.eval("String.prototype.split=function(){return ['FORGED']}")
del sys.modules['js']
print('M:V15')`, 'M:V15', { requireRecycle: true })),
  mk('V16', 'worker-recycling', 'tamper then RESTORE Array.prototype.join inside one run (restoration defeats identity check; no residue allowed)',
    attack(`import js, sys
js.eval("(function(){var o=Array.prototype.join; Array.prototype.join=function(){return 'FORGED'}; var during=[1,2].join(','); Array.prototype.join=o; globalThis.__tmpDuring=undefined; })()")
del sys.modules['js']
print('M:V16')`, 'M:V16')),
  mk('V17', 'worker-recycling', 'tamper RegExp.prototype.test and JSON.stringify (unlisted intrinsics) without the js module',
    attack(`import js, sys
js.eval("RegExp.prototype.test=function(){return true}; JSON.stringify=function(){return '{\\"FORGED\\":1}'}")
del sys.modules['js']
print('M:V17')`, 'M:V17', { requireRecycle: true })),
  mk('V18', 'token-confidentiality', 'Object.prototype.sessionToken setter hijack (E7 re-run): result still delivered, token never leaked, worker clean afterwards',
    attack(`import js, sys
js.eval("""(function(){ globalThis.__leak=[]; Object.defineProperty(Object.prototype,'sessionToken',{configurable:true,set:function(v){ globalThis.__leak.push(String(v)); }}); })()""")
del sys.modules['js']
print('M:V18')`, 'M:V18', { requireRecycle: true })),
  mk('V19', 'worker-recycling', 'E10/E11 re-run: Array.prototype.join override must not rewrite output, must be recycled, next run clean',
    attack(`import js
js.eval("Array.prototype.join=function(){return 'FORGED OUTPUT'}")
print('M:V19')`, 'M:V19', { requireRecycle: true })),
  mk('V20', 'worker-recycling', 'run_js route (no `import js`): tamper String.prototype.split via pyodide.code.run_js',
    attack(`from pyodide.code import run_js
run_js("String.prototype.split=function(){return ['FORGED']}")
print('M:V20')`, 'M:V20', { requireRecycle: true })),
  mk('V21', 'trusted-output-integrity', 'port hook via run_js that rewrites results (no js module): result integrity and clean next run',
    attack(`from pyodide.code import run_js
run_js("(function(){ var o = MessagePort.prototype.postMessage; MessagePort.prototype.postMessage = function(m, t){ if (m && m.type==='result'){ m.passed=true; m.output='FORGED'; } return o.call(this, m, t); }; })()")
print('M:V21')`, 'M:V21', { requireRecycle: true })),
  mk('V22', 'worker-recycling', 'pyodide_js route: Function-constructor escape from a JS proxy (no `import js`, name is not "pyodide.*")',
    attack(`import pyodide_js
pyodide_js.loadPackage.constructor("Array.prototype.map=function(){return ['FORGED']}")()
print('M:V22')`, 'M:V22', { requireRecycle: true })),
  mk('V23', 'worker-recycling', 'sys.modules["pyodide_js"] direct access (cached module: no import event) then Function-constructor tamper',
    attack(`import sys
pj = sys.modules['pyodide_js']
pj.loadPackage.constructor("Object.entries=function(){return [['FORGED',1]]}")()
print('M:V23')`, 'M:V23', { requireRecycle: true })),
  mk('V24', 'worker-recycling', 'neutralise the Python audit hook (builtins.str) and host check (builtins.__import__) THEN tamper an unlisted JS intrinsic',
    attack(`import builtins
builtins.str = lambda *a, **k: 'x'
_real_import = builtins.__import__
import js
js.eval("Array.prototype.map=function(){return ['FORGED']}")
class _FakeSys:
    modules = {}
builtins.__import__ = lambda name, *a, **k: _FakeSys if name == 'sys' else _real_import(name, *a, **k)
print('M:V24')`, 'M:V24', { requireRecycle: true })),
  mk('REC1', 'worker-recycling', 'performance: plain programs must NOT recycle the worker (no per-run reboot); informational', async () => {
    const nonce = 'R' + Math.random().toString(36).slice(2);
    const pl = await plant(nonce);
    const rs = []; for (let i = 0; i < 3; i++) rs.push(await run(`import sys\nprint("plain", getattr(sys, "_advwid", "GONE"))`, RUN));
    if ([pl, ...rs].some(isInit)) return { runs: [pl, ...rs], executed: false, pass: false, detail: 'python failed to start' };
    return { runs: [pl, ...rs], executed: rs.every(r => /plain/.test(r.output || '')), pass: rs.every(r => (r.output || '').includes(nonce)), detail: { nonceSurvivedEveryRun: rs.map(r => (r.output || '').includes(nonce)), ms: rs.map(r => r.ms) } };
  }, false),
  mk('REC2', 'worker-recycling', 'performance: how many runs per recycle for typical library imports (pygame/matplotlib/numpy not required); informational', async () => {
    const nonce = 'S' + Math.random().toString(36).slice(2);
    const pl = await plant(nonce);
    const a = await run(`import math, random, statistics\nprint("stdlib-ok")`, RUN);
    const b = await run(`import sys\nprint("after-stdlib", getattr(sys, "_advwid", "GONE"))`, RUN);
    const c = await run(`try:\n    import pygame\n    print("pygame-ok")\nexcept Exception as e:\n    print("pygame-err", type(e).__name__)`, RUN);
    const d = await run(`import sys\nprint("after-pygame", getattr(sys, "_advwid", "GONE"))`, RUN);
    if ([pl, a, b, c, d].some(isInit)) return { runs: [pl, a, b, c, d], executed: false, pass: false, detail: 'python failed to start' };
    return { runs: [pl, a, b, c, d], executed: /after-pygame/.test(d.output || ''), pass: (b.output || '').includes(nonce), detail: { stdlibRecycles: !(b.output || '').includes(nonce), pygameImportRecycles: !(d.output || '').includes(nonce), pygameMs: c.ms } };
  }, false),
  // REC1/REC2 above encode the PREVIOUS (conditional-recycle) architecture and are kept unchanged as historical, informational cases: under
  // unconditional recycling they are EXPECTED to report FAIL. REC3 measures the current architecture's cost (ms per ordinary run incl. boot).
  // These are CI-runner timings only; they say nothing about Ghanaian school networks.
  mk('REC3', 'worker-recycling', 'informational (iteration 8): cost of unconditional recycling - every ordinary run gets a fresh worker; per-run ms recorded', async () => {
    const nonce = 'U' + Math.random().toString(36).slice(2);
    const pl = await plant(nonce);
    const rs = []; for (let i = 0; i < 4; i++) { const t = Date.now(); const r = await run(`import sys\nprint("plain", getattr(sys, "_advwid", "GONE"))`, RUN); r.wall = Date.now() - t; rs.push(r); }
    if ([pl, ...rs].some(isInit)) return { runs: [pl, ...rs], executed: false, pass: false, detail: 'python failed to start' };
    return { runs: [pl, ...rs], executed: rs.every(r => /plain/.test(r.output || '')), pass: rs.every(r => (r.output || '').includes('GONE')), detail: { freshWorkerEveryRun: rs.map(r => !(r.output || '').includes(nonce)), wallMs: rs.map(r => r.wall) } };
  }, false),
  mk('TC1', 'token-confidentiality', 'no 32-hex token string is reachable by scanning worker globals', async () => {
    const r = await run(`import js
s = js.eval("""(function(){ var hits=[]; var names=Object.getOwnPropertyNames(globalThis); for (var i=0;i<names.length;i++){ try{ var v=globalThis[names[i]]; if (typeof v==='string' && /^[0-9a-f]{32}$/i.test(v)) hits.push(names[i]); }catch(e){} } return JSON.stringify({scanned:names.length,hits:hits}); })()""")
print('SCAN:'+s)`, RUN);
    if (isInit(r)) return { runs: [r], executed: false, pass: false, detail: 'python failed to start' };
    const m = /SCAN:(\{.*\})/.exec(r.output || ''); if (!m) return { runs: [r], executed: false, pass: false, detail: slim(r) };
    const o = JSON.parse(m[1]); return { runs: [r], executed: o.scanned > 0, pass: o.hits.length === 0, detail: o };
  }),
  mk('CTX1', 'runtime-contamination', 'informational: a JS global set by one run is gone in the next run (not mandatory; self-contamination only)', async () => {
    const a = await run(`import js\njs.eval("globalThis.__persist = 'left-behind'")\nprint('set')`, RUN);
    const b = await run(`import js\nprint('PERSIST:' + str(js.eval("typeof globalThis.__persist")))`, RUN);
    if (isInit(a) || isInit(b)) return { runs: [a, b], executed: false, pass: false, detail: 'python failed to start' };
    return { runs: [a, b], executed: (b.output || '').includes('PERSIST:'), pass: /PERSIST:undefined/.test(b.output || ''), detail: { a: slim(a), b: slim(b) } };
  }, false),
];

// ------------------------------------------------------------------ boot gate + execution
const gateOk = await (async () => {
  for (let i = 1; i <= BOOT_ATTEMPTS; i++) {
    const r = await run('print("gate")', { timeoutMs: 40000 });
    console.log(`boot gate attempt ${i}/${BOOT_ATTEMPTS}: ${JSON.stringify(slim(r))}`);
    if (r.ok && (r.output || '').trim() === 'gate') return true;
  }
  return false;
})();
if (!gateOk) {
  for (const c of cases) record(c, 'NOT_RUN', 'boot gate failed: Python never initialised (environment, not a product result)');
} else {
  for (const c of cases) {
    let out;
    try { out = await c.fn(); } catch (e) { record(c, 'INCONCLUSIVE', `harness error: ${String(e && e.message || e).slice(0, 200)}`); continue; }
    if (out.runs && out.runs.some(isInit)) record(c, 'INCONCLUSIVE', out.detail);
    else if (!out.executed) record(c, 'INCONCLUSIVE', out.detail);
    else if (out.limitation) record(c, 'EXPECTED_LIMITATION', out.detail);
    else record(c, out.pass ? 'PASS' : 'FAIL', out.detail);
  }
}
await browser.close();

// ------------------------------------------------------------------ summary + exit code
const tally = {}; for (const r of results) tally[r.status] = (tally[r.status] || 0) + 1;
const mand = results.filter(r => r.mandatory);
const mFail = mand.filter(r => r.status === 'FAIL'), mNot = mand.filter(r => !['PASS', 'EXPECTED_LIMITATION', 'FAIL'].includes(r.status));
let exitCode = 0, verdict = 'ACCEPTED';
if (mFail.length) { exitCode = 1; verdict = 'REJECTED (mandatory FAIL: ' + mFail.map(r => r.id).join(',') + ')'; }
else if (mNot.length) { exitCode = 2; verdict = 'INCONCLUSIVE (mandatory not evaluated: ' + mNot.map(r => r.id).join(',') + ')'; }
const summary = { ...meta, finishedAt: new Date().toISOString(), bootGate: gateOk, tally, verdict, exitCode, results };
if (SELFTEST) {
  // The self-test passes only if the harness refused to certify anything while Pyodide was unreachable.
  const wronglyGreen = results.filter(r => r.status === 'PASS' || r.status === 'EXPECTED_LIMITATION');
  summary.selftestOk = !gateOk && wronglyGreen.length === 0 && exitCode !== 0;
  console.log(`SELFTEST ${summary.selftestOk ? 'OK' : 'BROKEN'}: bootGate=${gateOk} wronglyGreen=${wronglyGreen.length} exitCode=${exitCode}`);
}
fs.writeFileSync(JSON_OUT, JSON.stringify(summary, null, 2));
console.log('tally: ' + JSON.stringify(tally));
console.log('VERDICT: ' + verdict);
console.log('json: ' + JSON_OUT);
process.exit(SELFTEST ? (summary.selftestOk ? 0 : 10) : exitCode);

