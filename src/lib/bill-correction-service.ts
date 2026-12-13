/**
 * Authoritative Server-Side Bill Correction Service (AUD-FIN-41).
 *
 * Replaces direct browser `updateDoc`/`runTransaction` on `financialRecords` for Edit Bill
 * so that core financial fields remain protected in `firestore.rules` (AUD-FIN-02) while
 * preserving legitimate, audited school billing corrections under the Mavis Test.
 */
import crypto from 'crypto';
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { makeTermStamp } from './term';
import {
  computeAuthoritativeBillStatus,
  hasPendingReversalRequest,
  isInactiveFinancialRecord,
  isOpeningBalanceRecord,
} from './financial-lifecycle';

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

const ALLOWED_CHANGE_KEYS = new Set(['billedAmount', 'description', 'dueDate']);
const OWNER_ROLES = new Set(['director', 'owner']);

export interface BillCorrectionCaller {
  uid: string;
  name: string;
  role: string;
  isApprover: boolean;
}

export interface BillCorrectionInput {
  schoolId: string;
  recordId: string;
  changes: {
    billedAmount?: number;
    description?: string;
    dueDate?: string;
  };
  reason: string;
  evidenceRef?: string;
  confirmCreateCredit?: boolean;
  expectedUpdatedAtMs?: number;
}

export interface BillCorrectionResult {
  correctionId: string;
  recordId: string;
  schoolId: string;
  before: {
    billedAmount: number;
    description: string;
    dueDate: string | null;
    status: string;
    balance: number;
  };
  after: {
    billedAmount: number;
    description: string;
    dueDate: string | null;
    status: string;
    balance: number;
  };
  reviewCreated: boolean;
}

function mkHttpError(statusCode: number, message: string): Error & { statusCode: number } {
  const err = new Error(message) as Error & { statusCode: number };
  err.statusCode = statusCode;
  return err;
}

function toMs(v: any): number | null {
  if (!v) return null;
  if (typeof v?.toMillis === 'function') return v.toMillis();
  if (typeof v?.seconds === 'number') return v.seconds * 1000;
  if (typeof v?._seconds === 'number') return v._seconds * 1000;
  const t = Date.parse(String(v));
  return Number.isFinite(t) ? t : null;
}

function normTermId(t: string): string {
  return String(t || '').replace(/__/g, '_').trim();
}

