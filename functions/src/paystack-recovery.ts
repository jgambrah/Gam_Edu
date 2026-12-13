/**
 * Autonomous Background Recovery Scheduler for Unresolved / Unposted Paystack Payments (PAY-008).
 *
 * Runs every 10 minutes on a bounded batch (max 25 requests per run) to recover:
 *  - Pending provider authorisation (`awaiting_authorisation`, `initiated`, `processing`)
 *  - Uncertain provider status (`uncertain`)
 *  - Delayed or dropped webhook deliveries
 *  - Successful provider payments awaiting financial posting (`providerStatus == 'success'`, `postingStatus != 'posted'`)
 *
 * Never depends on the accountant staying on screen; enforces exact GHS currency, school/student
 * validation, `paystackEvents/{reference}` idempotency, and Online Till credit.
 */
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { computeAuthoritativeBillStatus, isInactiveFinancialRecord } from './financial-lifecycle';
import { termStampOfRecord } from './term-utils';

if (!getApps().length) initializeApp();
const db = getFirestore();
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

async function getSchoolPaystackSecret(schoolId: string): Promise<string | null> {
  const secSnap = await db.collection('schoolSecrets').doc(schoolId).get();
  const s = String(secSnap.data()?.paystackSecKey || '').trim();
  if (s) return s;
  const setSnap = await db.collection('schoolSettings').doc(schoolId).get();
  return String(setSnap.data()?.paystackSecKey || '').trim() || null;
}

