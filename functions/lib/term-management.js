"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ACADEMIC_UNLOCK_COLLECTIONS = void 0;
exports.requestTermUnlock = requestTermUnlock;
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
    const { schoolId, termId, requestedDurationHours = 24, reason, requestedBy = 'Admin', updateRawRecords = false, db: injectedDb } = params;
    if (!schoolId || !termId || !reason) {
        throw new Error('Missing required params: schoolId, termId, and reason are required.');
    }
    const db = injectedDb || getAdminDb();
    const durationHours = Math.max(1, Math.min(requestedDurationHours, 72));
    const nowMs = Date.now();
    const unlockExpiresAtMs = nowMs + durationHours * 60 * 60 * 1000;
    const unlockExpiresAt = new Date(unlockExpiresAtMs);
    const batch = db.batch();
    // 1. Update term metadata status on schoolSettings/terms/{termId}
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
    // Update top-level schoolSettings pointer state
    const schoolRef = db.collection('schoolSettings').doc(schoolId);
    batch.set(schoolRef, {
        activeUnlockedTermId: termId,
        isTermCorrectionActive: true,
        termUnlockExpiresAt: firestore_1.Timestamp.fromMillis(unlockExpiresAtMs),
        unlockedUntil: firestore_1.Timestamp.fromMillis(unlockExpiresAtMs),
    }, { merge: true });
    // 2. Write structured audit log entry
    const auditLogId = `audit_unlock_${schoolId}_${termId}_${nowMs}`;
    const auditRef = db.collection('auditLogs').doc(auditLogId);
    batch.set(auditRef, {
        id: auditLogId,
        action: 'TERM_UNLOCK_FOR_CORRECTION',
        schoolId,
        termId,
        reason,
        requestedBy,
        durationHours,
        unlockedAt: firestore_1.FieldValue.serverTimestamp(),
        expiresAt: firestore_1.Timestamp.fromMillis(unlockExpiresAtMs),
    }, { merge: true });
    // Commit the primary metadata & audit update in one small atomic write
    await batch.commit();
    // Clear ALL cached academic_report_snapshots and frozen term_report_cards for this term in chunked batches (no 200-doc cap)
    try {
        const [staleSnaps, frozenCards] = await Promise.all([
            db.collection('academic_report_snapshots').where('schoolId', '==', schoolId).get().catch(() => null),
            db.collection('term_report_cards').where('schoolId', '==', schoolId).where('termId', '==', termId).get().catch(() => null),
        ]);
        const refsToDelete = [
            ...((staleSnaps === null || staleSnaps === void 0 ? void 0 : staleSnaps.docs.map(d => d.ref)) || []),
            ...((frozenCards === null || frozenCards === void 0 ? void 0 : frozenCards.docs.map(d => d.ref)) || []),
        ];
        for (let i = 0; i < refsToDelete.length; i += 400) {
            const delBatch = db.batch();
            refsToDelete.slice(i, i + 400).forEach(r => delBatch.delete(r));
            await delBatch.commit();
        }
    }
    catch (cleanupErr) {
        console.warn('[unlockTerm] Snapshot/frozen card cleanup warning:', cleanupErr);
    }
    let rawRecordsUpdated = 0;
    // 3. Optional chunked background mutation across raw ACADEMIC records if explicitly requested.
    // BILL-33: financialRecords is intentionally excluded — academic unlocking must never reopen
    // archived financial records or alter closed-term balances.
    if (updateRawRecords) {
        try {
            // Only records closed by THIS term's academic close (exact match — the old fuzzy text match
            // also unlocked every record that had no term at all).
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
        rawRecordsUpdated,
    };
}
//# sourceMappingURL=term-management.js.map