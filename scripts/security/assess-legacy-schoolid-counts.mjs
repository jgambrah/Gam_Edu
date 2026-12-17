#!/usr/bin/env node
/**
 * D-053 Aggregate-Only, Read-Only Legacy `schoolId` Completeness Assessment Script
 *
 * GOVERNANCE & SAFETY SAFEGUARDS:
 * - Review-only preparation under owner's D-053 security exception.
 * - FAILS CLOSED into DRY-RUN mode by default; NEVER touches Firestore unless BOTH
 *   `--confirm-project=<exact-project-id>` AND `--confirm-owner-approval` are explicitly passed.
 * - Uses ONLY Firestore server-side `count()` aggregation queries (ZERO document reads,
 *   ZERO document IDs, ZERO field values, ZERO PII, ZERO record exports, ZERO writes).
 * - Outputs strictly integer counts per collection: `collection,total,with_valid_schoolId,missing_or_invalid`.
 * - Never automatically assigns ownership to ambiguous documents.
 */

export const D053_TIER1_COLLECTIONS = [
  'vendors',
  'sponsors',
  'suppliers',
  'purchase_orders',
  'vendor_bills',
  'accountsReceivable',
  'inventory',
  'products',
  'categories',
  'pos_transactions',
  'school_shop_items',
  'school_shop_transactions',
  'school_academic_bundles',
  'school_shop_orders',
  'accounts',
  'budgets',
  'budget_items',
  'fixed_assets',
  'depreciation_logs',
  'payroll_settings',
  'payroll_runs',
];

function parseArgs(argv) {
  let confirmProject = null;
  let ownerApproved = false;
  for (const arg of argv) {
    if (arg.startsWith('--confirm-project=')) {
      confirmProject = arg.slice('--confirm-project='.length).trim();
    } else if (arg === '--confirm-owner-approval') {
      ownerApproved = true;
    }
  }
  return { confirmProject, ownerApproved };
}

function printDryRunPlan() {
  const queriesPerCollection = 2; // 1 total count() + 1 non-empty string schoolId range count()
  const totalAggregationQueries = D053_TIER1_COLLECTIONS.length * queriesPerCollection;
  console.log('=== D-053 AGGREGATE-ONLY LEGACY schoolId ASSESSMENT (DRY-RUN PLAN) ===');
  console.log(`Collections in scope (${D053_TIER1_COLLECTIONS.length}): ${D053_TIER1_COLLECTIONS.join(', ')}`);
  console.log(`Estimated Firestore cost: ${totalAggregationQueries} aggregation count() queries (1 read per 1,000 index entries scanned; 0 document snapshots fetched).`);
  console.log('Required IAM permission: roles/datastore.viewer (read-only) in owner local admin context.');
  console.log('Output safeguard: Strictly integer CSV `collection,total,with_valid_schoolId,missing_or_invalid` (no doc IDs, no field values, no PII).');
  console.log('Execution blocked: pass BOTH --confirm-project=<projectId> AND --confirm-owner-approval after separate owner confirmation.');
}

async function runLiveAggregateAssessment(projectId) {
  const { initializeApp, applicationDefault } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');

  const app = initializeApp({ credential: applicationDefault(), projectId });
  const db = getFirestore(app);

  console.log('collection,total,with_valid_schoolId,missing_or_invalid');
  for (const colName of D053_TIER1_COLLECTIONS) {
    const colRef = db.collection(colName);
    const totalSnap = await colRef.count().get();
    const total = Number(totalSnap.data().count ?? 0);

    // Count documents where schoolId is a non-empty string (schoolId > '' and < '\uffff')
    const validSnap = await colRef
      .where('schoolId', '>', '')
      .where('schoolId', '<', '\uffff')
      .count()
      .get();
    const withValid = Number(validSnap.data().count ?? 0);
    const missingOrInvalid = Math.max(0, total - withValid);

    console.log(`${colName},${total},${withValid},${missingOrInvalid}`);
  }
}

const { confirmProject, ownerApproved } = parseArgs(process.argv.slice(2));
if (!confirmProject || !ownerApproved) {
  printDryRunPlan();
  process.exit(0);
}

runLiveAggregateAssessment(confirmProject).catch((err) => {
  console.error('Assessment aborted (fail-closed):', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