export async function runBoundedPaystackRecoverySweep(maxItems = 25): Promise<{
  checked: number;
  posted: number;
  resolvedTerminal: number;
  stillPending: number;
  errors: number;
}> {
  const snap = await db
    .collection('paymentRequests')
    .where('postingStatus', 'in', ['unposted', 'posting_failed'])
    .limit(Math.max(1, Math.min(50, maxItems)))
    .get();

  let checked = 0;
  let posted = 0;
  let resolvedTerminal = 0;
  let stillPending = 0;
  let errors = 0;

  for (const docSnap of snap.docs) {
    const req = docSnap.data() as any;
    const providerStatus = String(req.providerStatus || '');
    if (!['initiated', 'awaiting_authorisation', 'processing', 'uncertain', 'success'].includes(providerStatus)) {
      continue;
    }
    checked++;
    const schoolId = String(req.schoolId || '');
    const reference = String(req.reference || docSnap.id);
    try {
      const secret = await getSchoolPaystackSecret(schoolId);
      if (!secret) {
        errors++;
        continue;
      }
      const res = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
        headers: { Authorization: `Bearer ${secret}` },
      });
      const verified: any = await res.json();
      const pStatus = String(verified?.data?.status || '').toLowerCase();
      const currency = String(verified?.data?.currency || '').toUpperCase();

      if (pStatus === 'success' && currency === 'GHS' && Number(verified?.data?.amount || 0) > 0) {
        const grossPesewas = Math.round(Number(verified.data.amount));
        const feePesewas = Math.max(0, Math.round(Number(verified.data.fees || 0)));
        const grossAmount = r2(grossPesewas / 100);
        const processingFee = r2(feePesewas / 100);
        const expectedNetSettlement = r2(Math.max(0, grossPesewas - feePesewas) / 100);
        const expectedPrincipal = Number(req.studentCreditPesewas || req.principalPesewas || 0);
        const studentCreditAmount =
          expectedPrincipal > 0 && expectedPrincipal <= grossPesewas ? r2(expectedPrincipal / 100) : grossAmount;

        const safeRef = reference.replace(/[^A-Za-z0-9_-]/g, '');
        const receiptId = `ONLINE-${safeRef.slice(0, 12).toUpperCase()}`;
        const eventRef = db.collection('paystackEvents').doc(reference);
        const onlineTillRef = db.collection('tills').doc(`online-${schoolId}`);

        const didPost = await db.runTransaction(async t => {
          const evSnap = await t.get(eventRef);
          if (evSnap.exists) {
            t.update(docSnap.ref, { providerStatus: 'success', postingStatus: 'posted', updatedAt: FieldValue.serverTimestamp() });
            return false;
          }

          let targetRef = req.recordId ? db.collection('financialRecords').doc(String(req.recordId)) : null;
          let targetData: any = null;
          if (targetRef) {
            const snapBill = await t.get(targetRef);
            if (snapBill.exists && !isInactiveFinancialRecord(snapBill.data()) && String(snapBill.data()?.schoolId || '') === schoolId) {
              targetData = snapBill.data();
            } else {
              targetRef = null;
            }
          }
          if (!targetRef) {
            targetRef = db.collection('financialRecords').doc(`paystack_credit_${safeRef}`);
            targetData = {
              schoolId,
              studentId: req.studentId,
              studentName: req.studentName || 'Student',
              type: 'Other',
              description: `Paystack Advance Credit (Ref: ${reference})`,
              billedAmount: 0,
              amountPaid: 0,
              waiverAmount: 0,
              status: 'Paid',
              isArchived: false,
              isAdvanceCreditHolding: true,
              createdAt: FieldValue.serverTimestamp(),
            };
            t.set(targetRef, targetData);
          }

          const newPaid = r2(Number(targetData.amountPaid || 0) + studentCreditAmount);
          const nextStatus = computeAuthoritativeBillStatus({
            billedAmount: Number(targetData.billedAmount || 0),
            amountPaid: newPaid,
            waiverAmount: Number(targetData.waiverAmount || 0),
          });
          t.update(targetRef, { amountPaid: newPaid, status: nextStatus, lastPaymentDate: new Date(), lastPaymentId: receiptId });
          t.set(targetRef.collection('payments').doc(`ONLINE-${safeRef}`), {
            id: receiptId,
            amount: studentCreditAmount,
            grossAmount,
            processingFee,
            expectedNetSettlement,
            currency: 'GHS',
            channel: String(verified.data.channel || 'mobile_money').toLowerCase(),
            method: 'Paystack MoMo',
            paidAt: verified.data.paid_at ? new Date(verified.data.paid_at) : new Date(),
            processedById: req.initiatedByUid || 'SYSTEM',
            processedByName: req.initiatedByName ? `${req.initiatedByName} (Recovered)` : 'Automated Recovery',
            schoolId,
            studentId: req.studentId,
            reference,
            ...(() => {
              const st = termStampOfRecord(targetData);
              return st ? { termId: st.termId, academicYear: st.academicYear } : {};
            })(),
          });
          t.set(
            onlineTillRef,
            {
              schoolId,
              status: 'Open',
              accountantId: 'SYSTEM',
              accountantName: 'System (Online)',
              currentBalance: FieldValue.increment(studentCreditAmount),
              grossPaystackTotal: FieldValue.increment(grossAmount),
              paystackFeesTotal: FieldValue.increment(processingFee),
              expectedNetSettlementTotal: FieldValue.increment(expectedNetSettlement),
              updatedAt: new Date(),
            },
            { merge: true },
          );
          t.create(eventRef, {
            reference,
            type: 'school_fee_payment',
            source: 'scheduled_recovery',
            schoolId,
            studentId: req.studentId,
            appliedToRecordId: targetRef.id,
            receiptId,
            amount: studentCreditAmount,
            grossAmount,
            processingFee,
            expectedNetSettlement,
            currency: 'GHS',
            processedAt: new Date(),
          });
          t.update(docSnap.ref, {
            providerStatus: 'success',
            postingStatus: 'posted',
            settlementStatus: 'pending_settlement',
            grossAmount,
            studentCreditAmount,
            processingFee,
            expectedNetSettlement,
            receiptId,
            appliedToRecordId: targetRef.id,
            postedAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
          return true;
        });

        if (didPost) posted++;
      } else if (['failed', 'abandoned', 'reversed'].includes(pStatus)) {
        await docSnap.ref.update({
          providerStatus: pStatus === 'abandoned' ? 'expired' : 'failed',
          gatewayResponse: String(verified?.data?.gateway_response || pStatus),
          updatedAt: FieldValue.serverTimestamp(),
        });
        resolvedTerminal++;
      } else {
        stillPending++;
      }
    } catch {
      errors++;
    }
  }

  return { checked, posted, resolvedTerminal, stillPending, errors };
}

export const recoverPendingPaystackPayments = onSchedule(
  { schedule: 'every 10 minutes', timeZone: 'Africa/Accra', memory: '256MiB', timeoutSeconds: 120 },
  async () => {
    const res = await runBoundedPaystackRecoverySweep(25);
    console.log('[PaystackRecovery] Sweep completed:', JSON.stringify(res));
  },
);
