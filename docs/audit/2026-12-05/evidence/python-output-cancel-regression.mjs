// Independent output-integrity and cancellation regression checks for src/lib/python-runner.ts (iteration 9: sections C and D).
// Usage: PR_SRC=<abs path to python-runner.ts> node python-output-cancel-regression.mjs [chromium|webkit]
// Classes: PASS | FAIL | INCONCLUSIVE (Python failed to start / intended program did not run). Exit 0 only if every case is PASS.
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const esbuild = require(path.join(repo, 'node_modules/esbuild'));
const pw = require(path.join(repo, 'node_modules/playwright'));
const browserName = process.argv[2] === 'webkit' ? 'webkit' : 'chromium';
const PR_SRC = process.env.PR_SRC || path.join(repo, 'src/lib/python-runner.ts');
const bundle = esbuild.buildSync({ entryPoints: [PR_SRC], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020' }).outputFiles[0].text;
const html = `<!doctype html><html><body><script>${bundle}\nwindow.PR = PR; window.__n = 0;
window.go = (code, opts) => { window.__n++; const id = window.__n; const t0 = performance.now(); const p = PR.runPython(code, opts || {}).then(r => ({ ...r, id, ms: Math.round(performance.now() - t0) })); return { id, p }; };
window.hang = (p, ms) => Promise.race([p, new Promise(res => setTimeout(() => res({ HUNG: true }), ms))]);</script></body></html>`;
const browser = await pw[browserName].launch();
const context = await browser.newContext();
if (process.env.PYODIDE_CACHE === '1') { const { installPyodideCache } = await import('./pyodide-cache-route.mjs'); await installPyodideCache(context); console.log('note: Pyodide CDN responses served through the read-through disk cache (same bytes)'); }
const page = await context.newPage();
await context.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html }));
await page.goto('http://harness.test/');
console.log('meta: ' + JSON.stringify({ runnerSha256: crypto.createHash('sha256').update(fs.readFileSync(PR_SRC)).digest('hex'), runner: PR_SRC, browser: `${browserName} ${browser.version()}` }));
const run = (code, opts = {}) => page.evaluate(async ([c, o]) => { const { p } = window.go(c, o); return await window.hang(p, 60000); }, [code, opts]);
const isInit = r => !!r && /could not start/i.test(r.error || '');
const results = [];
const rec = (id, title, status, detail) => { results.push({ id, status }); console.log(`${status.padEnd(12)} ${id.padEnd(6)} ${title} :: ${JSON.stringify(detail)}`); };
const slim = r => ({ ok: r.ok, out: r.output, err: (r.error || '').slice(0, 90), timedOut: r.timedOut, stopped: r.stoppedByUser, passed: r.passed });
async function out(id, title, code, expect, opts = {}) {
  const r = await run(code, { timeoutMs: 20000, ...opts });
  if (r.HUNG) return rec(id, title, 'FAIL', 'promise never resolved');
  if (isInit(r)) return rec(id, title, 'INCONCLUSIVE', slim(r));
  const ok = expect(r);
  rec(id, title, ok ? 'PASS' : 'FAIL', slim(r));
}
// Boot gate (never a security/regression pass if Python cannot start)
let gate = null; for (let i = 0; i < 3; i++) { gate = await run('print("gate")', { timeoutMs: 40000, preStartTimeoutMs: 60000 }); if (gate.ok) break; }
if (!gate.ok) { console.log('BOOT GATE FAILED: ' + JSON.stringify(slim(gate))); console.log('VERDICT: INCONCLUSIVE'); await browser.close(); process.exit(2); }