export async function executeAuthoritativeBillCorrection(
  db: Firestore,
  caller: BillCorrectionCaller,
  input: BillCorrectionInput,
): Promise<BillCorrectionResult> {
  const schoolId = String(input?.schoolId || '').trim();
  const recordId = String(input?.recordId || '').trim();
  const reason = String(input?.reason || '').trim();
  const evidenceRef = String(input?.evidenceRef || '').trim();

  if (!schoolId) throw mkHttpError(400, 'schoolId is required.');
  if (!recordId) throw mkHttpError(400, 'recordId is required.');
  if (reason.length < 10) {
    throw mkHttpError(400, 'A correction reason of at least 10 characters is required.');
  }
  if (reason.length > 500) {
    throw mkHttpError(400, 'Correction reason must not exceed 500 characters.');
  }
  if (!input.changes || typeof input.changes !== 'object' || Array.isArray(input.changes)) {
    throw mkHttpError(400, 'changes object is required.');
  }

  const providedKeys = Object.keys(input.changes).filter(k => (input.changes as any)[k] !== undefined);
  if (providedKeys.length === 0) {
    throw mkHttpError(400, 'At least one change (billedAmount, description, or dueDate) is required.');
  }
  const forbiddenKeys = providedKeys.filter(k => !ALLOWED_CHANGE_KEYS.has(k));
  if (forbiddenKeys.length > 0) {
    throw mkHttpError(
      400,
      `Field(s) [${forbiddenKeys.join(', ')}] cannot be modified via bill correction. Use controlled reversal and re-billing instead.`,
    );
  }

  let parsedAmount: number | undefined;
  if (input.changes.billedAmount !== undefined) {
    const n = Number(input.changes.billedAmount);
    if (!Number.isFinite(n) || n < 0 || n > 1_000_000) {
      throw mkHttpError(400, 'billedAmount must be a finite non-negative number.');
    }
    parsedAmount = r2(n);
  }

  let parsedDescription: string | undefined;
  if (input.changes.description !== undefined) {
    const d = String(input.changes.description || '').trim();
    if (!d || d.length > 300) {
      throw mkHttpError(400, 'description must be between 1 and 300 characters.');
    }
    parsedDescription = d;
  }

  let parsedDueDateMs: number | undefined;
  if (input.changes.dueDate !== undefined) {
    const ms = Date.parse(String(input.changes.dueDate));
    if (!Number.isFinite(ms)) {
      throw mkHttpError(400, 'dueDate must be a valid ISO date string.');
    }
    parsedDueDateMs = ms;
  }

  const recordRef = db.collection('financialRecords').doc(recordId);
  const settingsRef = db.collection('schoolSettings').doc(schoolId);
  const correctionId = `corr_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const nowIso = new Date().toISOString();

  return await db.runTransaction(async tx => {
    const [recSnap, settingsSnap] = await tx.getAll(recordRef, settingsRef);
    if (!recSnap.exists) {
      throw mkHttpError(404, 'Financial record not found.');
    }
    const cur = recSnap.data() as any;
    if (String(cur.schoolId || '') !== schoolId) {
      throw mkHttpError(403, 'Cross-school bill correction is forbidden.');
    }

    // Optimistic concurrency guard when caller supplies expectedUpdatedAtMs
    if (input.expectedUpdatedAtMs !== undefined) {
      const curUpdatedMs = toMs(cur.updatedAt);
      if (curUpdatedMs !== null && Math.abs(curUpdatedMs - Number(input.expectedUpdatedAtMs)) > 1000) {
        throw mkHttpError(409, 'This bill was updated by another user. Refresh and try again.');
      }
    }

    // Always-refused states
    if (isInactiveFinancialRecord(cur)) {
      throw mkHttpError(409, 'Reversed, voided, cancelled, or archived bills cannot be edited.');
    }
    if (hasPendingReversalRequest(cur)) {
      throw mkHttpError(409, 'This bill has a pending reversal request and cannot be edited until resolved.');
    }

    const settings = (settingsSnap.exists ? settingsSnap.data() : {}) as any;
    const closedSet = new Set<string>(
      [
        ...(Array.isArray(settings?.closedTermIds) ? settings.closedTermIds : []),
        ...(Array.isArray(settings?.rolledOverTermIds) ? settings.rolledOverTermIds : []),
      ].map(x => normTermId(String(x))),
    );
    const recTermId = cur.termId
      ? String(cur.termId)
      : makeTermStamp(cur.academicYear, cur.term)?.termId || '';
    if (recTermId && closedSet.has(normTermId(recTermId))) {
      throw mkHttpError(409, 'This bill belongs to a closed academic period and cannot be edited directly.');
    }

    const oldBilled = r2(Number(cur.billedAmount || 0));
    const paid = r2(Number(cur.amountPaid || 0));
    const waived = r2(Number(cur.waiverAmount || 0));
    const settled = r2(paid + waived);
    const oldBalance = r2(oldBilled - settled);

    const nextBilled = parsedAmount !== undefined ? parsedAmount : oldBilled;
    const nextDescription = parsedDescription !== undefined ? parsedDescription : String(cur.description || '');
    const oldDueMs = toMs(cur.dueDate);
    const nextDueMs = parsedDueDateMs !== undefined ? parsedDueDateMs : oldDueMs;

    const amountChanged = Math.abs(nextBilled - oldBilled) > 0.009;
    const descChanged = nextDescription !== String(cur.description || '');
    const dueChanged = parsedDueDateMs !== undefined && parsedDueDateMs !== oldDueMs;

    if (!amountChanged && !descChanged && !dueChanged) {
      throw mkHttpError(400, 'No actual changes detected on this bill.');
    }

    const isOpening = isOpeningBalanceRecord(cur);
    const isScheduled = Boolean(cur.scheduleId || cur.billingKey);
    const isFullyPaid = oldBalance <= 0.009;
    const isPartiallyPaid = !isFullyPaid && settled > 0.009;

    // Enforce AUD-FIN-41 role x bill-state decision matrix
    if (isOpening) {
      if (!caller.isApprover) {
        throw mkHttpError(403, 'Only a Director or school Administrator may edit an Opening Balance.');
      }
      if (amountChanged && !evidenceRef) {
        throw mkHttpError(400, 'An evidence reference (ledger/voucher number) is required to adjust an Opening Balance amount.');
      }
    } else if (isFullyPaid) {
      if (!caller.isApprover) {
        throw mkHttpError(403, 'Only a Director or school Administrator may edit a fully paid bill.');
      }
    } else if (isPartiallyPaid) {
      if (amountChanged && !caller.isApprover) {
        throw mkHttpError(403, 'Only a Director or school Administrator may change the amount of a partially paid bill.');
      }
    } else if (isScheduled) {
      if (amountChanged && !caller.isApprover) {
        throw mkHttpError(
          403,
          'Only a Director or school Administrator may override the amount of a schedule-generated bill.',
        );
      }
    }

    // Reducing amount below already settled total creates student credit — require explicit confirmation
    if (amountChanged && nextBilled < settled - 0.009 && input.confirmCreateCredit !== true) {
      throw mkHttpError(
        400,
        `New amount (GH₵${nextBilled.toFixed(2)}) is below the already paid/waived total (GH₵${settled.toFixed(2)}). Explicit create-credit confirmation is required.`,
      );
    }

    const nextStatus = computeAuthoritativeBillStatus({
      billedAmount: nextBilled,
      amountPaid: paid,
      waiverAmount: waived,
      dueDateMs: nextDueMs,
    });
    const nextBalance = r2(nextBilled - settled);

    const diffRecord: Record<string, { from: any; to: any }> = {};
    if (amountChanged) diffRecord.billedAmount = { from: oldBilled, to: nextBilled };
    if (descChanged) diffRecord.description = { from: cur.description || '', to: nextDescription };
    if (dueChanged) {
      diffRecord.dueDate = {
        from: oldDueMs ? new Date(oldDueMs).toISOString().slice(0, 10) : null,
        to: nextDueMs ? new Date(nextDueMs).toISOString().slice(0, 10) : null,
      };
    }

    const updatePatch: Record<string, any> = {
      billedAmount: nextBilled,
      description: nextDescription,
      status: nextStatus,
      updatedAt: FieldValue.serverTimestamp(),
      lastEditId: correctionId,
      lastEditReason: reason,
      lastEditedBy: caller.uid,
      lastEditedByName: caller.name,
      editHistory: FieldValue.arrayUnion({
        correctionId,
        before: {
          billedAmount: oldBilled,
          description: String(cur.description || ''),
          dueDate: oldDueMs ? new Date(oldDueMs).toISOString().slice(0, 10) : null,
          status: String(cur.status || ''),
        },
        after: {
          billedAmount: nextBilled,
          description: nextDescription,
          dueDate: nextDueMs ? new Date(nextDueMs).toISOString().slice(0, 10) : null,
          status: nextStatus,
        },
        changes: diffRecord,
        reason,
        evidenceRef: evidenceRef || null,
        confirmCreateCredit: Boolean(input.confirmCreateCredit),
        byUid: caller.uid,
        byName: caller.name,
        byRole: caller.role,
        reviewedByApprover: caller.isApprover,
        at: nowIso,
      }),
    };

    if (dueChanged && nextDueMs !== null) {
      updatePatch.dueDate = Timestamp.fromMillis(nextDueMs);
    }
    if (amountChanged && cur.originalBilledAmount === undefined) {
      updatePatch.originalBilledAmount = oldBilled;
    }
    if (isScheduled && amountChanged && caller.isApprover) {
      updatePatch.pricingSource = 'override';
      updatePatch.isOverride = true;
      updatePatch.overrideReason = reason;
    }

    tx.update(recordRef, updatePatch);

    // Atomic auditLogs write inside the same transaction
    const auditRef = db.collection('auditLogs').doc();
    tx.set(auditRef, {
      schoolId,
      userName: caller.name,
      userId: caller.uid,
      userRole: caller.role,
      action: 'EDIT_BILL',
      correctionId,
      recordId,
      studentId: cur.studentId || '',
      details:
        `Edited "${cur.description || cur.type || 'bill'}" for ${cur.studentName || cur.studentId || 'student'}: ` +
        Object.entries(diffRecord)
          .map(([k, v]) => `${k} ${v.from} -> ${v.to}`)
          .join('; ') +
        ` | Reason: ${reason}` +
        (evidenceRef ? ` | Ref: ${evidenceRef}` : ''),
      timestamp: FieldValue.serverTimestamp(),
    });

    // Atomic Director "Fee Changes to Review" entry for every editor except the Director/Owner themself
    // (AUD-FIN-46: mirrors OWNER_ROLES in functions/src/finance-review.ts; the trigger skips these
    // server-side writes, so Administrator/Principal corrections must be reviewed here).
    let reviewCreated = false;
    if (!OWNER_ROLES.has(String(caller.role || '').trim().toLowerCase())) {
      reviewCreated = true;
      const kind = amountChanged ? (nextBilled < oldBilled ? 'reduced' : 'increased') : 'details';
      const highRisk = kind === 'reduced' && paid > 0.009;
      const reviewRef = db.collection('financeReviews').doc();
      tx.set(reviewRef, {
        schoolId,
        recordId,
        correctionId,
        studentId: cur.studentId || '',
        studentName: cur.studentName || '',
        billType: cur.type || '',
        description: nextDescription,
        kind,
        risk: highRisk ? 'high' : 'normal',
        changes: diffRecord,
        amountPaidAtEdit: paid,
        reason,
        evidenceRef: evidenceRef || null,
        editedBy: caller.uid,
        editedByName: caller.name,
        editedByRole: caller.role,
        at: FieldValue.serverTimestamp(),
        status: 'pending',
      });
    }

    return {
      correctionId,
      recordId,
      schoolId,
      before: {
        billedAmount: oldBilled,
        description: String(cur.description || ''),
        dueDate: oldDueMs ? new Date(oldDueMs).toISOString().slice(0, 10) : null,
        status: String(cur.status || ''),
        balance: oldBalance,
      },
      after: {
        billedAmount: nextBilled,
        description: nextDescription,
        dueDate: nextDueMs ? new Date(nextDueMs).toISOString().slice(0, 10) : null,
        status: nextStatus,
        balance: nextBalance,
      },
      reviewCreated,
    };
  });
}
