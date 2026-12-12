/**
 * billing-integrity-diagnostic.ts — STRICTLY READ-ONLY (only `.get()` calls; writes NOTHING).
 *
 * Scans `financialRecords`, `students`, and `classes` to report historical financial integrity anomalies:
 *   1. `classId: "all"` (from legacy whole-school BulkBillingForm bug)
 *   2. Missing or invalid class references
 *   3. Potential accidental duplicate charges — explicitly distinguishing legitimate instalments,
 *      recurring daily canteen/transport levies on distinct dates, and reversals/adjustments
 *   4. Inconsistent or missing canonical `termId` values
 *   5. Missing audit trail attribution (`createdBy` / `batchId`)
 *
 * Usage:
 *   Emulator (default, synthetic data):
 *     FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx tsx scripts/billing-integrity-diagnostic.ts [--school=<id>]
 *   Production (requires explicit owner approval flag):
 *     npx tsx scripts/billing-integrity-diagnostic.ts --school=<id> --owner-approved-production
 */
import * as dotenv from 'dotenv';
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { makeTermStamp } from '../src/lib/term';
import { INVALID_CLASS_VALUES, normalizeFeeSlug } from '../src/lib/billing-engine';

dotenv.config();
const arg = (name: string) => process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const flag = (name: string) => process.argv.includes(`--${name}`);

if (!process.env.FIRESTORE_EMULATOR_HOST && !flag('owner-approved-production')) {
  console.error('Refusing to run: FIRESTORE_EMULATOR_HOST is not set. Pass --owner-approved-production only with explicit owner authorisation.');
  process.exit(2);
}

if (!getApps().length) {
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  initializeApp(
    clientEmail && privateKey && !process.env.FIRESTORE_EMULATOR_HOST
      ? { credential: cert({ projectId: process.env.FIREBASE_PROJECT_ID, clientEmail, privateKey }) }
      : { projectId: process.env.FIREBASE_PROJECT_ID || 'demo-gam-edu' },
  );
}

const db = getFirestore();
const schoolFilter = arg('school');

const DAILY_TYPES = new Set(['canteen_fee_daily', 'transport_fee_daily']);
const IGNORED_STATUSES = new Set(['reversed', 'voided', 'cancelled', 'canceled']);

export interface DiagnosticSummary {
  schoolId: string;
  totalRecords: number;
  classIdAllCount: number;
  invalidOrMissingClassCount: number;
  inconsistentTermIdCount: number;
  missingAuditAttributionCount: number;
  potentialDuplicateGroups: number;
  potentialDuplicateExtraRecords: number;
  legitimateRecurringOrInstalmentGroups: number;
}

async function run() {
  const finQuery = schoolFilter
    ? db.collection('financialRecords').where('schoolId', '==', schoolFilter)
    : db.collection('financialRecords');
  const clsQuery = schoolFilter
    ? db.collection('classes').where('schoolId', '==', schoolFilter)
    : db.collection('classes');

  const [finSnap, clsSnap] = await Promise.all([finQuery.get(), clsQuery.get()]);

  const classesBySchool = new Map<string, Set<string>>();
  clsSnap.docs.forEach(d => {
    const sid = String((d.data() as any).schoolId || '');
    if (!classesBySchool.has(sid)) classesBySchool.set(sid, new Set());
    classesBySchool.get(sid)!.add(d.id);
  });

  const bySchool = new Map<string, Array<{ id: string; data: any }>>();
  finSnap.docs.forEach(d => {
    const data = d.data();
    const sid = String(data.schoolId || 'UNKNOWN');
    if (!bySchool.has(sid)) bySchool.set(sid, []);
    bySchool.get(sid)!.push({ id: d.id, data });
  });

  const summaries: DiagnosticSummary[] = [];

  for (const [sid, rows] of bySchool.entries()) {
    const validClasses = classesBySchool.get(sid) || new Set<string>();
    let classIdAllCount = 0;
    let invalidOrMissingClassCount = 0;
    let inconsistentTermIdCount = 0;
    let missingAuditAttributionCount = 0;

    // Group active non-daily records by (studentId, termId, feeSlug) to inspect potential duplicates
    const groups = new Map<string, Array<{ id: string; data: any }>>();

    for (const { id, data } of rows) {
      const cid = typeof data.classId === 'string' ? data.classId.trim() : '';
      if (cid.toLowerCase() === 'all') {
        classIdAllCount++;
      } else if (!cid || INVALID_CLASS_VALUES.has(cid.toLowerCase()) || (validClasses.size > 0 && !validClasses.has(cid))) {
        invalidOrMissingClassCount++;
      }

      const derivedTermId = makeTermStamp(data.academicYear, data.term)?.termId || '';
      if (!data.termId || (derivedTermId && data.termId !== derivedTermId)) {
        inconsistentTermIdCount++;
      }

      if (!data.createdBy && !data.batchId && !data.recordedById) {
        missingAuditAttributionCount++;
      }

      const status = String(data.status || '').trim().toLowerCase();
      if (data.isArchived === true || IGNORED_STATUSES.has(status)) continue;

      const feeSlug = normalizeFeeSlug(data.type || '');
      if (DAILY_TYPES.has(feeSlug)) continue; // Daily levies recur legitimately per date

      const termKey = data.termId || derivedTermId || 'NO_TERM';
      const gKey = `${data.studentId || 'NO_STU'}__${termKey}__${feeSlug}`;
      if (!groups.has(gKey)) groups.set(gKey, []);
      groups.get(gKey)!.push({ id, data });
    }

    let potentialDuplicateGroups = 0;
    let potentialDuplicateExtraRecords = 0;
    let legitimateRecurringOrInstalmentGroups = 0;

    for (const items of groups.values()) {
      if (items.length <= 1) continue;
      // Distinguish legitimate instalments/adjustments (distinct occurrenceKey or distinct description/amount)
      // from likely accidental duplicates (same amount AND same/empty occurrenceKey & description).
      const fingerprints = new Map<string, number>();
      for (const item of items) {
        const desc = String(item.data.description || '').trim().toLowerCase();
        const occ = String(item.data.occurrenceKey || '').trim().toLowerCase();
        const amt = Number(item.data.billedAmount || 0).toFixed(2);
        const fp = `${occ}|${amt}|${desc}`;
        fingerprints.set(fp, (fingerprints.get(fp) || 0) + 1);
      }
      const hasAccidentalDup = Array.from(fingerprints.values()).some(c => c > 1);
      if (hasAccidentalDup) {
        potentialDuplicateGroups++;
        for (const c of fingerprints.values()) {
          if (c > 1) potentialDuplicateExtraRecords += c - 1;
        }
      } else {
        legitimateRecurringOrInstalmentGroups++;
      }
    }

    summaries.push({
      schoolId: sid,
      totalRecords: rows.length,
      classIdAllCount,
      invalidOrMissingClassCount,
      inconsistentTermIdCount,
      missingAuditAttributionCount,
      potentialDuplicateGroups,
      potentialDuplicateExtraRecords,
      legitimateRecurringOrInstalmentGroups,
    });
  }

  console.log(JSON.stringify({ readOnly: true, schoolsChecked: summaries.length, summaries }, null, 2));
}

run().catch(e => {
  console.error('Diagnostic failed:', e);
  process.exit(1);
});
