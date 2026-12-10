// Firefox crash isolation: run each realm probe alone in the idle standby frame and worker.
import { createRequire } from 'node:module'; import path from 'node:path';
const W = process.argv[2]; const browserName = process.argv[3] || 'firefox'; const only = process.argv[4];
const require = createRequire(path.join(W, 'package.json')); const pw = require('playwright');
const b = await pw[browserName].launch(); const p = await b.newPage(); let crashed = false; p.on('crash', () => { crashed = true; });
await p.goto('http://localhost:4173/e2e.html'); await p.evaluate(() => window.seedState());
await p.evaluate(() => window.PR.runPython('print(1)', { timeoutMs: 60000 }));
await p.waitForTimeout(6000);
const probes = {
  xhr: () => { const x = new XMLHttpRequest(); x.open('GET', 'http://localhost:4173/api/whoami', false); x.withCredentials = true; x.send(); return x.responseText; },
  dyn: () => (0, eval)("import('http://localhost:4174/x.js')").then(() => 'dynamic import resolved'),
  dynTask: () => new Promise((ok, bad) => setTimeout(() => { try { new Function("return import('http://localhost:4174/x.js')")().then(() => ok('dynamic import resolved'), bad); } catch (e) { bad(e); } }, 0)),
  dynBlob: () => new Promise((ok, bad) => { try { const u = URL.createObjectURL(new Blob(["export const v = 1"], { type: 'text/javascript' })); new Function('u', 'return import(u)')(u).then(() => ok('blob import resolved'), bad); } catch (e) { bad(e); } }),
  ws: () => { const s = new WebSocket('ws://localhost:4174/'); return new Promise(ok => setTimeout(() => ok('rs=' + s.readyState), 1500)); },
  idb: () => new Promise((ok, bad) => { const q = indexedDB.open('firebaseLocalStorageDb'); q.onsuccess = () => ok('opened'); q.onerror = () => bad(q.error); }),
};
const res = { browserName, only };
const frame = p.frames().find(f => f !== p.mainFrame()); const worker = p.workers()[0];
for (const [realm, target] of [['frame', frame], ['worker', worker]]) {
  for (const [k, fn] of Object.entries(probes)) {
    if (only && only !== k) continue;
    try { res[realm + ':' + k] = await Promise.race([target.evaluate(`(async () => { try { return String(await (${fn.toString()})()); } catch (e) { return 'BLOCKED/ERR: ' + e.name + ': ' + e.message; } })()`), new Promise(r => setTimeout(() => r('no answer 10s'), 10000))]); }
    catch (e) { res[realm + ':' + k] = 'EVAL-ERR ' + String(e).slice(0, 120); }
    res.crashed = crashed; if (crashed) break;
  }
  if (crashed) break;
}
console.log(JSON.stringify(res, null, 1)); await b.close();
