// Rendered check (production build of the final candidate, audit-only harness route): does Layer B (conceptual check) text disclose exact construction answers before Hint 3, and can the learner reach Independent Mastery without Hint 3?
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)); const repo = path.resolve(here, '../../../..'); const require = createRequire(path.join(repo, 'x.js')); const pw = require('playwright');
const BASE = process.env.BASE || 'http://localhost:3104'; const SHA = process.env.SHA || 'ea7fd2f1';
const b = await pw.chromium.launch(); const p = await (await b.newContext({ viewport: { width: 420, height: 900 } })).newPage();
await p.goto(BASE + '/audit-art-harness', { waitUntil: 'networkidle' }); await p.waitForTimeout(8000);
const out = { sha: SHA, projects: [] };
const titles = await p.evaluate(() => [...document.querySelectorAll('button')].map(x => x.textContent.trim()).filter(t => t.length > 3 && t.length < 60));
out.buttonSample = titles.slice(0, 40);
const txt = await p.evaluate(() => document.body.innerText);
out.layerLabels = ['Layer B', 'Conceptual Check', 'Formative Reflection', 'Conceptual Understanding Mastered', 'Independent', 'Assisted'].filter(s => txt.includes(s));
out.bodyHas120BeforeHint3 = /120°/.test(txt);
const idx = txt.indexOf('Conceptual'); out.conceptualSnippet = idx >= 0 ? txt.slice(idx, idx + 700) : null;
fs.writeFileSync(path.join(here, `art-f1-rendered.${SHA}.json`), JSON.stringify(out, null, 1)); console.log(JSON.stringify(out, null, 1).slice(0, 3500)); await b.close();
