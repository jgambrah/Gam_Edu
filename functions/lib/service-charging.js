"use strict";
/**
 * Canteen and transport charging: which method applies to a student on a date, and at what rate.
 *
 * SINGLE SOURCE OF TRUTH shared by the dashboard (re-exported from `src/lib/service-charging.ts`) and Cloud
 * Functions (`daily-billing.ts`). Pure: callers load the data.
 *
 * Rate hierarchy (deterministic):
 *   1. an APPROVED student arrangement effective on the date (`serviceArrangements`): exemption, individual
 *      rate, or a percentage discount on the class / route / school rate;
 *   2. the class canteen rate (Class-Based pricing) or the student's transport route rate;
 *   3. the school default canteen rate (Flat pricing).
 * No valid rate → no charge, with a reason (never a guessed amount). Two approved arrangements that overlap on
 * the same date are a conflict → no automatic charge until an administrator resolves it.
 *
 * The amount is fixed when a bill is created (`billedAmount`, with `rateSource` / `arrangementId` for audit);
 * later rate, class or route changes never reprice existing bills.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.termlyServiceBillId = exports.dailyServiceBillId = void 0;
exports.isArrangementWellFormed = isArrangementWellFormed;
exports.arrangementOn = arrangementOn;
exports.defaultServiceMethod = defaultServiceMethod;
exports.resolveServiceCharge = resolveServiceCharge;
exports.legacyTermlyServiceBillIds = legacyTermlyServiceBillIds;
exports.isFixedTermCovered = isFixedTermCovered;
exports.planTermlyServiceBills = planTermlyServiceBills;
exports.decideDailyServiceCharges = decideDailyServiceCharges;
exports.rateAuditFields = rateAuditFields;
exports.overlappingArrangements = overlappingArrangements;
exports.arrangementDraftProblems = arrangementDraftProblems;
const round2 = (n) => Math.round(n * 100) / 100;
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
/** A positive, finite amount, or null. */
function amountOf(v) {
    const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
    return Number.isFinite(n) && n > 0 ? round2(n) : null;
}
function isArrangementWellFormed(a) {
    if (!a || typeof a !== 'object')
        return false;
    if (a.service !== 'canteen' && a.service !== 'transport')
        return false;
    if (a.method !== 'Daily' && a.method !== 'Term' && a.method !== 'Exempt')
        return false;
    if (typeof a.studentId !== 'string' || !a.studentId)
        return false;
    if (typeof a.effectiveFrom !== 'string' || !DAY_KEY.test(a.effectiveFrom))
        return false;
    if (a.effectiveTo != null && (typeof a.effectiveTo !== 'string' || !DAY_KEY.test(a.effectiveTo) || a.effectiveTo < a.effectiveFrom))
        return false;
    if (a.rate != null && !(typeof a.rate === 'number' && Number.isFinite(a.rate) && a.rate >= 0))
        return false;
    if (a.discountPercent != null && !(typeof a.discountPercent === 'number' && a.discountPercent > 0 && a.discountPercent <= 100))
        return false;
    return true;
}
/**
 * The approved arrangement in force for a student, service and date.
 * `conflict` when two or more approved arrangements cover the same date.
 */
function arrangementOn(arrangements, studentKeys, service, dayKey) {
    const keys = new Set((Array.isArray(studentKeys) ? studentKeys : [studentKeys]).filter(Boolean));
    const hits = [];
    for (const a of arrangements || []) {
        if (!isArrangementWellFormed(a))
            continue;
        if (a.status !== 'Approved' || a.service !== service || !keys.has(a.studentId))
            continue;
        if (dayKey < a.effectiveFrom)
            continue;
        if (a.effectiveTo && dayKey > a.effectiveTo)
            continue;
        hits.push(a);
    }
    if (hits.length > 1)
        return { arrangement: null, conflict: true };
    return { arrangement: hits[0] || null, conflict: false };
}
/** Charging method from the student's own settings (what the school did before arrangements existed). */
function defaultServiceMethod(student, service) {
    if (service === 'canteen') {
        if (student.usesCanteen === false)
            return 'None';
        const mode = student.canteenBillingMode;
        if (mode === 'None')
            return 'None';
        if (mode === 'Termly')
            return 'Term';
        return mode === 'Daily' || !mode ? 'Daily' : 'None';
    }
    if (student.usesBusService !== true)
        return 'None';
    if (student.transportBillingModel === 'Daily')
        return 'Daily';
    if (student.transportBillingModel === 'Termly')
        return 'Term';
    return 'None';
}
function baseRate(service, period, student, cfg) {
    if (service === 'canteen') {
        const c = cfg.canteen;
        if (!c)
            return { amount: null, source: null };
        const flat = (c.pricingModel || 'Flat') === 'Flat';
        if (flat)
            return { amount: amountOf(period === 'Daily' ? c.dailyRate : c.termlyRate), source: 'school' };
        const table = period === 'Daily' ? c.classRates : c.classTermlyRates;
        return { amount: amountOf(table === null || table === void 0 ? void 0 : table[student.classId || '']), source: 'class' };
    }
    const r = cfg.route;
    if (!r)
        return { amount: null, source: null };
    return { amount: amountOf(period === 'Daily' ? r.dailyRate : r.termlyRate), source: 'route' };
}
/**
 * Decide the method and amount for one student, service and date.
 * `period` asks for a specific charge type (the termly forms ask for 'Term', daily billing for 'Daily');
 * when the student's method differs, the result says so and charges nothing.
 */
