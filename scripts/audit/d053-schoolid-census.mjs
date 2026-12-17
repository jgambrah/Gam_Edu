/**
 * D-053 R4 (Claude, independent) — aggregate-only schoolId census. READ-ONLY, EMULATOR-ONLY BY DEFAULT.
 * Outputs COUNTS per collection: total, missing/empty schoolId, and distinct schoolId values (a number, never the values).
 * Never reads any field except `schoolId` (Firestore field mask), never prints document ids, never assigns ownership.
 * Production execution is BLOCKED: the script exits unless FIRESTORE_EMULATOR_HOST is set. Running against production needs
 * the owner's written confirmation of exact project, collection scope, estimated read cost (1 read per document), permissions
 * and output safeguards, after which a reviewed change must remove the guard — do not bypass it here.
 * Usage: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node scripts/audit/d053-schoolid-census.mjs budgets inventory ...
 */
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  console.error('REFUSED: FIRESTORE_EMULATOR_HOST is not set. This script runs against the emulator only (D-053 R4).');
  process.exit(2);
}
const cols = process.argv.slice(2);
if (!cols.length) { console.error('Give at least one collection name.'); process.exit(2); }
initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID || 'demo-gam-edu' });
const db = getFirestore();
const out = {};
let reads = 0;
for (const c of cols) {
  const snap = await db.collection(c).select('schoolId').get();
  reads += snap.size;
  const ids = new Set();
  let missing = 0;
  for (const d of snap.docs) {
    const v = d.get('schoolId');
    if (typeof v !== 'string' || v.trim() === '') missing++; else ids.add(v);
  }
  out[c] = { total: snap.size, missingOrEmptySchoolId: missing, distinctSchoolIds: ids.size };
}
console.log(JSON.stringify({ mode: 'emulator', estimatedReads: reads, collections: out }, null, 2));