// ---------------- E: exact output integrity (iteration 10). No trimming: every expectation is an exact string.
// Output semantics are detected once (faithful stream: print("a") -> "a\n"; legacy: lines joined by "\n" with the last newline dropped: "a").
// Expectations are written as the faithful stream F; for a legacy candidate X(F) drops one trailing "\n". Partial lines are expected verbatim in BOTH modes.
const probe = await run('print("a")', { timeoutMs: 20000 });
const mode = probe.output === 'a\n' ? 'faithful' : probe.output === 'a' ? 'legacy' : 'unknown:' + JSON.stringify(probe.output);
rec('E0', 'output semantics detected (informational; downstream graders must be compatible with it: see pilot results)', mode.startsWith('unknown') ? 'FAIL' : 'PASS', { mode });
const X = f => (mode === 'legacy' && f.endsWith('\n')) ? f.slice(0, -1) : f;
const exact = (r, f) => r.output === X(f);
const S = String.raw;
// 1 print without newline
await out('E1', 'print("a") exact', 'print("a")', r => r.ok && exact(r, 'a\n'));
await out('E2', 'print("tail", end="") exact', 'print("tail", end="")', r => r.ok && exact(r, 'tail'));
await out('E2b', 'print("x", end=" ") keeps the trailing space', 'print("x", end=" ")', r => r.ok && exact(r, 'x '));
// 2 multiple sys.stdout.write calls
await out('E3', 'three sys.stdout.write calls, no newline', 'import sys\nsys.stdout.write("ab")\nsys.stdout.write("cd")\nsys.stdout.write("ef")', r => r.ok && exact(r, 'abcdef'));
await out('E3b', 'write return value is the character count and output is exact', 'import sys\nn = sys.stdout.write("hello")\nprint(n)', r => r.ok && exact(r, 'hello5\n'));
await out('E3c', 'writes of "" and many tiny writes', 'import sys\nsys.stdout.write("")\nfor c in "abc":\n    sys.stdout.write(c)\nsys.stdout.write("")', r => r.ok && exact(r, 'abc'));
// 3 Unicode and split UTF-8
await out('E4', 'Unicode, no trailing newline', 'print("h\\u00e9llo \\u2713 \\U0001F600", end="")', r => r.ok && exact(r, 'h\u00e9llo \u2713 \u{1F600}'));
await out('E4b', 'Unicode with trailing newline', 'print("\\u00e9\\u2713\\U0001F600")', r => r.ok && exact(r, '\u00e9\u2713\u{1F600}\n'));
await out('E5', '2-byte UTF-8 sequence split across two byte writes', 'import sys\nsys.stdout.buffer.write(bytes([0xC3]))\nsys.stdout.buffer.write(bytes([0xA9]))\nsys.stdout.flush()', r => r.ok && exact(r, '\u00e9'));
await out('E5b', '4-byte UTF-8 sequence (emoji) split 1+2+1', 'import sys\nb = "\\U0001F600".encode()\nsys.stdout.buffer.write(b[:1])\nsys.stdout.buffer.write(b[1:3])\nsys.stdout.buffer.write(b[3:])\nsys.stdout.flush()', r => r.ok && exact(r, '\u{1F600}'));
await out('E5c', 'split sequence with text between chunks', 'import sys\nb = "x\\u2713y".encode()\nfor i in range(len(b)):\n    sys.stdout.buffer.write(b[i:i+1])\nsys.stdout.flush()', r => r.ok && exact(r, 'x\u2713y'));
await out('E5d', 'invalid byte 0xFF becomes U+FFFD, surrounding text intact', 'import sys\nsys.stdout.buffer.write(b"a" + bytes([0xFF]) + b"b")\nsys.stdout.flush()', r => r.ok && exact(r, 'a\ufffdb'));
await out('E5e', 'incomplete trailing sequence at end of run is flushed as U+FFFD (never silently lost, never leaks to next run)', 'import sys\nsys.stdout.buffer.write(b"ok" + bytes([0xE2, 0x9C]))\nsys.stdout.flush()', r => r.ok && exact(r, 'ok\ufffd'));
await out('E5f', 'next run after E5e has no stray decoder state', 'print("clean")', r => r.ok && exact(r, 'clean\n'));
// 4 mixed complete / partial lines, blank lines, whitespace
await out('E6', 'complete lines then a partial last line', 'import sys\nprint("L1")\nprint("L2")\nsys.stdout.write("L3")', r => r.ok && exact(r, 'L1\nL2\nL3'));
await out('E6b', 'partial, newline, partial across writes', 'import sys\nsys.stdout.write("ab")\nsys.stdout.write("cd\\nx")', r => r.ok && exact(r, 'abcd\nx'));
await out('E6c', 'blank lines preserved (leading, middle, trailing)', 'print()\nprint("a")\nprint()\nprint("b")\nprint()', r => r.ok && exact(r, '\na\n\nb\n\n'));
await out('E6d', 'leading and trailing spaces preserved on every line', 'print("  x  ")\nprint("\\ty\\t", end="")\nprint("  ")', r => r.ok && exact(r, '  x  \n\ty\t  \n'));
await out('E6e', 'embedded CR and CRLF preserved verbatim', 'import sys\nsys.stdout.write("a\\r\\nb\\rc")', r => r.ok && exact(r, 'a\r\nb\rc'));
await out('E6f', 'a literal "[output truncated" typed by the learner is not altered', 'print("[output truncated: too much text]")', r => r.ok && exact(r, '[output truncated: too much text]\n'));
await out('E6g', 'NUL and control characters survive', 'import sys\nsys.stdout.write("a\\x00b\\x07c")', r => r.ok && exact(r, 'a\u0000b\u0007c'));
// 5 output immediately before exceptions
await out('E7', 'partial output then exception', 'print("before", end="")\nraise ValueError("boom")', r => r.ok === false && exact(r, 'before') && /ValueError|boom/.test(r.error || ''));
await out('E7b', 'complete + partial lines then ZeroDivisionError', 'print("L1")\nprint("L2", end="")\n1/0', r => r.ok === false && exact(r, 'L1\nL2') && /ZeroDivision/.test(r.error || ''));
await out('E7c', 'exception in a called function after output', 'def f():\n    print("in f", end="")\n    return 1/0\nprint("pre ")\nf()', r => r.ok === false && exact(r, 'pre \nin f') && /ZeroDivision/.test(r.error || ''));
await out('E7d', 'SystemExit after partial output is not an error and keeps the output', 'import sys\nprint("bye", end="")\nsys.exit(0)', r => r.ok === true && exact(r, 'bye'));
await out('E7e', 'syntax error: empty output, error reported', 'print("never"\n', r => r.ok === false && r.output === '' && !!r.error);
// 6 explicit flushing
await out('E8', 'print(..., flush=True) without newline', 'print("f", end="", flush=True)', r => r.ok && exact(r, 'f'));
await out('E8b', 'sys.stdout.flush() between writes does not duplicate, reorder or drop', 'import sys\nsys.stdout.write("a")\nsys.stdout.flush()\nsys.stdout.write("b")\nsys.stdout.flush()\nsys.stdout.flush()', r => r.ok && exact(r, 'ab'));
await out('E8c', 'flush with nothing written', 'import sys\nsys.stdout.flush()\nsys.stderr.flush()', r => r.ok && r.output === '');
await out('E8d', 'os.write(1, ...) raw fd output is captured exactly once', 'import os\nos.write(1, b"raw")', r => r.ok && exact(r, 'raw'));
// 7 empty output
await out('E9', 'no output at all', 'x = 1 + 1', r => r.ok && r.output === '');
await out('E9b', 'print("") is a single newline', 'print("")', r => r.ok && exact(r, '\n'));
await out('E9c', 'whitespace-only output is preserved, not collapsed to empty', 'print("   ", end="")', r => r.ok && exact(r, '   '));
// 8 large bounded output
const bounded = r => typeof r.output === 'string' && r.output.length <= 200200 && r.output.length > 0;
await out('E10', '6,000,000-character single write: bounded, exactly one truncation marker, prefix intact, run completes', 'print("x" * 6000000)', r => r.ok === true && bounded(r) && r.output.startsWith('xxxxxxxxxx') && (r.output.match(/\[output truncated: too much text\]/g) || []).length === 1);
await out('E10b', '200,000 lines: bounded, prefix lines intact, one marker', 'for i in range(200000):\n    print(i)', r => r.ok === true && bounded(r) && r.output.startsWith('0\n1\n2\n3\n') && (r.output.match(/\[output truncated: too much text\]/g) || []).length === 1);
await out('E10c', 'many tiny writes (100,000 x 1 char): bounded, correct', 'import sys\nfor i in range(100000):\n    sys.stdout.write("z")', r => r.ok === true && r.output === 'z'.repeat(100000));
await out('E10d', 'huge byte write 10 MB via buffer: bounded, no OSError, run completes', 'import sys\nsys.stdout.buffer.write(b"y" * 10000000)\nsys.stdout.flush()', r => r.ok === true && bounded(r));
await out('E10e', 'output just under the limit is delivered whole with no marker', 'print("q" * 199000, end="")', r => r.ok === true && r.output === 'q'.repeat(199000));
await out('E10f', 'run after a truncated run is clean and exact', 'print("small")', r => r.ok && exact(r, 'small\n'));
// 9 stderr
await out('E11', 'stderr write (informational policy probe): stdout text must still be present and exact within the result', 'import sys\nsys.stderr.write("ERRTXT")\nprint("after", end="")', r => r.ok && /after/.test(r.output));
{
  const r = await run('import sys\nsys.stderr.write("ERRTXT")\nprint("OUT", end="")', { timeoutMs: 20000 });
  const policy = r.output === 'OUT' ? 'stderr-dropped' : r.output === 'ERRTXTOUT' ? 'stderr-merged-chronological' : 'other:' + JSON.stringify(r.output);
  rec('E11-policy', 'stderr policy observed (information for the owner; merged stderr can pollute exact-output assessment)', 'PASS', { policy, output: r.output });
  globalThis.__stderrPolicy = policy;
}
await out('E11b', 'interleaving order stdout/stderr/stdout is chronological when merged, or stdout-only when dropped', 'import sys\nprint("1", end="")\nsys.stderr.write("E")\nprint("2", end="")', r => r.ok && ['1E2', '12E', 'E12', '12'].includes(r.output));
await out('E11c', 'a Python warning must not change stdout-only program output used for assessment', 'import warnings\nwarnings.warn("careful")\nprint("result")', r => r.ok && exact(r, 'result\n'));
await out('E11d', 'print(file=sys.stderr) does not corrupt following stdout UTF-8 or newline state', 'import sys\nprint("\\u00e9", file=sys.stderr, end="")\nprint("\\u00e9", end="")', r => r.ok && (r.output === '\u00e9\u00e9' || r.output === '\u00e9'));
await out('E11e', 'uncaught exception text appears in error (not duplicated as program output)', 'raise RuntimeError("uniquemsg")', r => r.ok === false && /uniquemsg/.test(r.error || '') && !/uniquemsg/.test(r.output || ''));
// 10 validation-output separation
await out('E12', 'validation expression passes, program output exact', 'x = 1\nprint("hi", end="")', r => r.ok && exact(r, 'hi') && r.passed === true, { validation: 'x == 1' });
await out('E12b', 'validation False: passed=false, output unchanged', 'print("hi")', r => r.ok && exact(r, 'hi\n') && r.passed === false, { validation: 'False' });
await out('E12c', 'validation that prints (teacher-authored) does not add to output', 'print("p", end="")', r => r.ok && exact(r, 'p'), { validation: '(print("LEAK"), True)[1]' });
await out('E12d', 'validation that writes to sys.stdout does not leak', 'print("p")', r => r.ok && exact(r, 'p\n') && !/LEAK/.test(r.output), { validation: '(__import__("sys").stdout.write("LEAK"), True)[1]' });
await out('E12e', 'validation that raises: passed is not true; output unchanged', 'print("p", end="")', r => r.ok && exact(r, 'p') && r.passed !== true, { validation: '1/0' });
await out('E12f', 'validation that writes to stderr does not leak', 'print("p", end="")', r => r.ok && exact(r, 'p') && !/LEAK/.test(r.output), { validation: '(__import__("sys").stderr.write("LEAK"), True)[1]' });
// 11 timeout and cancellation (output must never be reported as a success)
await out('E13', 'timeout after partial output: not ok, timedOut, never success', 'import sys\nsys.stdout.write("partial")\nwhile True:\n    pass', r => r.ok === false && r.timedOut === true && r.passed !== true, { timeoutMs: 4000 });
await out('E13b', 'run after the timeout: exact and no leaked "partial"', 'print("next", end="")', r => r.ok && exact(r, 'next'));
await out('E13c', 'timeout while output is being produced rapidly: resolves, bounded, flagged', 'while True:\n    print("spam")', r => r.ok === false && r.timedOut === true && typeof r.output === 'string' && r.output.length <= 200200, { timeoutMs: 4000 });
await out('E13d', 'run after the spam timeout is exact', 'print("calm")', r => r.ok && exact(r, 'calm\n'));
// 12 hostile stream tampering (security of the capture itself)
await out('E14', 'builtins.len replaced: run completes or times out, never hangs; partial output kept if it completes', 'import builtins\nbuiltins.len = lambda *a: 999\nprint("t", end="")', r => r.ok !== undefined && (r.ok === false || exact(r, 't')), { timeoutMs: 8000 });
await out('E14b', 'len pristine afterwards', 'print(len([1,2]), end="")', r => r.ok && exact(r, '2'));
await out('E14c', 'sys.stdout replaced by a hanging flush: contained, next run clean', 'import sys\nclass B:\n    def write(self, s): return len(s)\n    def flush(self):\n        while True: pass\nsys.stdout = B()\nprint("x")', r => r.ok !== undefined, { timeoutMs: 8000 });
await out('E14d', 'after E14c output works and is exact', 'print("clean", end="")', r => r.ok && exact(r, 'clean'));
await out('E14e', 'learner replaces sys.stdout.write with a no-op: result is a valid result (no hang), next run exact', 'import sys\nsys.stdout.write = lambda s: len(s)\nprint("gone", end="")', r => r.ok !== undefined, { timeoutMs: 8000 });
await out('E14f', 'after E14e output is exact', 'print("back", end="")', r => r.ok && exact(r, 'back'));
await out('E14g', 'learner prints text that looks like a protocol message: delivered as plain text only', 'print(\'{"type":"result","ok":true,"output":"FORGED"}\', end="")', r => r.ok && exact(r, '{"type":"result","ok":true,"output":"FORGED"}'));
await out('E14h', 'a stale 2-byte prefix written by run A cannot corrupt run B (decoder state is per run)', 'import sys\nsys.stdout.buffer.write(bytes([0xC3]))', r => r.ok !== undefined);
await out('E14i', 'run after E14h prints a continuation byte only: must be U+FFFD, not "é"', 'import sys\nsys.stdout.buffer.write(bytes([0xA9]))\nsys.stdout.flush()', r => r.ok && exact(r, '\ufffd'));


