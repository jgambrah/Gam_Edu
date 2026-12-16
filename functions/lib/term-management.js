"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ACADEMIC_UNLOCK_COLLECTIONS = void 0;
exports.requestTermUnlock = requestTermUnlock;
exports.listPreservedTermReportCardArchives = listPreservedTermReportCardArchives;
const app_1 = require("firebase-admin/app");
const firestore_1 = require("firebase-admin/firestore");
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
        const formattedKey = privateKeyRaw.replace(/\\n/g, '\n').replace(/"/g, '');
        const app = (0, app_1.initializeApp)({
            credential: (0, app_1.cert)({
                projectId,
                clientEmail,
                privateKey: formattedKey,
            }),
        }, 'admin');
        return (0, firestore_1.getFirestore)(app);
    }
    const defaultApp = (0, app_1.initializeApp)();
    return (0, firestore_1.getFirestore)(defaultApp);
}
/**
 * Collections eligible for raw-record unlocking during an academic term correction window.
 *
 * BILL-33: Archived `financialRecords` MUST NEVER be reopened by academic term unlocking.
 * Un-archiving a closed term's bills alongside the incoming term's Arrears B/F double-counts
 * student balances. Historical financial corrections are strictly separated from academic
 * corrections and remain deferred (BILL-30P).
 */
exports.ACADEMIC_UNLOCK_COLLECTIONS = [
    'attendance',
    'assessments',
    'report-cards',
    'behavioral_records',
];
/**
 * Helper to commit document updates in safe batches of max 400 operations.
 * Prevents Firestore's 500-write and 10MB transaction size limit.
 */
async function commitUpdatesInChunks(db, updates, chunkSize = 400) {
    let committedCount = 0;
    for (let i = 0; i < updates.length; i += chunkSize) {
        const chunk = updates.slice(i, i + chunkSize);
        const batch = db.batch();
        for (const item of chunk) {
            batch.update(item.ref, item.data);
        }
        await batch.commit();
        committedCount += chunk.length;
    }
    return committedCount;
}
/**
 * requestTermUnlock
 *
 * Temporarily unlocks an archived term for corrections (default 24h).
 * Refactored to avoid single-transaction size limits:
 * 1. Atomically writes term status metadata (terms/{termId}.isArchived = false, unlockedUntil, audit log) in one small write.
 * 2. Does NOT execute unbounded transactions across raw grade/attendance documents.
 * 3. Client queries check parent term status / active unlock window instead of individual flags.
 * 4. If updateRawRecords is requested, processes in safe 400-doc batch chunks without failing the primary unlock.
 */
