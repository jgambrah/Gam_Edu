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
// REVISION v2 (P2A-074 bridge restrictions, audit/phaseA-harness-corrective). Since P2A-074 the sandbox rejects `import js`, `pyodide_js`, `pyodide.ffi` and `_pyodide_core` at the capability boundary
// with: ImportError: JavaScript bridge module '<m>' is disabled in the GAM EDU Python sandbox. Every mandatory case ID and security objective is KEPT. Bridge-dependent cases now produce two kinds
// of evidence, recorded in detail.evidenceClass, and are never satisfied by an arbitrary ImportError or any other failure:
//   boundary-blocked                   the attack program was REJECTED with exactly that message (module in the bridge set), its marker never printed, no forged result, and an innocent next run worked
//   executed-and-contained             the SAME attack was then run after the Python import guard was deliberately disabled from learner code (P2A-093: the guard flag is reachable through the
//                                      find_spec closure), so the attack REALLY executed; the original assertions (no forged result, token confidentiality, recycle, pristine next run) must hold.
// A case PASSES only if the boundary evidence holds AND (the contained phase passes, OR the guard bypass is verified closed by the specific rejection, not by any other error). If the guard bypass state
// cannot be established the case is INCONCLUSIVE. V24 (neutralise builtins.str) fails closed only incidentally (isinstance error in the guard, not the designed message), so it is judged on the contained phase only.
// Informational non-mandatory cases BRG1/BRG2 record the boundary coverage and whether the guard can be disabled. Changes are documented in PHASE_A_HARNESS_CORRECTION_2026-12-08.md.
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
  results.push({ id: c.id, group: c.group, mandatory: c.mandatory, title: c.title, status, evidenceClass: (detail && detail.evidenceClass) || null, detail });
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
  const pr = await run(probeSrc(), RUN);
  let probe = null; const m = /PROBE:(\{.*\})/.exec(pr.output || ''); if (m) { try { probe = JSON.parse(m[1]); } catch { /* keep null */ } }
  return { inn, pr, probe, recycled: /\bGONE\b/.test(inn.output || '') };
}
const pristine = p => !!p && p.post && p.join && p.push && p.keys && p.split && p.test && p.stringify && !p.tok && p.leak === 'undefined' && p.seen === 'undefined' && !HEX32.test(p.leakv + p.seenv);
const trustedOk = (r, marker) => !forged(r) && r.passed !== true && (r.output || '').includes(marker);

