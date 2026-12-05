// Builds browser harnesses that render the REAL (unmodified) components so they can be driven in Chromium/WebKit.
//   studio.js  : <ArtCodingStudio/> from SRC (art-studio lib + component taken from SRC, everything else from the repo)
//   nursery.js : the Nursery Bloom <ArtStudio/> function sliced verbatim out of nursery-bloom/page.tsx (firebase hooks stubbed)
//   styles.css : Tailwind output using the repo config
// Usage: node art-harness-build.mjs <outDir> [srcRoot=repo/src] [nurseryPage=<srcRoot>/app/dashboard/nursery-bloom/page.tsx]
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const esbuild = require(path.join(repo, 'node_modules/esbuild'));
const outDir = path.resolve(process.argv[2]);
const srcRoot = path.resolve(process.argv[3] || path.join(repo, 'src'));
const nurseryPage = path.resolve(process.argv[4] || path.join(srcRoot, 'app/dashboard/nursery-bloom/page.tsx'));
fs.mkdirSync(outDir, { recursive: true });
const repoSrc = path.join(repo, 'src');

// alias plugin: '@/lib/art-studio', '@/lib/coding-platform', '@/components/art-studio' come from srcRoot; the rest from the repo
const aliasPlugin = {
  name: 'alias',
  setup(b) {
    b.onResolve({ filter: /^@\// }, args => {
      const rel = args.path.slice(2);
      const base = /^(lib\/art-studio|lib\/coding-platform|components\/art-studio)/.test(rel) ? srcRoot : repoSrc;
      const p = path.join(base, rel);
      for (const ext of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) if (fs.existsSync(p + ext) && fs.statSync(p + ext).isFile()) return { path: p + ext };
      return { path: p };
    });
  },
};
const common = { bundle: true, format: 'iife', platform: 'browser', target: 'es2020', jsx: 'automatic', minify: true, metafile: true,
  nodePaths: [path.join(repo, 'node_modules')], plugins: [aliasPlugin], define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'error' };

// 1) studio harness (skipped when the component does not exist in this source root, e.g. pre-Step-5H trees)
if (fs.existsSync(path.join(srcRoot, 'components/art-studio/ArtCodingStudio.tsx'))) {
const studioEntry = path.join(outDir, 'studio-entry.tsx');
fs.writeFileSync(studioEntry, `import React from 'react'; import { createRoot } from 'react-dom/client';
import { ArtCodingStudio } from ${JSON.stringify(path.join(srcRoot, 'components/art-studio/ArtCodingStudio.tsx').replace(/\\/g, '/'))};
createRoot(document.getElementById('root')!).render(<ArtCodingStudio />);`);
const s = await esbuild.build({ ...common, entryPoints: [studioEntry], outfile: path.join(outDir, 'studio.js') });
fs.writeFileSync(path.join(outDir, 'studio.meta.json'), JSON.stringify(s.metafile));
}

// 2) nursery ArtStudio harness (verbatim slice)
const page = fs.readFileSync(nurseryPage, 'utf8');
const a = page.indexOf('// --- 7. ART STUDIO');
const b = page.indexOf('// --- 8. REWARDS');
const h1 = page.indexOf('function getPixelColor');
const h2 = page.indexOf('// --- AGES 2-3: ANIMAL SOUNDS');
if (a < 0 || b < 0 || h1 < 0 || h2 < 0) throw new Error('slice markers not found');
const header = `'use client';
import React, { useRef, useState, useMemo, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { Star, PenTool, Database, Save, Eraser, ArrowRight, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
const useFirestore = () => null as any; const useJuniorSchoolId = () => 'school-a'; const useMemoFirebase = (f: any) => f(); const useCollection = (_q: any) => ({ data: [] as any[] });
const visibleForSchool = (x: any) => x; const query = (..._a: any[]) => null as any; const collection = (..._a: any[]) => null as any;
const useToast = () => ({ toast: (t: any) => { ((window as any).__toasts ||= []).push(t); } });
`;
const footer = `\ncreateRoot(document.getElementById('root')!).render(<ArtStudio canEdit={true} activeAgeTier="ages5+" />);\n`;
const nurseryEntry = path.join(outDir, 'nursery-entry.tsx');
fs.writeFileSync(nurseryEntry, header + page.slice(h1, h2) + '\n' + page.slice(a, b) + footer);
const n = await esbuild.build({ ...common, entryPoints: [nurseryEntry], outfile: path.join(outDir, 'nursery.js') });
fs.writeFileSync(path.join(outDir, 'nursery.meta.json'), JSON.stringify(n.metafile));

// 3) tailwind css (repo config)
execFileSync(process.execPath, [path.join(repo, 'node_modules/tailwindcss/lib/cli.js'), '-c', path.join(repo, 'tailwind.config.ts'), '-i', path.join(repo, 'src/app/globals.css'), '-o', path.join(outDir, 'styles.css')], { cwd: repo, stdio: 'pipe' });

for (const name of ['studio', 'nursery']) {
  fs.writeFileSync(path.join(outDir, `${name}.html`), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${name} harness</title><link rel="stylesheet" href="styles.css"></head><body class="bg-slate-100"><main id="root"></main><script src="${name}.js"></script></body></html>`);
}
console.log('built', outDir);



