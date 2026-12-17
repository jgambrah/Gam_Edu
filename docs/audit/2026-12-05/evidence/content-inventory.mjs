// Iteration 10: inventory of Logic Lab missions (src/lib/logic-lab-data.ts) and Python Academy lessons (src/lib/python-academy-data.ts).
// Usage: node content-inventory.mjs [outdir]   (writes content-inventory.json + prints counts and structural checks; no browser, no network)
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'; import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const esbuild = require(path.join(repo, 'node_modules/esbuild'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'inv-'));
const load = async (rel, name) => { const out = path.join(tmp, name + '.mjs'); esbuild.buildSync({ entryPoints: [path.join(repo, rel)], bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'silent' }); return import(pathToFileURL(out).href); };
const LL = await load('src/lib/logic-lab-data.ts', 'll'); const PA = await load('src/lib/python-academy-data.ts', 'pa');
const missions = LL.CURRICULUM; const lessons = []; let order = 0;
for (const ph of PA.PYTHON_ACADEMY_CURRICULUM) for (const t of ph.mainTopics) for (const l of t.lessons) lessons.push({ order: ++order, phase: ph.phase, phaseTitle: ph.title, topic: t.title, ...l });
const cheats = PA.PYTHON_CHEAT_SHEETS || [];
const outdir = process.argv[2] || path.dirname(fileURLToPath(import.meta.url));
fs.writeFileSync(path.join(outdir, 'content-inventory.json'), JSON.stringify({ logicLab: missions, pythonAcademy: lessons, cheatSheets: cheats.map(c => ({ id: c.id, title: c.title, snippets: c.snippets.length })) }, null, 1));
const dup = a => a.filter((x, i) => a.indexOf(x) !== i);
console.log(`Logic Lab missions: ${missions.length}; ids ${missions[0].id}..${missions[missions.length - 1].id}; duplicate ids: ${JSON.stringify(dup(missions.map(m => m.id)))}; duplicate titles: ${JSON.stringify([...new Set(dup(missions.map(m => m.title)))])}`);
console.log('  sections: ' + JSON.stringify(missions.reduce((a, m) => (a[m.section] = (a[m.section] || 0) + 1, a), {})));
console.log('  categories: ' + JSON.stringify(missions.reduce((a, m) => (a[m.category] = (a[m.category] || 0) + 1, a), {})));
console.log(`Python Academy lessons: ${lessons.length}; duplicate ids: ${JSON.stringify(dup(lessons.map(l => l.id)))}; duplicate titles: ${JSON.stringify([...new Set(dup(lessons.map(l => l.title)))])}`);
console.log('  phases: ' + JSON.stringify(lessons.reduce((a, l) => (a[l.phase + ' ' + l.phaseTitle] = (a[l.phase + ' ' + l.phaseTitle] || 0) + 1, a), {})));
console.log(`  with validation: ${lessons.filter(l => l.validation).length}; expectOutput: ${lessons.filter(l => l.expectOutput !== undefined).length}; mustUse: ${lessons.filter(l => l.mustUse?.length).length}; needsPlot: ${lessons.filter(l => l.needsPlot).length}; strictInput: ${lessons.filter(l => l.strictInput).length}; none of validation/expectOutput/mustUse: ${lessons.filter(l => !l.validation && l.expectOutput === undefined && !l.mustUse?.length).length}`);
console.log(`  cheat sheets: ${cheats.length}; snippets: ${cheats.reduce((a, c) => a + c.snippets.length, 0)}`);
