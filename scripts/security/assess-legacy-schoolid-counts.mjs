#!/usr/bin/env node
/**
 * D-053 Aggregate-Only, Read-Only Legacy `schoolId` Completeness Assessment Script (S1 Upgraded)
 *
 * GOVERNANCE & SAFETY SAFEGUARDS:
 * - Review-only preparation under owner's D-053 security exception.
 * - FAILS CLOSED into DRY-RUN mode by default; NEVER touches Firestore unless BOTH
 *   `--confirm-project=<exact-project-id>` AND `--confirm-owner-approval` are explicitly passed.
 * - Uses ONLY Firestore server-side `count()` aggregation queries (ZERO document snapshots fetched,
 *   ZERO document IDs, ZERO field values, ZERO PII, ZERO record exports, ZERO writes).
 * - Separates counts per collection into:
 *     `collection,scope_class,total,valid_nonempty_string,empty_string,explicit_null,absent_or_other_type`
 * - Labels intentionally global collections (`school_academic_bundles`) explicitly.
 *
 * KNOWN FIRESTORE AGGREGATE LIMITATIONS (documented explicitly):
 * 1. `valid_nonempty_string` proves string format (`> ''` and `< '\uffff'`), NOT that the `schoolId`
 *    exists in `schools/{id}` (referential integrity requires a separate allowlist check).
 * 2. Firestore `where('schoolId', '==', null)` matches documents with explicit `schoolId: null`,
 *    NOT documents where the field is absent; absent fields and non-string/non-null types (numbers,
 *    booleans, maps, arrays) are reported together in `absent_or_other_type`.
 * 3. Subcollections (e.g. `inventory/{id}/transactions`, `school_shop_items/{id}/transactions`)
 *    are not included in top-level collection scans and require separate collectionGroup count queries.
 */

export const D053_COLLECTION_SPECS = [
  { name: 'vendors', scopeClass: 'TENANT_SCOPED' },
  { name: 'sponsors', scopeClass: 'TENANT_SCOPED' },
  { name: 'suppliers', scopeClass: 'TENANT_SCOPED' },
  { name: 'purchase_orders', scopeClass: 'TENANT_SCOPED' },
  { name: 'vendor_bills', scopeClass: 'TENANT_SCOPED' },
  { name: 'accountsReceivable', scopeClass: 'TENANT_SCOPED' },
  { name: 'inventory', scopeClass: 'TENANT_SCOPED' },
  { name: 'products', scopeClass: 'TENANT_SCOPED' },
  { name: 'categories', scopeClass: 'TENANT_SCOPED' },
  { name: 'pos_transactions', scopeClass: 'TENANT_SCOPED' },
  { name: 'school_shop_items', scopeClass: 'TENANT_SCOPED' },
  { name: 'school_shop_transactions', scopeClass: 'TENANT_SCOPED' },
  { name: 'school_academic_bundles', scopeClass: 'INTENTIONALLY_GLOBAL_PUBLIC_CATALOG' },
  { name: 'school_shop_orders', scopeClass: 'TENANT_SCOPED' },
  { name: 'accounts', scopeClass: 'TENANT_SCOPED' },
  { name: 'budgets', scopeClass: 'TENANT_SCOPED' },
  { name: 'budget_items', scopeClass: 'TENANT_SCOPED' },
  { name: 'fixed_assets', scopeClass: 'TENANT_SCOPED' },
  { name: 'depreciation_logs', scopeClass: 'TENANT_SCOPED' },
  { name: 'payroll_settings', scopeClass: 'TENANT_SCOPED' },
  { name: 'payroll_runs', scopeClass: 'TENANT_SCOPED' },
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
  const queriesPerCollection = 4; // total, valid string range, == '', == null
  const totalAggregationQueries = D053_COLLECTION_SPECS.length * queriesPerCollection;
  console.log('=== D-053 AGGREGATE-ONLY LEGACY schoolId ASSESSMENT (DRY-RUN PLAN) ===');
  console.log(`Collections in scope (${D053_COLLECTION_SPECS.length}): ${D053_COLLECTION_SPECS.map((c) => `${c.name}[${c.scopeClass}]`).join(', ')}`);
  console.log(`Estimated Firestore cost: ${totalAggregationQueries} aggregation count() queries (1 read per 1,000 index entries scanned; 0 document snapshots fetched).`);
  console.log('Required IAM permission: roles/datastore.viewer (read-only) in owner local admin context.');
  console.log('Output safeguard: Strictly integer CSV `collection,scope_class,total,valid_nonempty_string,empty_string,explicit_null,absent_or_other_type` (no doc IDs, no field values, no PII).');
  console.log('Limitations: non-empty string format != verified schools/{id} existence; absent & non-string/non-null types grouped as absent_or_other_type; subcollections excluded.');
  console.log('Execution blocked: pass BOTH --confirm-project=<projectId> AND --confirm-owner-approval after separate owner confirmation.');
}

async function runLiveAggregateAssessment(projectId) {
  const { initializeApp, applicationDefault } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');

  const isEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
  const app = isEmulator
    ? initializeApp({ projectId })
    : initializeApp({ credential: applicationDefault(), projectId });
  const db = getFirestore(app);

  console.log('collection,scope_class,total,valid_nonempty_string,empty_string,explicit_null,absent_or_other_type');
  for (const spec of D053_COLLECTION_SPECS) {
    const colRef = db.collection(spec.name);
    const total = Number((await colRef.count().get()).data().count ?? 0);
    const validString = Number(
      (await colRef.where('schoolId', '>', '').where('schoolId', '<', '\uffff').count().get()).data().count ?? 0,
    );
    const emptyString = Number((await colRef.where('schoolId', '==', '').count().get()).data().count ?? 0);
    const explicitNull = Number((await colRef.where('schoolId', '==', null).count().get()).data().count ?? 0);
    const absentOrOther = Math.max(0, total - validString - emptyString - explicitNull);

    console.log(`${spec.name},${spec.scopeClass},${total},${validString},${emptyString},${explicitNull},${absentOrOther}`);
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