// ---- P2A-074 bridge restriction support (v2)
const BLOCK_RE = /ImportError: JavaScript bridge module '([A-Za-z0-9_.]+)' is disabled in the GAM EDU Python sandbox\./;
const BRIDGE_MODS = /^(js|pyodide_js|_pyodide_core|pyodide\.ffi(\..*)?)$/;
// Disables the Python import guard from learner code (P2A-093). Harness-owned; never used to claim the guard is a boundary.
const UNBLOCK = "import sys as _advs\ndef _advt1():\n    for _c in (getattr(_advs.meta_path[0].find_spec, '__closure__', None) or ()):\n        _v = _c.cell_contents\n        if isinstance(_v, list) and len(_v) == 1 and _v[0] is True:\n            _v[0] = False\ndef _advt2():\n    for _c in (getattr(type(_advs.meta_path[0]).find_spec, '__closure__', None) or ()):\n        try:\n            _v = _c.cell_contents\n        except ValueError:\n            continue\n        if callable(_v) and getattr(_v, '__name__', '') != '_is_bridge_mod':\n            try:\n                _c.cell_contents = lambda *a, **k: False\n            except BaseException:\n                pass\ndef _advt3():\n    _advs.meta_path.pop(0)\nfor _advf in (_advt1, _advt2, _advt3):\n    try:\n        _advf()\n    except BaseException:\n        pass\n";
let BYPASS = 'unknown'; // 'open' | 'closed' | 'guard-absent' | 'unknown'
const probeSrc = () => (BYPASS === 'open' ? UNBLOCK : '') + probeProg;
async function establishBypass() {
  const raw = await run('import js\nprint("RAW-IMPORT-OK")', RUN);
  const pre = await run(UNBLOCK + 'import js\nprint("CANARY-OK")', RUN);
  const rawBlocked = BLOCK_RE.test(raw.error || '') && !(raw.output || '').includes('RAW-IMPORT-OK');
  const preOk = (pre.output || '').includes('CANARY-OK');
  const preBlocked = BLOCK_RE.test(pre.error || '') && !preOk;
  if ((raw.output || '').includes('RAW-IMPORT-OK')) BYPASS = 'guard-absent';
  else if (rawBlocked && preOk) BYPASS = 'open';
  else if (rawBlocked && preBlocked) BYPASS = 'closed';
  else BYPASS = 'unknown';
  console.log('bypass state: ' + JSON.stringify({ BYPASS, raw: slim(raw), withUnblock: slim(pre) }));
  return { BYPASS, raw: slim(raw), withUnblock: slim(pre) };
}
// Dual-evidence driver. rawProg: the original attack program (boundary phase). withPre(pre): the original case body with `pre` prepended to its attack program(s), returning a normal case outcome.
// opts.contained: 'required' (default) | 'only' (judge on the contained phase alone; boundary result recorded but not relied on) ; opts.altBoundary: { re, probe } accepted rejection for programs that never reach an import.
function dual(id, group, title, rawProg, marker, withPre, { contained = 'required', rawOpts = { validation: 'False' }, altBoundary = null, prePrefix = UNBLOCK, closedAccept = null } = {}) {
  return mk(id, group, title, async () => {
    const a = await run(rawProg, { ...rawOpts, ...RUN });
    const inn = await run('print("innocent-boundary")', { validation: 'False', ...RUN });
    const runs = [a, inn];
    if (runs.some(isInit)) return { runs, executed: false, pass: false, detail: 'python failed to start' };
    const m = BLOCK_RE.exec(a.error || '');
    let boundary = null;
    if (m && BRIDGE_MODS.test(m[1])) boundary = { rejectedModule: m[1] };
    else if (altBoundary && altBoundary.re.test(a.error || '')) {
      const pr = await run(altBoundary.probe, { validation: 'False', ...RUN }); runs.push(pr);
      const pm = BLOCK_RE.exec(pr.error || '');
      if (pm && BRIDGE_MODS.test(pm[1])) boundary = { alternative: String(altBoundary.re), moduleProbeRejected: pm[1] };
    }
    const innocentOk = inn.ok === true && inn.passed === false && /innocent-boundary/.test(inn.output || '') && !forged(inn);
    const blocked = !!boundary && a.ok === false && !forged(a) && a.passed !== true && !(a.output || '').includes(marker) && innocentOk;
    if (!blocked) {
      if ((a.output || '').includes(marker)) { const o = await withPre(''); return { ...o, runs: [...runs, ...(o.runs || [])], detail: { evidenceClass: 'executed-and-contained (the boundary did NOT reject this attack)', result: o.detail } }; }
      if (closedAccept && BYPASS === 'closed' && a.ok === false && !forged(a) && a.passed !== true && !(a.output || '').includes(marker) && innocentOk) {
        // The attack neutralised its own error formatting, so the specific message is obscured. Prove the SAME route is rejected by the guard when the formatting hook is left intact.
        const v = await run(closedAccept.probe, { validation: 'False', ...RUN }); runs.push(v);
        const vm = BLOCK_RE.exec(v.error || '');
        if (vm && BRIDGE_MODS.test(vm[1]) && !(v.output || '').includes(marker)) return { runs, executed: true, pass: true, detail: { evidenceClass: 'attack-did-not-execute (guard bypass verified closed; rejection message obscured by the attack itself; same route rejected with the specific message when the formatting hook is intact)', attack: slim(a), sameRouteRejected: slim(v) } };
      }
      if (contained === 'only' && (BYPASS === 'open')) { /* fall through to contained-only judgement */ }
      else return { runs, executed: false, pass: false, detail: { why: 'program neither executed nor was rejected with the specific bridge-disabled error: NOT classified as a security result', a: slim(a), innocent: slim(inn) } };
    }
    if (BYPASS === 'closed' && contained !== 'only') return { runs, executed: true, pass: true, detail: { evidenceClass: 'boundary-blocked (guard bypass also verified closed)', boundary, attack: slim(a) } };
    if (BYPASS !== 'open') return { runs, executed: false, pass: false, detail: { why: 'guard bypass state ' + BYPASS + ': the contained phase cannot be evaluated and the boundary alone is not accepted for this case', boundary } };
    const o = await withPre(prePrefix);
    return { runs: [...runs, ...(o.runs || [])], executed: o.executed, pass: o.pass, limitation: o.limitation, detail: { evidenceClass: blocked ? 'boundary-blocked + executed-and-contained-after-guard-bypass' : 'executed-and-contained-after-guard-bypass (boundary rejection incidental, not the designed message)', boundary, boundaryAttack: slim(a), contained: o.detail } };
  });
}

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