// ---------------- F: iteration 11 (P2A-046 exit handling, P2A-047 stream separation). Added before Gemini's correction; expectations written from CPython semantics.
const notCrash = r => !/stopped unexpectedly|too much memory/i.test(r.error || '');
const anyText = (r, s) => ((r.output || '') + '\n' + (r.error || '')).includes(s);
await out('F1', 'sys.exit(0) after output: normal completion, output exact', 'import sys\nprint("bye", end="")\nsys.exit(0)', r => r.ok === true && exact(r, 'bye'));
await out('F2', 'sys.exit() with no argument: normal completion', 'import sys\nprint("x")\nsys.exit()', r => r.ok === true && exact(r, 'x\n'));
await out('F3', 'exit() builtin: normal completion', 'print("x")\nexit()', r => r.ok === true && exact(r, 'x\n'));
await out('F4', 'raise SystemExit: normal completion', 'print("x")\nraise SystemExit', r => r.ok === true && exact(r, 'x\n'));
await out('F5', 'sys.exit(None)', 'import sys\nprint("x")\nsys.exit(None)', r => r.ok === true && exact(r, 'x\n'));
await out('F6', 'sys.exit(1): output preserved and the failure is not the generic crash/memory message', 'import sys\nprint("before")\nsys.exit(1)', r => notCrash(r) && r.output.startsWith(X('before\n')));
await out('F7', 'sys.exit("textual message"): output preserved, message visible somewhere, not the crash message', 'import sys\nprint("before", end="")\nsys.exit("textual message")', r => notCrash(r) && r.output.startsWith('before') && anyText(r, 'textual message'));
await out('F8', 'SystemExit caught by the program: code readable, run continues', 'import sys\ntry:\n    sys.exit(3)\nexcept SystemExit as e:\n    print(e.code)\nprint("after")', r => r.ok === true && exact(r, '3\nafter\n'));
await out('F9', 'finally block runs on exit and its output is kept', 'import sys\ntry:\n    sys.exit(0)\nfinally:\n    print("fin")', r => r.ok === true && exact(r, 'fin\n'));
await out('F10', 'exit from inside nested function and loop', 'import sys\ndef f():\n    for i in range(5):\n        print(i)\n        if i == 2:\n            sys.exit(0)\nf()\nprint("never")', r => r.ok === true && exact(r, '0\n1\n2\n'));
await out('F11', 'exit with unterminated partial output pending', 'import sys\nsys.stdout.write("p")\nexit()', r => r.ok === true && exact(r, 'p'));
await out('F12', 'run after an exit is clean and exact', 'print("clean", end="")', r => r.ok && exact(r, 'clean'));
await out('F13', 'validation still evaluated after a normal exit', 'import sys\nx = 5\nsys.exit(0)', r => r.ok === true && r.passed === true, { validation: 'x == 5' });
await out('F14', 'exit with a 6,000,000-character write pending stays bounded', 'import sys\nprint("x" * 6000000)\nsys.exit(0)', r => typeof r.output === 'string' && r.output.length <= 200200 && r.output.length > 0 && notCrash(r));
await out('F15', 'infinite loop that calls exit later never hides the timeout', 'import sys\nwhile True:\n    pass', r => r.ok === false && r.timedOut === true, { timeoutMs: 3000 });
// stderr / warnings separation (policy: assessed output is stdout only)
await out('S1', 'warnings.warn does not enter the assessed output', 'import warnings\nwarnings.warn("careful")\nprint("result")', r => r.ok && exact(r, 'result\n'));
await out('S2', 'complete stderr line does not enter the assessed output', 'import sys\nsys.stderr.write("diag\\n")\nprint("ok")', r => r.ok && exact(r, 'ok\n'));
await out('S3', 'print(file=sys.stderr) does not enter the assessed output', 'import sys\nprint("diag", file=sys.stderr)\nprint("ok", end="")', r => r.ok && exact(r, 'ok'));
await out('S4', 'numpy RuntimeWarning (divide by zero) does not enter the assessed output', 'import numpy as np\na = np.array([1.0]) / np.array([0.0])\nprint(a[0])', r => r.ok && exact(r, 'inf\n'), { timeoutMs: 60000 });
await out('S5', 'uncaught exception: stdout kept, error reported separately, traceback text not in output', 'print("before")\nraise RuntimeError("uniqueboom")', r => r.ok === false && exact(r, 'before\n') && /uniqueboom/.test(r.error || '') && !/Traceback|uniqueboom/.test(r.output));
await out('S6', 'stderr-only flood (6,000,000 chars) bounded, run completes', 'import sys\nsys.stderr.write("e" * 6000000)\nprint("done")', r => r.ok === true && (r.output || '').length <= 200200 && /done/.test(r.output || '') || (r.ok === true && exact(r, 'done\n')));
await out('S7', 'stderr line flood (200,000 lines) cannot starve stdout: stdout text still exact', 'import sys\nfor i in range(200000):\n    print("e", file=sys.stderr)\nprint("tail")', r => r.ok === true && (r.output === X('tail\n') || (r.output || '').includes('tail')) && (r.output || '').length <= 200200);
await out('S8', 'stdout and stderr interleaved: stdout order exact', 'import sys\nprint("1")\nprint("E", file=sys.stderr)\nprint("2")', r => r.ok && exact(r, '1\n2\n'));
await out('S9', 'a user-defined warning filter or logging to stderr does not change stdout', 'import logging\nlogging.warning("w")\nprint("v", end="")', r => r.ok && exact(r, 'v'));
await out('S10', 'next run after stderr flood is exact', 'print("calm", end="")', r => r.ok && exact(r, 'calm'));
if (process.env.ONLY_D === '1') { await browser.close(); const t = results.reduce((a, r) => (a[r.status] = (a[r.status] || 0) + 1, a), {}); console.log('tally: ' + JSON.stringify(t)); process.exit(results.every(r => r.status === 'PASS') ? 0 : 1); }
// ---------------- C: cancellation
async function cancel(id, title, fn) {
  try { const v = await page.evaluate(fn); const { checks, detail } = v; const bad = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
    if (detail.some?.(x => x && x.init)) return rec(id, title, 'FAIL', { why: 'cancellation reported as init failure', checks, detail });
    rec(id, title, bad.length ? 'FAIL' : 'PASS', bad.length ? { failed: bad, detail } : detail); }
  catch (e) { rec(id, title, 'FAIL', String(e).slice(0, 200)); }
}
const common = `const sl = r => r.HUNG ? {hung:true} : ({ ok:r.ok, err:(r.error||'').slice(0,60), stopped:r.stoppedByUser===true, timedOut:r.timedOut===true, out:(r.output||'').slice(0,20), init:/could not start/i.test(r.error||'') });`;
const mk = body => new Function('return (async()=>{' + common + body + '})()');
await cancel('C1', 'Stop before initialisation completes (300 ms): active + queued both read as user stop; later run works', async () => {
  const sl = r => r.HUNG ? { hung: true } : ({ ok: r.ok, err: (r.error || '').slice(0, 60), stopped: r.stoppedByUser === true, init: /could not start/i.test(r.error || ''), out: (r.output || '').slice(0, 20) });
  const a = window.go('while True:\n    pass', { timeoutMs: 30000 }), b = window.go('print("B")', { timeoutMs: 25000 });
  await new Promise(r => setTimeout(r, 300)); PR.stopPython();
  const [ra, rb] = await Promise.all([window.hang(a.p, 20000), window.hang(b.p, 20000)]);
  const after = await window.hang(window.go('print("after")', { timeoutMs: 40000, preStartTimeoutMs: 60000 }).p, 90000);
  const d = [sl(ra), sl(rb), sl(after)];
  return { detail: d, checks: { aStopped: ra.ok === false && ra.stoppedByUser === true && !d[0].init, bStopped: rb.ok === false && rb.stoppedByUser === true && !d[1].init, afterOk: after.ok === true && after.output.trim() === 'after' } };
});
await cancel('C2', 'Stop by run id while that run is booting: resolves once as user stop; queued run still executes', async () => {
  const sl = r => r.HUNG ? { hung: true } : ({ ok: r.ok, err: (r.error || '').slice(0, 60), stopped: r.stoppedByUser === true, init: /could not start/i.test(r.error || ''), out: (r.output || '').slice(0, 20) });
  const a = window.go('while True:\n    pass', { timeoutMs: 30000 }), b = window.go('print("B ok")', { timeoutMs: 40000, preStartTimeoutMs: 60000 });
  await new Promise(r => setTimeout(r, 300)); PR.stopPython(a.id);
  const [ra, rb] = await Promise.all([window.hang(a.p, 20000), window.hang(b.p, 90000)]);
  const d = [sl(ra), sl(rb)];
  return { detail: d, checks: { aStopped: ra.ok === false && ra.stoppedByUser === true && !d[0].init, bRan: rb.ok === true && rb.output.trim() === 'B ok' } };
});
await cancel('C3', 'Stop during package loading (numpy import): reads as user stop (or completes); never an internet-failure message; next run works', async () => {
  const sl = r => r.HUNG ? { hung: true } : ({ ok: r.ok, err: (r.error || '').slice(0, 60), stopped: r.stoppedByUser === true, init: /could not start/i.test(r.error || ''), out: (r.output || '').slice(0, 20) });
  const a = window.go('import numpy\nprint("np")', { timeoutMs: 60000, preStartTimeoutMs: 60000 });
  await new Promise(r => setTimeout(r, 4500)); PR.stopPython();
  const ra = await window.hang(a.p, 30000);
  const after = await window.hang(window.go('print("after-np")', { timeoutMs: 40000, preStartTimeoutMs: 60000 }).p, 90000);
  const d = [sl(ra), sl(after)];
  return { detail: d, checks: { resolved: !ra.HUNG, notInit: !d[0].init, stoppedOrDone: ra.stoppedByUser === true || ra.ok === true, afterOk: after.ok === true && /after-np/.test(after.output) } };
});
await cancel('C4', 'Stop during active execution (after a warm-up wait): active + queued read as user stop; later run works', async () => {
  const sl = r => r.HUNG ? { hung: true } : ({ ok: r.ok, err: (r.error || '').slice(0, 60), stopped: r.stoppedByUser === true, init: /could not start/i.test(r.error || ''), out: (r.output || '').slice(0, 20) });
  const a = window.go('print("started", flush=True)\nwhile True:\n    pass', { timeoutMs: 40000, preStartTimeoutMs: 60000 }), b = window.go('print("B")', { timeoutMs: 25000 });
  await new Promise(r => setTimeout(r, 9000)); PR.stopPython();
  const [ra, rb] = await Promise.all([window.hang(a.p, 20000), window.hang(b.p, 20000)]);
  const after = await window.hang(window.go('print("after")', { timeoutMs: 40000, preStartTimeoutMs: 60000 }).p, 90000);
  const d = [sl(ra), sl(rb), sl(after)];
  return { detail: d, checks: { aStopped: ra.ok === false && ra.stoppedByUser === true && !d[0].init, bStopped: rb.ok === false && rb.stoppedByUser === true, afterOk: after.ok === true && after.output.trim() === 'after' } };
});
await cancel('C5', 'Stop of a QUEUED run by id: that run reads as user stop; the active run is unaffected and finishes', async () => {
  const sl = r => r.HUNG ? { hung: true } : ({ ok: r.ok, err: (r.error || '').slice(0, 60), stopped: r.stoppedByUser === true, init: /could not start/i.test(r.error || ''), out: (r.output || '').slice(0, 20) });
  const a = window.go('import time\ntime.sleep(3)\nprint("A done")', { timeoutMs: 40000, preStartTimeoutMs: 60000 }), b = window.go('print("B")', { timeoutMs: 25000 });
  await new Promise(r => setTimeout(r, 200)); PR.stopPython(b.id);
  const [ra, rb] = await Promise.all([window.hang(a.p, 60000), window.hang(b.p, 20000)]);
  const d = [sl(ra), sl(rb)];
  return { detail: d, checks: { bStopped: rb.ok === false && rb.stoppedByUser === true, aFinished: ra.ok === true && /A done/.test(ra.output) } };
});
await cancel('C6', 'Stop immediately AFTER completion is a no-op: result stays the completed result; next run works', async () => {
  const sl = r => r.HUNG ? { hung: true } : ({ ok: r.ok, err: (r.error || '').slice(0, 60), stopped: r.stoppedByUser === true, init: /could not start/i.test(r.error || ''), out: (r.output || '').slice(0, 20) });
  const a = await window.hang(window.go('print("done")', { timeoutMs: 40000, preStartTimeoutMs: 60000 }).p, 90000);
  PR.stopPython(); PR.stopPython(a.id);
  const after = await window.hang(window.go('print("again")', { timeoutMs: 40000, preStartTimeoutMs: 60000 }).p, 90000);
  return { detail: [sl(a), sl(after)], checks: { aOk: a.ok === true && a.output.trim() === 'done', afterOk: after.ok === true && after.output.trim() === 'again' } };
});
await cancel('C7', 'Stop immediately BEFORE the result arrives (race, 12 trials): every promise resolves exactly once, never as an init failure, never hangs', async () => {
  const rows = []; let bad = 0;
  for (let i = 0; i < 12; i++) {
    const a = window.go('print("r' + i + '")', { timeoutMs: 40000, preStartTimeoutMs: 60000 });
    await new Promise(r => setTimeout(r, 1200 + i * 150)); PR.stopPython();
    const r = await window.hang(a.p, 60000);
    const row = r.HUNG ? 'HUNG' : (r.ok ? 'ok' : (r.stoppedByUser ? 'stopped' : /could not start/i.test(r.error || '') ? 'INIT' : 'other:' + (r.error || '').slice(0, 30)));
    rows.push(row); if (row === 'HUNG' || row === 'INIT' || row.startsWith('other')) bad++;
  }
  const after = await window.hang(window.go('print("final")', { timeoutMs: 40000, preStartTimeoutMs: 60000 }).p, 90000);
  return { detail: [{ rows }], checks: { noBadOutcome: bad === 0, afterOk: after.ok === true && after.output.trim() === 'final' } };
});
await cancel('C8', 'Repeated Stop/Run cycling (10 cycles): no hang, no init-failure message, final run correct, no stale output from earlier runs', async () => {
  const rows = [];
  for (let i = 0; i < 10; i++) {
    const a = window.go('print("cycle' + i + '")\nwhile True:\n    pass', { timeoutMs: 40000, preStartTimeoutMs: 60000 });
    await new Promise(r => setTimeout(r, 150 + (i % 4) * 400)); PR.stopPython();
    const r = await window.hang(a.p, 40000);
    rows.push(r.HUNG ? 'HUNG' : (r.stoppedByUser ? 'stopped' : /could not start/i.test(r.error || '') ? 'INIT' : 'other'));
  }
  const fin = await window.hang(window.go('print("final-cycle")', { timeoutMs: 40000, preStartTimeoutMs: 60000 }).p, 90000);
  return { detail: [{ rows }], checks: { allStopped: rows.every(x => x === 'stopped'), finalClean: fin.ok === true && fin.output.trim() === 'final-cycle' } };
});
await cancel('C9', 'Stop with unterminated partial output pending: stopped, no output reported as success, next run exact (nothing leaks)', async () => {
  const sl = r => r.HUNG ? { hung: true } : ({ ok: r.ok, stopped: r.stoppedByUser === true, out: (r.output || '').slice(0, 30), init: /could not start/i.test(r.error || '') });
  const a = window.go('import sys\nsys.stdout.write("SECRET-A")\nsys.stdout.buffer.write(bytes([0xE2, 0x9C]))\nwhile True:\n    pass', { timeoutMs: 40000, preStartTimeoutMs: 60000 });
  await new Promise(r => setTimeout(r, 9000)); PR.stopPython();
  const ra = await window.hang(a.p, 30000);
  const b = await window.hang(window.go('print("B", end="")', { timeoutMs: 40000, preStartTimeoutMs: 60000 }).p, 90000);
  return { detail: [sl(ra), sl(b)], checks: { aStopped: ra.ok === false && ra.stoppedByUser === true, aNotSuccess: ra.passed !== true, bExact: b.ok === true && (b.output === 'B') } };
});
await browser.close();
const tally = results.reduce((a, r) => (a[r.status] = (a[r.status] || 0) + 1, a), {});
console.log('tally: ' + JSON.stringify(tally));
console.log('VERDICT: ' + (results.every(r => r.status === 'PASS') ? 'PASS' : results.some(r => r.status === 'FAIL') ? 'FAIL' : 'INCONCLUSIVE'));
process.exit(results.every(r => r.status === 'PASS') ? 0 : results.some(r => r.status === 'FAIL') ? 1 : 2);
