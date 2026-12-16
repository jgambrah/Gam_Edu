"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listAcademicTerms = listAcademicTerms;
exports.planAcademicClose = planAcademicClose;
exports.executeAcademicClose = executeAcademicClose;
exports.relockAcademicTerm = relockAcademicTerm;
const app_1 = require("firebase-admin/app");
const firestore_1 = require("firebase-admin/firestore");
const term_utils_1 = require("./term-utils");
/**
 * END-OF-TERM ACADEMIC CLOSE (separate from the financial rollover)
 *
 * For one term it:
 *  1. Finds that term's academic records:
 *       - assessments, report-cards, behavioral_records — by their academicYear + term fields;
 *       - attendance — by date, between the term's start and end dates.
 *  2. Writes one attendance summary per student (attendance_summaries/att_summary_{school}_{student}_{term}).
 *  3. Freezes a copy of every report card (term_report_cards/term_report_card_{school}_{student}_{term}).
 *  4. Marks the records archived and read-only for that term (isArchived, closedInTermId). Nothing is deleted.
 *
 * Safety:
 *  - Dry run first (planAcademicClose) — counts per collection, report cards still in Draft, records that
 *    could not be placed in a term.
 *  - Refuses to close the CURRENT term before its end date has passed (teachers would lose their open term).
 *  - Repeatable: archiving and the summary / frozen-copy ids are deterministic.
 *  - One run at a time per school (lease).
 */
