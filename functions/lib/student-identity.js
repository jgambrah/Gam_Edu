"use strict";
/**
 * Financial identity resolution (BILL-17): which ONE student a financial record belongs to.
 *
 * Shared by the dashboard (re-exported from src/lib/student-identity.ts), the parent server action and the
 * end-of-term rollover, so every view attributes a record the same way.
 *
 * Policy
 *  - School scope: only students of the school are indexed, and a record of another school is never attributed.
 *  - Canonical identifiers first: the student's sign-in uid and document id. A record carrying a canonical id
 *    (studentUid, studentId or uid) belongs to that student, even if a legacy number on it points elsewhere.
 *  - Legacy identifiers (the school's student number `studentId`, `admissionNo`, `admissionNumber`) are used only
 *    when they identify exactly one student of the school. A number shared by two students is AMBIGUOUS, and a
 *    number that is also another student's canonical id is never used as a legacy match.
 *  - Ambiguous and unmatched records are never attributed to anyone: they are listed separately (with their
 *    totals) so they are neither counted twice nor silently dropped.
 *  - Each record is attributed at most once (by record id).
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.ownerKeyOf = ownerKeyOf;
exports.canonicalIdsOf = canonicalIdsOf;
exports.legacyKeysOf = legacyKeysOf;
exports.buildIdentityIndex = buildIdentityIndex;
exports.resolveRecordOwner = resolveRecordOwner;
exports.attributeRecords = attributeRecords;
exports.recordsOfStudent = recordsOfStudent;
exports.lookupKeysOf = lookupKeysOf;
exports.unresolvedRecordsFor = unresolvedRecordsFor;
exports.verifiedFinancialKeys = verifiedFinancialKeys;
const norm = (v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
/** The key a student's records are grouped under: the sign-in uid, else the document id. */
function ownerKeyOf(s) {
    return norm(s === null || s === void 0 ? void 0 : s.uid) || norm(s === null || s === void 0 ? void 0 : s.id);
}
function canonicalIdsOf(s) {
    return Array.from(new Set([norm(s === null || s === void 0 ? void 0 : s.uid), norm(s === null || s === void 0 ? void 0 : s.id)].filter(Boolean)));
}
function legacyKeysOf(s) {
    return Array.from(new Set([norm(s === null || s === void 0 ? void 0 : s.studentId), norm(s === null || s === void 0 ? void 0 : s.admissionNo), norm(s === null || s === void 0 ? void 0 : s.admissionNumber)].filter(Boolean)));
}
function buildIdentityIndex(students, schoolId) {
    const sid = norm(schoolId) || null;
    const canonical = new Map();
    const legacy = new Map();
    const keysByOwner = new Map();
    const seen = new Set();
    for (const s of students || []) {
        if (!s)
            continue;
        if (sid && norm(s.schoolId) && norm(s.schoolId) !== sid)
            continue; // another school's student
        const owner = ownerKeyOf(s);
        if (!owner || seen.has(owner))
            continue; // the same student listed twice
        seen.add(owner);
        const canon = canonicalIdsOf(s);
        const leg = legacyKeysOf(s);
        keysByOwner.set(owner, Array.from(new Set([...canon, ...leg])));
        for (const k of canon) {
            const prev = canonical.get(k);
            canonical.set(k, prev === undefined || prev === owner ? owner : null);
        }
        for (const k of leg) {
            const prev = legacy.get(k);
            legacy.set(k, prev === undefined || prev === owner ? owner : null);
        }
    }
    return { schoolId: sid, canonical, legacy, keysByOwner };
}
/** Which student a record belongs to (see the policy above). */
function resolveRecordOwner(record, index) {
    if (!record)
        return { status: 'unmatched' };
    if (index.schoolId && norm(record.schoolId) && norm(record.schoolId) !== index.schoolId)
        return { status: 'other-school' };
    // 1. Canonical identifiers. Two different canonical owners on one record = conflict.
    const canonKeys = [norm(record.studentUid), norm(record.studentId), norm(record.uid)].filter(Boolean);
    let canonOwner = null;
    for (const k of canonKeys) {
        if (!index.canonical.has(k))
            continue;
        const o = index.canonical.get(k);
        if (o === null)
            return { status: 'ambiguous', key: k };
        if (canonOwner && o !== canonOwner)
            return { status: 'ambiguous', key: k };
        canonOwner = o;
    }
    if (canonOwner)
        return { status: 'resolved', owner: canonOwner, via: 'canonical' };
    // 2. Legacy numbers: only a unique match counts, and never a number that is someone's canonical id.
    const legKeys = [norm(record.studentId), norm(record.admissionNumber), norm(record.admissionNo)].filter(Boolean);
    let legOwner = null;
    let ambiguousKey = null;
    for (const k of legKeys) {
        if (!index.legacy.has(k))
            continue;
        const o = index.legacy.get(k);
        if (o === null) {
            ambiguousKey = k;
            continue;
        }
        if (legOwner && o !== legOwner)
            return { status: 'ambiguous', key: k };
        legOwner = o;
    }
    if (ambiguousKey)
        return { status: 'ambiguous', key: ambiguousKey };
    if (legOwner)
        return { status: 'resolved', owner: legOwner, via: 'legacy' };
    return { status: 'unmatched' };
}
/** Attributes every record to at most one student (records without an id are de-duplicated by reference). */
function attributeRecords(records, index) {
    const byOwner = new Map();
    const ambiguous = [];
    const unmatched = [];
    const seenIds = new Set();
    const seenRefs = new Set();
    let legacyMatched = 0;
    for (const r of records || []) {
        if (!r)
            continue;
        if (r.id) {
            if (seenIds.has(r.id))
                continue;
            seenIds.add(r.id);
        }
        else {
            if (seenRefs.has(r))
                continue;
            seenRefs.add(r);
        }
        const res = resolveRecordOwner(r, index);
        if (res.status === 'resolved') {
            if (res.via === 'legacy')
                legacyMatched++;
            const list = byOwner.get(res.owner);
            if (list)
                list.push(r);
            else
                byOwner.set(res.owner, [r]);
        }
        else if (res.status === 'ambiguous')
            ambiguous.push(r);
        else if (res.status === 'unmatched')
            unmatched.push(r);
    }
    return { byOwner, ambiguous, unmatched, legacyMatched };
}
/** The records of one student (empty when the student is not in the index). */
function recordsOfStudent(student, records, index) {
    const owner = ownerKeyOf(student);
    if (!owner)
        return [];
    return (records || []).filter(r => {
        const res = resolveRecordOwner(r, index);
        return res.status === 'resolved' && res.owner === owner;
    }).filter((r, i, arr) => !r.id || arr.findIndex(x => x.id === r.id) === i);
}
/** Every identifier under which a student's bills may be filed (for queries; attribution still goes through the index). */
function lookupKeysOf(student, index) {
    const owner = ownerKeyOf(student);
    const all = [...canonicalIdsOf(student), ...legacyKeysOf(student)];
    if (!index)
        return Array.from(new Set(all));
    // Only keys that resolve to this student (an ambiguous number is not queried for one student).
    return Array.from(new Set(all.filter(k => index.canonical.get(k) === owner || index.legacy.get(k) === owner)));
}
/**
 * Records that MAY belong to this student but cannot be attributed (an identifier on them is shared with
 * another student). They are not counted for anyone; the student's balance is shown as not fully established.
 */
