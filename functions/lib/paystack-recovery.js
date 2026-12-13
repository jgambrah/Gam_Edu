"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.recoverPendingPaystackPayments = void 0;
exports.runBoundedPaystackRecoverySweep = runBoundedPaystackRecoverySweep;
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
const scheduler_1 = require("firebase-functions/v2/scheduler");
const app_1 = require("firebase-admin/app");
const firestore_1 = require("firebase-admin/firestore");
const financial_lifecycle_1 = require("./financial-lifecycle");
const term_utils_1 = require("./term-utils");
if (!(0, app_1.getApps)().length)
    (0, app_1.initializeApp)();
const db = (0, firestore_1.getFirestore)();
const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
async function getSchoolPaystackSecret(schoolId) {
    var _a, _b;
    const secSnap = await db.collection('schoolSecrets').doc(schoolId).get();
    const s = String(((_a = secSnap.data()) === null || _a === void 0 ? void 0 : _a.paystackSecKey) || '').trim();
    if (s)
        return s;
    const setSnap = await db.collection('schoolSettings').doc(schoolId).get();
    return String(((_b = setSnap.data()) === null || _b === void 0 ? void 0 : _b.paystackSecKey) || '').trim() || null;
}
async function runBoundedPaystackRecoverySweep(maxItems = 25) {
    var _a, _b, _c, _d, _e, _f, _g, _h;
    const cap = Math.max(1, Math.min(50, maxItems));
    // Fetch slightly more than cap so we can prioritise unposted-success items & oldest-checked items (fairness!)
    const snap = await db
        .collection('paymentRequests')
        .where('postingStatus', 'in', ['unposted', 'posting_failed'])
        .limit(cap * 3)
        .get();
    const eligible = snap.docs
        .filter(d => {
        var _a;
        const st = String(((_a = d.data()) === null || _a === void 0 ? void 0 : _a.providerStatus) || '');
        return ['initiated', 'awaiting_authorisation', 'processing', 'uncertain', 'success'].includes(st);
    })
        .sort((a, b) => {
        var _a, _b, _c, _d, _e, _f;
        const da = a.data();
        const dbData = b.data();
        // Priority 1: providerStatus === 'success' (paid at Paystack, awaiting internal posting!)
        const pa = da.providerStatus === 'success' ? 0 : 1;
        const pb = dbData.providerStatus === 'success' ? 0 : 1;
        if (pa !== pb)
            return pa - pb;
        // Priority 2: fairness — least recently checked first (prevents head-of-line starvation)
        const ta = (_c = (_b = (_a = da.lastRecoveryAt) === null || _a === void 0 ? void 0 : _a.toMillis) === null || _b === void 0 ? void 0 : _b.call(_a)) !== null && _c !== void 0 ? _c : 0;
        const tb = (_f = (_e = (_d = dbData.lastRecoveryAt) === null || _d === void 0 ? void 0 : _d.toMillis) === null || _e === void 0 ? void 0 : _e.call(_d)) !== null && _f !== void 0 ? _f : 0;
        return ta - tb;
    });
    const batchDocs = eligible.slice(0, cap);
    const backlogRemaining = Math.max(0, eligible.length - batchDocs.length);
    let checked = 0;
    let posted = 0;
    let resolvedTerminal = 0;
    let stillPending = 0;
    let errors = 0;
    for (const docSnap of batchDocs) {
        const req = docSnap.data();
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
            const verified = await res.json();
            const pStatus = String(((_a = verified === null || verified === void 0 ? void 0 : verified.data) === null || _a === void 0 ? void 0 : _a.status) || '').toLowerCase();
            const currency = String(((_b = verified === null || verified === void 0 ? void 0 : verified.data) === null || _b === void 0 ? void 0 : _b.currency) || '').toUpperCase();
            if (pStatus === 'success' && currency === 'GHS' && Number(((_c = verified === null || verified === void 0 ? void 0 : verified.data) === null || _c === void 0 ? void 0 : _c.amount) || 0) > 0) {
                const grossPesewas = Math.round(Number(verified.data.amount));
                const feePesewas = Math.max(0, Math.round(Number(verified.data.fees || 0)));
                const grossAmount = r2(grossPesewas / 100);
                const processingFee = r2(feePesewas / 100);
                const expectedNetSettlement = r2(Math.max(0, grossPesewas - feePesewas) / 100);
                const expectedPrincipal = Number(req.studentCreditPesewas || req.principalPesewas || 0);
                const studentCreditAmount = expectedPrincipal > 0 && expectedPrincipal <= grossPesewas ? r2(expectedPrincipal / 100) : grossAmount;
                const safeRef = reference.replace(/[^A-Za-z0-9_-]/g, '');
                // PAY-F04: same receipt number as the posting service (random tail of the reference).
                const receiptId = `ONLINE-${safeRef.slice(-12).toUpperCase()}`;
                const eventRef = db.collection('paystackEvents').doc(reference);
                const onlineTillRef = db.collection('tills').doc(`online-${schoolId}`);
                const didPost = await db.runTransaction(async (t) => {
                    var _a, _b, _c;
                    const evSnap = await t.get(eventRef);
                    if (evSnap.exists) {
                        t.update(docSnap.ref, { providerStatus: 'success', postingStatus: 'posted', updatedAt: firestore_1.FieldValue.serverTimestamp() });
                        return false;
                    }
                    let targetRef = req.recordId ? db.collection('financialRecords').doc(String(req.recordId)) : null;
                    let targetData = null;
                    if (targetRef) {
                        const snapBill = await t.get(targetRef);
                        // PAY-F07b: only the requested student's own bill in this school is credited (otherwise the funds go to the holding record).
                        if (snapBill.exists && !(0, financial_lifecycle_1.isInactiveFinancialRecord)(snapBill.data()) && String(((_a = snapBill.data()) === null || _a === void 0 ? void 0 : _a.schoolId) || '') === schoolId
                            && (!((_b = snapBill.data()) === null || _b === void 0 ? void 0 : _b.studentId) || String((_c = snapBill.data()) === null || _c === void 0 ? void 0 : _c.studentId) === String(req.studentId))) {
                            targetData = snapBill.data();
                        }
                        else {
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
                            createdAt: firestore_1.FieldValue.serverTimestamp(),
                        };
                        t.set(targetRef, targetData);
                    }
                    const newPaid = r2(Number(targetData.amountPaid || 0) + studentCreditAmount);
                    const nextStatus = (0, financial_lifecycle_1.computeAuthoritativeBillStatus)({
                        billedAmount: Number(targetData.billedAmount || 0),
                        amountPaid: newPaid,
                        waiverAmount: Number(targetData.waiverAmount || 0),
                    });
                    t.update(targetRef, { amountPaid: newPaid, status: nextStatus, lastPaymentDate: new Date(), lastPaymentId: receiptId });
                    t.set(targetRef.collection('payments').doc(`ONLINE-${safeRef}`), Object.assign({ id: receiptId, amount: studentCreditAmount, grossAmount,
                        processingFee,
                        expectedNetSettlement, currency: 'GHS', channel: String(verified.data.channel || 'mobile_money').toLowerCase(), method: 'Paystack MoMo', paidAt: verified.data.paid_at ? new Date(verified.data.paid_at) : new Date(), processedById: req.initiatedByUid || 'SYSTEM', processedByName: req.initiatedByName ? `${req.initiatedByName} (Recovered)` : 'Automated Recovery', schoolId, studentId: req.studentId, reference }, (() => {
                        const st = (0, term_utils_1.termStampOfRecord)(targetData);
                        return st ? { termId: st.termId, academicYear: st.academicYear } : {};
                    })()));
                    t.set(onlineTillRef, {
                        schoolId,
                        status: 'Open',
                        accountantId: 'SYSTEM',
                        accountantName: 'System (Online)',
                        currentBalance: firestore_1.FieldValue.increment(studentCreditAmount),
                        grossPaystackTotal: firestore_1.FieldValue.increment(grossAmount),
                        paystackFeesTotal: firestore_1.FieldValue.increment(processingFee),
                        expectedNetSettlementTotal: firestore_1.FieldValue.increment(expectedNetSettlement),
                        updatedAt: new Date(),
                    }, { merge: true });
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
                        postedAt: firestore_1.FieldValue.serverTimestamp(),
                        updatedAt: firestore_1.FieldValue.serverTimestamp(),
                    });
                    return true;
                });
                if (didPost)
                    posted++;
            }
            else if (['failed', 'abandoned', 'reversed'].includes(pStatus)) {
                await docSnap.ref.update({
                    providerStatus: pStatus === 'abandoned' ? 'expired' : 'failed',
                    // PAY-F07: a closed request leaves the recovery query (it would otherwise stay 'unposted' for ever and crowd out live ones).
                    postingStatus: 'not_applicable',
                    gatewayResponse: String(((_d = verified === null || verified === void 0 ? void 0 : verified.data) === null || _d === void 0 ? void 0 : _d.gateway_response) || pStatus),
                    recoveryAttempts: firestore_1.FieldValue.increment(1),
                    lastRecoveryAt: firestore_1.FieldValue.serverTimestamp(),
                    updatedAt: firestore_1.FieldValue.serverTimestamp(),
                });
                resolvedTerminal++;
            }
            else {
                // PAY-F11: If Paystack reports reference not found AND request is past expiresAt + 30 min grace
                // (or createdAt + 60 min fallback), close it cleanly as expired/not_applicable so never-dispatched
                // requests do not permanently block students or stay in the recovery sweep forever.
                const msg = String((verified === null || verified === void 0 ? void 0 : verified.message) || ((_e = verified === null || verified === void 0 ? void 0 : verified.data) === null || _e === void 0 ? void 0 : _e.message) || '').trim().toLowerCase();
                const code = String((verified === null || verified === void 0 ? void 0 : verified.code) || ((_f = verified === null || verified === void 0 ? void 0 : verified.data) === null || _f === void 0 ? void 0 : _f.code) || '').trim().toLowerCase();
                const isNotFound = !pStatus &&
                    (verified === null || verified === void 0 ? void 0 : verified.status) === false &&
                    (code === 'transaction_not_found' ||
                        /not\s+found|does\s+not\s+exist|invalid\s+.*reference|no\s+transaction/i.test(msg));
                const expiresMs = typeof req.expiresAt === 'string'
                    ? Date.parse(req.expiresAt)
                    : typeof ((_g = req.expiresAt) === null || _g === void 0 ? void 0 : _g.toMillis) === 'function'
                        ? req.expiresAt.toMillis()
                        : NaN;
                const createdMs = typeof req.createdAt === 'string'
                    ? Date.parse(req.createdAt)
                    : typeof ((_h = req.createdAt) === null || _h === void 0 ? void 0 : _h.toMillis) === 'function'
                        ? req.createdAt.toMillis()
                        : NaN;
                const nowMs = Date.now();
                const pastGrace = Number.isFinite(expiresMs)
                    ? nowMs >= expiresMs + 30 * 60 * 1000
                    : Number.isFinite(createdMs)
                        ? nowMs >= createdMs + 60 * 60 * 1000
                        : false;
                if (isNotFound && pastGrace) {
                    await docSnap.ref.update({
                        providerStatus: 'expired',
                        postingStatus: 'not_applicable',
                        expiredReason: 'provider_reference_not_found_past_grace',
                        gatewayResponse: `${String((verified === null || verified === void 0 ? void 0 : verified.message) || 'Reference not found at Paystack')} (closed past expiry grace — PAY-F11)`,
                        recoveryAttempts: firestore_1.FieldValue.increment(1),
                        lastRecoveryAt: firestore_1.FieldValue.serverTimestamp(),
                        updatedAt: firestore_1.FieldValue.serverTimestamp(),
                    });
                    resolvedTerminal++;
                }
                else {
                    await docSnap.ref.update({
                        recoveryAttempts: firestore_1.FieldValue.increment(1),
                        lastRecoveryAt: firestore_1.FieldValue.serverTimestamp(),
                        updatedAt: firestore_1.FieldValue.serverTimestamp(),
                    });
                    stillPending++;
                }
            }
        }
        catch (_j) {
            errors++;
        }
    }
    return { checked, posted, resolvedTerminal, stillPending, backlogRemaining, errors };
}
exports.recoverPendingPaystackPayments = (0, scheduler_1.onSchedule)({ schedule: 'every 10 minutes', timeZone: 'Africa/Accra', memory: '256MiB', timeoutSeconds: 120 }, async () => {
    const res = await runBoundedPaystackRecoverySweep(25);
    console.log('[PaystackRecovery] Sweep completed:', JSON.stringify(res));
});
//# sourceMappingURL=paystack-recovery.js.map