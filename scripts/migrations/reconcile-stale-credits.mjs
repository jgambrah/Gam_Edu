/**
 * Dry-run-by-default stale credit-ledger reconciliation script (P2A-036).
 *
 * Scans `schools/{schoolId}/credit_ledger` for entries stuck in `status === 'charged'`
 * older than `olderThanMinutes` (default 15 minutes, so active legitimate AI operations
 * are never prematurely refunded).
 *
 * Usage (dry-run — ZERO writes):
 *   node scripts/migrations/reconcile-stale-credits.mjs --schoolId=<id>
 *
 * Apply (requires explicit owner authorization & --apply):
 *   node scripts/migrations/reconcile-stale-credits.mjs --schoolId=<id> --apply
 */
import admin from 'firebase-admin';

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const schoolArg = args.find((a) => a.startsWith('--schoolId='));
const schoolId = schoolArg ? schoolArg.slice('--schoolId='.length).trim() : '';
const minAgeArg = args.find((a) => a.startsWith('--olderThanMinutes='));
const olderThanMinutes = Math.max(15, Number(minAgeArg ? minAgeArg.slice('--olderThanMinutes='.length) : 15) || 15);

if (!schoolId) {
  console.error('Usage: node scripts/migrations/reconcile-stale-credits.mjs --schoolId=<schoolId> [--olderThanMinutes=15] [--apply]');
  process.exit(1);
}

if (!admin.apps.length) admin.initializeApp();
const db = admin.firestore();

async function main() {
  const cutoff = Date.now() - olderThanMinutes * 60 * 1000;
  const ledgerCol = db.collection('schools').doc(schoolId).collection('credit_ledger');
  const snap = await ledgerCol.where('status', '==', 'charged').get();
  let staleCount = 0;
  let refundedCount = 0;
  let totalCredits = 0;

  for (const docSnap of snap.docs) {
    const d = docSnap.data() || {};
    const createdMs = typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : Number(d.createdAtMs || 0);
    if (!createdMs || createdMs > cutoff) continue;
    const amount = Number(d.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    staleCount++;
    totalCredits += amount;
    console.log(`[STALE] ${docSnap.id} amount=${amount} reason=${d.reason || 'unknown'} ageMin=${Math.round((Date.now() - createdMs) / 60000)}`);
    if (apply) {
      await db.runTransaction(async (tx) => {
        const fresh = await tx.get(docSnap.ref);
        if (!fresh.exists || fresh.data()?.status !== 'charged') return;
        tx.update(docSnap.ref, { status: 'refunded', refundedAt: admin.firestore.FieldValue.serverTimestamp(), refundReason: 'stale-reconcile' });
        tx.update(db.collection('schools').doc(schoolId), { aiCredits: admin.firestore.FieldValue.increment(amount) });
        refundedCount++;
      });
    }
  }

  console.log(JSON.stringify({ mode: apply ? 'APPLY' : 'DRY_RUN', schoolId, olderThanMinutes, staleCount, refundedCount, totalCredits }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