function getAdminDb() {
    const existingApps = (0, app_1.getApps)();
    const adminApp = existingApps.find(app => app.name === 'admin');
    if (adminApp)
        return (0, firestore_1.getFirestore)(adminApp);
    if (existingApps.length > 0)
        return (0, firestore_1.getFirestore)(existingApps[0]);
    const projectId = process.env.FIREBASE_PROJECT_ID;
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
    const privateKeyRaw = process.env.FIREBASE_PRIVATE_KEY;
    if (projectId && clientEmail && privateKeyRaw) {
        const app = (0, app_1.initializeApp)({
            credential: (0, app_1.cert)({ projectId, clientEmail, privateKey: privateKeyRaw.replace(/\\n/g, '\n').replace(/"/g, '') }),
        }, 'admin');
        return (0, firestore_1.getFirestore)(app);
    }
    return (0, firestore_1.getFirestore)((0, app_1.initializeApp)());
}
const TERM_FIELD_COLLECTIONS = ['assessments', 'report-cards', 'behavioral_records'];
const BATCH = 400;
const LEASE_MS = 15 * 60 * 1000;
const toMs = (v) => {
    if (!v)
        return 0;
    if (typeof v.toMillis === 'function')
        return v.toMillis();
    if (typeof v._seconds === 'number')
        return v._seconds * 1000;
    if (typeof v.seconds === 'number')
        return v.seconds * 1000;
    const t = new Date(v).getTime();
    return isNaN(t) ? 0 : t;
};
const dayStart = (s) => new Date(`${s}T00:00:00`).getTime();
const dayEnd = (s) => new Date(`${s}T23:59:59.999`).getTime();
async function readProfile(db, schoolId) {
    const [schoolSnap, settingsSnap] = await Promise.all([
        db.collection('schools').doc(schoolId).get(),
        db.collection('schoolSettings').doc(schoolId).get(),
    ]);
    return Object.assign(Object.assign({}, (settingsSnap.data() || {})), (schoolSnap.data() || {}));
}
/** Terms an admin can choose from: the current one and any whose finances were closed. */
async function listAcademicTerms(schoolId) {
    const db = getAdminDb();
    const profile = await readProfile(db, schoolId);
    const current = (0, term_utils_1.currentTermFromProfile)(profile);
    const termsSnap = await db.collection('schoolSettings').doc(schoolId).collection('terms').get();
    const closedAcademic = new Set(profile.academicClosedTermIds || []);
    const options = new Map();
    const today = Date.now();
    termsSnap.docs.forEach(d => {
        const st = (0, term_utils_1.stampFromTermId)(d.id);
        if (!st)
            return;
        const t = d.data();
        options.set(d.id, {
            termId: d.id, label: `${st.term} ${st.academicYear}`, startDate: t.startDate || null, endDate: t.endDate || null,
            isCurrent: false, academicClosed: closedAcademic.has(d.id) || !!t.academicClosedAt, canClose: true,
        });
    });
    if (current) {
        const ended = profile.termEndDate ? dayEnd(profile.termEndDate) < today : false;
        options.set(current.termId, {
            termId: current.termId, label: `${current.term} ${current.academicYear}`,
            startDate: profile.termStartDate || null, endDate: profile.termEndDate || null,
            isCurrent: true, academicClosed: closedAcademic.has(current.termId),
            canClose: ended,
            reason: ended ? undefined : 'This is the current term and its end date (School Profile) has not passed yet.',
        });
    }
    return Array.from(options.values()).sort((a, b) => (a.termId < b.termId ? 1 : -1));
}
async function resolveTerm(db, schoolId, termId) {
    const term = (0, term_utils_1.stampFromTermId)(termId);
    if (!term)
        throw new Error(`Unknown term ${termId}.`);
    const profile = await readProfile(db, schoolId);
    const current = (0, term_utils_1.currentTermFromProfile)(profile);
    const histSnap = await db.collection('schoolSettings').doc(schoolId).collection('terms').doc(termId).get();
    const hist = histSnap.exists ? histSnap.data() : {};
    const isCurrent = (current === null || current === void 0 ? void 0 : current.termId) === termId;
    const startDate = isCurrent ? (profile.termStartDate || null) : (hist.startDate || null);
    const endDate = isCurrent ? (profile.termEndDate || null) : (hist.endDate || null);
    let canClose = true;
    let reason = null;
    if (isCurrent && !(endDate && dayEnd(endDate) < Date.now())) {
        canClose = false;
        reason = 'This is the current term and its end date (School Profile) has not passed yet.';
    }
    return { term, startDate, endDate, isCurrent, canClose, reason, profile };
}
/** Records belonging to the term, per collection. */
async function collectRecords(db, schoolId, term, startDate, endDate) {
    const byCol = {};
    const unplaced = {};
    for (const col of TERM_FIELD_COLLECTIONS) {
        const snap = await db.collection(col).where('schoolId', '==', schoolId).get();
        byCol[col] = [];
        unplaced[col] = 0;
        snap.docs.forEach(d => {
            const r = d.data();
            const st = (0, term_utils_1.termStampOfRecord)(r) || (0, term_utils_1.makeTermStamp)(r.academicYearId || r.year, r.semester);
            if (!st) {
                unplaced[col]++;
                return;
            }
            if (st.termId === term.termId)
                byCol[col].push(d);
        });
    }
    byCol.attendance = [];
    let attendanceSkippedReason = null;
    if (startDate && endDate) {
        const from = dayStart(startDate);
        const to = dayEnd(endDate);
        const seen = new Map();
        const inRange = (d) => {
            const r = d.data();
            const ms = toMs(r.date) || (r.dateStr ? dayStart(r.dateStr) : 0);
            return ms >= from && ms <= to;
        };
        try {
            // Uses the existing (schoolId, date) index: reads only the term's days.
            const snap = await db.collection('attendance')
                .where('schoolId', '==', schoolId)
                .where('date', '>=', new Date(from))
                .where('date', '<=', new Date(to))
                .get();
            snap.docs.forEach(d => seen.set(d.id, d));
        }
        catch (e) {
            console.warn('[academic close] Date-range attendance query failed; scanning all attendance instead:', e);
            const snap = await db.collection('attendance').where('schoolId', '==', schoolId).get();
            snap.docs.filter(inRange).forEach(d => seen.set(d.id, d));
        }
        // Records already closed for this term (e.g. re-lock after a correction window), whatever their date.
        const closedSnap = await db.collection('attendance').where('schoolId', '==', schoolId).where('closedInTermId', '==', term.termId).get();
        closedSnap.docs.forEach(d => seen.set(d.id, d));
        byCol.attendance = Array.from(seen.values());
    }
    else {
        attendanceSkippedReason = 'The term start and end dates are not known, so attendance was not included. Set them in School Profile before closing the current term.';
    }
    return { byCol, unplaced, attendanceSkippedReason };
}
async function planAcademicClose(schoolId, termId) {
    const db = getAdminDb();
    const { term, startDate, endDate, canClose, reason } = await resolveTerm(db, schoolId, termId);
    const { byCol, unplaced, attendanceSkippedReason } = await collectRecords(db, schoolId, term, startDate, endDate);
    const counts = {};
    const alreadyArchived = {};
    Object.entries(byCol).forEach(([col, docs]) => {
        counts[col] = docs.length;
        alreadyArchived[col] = docs.filter(d => d.data().isArchived === true).length;
    });
    const draftReportCards = byCol['report-cards'].filter(d => (d.data().status || 'Draft') === 'Draft').length;
    const studentsWithAttendance = new Set(byCol.attendance.map(d => d.data().studentId).filter(Boolean)).size;
    return {
        schoolId, term, startDate, endDate, counts, alreadyArchived, draftReportCards, studentsWithAttendance,
        attendanceSkippedReason, unplacedRecords: unplaced, canClose, reason,
    };
}
async function commitChunks(db, ops) {
    for (let i = 0; i < ops.length; i += BATCH) {
        const batch = db.batch();
        ops.slice(i, i + BATCH).forEach(fn => fn(batch));
        await batch.commit();
    }
}
async function executeAcademicClose(schoolId, termId, performedBy = 'Admin', options) {
    var _a, _b, _c;
    const db = (options === null || options === void 0 ? void 0 : options.db) || getAdminDb();
    const { term, startDate, endDate, canClose, reason, profile } = await resolveTerm(db, schoolId, termId);
    if (!canClose)
        throw new Error(reason || 'This term cannot be closed yet.');
    const lockRef = db.collection('schoolSettings').doc(schoolId).collection('terms').doc(termId);
    const claimed = await db.runTransaction(async (tx) => {
        var _a, _b, _c, _d;
        const snap = await tx.get(lockRef);
        const lease = (_d = (_c = (_b = (_a = snap.data()) === null || _a === void 0 ? void 0 : _a.academicCloseLeaseUntil) === null || _b === void 0 ? void 0 : _b.toMillis) === null || _c === void 0 ? void 0 : _c.call(_b)) !== null && _d !== void 0 ? _d : 0;
        if (lease > Date.now())
            return false;
        tx.set(lockRef, Object.assign(Object.assign({}, term), { academicCloseLeaseUntil: new Date(Date.now() + LEASE_MS) }), { merge: true });
        return true;
    });
    if (!claimed)
        throw new Error('An academic close for this term is already running. Try again in a few minutes.');
    try {
        const { byCol } = await collectRecords(db, schoolId, term, startDate, endDate);
        const ops = [];
        // 0. ACAD-03 (H2) / ACAD-20 / ACAD-21: Persist immutable locked historical configuration revision for this closed period.
        // Derive provenance from the actual frozen report cards first, then prior locked config, and ONLY fall back to
        // live schoolSettings when neither exists. Never overwrite a prior historical_locked period's original provenance
        // with changed live settings, and never fabricate 'average' when no ranking policy was configured.
        const periodConfigId = `${schoolId}__${term.termId}`;
        const periodConfigRef = db.collection('academicPeriodConfigs').doc(periodConfigId);
        const [existingCfgSnap, classesSnap] = await Promise.all([
            periodConfigRef.get().catch(() => null),
            db.collection('classes').where('schoolId', '==', schoolId).get().catch(() => null),
        ]);
        const existingCfg = (existingCfgSnap === null || existingCfgSnap === void 0 ? void 0 : existingCfgSnap.exists) ? (existingCfgSnap.data() || null) : null;
        const prevVersion = Number((existingCfg === null || existingCfg === void 0 ? void 0 : existingCfg.configVersion) || 0);
        const nextConfigVersion = prevVersion + 1;
        const periodConfigRevisionId = `rev_${String(nextConfigVersion).padStart(4, '0')}`;
        const nowIso = new Date().toISOString();
        // Inspect embedded provenance on the actual report cards being frozen for this term.
        const cardWeightPairs = new Map();
        let cardGradingSystem = null;
        let cardRankingPolicy = null;
        let cardAbsencePolicy = null;
        let cardAggregationPolicy = null;
        let cardRosterBasis = null;
        byCol['report-cards'].forEach(d => {
            const r = d.data() || {};
            if (typeof r.caWeight === 'number' && Number.isFinite(r.caWeight) && typeof r.examWeight === 'number' && Number.isFinite(r.examWeight)) {
                cardWeightPairs.set(`${r.caWeight}/${r.examWeight}`, { caWeight: r.caWeight, examWeight: r.examWeight });
            }
            if (!cardGradingSystem && Array.isArray(r.gradingSystem) && r.gradingSystem.length > 0) {
                cardGradingSystem = r.gradingSystem;
            }
            if (!cardRankingPolicy && typeof r.rankingPolicy === 'string' && r.rankingPolicy.trim()) {
                cardRankingPolicy = r.rankingPolicy.trim();
            }
            if (!cardAbsencePolicy && typeof r.absencePolicy === 'string' && r.absencePolicy.trim()) {
                cardAbsencePolicy = r.absencePolicy.trim();
            }
            if (!cardAggregationPolicy && typeof r.aggregationPolicy === 'string' && r.aggregationPolicy.trim()) {
                cardAggregationPolicy = r.aggregationPolicy.trim();
            }
            if (!cardRosterBasis && typeof r.rosterBasis === 'string' && r.rosterBasis.trim()) {
                cardRosterBasis = r.rosterBasis.trim();
            }
        });
        const hasProvenanceConflict = cardWeightPairs.size > 1;
        const unanimousCardWeights = cardWeightPairs.size === 1 ? [...cardWeightPairs.values()][0] : null;
        const priorLockedWeights = (existingCfg === null || existingCfg === void 0 ? void 0 : existingCfg.state) === 'historical_locked' &&
            typeof ((_a = existingCfg === null || existingCfg === void 0 ? void 0 : existingCfg.defaultWeights) === null || _a === void 0 ? void 0 : _a.caWeight) === 'number' &&
            typeof ((_b = existingCfg === null || existingCfg === void 0 ? void 0 : existingCfg.defaultWeights) === null || _b === void 0 ? void 0 : _b.examWeight) === 'number'
            ? { caWeight: existingCfg.defaultWeights.caWeight, examWeight: existingCfg.defaultWeights.examWeight }
            : null;
        const liveCa = typeof (profile === null || profile === void 0 ? void 0 : profile.caWeight) === 'number' && Number.isFinite(profile.caWeight) ? profile.caWeight : 30;
        const liveExam = typeof (profile === null || profile === void 0 ? void 0 : profile.examWeight) === 'number' && Number.isFinite(profile.examWeight) ? profile.examWeight : (100 - liveCa);
        let defaultCa;
        let defaultExam;
        let provenanceSource;
        if (hasProvenanceConflict) {
            // Do not fabricate clean weights when issued cards conflict; preserve prior locked if available, else flag conflict.
            defaultCa = priorLockedWeights ? priorLockedWeights.caWeight : liveCa;
            defaultExam = priorLockedWeights ? priorLockedWeights.examWeight : liveExam;
            provenanceSource = 'conflicting_cards';
        }
        else if (unanimousCardWeights) {
            defaultCa = unanimousCardWeights.caWeight;
            defaultExam = unanimousCardWeights.examWeight;
            provenanceSource = 'frozen_cards';
        }
        else if (priorLockedWeights) {
            defaultCa = priorLockedWeights.caWeight;
            defaultExam = priorLockedWeights.examWeight;
            provenanceSource = 'prior_locked_config';
        }
        else {
            defaultCa = liveCa;
            defaultExam = liveExam;
            provenanceSource = 'live_school_settings';
        }
        const classOverrides = (existingCfg === null || existingCfg === void 0 ? void 0 : existingCfg.classOverrides) && typeof existingCfg.classOverrides === 'object'
            ? Object.assign({}, existingCfg.classOverrides) : {};
        if (!priorLockedWeights) {
            ((classesSnap === null || classesSnap === void 0 ? void 0 : classesSnap.docs) || []).forEach(cd => {
                const c = cd.data() || {};
                if ((typeof c.caWeight === 'number' && Number.isFinite(c.caWeight)) || (typeof c.examWeight === 'number' && Number.isFinite(c.examWeight))) {
                    const cw = typeof c.caWeight === 'number' && Number.isFinite(c.caWeight) ? c.caWeight : (100 - Number(c.examWeight));
                    const ew = typeof c.examWeight === 'number' && Number.isFinite(c.examWeight) ? c.examWeight : (100 - cw);
                    classOverrides[cd.id] = Object.assign(Object.assign({ caWeight: cw, examWeight: ew }, (typeof c.midTermCaWeight === 'number' ? { midTermCaWeight: c.midTermCaWeight } : {})), (typeof c.midTermExamWeight === 'number' ? { midTermExamWeight: c.midTermExamWeight } : {}));
                }
            });
        }
        const resolvedGradingSystem = cardGradingSystem ||
            (Array.isArray(existingCfg === null || existingCfg === void 0 ? void 0 : existingCfg.gradingSystem) && existingCfg.gradingSystem.length > 0 ? existingCfg.gradingSystem : null) ||
            (Array.isArray(profile === null || profile === void 0 ? void 0 : profile.gradingSystem) && profile.gradingSystem.length > 0 ? profile.gradingSystem : []);
        // ACAD-21: Record 'unspecified' rather than fabricating 'average' when no ranking policy was configured.
        const resolvedRankingPolicy = cardRankingPolicy ||
            ((existingCfg === null || existingCfg === void 0 ? void 0 : existingCfg.rankingPolicy) && existingCfg.rankingPolicy !== 'unspecified' ? existingCfg.rankingPolicy : null) ||
            (typeof (profile === null || profile === void 0 ? void 0 : profile.rankingPolicy) === 'string' && profile.rankingPolicy.trim() ? profile.rankingPolicy.trim() : null) ||
            'unspecified';
        const lockedConfigPayload = Object.assign(Object.assign({ id: periodConfigId, schoolId, academicYear: term.academicYear, term: term.term, termId: term.termId, configVersion: nextConfigVersion, latestRevisionId: periodConfigRevisionId, initialLockedRevisionId: (existingCfg === null || existingCfg === void 0 ? void 0 : existingCfg.initialLockedRevisionId) || periodConfigRevisionId, initialLockedWeights: (existingCfg === null || existingCfg === void 0 ? void 0 : existingCfg.initialLockedWeights) || { caWeight: defaultCa, examWeight: defaultExam }, state: 'historical_locked', provenanceSource,
            hasProvenanceConflict, roundingPolicy: 'half_up_component', rankingPolicy: resolvedRankingPolicy, tieMethod: 'standard_competition', aggregationPolicy: cardAggregationPolicy || (existingCfg === null || existingCfg === void 0 ? void 0 : existingCfg.aggregationPolicy) || (profile === null || profile === void 0 ? void 0 : profile.aggregationPolicy) || 'legacy_hybrid', absencePolicy: cardAbsencePolicy || (existingCfg === null || existingCfg === void 0 ? void 0 : existingCfg.absencePolicy) || (profile === null || profile === void 0 ? void 0 : profile.absencePolicy) || 'zero', completenessThresholdRatio: typeof (profile === null || profile === void 0 ? void 0 : profile.completenessThresholdRatio) === 'number'
                ? profile.completenessThresholdRatio
                : (typeof (existingCfg === null || existingCfg === void 0 ? void 0 : existingCfg.completenessThresholdRatio) === 'number' ? existingCfg.completenessThresholdRatio : 1), allowBonusMarks: Boolean((_c = existingCfg === null || existingCfg === void 0 ? void 0 : existingCfg.allowBonusMarks) !== null && _c !== void 0 ? _c : profile === null || profile === void 0 ? void 0 : profile.allowBonusMarks), rosterBasis: cardRosterBasis || (existingCfg === null || existingCfg === void 0 ? void 0 : existingCfg.rosterBasis) || 'period_snapshot', defaultWeights: Object.assign(Object.assign({ caWeight: defaultCa, examWeight: defaultExam }, (typeof (profile === null || profile === void 0 ? void 0 : profile.midTermCaWeight) === 'number' ? { midTermCaWeight: profile.midTermCaWeight } : {})), (typeof (profile === null || profile === void 0 ? void 0 : profile.midTermExamWeight) === 'number' ? { midTermExamWeight: profile.midTermExamWeight } : {})) }, (Object.keys(classOverrides).length > 0 ? { classOverrides } : {})), { gradingSystem: resolvedGradingSystem, changeReason: prevVersion > 0 ? 'Term re-closed after correction window; new immutable configuration revision locked.' : 'Term closed; academic configuration locked.', approvedBy: performedBy, approvedAt: nowIso, lockedAt: (existingCfg === null || existingCfg === void 0 ? void 0 : existingCfg.lockedAt) || nowIso, lockedBy: (existingCfg === null || existingCfg === void 0 ? void 0 : existingCfg.lockedBy) || performedBy, updatedAt: nowIso, updatedBy: performedBy });
        const revisionRef = periodConfigRef.collection('revisions').doc(periodConfigRevisionId);
        ops.push(b => b.set(revisionRef, Object.assign(Object.assign({}, lockedConfigPayload), { revisionId: periodConfigRevisionId, parentConfigId: periodConfigId, immutable: true, createdAt: nowIso, createdBy: performedBy })));
        // ACAD-20: If root is already historical_locked:
        // - Preserve original immutable initialLockedRevisionId & initialLockedWeights (and revisions/rev_0001 untouched).
        // - If cards were deliberately re-issued under unanimous new approved weights (`provenanceSource === 'frozen_cards'`),
        //   advance the root's current official `defaultWeights`, `gradingSystem`, `rankingPolicy`, `latestRevisionId`, and
        //   `configVersion` so newly issued reports and the Master Sheet agree 100%, while original 50/50 remains in rev_0001.
        // - If only live schoolSettings drifted (no new frozen-card weights), leave root weights unchanged.
        if ((existingCfg === null || existingCfg === void 0 ? void 0 : existingCfg.state) === 'historical_locked') {
            const rootUpdate = {
                configVersion: nextConfigVersion,
                latestRevisionId: periodConfigRevisionId,
                initialLockedRevisionId: existingCfg.initialLockedRevisionId || 'rev_0001',
                initialLockedWeights: existingCfg.initialLockedWeights || existingCfg.defaultWeights,
                hasProvenanceConflict: existingCfg.hasProvenanceConflict || hasProvenanceConflict,
                updatedAt: nowIso,
                updatedBy: performedBy,
            };
            if (provenanceSource === 'frozen_cards' && !hasProvenanceConflict) {
                rootUpdate.defaultWeights = lockedConfigPayload.defaultWeights;
                rootUpdate.gradingSystem = lockedConfigPayload.gradingSystem;
                rootUpdate.rankingPolicy = lockedConfigPayload.rankingPolicy;
                rootUpdate.provenanceSource = 'frozen_cards';
            }
            ops.push(b => b.set(periodConfigRef, rootUpdate, { merge: true }));
        }
        else {
            ops.push(b => b.set(periodConfigRef, lockedConfigPayload, { merge: true }));
        }
        // 1. Attendance summaries (individual per-student docs only; class-day aggregate docs carry studentsMap).
        const stats = {};
        byCol.attendance.forEach(d => {
            var _a;
            const r = d.data();
            if (r.studentsMap || !r.studentId)
                return;
            const s = (stats[_a = r.studentId] || (stats[_a] = { present: 0, absent: 0, late: 0, excused: 0, total: 0, name: r.studentName || '', classId: r.classId || '' }));
            s.total++;
            if (r.status === 'Present')
                s.present++;
            else if (r.status === 'Absent')
                s.absent++;
            else if (r.status === 'Late')
                s.late++;
            else if (r.status === 'Excused')
                s.excused++;
        });
        Object.entries(stats).forEach(([studentId, s]) => {
            const ref = db.collection('attendance_summaries').doc(`att_summary_${schoolId}_${studentId}_${termId}`);
            const attended = s.present + s.late;
            ops.push(b => b.set(ref, Object.assign(Object.assign({ schoolId, studentId, studentName: s.name, classId: s.classId }, term), { totalPresent: s.present, totalAbsent: s.absent, totalLate: s.late, totalExcused: s.excused, totalDays: s.total, attendanceRate: s.total > 0 ? Math.round((attended / s.total) * 100) : 0, isArchived: true, updatedAt: firestore_1.FieldValue.serverTimestamp() }), { merge: true }));
        });
        // 2. Frozen report cards (series-scoped so End of Term, Mid-Term, Mock 1, Mock 2... never overwrite each other).
        // ACAD-16: Re-close must be non-destructive — never overwrite an existing unarchived frozen card!
        const existingFrozenSnap = await db.collection('term_report_cards')
            .where('schoolId', '==', schoolId)
            .where('termId', '==', termId)
            .get();
        const existingFrozenById = new Map();
        ((existingFrozenSnap === null || existingFrozenSnap === void 0 ? void 0 : existingFrozenSnap.docs) || []).forEach(docSnap => {
            existingFrozenById.set(docSnap.id, docSnap.data() || {});
        });
        const recloseArchiveKey = String(Date.now());
        let frozen = 0;
        byCol['report-cards'].forEach(d => {
            const r = d.data();
            if (!r.studentId)
                return;
            frozen++;
            const suffixMatch = String(d.id || '').match(/__(mid_term|mock_[a-z0-9_]+)$/i);
            const seriesKey = (typeof r.reportSeries === 'string' && r.reportSeries.trim())
                ? r.reportSeries.trim()
                : (suffixMatch ? suffixMatch[1].toLowerCase() : 'end_of_term');
            const frozenDocId = seriesKey === 'end_of_term'
                ? `term_report_card_${schoolId}_${r.studentId}_${termId}`
                : `term_report_card_${schoolId}_${r.studentId}_${termId}__${seriesKey}`;
            const existingFrozen = existingFrozenById.get(frozenDocId);
            if (existingFrozen && !existingFrozen.preservedArchiveId) {
                const recloseArchiveId = `${frozenDocId}__reclose_${recloseArchiveKey}`;
                const archiveRef = db.collection('term_report_cards_archive').doc(recloseArchiveId);
                ops.push(b => b.set(archiveRef, Object.assign(Object.assign({}, existingFrozen), { id: recloseArchiveId, schoolId,
                    termId, originalCardId: frozenDocId, archivedReason: 'Automatic pre-reclose preservation of prior frozen report card', archivedBy: performedBy, archivedAt: firestore_1.FieldValue.serverTimestamp() })));
            }
            const ref = db.collection('term_report_cards').doc(frozenDocId);
            ops.push(b => {
                var _a;
                return b.set(ref, Object.assign(Object.assign(Object.assign(Object.assign({}, r), { id: ref.id, reportSeries: seriesKey, sourceReportCardId: d.id, schoolId }), term), { configDocId: r.configDocId || periodConfigId, configRevisionId: r.configRevisionId || periodConfigRevisionId, configVersion: (_a = r.configVersion) !== null && _a !== void 0 ? _a : nextConfigVersion, isLocked: true, isArchived: true, unlockedForCorrection: false, preservedArchiveId: null, lockedAt: firestore_1.FieldValue.serverTimestamp(), lockedBy: performedBy }));
            });
        });
        // ACAD-17 / ACAD-19: Clear ONLY cached academic_report_snapshots belonging strictly to THIS closing termId
        // (including stale archived snapshots of THIS re-closing term; matching both explicit `termId` and legacy
        // production snapshots built by `buildAcademicSnapshotDocId()` without `termId` via canonical `buildTermId`).
        // Never delete archived snapshots of OTHER historical terms!
        const snapDocs = await db.collection('academic_report_snapshots').where('schoolId', '==', schoolId).get();
        snapDocs === null || snapDocs === void 0 ? void 0 : snapDocs.docs.forEach(sd => {
            const sData = sd.data() || {};
            const explicitTermId = typeof sData.termId === 'string' && sData.termId.trim() ? sData.termId.trim() : '';
            const derivedTermId = explicitTermId || (0, term_utils_1.buildTermId)(sData.academicYear, sData.term);
            const isExactTermMatch = Boolean(derivedTermId) && (derivedTermId === termId || derivedTermId === term.termId);
            if (isExactTermMatch) {
                ops.push(b => b.delete(sd.ref));
            }
        });
        // 3. Archive the term's raw records (stamp termId so later look-ups are exact).
        const archived = {};
        Object.entries(byCol).forEach(([col, docs]) => {
            archived[col] = 0;
            docs.forEach(d => {
                const r = d.data();
                if (r.isArchived === true && r.closedInTermId === termId)
                    return;
                archived[col]++;
                ops.push(b => b.update(d.ref, Object.assign(Object.assign({ isArchived: true, closedInTermId: termId, termId, archivedAt: firestore_1.FieldValue.serverTimestamp() }, (r.academicYear ? {} : { academicYear: term.academicYear })), (r.term ? {} : { term: term.term }))));
            });
        });
        await commitChunks(db, ops);
        await lockRef.set({
            academicClosedAt: firestore_1.FieldValue.serverTimestamp(), academicClosedBy: performedBy, academicCloseLeaseUntil: null,
            startDate: startDate || null, endDate: endDate || null,
            periodConfigId, periodConfigRevisionId, periodConfigVersion: nextConfigVersion,
        }, { merge: true });
        await db.collection('schoolSettings').doc(schoolId).set({ academicClosedTermIds: firestore_1.FieldValue.arrayUnion(termId) }, { merge: true });
        await db.collection('auditLogs').add({
            action: 'TERM_ACADEMIC_CLOSE', schoolId, termId, archived, attendanceSummaries: Object.keys(stats).length,
            frozenReportCards: frozen, periodConfigId, periodConfigRevisionId, periodConfigVersion: nextConfigVersion,
            performedBy, createdAt: firestore_1.FieldValue.serverTimestamp(),
        });
        return {
            success: true,
            termId,
            archived,
            attendanceSummaries: Object.keys(stats).length,
            frozenReportCards: frozen,
            periodConfigId,
            periodConfigRevisionId,
            periodConfigVersion: nextConfigVersion,
        };
    }
    catch (e) {
        await lockRef.set({ academicCloseLeaseUntil: null }, { merge: true }).catch(() => undefined);
        throw e;
    }
}
/** After a correction window: re-archive the term's records and refresh its summaries and frozen copies. */
async function relockAcademicTerm(schoolId, termId, performedBy = 'Auto re-lock') {
    const db = getAdminDb();
    const profile = await readProfile(db, schoolId);
    if (!(profile.academicClosedTermIds || []).includes(termId))
        return null; // never academically closed
    const histSnap = await db.collection('schoolSettings').doc(schoolId).collection('terms').doc(termId).get();
    if (!histSnap.exists)
        return null;
    return executeAcademicClose(schoolId, termId, performedBy);
}
//# sourceMappingURL=academic-rollover.js.map