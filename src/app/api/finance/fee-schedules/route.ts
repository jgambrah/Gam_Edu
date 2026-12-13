import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { AuthError } from '@/lib/admin-guard';
import { requireFinanceStaff } from '@/lib/finance-guard';
import { makeTermStamp } from '@/lib/term';
import { normalizeFeeSlug } from '@/lib/billing-engine';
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

      // UAT-04 residual: Re-validate classAmounts against active school classes at approval time
      // AND gate approval whenever `requiresReview === true` or unresolved class IDs exist.
      let reviewResolved = false;
      if (action === 'approve') {
        const classesSnap = await db.collection('classes').where('schoolId', '==', schoolId).get();
        const validClassIds = new Set(classesSnap.docs.map(d => d.id));
        const invalidClassIds = cur.classAmounts && typeof cur.classAmounts === 'object'
          ? Object.keys(cur.classAmounts).filter(cid => !validClassIds.has(cid))
          : [];
        const needsReview = cur.requiresReview === true || invalidClassIds.length > 0;
        if (needsReview) {
          if (body?.reviewConfirmed !== true || reviewNote.length < 5) {
            return NextResponse.json(
              {
                error:
                  invalidClassIds.length > 0
                    ? `This schedule contains unresolved class rate(s) (${invalidClassIds.join(', ')}) and requires explicit review confirmation (reviewConfirmed: true + reviewNote) before approval.`
                    : 'This copied schedule has unresolved copy exceptions and requires explicit review confirmation (reviewConfirmed: true + reviewNote) before approval.',
                requiresReview: true,
                copyExceptions: cur.copyExceptions || null,
                invalidClassIds,
              },
              { status: 409 },
            );
          }
          reviewResolved = true;
        }
      }

      const historyEntry = {
        action: nextStatus,
        byUid: caller.uid,
        byName: caller.name,
        byRole: caller.role,
        at: nowIso,
        note: reviewNote,
        ...(reviewResolved
          ? {
              reviewedBy: caller.uid,
              reviewedByName: caller.name,
              reviewNote,
              reviewedAt: nowIso,
            }
          : {}),
      };

      const batch = db.batch();
      // When approving, supersede any previously Approved version of the exact same (termId, feeType)
      if (action === 'approve') {
        const prevSnap = await col
          .where('termId', '==', cur.termId)
          .where('feeSlug', '==', cur.feeSlug || normalizeFeeSlug(cur.feeType))
          .where('status', '==', 'Approved')
          .get();
        prevSnap.docs.forEach(d => {
          if (d.id !== scheduleId) {
            batch.update(d.ref, {
              status: 'Superseded',
              supersededBy: scheduleId,
              updatedAt: FieldValue.serverTimestamp(),
            });
          }
        });
      }

      batch.update(ref, {
        status: nextStatus,
        ...(action === 'approve'
          ? {
              approvedBy: caller.uid,
              approvedByName: caller.name,
              approvedAt: FieldValue.serverTimestamp(),
              ...(reviewResolved
                ? {
                    requiresReview: false,
                    reviewedBy: caller.uid,
                    reviewedByName: caller.name,
                    reviewNote,
                    reviewedAt: FieldValue.serverTimestamp(),
                  }
                : {}),
            }
          : {}),
        approvalHistory: [...(Array.isArray(cur.approvalHistory) ? cur.approvalHistory : []), historyEntry],
        updatedAt: FieldValue.serverTimestamp(),
      });

      const auditRef = db.collection('auditLogs').doc();
      batch.set(auditRef, {
        schoolId,
        userId: caller.uid,
        userName: caller.name,
        action: action === 'approve' ? 'FEE_SCHEDULE_APPROVED' : 'FEE_SCHEDULE_DEACTIVATED',
        details: `${nextStatus} fee schedule "${cur.label || cur.feeType}" (v${cur.version || 1}, ${cur.termId}).`,
        timestamp: FieldValue.serverTimestamp(),
      });
      await batch.commit();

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
    if (requestedApprove && priorUnresolvedReview && body?.reviewConfirmed !== true) {
      return NextResponse.json(
        {
          error: 'An existing Draft for this fee has unresolved copy review exceptions. Confirm review before approving.',
          requiresReview: true,
          copyExceptions: priorUnresolvedReview.copyExceptions || null,
        },
        { status: 409 },
      );
    }
    const status = requestedApprove ? 'Approved' : 'Draft';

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
