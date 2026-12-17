// Read-through disk cache for https://cdn.jsdelivr.net/pyodide/** used by the audit harnesses.
// Purpose: make evidence runs independent of a slow link (the runner has a fixed 30 s boot limit). The bytes served are exactly the CDN's bytes
// (first request is fetched from the CDN and stored; later requests are served from disk). It does NOT change the runner, sandbox, CSP or Pyodide version.
// Any harness that uses it must say so in its report; slow-network behaviour is measured separately WITHOUT this cache.
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import crypto from 'node:crypto';
const dir = process.env.PYODIDE_CACHE_DIR || path.join(os.tmpdir(), 'gam-pyodide-cache'); fs.mkdirSync(dir, { recursive: true });
export async function installPyodideCache(context) {
  const stats = { hit: 0, miss: 0 };
  await context.route(/^https:\/\/cdn\.jsdelivr\.net\/pyodide\//, async route => {
    const url = route.request().url(); const key = crypto.createHash('sha1').update(url).digest('hex') + '.bin'; const f = path.join(dir, key); const meta = f + '.json';
    if (fs.existsSync(f) && fs.existsSync(meta)) { stats.hit++; const m = JSON.parse(fs.readFileSync(meta, 'utf8')); return route.fulfill({ status: 200, headers: m.headers, body: fs.readFileSync(f) }); }
    stats.miss++;
    try { const resp = await route.fetch({ timeout: 240000 }); const body = await resp.body(); if (resp.status() === 200) { fs.writeFileSync(f, body); fs.writeFileSync(meta, JSON.stringify({ url, headers: { 'content-type': resp.headers()['content-type'] || 'application/octet-stream', 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=31536000' } })); } return route.fulfill({ response: resp, body }); }
    catch (e) { return route.abort(); }
  });
  return stats;
}
export async function warmPyodideCache(version='0.25.1'){ const fs=await import('node:fs'); const path=await import('node:path'); const os=await import('node:os'); const crypto=await import('node:crypto');
 const dir = process.env.PYODIDE_CACHE_DIR || path.join(os.tmpdir(), 'gam-pyodide-cache'); fs.mkdirSync(dir,{recursive:true});
 for (const n of ['pyodide.js','pyodide.mjs','pyodide.asm.js','pyodide.asm.wasm','python_stdlib.zip','pyodide-lock.json']) { const url=`https://cdn.jsdelivr.net/pyodide/v${version}/full/${n}`; const f=path.join(dir,crypto.createHash('sha1').update(url).digest('hex')+'.bin'); if(fs.existsSync(f)) continue;
  const r=await fetch(url); if(r.status!==200){ console.log('skip',n,r.status); continue; } fs.writeFileSync(f,Buffer.from(await r.arrayBuffer())); fs.writeFileSync(f+'.json',JSON.stringify({url,headers:{'content-type':r.headers.get('content-type')||'application/octet-stream','access-control-allow-origin':'*','cache-control':'public, max-age=31536000'}})); console.log('cached',n); } }
