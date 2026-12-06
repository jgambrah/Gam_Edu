/**
 * Strictly DRY-RUN stale credit-ledger diagnostic script (P2A-036 / P2A-042).
 *
 * Scans `schools/{schoolId}/credit_ledger` for entries in `status === 'charged'`
 * older than `olderThanMinutes` (default 15 minutes) and prints a diagnostic report.
 *
 * IMPORTANT (P2A-036 safety policy):
 * This script intentionally performs ZERO Firestore writes. Age alone (> 15 minutes)
 * is insufficient to prove that an operation was abandoned rather than delayed or
 * partially completed; any actual refund requires explicit manual/owner verification
 * against application logs and ledger history.
 *
 * Usage (dry-run only — ZERO writes):
 *   node scripts/migrations/reconcile-stale-credits.mjs --schoolId=<id> [--olderThanMinutes=15]
 */
import { pathToFileURL } from 'node:url';
import path from 'node:path';

/**
 * Pure read-only scanner for stale `charged` ledger entries (exported for deterministic unit tests).
 * Supports numeric ms, Date, and Firestore Timestamp (`toMillis()`) on `chargedAt` (primary),
 * falling back to `createdAt` / `createdAtMs`.
 */
export function scanStaleLedgerEntries(entries, { nowMs = Date.now(), olderThanMinutes = 15 } = {}) {
  const minMinutes = Math.max(15, Number(olderThanMinutes) || 15);
  const cutoff = nowMs - minMinutes * 60 * 1000;
  const toMs = (v) => {
    if (v == null) return 0;
    if (typeof v?.toMillis === 'function') {
      const m = v.toMillis();
      return Number.isFinite(m) && m > 0 ? m : 0;
    }
    if (v instanceof Date) {
      const m = v.getTime();
      return Number.isFinite(m) && m > 0 ? m : 0;
    }
    if (typeof v === 'number') {
      return Number.isFinite(v) && v > 0 ? v : 0;
    }
    return 0;
  };

  const candidates = [];
  let totalCredits = 0;

  for (const item of entries || []) {
    if (!item || typeof item !== 'object') continue;
    const d = item.data && typeof item.data === 'object' ? item.data : item;
    if (d.status !== 'charged') continue;
    const createdMs = toMs(d.chargedAt) || toMs(d.createdAt) || toMs(d.createdAtMs);
    if (!createdMs || createdMs > cutoff) continue;
    const amount = Number(d.amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    totalCredits += amount;
    candidates.push({
      id: String(item.id || d.id || 'unknown'),
      amount,
      reason: String(d.reason || 'unknown'),
      ageMin: Math.round((nowMs - createdMs) / 60000),
    });
  }

  return {
    mode: 'DRY_RUN_ONLY',
    olderThanMinutes: minMinutes,
    staleCount: candidates.length,
    refundedCount: 0,
    totalCredits,
    candidates,
    note: 'No writes performed. Age alone does not prove abandonment; verify manually before any refund.',
  };
}

async function runCli() {
  const args = process.argv.slice(2);
  if (args.includes('--apply')) {
    console.error(
      'ERROR: --apply is disabled by policy (P2A-036). This script is strictly dry-run only because ' +
        'age alone is insufficient to prove abandonment. Review the diagnostic report and verify ' +
        'each entry manually with owner authorization before issuing any refund.',
    );
    process.exit(1);
  }

  const schoolArg = args.find((a) => a.startsWith('--schoolId='));
  const schoolId = schoolArg ? schoolArg.slice('--schoolId='.length).trim() : '';
  const minAgeArg = args.find((a) => a.startsWith('--olderThanMinutes='));
  const olderThanMinutes = Math.max(15, Number(minAgeArg ? minAgeArg.slice('--olderThanMinutes='.length) : 15) || 15);

  if (!schoolId) {
    console.error('Usage: node scripts/migrations/reconcile-stale-credits.mjs --schoolId=<schoolId> [--olderThanMinutes=15]');
    process.exit(1);
  }

  const { default: admin } = await import('firebase-admin');
  if (!admin.apps.length) admin.initializeApp();
  const db = admin.firestore();

  const ledgerCol = db.collection('schools').doc(schoolId).collection('credit_ledger');
  const snap = await ledgerCol.where('status', '==', 'charged').get();
  const report = scanStaleLedgerEntries(
    snap.docs.map((docSnap) => ({ id: docSnap.id, data: docSnap.data() || {} })),
    { nowMs: Date.now(), olderThanMinutes },
  );

  for (const c of report.candidates) {
    console.log(`[CANDIDATE_STALE] ${c.id} amount=${c.amount} reason=${c.reason} ageMin=${c.ageMin}`);
  }

  console.log(
    JSON.stringify(
      {
        mode: report.mode,
        schoolId,
        olderThanMinutes: report.olderThanMinutes,
        staleCount: report.staleCount,
        refundedCount: report.refundedCount,
        totalCredits: report.totalCredits,
        note: report.note,
      },
      null,
      2,
    ),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  runCli().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
