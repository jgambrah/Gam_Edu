// Reproducible register reconciliation check (C-04). Read-only: reads git objects, prints counts and set differences.
// Usage: node scripts/audit/reconcile-register.mjs [ledgerRef=9c6ef790] [closeoutRef=origin/docs/bulk-billing-closeout] [authRef=origin/audit/office-c02-continuity-2026-12-17]
import { execSync } from 'node:child_process';
function parse(t) { const rows = []; let r = [], f = '', q = false; t = t.replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i++) { const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ',') { r.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; r.push(f); f = ''; if (r.length > 1 || r[0]) rows.push(r); r = []; }
    else f += c; }
  if (f || r.length) { r.push(f); rows.push(r); } return rows; }
const show = (ref, p) => parse(execSync(`git show ${ref}:${p}`, { maxBuffer: 1e8 }).toString());
const [ledgerRef = '9c6ef790', closeRef = 'origin/docs/bulk-billing-closeout', authRef = 'origin/audit/enrichment-resumption-2026-12-17'] = process.argv.slice(2);
const ids = (rows) => new Set(rows.slice(1).map((r) => r[0]));
const ledger = ids(show(ledgerRef, 'docs/CONSOLIDATED_DEFECT_REGISTER.csv'));
const close = ids(show(closeRef, 'docs/CONSOLIDATED_DEFECT_REGISTER.csv'));
const auth = ids(show(authRef, 'docs/audit/2026-12-17/REGISTER_AUTHORITATIVE_CURRENT_2026-12-17.csv'));
const closeOnly = [...close].filter((x) => !ledger.has(x));
const authOnly = [...auth].filter((x) => !ledger.has(x) && !close.has(x));
const unexplained = [...ledger].filter((x) => !auth.has(x));
console.log(JSON.stringify({ ledger: ledger.size, closeoutOnly: closeOnly, authoritativeOnlyCount: authOnly.length, authoritativeOnlyPrefixes: [...new Set(authOnly.map((x) => x.replace(/[-_0-9].*$/, '')))], authoritative: auth.size, ledgerNotInAuthoritative: unexplained.length, reconciles: ledger.size + closeOnly.length + authOnly.length === auth.size }, null, 1));
