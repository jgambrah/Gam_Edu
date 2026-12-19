/**
 * Copies version-pinned MIT-licensed `monaco-editor/min/vs` static assets from `node_modules`
 * into `public/vendor/monaco/vs` so Python Academy loads Monaco locally without CDN dependency (C13-06).
 *
 * Idempotent: skips copy when the installed version marker already matches.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const monacoPkgPath = path.join(repoRoot, 'node_modules', 'monaco-editor', 'package.json');
const srcVsDir = path.join(repoRoot, 'node_modules', 'monaco-editor', 'min', 'vs');
const destRoot = path.join(repoRoot, 'public', 'vendor', 'monaco');
const destVsDir = path.join(destRoot, 'vs');
const markerPath = path.join(destRoot, '.monaco-version');

if (!fs.existsSync(monacoPkgPath) || !fs.existsSync(srcVsDir)) {
  console.warn('[sync-monaco-assets] monaco-editor/min/vs not found in node_modules; skipping copy (fallback editor remains functional).');
  process.exit(0);
}

const pkg = JSON.parse(fs.readFileSync(monacoPkgPath, 'utf8'));
const version = String(pkg.version || 'unknown');

if (fs.existsSync(markerPath) && fs.existsSync(path.join(destVsDir, 'loader.js'))) {
  const existing = fs.readFileSync(markerPath, 'utf8').trim();
  if (existing === version) {
    console.log(`[sync-monaco-assets] Monaco ${version} already synced at public/vendor/monaco/vs.`);
    process.exit(0);
  }
}

fs.rmSync(destVsDir, { recursive: true, force: true });
fs.mkdirSync(destRoot, { recursive: true });
fs.cpSync(srcVsDir, destVsDir, { recursive: true });
fs.writeFileSync(markerPath, `${version}\n`, 'utf8');
console.log(`[sync-monaco-assets] Synced local Monaco ${version} assets -> public/vendor/monaco/vs.`);
