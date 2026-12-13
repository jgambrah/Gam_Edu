import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { AuthError } from '@/lib/admin-guard';
import { requireFinanceStaff } from '@/lib/finance-guard';
import { toPesewas } from '@/lib/paystack-posting-service';
import { evaluateSettlementReconciliation } from '@/lib/paystack-settlement-service';

/**
 * Controlled Manual Bank-Statement Settlement Confirmation & Reconciliation API (Sections 9, 10 & 12).
 *
 * CRITICAL ACCOUNTING INVARIANTS:
 *  1. NEVER creates or modifies `financialRecords` — student accounts are NEVER credited a second time
 *     and NEVER altered due to a settlement difference.
 *  2. Strictly idempotent — re-confirming an already confirmed batch does not double-increment
 *     `tills/online-{schoolId}.confirmedSettlementTotal`.
 *  3. Clearly separates Expected Net Settlement vs Actual Confirmed Bank Receipt and retains any
 *     non-zero variance as an explicit `reconciliation_exception`.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const schoolId = String(body?.schoolId || '').trim();
    const caller = await requireFinanceStaff(req, schoolId);
    // PAY-F08: confirming that money reached the bank is a Director/Administrator control (the Accountant who raises
    // the MoMo requests must not also be the one who signs off the settlement).
    if (!caller.isApprover) {
      return NextResponse.json({ error: 'Only the School Director or an authorised Administrator can confirm a settlement receipt.' }, { status: 403 });
    }
    const db = getAdminDb();

    const batchIdInput = String(body?.batchId || '').trim();
    const settlementDate = String(body?.settlementDate || '').trim();
    const bankStatementReference = String(body?.bankStatementReference || '').trim();
    const actualBankReceiptDate = String(body?.actualBankReceiptDate || settlementDate || '').trim();
    const actualConfirmedReceiptGhs = Number(body?.actualConfirmedReceiptGhs);
    const expectedGrossGhs = Number(body?.expectedGrossGhs ?? 0);
    const expectedFeesGhs = Number(body?.expectedFeesGhs ?? 0);
    const refundAdjustmentsGhs = Number(body?.refundAdjustmentsGhs ?? 0);
    const transactionReferences: string[] = Array.isArray(body?.transactionReferences)
      ? body.transactionReferences.map((r: any) => String(r).trim()).filter(Boolean)
      : [];
    const notes = String(body?.notes || '').trim();

    if (!settlementDate || !/^\d{4}-\d{2}-\d{2}$/.test(settlementDate)) {
      return NextResponse.json({ error: 'Valid settlementDate (YYYY-MM-DD) is required.' }, { status: 400 });
    }
    if (!bankStatementReference) {
      return NextResponse.json({ error: 'Bank statement reference is required for confirmation.' }, { status: 400 });
    }
    if (!Number.isFinite(actualConfirmedReceiptGhs) || actualConfirmedReceiptGhs < 0) {
      return NextResponse.json({ error: 'Valid actualConfirmedReceiptGhs is required.' }, { status: 400 });
    }

    const docId = batchIdInput || `${schoolId}_manual_${settlementDate.replace(/-/g, '')}_${bankStatementReference.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24)}`;
    const batchRef = db.collection('paystackSettlements').doc(docId);
    const tillRef = db.collection('tills').doc(`online-${schoolId}`);

    const result = await db.runTransaction(async (tx) => {
      const existingSnap = await tx.get(batchRef);
      const existing = existingSnap.exists ? (existingSnap.data() as Record<string, any>) : null;
      if (existing && String(existing.schoolId) !== schoolId) {
        throw new Error('Settlement batch belongs to another school.');
      }

      const prevActualConfirmedP =
        existing && typeof existing.actualConfirmedReceiptPesewas === 'number'
          ? Math.round(existing.actualConfirmedReceiptPesewas)
          : 0;

      const expGrossP = existing?.expectedGrossPesewas ?? toPesewas(expectedGrossGhs);
      const expFeesP = existing?.expectedFeesPesewas ?? toPesewas(expectedFeesGhs);
      const actualP = toPesewas(actualConfirmedReceiptGhs);
      const refundP = toPesewas(refundAdjustmentsGhs);

      const evalRes = evaluateSettlementReconciliation({
        expectedGrossPesewas: expGrossP,
        expectedFeesPesewas: expFeesP,
        actualConfirmedReceiptPesewas: actualP,
        refundAdjustmentsPesewas: refundP,
      });

      const mergedRefs = Array.from(
        new Set([...(Array.isArray(existing?.transactionReferences) ? existing.transactionReferences : []), ...transactionReferences]),
      );

      // PAY-F08: every reference must be one of THIS school's Paystack requests (no cross-school writes, no stray documents).
      if (mergedRefs.length > 450) throw new Error('Too many transactions in one settlement batch (max 450).');
      const prSnaps = await Promise.all(mergedRefs.map(refId => tx.get(db.collection('paymentRequests').doc(refId))));
      prSnaps.forEach((s, i) => {
        if (!s.exists || String((s.data() as any)?.schoolId || '') !== schoolId) {
          throw new Error(`Reference ${mergedRefs[i]} is not a Paystack request of this school.`);
        }
      });

      tx.set(
        batchRef,
        {
          schoolId,
          settlementDate,
          status: evalRes.status,
          expectedGrossPesewas: expGrossP,
          expectedFeesPesewas: expFeesP,
          expectedNetPesewas: evalRes.expectedNetPesewas,
          actualConfirmedReceiptPesewas: evalRes.actualConfirmedReceiptPesewas,
          reconciliationDifferencePesewas: evalRes.reconciliationDifferencePesewas,
          transactionReferences: mergedRefs,
          bankStatementReference,
          actualBankReceiptDate,
          confirmedByUid: caller.uid,
          confirmedByName: caller.name,
          confirmedAt: FieldValue.serverTimestamp(),
          notes,
        },
        { merge: true },
      );

      // Update linked paymentRequests settlementStatus ONLY (never financialRecords!)
      for (const refId of mergedRefs) {
        const prRef = db.collection('paymentRequests').doc(refId);
        tx.set(
          prRef,
          {
            settlementStatus: evalRes.status,
            settlementBatchId: docId,
            actualSettlementDate: actualBankReceiptDate,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      }

      // Idempotent delta update on Online Till confirmedSettlementTotal (never double-counts)
      const deltaGhs = Math.round((evalRes.actualConfirmedReceiptPesewas - prevActualConfirmedP)) / 100;
      if (deltaGhs !== 0) {
        tx.set(
          tillRef,
          {
            schoolId,
            confirmedSettlementTotal: FieldValue.increment(deltaGhs),
            lastSettlementConfirmedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      }

      const auditRef = db.collection('auditLogs').doc();
      tx.set(auditRef, {
        schoolId,
        action: 'PAYSTACK_SETTLEMENT_CONFIRMED',
        category: 'finance_reconciliation',
        actorUid: caller.uid,
        actorName: caller.name,
        actorRole: caller.role,
        batchId: docId,
        settlementDate,
        bankStatementReference,
        expectedNetGhs: evalRes.expectedNetGhs,
        actualConfirmedReceiptGhs: evalRes.actualConfirmedReceiptGhs,
        reconciliationDifferenceGhs: evalRes.reconciliationDifferenceGhs,
        status: evalRes.status,
        transactionCount: mergedRefs.length,
        createdAt: FieldValue.serverTimestamp(),
      });

      return { batchId: docId, ...evalRes, transactionCount: mergedRefs.length };
    });

    return NextResponse.json({ ok: true, result });
  } catch (err: any) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: err?.message || 'Could not confirm settlement receipt.' }, { status: 400 });
  }
}
