"use strict";
/**
 * term-utils — the ONE definition of "which term is this?" for the whole app.
 *
 * Pure functions only (no Firebase imports), so the Next.js app (client + server) and the Cloud
 * Functions share exactly the same logic. The web app re-exports this file from `src/lib/term.ts`.
 *
 * The school profile (Admin → School Profile) is the source of truth. It stores, on both
 * `schools/{schoolId}` and `schoolSettings/{schoolId}`:
 *   academicYear: "2025-2026"          term: "First Term" | "Second Term" | "Third Term"
 *   termStartDate / termEndDate / nextTermDate: "yyyy-MM-dd"
 *
 * Every bill and payment is stamped with:
 *   termId:       "2025-2026_T1"   (canonical, used for queries and the rollover)
 *   academicYear: "2025-2026"
 *   term:         "First Term"
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizeYear = normalizeYear;
exports.termNumber = termNumber;
exports.termLabel = termLabel;
exports.buildTermId = buildTermId;
exports.parseTermId = parseTermId;
exports.makeTermStamp = makeTermStamp;
exports.stampFromTermId = stampFromTermId;
exports.currentTermFromProfile = currentTermFromProfile;
exports.nextTermStamp = nextTermStamp;
exports.termStampOfRecord = termStampOfRecord;
exports.dayKeyOf = dayKeyOf;
exports.isCarriedBalanceRecord = isCarriedBalanceRecord;
exports.isBillDueInUpcomingTerm = isBillDueInUpcomingTerm;
exports.isBillRaisedAfterTermEnd = isBillRaisedAfterTermEnd;
exports.classifyRecordForRollover = classifyRecordForRollover;
exports.defaultBillingTerm = defaultBillingTerm;
exports.compareTermIds = compareTermIds;
exports.academicYearVariantsForStamp = academicYearVariantsForStamp;
exports.termVariantsForStamp = termVariantsForStamp;
const TERM_LABELS = {
    1: 'First Term',
    2: 'Second Term',
    3: 'Third Term',
};
/** "2025/2026", "2025 - 2026", "2025" → "2025-2026". Returns '' when it cannot be read. */
function normalizeYear(value) {
    if (value === null || value === undefined)
        return '';
    const s = String(value).trim();
    if (!s)
        return '';
    const pair = s.match(/(\d{4})\s*[\/-]\s*(\d{4})/);
    if (pair)
        return `${pair[1]}-${pair[2]}`;
    const single = s.match(/^(\d{4})$/);
    if (single) {
        const y = parseInt(single[1], 10);
        return `${y}-${y + 1}`;
    }
    return '';
}
/** "First Term", "Term 1", "1st term", "T1", "term-1" → 1. Returns null when it cannot be read. */
function termNumber(value) {
    if (value === null || value === undefined)
        return null;
    const s = String(value).trim().toLowerCase();
    if (!s)
        return null;
    // A canonical id such as "2025-2026_T2": read the part after the underscore.
    const canon = s.match(/_t([123])$/);
    if (canon)
        return Number(canon[1]);
    if (/\bfirst\b|\b1st\b/.test(s))
        return 1;
    if (/\bsecond\b|\b2nd\b/.test(s))
        return 2;
    if (/\bthird\b|\b3rd\b/.test(s))
        return 3;
    const digit = s.replace(/\d{4}\s*[\/-]\s*\d{4}/g, '').match(/[123]/);
    return digit ? Number(digit[0]) : null;
}
function termLabel(n) {
    return TERM_LABELS[n];
}
function buildTermId(academicYear, term) {
    const year = normalizeYear(academicYear);
    const n = termNumber(term);
    if (!year || !n)
        return '';
    return `${year}_T${n}`;
}
function parseTermId(termId) {
    const m = String(termId || '').match(/^(\d{4}-\d{4})_T([123])$/);
    if (!m)
        return null;
    return { academicYear: m[1], termNumber: Number(m[2]) };
}
/** Full stamp from a year + term. Returns null when either part is missing/unreadable. */
function makeTermStamp(academicYear, term) {
    const year = normalizeYear(academicYear);
    const n = termNumber(term);
    if (!year || !n)
        return null;
    return { termId: `${year}_T${n}`, academicYear: year, term: TERM_LABELS[n] };
}
function stampFromTermId(termId) {
    const p = parseTermId(termId);
    return p ? { termId: `${p.academicYear}_T${p.termNumber}`, academicYear: p.academicYear, term: TERM_LABELS[p.termNumber] } : null;
}
/**
 * The school's CURRENT term, read from the school profile document (`schools/{id}`) or its mirror
 * (`schoolSettings/{id}`). The human-entered `term` field wins over legacy `currentTermId` values
 * (some of which are free text such as "Term 1-next").
 */
