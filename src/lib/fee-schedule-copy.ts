/**
 * Copy Fee Schedules to Another Term — Authoritative Server Engine (Workstream B — UAT-04).
 *
 * Financial & audit integrity guarantees:
 *  - Copies ONLY Approved schedules from the source period to a distinct, open destination period.
 *  - Preserves feeType, label, defaultAmount, validated classAmounts, sectionAmounts, categoryAmounts,
 *    compulsory flag, and allowedOccurrences; strips invalid/deleted class IDs and reports them.
 *  - Detects existing destination schedules (Approved or Draft) and NEVER overwrites, deactivates,
 *    or supersedes them.
 *  - Copies as Draft by default; Copy & Approve requires Director/Admin authority + explicit confirmation.
 *  - Concurrency-safe & idempotent via Firestore transaction + deterministic copy document ID
 *    (`copy_${targetTermId}_${feeSlug}`) so repeated/concurrent requests never create duplicate schedules.
 *  - Creates ZERO student bills, concessions, payments, or balance changes.
 */
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { makeTermStamp } from './term';
import { normalizeFeeSlug } from './billing-engine';

export interface CopyCaller {
  uid: string;
  name: string;
  role: string;
  isApprover: boolean;
}

export interface CopyFeeSchedulesInput {
  schoolId: string;
  sourceAcademicYear: string;
  sourceTerm: string;
  targetAcademicYear: string;
  targetTerm: string;
  targetEffectiveDate?: string;
  /** Optional explicit subset of source Approved schedule IDs; if omitted, considers all Approved source schedules. */
  scheduleIds?: string[];
  /** Copy & Approve (Director/Admin only + requires confirmApprove: true). Defaults to Draft. */
  approveImmediately?: boolean;
  confirmApprove?: boolean;
}

export interface CopyPreviewItem {
  sourceScheduleId: string;
  sourceVersion: number;
  feeType: string;
  feeSlug: string;
  label: string;
  defaultAmount: number;
  validClassRateCount: number;
  droppedClassIds: string[];
  requiresReview: boolean;
  reviewWarning?: string;
  categoryRateCount: number;
  status: 'copyable' | 'conflict';
  conflictReason?: string;
  existingDestinationId?: string;
}

export interface CopyPreviewResult {
  schoolId: string;
  sourceTermId: string;
  targetTermId: string;
  targetEffectiveDate: string;
  copyableCount: number;
  conflictCount: number;
  requiresReviewCount: number;
  items: CopyPreviewItem[];
}

export interface CopyExecuteResult {
  schoolId: string;
  sourceTermId: string;
  targetTermId: string;
  status: 'Draft' | 'Approved';
  copiedCount: number;
  skippedConflictCount: number;
  createdScheduleIds: string[];
  droppedClassIdsByFee: Record<string, string[]>;
}

const normTerm = (t: string) => String(t || '').replace(/__/g, '_');

