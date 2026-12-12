/**
 * Shared Authoritative Server-Side Billing Post, Resume, Reversal & Reconciliation Engine
 * (Workstream B — Stage B3).
 *
 * Used by BOTH single-student billing and bulk student billing so identical financial
 * integrity rules apply across every posting pathway:
 *  - Authoritative server-side recomputation (never trusts client amounts/classId/studentName)
 *  - Tamper-resistant `previewHash` + 15-min expiry enforcement for bulk posting
 *  - Transactional uniqueness via `billingLocks/{schoolId}__{billingKey}` + legacy random-ID check
 *  - Write-budget-aware chunked ACID transactions (<= 200 charges = <= 401 writes <= 500 Firestore limit)
 *  - Durable `billingBatches/{batchId}` tracking with safe interruption resume & idempotent retry
 *  - Director/Admin-only controlled batch reversal preserving paid/partially-paid/archived records
 *  - Authoritative server-side `dashboard_summaries/{schoolId}` reconciliation (zero client flags)
 */
import crypto from 'crypto';
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { makeTermStamp } from './term';
import {
  buildBillingKey,
  deterministicBillDocId,
  planWriteChunks,
  SAFE_CHARGES_PER_BATCH,
  type ExistingBillLite,
  type FeeScheduleEntry,
  type StudentConcession,
} from './billing-engine';
import {
  computeAuthoritativeBulkPreview,
  verifyPreviewToken,
  type BulkPreviewRequest,
  type BulkPreviewResult,
  type PreviewChargeLine,
} from './bulk-billing-preview';

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * Authoritative Server-Side Release Control for Bulk Financial Posting & Batch Reversal.
 *
 * Defaults to DISABLED (fail-closed) so the owner can safely inspect the new interface,
 * configure fee schedules, and run read-only authoritative billing previews without
 * creating actual bulk financial obligations until final acceptance and explicit owner
 * activation (`GAM_EDU_ENABLE_BULK_BILLING_POST=true`).
 */
export function isBulkBillingPostingEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return String(env.GAM_EDU_ENABLE_BULK_BILLING_POST || '').trim().toLowerCase() === 'true';
}

/**
 * Strict server-side scope validator for Single Student Billing (`mode: 'single'`).
 * Prevents bypassing the bulk billing release gate via `mode: 'single'` with multi-student,
 * class, school, or batch-resume payloads (AUD-FIN-32).
 */
export function validateSingleModeScope(input: Pick<PostBillingInput, 'mode' | 'request' | 'resumeBatchId'>): void {
  const mkErr = (msg: string) => {
    const err: any = new Error(msg);
    err.statusCode = 400;
    return err;
  };
  if (input.resumeBatchId && String(input.resumeBatchId).trim().length > 0) {
    throw mkErr('Single-student billing cannot resume a batch. Batch resume is only permitted in bulk mode.');
  }
  const req = input.request;
  if (!req || req.targetScope !== 'selected') {
    throw mkErr(
      `Single-student billing requires targetScope "selected" (received "${String(req?.targetScope || 'none')}").`,
    );
  }
  const rawIds = Array.isArray(req.studentIds)
    ? req.studentIds.map(id => String(id || '').trim()).filter(Boolean)
    : [];
  const uniqueIds = Array.from(new Set(rawIds));
  if (rawIds.length !== 1 || uniqueIds.length !== 1) {
    throw mkErr(
      `Single-student billing must target exactly one student (received ${rawIds.length} student ID(s)).`,
    );
  }
  if (Array.isArray(req.classIds) && req.classIds.length > 0) {
    throw mkErr('Single-student billing cannot specify classIds.');
  }
}

function stripUndefined<T>(val: T): T {
  if (Array.isArray(val)) {
    return val.map(v => stripUndefined(v)) as unknown as T;
  }
  if (val && typeof val === 'object') {
    const proto = Object.getPrototypeOf(val);
    if (proto === Object.prototype || proto === null) {
      const out: Record<string, any> = {};
      for (const [k, v] of Object.entries(val as Record<string, any>)) {
        if (v !== undefined) out[k] = stripUndefined(v);
      }
      return out as T;
    }
  }
  return val;
}

export interface BillingCaller {
  uid: string;
  name: string;
  role: string;
  isApprover: boolean;
}