function currentTermFromProfile(profile) {
    if (!profile)
        return null;
    const year = profile.academicYear || profile.activeAcademicYear;
    const term = profile.term || profile.currentTerm || profile.activeTerm;
    return makeTermStamp(year, term) || stampFromTermId(profile.currentTermId);
}
/** First → Second → Third → First of the following academic year. */
function nextTermStamp(current) {
    const n = termNumber(current.term) || 1;
    if (n < 3)
        return makeTermStamp(current.academicYear, n + 1);
    const start = parseInt(current.academicYear.slice(0, 4), 10) + 1;
    return makeTermStamp(`${start}-${start + 1}`, 1);
}
/**
 * The term a single bill/payment belongs to: its own stamp when it has one, otherwise its legacy
 * `academicYear` + `term` fields. Returns null when the record carries no usable term information
 * (e.g. daily canteen bills created before stamping existed).
 */
function termStampOfRecord(r) {
    if (!r)
        return null;
    return stampFromTermId(r.termId) || makeTermStamp(r.academicYear, r.term);
}
// ── Bills raised before the school re-opens ─────────────────────────────────────────────────────────
// Schools send next term's bills during the vacation, while the School Profile still points at the term
// that is closing. These helpers decide which term such a bill belongs to.
/** A date-only "yyyy-MM-dd" for a Firestore Timestamp, Date, {seconds} or date string; '' when unreadable. */
function dayKeyOf(value) {
    if (value === null || value === undefined || value === '')
        return '';
    let ms = NaN;
    const v = value;
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()))
        return v.trim();
    if (typeof (v === null || v === void 0 ? void 0 : v.toMillis) === 'function')
        ms = v.toMillis();
    else if (typeof (v === null || v === void 0 ? void 0 : v.seconds) === 'number')
        ms = v.seconds * 1000;
    else if (v instanceof Date)
        ms = v.getTime();
    else
        ms = new Date(v).getTime();
    if (!Number.isFinite(ms))
        return '';
    // +12h: a date picked at local midnight east of UTC is stored a few hours before UTC midnight.
    return new Date(ms + 12 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
/** A balance carried from an earlier term (Arrears / Credit Brought Forward, opening balance). */
function isCarriedBalanceRecord(r) {
    return (r === null || r === void 0 ? void 0 : r.isCarryForward) === true || (r === null || r === void 0 ? void 0 : r.isOpeningBalance) === true || (r === null || r === void 0 ? void 0 : r.category) === 'Arrears' ||
        /brought forward|opening balance|arrears/i.test(`${(r === null || r === void 0 ? void 0 : r.title) || ''} ${(r === null || r === void 0 ? void 0 : r.description) || ''}`);
}
/**
 * Supplementary evidence only: an open bill due on or after the re-opening date (`nextTermStartDate`,
 * "yyyy-MM-dd"). It never decides a bill's term on its own: an outgoing-term bill may legitimately be
 * given a later due date. The rollover uses it to flag ambiguous records for review.
 */
function isBillDueInUpcomingTerm(r, nextTermStartDate) {
    const start = dayKeyOf(nextTermStartDate);
    if (!start || !r || isCarriedBalanceRecord(r))
        return false;
    const due = dayKeyOf(r.dueDate);
    return !!due && due >= start;
}
/**
 * True when a bill was raised after the closing term ended (during the vacation) but is not due in the
 * new term. It may be next term's bill stamped with the old term; the rollover lists it for review.
 */
function isBillRaisedAfterTermEnd(r, termEndDate) {
    const end = dayKeyOf(termEndDate);
    if (!end || !r || isCarriedBalanceRecord(r))
        return false;
    if (/\(daily\)/i.test(String(r.type || '')))
        return false; // daily levies follow attendance dates
    const created = dayKeyOf(r.createdAt);
    return !!created && created > end;
}
/**
 * How the end-of-term rollover treats one open record when `closing` closes.
 *
 * The academic period a bill was created for (its termId / academicYear + term) is AUTHORITATIVE:
 *  - stamped with a LATER term than the one closing → 'keep' (an upcoming-term bill prepared in advance; it is
 *    left untouched whatever its due date, and whether or not a re-opening date is set);
 *  - stamped with the closing term or an earlier one → 'carry' (its balance goes into the brought-forward
 *    figure, even if its due date was extended past re-opening);
 *  - no usable stamp (legacy) → 'carry', as before.
 * Dates are only supplementary evidence: they add review reasons, never change the action.
 */
function classifyRecordForRollover(r, closing, calendar) {
    const stamp = termStampOfRecord(r);
    if (stamp && compareTermIds(stamp.termId, closing.termId) > 0) {
        return { action: 'keep', stamp, reviewReasons: [] };
    }
    const reviewReasons = [];
    if (!isCarriedBalanceRecord(r)) {
        // Raised during the vacation, or due after re-opening, yet stamped with the closing term (or with no
        // term at all): possibly next term's bill created before the "Bill for" choice existed. Only a person
        // can tell, so it is listed — never moved automatically. Legacy bills dated inside the term are not listed.
        const raisedLate = isBillRaisedAfterTermEnd(r, calendar === null || calendar === void 0 ? void 0 : calendar.termEndDate);
        const dueLate = isBillDueInUpcomingTerm(r, calendar === null || calendar === void 0 ? void 0 : calendar.nextTermDate);
        if (!stamp && (raisedLate || dueLate))
            reviewReasons.push('no-term-stamp');
        if (raisedLate) {
            reviewReasons.push('raised-after-term-end');
            if (dueLate)
                reviewReasons.push('due-on-or-after-reopening');
        }
        else if (!stamp && dueLate) {
            reviewReasons.push('due-on-or-after-reopening');
        }
    }
    return { action: 'carry', stamp, reviewReasons };
}
/**
 * The term a NEW bill should be stamped with by default.
 * Once the current term has ended (its end date has passed) — or a re-opening date is set and today is
 * after the current term's end — new bills are most likely for the coming term, so the next term is the
 * default. `today` is "yyyy-MM-dd".
 */
function defaultBillingTerm(profile, today) {
    const current = currentTermFromProfile(profile);
    if (!current)
        return null;
    const end = dayKeyOf(profile === null || profile === void 0 ? void 0 : profile.termEndDate);
    const reopen = dayKeyOf(profile === null || profile === void 0 ? void 0 : profile.nextTermDate);
    if (end && today > end) {
        return { stamp: nextTermStamp(current), isNextTerm: true, dueDate: reopen || null };
    }
    return { stamp: current, isNextTerm: false, dueDate: null };
}
/** Order two canonical term ids. Negative when a is earlier. Unparseable ids sort first. */
function compareTermIds(a, b) {
    const pa = parseTermId(a);
    const pb = parseTermId(b);
    if (!pa && !pb)
        return 0;
    if (!pa)
        return -1;
    if (!pb)
        return 1;
    if (pa.academicYear !== pb.academicYear)
        return pa.academicYear < pb.academicYear ? -1 : 1;
    return pa.termNumber - pb.termNumber;
}
/**
 * Spelling variants an academic year may have been saved with (matches `src/lib/academic-match.ts`),
 * e.g. "2026-2027" -> ["2026-2027", "2026/2027", "2026 - 2027", "2026 / 2027", "2026/27", "2026-27"].
 */
function academicYearVariantsForStamp(year) {
    const raw = String(year || '').trim();
    if (!raw)
        return [];
    const out = new Set([raw]);
    const m = raw.match(/(\d{4})\s*[\/\\-]\s*(\d{2,4})/);
    if (m) {
        const a = m[1];
        const b = m[2].length === 2 ? `${a.slice(0, 2)}${m[2]}` : m[2];
        const bb = b.slice(-2);
        [`${a}-${b}`, `${a}/${b}`, `${a} - ${b}`, `${a} / ${b}`, `${a}/${bb}`, `${a}-${bb}`].forEach(v => out.add(v));
    }
    return Array.from(out).slice(0, 10);
}
/**
 * Spelling variants a term may have been saved with (matches `src/lib/academic-match.ts`),
 * e.g. "First Term" -> ["First Term", "Term 1", "1st Term", "first term", "term 1", "FIRST TERM", "T1"].
 */
function termVariantsForStamp(term) {
    const raw = String(term || '').trim();
    if (!raw)
        return [];
    const n = termNumber(raw);
    const words = { 1: ['First', '1st'], 2: ['Second', '2nd'], 3: ['Third', '3rd'] };
    const out = new Set([raw]);
    if (n && words[n]) {
        const [word, ord] = words[n];
        [`${word} Term`, `Term ${n}`, `${ord} Term`, `${word} term`.toLowerCase(), `term ${n}`, `${word} Term`.toUpperCase(), `T${n}`]
            .forEach(v => out.add(v));
    }
    return Array.from(out).slice(0, 10);
}
//# sourceMappingURL=term-utils.js.map