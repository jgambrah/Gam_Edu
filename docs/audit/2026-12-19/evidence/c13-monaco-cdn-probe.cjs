// C-13: measure what the stock @monaco-editor/react loader fetches from the CDN (same URL the app uses) and what happens when the CDN is blocked.
const { chromium } = require(process.env.PWPKG);
const fs = require('fs');
(async () => {
  const out = {};
  const base = 'https://cdn.jsdelivr.net/npm/monaco-editor@0.55.1/min/vs';
  for (const blocked of [false, true]) {
    const browser = await chromium.launch();
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    if (blocked) await page.route('**/cdn.jsdelivr.net/**', r => r.abort('internetdisconnected'));
    const reqs = []; const fails = [];
    page.on('response', async r => { if (r.url().includes('cdn.jsdelivr')) { try { reqs.push([r.url().replace(base,'').slice(0,80), (await r.body()).length, r.headers()['content-encoding'] || '']); } catch {} } });
    page.on('requestfailed', r => fails.push(r.url().slice(0,100)));
    await page.setContent(`<div id=e style="height:200px"></div><script src="${base}/loader.js"></script>`);
    const t0 = Date.now();
    const status = await page.evaluate(async (base) => new Promise(res => {
      if (typeof require === 'undefined') return res('loader-missing');
      require.config({ paths: { vs: base } });
      const to = setTimeout(() => res('timeout-15s'), 15000);
      try { require(['vs/editor/editor.main'], () => { clearTimeout(to); window.monaco.editor.create(document.getElementById('e'), { value: 'x = 1', language: 'python' }); res('ready'); }, (e) => { clearTimeout(to); res('error:' + String(e && e.message || e).slice(0,80)); }); } catch (e) { res('throw'); }
    }), base);
    await page.waitForTimeout(1500);
    out[blocked ? 'cdn_blocked' : 'cdn_open'] = { status, ms: Date.now() - t0, requests: reqs.length, bytesTransferredDecoded: reqs.reduce((a, r) => a + r[1], 0), top: reqs.sort((a,b)=>b[1]-a[1]).slice(0,5), failedRequests: fails.length };
    await browser.close();
  }
  fs.writeFileSync(process.env.OUT, JSON.stringify(out, null, 1));
})();
