/**
 * Strictly DRY-RUN stale credit-ledger diagnostic script (P2A-036).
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
import admin from 'firebase-admin';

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

if (!admin.apps.length) admin.initializeApp();
const db = admin.firestore();

async function main() {
  const cutoff = Date.now() - olderThanMinutes * 60 * 1000;
  const ledgerCol = db.collection('schools').doc(schoolId).collection('credit_ledger');
  const snap = await ledgerCol.where('status', '==', 'charged').get();
  let staleCount = 0;
  let totalCredits = 0;

  for (const docSnap of snap.docs) {
    const d = docSnap.data() || {};
    const toMs = (v) => (typeof v?.toMillis === 'function' ? v.toMillis() : Number(v || 0));
    // Ledger entries written by credits-server.ts record `chargedAt` (numeric ms); fall back to createdAt/createdAtMs (P2A-042).
    const createdMs = toMs(d.chargedAt) || toMs(d.createdAt) || Number(d.createdAtMs || 0);
    if (!createdMs || createdMs > cutoff) continue;
    const amount = Number(d.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    staleCount++;
    totalCredits += amount;
    console.log(
      `[CANDIDATE_STALE] ${docSnap.id} amount=${amount} reason=${d.reason || 'unknown'} ageMin=${Math.round((Date.now() - createdMs) / 60000)}`,
    );
  }

  console.log(
    JSON.stringify(
      {
        mode: 'DRY_RUN_ONLY',
        schoolId,
        olderThanMinutes,
        staleCount,
        refundedCount: 0,
        totalCredits,
        note: 'No writes performed. Age alone does not prove abandonment; verify manually before any refund.',
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