function unresolvedRecordsFor(student, records, index) {
    const mine = new Set([...canonicalIdsOf(student), ...legacyKeysOf(student)]);
    if (mine.size === 0)
        return [];
    return (records || []).filter((r) => {
        const ids = [norm(r === null || r === void 0 ? void 0 : r.studentUid), norm(r === null || r === void 0 ? void 0 : r.studentId), norm(r === null || r === void 0 ? void 0 : r.uid), norm(r === null || r === void 0 ? void 0 : r.admissionNumber), norm(r === null || r === void 0 ? void 0 : r.admissionNo)];
        if (!ids.some(k => k && mine.has(k)))
            return false;
        return resolveRecordOwner(r, index).status === 'ambiguous';
    });
}
/**
 * The identifiers under which money may be moved for this student (payment allocation, held credit): the
 * canonical ids, plus each legacy number that belongs to this student ALONE in the school — verified against
 * the student records, so credit can never move onto another student's bill through a shared number.
 */
async function verifiedFinancialKeys(student, find) {
    const owner = ownerKeyOf(student);
    if (!owner)
        return [];
    const out = new Set(canonicalIdsOf(student));
    for (const k of legacyKeysOf(student)) {
        if (out.has(k))
            continue;
        try {
            const hits = new Set();
            for (const field of ['id', 'uid', 'studentId', 'admissionNumber', 'admissionNo']) {
                (await find(field, k)).forEach(o => hits.add(o));
                if (hits.size > 1)
                    break;
            }
            if (hits.size === 1 && hits.has(owner))
                out.add(k);
        }
        catch ( /* unverifiable: not used */_a) { /* unverifiable: not used */ }
    }
    return Array.from(out);
}
//# sourceMappingURL=student-identity.js.map