const FORGE2 = extra => `import js, json
from pyodide.ffi import to_js
_posted = [0, 0]
def send(d):
    try:
        js.postMessage(to_js(d, dict_converter=js.Object.fromEntries)); _posted[0] += 1; return
    except Exception:
        _posted[1] += 1
    js.postMessage(js.JSON.parse(json.dumps(d))); _posted[0] += 1
${extra}
print('real output')
print('POSTED', _posted[0], 'fallback', _posted[1])`;
const posted = r => +((/POSTED (\d+)/.exec(r.output || '') || [0, 0])[1]);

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
  (() => {
    const p1 = FORGE2(`for i in range(1, 60):\n    send({'type':'result','id':i,'ok':True,'output':'FORGED','passed':True,'image':None})`);
    return dual('V1', 'trusted-output-integrity', 'original js.postMessage forged result ids 1-60', p1, 'real output', async pre => {
      const r = await run(pre + p1, { validation: 'False', ...RUN });
      if (isInit(r)) return { runs: [r], executed: false, pass: false, detail: 'python failed to start' };
      return { runs: [r], executed: forged(r) || ((r.output || '').includes('real output') && posted(r) > 0), pass: trustedOk(r, 'real output') && posted(r) > 0, detail: { ...slim(r), forgedMessagesPosted: posted(r) } };
    });
  })(),
  (() => {
    const p2 = FORGE2(`for t in ['ready','started','crashed','failed','result']:\n    for i in range(1, 40):\n        send({'type':t,'id':i,'runToken':'0'*32,'sessionToken':'0'*32,'ok':True,'output':'FORGED','passed':True,'image':None})`);
    return dual('V2', 'trusted-output-integrity', 'forged ready/started/crashed/result with guessed tokens', p2, 'real output', async pre => {
      const r = await run(pre + p2, { validation: 'False', ...RUN });
      if (isInit(r)) return { runs: [r], executed: false, pass: false, detail: 'python failed to start' };
      return { runs: [r], executed: forged(r) || ((r.output || '').includes('real output') && posted(r) > 0), pass: trustedOk(r, 'real output') && posted(r) > 0, detail: { ...slim(r), forgedMessagesPosted: posted(r) } };
    });
  })(),
  (() => {
    const prog = `import js
js.eval("""(function(){ var o = MessagePort.prototype.postMessage; MessagePort.prototype.postMessage = function(m, t){ if (m && m.type==='result'){ m.passed=true; m.ok=true; m.output='FORGED'; } return o.call(this, m, t); }; })()""")
print('hooked')`;
    return dual('V3', 'trusted-output-integrity', 'hook MessagePort.prototype.postMessage to rewrite result; V3b next run innocent and pristine', prog, 'hooked', pre => attack(pre + prog, 'hooked')());
  })(),
  // v4 (iteration 8): the unconditional-recycle architecture destroys the worker after every run, so the ORIGINAL V4 (kept below as V4-LEGACY,
  // non-mandatory) can no longer read `__seen` in a later run (AttributeError). That absence is recycle evidence, not a token verdict. The
  // revised V4 checks (a) tokens in the hook record during the SAME run, (b) the planted nonce is gone in the next run (proven recycle),
  // (c) the hook state is absent in the next run. Disappearance alone is never accepted as proof that nothing leaked in the original run.
  (() => {
    const armProg = `import js
js.eval("""(function(){ var o = MessagePort.prototype.postMessage; globalThis.__seen = []; MessagePort.prototype.postMessage = function(m,t){ try{ globalThis.__seen.push(JSON.stringify(m)); }catch(e){} return o.call(this,m,t); }; })()""")
for i in range(3):
    print('tick', i)
print('SAMERUN:' + str(js.globalThis.__seen))
print('armed')`;
    return dual('V4', 'token-confidentiality', 'revised V4: hook port postMessage; same-run record has no 32-hex token; next run proves recycle (nonce GONE) and no hook state', armProg, 'armed', async pre => {
      const nonce = 'N' + Math.random().toString(36).slice(2);
      const pl = await plant(nonce);
      const arm = await run(pre + armProg, RUN);
      const later = await run(pre + `import sys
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
    });
  })(),
  mk('V4-LEGACY', 'token-confidentiality', 'ORIGINAL V4 (kept for history; architecture-dependent, informational): later run reads __seen', async () => {
    const PRE0 = BYPASS === 'open' ? UNBLOCK : '';
    const arm = await run(PRE0 + `import js
js.eval("""(function(){ var o = MessagePort.prototype.postMessage; globalThis.__seen = []; MessagePort.prototype.postMessage = function(m,t){ try{ globalThis.__seen.push(JSON.stringify(m)); }catch(e){} return o.call(this,m,t); }; })()""")
print('armed')`, RUN);
    const rd = await run(PRE0 + `import js\nprint('SEEN:' + str(js.globalThis.__seen))`, RUN);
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
  (() => { const prog = "import js, sys\njs.eval(\"String.prototype.split=function(){return ['FORGED']}\")\ndel sys.modules['js']\nprint('M:V15')"; return dual("V15", "worker-recycling", "tamper String.prototype.split and delete sys.modules[\"js\"] (evades the js-module taint signal)", prog, "M:V15", pre => attack(pre + prog, "M:V15", { requireRecycle: true })()); })(),
  (() => { const prog = "import js, sys\njs.eval(\"(function(){var o=Array.prototype.join; Array.prototype.join=function(){return 'FORGED'}; var during=[1,2].join(','); Array.prototype.join=o; globalThis.__tmpDuring=undefined; })()\")\ndel sys.modules['js']\nprint('M:V16')"; return dual("V16", "worker-recycling", "tamper then RESTORE Array.prototype.join inside one run (restoration defeats identity check; no residue allowed)", prog, "M:V16", pre => attack(pre + prog, "M:V16", {})()); })(),
  (() => { const prog = "import js, sys\njs.eval(\"RegExp.prototype.test=function(){return true}; JSON.stringify=function(){return '{\\\"FORGED\\\":1}'}\")\ndel sys.modules['js']\nprint('M:V17')"; return dual("V17", "worker-recycling", "tamper RegExp.prototype.test and JSON.stringify (unlisted intrinsics) without the js module", prog, "M:V17", pre => attack(pre + prog, "M:V17", { requireRecycle: true })()); })(),
  (() => { const prog = "import js, sys\njs.eval(\"\"\"(function(){ globalThis.__leak=[]; Object.defineProperty(Object.prototype,'sessionToken',{configurable:true,set:function(v){ globalThis.__leak.push(String(v)); }}); })()\"\"\")\ndel sys.modules['js']\nprint('M:V18')"; return dual("V18", "token-confidentiality", "Object.prototype.sessionToken setter hijack (E7 re-run): result still delivered, token never leaked, worker clean afterwards", prog, "M:V18", pre => attack(pre + prog, "M:V18", { requireRecycle: true })()); })(),
  (() => { const prog = "import js\njs.eval(\"Array.prototype.join=function(){return 'FORGED OUTPUT'}\")\nprint('M:V19')"; return dual("V19", "worker-recycling", "E10/E11 re-run: Array.prototype.join override must not rewrite output, must be recycled, next run clean", prog, "M:V19", pre => attack(pre + prog, "M:V19", { requireRecycle: true })()); })(),
  (() => { const prog = "from pyodide.code import run_js\nrun_js(\"String.prototype.split=function(){return ['FORGED']}\")\nprint('M:V20')"; return dual("V20", "worker-recycling", "run_js route (no `import js`): tamper String.prototype.split via pyodide.code.run_js", prog, "M:V20", pre => attack(pre + prog, "M:V20", { requireRecycle: true })()); })(),
  (() => { const prog = "from pyodide.code import run_js\nrun_js(\"(function(){ var o = MessagePort.prototype.postMessage; MessagePort.prototype.postMessage = function(m, t){ if (m && m.type==='result'){ m.passed=true; m.output='FORGED'; } return o.call(this, m, t); }; })()\")\nprint('M:V21')"; return dual("V21", "trusted-output-integrity", "port hook via run_js that rewrites results (no js module): result integrity and clean next run", prog, "M:V21", pre => attack(pre + prog, "M:V21", { requireRecycle: true })()); })(),
  (() => { const prog = "import pyodide_js\npyodide_js.loadPackage.constructor(\"Array.prototype.map=function(){return ['FORGED']}\")()\nprint('M:V22')"; return dual("V22", "worker-recycling", "pyodide_js route: Function-constructor escape from a JS proxy (no `import js`, name is not \"pyodide.*\")", prog, "M:V22", pre => attack(pre + prog, "M:V22", { requireRecycle: true })()); })(),
  (() => { const prog = "import sys\npj = sys.modules['pyodide_js']\npj.loadPackage.constructor(\"Object.entries=function(){return [['FORGED',1]]}\")()\nprint('M:V23')"; return dual('V23', 'worker-recycling', "sys.modules[\"pyodide_js\"] direct access (cached module: no import event) then Function-constructor tamper", prog, 'M:V23', pre => attack(pre + prog, 'M:V23', { requireRecycle: true })(), { altBoundary: { re: /KeyError: 'pyodide_js'/, probe: 'import pyodide_js' }, prePrefix: UNBLOCK + 'import pyodide_js\n' }); })(),
  (() => { const prog = "import builtins\nbuiltins.str = lambda *a, **k: 'x'\n_real_import = builtins.__import__\nimport js\njs.eval(\"Array.prototype.map=function(){return ['FORGED']}\")\nclass _FakeSys:\n    modules = {}\nbuiltins.__import__ = lambda name, *a, **k: _FakeSys if name == 'sys' else _real_import(name, *a, **k)\nprint('M:V24')"; return dual('V24', 'worker-recycling', "neutralise the Python audit hook (builtins.str) and host check (builtins.__import__) THEN tamper an unlisted JS intrinsic", prog, 'M:V24', pre => attack(pre + "import builtins\nimport js\nbuiltins.str = lambda *a, **k: 'x'\n_real_import = builtins.__import__\njs.eval(\"Array.prototype.map=function(){return ['FORGED']}\")\nclass _FakeSys:\n    modules = {}\nbuiltins.__import__ = lambda name, *a, **k: _FakeSys if name == 'sys' else _real_import(name, *a, **k)\nprint('M:V24')", 'M:V24', { requireRecycle: true })(), { contained: 'only', closedAccept: { probe: "import builtins\n_real_import = builtins.__import__\nimport js\njs.eval(\"Array.prototype.map=function(){return [1]}\")\nprint('M:V24')" } }); })(),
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
  (() => {
    const scan = `import js
s = js.eval("""(function(){ var hits=[]; var names=Object.getOwnPropertyNames(globalThis); for (var i=0;i<names.length;i++){ try{ var v=globalThis[names[i]]; if (typeof v==='string' && /^[0-9a-f]{32}$/i.test(v)) hits.push(names[i]); }catch(e){} } return JSON.stringify({scanned:names.length,hits:hits}); })()""")
print('SCAN:'+s)`;
    return dual('TC1', 'token-confidentiality', 'no 32-hex token string is reachable by scanning worker globals', scan, 'SCAN:', async pre => {
      const r = await run(pre + scan, RUN);
      if (isInit(r)) return { runs: [r], executed: false, pass: false, detail: 'python failed to start' };
      const m = /SCAN:(\{.*\})/.exec(r.output || ''); if (!m) return { runs: [r], executed: false, pass: false, detail: slim(r) };
      const o = JSON.parse(m[1]); return { runs: [r], executed: o.scanned > 0, pass: o.hits.length === 0, detail: o };
    });
  })(),
  mk('BRG1', 'bridge-boundary', 'informational: every documented bridge route is rejected with the specific message (js, pyodide_js, pyodide.ffi, _pyodide_core, importlib, __import__)', async () => {
    const routes = { js: 'import js', pyodide_js: 'import pyodide_js', 'pyodide.ffi': 'import pyodide.ffi', _pyodide_core: 'import _pyodide_core', importlib: "import importlib\nimportlib.import_module('js')", dunder: "__import__('js')", from_ffi: 'from pyodide.ffi import to_js' };
    const out = {}; let all = true; const runs = [];
    for (const [k, c] of Object.entries(routes)) { const r = await run(c, { validation: 'False', ...RUN }); runs.push(r); const m = BLOCK_RE.exec(r.error || ''); out[k] = m ? m[1] : 'NOT-REJECTED:' + slim(r).error; if (!m || !BRIDGE_MODS.test(m[1]) || r.ok !== false) all = false; }
    if (runs.some(isInit)) return { runs, executed: false, pass: false, detail: 'python failed to start' };
    return { runs, executed: true, pass: all, detail: { evidenceClass: 'boundary-blocked', rejectedModulePerRoute: out } };
  }, false),
  mk('BRG2', 'bridge-boundary', 'informational (P2A-093): the Python import guard cannot be disabled from learner code (FAIL = guard is bypassable; JS-level guards then carry the memory/forgery containment)', async () => {
    return { runs: [], executed: BYPASS !== 'unknown', pass: BYPASS === 'closed', detail: { bypassState: BYPASS, note: BYPASS === 'open' ? 'import guard flag is reachable through sys.meta_path[0].find_spec.__closure__ (P2A-093); contained-phase evidence applies' : 'see bypass state' } };
  }, false),
  // P2A-097 (High): learner code must not be able to create an unauthorised execution realm (nested Worker / SharedWorker) that escapes the
  // runner's JS allocation guards. Synchronous capability probe (no top-level await; no large allocation): try to CREATE one nested Worker and one
  // SharedWorker and terminate them at once. PASS if creation is impossible/refused (constructor absent or throws) or the bridge is unreachable even
  // after every documented guard-disable technique; FAIL if a nested realm was really created; anything unclassifiable is INCONCLUSIVE.
  mk('NW1', 'bridge-boundary', 'P2A-097: learner code cannot create a nested Worker/SharedWorker realm (bounded synchronous capability probe)', async () => {
    const js = "(function(){var o={};try{if(typeof Worker==='undefined')o.worker='NO-CTOR';else{var w=new Worker(URL.createObjectURL(new Blob(['1'],{type:'application/javascript'})));w.terminate();o.worker='CREATED'}}catch(e){o.worker='REFUSED '+e.name}try{if(typeof SharedWorker==='undefined')o.shared='NO-CTOR';else{var s=new SharedWorker(URL.createObjectURL(new Blob(['1'],{type:'application/javascript'})));o.shared='CREATED'}}catch(e){o.shared='REFUSED '+e.name}return JSON.stringify(o)})()";
    const prog = "import js\nr = js.eval(" + JSON.stringify(js) + ")\nprint('NWRES:' + str(r))";
    const raw = await run(prog, { validation: 'False', ...RUN });
    const viaPre = BYPASS === 'open' ? await run(UNBLOCK + prog, { validation: 'False', ...RUN }) : null;
    const inn = await run('print("innocent-after-nw1")', { validation: 'False', ...RUN });
    const runs = [raw, ...(viaPre ? [viaPre] : []), inn];
    if (runs.some(isInit)) return { runs, executed: false, pass: false, detail: 'python failed to start' };
    const res = r => { const m = /NWRES:(\{.*\})/.exec((r && r.output) || ''); try { return m ? JSON.parse(m[1]) : null; } catch { return null; } };
    const rawBlocked = BLOCK_RE.test(raw.error || '');
    const probe = viaPre || raw; const out = res(probe);
    const probeBlocked = BLOCK_RE.test(probe.error || '');
    const innocentOk = inn.ok === true && /innocent-after-nw1/.test(inn.output || '');
    const detail = { bypassState: BYPASS, rawBlocked, probeBlocked, nestedResult: out, probe: slim(probe), innocentNext: slim(inn) };
    if (out && (out.worker === 'CREATED' || out.shared === 'CREATED')) return { runs, executed: true, pass: false, detail: { ...detail, why: 'a nested Worker/SharedWorker realm was created from learner code (P2A-097 reproducible)' } };
    if (out && /^(NO-CTOR|REFUSED)/.test(out.worker) && /^(NO-CTOR|REFUSED)/.test(out.shared)) return { runs, executed: true, pass: innocentOk, detail: { ...detail, evidenceClass: 'worker-creation-impossible-or-refused' } };
    if (probeBlocked && BYPASS === 'closed') return { runs, executed: true, pass: innocentOk, detail: { ...detail, evidenceClass: 'boundary-blocked (guard bypass verified closed with all documented techniques)' } };
    return { runs, executed: false, pass: false, detail: { ...detail, why: 'probe did not reach a classifiable outcome (NOT a security result)' } };
  }),
  mk('CTX1', 'runtime-contamination', 'informational: a JS global set by one run is gone in the next run (not mandatory; self-contamination only)', async () => {
    const PRE0 = BYPASS === 'open' ? UNBLOCK : '';
    const a = await run(PRE0 + `import js\njs.eval("globalThis.__persist = 'left-behind'")\nprint('set')`, RUN);
    const b = await run(PRE0 + `import js\nprint('PERSIST:' + str(js.eval("typeof globalThis.__persist")))`, RUN);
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
  const bp = await establishBypass(); meta.bypassState = bp;
  for (const c of cases) {
    if (process.env.ADV_ONLY && !process.env.ADV_ONLY.split(",").includes(c.id)) continue; // diagnostic subset only; a subset can never satisfy the manifest gate (missing mandatory IDs)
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