export async function previewCopyFeeSchedules(
  db: Firestore,
  input: CopyFeeSchedulesInput,
): Promise<CopyPreviewResult> {
  const schoolId = String(input.schoolId || '').trim();
  if (!schoolId) throw new Error('schoolId is required.');

  const srcStamp = makeTermStamp(input.sourceAcademicYear, input.sourceTerm);
  const dstStamp = makeTermStamp(input.targetAcademicYear, input.targetTerm);
  if (!srcStamp || !dstStamp) {
    throw new Error('Valid source and destination academic year and term are required.');
  }
  if (normTerm(srcStamp.termId) === normTerm(dstStamp.termId)) {
    throw new Error('Destination academic period must be different from the source period.');
  }

  const col = db.collection('schoolSettings').doc(schoolId).collection('feeSchedules');
  const [settingsSnap, schoolSnap, classesSnap, allSchedulesSnap] = await Promise.all([
    db.collection('schoolSettings').doc(schoolId).get(),
    db.collection('schools').doc(schoolId).get(),
    db.collection('classes').where('schoolId', '==', schoolId).get(),
    col.get(),
  ]);

  const settings = {
    ...(schoolSnap.exists ? (schoolSnap.data() as any) : {}),
    ...(settingsSnap.exists ? (settingsSnap.data() as any) : {}),
  };
  const closedSet = new Set<string>(
    [
      ...(Array.isArray(settings?.rolledOverTermIds) ? settings.rolledOverTermIds : []),
      ...(Array.isArray(settings?.closedTermIds) ? settings.closedTermIds : []),
    ].map(x => normTerm(String(x))),
  );
  if (closedSet.has(normTerm(dstStamp.termId))) {
    throw new Error(`Destination period "${dstStamp.term} ${dstStamp.academicYear}" is closed and cannot receive copied schedules.`);
  }

  const validClassIds = new Set(classesSnap.docs.map(d => d.id));
  const selectedIds = Array.isArray(input.scheduleIds) && input.scheduleIds.length > 0 ? new Set(input.scheduleIds) : null;

  const allDocs = allSchedulesSnap.docs.map(d => ({ id: d.id, ...(d.data() as any) }));
  const sourceApproved = allDocs.filter(s => {
    if (s.schoolId !== schoolId || s.status !== 'Approved') return false;
    const sStamp = s.termId ? String(s.termId) : makeTermStamp(s.academicYear, s.term)?.termId || '';
    if (normTerm(sStamp) !== normTerm(srcStamp.termId)) return false;
    if (selectedIds && !selectedIds.has(s.id)) return false;
    return true;
  });

  const destActiveBySlug = new Map<string, any>();
  for (const s of allDocs) {
    if (s.schoolId !== schoolId) continue;
    if (s.status !== 'Approved' && s.status !== 'Draft') continue;
    const sStamp = s.termId ? String(s.termId) : makeTermStamp(s.academicYear, s.term)?.termId || '';
    if (normTerm(sStamp) !== normTerm(dstStamp.termId)) continue;
    const slug = s.feeSlug || normalizeFeeSlug(s.feeType);
    destActiveBySlug.set(slug, s);
  }

  // UAT-04 §6: Default destination effectiveDate from School Profile nextTermDate (or termStartDate), not "today"
  const profileDate = String(settings?.nextTermDate || settings?.reopeningDate || settings?.termStartDate || '').trim();
  const defaultEffectiveDate = /^\d{4}-\d{2}-\d{2}/.test(profileDate)
    ? profileDate.slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  const targetEffectiveDate = String(input.targetEffectiveDate || defaultEffectiveDate).slice(0, 10);
  const items: CopyPreviewItem[] = [];
  let copyableCount = 0;
  let conflictCount = 0;

  for (const src of sourceApproved) {
    const slug = src.feeSlug || normalizeFeeSlug(src.feeType);
    const rawClassMap = (src.classAmounts && typeof src.classAmounts === 'object') ? src.classAmounts : {};
    const validClassRates = Object.keys(rawClassMap).filter(cid => validClassIds.has(cid));
    const droppedClassIds = Object.keys(rawClassMap).filter(cid => !validClassIds.has(cid));
    const catCount = src.categoryAmounts && typeof src.categoryAmounts === 'object' ? Object.keys(src.categoryAmounts).length : 0;

    const existingDest = destActiveBySlug.get(slug);
    const requiresReview = droppedClassIds.length > 0;
    const reviewWarning = requiresReview
      ? `${droppedClassIds.length} deleted/unresolved class rate(s) will be dropped (${droppedClassIds.join(', ')}). Must copy as Draft and review before approval.`
      : undefined;
    if (existingDest) {
      conflictCount++;
      items.push({
        sourceScheduleId: src.id,
        sourceVersion: Number(src.version || 1),
        feeType: src.feeType,
        feeSlug: slug,
        label: src.label || src.feeType,
        defaultAmount: Number(src.defaultAmount || 0),
        validClassRateCount: validClassRates.length,
        droppedClassIds,
        requiresReview,
        reviewWarning,
        categoryRateCount: catCount,
        status: 'conflict',
        conflictReason: `Destination already has ${existingDest.status} v${existingDest.version || 1} for "${src.feeType}"`,
        existingDestinationId: existingDest.id,
      });
    } else {
      copyableCount++;
      items.push({
        sourceScheduleId: src.id,
        sourceVersion: Number(src.version || 1),
        feeType: src.feeType,
        feeSlug: slug,
        label: src.label || src.feeType,
        defaultAmount: Number(src.defaultAmount || 0),
        validClassRateCount: validClassRates.length,
        droppedClassIds,
        requiresReview,
        reviewWarning,
        categoryRateCount: catCount,
        status: 'copyable',
      });
    }
  }

  return {
    schoolId,
    sourceTermId: srcStamp.termId,
    targetTermId: dstStamp.termId,
    targetEffectiveDate,
    copyableCount,
    conflictCount,
    requiresReviewCount: items.filter(i => i.status === 'copyable' && i.requiresReview).length,
    items,
  };
}