async function requestTermUnlock(params) {
    const { schoolId, termId, requestedDurationHours = 24, reason, requestedBy = 'Admin', updateRawRecords = false, idempotencyKey, db: injectedDb } = params;
    if (!schoolId || !termId || !reason) {
        throw new Error('Missing required params: schoolId, termId, and reason are required.');
    }
    const db = injectedDb || getAdminDb();
    const durationHours = Math.max(1, Math.min(requestedDurationHours, 72));
    const nowMs = Date.now();
    const unlockExpiresAtMs = nowMs + durationHours * 60 * 60 * 1000;
    const unlockExpiresAt = new Date(unlockExpiresAtMs);
    const safeKey = idempotencyKey
        ? String(idempotencyKey).trim().replace(/[^a-zA-Z0-9_-]/g, '_')
        : String(nowMs);
    const auditLogId = `audit_unlock_${schoolId}_${termId}_${safeKey}`;
    // ACAD-13: STEP 1 — Preserve official frozen `term_report_cards` BEFORE committing unlock metadata!
    // Failures here MUST NOT be swallowed: if archive preservation fails, the unlock aborts cleanly
    // and no metadata or official evidence is altered.
    const frozenCardsSnap = await db.collection('term_report_cards')
        .where('schoolId', '==', schoolId)
        .where('termId', '==', termId)
        .get();
    const frozenDocs = (frozenCardsSnap === null || frozenCardsSnap === void 0 ? void 0 : frozenCardsSnap.docs) || [];
    const preservedArchiveIds = [];
    for (let i = 0; i < frozenDocs.length; i += 200) {
        const preserveBatch = db.batch();
        for (const cardDoc of frozenDocs.slice(i, i + 200)) {
            const archiveId = `${cardDoc.id}__unlock_${safeKey}`;
            preservedArchiveIds.push(archiveId);
            const archiveRef = db.collection('term_report_cards_archive').doc(archiveId);
            preserveBatch.set(archiveRef, Object.assign(Object.assign({}, cardDoc.data()), { id: archiveId, schoolId,
                termId, originalCardId: cardDoc.id, archivedReason: reason, archivedBy: requestedBy, unlockAuditLogId: auditLogId, idempotencyKey: safeKey, archivedAt: firestore_1.FieldValue.serverTimestamp() }));
            // Mark in-place as unlockedForCorrection (NEVER delete term_report_cards; parents/students keep viewing issued copy).
            preserveBatch.set(cardDoc.ref, {
                unlockedForCorrection: true,
                lastUnlockAuditLogId: auditLogId,
                lastUnlockReason: reason,
                lastUnlockedBy: requestedBy,
                preservedArchiveId: archiveId,
                unlockedAt: firestore_1.FieldValue.serverTimestamp(),
            }, { merge: true });
        }
        await preserveBatch.commit();
    }
    // ACAD-13 / ACAD-17: STEP 2 — Invalidate ONLY disposable `academic_report_snapshots` belonging to the unlocked `termId`
    // (never delete snapshots belonging to other historical terms or other schools; never use loose id substring matching).
    const normTermKey = String(termId || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
    const allSchoolSnaps = await db.collection('academic_report_snapshots').where('schoolId', '==', schoolId).get();
    const matchingSnapRefs = [];
    const invalidatedSnapshotIds = [];
    if (allSchoolSnaps) {
        for (const snapDoc of allSchoolSnaps.docs) {
            const sData = snapDoc.data() || {};
            // Never touch snapshots explicitly tagged with a different termId or archived snapshots of other terms.
            if (sData.termId && sData.termId !== termId)
                continue;
            if (sData.isArchived === true && sData.termId !== termId)
                continue;
            const docYearTerm = `${sData.academicYear || ''}_${sData.term || ''}`.toLowerCase().replace(/[^a-z0-9]+/g, '_');
            const isExactTermMatch = sData.termId === termId ||
                (!sData.termId && Boolean(normTermKey) && docYearTerm === normTermKey);
            if (isExactTermMatch) {
                matchingSnapRefs.push(snapDoc.ref);
                invalidatedSnapshotIds.push(snapDoc.id);
            }
        }
    }
    for (let i = 0; i < matchingSnapRefs.length; i += 400) {
        const delBatch = db.batch();
        matchingSnapRefs.slice(i, i + 400).forEach(r => delBatch.delete(r));
        await delBatch.commit();
    }
    // STEP 3 — Atomically commit term unlock metadata + complete audit log (listing preserved archives & invalidated snapshots).
    const batch = db.batch();
    const termRef = db.collection('schoolSettings').doc(schoolId).collection('terms').doc(termId);
    batch.set(termRef, {
        termId,
        schoolId,
        isArchived: false,
        isUnlockedForCorrection: true,
        unlockedAt: firestore_1.FieldValue.serverTimestamp(),
        unlockExpiresAt: firestore_1.Timestamp.fromMillis(unlockExpiresAtMs),
        unlockedUntil: firestore_1.Timestamp.fromMillis(unlockExpiresAtMs),
        unlockReason: reason,
        unlockedBy: requestedBy,
    }, { merge: true });
    const schoolRef = db.collection('schoolSettings').doc(schoolId);
    batch.set(schoolRef, {
        activeUnlockedTermId: termId,
        isTermCorrectionActive: true,
        termUnlockExpiresAt: firestore_1.Timestamp.fromMillis(unlockExpiresAtMs),
        unlockedUntil: firestore_1.Timestamp.fromMillis(unlockExpiresAtMs),
    }, { merge: true });
    const auditRef = db.collection('auditLogs').doc(auditLogId);
    batch.set(auditRef, {
        id: auditLogId,
        action: 'TERM_UNLOCK_FOR_CORRECTION',
        schoolId,
        termId,
        reason,
        requestedBy,
        durationHours,
        idempotencyKey: safeKey,
        preservedFrozenCardsCount: preservedArchiveIds.length,
        preservedArchiveIds,
        invalidatedSnapshotCount: invalidatedSnapshotIds.length,
        invalidatedSnapshotIds,
        unlockedAt: firestore_1.FieldValue.serverTimestamp(),
        expiresAt: firestore_1.Timestamp.fromMillis(unlockExpiresAtMs),
    }, { merge: true });
    await batch.commit();
    let rawRecordsUpdated = 0;
    // STEP 4 — Optional chunked background mutation across raw ACADEMIC records if explicitly requested.
    // BILL-33: financialRecords is intentionally excluded — academic unlocking must never reopen
    // archived financial records or alter closed-term balances.
    if (updateRawRecords) {
        try {
            const docUpdates = [];
            for (const colName of exports.ACADEMIC_UNLOCK_COLLECTIONS) {
                const snap = await db.collection(colName)
                    .where('schoolId', '==', schoolId)
                    .where('closedInTermId', '==', termId)
                    .get();
                snap.forEach(docSnap => docUpdates.push({ ref: docSnap.ref, data: { isArchived: false, unlockedForCorrection: true } }));
            }
            if (docUpdates.length > 0) {
                rawRecordsUpdated = await commitUpdatesInChunks(db, docUpdates, 400);
            }
        }
        catch (chunkErr) {
            console.warn(`[WARN] Chunked raw record update completed with partial warnings:`, chunkErr);
        }
    }
    return {
        success: true,
        termId,
        unlockExpiresAt,
        auditLogId,
        preservedFrozenCardsCount: preservedArchiveIds.length,
        preservedArchiveIds,
        invalidatedSnapshotIds,
        rawRecordsUpdated,
    };
}
/**
 * ACAD-13: Authorised server-side retrieval of preserved official frozen Report Card archives
 * created prior to term unlock operations. Strictly scoped to `schoolId`.
 */
async function listPreservedTermReportCardArchives(params) {
    const schoolId = String(params.schoolId || '').trim();
    if (!schoolId)
        throw new Error('schoolId is required to query preserved report card archives.');
    const db = params.db || getAdminDb();
    let q = db.collection('term_report_cards_archive').where('schoolId', '==', schoolId);
    if (params.termId)
        q = q.where('termId', '==', params.termId);
    if (params.studentId)
        q = q.where('studentId', '==', params.studentId);
    const snap = await q.get();
    return snap.docs.map(d => (Object.assign({ id: d.id }, (d.data() || {}))));
}
//# sourceMappingURL=term-management.js.map