export interface PostBillingInput {
  mode: 'bulk' | 'single';
  request: BulkPreviewRequest;
  /** Required for mode === 'bulk' to verify the operator confirmed the exact server preview. */
  previewHash?: string;
  /** Server-signed HMAC token from `/api/finance/billing/preview` enforcing authoritative 15-min TTL. */
  previewToken?: string;
  /** Optional ISO timestamp fallback (deprecated in favour of previewToken). */
  previewExpiresAt?: string;
  /** Optional: resume an interrupted batch (status 'running' | 'partial') safely. */
  resumeBatchId?: string;
  /** Optional: cap charges per chunk (default SAFE_CHARGES_PER_BATCH = 200, max 200). */
  chunkSize?: number;
  /** Optional: for testing interruption recovery, stop after committing N chunks. */
  stopAfterChunks?: number;
  /** Optional: opening balance flag for single-student legacy arrears entry. */
  isOpeningBalance?: boolean;
}

export interface PostBillingResult {
  batchId: string;
  status: 'completed' | 'partial' | 'noop';
  mode: 'bulk' | 'single';
  schoolId: string;
  termId: string;
  previewHash: string;
  proposedCount: number;
  proposedTotal: number;
  postedCount: number;
  postedTotal: number;
  skippedCount: number;
  duplicateConflicts: number;
  totalChunks: number;
  completedChunks: number;
  reconciliation: {
    expectedTotal: number;
    actualPostedTotal: number;
    delta: number;
    schoolTotalBilled: number;
    schoolTotalCollected: number;
    schoolTotalOutstanding: number;
  };
  createdRecordIds: string[];
}

export interface ReverseBatchInput {
  schoolId: string;
  batchId: string;
  reason: string;
  dryRun?: boolean;
  confirmPartialReversal?: boolean;
}

export interface ReverseBatchResult {
  dryRun: boolean;
  batchId: string;
  schoolId: string;
  status: 'preview' | 'reversed' | 'partially_reversed' | 'requires_partial_confirmation' | 'nothing_to_reverse';
  reversibleCount: number;
  reversibleAmount: number;
  protectedPaidCount: number;
  protectedPaidAmount: number;
  protectedArchivedCount: number;
  alreadyReversedCount: number;
  reversedCount: number;
  reversedAmount: number;
  reconciliation?: {
    schoolTotalBilled: number;
    schoolTotalCollected: number;
    schoolTotalOutstanding: number;
  };
}

