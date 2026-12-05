/**
 * Dry-run-by-default legacy migration helper for `junior_art_quests` (P2A-007 / P2A-037).
 *
 * Classifies legacy documents that have `schoolId == null` (or missing) and an explicit
 * allowlisted central author / seed flag so approved central quests receive `isCentralPublished: true`
 * without exposing unreviewed drafts or school-owned quests.
 *
 * Usage (dry-run — makes ZERO Firestore writes):
 *   node scripts/migrations/backfill-junior-art-quests-central.mjs
 *
 * Apply (requires explicit owner authorization & --apply flag):
 *   node scripts/migrations/backfill-junior-art-quests-central.mjs --apply --allow-ids=id1,id2
 */
import admin from 'firebase-admin';

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const allowArg = args.find((a) => a.startsWith('--allow-ids='));
const allowIds = new Set(allowArg ? allowArg.slice('--allow-ids='.length).split(',').map((s) => s.trim()).filter(Boolean) : []);

if (!admin.apps.length) {
  admin.initializeApp();
}
const db = admin.firestore();

async function main() {
  const snap = await db.collection('junior_art_quests').get();
  let alreadyCentral = 0;
  let schoolOwned = 0;
  let candidateCentral = 0;
  let skippedUnapproved = 0;
  let updated = 0;

  for (const docSnap of snap.docs) {
    const d = docSnap.data() || {};
    if (d.isCentralPublished === true) {
      alreadyCentral++;
      continue;
    }
    if (typeof d.schoolId === 'string' && d.schoolId.trim().length > 0) {
      schoolOwned++;
      continue;
    }
    if (allowIds.size > 0 && allowIds.has(docSnap.id)) {
      candidateCentral++;
      console.log(`[CANDIDATE] ${docSnap.id} (${d.title || 'untitled'}) -> isCentralPublished: true`);
      if (apply) {
        await docSnap.ref.update({ isCentralPublished: true });
        updated++;
      }
    } else {
      skippedUnapproved++;
      console.log(`[SKIP-UNAPPROVED] ${docSnap.id} (${d.title || 'untitled'}) — missing/null schoolId, not in --allow-ids`);
    }
  }

  console.log(
    JSON.stringify(
      { mode: apply ? 'APPLY' : 'DRY_RUN', total: snap.size, alreadyCentral, schoolOwned, candidateCentral, skippedUnapproved, updated },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
