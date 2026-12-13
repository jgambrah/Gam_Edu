"use strict";
/**
 * Single authoritative source of truth for GAM EDU financial record & payment lifecycle
 * predicates, shared across both Cloud Functions (`functions/src/*`) and the Next.js app
 * (`src/lib/financial-lifecycle.ts`).
 *
 * Enforces:
 *  - AUD-FIN-40: Pending reversal requests NEVER alter recognised balances or hide bills/receipts.
 *  - AUD-FIN-39: `voided === true` and completed Reversed/Void/Voided/Cancelled/Canceled statuses
 *    are excluded identically across every ledger, Term Bill, statement, allocator, and aggregator.
 *  - AUD-FIN-34: Opening balances / brought-forward arrears are classified consistently everywhere.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.INACTIVE_PAYMENT_STATUSES = exports.INACTIVE_BILL_STATUSES = void 0;
exports.normalizeFinancialStatus = normalizeFinancialStatus;
exports.isInactiveObligationStatus = isInactiveObligationStatus;
exports.isInactiveFinancialRecord = isInactiveFinancialRecord;
exports.isInactivePaymentRecord = isInactivePaymentRecord;
exports.hasPendingReversalRequest = hasPendingReversalRequest;
exports.isOpeningBalanceRecord = isOpeningBalanceRecord;
exports.computeAuthoritativeBillStatus = computeAuthoritativeBillStatus;
exports.INACTIVE_BILL_STATUSES = new Set([
    'reversed',
    'void',
    'voided',
    'cancelled',
    'canceled',
]);
exports.INACTIVE_PAYMENT_STATUSES = new Set([
    'reversed',
    'void',
    'voided',
    'cancelled',
    'canceled',
]);
function normalizeFinancialStatus(status) {
    return String(status || '').trim().toLowerCase();
}
/**
 * True ONLY for completed terminal inactive statuses (Reversed, Void, Voided, Cancelled, Canceled).
 * Deliberately returns `false` for `Pending Reversal` (AUD-FIN-40).
 */
function isInactiveObligationStatus(status) {
    return exports.INACTIVE_BILL_STATUSES.has(normalizeFinancialStatus(status));
}
/**
 * True when a financial record (bill) is archived, explicitly voided (`voided === true`),
 * or in a completed inactive status (`Reversed`, `Void`, `Voided`, `Cancelled`, `Canceled`).
 *
 * A bill with a pending receipt-reversal request (`status === 'Pending Reversal'` or
 * `receiptReversalRequest.status === 'pending'`) remains ACTIVE at its current amounts (AUD-FIN-40).
 */
function isInactiveFinancialRecord(r) {
    if (!r || r.isArchived === true || r.voided === true)
        return true;
    return isInactiveObligationStatus(r.status);
}
/**
 * True when a payment/receipt document is archived, carry-forward, or in a completed inactive
 * status (`Reversed`, `Void`, `Voided`, `Cancelled`, `Canceled`).
 * A pending reversal request does NOT exclude the receipt from recognised collections (AUD-FIN-40).
 */
function isInactivePaymentRecord(p) {
    if (!p || p.isArchived === true || p.isCarryForward === true)
        return true;
    return exports.INACTIVE_PAYMENT_STATUSES.has(normalizeFinancialStatus(p.status));
}
/**
 * True when a bill has an active pending receipt-reversal request (either via the preferred
 * non-status `receiptReversalRequest` field or legacy `status === 'Pending Reversal'`).
 * Used to block concurrent edits/duplicate requests without altering recognised balances.
 */
function hasPendingReversalRequest(r) {
    if (!r)
        return false;
    if (r.receiptReversalRequest && String(r.receiptReversalRequest.status || '').toLowerCase() === 'pending') {
        return true;
    }
    return normalizeFinancialStatus(r.status) === 'pending reversal';
}
/**
 * True when a financial record represents a historical opening balance / brought-forward arrears
 * (AUD-FIN-34: counts in outstanding receivables & aging, NOT in current-period newly billed income).
 */
function isOpeningBalanceRecord(r) {
    if (!r)
        return false;
    if (r.isOpeningBalance === true || r.isCarryForward === true)
        return true;
    const t = String(r.type || '').trim().toLowerCase();
    return t === 'arrears b/f' || t === 'opening balance';
}
/**
 * Compute authoritative bill status strictly from financial amounts (AUD-FIN-39 / AUD-FIN-41).
 */
function computeAuthoritativeBillStatus(params) {
    var _a;
    const billed = Number(params.billedAmount) || 0;
    const paid = Number(params.amountPaid) || 0;
    const waived = Number(params.waiverAmount) || 0;
    const settled = paid + waived;
    if (billed - settled <= 0.009)
        return 'Paid';
    if (settled > 0.009)
        return 'Partially Paid';
    const now = (_a = params.nowMs) !== null && _a !== void 0 ? _a : Date.now();
    if (params.dueDateMs && Number.isFinite(params.dueDateMs) && params.dueDateMs < now) {
        return 'Overdue';
    }
    return 'Unpaid';
}
//# sourceMappingURL=financial-lifecycle.js.map