function resolveServiceCharge(params) {
    var _a;
    const { service, period, student, dayKey, rates } = params;
    const keys = params.studentKeys && params.studentKeys.length ? params.studentKeys : [student.uid];
    const none = (method, reason, extra = {}) => (Object.assign({ service, method, amount: null, source: null, baseAmount: null, discountPercent: null, arrangementId: null, reason }, extra));
    const { arrangement, conflict } = arrangementOn(params.arrangements, keys, service, dayKey);
    if (conflict)
        return none('None', 'conflicting-arrangements');
    if (arrangement) {
        if (arrangement.method === 'Exempt')
            return none('None', 'exempt', { arrangementId: arrangement.id });
        const method = arrangement.method;
        if (method !== period)
            return none(method, method === 'Term' ? 'billed-by-fixed-term' : 'not-subscribed', { arrangementId: arrangement.id });
        const individual = typeof arrangement.rate === 'number' ? round2(arrangement.rate) : null;
        if (individual != null) {
            return individual > 0
                ? { service, method, amount: individual, source: 'student', baseAmount: individual, discountPercent: null, arrangementId: arrangement.id, reason: null }
                : none(method, 'exempt', { arrangementId: arrangement.id });
        }
        const base = baseRate(service, period, student, rates);
        if (base.amount == null)
            return none(method, 'no-rate', { arrangementId: arrangement.id });
        const pct = (_a = arrangement.discountPercent) !== null && _a !== void 0 ? _a : null;
        const amount = pct ? round2(base.amount * (1 - pct / 100)) : base.amount;
        if (amount <= 0)
            return none(method, 'exempt', { arrangementId: arrangement.id, baseAmount: base.amount, discountPercent: pct });
        return { service, method, amount, source: pct ? 'student' : base.source, baseAmount: base.amount, discountPercent: pct, arrangementId: arrangement.id, reason: null };
    }
    const method = defaultServiceMethod(student, service);
    if (method === 'None')
        return none('None', 'not-subscribed');
    if (method !== period)
        return none(method, method === 'Term' ? 'billed-by-fixed-term' : 'not-subscribed');
    const base = baseRate(service, period, student, rates);
    if (base.amount == null)
        return none(method, 'no-rate');
    return { service, method, amount: base.amount, source: base.source, baseAmount: base.amount, discountPercent: null, arrangementId: null, reason: null };
}
// ── Bill identities ─────────────────────────────────────────────────────────────────────────────────
const dailyServiceBillId = (service, studentUid, dateStr) => `${service}-${studentUid}-${dateStr}`;
exports.dailyServiceBillId = dailyServiceBillId;
/** Canonical id of a fixed-term service bill: one per student, service and academic term. */
const termlyServiceBillId = (service, studentUid, termId) => `${service}-termly-${studentUid}-${termId}`;
exports.termlyServiceBillId = termlyServiceBillId;
/**
 * Ids the termly forms used before the canonical id (raw year/term text with "/" and spaces replaced),
 * for the spellings a term is commonly written in. Checked so a re-run never bills a term twice.
 */
function legacyTermlyServiceBillIds(service, studentUid, academicYear, termNumber) {
    const years = new Set([academicYear, academicYear.replace('-', '/')]);
    const terms = [`Term ${termNumber}`, ['First', 'Second', 'Third'][termNumber - 1] + ' Term', `Term-${termNumber}`];
    const out = new Set();
    years.forEach(y => terms.forEach(t => out.add(`${service}-termly-${studentUid}-${y.replace(/[\/\s]/g, '-')}-${t.replace(/[\/\s]/g, '-')}`)));
    return Array.from(out);
}
/** A non-voided fixed-term bill for the service and term means the term is covered: no daily charges. */
function isFixedTermCovered(existing, candidateIds) {
    return candidateIds.some(id => {
        const b = existing.get(id);
        return !!b && b.voided !== true && (Number(b.billedAmount) || 0) > 0;
    });
}
/**
 * Plans fixed-term service bills. Never re-bills a student who already has this term's bill (canonical or
 * legacy id), never bills an exempt or daily-arrangement student, and never charges without a valid rate.
 * `overrideAmount` is the form's "flat amount for everyone" (treated as the school default; individual
 * arrangements still take precedence).
 */
