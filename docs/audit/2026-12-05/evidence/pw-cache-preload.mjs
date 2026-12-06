import { createRequire } from 'node:module';
const req = createRequire('C:/Users/DELL/Documents/GitHub/Gam_Edu/package.json');
const pw = req('playwright');
const { installPyodideCache } = await import('file:///C:/Users/DELL/Documents/GitHub/Gam_Edu/docs/audit/2026-12-05/evidence/pyodide-cache-route.mjs');
for (const n of ['chromium','webkit']) { const bt = pw[n]; const orig = bt.launch.bind(bt);
  bt.launch = async (...a) => { const b = await orig(...a); const nc = b.newContext.bind(b); b.newContext = async (...x) => { const c = await nc(...x); await installPyodideCache(c); return c; }; return b; }; }
