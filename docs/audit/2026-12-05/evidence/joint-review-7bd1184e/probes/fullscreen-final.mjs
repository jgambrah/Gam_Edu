// P2A-071 final re-check: renders the exact SCRATCH_EMBED_SANDBOX / SCRATCH_EMBED_ALLOW attribute strings from the final candidate on a local page and probes the TurboWarp embed (public site).
// Usage: node fullscreen-final.mjs [chromium|webkit|firefox]
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)); const repo = 'C:/Users/DELL/Documents/GitHub/Gam_Edu'; const require = createRequire(path.join(repo, 'x.js')); const pw = require('playwright');
const bn = process.argv[2] || 'chromium'; const SHA = process.env.SHA || 'ea7fd2f1';
const SANDBOX = 'allow-scripts allow-same-origin'; const ALLOW = "fullscreen; camera 'none'; microphone 'none'; midi 'none'; geolocation 'none'; payment 'none'; usb 'none'";
let b; try { b = await pw[bn].launch(); } catch (e) { const t = `${bn} UNAVAILABLE: ${String(e.message).split('\n')[0]}`; console.log(t); fs.writeFileSync(path.join(here, `fullscreen-final.${SHA}.${bn}.txt`), t + '\n'); process.exit(0); }
const ctx = await b.newContext(); const p = await ctx.newPage();
await ctx.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><body><iframe id="f" title="t" src="https://turbowarp.org/60917032/embed" sandbox="${SANDBOX}" allow="${ALLOW}" style="width:480px;height:360px" allowfullscreen></iframe></body>` }));
await p.goto('http://harness.test/'); let f = null; for (let i = 0; i < 40 && !f; i++) { f = p.frames().find(x => /turbowarp\.org/.test(x.url())); if (!f) await p.waitForTimeout(1000); } await p.waitForTimeout(6000);
const out = { sha: SHA, browser: bn, version: b.version() };
if (!f) { out.result = 'INCONCLUSIVE: embed frame did not load (network or site refused)'; } else {
  out.inner = await f.evaluate(() => { const o = { fullscreenEnabled: document.fullscreenEnabled, webkitFullscreenEnabled: document.webkitFullscreenEnabled }; const fp = document.featurePolicy || document.permissionsPolicy; if (fp) { for (const k of ['fullscreen', 'camera', 'microphone', 'midi', 'geolocation', 'payment', 'usb']) { try { o['pp_' + k] = fp.allowsFeature(k); } catch (e) { o['pp_' + k] = 'n/a'; } } } else o.permissionsPolicyApi = 'unsupported'; try { window.top.location.href = 'https://example.invalid/'; o.topNav = 'NOT BLOCKED'; } catch (e) { o.topNav = 'blocked:' + e.name; } return o; });
  // user-gesture fullscreen from the embedded document itself
  try { out.requestFullscreen = await Promise.race([f.evaluate(() => new Promise(res => { const el = document.documentElement; const fn = el.requestFullscreen || el.webkitRequestFullscreen; if (!fn) return res('api-missing'); document.addEventListener('click', async () => { try { await fn.call(el); res('entered:' + !!(document.fullscreenElement || document.webkitFullscreenElement)); } catch (e) { res('rejected:' + e.name); } }, { once: true }); })), (async () => { await p.waitForTimeout(500); await p.locator('#f').click({ position: { x: 240, y: 180 } }); await p.waitForTimeout(3000); return 'clicked'; })()]); } catch (e) { out.requestFullscreenErr = String(e.message).slice(0, 120); }
}
const txt = JSON.stringify(out); console.log(txt); fs.writeFileSync(path.join(here, `fullscreen-final.${SHA}.${bn}.txt`), txt + '\n'); await b.close();