function planTermlyServiceBills(params) {
    var _a;
    const plan = { create: [], skipped: [] };
    const arrangements = params.arrangements ? Array.from(params.arrangements) : [];
    for (const student of params.students) {
        if (!(student === null || student === void 0 ? void 0 : student.uid))
            continue;
        const ids = [(0, exports.termlyServiceBillId)(params.service, student.uid, params.termId),
            ...legacyTermlyServiceBillIds(params.service, student.uid, params.academicYear, params.termNumber)];
        if (ids.some(id => params.existingIds.has(id))) {
            plan.skipped.push({ studentUid: student.uid, reason: 'already-billed' });
            continue;
        }
        const keys = [student.uid, student.id, student.studentId].filter(Boolean);
        const override = amountOf(params.overrideAmount);
        const rates = override != null
            ? (params.service === 'canteen'
                ? { canteen: { pricingModel: 'Flat', termlyRate: override } }
                : { route: { termlyRate: override } })
            : params.ratesFor(student);
        const d = resolveServiceCharge({ service: params.service, period: 'Term', student, studentKeys: keys, dayKey: params.effectiveDay, arrangements, rates });
        if (d.amount == null || !d.source) {
            plan.skipped.push({ studentUid: student.uid, reason: d.reason || 'no-rate' });
            continue;
        }
        plan.create.push({
            studentUid: student.uid,
            billId: ids[0],
            amount: d.amount,
            source: override != null && d.source !== 'student' ? 'school' : d.source,
            baseAmount: (_a = d.baseAmount) !== null && _a !== void 0 ? _a : d.amount,
            discountPercent: d.discountPercent,
            arrangementId: d.arrangementId,
        });
    }
    return plan;
}
/**
 * The daily canteen and transport charges for one student on one day. A service is charged only when the
 * student uses it daily (own settings or an approved arrangement), the calendar allows it that day, it is
 * not paused, no fixed-term bill covers it, and a valid rate exists.
 */
function decideDailyServiceCharges(student, ctx) {
    const keys = [student.uid, student.id, student.studentId].filter(Boolean);
    const arrangements = ctx.arrangements ? Array.from(ctx.arrangements) : [];
    const decide = (service) => {
        var _a, _b;
        const d = resolveServiceCharge({ service, period: 'Daily', student, studentKeys: keys, dayKey: ctx.dayKey, arrangements, rates: ctx.rates });
        if (d.amount == null)
            return d;
        const stop = (reason) => (Object.assign(Object.assign({}, d), { amount: null, reason }));
        if ((_a = ctx.paused) === null || _a === void 0 ? void 0 : _a[service])
            return stop('paused');
        if (!ctx.dayServices[service])
            return stop('not-a-service-day');
        if ((_b = ctx.fixedTermCovered) === null || _b === void 0 ? void 0 : _b[service])
            return stop('covered-by-fixed-term');
        return d;
    };
    return { canteen: decide('canteen'), transport: decide('transport') };
}
/** Audit fields stored on a bill so its amount can be traced to the rate that applied when it was incurred. */
function rateAuditFields(d) {
    return Object.assign(Object.assign(Object.assign({ rateSource: d.source, rateApplied: d.amount }, (d.baseAmount != null && d.baseAmount !== d.amount ? { baseRate: d.baseAmount } : {})), (d.discountPercent ? { discountPercent: d.discountPercent } : {})), (d.arrangementId ? { arrangementId: d.arrangementId } : {}));
}
// ── Approval checks ─────────────────────────────────────────────────────────────────────────────────
/** Approved arrangements of the same student and service whose dates overlap the candidate's. */
function overlappingArrangements(arrangements, candidate) {
    const end = (a) => a.effectiveTo || '9999-12-31';
    const out = [];
    for (const a of arrangements) {
        if (!isArrangementWellFormed(a) || a.status !== 'Approved' || a.id === candidate.id)
            continue;
        if (a.studentId !== candidate.studentId || a.service !== candidate.service)
            continue;
        if (a.effectiveFrom <= end(candidate) && candidate.effectiveFrom <= end(a))
            out.push(a);
    }
    return out;
}
/** Plain-language problems with a draft arrangement; empty when it may be submitted. */
function arrangementDraftProblems(d) {
    const p = [];
    if (d.service !== 'canteen' && d.service !== 'transport')
        p.push('Choose canteen or transport.');
    if (d.method !== 'Daily' && d.method !== 'Term' && d.method !== 'Exempt')
        p.push('Choose daily, termly or exempt.');
    if (!d.effectiveFrom || !DAY_KEY.test(d.effectiveFrom))
        p.push('Enter the date it starts.');
    if (d.effectiveTo && (!DAY_KEY.test(d.effectiveTo) || (d.effectiveFrom && d.effectiveTo < d.effectiveFrom)))
        p.push('The end date must be on or after the start date.');
    if (d.method !== 'Exempt') {
        const hasRate = d.rate != null;
        const hasPct = d.discountPercent != null;
        if (hasRate && hasPct)
            p.push('Give either an individual rate or a discount, not both.');
        if (hasRate && !(typeof d.rate === 'number' && Number.isFinite(d.rate) && d.rate >= 0))
            p.push('The rate must be zero or more.');
        if (hasPct && !(typeof d.discountPercent === 'number' && d.discountPercent > 0 && d.discountPercent <= 100))
            p.push('The discount must be between 1 and 100%.');
    }
    if (!d.reason || String(d.reason).trim().length < 5)
        p.push('Give a reason (at least 5 characters).');
    return p;
}
//# sourceMappingURL=service-charging.js.map