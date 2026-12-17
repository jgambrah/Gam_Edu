// Phase A audit: real-browser UI audit of the Art Studio preview route (screenshots, reflow, touch targets, axe, keyboard, network).
// Usage: BASE=http://localhost:3101 SHA=45653336 node art-ui-audit.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const here = path.dirname(fileURLToPath(import.meta.url)); const repo = path.resolve(here, '../../../..');
const pw = require(path.join(repo, 'node_modules/playwright')); const axeSrc = fs.readFileSync(path.join(repo, 'node_modules/axe-core/axe.min.js'), 'utf8');
const BASE = process.env.BASE || 'http://localhost:3101'; const SHA = process.env.SHA || 'x'; const URL_ = BASE + (process.env.ROUTE || '/narrated-lessons/art-studio-pilot-preview');
const shots = path.join(here, 'art-ui-shots'); fs.mkdirSync(shots, { recursive: true });
const out = { sha: SHA, viewports: {} };
for (const [bn, vps] of [['chromium', [['desktop', 1280, 800], ['tablet', 768, 1024], ['mobile', 360, 640]]], ['webkit', [['mobile', 360, 640]]]]) {
  const browser = await pw[bn].launch();
  for (const [vn, w, h] of vps) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: vn !== 'desktop', isMobile: vn === 'mobile' && bn === 'chromium' });
    const page = await ctx.newPage(); const net = []; const errs = [];
    page.on('request', r => { const u = r.url(); if (/firestore|googleapis|identitytoolkit|anthropic|openai|\/api\//i.test(u)) net.push(u.slice(0, 100)); });
    page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 140)); }); page.on('pageerror', e => errs.push('pageerror ' + String(e).slice(0, 140)));
    await page.goto(URL_, { waitUntil: 'networkidle', timeout: 120000 }).catch(e => errs.push('goto ' + e.message.slice(0, 100)));
    await page.getByText('Guided Discovery Cycle').first().waitFor({ timeout: 120000 }).catch(e => errs.push('studio never rendered: ' + e.message.slice(0, 60))); await page.waitForTimeout(1500);
    const key = `${bn}-${vn}`; await page.screenshot({ path: path.join(shots, `${SHA}-${key}-initial.png`), fullPage: false });
    await page.screenshot({ path: path.join(shots, `${SHA}-${key}-full.png`), fullPage: true });
    const m = await page.evaluate(() => {
      const de = document.documentElement; const vis = e => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
      const ctl = [...document.querySelectorAll('button,a[href],input,select,textarea,[role=button],[tabindex]:not([tabindex="-1"])')].filter(vis);
      const small = ctl.map(e => { const r = e.getBoundingClientRect(); return { tag: e.tagName, label: (e.getAttribute('aria-label') || e.textContent || e.placeholder || '').trim().slice(0, 40), w: Math.round(r.width), h: Math.round(r.height) }; }).filter(c => c.w < 44 || c.h < 44);
      const unnamed = ctl.filter(e => !(e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || (e.textContent || '').trim() || e.getAttribute('title') || (e.id && document.querySelector(`label[for="${e.id}"]`)) || e.closest('label'))).map(e => e.outerHTML.slice(0, 100));
      return { scrollW: de.scrollWidth, clientW: de.clientWidth, controls: ctl.length, small, unnamed, canvas: [...document.querySelectorAll('canvas,svg')].filter(vis).length, headings: [...document.querySelectorAll('h1,h2,h3')].map(h => h.textContent.trim().slice(0, 50)).slice(0, 14), text: document.body.innerText.slice(0, 600) };
    });
    await page.evaluate(src => { const s = document.createElement('script'); s.textContent = src; document.head.appendChild(s); }, axeSrc);
    const ax = await page.evaluate(async () => { const r = await window.axe.run(document, { resultTypes: ['violations'] }); return r.violations.map(v => ({ id: v.id, impact: v.impact, n: v.nodes.length, help: v.help })); });
    // keyboard: tab through 40 stops, record focus visibility and trap
    const tabs = []; for (let i = 0; i < 40; i++) { await page.keyboard.press('Tab'); tabs.push(await page.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return 'body'; const cs = getComputedStyle(e); const outlined = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 || cs.boxShadow !== 'none'; return `${e.tagName}:${(e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 24)}:${outlined ? 'focus-ring' : 'NO-RING'}`; })); }
    out.viewports[key] = { hscroll: m.scrollW > m.clientW, scrollW: m.scrollW, clientW: m.clientW, controls: m.controls, smallTargets: m.small, unnamed: m.unnamed, drawSurfaces: m.canvas, axe: ax, consoleErrors: errs, backendNetworkCalls: net, tabStops: tabs, headings: m.headings, textHead: m.text };
    await ctx.close();
  }
  await browser.close();
}
fs.writeFileSync(path.join(here, `art-ui-audit.${SHA}.json`), JSON.stringify(out, null, 1)); console.log(JSON.stringify(Object.fromEntries(Object.entries(out.viewports).map(([k, v]) => [k, { hscroll: v.hscroll, controls: v.controls, small: v.smallTargets.length, unnamed: v.unnamed.length, axe: v.axe.map(a => `${a.id}:${a.impact}:${a.n}`), errs: v.consoleErrors.length, net: v.backendNetworkCalls.length, draw: v.drawSurfaces }])), null, 1));

