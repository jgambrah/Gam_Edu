// P2A-062 Stage 1 (read-only, no allocation): does pyodide.asm.wasm 0.25.1 import its memory or define it, and what are its declared limits?
// Reads the cached CDN binary (same bytes the sandbox loads). Usage: node pyodide-wasm-memory-inspect.mjs
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import crypto from 'node:crypto';
const url = 'https://cdn.jsdelivr.net/pyodide/v0.25.1/full/pyodide.asm.wasm'; const dir = process.env.PYODIDE_CACHE_DIR || path.join(os.tmpdir(), 'gam-pyodide-cache');
const f = path.join(dir, crypto.createHash('sha1').update(url).digest('hex') + '.bin'); if (!fs.existsSync(f)) { console.log('UNAVAILABLE: cached binary not found: ' + f); process.exit(2); }
const b = fs.readFileSync(f); console.log('sha256 ' + crypto.createHash('sha256').update(b).digest('hex') + ' bytes ' + b.length);
let p = 8; const leb = () => { let r = 0, s = 0, x; do { x = b[p++]; r |= (x & 0x7f) << s; s += 7; } while (x & 0x80); return r >>> 0; };
const name = () => { const n = leb(); const s = b.toString('utf8', p, p + n); p += n; return s; };
const limits = () => { const flag = leb(); const min = leb(); const max = (flag & 1) ? leb() : null; return { flag, minPages: min, maxPages: max, shared: !!(flag & 2) }; };
const res = { importedMemory: null, definedMemory: null, memImports: [], exportedMemory: false };
while (p < b.length) { const id = b[p++]; const size = leb(); const end = p + size;
  if (id === 2) { const n = leb(); for (let i = 0; i < n; i++) { const m = name(), fld = name(), kind = b[p++]; if (kind === 0) leb(); else if (kind === 1) { p++; limits(); } else if (kind === 2) { const l = limits(); res.importedMemory = { module: m, field: fld, ...l }; res.memImports.push(`${m}.${fld}`); } else if (kind === 3) { p += 2; } else if (kind === 4) { p++; leb(); } } }
  else if (id === 5) { const n = leb(); for (let i = 0; i < n; i++) res.definedMemory = limits(); }
  else if (id === 7) { const n = leb(); for (let i = 0; i < n; i++) { const nm = name(), kind = b[p++]; leb(); if (kind === 2) res.exportedMemory = nm; } }
  p = end; }
const fmt = l => l && { ...l, minMiB: l.minPages * 64 / 1024, maxMiB: l.maxPages === null ? 'none declared' : l.maxPages * 64 / 1024 };
console.log(JSON.stringify({ importedMemory: fmt(res.importedMemory), definedMemory: fmt(res.definedMemory), exportedMemoryAs: res.exportedMemory }, null, 1));
console.log(res.importedMemory ? 'RESULT: memory is IMPORTED -> a host-supplied WebAssembly.Memory({maximum}) can cap it (Option A viable if the loader lets us pass it).' : 'RESULT: memory is DEFINED INSIDE the module -> the host cannot cap it by supplying a Memory; only a rebuild (Option B) or a loader hook that rewrites the module can.');