export function billingLockDocId(schoolId: string, billingKey: string): string {
  const safeSchool = String(schoolId || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
  const safeKey = String(billingKey || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 96);
  const hash = crypto.createHash('sha256').update(`${schoolId}::${billingKey}`, 'utf8').digest('hex').slice(0, 24);
  return `lock_${safeSchool}_${safeKey}_${hash}`;
}

/**
 * Load all school-scoped collections needed for authoritative preview/posting in 6 bounded queries.
 */
export async function loadSchoolBillingContext(db: Firestore, schoolId: string) {
  const [studentsSnap, classesSnap, schedulesSnap, existingSnap, arrangementsSnap, settingsSnap] = await Promise.all([
    db.collection('students').where('schoolId', '==', schoolId).get(),
    db.collection('classes').where('schoolId', '==', schoolId).get(),
    db.collection('schoolSettings').doc(schoolId).collection('feeSchedules').get(),
    db.collection('financialRecords').where('schoolId', '==', schoolId).get(),
    db.collection('serviceArrangements').where('schoolId', '==', schoolId).where('status', '==', 'Approved').get(),
    db.collection('schoolSettings').doc(schoolId).get(),
  ]);

  const settingsData = (settingsSnap.exists ? settingsSnap.data() : {}) as any;
  const closedTermIds = new Set<string>([
    ...(Array.isArray(settingsData?.rolledOverTermIds) ? settingsData.rolledOverTermIds : []),
    ...(Array.isArray(settingsData?.closedTermIds) ? settingsData.closedTermIds : []),
  ].filter(Boolean).map(String));

  const students = studentsSnap.docs.map(d => ({ id: d.id, uid: d.id, ...(d.data() as any) }));
  const classes = classesSnap.docs.map(d => ({
    id: d.id,
    name: String((d.data() as any)?.name || d.id),
    section: (d.data() as any)?.section,
  }));
  const schedules: FeeScheduleEntry[] = schedulesSnap.docs.map(d => ({
    id: d.id,
    ...(d.data() as any),
  }));
  const existingRecords: ExistingBillLite[] = existingSnap.docs.map(d => ({
    id: d.id,
    ...(d.data() as any),
  }));

  const concessionsByStudent = new Map<string, StudentConcession[]>();
  for (const d of arrangementsSnap.docs) {
    const r: any = d.data();
    const sid = String(r.studentId || r.studentUid || '').trim();
    if (!sid) continue;
    const feeType =
      r.feeType || (r.service === 'canteen' ? 'Canteen Fee' : r.service === 'transport' ? 'Transport Fee' : '*');
    let kind: StudentConcession['kind'] | null = null;
    let value: number | undefined;
    if (r.kind === 'exempt' || r.exempt === true || r.type === 'Exemption') {
      kind = 'exempt';
    } else if (typeof r.discountPercent === 'number' && r.discountPercent > 0) {
      kind = 'percent_discount';
      value = r.discountPercent;
    } else if (typeof r.fixedDiscount === 'number' && r.fixedDiscount > 0) {
      kind = 'fixed_discount';
      value = r.fixedDiscount;
    } else if (typeof r.customAmount === 'number' && r.customAmount >= 0 && r.feeType) {
      kind = 'custom_amount';
      value = r.customAmount;
    }
    if (!kind) continue;
    const list = concessionsByStudent.get(sid) || [];
    list.push({ id: d.id, status: 'Approved', feeType, kind, value });
    concessionsByStudent.set(sid, list);
  }

  const documentReads =
    studentsSnap.size + classesSnap.size + schedulesSnap.size + existingSnap.size + arrangementsSnap.size + (settingsSnap.exists ? 1 : 0);

  return {
    students,
    classes,
    schedules,
    existingRecords,
    concessionsByStudent,
    closedTermIds,
    firestoreQueries: 6,
    documentReads,
  };
}

const IGNORED_RECONCILE_STATUSES = new Set([
  'pending reversal',
  'reversed',
  'void',
  'voided',
  'cancelled',
  'canceled',
]);

/**
 * Authoritative server-side financial reconciliation for `dashboard_summaries/{schoolId}` (BILL-42).
 * Computes exact totals directly from active, non-archived, non-reversed `financialRecords`
 * with zero client-controllable flags.
 */
export async function reconcileSchoolDashboardSummary(
  db: Firestore,
  schoolId: string,
  batchId: string,
): Promise<{
  schoolTotalBilled: number;
  schoolTotalCollected: number;
  schoolTotalOutstanding: number;
}> {
  const snap = await db.collection('financialRecords').where('schoolId', '==', schoolId).get();
  let totalBilled = 0;
  let totalCollected = 0;
  let totalOutstanding = 0;

  for (const docSnap of snap.docs) {
    const d = docSnap.data() as any;
    if (d.isArchived === true || d.voided === true) continue;
    const status = String(d.status || '').trim().toLowerCase();
    if (IGNORED_RECONCILE_STATUSES.has(status)) continue;
    const billed = Number(d.billedAmount || 0);
    const waiver = Number(d.waiverAmount || 0);
    const paid = Number(d.amountPaid || 0);
    const balance = r2(billed - waiver - paid);
    const isOpening =
      d.isOpeningBalance === true ||
      d.isCarryForward === true ||
      /^(arrears b\/f|opening balance)$/i.test(String(d.type || '').trim());
    // AUD-FIN-34: Opening balances count in outstanding receivables, not new billed fee income.
    if (!isOpening) {
      totalBilled = r2(totalBilled + Math.max(0, billed - waiver));
    }
    totalCollected = r2(totalCollected + Math.max(0, paid));
    if (balance > 0.01) {
      totalOutstanding = r2(totalOutstanding + balance);
    }
  }

  await db.collection('dashboard_summaries').doc(schoolId).set(
    {
      schoolId,
      lastBillingBatchId: batchId,
      lastBillingReconciledAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );

  return {
    schoolTotalBilled: totalBilled,
    schoolTotalCollected: totalCollected,
    schoolTotalOutstanding: totalOutstanding,
  };
}

/**
 * Shared authoritative posting function for BOTH single-student billing and bulk student billing.
 */
export async function executeAuthoritativeBillingPost(
  db: Firestore,
  caller: BillingCaller,
  input: PostBillingInput,
): Promise<PostBillingResult> {
  const schoolId = String(input.request.schoolId || '').trim();
  if (!schoolId) throw new Error('Missing schoolId.');

  if (input.mode === 'single') {
    validateSingleModeScope(input);
  }

  const stamp = makeTermStamp(input.request.academicYear, input.request.term);
  if (!stamp) throw new Error('Invalid academicYear or term.');

  const safeChunkSize = Math.max(1, Math.min(SAFE_CHARGES_PER_BATCH, Number(input.chunkSize || SAFE_CHARGES_PER_BATCH)));

  let batchId = input.resumeBatchId ? String(input.resumeBatchId).trim() : '';
  let preview: BulkPreviewResult | null = null;
  let eligibleLines: PreviewChargeLine[] = [];
  let previewHash = '';
  let dueDateStr = input.request.dueDate;
  let billingDateStr = input.request.billingDate || new Date().toISOString().slice(0, 10);
  let duplicateConflicts = 0;

  if (batchId) {
    // Resuming an interrupted batch safely from persisted batch chunks subcollection
    const existingBatchSnap = await db.collection('billingBatches').doc(batchId).get();
    if (!existingBatchSnap.exists) {
      throw new Error(`Batch "${batchId}" not found.`);
    }
    const existingBatch = existingBatchSnap.data() as any;
    if (existingBatch.schoolId !== schoolId) {
      throw new Error('Cross-school batch resume forbidden.');
    }
    if (existingBatch.status === 'reversed' || existingBatch.status === 'partially_reversed') {
      throw new Error('Cannot resume a reversed batch.');
    }
    const chunksSnap = await db.collection('billingBatches').doc(batchId).collection('chunks').get();
    const sortedChunks = chunksSnap.docs
      .map(d => d.data() as { index: number; lines: PreviewChargeLine[] })
      .sort((a, b) => a.index - b.index);
    eligibleLines = sortedChunks.flatMap(c => (Array.isArray(c.lines) ? c.lines : []));
    previewHash = String(existingBatch.previewHash || '');
    dueDateStr = String(existingBatch.dueDate || dueDateStr);
    billingDateStr = String(existingBatch.billingDate || billingDateStr);
    duplicateConflicts = Number(existingBatch.duplicateConflicts || 0);
  } else {
    // Fresh authoritative server-side computation
    const ctx = await loadSchoolBillingContext(db, schoolId);
    preview = computeAuthoritativeBulkPreview({
      request: input.request,
      caller: { uid: caller.uid, isApprover: caller.isApprover },
      students: ctx.students,
      classes: ctx.classes,
      schedules: ctx.schedules,
      existingRecords: ctx.existingRecords,
      concessionsByStudent: ctx.concessionsByStudent,
      closedTermIds: ctx.closedTermIds,
      firestoreQueries: ctx.firestoreQueries,
      documentReads: ctx.documentReads,
    });

    // Enforce strict single-student resolution (AUD-FIN-32): never allow >1 resolved student in single mode.
    if (input.mode === 'single') {
      if (preview.summary.targetedStudents > 1) {
        const err: any = new Error(
          `Single-student billing resolved to ${preview.summary.targetedStudents} students; must uniquely identify exactly one student.`,
        );
        err.statusCode = 400;
        throw err;
      }
      const uniqueStudentUids = new Set(preview.lines.map(l => l.studentUid).filter(Boolean));
      if (uniqueStudentUids.size > 1) {
        const err: any = new Error(
          'Single-student billing produced lines for multiple students and was rejected.',
        );
        err.statusCode = 400;
        throw err;
      }
    }

    // Mandatory authoritative preview confirmation & signed expiry validation for ALL fresh postings (AUD-FIN-24 / AUD-FIN-32).
    if (!input.previewHash || !input.previewToken) {
      const err: any = new Error(
        'Authoritative preview confirmation (previewHash and signed previewToken) is required before posting. Please review the refreshed preview.',
      );
      err.statusCode = 409;
      err.updatedPreview = preview;
      throw err;
    }
    const tv = verifyPreviewToken({
      token: input.previewToken,
      schoolId,
      callerUid: caller.uid,
      previewHash: input.previewHash,
    });
    if (!tv.valid) {
      const err: any = new Error(
        tv.reason === 'expired'
          ? 'Preview has expired. Please review the refreshed preview before posting.'
          : 'Preview authenticity token is invalid or does not match caller/preview. Please refresh preview.',
      );
      err.statusCode = 409;
      err.updatedPreview = preview;
      throw err;
    }
    if (input.previewHash !== preview.previewHash) {
      const err: any = new Error(
        'Preview is stale or does not match current school billing state. Please review the updated preview before posting.',
      );
      err.statusCode = 409;
      err.updatedPreview = preview;
      throw err;
    }

    eligibleLines = preview.lines.filter(l => l.status === 'eligible');
    previewHash = preview.previewHash;
    duplicateConflicts = preview.summary.duplicateConflicts;

    if (eligibleLines.length === 0) {
      const recon = await reconcileSchoolDashboardSummary(db, schoolId, 'noop');
      return {
        batchId: 'noop',
        status: 'noop',
        mode: input.mode,
        schoolId,
        termId: stamp.termId,
        previewHash,
        proposedCount: 0,
        proposedTotal: 0,
        postedCount: 0,
        postedTotal: 0,
        skippedCount: 0,
        duplicateConflicts,
        totalChunks: 0,
        completedChunks: 0,
        reconciliation: {
          expectedTotal: 0,
          actualPostedTotal: 0,
          delta: 0,
          ...recon,
        },
        createdRecordIds: [],
      };
    }

    batchId = `batch_${stamp.termId.replace(/[^A-Za-z0-9]/g, '')}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  }

  const proposedCount = eligibleLines.length;
  const proposedTotal = r2(eligibleLines.reduce((sum, l) => sum + Number(l.netAmount || 0), 0));

  // Partition using write-budget-aware chunking: 2 writes/charge (record + lock) + 2 overhead <= 500
  const chunks = planWriteChunks(eligibleLines, 2, 2, 2 * safeChunkSize + 2);
  const batchRef = db.collection('billingBatches').doc(batchId);

  if (!input.resumeBatchId) {
    await batchRef.set(
      stripUndefined({
        batchId,
        schoolId,
        mode: input.mode,
        termId: stamp.termId,
        academicYear: stamp.academicYear,
        term: stamp.term,
        billingDate: billingDateStr,
        dueDate: dueDateStr,
        status: 'running',
        previewHash,
        scheduleVersions: preview?.scheduleVersions || {},
        selectedFees: input.request.feeItems,
        filterCriteria: {
          targetScope: input.request.targetScope,
          classIds: input.request.classIds || [],
          filters: input.request.filters || {},
        },
        initiatedBy: caller.uid,
        initiatedByName: caller.name,
        initiatedByRole: caller.role,
        proposedCount,
        proposedTotal,
        postedCount: 0,
        postedTotal: 0,
        skippedCount: 0,
        duplicateConflicts,
        totalChunks: chunks.length,
        completedChunks: 0,
        chunkSize: safeChunkSize,
        reversalHistory: [],
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      }),
    );

    // Persist chunk payloads in subcollection so even 5,000+ student batches stay far below Firestore's 1 MiB doc limit
    for (let cIdx = 0; cIdx < chunks.length; cIdx++) {
      await batchRef.collection('chunks').doc(String(cIdx).padStart(4, '0')).set({
        index: cIdx,
        lines: stripUndefined(chunks[cIdx]),
      });
    }
  }

  const dueDateObj = new Date(dueDateStr);
  const dueTimestamp = Number.isNaN(dueDateObj.getTime()) ? Timestamp.now() : Timestamp.fromDate(dueDateObj);
  const isPastDue = !Number.isNaN(dueDateObj.getTime()) && dueDateObj.getTime() < Date.now() - 86_400_000;

  let postedThisRun = 0;
  let postedTotalThisRun = 0;
  let skippedThisRun = 0;
  let completedChunksThisRun = 0;
  const createdRecordIds: string[] = [];

  for (let i = 0; i < chunks.length; i++) {
    if (typeof input.stopAfterChunks === 'number' && i >= input.stopAfterChunks) {
      break;
    }

    const chunkLines = chunks[i];

    const chunkOutcome = await db.runTransaction(async tx => {
      const chunkCreatedIds: string[] = [];
      let chunkPosted = 0;
      let chunkTotal = 0;
      let chunkSkipped = 0;

      const lockRefs = chunkLines.map(line =>
        db.collection('billingLocks').doc(billingLockDocId(schoolId, line.billingKey)),
      );
      const baseRecordRefs = chunkLines.map(line =>
        db.collection('financialRecords').doc(deterministicBillDocId(schoolId, line.billingKey)),
      );
      const allSnaps = lockRefs.length > 0 ? await tx.getAll(...lockRefs, ...baseRecordRefs) : [];
      const lockSnaps = allSnaps.slice(0, lockRefs.length);
      const baseRecSnaps = allSnaps.slice(lockRefs.length);

      for (let idx = 0; idx < chunkLines.length; idx++) {
        const line = chunkLines[idx];
        const lockRef = lockRefs[idx];
        const lockSnap = lockSnaps[idx];
        const baseRecSnap = baseRecSnaps[idx];

        if (lockSnap.exists) {
          // Already posted by an earlier chunk, retry, or concurrent officer — skip idempotently
          chunkSkipped++;
          continue;
        }

        // Section 5B: Immutable rebilling history — if the deterministic doc ID already holds
        // a historical Reversed/Voided record, NEVER overwrite or erase it. Allocate a fresh
        // document ID linked via `replacesRecordId` and `replacesBatchId`.
        const baseRecordId = deterministicBillDocId(schoolId, line.billingKey);
        let recordId = baseRecordId;
        let replacesRecordId: string | null = null;
        let replacesBatchId: string | null = null;
        if (baseRecSnap && baseRecSnap.exists) {
          const prevData = baseRecSnap.data() as any;
          replacesRecordId = baseRecordId;
          replacesBatchId = prevData?.batchId || null;
          recordId = `${baseRecordId.slice(0, 140)}_r_${crypto.randomBytes(4).toString('hex')}`;
        }
        const recordRef = db.collection('financialRecords').doc(recordId);

        tx.create(lockRef, {
          schoolId,
          billingKey: line.billingKey,
          batchId,
          recordId,
          replacesRecordId,
          studentUid: line.studentUid,
          termId: stamp.termId,
          feeType: line.feeType,
          occurrenceKey: line.occurrenceKey,
          status: 'active',
          createdBy: caller.uid,
          createdAt: FieldValue.serverTimestamp(),
        });

        tx.create(recordRef, {
          schoolId,
          studentId: line.studentUid,
          studentName: line.studentName,
          classId: line.classId,
          className: line.className,
          type: line.feeType,
          description: line.label || line.feeType,
          billedAmount: r2(line.netAmount),
          grossAmount: r2(line.grossAmount),
          discountAmount: r2(line.discountAmount),
          waiverAmount: 0,
          amountPaid: 0,
          status: isPastDue ? 'Overdue' : 'Unpaid',
          academicYear: stamp.academicYear,
          term: stamp.term,
          termId: stamp.termId,
          billingDate: billingDateStr,
          dueDate: dueTimestamp,
          billingKey: line.billingKey,
          occurrenceKey: line.occurrenceKey,
          batchId,
          replacesRecordId,
          replacesBatchId,
          scheduleId: line.scheduleId || null,
          scheduleVersion: line.scheduleVersion || null,
          pricingSource: line.pricingSource || null,
          pricingBasis: line.pricingBasis || null,
          isOverride: Boolean(line.isOverride),
          overrideReason: line.overrideReason || null,
          // AUD-FIN-33: Derive opening-balance flags strictly from validated opening-balance lines (never from request-level flag).
          isOpeningBalance: Boolean(
            line.occurrenceKey === 'opening_balance' && line.feeType === 'Arrears B/F' && !line.scheduleId,
          ),
          isCarryForward: Boolean(
            line.occurrenceKey === 'opening_balance' && line.feeType === 'Arrears B/F' && !line.scheduleId,
          ),
          createdBy: caller.uid,
          createdByName: caller.name,
          createdAt: FieldValue.serverTimestamp(),
        });

        chunkPosted++;
        chunkTotal = r2(chunkTotal + line.netAmount);
        chunkCreatedIds.push(recordId);
      }

      tx.set(
        batchRef,
        {
          postedCount: FieldValue.increment(chunkPosted),
          postedTotal: FieldValue.increment(chunkTotal),
          skippedCount: FieldValue.increment(chunkSkipped),
          completedChunks: i + 1,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );

      return { chunkPosted, chunkTotal, chunkSkipped, chunkCreatedIds };
    });

    postedThisRun += chunkOutcome.chunkPosted;
    postedTotalThisRun = r2(postedTotalThisRun + chunkOutcome.chunkTotal);
    skippedThisRun += chunkOutcome.chunkSkipped;
    completedChunksThisRun = i + 1;
    createdRecordIds.push(...chunkOutcome.chunkCreatedIds);
  }

  const finalBatchSnap = await batchRef.get();
  const finalBatch = finalBatchSnap.data() as any;
  const totalPostedCount = Number(finalBatch?.postedCount || postedThisRun);
  const totalPostedAmount = r2(Number(finalBatch?.postedTotal || postedTotalThisRun));
  const totalSkippedCount = Number(finalBatch?.skippedCount || skippedThisRun);
  const finishedAllChunks = completedChunksThisRun >= chunks.length;

  // Authoritative server-side reconciliation (Section 5F: never mark completed if unresolved discrepancy)
  const recon = await reconcileSchoolDashboardSummary(db, schoolId, batchId);
  const accountedCount = totalPostedCount + totalSkippedCount;
  const unresolvedCount = Math.max(0, proposedCount - accountedCount);
  const expectedFinalTotal = finishedAllChunks && totalSkippedCount === 0 ? proposedTotal : totalPostedAmount;
  const delta = r2(totalPostedAmount - expectedFinalTotal);
  const finalStatus: 'completed' | 'partial' =
    finishedAllChunks && unresolvedCount === 0 && delta === 0 ? 'completed' : 'partial';

  await batchRef.set(
    {
      status: finalStatus,
      postedTotal: totalPostedAmount,
      reconciliation: {
        expectedTotal: expectedFinalTotal,
        actualPostedTotal: totalPostedAmount,
        delta,
        reconciledAt: FieldValue.serverTimestamp(),
      },
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );

  await db.collection('auditLogs').add({
    schoolId,
    userId: caller.uid,
    userName: caller.name,
    userRole: caller.role,
    batchId,
    action: input.mode === 'single' ? 'SINGLE_BILL_POSTED' : 'BULK_BILLING_BATCH_POSTED',
    details: `${input.mode === 'single' ? 'Single' : 'Bulk'} billing batch ${batchId} (${finalStatus}): posted ${postedThisRun} records (total ${totalPostedCount}/${proposedCount}), skipped ${skippedThisRun}, amount GH₵${totalPostedAmount.toFixed(2)}, delta GH₵${delta.toFixed(2)}.`,
    createdAt: FieldValue.serverTimestamp(),
  });

  return {
    batchId,
    status: finalStatus,
    mode: input.mode,
    schoolId,
    termId: stamp.termId,
    previewHash,
    proposedCount,
    proposedTotal,
    postedCount: totalPostedCount,
    postedTotal: totalPostedAmount,
    skippedCount: totalSkippedCount,
    duplicateConflicts,
    totalChunks: chunks.length,
    completedChunks: completedChunksThisRun,
    reconciliation: {
      expectedTotal: expectedFinalTotal,
      actualPostedTotal: totalPostedAmount,
      delta,
      ...recon,
    },
    createdRecordIds,
  };
}

/**
 * Director / Administrator-only Controlled Batch Reversal (BILL-40).
 * Preserves paid, partially paid, and archived (closed-term) records.
 * Releases `billingLocks` for reversed unpaid records so corrected billing can proceed cleanly.
 */
export async function executeControlledBatchReversal(
  db: Firestore,
  caller: BillingCaller,
  input: ReverseBatchInput,
): Promise<ReverseBatchResult> {
  if (!caller.isApprover) {
    const err: any = new Error('Only a Director or school Administrator may reverse a billing batch.');
    err.statusCode = 403;
    throw err;
  }
  const reason = String(input.reason || '').trim();
  if (!reason) {
    const err: any = new Error('A mandatory reason is required to reverse a billing batch.');
    err.statusCode = 400;
    throw err;
  }

  const batchRef = db.collection('billingBatches').doc(input.batchId);
  const batchSnap = await batchRef.get();
  if (!batchSnap.exists) {
    const err: any = new Error(`Billing batch "${input.batchId}" not found.`);
    err.statusCode = 404;
    throw err;
  }
  const batchData = batchSnap.data() as any;
  if (batchData.schoolId !== input.schoolId) {
    const err: any = new Error('Cross-school batch reversal forbidden.');
    err.statusCode = 403;
    throw err;
  }

  const recordsSnap = await db
    .collection('financialRecords')
    .where('schoolId', '==', input.schoolId)
    .where('batchId', '==', input.batchId)
    .get();

  const reversible: Array<{ id: string; billingKey?: string; billedAmount: number }> = [];
  let protectedPaidCount = 0;
  let protectedPaidAmount = 0;
  let protectedArchivedCount = 0;
  let alreadyReversedCount = 0;

  for (const d of recordsSnap.docs) {
    const rec = d.data() as any;
    const statusLower = String(rec.status || '').trim().toLowerCase();
    const amountPaid = Number(rec.amountPaid || 0);
    const billedAmount = r2(Number(rec.billedAmount || 0));

    if (statusLower === 'reversed') {
      alreadyReversedCount++;
      continue;
    }
    if (rec.isArchived === true) {
      protectedArchivedCount++;
      continue;
    }
    if (amountPaid > 0 || statusLower === 'paid' || statusLower === 'partially paid') {
      protectedPaidCount++;
      protectedPaidAmount = r2(protectedPaidAmount + billedAmount);
      continue;
    }
    reversible.push({ id: d.id, billingKey: rec.billingKey, billedAmount });
  }

  const reversibleAmount = r2(reversible.reduce((s, r) => s + r.billedAmount, 0));

  if (reversible.length === 0) {
    return {
      dryRun: Boolean(input.dryRun),
      batchId: input.batchId,
      schoolId: input.schoolId,
      status: 'nothing_to_reverse',
      reversibleCount: 0,
      reversibleAmount: 0,
      protectedPaidCount,
      protectedPaidAmount,
      protectedArchivedCount,
      alreadyReversedCount,
      reversedCount: 0,
      reversedAmount: 0,
    };
  }

  if (input.dryRun) {
    return {
      dryRun: true,
      batchId: input.batchId,
      schoolId: input.schoolId,
      status: 'preview',
      reversibleCount: reversible.length,
      reversibleAmount,
      protectedPaidCount,
      protectedPaidAmount,
      protectedArchivedCount,
      alreadyReversedCount,
      reversedCount: 0,
      reversedAmount: 0,
    };
  }

  const hasProtected = protectedPaidCount > 0 || protectedArchivedCount > 0;
  if (hasProtected && !input.confirmPartialReversal) {
    return {
      dryRun: false,
      batchId: input.batchId,
      schoolId: input.schoolId,
      status: 'requires_partial_confirmation',
      reversibleCount: reversible.length,
      reversibleAmount,
      protectedPaidCount,
      protectedPaidAmount,
      protectedArchivedCount,
      alreadyReversedCount,
      reversedCount: 0,
      reversedAmount: 0,
    };
  }

  // Execute reversal in safe write-budget chunks (2 writes/item: update record + delete lock)
  const chunks = planWriteChunks(reversible, 2, 2, 402);
  let reversedCount = 0;
  let reversedAmount = 0;

  for (const chunk of chunks) {
    const wb = db.batch();
    for (const item of chunk) {
      const recRef = db.collection('financialRecords').doc(item.id);
      wb.set(
        recRef,
        {
          status: 'Reversed',
          reversedAt: FieldValue.serverTimestamp(),
          reversedBy: caller.uid,
          reversedByName: caller.name,
          reversalReason: reason,
        },
        { merge: true },
      );
      if (item.billingKey) {
        const lockRef = db.collection('billingLocks').doc(billingLockDocId(input.schoolId, item.billingKey));
        wb.delete(lockRef);
      }
      reversedCount++;
      reversedAmount = r2(reversedAmount + item.billedAmount);
    }
    await wb.commit();
  }

  const newBatchStatus: 'reversed' | 'partially_reversed' = hasProtected ? 'partially_reversed' : 'reversed';

  await batchRef.set(
    {
      status: newBatchStatus,
      reversalHistory: FieldValue.arrayUnion({
        reversedBy: caller.uid,
        reversedByName: caller.name,
        reason,
        reversedCount,
        reversedAmount,
        protectedPaidCount,
        protectedArchivedCount,
        reversedAt: new Date().toISOString(),
      }),
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );

  const recon = await reconcileSchoolDashboardSummary(db, input.schoolId, input.batchId);

  await db.collection('auditLogs').add({
    schoolId: input.schoolId,
    userId: caller.uid,
    userName: caller.name,
    userRole: caller.role,
    batchId: input.batchId,
    action: 'BULK_BILLING_BATCH_REVERSED',
    details: `Batch ${input.batchId} (${newBatchStatus}): reversed ${reversedCount} unpaid records (GH₵${reversedAmount.toFixed(2)}), preserved ${protectedPaidCount} paid and ${protectedArchivedCount} archived records. Reason: ${reason}`,
    createdAt: FieldValue.serverTimestamp(),
  });

  return {
    dryRun: false,
    batchId: input.batchId,
    schoolId: input.schoolId,
    status: newBatchStatus,
    reversibleCount: reversible.length,
    reversibleAmount,
    protectedPaidCount,
    protectedPaidAmount,
    protectedArchivedCount,
    alreadyReversedCount,
    reversedCount,
    reversedAmount,
    reconciliation: recon,
  };
}
