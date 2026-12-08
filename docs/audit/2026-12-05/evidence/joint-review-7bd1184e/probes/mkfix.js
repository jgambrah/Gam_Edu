// Generates DISPOSABLE deliberately vulnerable copies of python-runner.ts inside the audit worktree (src/lib/python-runner-vuln-*.ts). Never committed.
const fs = require('fs'); const path = require('path');
const dir = process.argv[2]; const src = fs.readFileSync(path.join(dir, 'src/lib/python-runner.ts'), 'utf8').replace(/\r\n/g, '\n');
function mut(name, edits) { let t = src; for (const [a, b] of edits) { const i = t.indexOf(a); if (i < 0 || t.indexOf(a, i + 1) >= 0) throw new Error(name + ': anchor not unique/found: ' + a.slice(0, 60)); t = t.slice(0, i) + b + t.slice(i + a.length); } fs.writeFileSync(path.join(dir, `src/lib/python-runner-vuln-${name}.ts`), t); console.log('wrote', name); }
// A: a forged result from learner code is accepted (relay forwards unprivileged worker messages; host drops session and run token checks; guard off so js is reachable)
mut('A-forged-result', [
  ["  w.postMessage({ type: 'init', sessionToken: SESSION }, [ch.port2]);", "  w.onmessage = function (e) { parent.postMessage(e.data, '*'); };\n  w.postMessage({ type: 'init', sessionToken: SESSION }, [ch.port2]);"],
  ["      if (m.sessionToken !== sessionToken) return;\n      if (m.type === 'boot_progress') {", "      if (m.type === 'boot_progress') {"],
  ["if (m.id !== activeRun.id || m.runToken !== activeRun.runToken) return;", "if (m.id !== activeRun.id) return;"],
]);
// B: the sandbox is NOT recycled after a run (tampered intrinsics, builtins, namespace and nonce persist)
mut('B-no-recycle', [
  ["        destroySandbox();\n        cur.resolve(cleanResult(m));", "        cur.resolve(cleanResult(m));"],
]);
// C: the session token is exposed to learner-reachable worker globals
mut('C-token-leak', [
  ["_sessionToken = msg.sessionToken;", "_sessionToken = msg.sessionToken; self.leakedSessionToken = msg.sessionToken;"],
]);

