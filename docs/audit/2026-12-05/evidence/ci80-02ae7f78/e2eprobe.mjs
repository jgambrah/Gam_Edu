// Explores the frozen runner (02ae7f78) in the e2e harness: what is learner-reachable, and is the sandbox realm reachable for direct boundary probes.
import { createRequire } from 'node:module'; import path from 'node:path';
const W = process.argv[2]; const browserName = process.argv[3] || 'chromium';
const require = createRequire(path.join(W, 'package.json')); const pw = require('playwright');
const b = await pw[browserName].launch(); const p = await b.newPage();
await p.goto('http://localhost:4173/e2e.html'); await p.evaluate(() => window.seedState());
const run = (c, o = {}) => p.evaluate(([c, o]) => window.PR.runPython(c, { timeoutMs: 60000, ...o }), [c, o]);
const s = r => ({ ok: r.ok, out: (r.output || '').slice(0, 300), err: (r.error || '').slice(0, 300) });
const out = {};
out.boot = s(await run('print("boot")'));
out.importJs = s(await run('import js\nprint("JS", js)'));
out.urllib = s(await run('import urllib.request\ntry:\n    print("U", urllib.request.urlopen("http://localhost:4173/api/whoami").read()[:80])\nexcept Exception as e:\n    print("UERR", type(e).__name__, str(e)[:120])'));
out.openUrl = s(await run('try:\n    from pyodide.http import open_url\n    print("O", open_url("http://localhost:4173/api/whoami").read()[:80])\nexcept BaseException as e:\n    print("OERR", type(e).__name__, str(e)[:120])'));
out.socket = s(await run('import socket\ntry:\n    s = socket.create_connection(("localhost", 4174), 2)\n    print("S connected")\nexcept BaseException as e:\n    print("SERR", type(e).__name__, str(e)[:120])'));
out.asyncioRun = s(await run('import asyncio\nasync def m():\n    return 1\nprint(asyncio.run(m()))'));
out.frames = p.frames().map(f => f.url().slice(0, 80));
out.workers = p.workers().map(w => w.url().slice(0, 80));
// Direct realm probe: evaluate in each non-main frame and worker
out.realm = [];
for (const f of p.frames()) { if (f === p.mainFrame()) continue; try { out.realm.push({ frame: f.url().slice(0, 40), r: await f.evaluate(() => ({ origin: self.origin, hasFetch: typeof fetch, hasIdb: typeof indexedDB, hasCaches: typeof caches, cookieAccess: (() => { try { return String(document.cookie); } catch (e) { return 'ERR ' + e.name; } })() })) }); } catch (e) { out.realm.push({ frame: f.url().slice(0, 40), err: String(e).slice(0, 160) }); } }
for (const w of p.workers()) { try { out.realm.push({ worker: w.url().slice(0, 40), r: await w.evaluate(() => ({ origin: self.origin, hasFetch: typeof fetch, hasIdb: typeof indexedDB })) }); } catch (e) { out.realm.push({ worker: w.url().slice(0, 40), err: String(e).slice(0, 160) }); } }
const hits = await (await fetch('http://localhost:4175/')).json().catch(() => 'n/a');
out.attackerHits = hits;
console.log(JSON.stringify({ browserName, ...out }, null, 1));
await b.close();