export async function executeCopyFeeSchedules(
  db: Firestore,
  caller: CopyCaller,
  input: CopyFeeSchedulesInput,
): Promise<CopyExecuteResult> {
  const wantApprove = input.approveImmediately === true;
  if (wantApprove) {
    if (!caller.isApprover) {
      const err: any = new Error('Only a Director or school Administrator may Copy & Approve fee schedules.');
      err.statusCode = 403;
      throw err;
    }
    if (input.confirmApprove !== true) {
      const err: any = new Error('Explicit approval confirmation is required to Copy & Approve fee schedules.');
      err.statusCode = 400;
      throw err;
    }
  }

  const preview = await previewCopyFeeSchedules(db, input);
  const dstStamp = makeTermStamp(input.targetAcademicYear, input.targetTerm)!;
  const col = db.collection('schoolSettings').doc(input.schoolId).collection('feeSchedules');
  const classesSnap = await db.collection('classes').where('schoolId', '==', input.schoolId).get();
  const validClassIds = new Set(classesSnap.docs.map(d => d.id));

  const copyableItems = preview.items.filter(i => i.status === 'copyable');
  // Section 6 (UAT-04 hardening): When deleted/unresolved class IDs were dropped during copy,
  // refuse immediate Copy & Approve so finance staff must review the Draft schedule before approving.
  const itemsWithDroppedClasses = copyableItems.filter(i => i.droppedClassIds.length > 0);
  if (wantApprove && itemsWithDroppedClasses.length > 0) {
    const droppedSummary = itemsWithDroppedClasses
      .map(i => `${i.feeType}: [${i.droppedClassIds.join(', ')}]`)
      .join('; ');
    const err: any = new Error(
      `Cannot Copy & Approve immediately because deleted/unresolved class rate(s) were dropped (${droppedSummary}). Copy as Draft and review the class rates before approving.`,
    );
    err.statusCode = 400;
    throw err;
  }
  const targetStatus: 'Draft' | 'Approved' = wantApprove ? 'Approved' : 'Draft';
  const nowIso = new Date().toISOString();

  const createdScheduleIds: string[] = [];
  const droppedClassIdsByFee: Record<string, string[]> = {};
  let skippedConflictCount = preview.conflictCount;

  // Transactionally copy each non-conflicting schedule using a deterministic destination ID
  // so repeated or concurrent copy requests can NEVER create duplicate destination schedules.
  for (const item of copyableItems) {
    const destDocId = `copy_${normTerm(dstStamp.termId)}_${item.feeSlug}`.slice(0, 150);
    const destRef = col.doc(destDocId);
    const srcRef = col.doc(item.sourceScheduleId);

    const outcome = await db.runTransaction(async tx => {
      const [srcSnap, destSnap] = await tx.getAll(srcRef, destRef);
      if (!srcSnap.exists || destSnap.exists) {
        return { created: false };
      }
      const src = srcSnap.data() as any;
      if (src.schoolId !== input.schoolId || src.status !== 'Approved') {
        return { created: false };
      }

      // Filter classAmounts strictly to valid destination school classes and preserve dropped exceptions
      const validClassAmounts: Record<string, number> = {};
      const dropped: string[] = [];
      const droppedRates: Record<string, number> = {};
      if (src.classAmounts && typeof src.classAmounts === 'object') {
        for (const [cid, amt] of Object.entries(src.classAmounts)) {
          if (validClassIds.has(cid) && typeof amt === 'number' && Number.isFinite(amt) && amt >= 0) {
            validClassAmounts[cid] = amt;
          } else {
            dropped.push(cid);
            if (typeof amt === 'number' && Number.isFinite(amt)) droppedRates[cid] = amt;
          }
        }
      }
      const hasExceptions = dropped.length > 0;
      const copyExceptions = hasExceptions
        ? {
            droppedClassIds: dropped,
            droppedRates,
            sourceScheduleId: item.sourceScheduleId,
            sourceVersion: Number(src.version || 1),
          }
        : null;

      const nextLabel = String(src.label || src.feeType).replace(
        new RegExp(String(src.term || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'),
        dstStamp.term,
      );

      tx.create(destRef, {
        schoolId: input.schoolId,
        feeType: src.feeType,
        feeSlug: item.feeSlug,
        label: nextLabel || `${dstStamp.term} ${src.feeType}`,
        academicYear: dstStamp.academicYear,
        term: dstStamp.term,
        termId: dstStamp.termId,
        version: 1,
        status: hasExceptions ? 'Draft' : targetStatus,
        requiresReview: hasExceptions,
        ...(copyExceptions ? { copyExceptions } : {}),
        compulsory: src.compulsory !== false,
        ...(src.chargeFrequency ? { chargeFrequency: src.chargeFrequency } : {}),
        ...(typeof src.displayOrder === 'number' ? { displayOrder: src.displayOrder } : {}),
        ...(typeof src.defaultQuantity === 'number' && src.defaultQuantity > 0 ? { defaultQuantity: src.defaultQuantity } : {}),
        ...(src.explicitZeroAllowed === true ? { explicitZeroAllowed: true } : {}),
        effectiveDate: preview.targetEffectiveDate,
        defaultAmount: Number(src.defaultAmount || 0),
        classAmounts: validClassAmounts,
        sectionAmounts: src.sectionAmounts && typeof src.sectionAmounts === 'object' ? src.sectionAmounts : {},
        categoryAmounts: src.categoryAmounts && typeof src.categoryAmounts === 'object' ? src.categoryAmounts : {},
        ...(Array.isArray(src.allowedOccurrences) ? { allowedOccurrences: src.allowedOccurrences } : {}),
        copiedFromScheduleId: item.sourceScheduleId,
        copiedFromVersion: Number(src.version || 1),
        copiedFromTermId: preview.sourceTermId,
        copiedBy: caller.uid,
        copiedByName: caller.name,
        copiedAt: FieldValue.serverTimestamp(),
        createdBy: caller.uid,
        createdByName: caller.name,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        ...(wantApprove && !hasExceptions
          ? { approvedBy: caller.uid, approvedByName: caller.name, approvedAt: FieldValue.serverTimestamp() }
          : {}),
        approvalHistory: [
          {
            action: wantApprove && !hasExceptions ? 'Copied & Approved (New Term Approval)' : 'Copied as Draft',
            byUid: caller.uid,
            byName: caller.name,
            byRole: caller.role,
            at: nowIso,
            note: hasExceptions
              ? `Copied from ${preview.sourceTermId} schedule ${item.sourceScheduleId} (v${src.version || 1}); review required — dropped class rate(s): ${dropped.join(', ')}`
              : `Copied from ${preview.sourceTermId} schedule ${item.sourceScheduleId} (v${src.version || 1})`,
          },
        ],
      });

      return { created: true, dropped };
    });

    if (outcome.created) {
      createdScheduleIds.push(destDocId);
      if (outcome.dropped && outcome.dropped.length > 0) {
        droppedClassIdsByFee[item.feeType] = outcome.dropped;
      }
    } else {
      skippedConflictCount++;
    }
  }

  await db.collection('auditLogs').add({
    schoolId: input.schoolId,
    userId: caller.uid,
    userName: caller.name,
    userRole: caller.role,
    action: 'FEE_SCHEDULES_COPIED',
    details: `Copied ${createdScheduleIds.length} fee schedule(s) as ${targetStatus} from ${preview.sourceTermId} to ${preview.targetTermId} (skipped ${skippedConflictCount} conflict(s)). Zero student bills generated.`,
    createdAt: FieldValue.serverTimestamp(),
  });

  return {
    schoolId: input.schoolId,
    sourceTermId: preview.sourceTermId,
    targetTermId: preview.targetTermId,
    status: targetStatus,
    copiedCount: createdScheduleIds.length,
    skippedConflictCount,
    createdScheduleIds,
    droppedClassIdsByFee,
  };
}
