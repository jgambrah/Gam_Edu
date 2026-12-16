import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const esbuild = require(path.join(root, 'node_modules/esbuild'));
const outdir = path.join(here, 'dist');
fs.rmSync(outdir, { recursive: true, force: true });
fs.mkdirSync(outdir, { recursive: true });

const aliasPlugin = {
  name: 'alias',
  setup(build) {
    build.onResolve({ filter: /^@\// }, (args) => {
      const base = path.join(root, 'src', args.path.slice(2));
      for (const ext of ['', '.ts', '.tsx', '/index.ts', '/index.tsx', '.json']) {
        if (fs.existsSync(base + ext) && fs.statSync(base + ext).isFile()) {
          return { path: base + ext };
        }
      }
      return undefined;
    });
  },
};

await esbuild.build({
  entryPoints: [path.join(here, 'entry.tsx')],
  bundle: true,
  format: 'esm',
  outfile: path.join(outdir, 'bundle.js'),
  jsx: 'automatic',
  minify: false,
  sourcemap: false,
  target: 'es2020',
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [aliasPlugin],
  logLevel: 'warning',
});

fs.writeFileSync(
  path.join(outdir, 'index.html'),
  `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>GAM EDU — Academic Integrity Phase II Acceptance Harness</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: #f8fafc; color: #0f172a; line-height: 1.5; }
    .wrap { max-width: 1120px; margin: 0 auto; padding: 16px; }
    header { background: #0f172a; color: #ffffff; padding: 14px 16px; }
    header .inner { max-width: 1120px; margin: 0 auto; display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 600; }
    .badge-ok { background: #dcfce7; color: #166534; }
    .badge-warn { background: #fef3c7; color: #92400e; }
    .badge-err { background: #fee2e2; color: #991b1b; }
    .badge-info { background: #dbeafe; color: #1e40af; }
    nav { display: flex; flex-wrap: wrap; gap: 8px; margin: 16px 0; }
    button { cursor: pointer; font: inherit; min-height: 36px; padding: 6px 12px; border-radius: 6px; border: 1px solid #cbd5e1; background: #ffffff; color: #0f172a; font-weight: 600; }
    button[aria-pressed="true"], button.primary { background: #1d4ed8; color: #ffffff; border-color: #1d4ed8; }
    button.danger { background: #b91c1c; color: #ffffff; border-color: #b91c1c; }
    button:disabled { opacity: 0.55; cursor: not-allowed; }
    .card { background: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 16px; margin-bottom: 16px; }
    .banner { padding: 12px 14px; border-radius: 6px; margin-bottom: 14px; border-left: 4px solid; }
    .banner-warn { background: #fffbeb; border-color: #d97706; color: #78350f; }
    .banner-err { background: #fef2f2; border-color: #dc2626; color: #7f1d1d; }
    .banner-ok { background: #f0fdf4; border-color: #16a34a; color: #14532d; }
    .table-scroll { overflow-x: auto; max-width: 100%; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
    th { background: #f1f5f9; color: #0f172a; }
    label { display: block; font-size: 13px; font-weight: 600; margin-bottom: 4px; color: #1e293b; }
    input, select, textarea { font: inherit; padding: 8px 10px; border: 1px solid #94a3b8; border-radius: 6px; width: 100%; min-height: 36px; background: #ffffff; color: #0f172a; }
    .grid { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); }
    .row { display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-end; }
  </style>
</head>
<body>
  <div id="root"></div>
  <script type="module" src="/bundle.js"></script>
</body>
</html>`
);

console.log('Academics acceptance harness built successfully.');
