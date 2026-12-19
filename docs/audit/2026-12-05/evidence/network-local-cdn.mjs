// Iteration 11 (P2A-052): controlled local CDN. Chromium resolves cdn.jsdelivr.net:443 to a local HTTPS server (self-signed cert, test only) that serves the byte-identical,
// brotli-encoded Pyodide 0.25.1 core assets exactly as the CDN sends them (wire bytes = real), with ETag/Cache-Control, so the REAL browser HTTP cache, the iframe and the worker are
// all exercised. The server logs every request and can throttle the stream, cut it mid-body, or stall. Chromium only (host-resolver-rules). Not a physical-device or real-network measurement.
// Note: the browser flags only relax Private Network Access checks so a public-origin page may reach the loopback server that stands in for the CDN; web security, CSP, the opaque-origin sandbox and CORS are not disabled.
// The test certificate is trusted by SPKI pin (--ignore-certificate-errors-spki-list), not by ignoring all certificate errors, because Chromium does not cache responses delivered under ignored certificate errors.
// The harness page is served by a second local HTTP server (no Playwright route), because Playwright request interception disables the browser HTTP cache.
// Usage: LOCAL_SPKI=<base64 sha256 of the cert SPKI> LOCAL_PFX=<pfx> PR_SRC=<abs python-runner.ts> node network-local-cdn.mjs [scenario ...]   scenarios: cold repeat slow interrupted stalled retry
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'; import https from 'node:https'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const esbuild = require(path.join(repo, 'node_modules/esbuild')); const pw = require(path.join(repo, 'node_modules/playwright'));
const PR_SRC = process.env.PR_SRC || path.join(repo, 'src/lib/python-runner.ts'); const PFX = process.env.LOCAL_PFX; const want = process.argv.slice(2); const on = s => !want.length || want.includes(s);
const bundle = esbuild.buildSync({ entryPoints: [PR_SRC], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020' }).outputFiles[0].text;
const wireDir = path.join(os.tmpdir(), 'gam-pyodide-wire'); fs.mkdirSync(wireDir, { recursive: true });
const CORE = ['pyodide.js', 'pyodide.asm.js', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']; const assets = {};
const raw = u => new Promise(res => https.get(u, { headers: { 'accept-encoding': 'br' } }, r => { const ch = []; r.on('data', d => ch.push(d)); r.on('end', () => res({ status: r.statusCode, headers: r.headers, body: Buffer.concat(ch) })); }).on('error', e => res({ err: String(e) })));
for (const f of CORE) { const u = `https://cdn.jsdelivr.net/pyodide/v0.25.1/full/${f}`; const p = path.join(wireDir, f); if (!fs.existsSync(p)) { const r = await raw(u); if (r.status !== 200) throw new Error('fetch ' + f + ' ' + r.status); fs.writeFileSync(p, r.body); fs.writeFileSync(p + '.json', JSON.stringify({ enc: r.headers['content-encoding'] || '', type: r.headers['content-type'] })); }
  const m = JSON.parse(fs.readFileSync(p + '.json', 'utf8')); const body = fs.readFileSync(p); assets[f] = { body, enc: m.enc, type: m.type, etag: '"' + crypto.createHash('sha1').update(body).digest('hex') + '"' }; }
console.log('meta: ' + JSON.stringify({ runner: PR_SRC, assetsWireBytes: Object.fromEntries(Object.entries(assets).map(([k, v]) => [k, v.body.length])), totalWireBytes: Object.values(assets).reduce((a, v) => a + v.body.length, 0) }));
const S = { kbps: 0, cutAt: null, cutDone: false, stall: null, log: [] };
const active = new Set(); let timer = null;
function pump() {
  if (timer || !active.size) return;
  const tick = () => { timer = null; if (!active.size) return; let budget = S.kbps ? Math.max(1, Math.floor(S.kbps * 1000 / 8 / 20)) : Infinity; let progressed = true;
    while (budget > 0 && active.size && progressed) { progressed = false; for (const s of [...active]) { if (budget <= 0) break; const limit = s.cut !== null ? s.cut : s.total;
      if (s.off >= limit) { if (s.cut !== null) { s.rec.status = 'cut@' + s.off; s.req.socket.destroy(); } else s.res.end(); active.delete(s); continue; }
      const share = Number.isFinite(budget) ? Math.max(1, Math.floor(budget / active.size)) : 262144; const n = Math.min(share, limit - s.off, budget); s.res.write(s.a.body.subarray(s.off, s.off + n)); s.off += n; s.rec.sent = s.off; budget -= n; progressed = true;
      if (s.off >= limit) { if (s.cut !== null) { s.rec.status = 'cut@' + s.off; s.req.socket.destroy(); } else s.res.end(); active.delete(s); } } }
    if (active.size) { timer = setTimeout(tick, S.kbps ? 50 : 0); } };
  timer = setTimeout(tick, 0);
}
const server = https.createServer({ pfx: fs.readFileSync(PFX), passphrase: 'audit-local' }, (req, res) => {
  const f = req.url.split('?')[0].split('/').pop(); const a = assets[f]; const rec = { t: Date.now(), asset: f, inm: !!req.headers['if-none-match'], range: req.headers.range || null, sent: 0, status: 0 }; S.log.push(rec);
  if (!a) { rec.status = 404; res.writeHead(404, { 'access-control-allow-origin': '*' }); return res.end(); }
  if (S.stall && S.stall.test(f)) { rec.status = 'stalled'; res.writeHead(200, { 'access-control-allow-origin': '*', 'content-type': a.type, 'content-encoding': a.enc || undefined, 'content-length': a.body.length }); return; }
  if (req.headers['if-none-match'] === a.etag) { rec.status = 304; res.writeHead(304, { 'access-control-allow-origin': '*', etag: a.etag, 'cache-control': 'public, max-age=31536000, immutable' }); return res.end(); }
  rec.status = 200; const h = { 'access-control-allow-origin': '*', 'content-type': a.type, etag: a.etag, 'cache-control': 'public, max-age=31536000, immutable', 'content-length': a.body.length }; if (a.enc) h['content-encoding'] = a.enc; res.writeHead(200, h);
  const total = a.body.length; const cut = (S.cutAt && S.cutAt.test(f) && !S.cutDone) ? Math.floor(total / 2) : null; if (cut) S.cutDone = true;
  // shared link: one global budget of kbps*1000/8/20 bytes per 50 ms tick is split round-robin over all active responses (a link, not a per-connection limit)
  active.add({ res, a, total, cut, rec, req, off: 0 }); pump();
});
await new Promise(r => server.listen(8443, '127.0.0.1', r));
import http from 'node:http';
const pageHtml = '<!doctype html><html><body><script>' + bundle + '\nwindow.PR=PR;</script></body></html>';
const pageServer = http.createServer((q, s) => { s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); s.end(pageHtml); });
await new Promise(r => pageServer.listen(8080, '127.0.0.1', r));
const bytes = (from, to) => S.log.slice(from, to).reduce((a, r) => a + r.sent, 0); const lg = () => S.log.length;
async function scenario(name, fn) {
  S.log = []; S.kbps = 0; S.cutAt = null; S.cutDone = false; S.stall = null;
  const browser = await pw.chromium.launch({ args: ['--host-resolver-rules=MAP cdn.jsdelivr.net:443 127.0.0.1:8443, MAP harness.test:80 127.0.0.1:8080', `--ignore-certificate-errors-spki-list=${process.env.LOCAL_SPKI}`, '--disable-features=PrivateNetworkAccessSendPreflights,PrivateNetworkAccessRespectPreflightResults,LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests'] }); const ctx = await browser.newContext(); const page = await ctx.newPage();
  await page.goto('http://harness.test/'); /* no context.route: Playwright request interception disables the HTTP cache */
  const run = (code, o = {}) => page.evaluate(async ([c, o]) => { const s = performance.now(); const r = await PR.runPython(c, o); return { ok: r.ok, out: (r.output || '').slice(0, 20), err: (r.error || '').slice(0, 80), stopped: !!r.stoppedByUser, ms: Math.round(performance.now() - s) }; }, [code, o]);
  try { await fn({ page, run }); } catch (e) { console.log(name + ' ERROR ' + String(e).slice(0, 200)); } await browser.close();
}
const O = { timeoutMs: 20000, preStartTimeoutMs: 180000 };
if (on('cold')) await scenario('cold', async ({ run }) => { const a = await run('print(1)', O); const l1 = lg(), b1 = bytes(0, l1); const b = await run('print(2)', O); console.log(JSON.stringify({ scenario: 'L1 cold then warm via REAL HTTP cache (unthrottled local server)', cold: { ...a, requests: l1, wireBytes: b1, statuses: S.log.map(r => r.asset + ':' + r.status) }, warm: { ...b, serverRequests: lg() - l1, wireBytes: bytes(l1, lg()), statuses: S.log.slice(l1).map(r => r.asset + ':' + r.status) } })); });
if (on('repeat')) await scenario('repeat', async ({ run }) => { const rows = []; let fail = 0, prev = 0; for (let i = 0; i < 20; i++) { const r = await run('print(' + i + ')', O); if (!r.ok || r.out !== i + '\n') fail++; rows.push({ ms: r.ms, req: lg() - prev }); prev = lg(); } console.log(JSON.stringify({ scenario: 'L2 repeated runs (worker recycled each run): server requests per run through the real browser cache', runs: 20, failures: fail, requestsPerRun: rows.map(r => r.req), msMedian: rows.map(r => r.ms).sort((a, b) => a - b)[10], msMax: Math.max(...rows.map(r => r.ms)), totalWireBytes: bytes(0, lg()), workerMemory: 'NOT MEASURED (not reachable through the Playwright API)' })); });
if (on('slow')) for (const k of [8000, 4000, 2000, 1600, 1200, 800]) await scenario('slow' + k, async ({ run }) => { S.kbps = k; const a = await run('print(1)', O); const b = await run('print(2)', O); console.log(JSON.stringify({ scenario: 'L3 slow link (server-side stream throttle, wire bytes)', kbps: k, firstRun: a, secondRun: b, wireBytesSent: bytes(0, lg()), requests: lg(), idealSecondsForCoreWire: +(5372509 * 8 / (k * 1000)).toFixed(1), fixedBootLimitS: 30 })); });
if (on('interrupted')) await scenario('interrupted', async ({ run }) => { S.cutAt = /asm\.wasm/; const a = await run('print(1)', O); const l1 = lg(), b1 = bytes(0, l1); const b = await run('print(2)', O); console.log(JSON.stringify({ scenario: 'L4 download cut at 50% of the wasm (socket destroyed once)', attempt1: a, attempt1Bytes: b1, attempt1Statuses: S.log.map(r => r.asset + ':' + r.status), retry: b, retryBytes: bytes(l1, lg()), retryStatuses: S.log.slice(l1).map(r => r.asset + ':' + r.status + (r.range ? '[' + r.range + ']' : '')) })); });
if (on('stalled')) await scenario('stalled', async ({ run, page }) => { S.stall = /asm\.wasm/; const a = await run('print(1)', O); const sp = await page.evaluate(async () => { const t0 = performance.now(); const p = PR.runPython('print(3)', { timeoutMs: 20000, preStartTimeoutMs: 180000 }); await new Promise(r => setTimeout(r, 5000)); const t = performance.now(); PR.stopPython(); const r = await p; return { ok: r.ok, err: (r.error || '').slice(0, 80), stopped: !!r.stoppedByUser, msStopToResolution: Math.round(performance.now() - t), msTotal: Math.round(performance.now() - t0) }; }); S.stall = null; const c = await run('print(4)', O); console.log(JSON.stringify({ scenario: 'L5 stalled wasm (headers sent, body never)', noUserAction: a, userCancelAt5s: sp, networkRestoredNextRun: c })); });
if (on('retry')) await scenario('retry', async ({ run }) => { S.kbps = 800; const a = await run('print(1)', O); const l1 = lg(), b1 = bytes(0, l1); S.kbps = 0; const b = await run('print(2)', O); console.log(JSON.stringify({ scenario: 'L6 fail at 800 kbps then retry at full speed', attempt1: a, attempt1WireBytes: b1, retry: b, retryWireBytes: bytes(l1, lg()), retryStatuses: S.log.slice(l1).map(r => r.asset + ':' + r.status) })); });
server.close(); pageServer.close();
