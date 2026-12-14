import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { AuthError } from '@/lib/admin-guard';
import { requireFinanceStaff } from '@/lib/finance-guard';
import { makeTermStamp } from '@/lib/term';
import { normalizeFeeSlug } from '@/lib/billing-engine';
import { normalizeChargeFrequency } from '@/lib/admission-fee-config';
import { previewCopyFeeSchedules, executeCopyFeeSchedules } from '@/lib/fee-schedule-copy';

/**
 * School Fee Schedule Management API (Workstream B — Stage B2).
 *
 * Stored under `schoolSettings/{schoolId}/feeSchedules/{scheduleId}`.
 * Supports school-defined fee types, class-specific / section-specific / category-specific amounts,
 * compulsory vs optional flags, effective dates, schedule versioning, Draft -> Approved -> Inactive
 * lifecycle, and approval history. Changes never retroactively modify posted `financialRecords`.
 */

function cleanNumberMap(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = String(k || '').trim();
    const num = Number(v);
    if (key && Number.isFinite(num) && num >= 0) {
      out[key] = Math.round((num + Number.EPSILON) * 100) / 100;
    }
  }
  return out;
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const schoolId = String(url.searchParams.get('schoolId') || '').trim();
    const termId = String(url.searchParams.get('termId') || '').trim();
    const includeHistory = url.searchParams.get('includeHistory') !== 'false';
    await requireFinanceStaff(req, schoolId);

    const db = getAdminDb();
    let q: FirebaseFirestore.Query = db.collection('schoolSettings').doc(schoolId).collection('feeSchedules');
    if (termId) q = q.where('termId', '==', termId);
    const snap = await q.get();
    const all = snap.docs
      .map(d => ({ id: d.id, ...(d.data() as any) }))
      .sort((a, b) => String(a.feeType || '').localeCompare(String(b.feeType || '')) || (Number(b.version || 0) - Number(a.version || 0)));

    const isActiveStatus = (st: unknown) => st === 'Approved' || st === 'Draft';
    const historyCount = all.filter(s => !isActiveStatus(s.status)).length;
    const schedules = includeHistory ? all : all.filter(s => isActiveStatus(s.status));

    return NextResponse.json({ ok: true, schedules, historyCount, totalCount: all.length });
  } catch (error: any) {
    if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('[api/finance/fee-schedules GET] failed:', error?.code || error?.message);
    return NextResponse.json({ error: 'Failed to load fee schedules.' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const schoolId = String(body?.schoolId || '').trim();
    const action = String(body?.action || 'create').trim().toLowerCase();
    const caller = await requireFinanceStaff(req, schoolId);
    const db = getAdminDb();
    const col = db.collection('schoolSettings').doc(schoolId).collection('feeSchedules');

    if (action === 'copy_preview') {
      try {
        const preview = await previewCopyFeeSchedules(db, {
          schoolId,
          sourceAcademicYear: String(body?.sourceAcademicYear || ''),
          sourceTerm: String(body?.sourceTerm || ''),
          targetAcademicYear: String(body?.targetAcademicYear || ''),
          targetTerm: String(body?.targetTerm || ''),
          targetEffectiveDate: body?.targetEffectiveDate,
          scheduleIds: Array.isArray(body?.scheduleIds) ? body.scheduleIds : undefined,
        });
        return NextResponse.json({ ok: true, preview });
      } catch (err: any) {
        return NextResponse.json({ error: err?.message || 'Copy preview failed.' }, { status: err?.statusCode || 400 });
      }
    }

    if (action === 'copy_execute') {
      try {
        const result = await executeCopyFeeSchedules(db, caller, {
          schoolId,
          sourceAcademicYear: String(body?.sourceAcademicYear || ''),
          sourceTerm: String(body?.sourceTerm || ''),
          targetAcademicYear: String(body?.targetAcademicYear || ''),
          targetTerm: String(body?.targetTerm || ''),
          targetEffectiveDate: body?.targetEffectiveDate,
          scheduleIds: Array.isArray(body?.scheduleIds) ? body.scheduleIds : undefined,
          approveImmediately: body?.approveImmediately === true,
          confirmApprove: body?.confirmApprove === true,
        });
        return NextResponse.json({ ok: true, result });
      } catch (err: any) {
        return NextResponse.json({ error: err?.message || 'Copy execution failed.' }, { status: err?.statusCode || 400 });
      }
    }

    if (action === 'resolve_exceptions') {
      if (!caller.isApprover) {
        return NextResponse.json(
          { error: 'Only a Director or school Administrator can resolve fee schedule exceptions.' },
          { status: 403 },
        );
      }
      const scheduleId = String(body?.scheduleId || '').trim();
      const resolutionNote = String(body?.resolutionNote || '').trim().slice(0, 300);
      const rawResolutions = body?.resolutions;
      if (!scheduleId) return NextResponse.json({ error: 'scheduleId is required.' }, { status: 400 });
      if (resolutionNote.length < 10) {
        return NextResponse.json(
          { error: 'A resolution note of at least 10 characters is required to document how each exception was resolved.' },
          { status: 400 },
        );
      }
      if (!rawResolutions || typeof rawResolutions !== 'object' || Array.isArray(rawResolutions)) {
        return NextResponse.json(
          { error: 'Explicit per-exception resolutions map is required (remap to an active class or confirm_retired).' },
          { status: 400 },
        );
      }

      const ref = col.doc(scheduleId);
      const [snap, classesSnap] = await Promise.all([
        ref.get(),
        db.collection('classes').where('schoolId', '==', schoolId).get(),
      ]);
      if (!snap.exists) return NextResponse.json({ error: 'Fee schedule not found.' }, { status: 404 });
      const cur: any = snap.data();
      if (cur.status !== 'Draft') {
        return NextResponse.json(
          { error: 'Only Draft schedules can have copy exceptions resolved.' },
          { status: 409 },
        );
      }

      const validClassIds = new Set(classesSnap.docs.map(d => d.id));
      const nextClassAmounts: Record<string, number> = {
        ...(cur.classAmounts && typeof cur.classAmounts === 'object' ? cur.classAmounts : {}),
      };
      const droppedFromCopy: string[] = Array.isArray(cur.copyExceptions?.droppedClassIds)
        ? cur.copyExceptions.droppedClassIds.map(String)
        : [];
      const currentInvalidIds = Object.keys(nextClassAmounts).filter(cid => !validClassIds.has(cid));
      const allUnresolvedIds = Array.from(new Set([...droppedFromCopy, ...currentInvalidIds]));

      if (allUnresolvedIds.length === 0 && cur.requiresReview !== true) {
        return NextResponse.json({ error: 'This schedule has no unresolved exceptions.' }, { status: 400 });
      }

      const validatedResolutions: Record<string, { action: 'remap' | 'confirm_retired'; targetClassId?: string; amount?: number }> = {};
      // Residual UAT-04 checks: a "retired" key must not still name a class of this school or pupils in it,
      // and a remap must not silently replace a different rate already set for its target class.
      const norm = (v: unknown) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
      const classNameIds = new Map<string, string[]>();
      classesSnap.docs.forEach(d => {
        const k = norm((d.data() as any)?.name);
        if (k) classNameIds.set(k, [...(classNameIds.get(k) || []), d.id]);
      });
      const retiredKeys = allUnresolvedIds.filter(cid => (rawResolutions as Record<string, any>)[cid]?.action === 'confirm_retired');
      const enrolledKeys = new Set<string>();
      if (retiredKeys.length > 0) {
        const studentsSnap = await db.collection('students').where('schoolId', '==', schoolId).get();
        studentsSnap.docs.forEach(d => {
          const s: any = d.data();
          if (s?.isArchived === true || (s?.enrollmentStatus && s.enrollmentStatus !== 'Active')) return;
          if (s?.classId) enrolledKeys.add(String(s.classId));
          if (s?.className) enrolledKeys.add(norm(s.className));
        });
      }
      for (const cid of allUnresolvedIds) {
        const entry = (rawResolutions as Record<string, any>)[cid];
        if (!entry || (entry.action !== 'remap' && entry.action !== 'confirm_retired')) {
          return NextResponse.json(
            {
              error: `Unresolved exception for class "${cid}" requires an explicit resolution ("remap" to an active class or "confirm_retired").`,
              unresolvedClassId: cid,
            },
            { status: 400 },
          );
        }
        if (entry.action === 'remap') {
          const targetClassId = String(entry.targetClassId || '').trim();
          const amount = Math.round((Number(entry.amount) + Number.EPSILON) * 100) / 100;
          if (!targetClassId || !validClassIds.has(targetClassId)) {
            return NextResponse.json(
              { error: `Remap target class "${targetClassId || '(empty)'}" is not an active class in this school.` },
              { status: 400 },
            );
          }
          if (!Number.isFinite(amount) || amount < 0) {
            return NextResponse.json(
              { error: `Remap amount for class "${targetClassId}" must be a valid non-negative number.` },
              { status: 400 },
            );
          }
          const existing = nextClassAmounts[targetClassId];
          if (typeof existing === 'number' && Math.abs(existing - amount) > 0.009) {
            return NextResponse.json(
              {
                error: `Class "${targetClassId}" already has a rate of GH₵${existing.toFixed(2)}; remapping "${cid}" at GH₵${amount.toFixed(2)} would replace it. Use the same amount or correct the rate in a new version.`,
                unresolvedClassId: cid,
              },
              { status: 409 },
            );
          }
          delete nextClassAmounts[cid];
          nextClassAmounts[targetClassId] = amount;
          validatedResolutions[cid] = { action: 'remap', targetClassId, amount };
        } else {
          const stillClass = validClassIds.has(cid) || (classNameIds.get(norm(cid)) || []).length > 0;
          if (stillClass || enrolledKeys.has(cid) || enrolledKeys.has(norm(cid))) {
            return NextResponse.json(
              {
                error: `"${cid}" still names a class or enrolled pupils in this school, so its rate cannot be confirmed as retired. Remap it to the active class instead.`,
                unresolvedClassId: cid,
              },
              { status: 409 },
            );
          }
          delete nextClassAmounts[cid];
          validatedResolutions[cid] = { action: 'confirm_retired' };
        }
      }

      // Final safety check: zero invalid class IDs may remain in nextClassAmounts
      const remainingInvalid = Object.keys(nextClassAmounts).filter(cid => !validClassIds.has(cid));
      if (remainingInvalid.length > 0) {
        return NextResponse.json(
          { error: `Invalid class ID(s) still present after resolution: ${remainingInvalid.join(', ')}.` },
          { status: 400 },
        );
      }

      const nowIso = new Date().toISOString();
      const exceptionResolution = {
        resolvedBy: caller.uid,
        resolvedByName: caller.name,
        resolvedByRole: caller.role,
        resolvedAt: nowIso,
        resolutionNote,
        resolutions: validatedResolutions,
      };
      const historyEntry = {
        action: 'Exceptions Resolved',
        byUid: caller.uid,
        byName: caller.name,
        byRole: caller.role,
        at: nowIso,
        note: resolutionNote,
        resolutions: validatedResolutions,
      };

      const batch = db.batch();
      batch.update(ref, {
        classAmounts: nextClassAmounts,
        requiresReview: false,
        exceptionResolution,
        approvalHistory: [...(Array.isArray(cur.approvalHistory) ? cur.approvalHistory : []), historyEntry],
        updatedAt: FieldValue.serverTimestamp(),
      });
      const auditRef = db.collection('auditLogs').doc();
      batch.set(auditRef, {
        schoolId,
        userId: caller.uid,
        userName: caller.name,
        action: 'FEE_SCHEDULE_EXCEPTIONS_RESOLVED',
        details: `Resolved ${allUnresolvedIds.length} copy exception(s) on Draft fee schedule "${cur.label || cur.feeType}" (${cur.termId}): ${resolutionNote}`,
        timestamp: FieldValue.serverTimestamp(),
      });
      await batch.commit();

      return NextResponse.json({
        ok: true,
        scheduleId,
        requiresReview: false,
        exceptionResolution,
      });
    }

    if (action === 'approve' || action === 'deactivate') {
      if (!caller.isApprover) {
        return NextResponse.json(
          { error: 'Only a Director or school Administrator can approve or deactivate fee schedules.' },
          { status: 403 },
        );
      }
      const scheduleId = String(body?.scheduleId || '').trim();
      if (!scheduleId) return NextResponse.json({ error: 'scheduleId is required.' }, { status: 400 });
      const ref = col.doc(scheduleId);
      const snap = await ref.get();
      if (!snap.exists) return NextResponse.json({ error: 'Fee schedule not found.' }, { status: 404 });
      const cur: any = snap.data();

      const nextStatus = action === 'approve' ? 'Approved' : 'Inactive';
      const nowIso = new Date().toISOString();
      const reviewNote = String(body?.reviewNote || body?.note || '').trim().slice(0, 240);

      // AUD-FIN-49: only a Draft can be approved; only a Draft or the Approved version can be deactivated.
      // Approved, Superseded and Inactive versions are history and are never re-opened by these actions.
      const allowedFrom = action === 'approve' ? ['Draft'] : ['Draft', 'Approved'];
      const lifecycleConflict = (st: unknown) =>
        NextResponse.json(
          {
            error:
              action === 'approve' && st === 'Approved'
                ? 'This fee schedule is already approved.'
                : `A ${String(st || 'missing')} fee schedule cannot be ${action === 'approve' ? 'approved' : 'deactivated'}.`,
            status: st || null,
          },
          { status: 409 },
        );
      if (!allowedFrom.includes(cur.status)) return lifecycleConflict(cur.status);

      // UAT-04 residual (Resolution, NOT mere acknowledgement):
      // Re-validate classAmounts against active school classes at approval time.
      // Approval is ALWAYS BLOCKED (409) while `requiresReview === true` or any invalid classId
      // remains in `classAmounts` — even if the caller sends `reviewConfirmed: true` / `reviewNote`.
      // Exceptions MUST be resolved via `action: 'resolve_exceptions'` first.
      if (action === 'approve') {
        const classesSnap = await db.collection('classes').where('schoolId', '==', schoolId).get();
        const validClassIds = new Set(classesSnap.docs.map(d => d.id));
        const invalidClassIds = cur.classAmounts && typeof cur.classAmounts === 'object'
          ? Object.keys(cur.classAmounts).filter(cid => !validClassIds.has(cid))
          : [];
        if (invalidClassIds.length > 0 || cur.requiresReview === true) {
          return NextResponse.json(
            {
              error:
                invalidClassIds.length > 0
                  ? `Cannot approve: schedule still contains unresolved invalid class ID(s) (${invalidClassIds.join(', ')}). Resolve exceptions via "resolve_exceptions" before approving — acknowledgement alone is insufficient.`
                  : 'Cannot approve: copied schedule has unresolved exceptions (requiresReview: true). Resolve each exception via "resolve_exceptions" before approving — acknowledgement alone is insufficient.',
              requiresReview: true,
              copyExceptions: cur.copyExceptions || null,
              invalidClassIds,
            },
            { status: 409 },
          );
        }
      }

      const historyEntry = {
        action: nextStatus,
        byUid: caller.uid,
        byName: caller.name,
        byRole: caller.role,
        at: nowIso,
        note: reviewNote,
        ...(cur.exceptionResolution
          ? {
              exceptionResolutionRef: {
                resolvedBy: cur.exceptionResolution.resolvedBy,
                resolvedAt: cur.exceptionResolution.resolvedAt,
                resolutionNote: cur.exceptionResolution.resolutionNote,
              },
            }
          : {}),
      };

      // AUD-FIN-49: re-read inside a transaction so a repeated or concurrent request cannot approve twice,
      // supersede a version approved in the meantime, or append duplicate history.
      const auditRef = db.collection('auditLogs').doc();
      const conflictStatus = await db.runTransaction(async tx => {
        const freshSnap = await tx.get(ref);
        const fresh: any = freshSnap.exists ? freshSnap.data() : null;
        if (!fresh || !allowedFrom.includes(fresh.status)) return fresh?.status || 'missing';
        if (action === 'approve' && fresh.requiresReview === true) return 'unresolved';
        let prevDocs: any[] = [];
        if (action === 'approve') {
          // When approving, supersede any previously Approved version of the exact same (termId, feeType)
          const prevSnap = await tx.get(
            col
              .where('termId', '==', fresh.termId)
              .where('feeSlug', '==', fresh.feeSlug || normalizeFeeSlug(fresh.feeType))
              .where('status', '==', 'Approved'),
          );
          prevDocs = prevSnap.docs;
        }
        prevDocs.forEach(d => {
          if (d.id !== scheduleId) {
            tx.update(d.ref, {
              status: 'Superseded',
              supersededBy: scheduleId,
              updatedAt: FieldValue.serverTimestamp(),
            });
          }
        });
        tx.update(ref, {
          status: nextStatus,
          ...(action === 'approve'
            ? {
                approvedBy: caller.uid,
                approvedByName: caller.name,
                approvedAt: FieldValue.serverTimestamp(),
              }
            : {}),
          approvalHistory: [...(Array.isArray(fresh.approvalHistory) ? fresh.approvalHistory : []), historyEntry],
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.set(auditRef, {
          schoolId,
          userId: caller.uid,
          userName: caller.name,
          action: action === 'approve' ? 'FEE_SCHEDULE_APPROVED' : 'FEE_SCHEDULE_DEACTIVATED',
          details: `${nextStatus} fee schedule "${fresh.label || fresh.feeType}" (v${fresh.version || 1}, ${fresh.termId}).`,
          timestamp: FieldValue.serverTimestamp(),
        });
        return null;
      });
      if (conflictStatus === 'unresolved') {
        return NextResponse.json(
          { error: 'Cannot approve: copied schedule has unresolved exceptions.', requiresReview: true },
          { status: 409 },
        );
      }
      if (conflictStatus) return lifecycleConflict(conflictStatus);

      return NextResponse.json({ ok: true, scheduleId, status: nextStatus });
    }

    // Create new schedule (or new version of an existing schedule — never mutates posted bills)
    const feeType = String(body?.feeType || '').trim().slice(0, 80);
    const label = String(body?.label || feeType).trim().slice(0, 120);
    const academicYear = String(body?.academicYear || '').trim();
    const term = String(body?.term || '').trim();
    const stamp = makeTermStamp(academicYear, term);
    if (!feeType || !stamp) {
      return NextResponse.json({ error: 'feeType, academicYear, and term are required.' }, { status: 400 });
    }

    const defaultAmount = Math.round((Number(body?.defaultAmount ?? 0) + Number.EPSILON) * 100) / 100;
    if (!Number.isFinite(defaultAmount) || defaultAmount < 0) {
      return NextResponse.json({ error: 'defaultAmount must be a non-negative number.' }, { status: 400 });
    }

    const feeSlug = normalizeFeeSlug(feeType);
    const existingSame = await col.where('termId', '==', stamp.termId).where('feeSlug', '==', feeSlug).get();
    const maxVersion = existingSame.docs.reduce((m, d) => Math.max(m, Number((d.data() as any).version || 0)), 0);
    const version = maxVersion + 1;

    // UAT-04 §4: Editing a Draft with unresolved review exceptions into a new version preserves the flag until reviewed.
    const priorUnresolvedReview = existingSame.docs
      .map(d => d.data() as any)
      .find(d => d.status === 'Draft' && d.requiresReview === true);

    const requestedApprove = body?.approveImmediately === true;
    if (requestedApprove && !caller.isApprover) {
      return NextResponse.json({ error: 'Only a Director or Administrator can approve schedules immediately.' }, { status: 403 });
    }
    // UAT-04 residual: acknowledgement must not bypass resolution on the edit path either.
    if (requestedApprove && priorUnresolvedReview) {
      return NextResponse.json(
        {
          error: 'An existing Draft for this fee has unresolved copy exceptions. Resolve them (resolve_exceptions) before approving a version for this fee and term.',
          requiresReview: true,
          copyExceptions: priorUnresolvedReview.copyExceptions || null,
        },
        { status: 409 },
      );
    }
    const status = requestedApprove ? 'Approved' : 'Draft';

    const chargeFrequency = normalizeChargeFrequency(body?.chargeFrequency);
    const displayOrderRaw = Number(body?.displayOrder);
    const displayOrder = Number.isFinite(displayOrderRaw) ? Math.round(displayOrderRaw) : undefined;
    const defaultQtyRaw = Number(body?.defaultQuantity);
    const defaultQuantity = Number.isFinite(defaultQtyRaw) && defaultQtyRaw > 0 ? Math.round(defaultQtyRaw * 1000) / 1000 : undefined;
    const explicitZeroAllowed = body?.explicitZeroAllowed === true;

    const ref = col.doc();
    const nowIso = new Date().toISOString();
    const docData = {
      schoolId,
      feeType,
      feeSlug,
      label,
      academicYear: stamp.academicYear,
      term: stamp.term,
      termId: stamp.termId,
      version,
      status,
      ...(chargeFrequency ? { chargeFrequency } : {}),
      ...(displayOrder !== undefined ? { displayOrder } : {}),
      ...(defaultQuantity !== undefined ? { defaultQuantity } : {}),
      ...(explicitZeroAllowed ? { explicitZeroAllowed: true } : {}),
      ...(priorUnresolvedReview && !requestedApprove
        ? {
          requiresReview: true,
          ...(priorUnresolvedReview.copyExceptions ? { copyExceptions: priorUnresolvedReview.copyExceptions } : {}),
        }
        : {}),
      compulsory: body?.compulsory !== false,
      effectiveDate: String(body?.effectiveDate || nowIso.slice(0, 10)).slice(0, 10),
      defaultAmount,
      classAmounts: cleanNumberMap(body?.classAmounts),
      sectionAmounts: cleanNumberMap(body?.sectionAmounts),
      categoryAmounts: cleanNumberMap(body?.categoryAmounts),
      createdBy: caller.uid,
      createdByName: caller.name,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      ...(requestedApprove ? { approvedBy: caller.uid, approvedByName: caller.name, approvedAt: FieldValue.serverTimestamp() } : {}),
      approvalHistory: [
        {
          action: status === 'Approved' ? 'Created & Approved' : 'Created Draft',
          byUid: caller.uid,
          byName: caller.name,
          byRole: caller.role,
          at: nowIso,
        },
      ],
    };

    const batch = db.batch();
    if (requestedApprove) {
      existingSame.docs.forEach(d => {
        if ((d.data() as any).status === 'Approved') {
          batch.update(d.ref, { status: 'Superseded', supersededBy: ref.id, updatedAt: FieldValue.serverTimestamp() });
        }
      });
    }
    // AUD-FIN-49: the unresolved copied Draft is replaced by this edited version (which carries its exceptions),
    // so it is marked Superseded rather than left as a second open Draft that blocks later approvals.
    if (priorUnresolvedReview && !requestedApprove) {
      existingSame.docs.forEach(d => {
        const dd = d.data() as any;
        if (dd.status === 'Draft' && dd.requiresReview === true) {
          batch.update(d.ref, { status: 'Superseded', supersededBy: ref.id, updatedAt: FieldValue.serverTimestamp() });
        }
      });
    }
    batch.set(ref, docData);
    batch.set(db.collection('auditLogs').doc(), {
      schoolId,
      userId: caller.uid,
      userName: caller.name,
      action: 'FEE_SCHEDULE_CREATED',
      details: `Created ${status} fee schedule "${label}" (${feeType}, v${version}, ${stamp.termId}, default GHc ${defaultAmount.toFixed(2)}).`,
      timestamp: FieldValue.serverTimestamp(),
    });
    await batch.commit();

    return NextResponse.json({ ok: true, scheduleId: ref.id, version, status });
  } catch (error: any) {
    if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('[api/finance/fee-schedules POST] failed:', error?.code || error?.message);
    return NextResponse.json({ error: 'Failed to save fee schedule.' }, { status: 500 });
  }
}
