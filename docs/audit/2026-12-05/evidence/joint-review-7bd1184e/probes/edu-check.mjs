import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'; import { pathToFileURL } from 'node:url';
const W = process.argv[2]; const require = createRequire(path.join(W, 'package.json')); const esb = require('esbuild');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-')); const o = path.join(tmp, 'p.mjs');
esb.buildSync({ entryPoints: [path.join(W, 'src/lib/art-studio/pilot-projects.ts')], bundle: true, format: 'esm', outfile: o, platform: 'node', logLevel: 'silent', alias: { '@': path.join(W, 'src') } });
const P = await import(pathToFileURL(o).href);
const items = [...P.ART_STUDIO_PILOT_PROJECTS, ...(P.ART_FREE_DRAW_TEMPLATES || [])];
const flat = i => JSON.stringify(i);
const out = {};
out.keys = Object.keys(P.ART_STUDIO_PILOT_PROJECTS[0]);
out.projectIds = P.ART_STUDIO_PILOT_PROJECTS.map(p => p.id);
const band = items.find(i => i.id === 'art-jhs-kente-band'); out.p067_kenteBandPredict = band && (band.predictPrompt || band.predict || '').slice(0, 300);
out.p067_has120to120 = band && /-120 to \+?120/.test(flat(band));
const hex = items.find(i => i.id === 'art-jhs-hexagon-kente'); out.p069_hexTitle = hex && hex.title; out.p069_honeycomb = hex && /honeycomb/i.test(flat(hex));
out.p068_gyeNyame = items.filter(i => /gye nyame|nkyinkyim/i.test(flat(i))).map(i => i.id);
out.cultural = items.filter(i => /adinkra|kente|ashanti|asante|ghana/i.test(flat(i))).map(i => ({ id: i.id, hasSourceText: /source/i.test(flat(i)), cultural: JSON.stringify(i.culturalNote || null).slice(0, 380) }));
out.p072_hints = P.ART_STUDIO_PILOT_PROJECTS.map(p => ({ id: p.id, experimentHint: (p.experimentHint || p.hints?.[0] || '').slice(0, 160), hasHintsArray: Array.isArray(p.hints) }));
out.p089_labels = P.ART_STUDIO_PILOT_PROJECTS.filter(p => /primary/i.test(p.level || p.tier || '')).map(p => ({ id: p.id, title: p.title }));
console.log(JSON.stringify(out, null, 1));

