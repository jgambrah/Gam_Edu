import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { getAdminApp, getAdminAuth, getAdminDb } from '@/lib/firebaseAdmin';
import { PLATFORM_SUPER_ADMIN_UIDS } from '@/lib/role-security';
import {
    canManageStaffSignature,
    MAX_SIGNATURE_DATA_URL_LENGTH,
    validateSignatureImageDataUrl,
} from '@/lib/staff-signature';

const MAX_POST_BODY_BYTES = MAX_SIGNATURE_DATA_URL_LENGTH + 4096;
const MAX_DELETE_BODY_BYTES = 4096;

function resolveStorageBucketName(): string {
    return (
        process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ||
        process.env.FIREBASE_STORAGE_BUCKET ||
        `${process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'gamedu-69888475-f5783'}.firebasestorage.app`
    );
}

async function authenticateAndAuthorize(req: Request, targetUid: string) {
    const authHeader = req.headers.get('authorization') || req.headers.get('Authorization') || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match?.[1]) {
        return { ok: false as const, status: 401, error: 'Authentication required.' };
    }

    const decoded = await getAdminAuth().verifyIdToken(match[1].trim());
    const callerUid = decoded.uid;
    const isSuperAdmin =
        PLATFORM_SUPER_ADMIN_UIDS.has(callerUid) || decoded.role === 'super_admin';

    const db = getAdminDb();
    const [callerUserSnap, callerStaffSnap, targetStaffSnap] = await Promise.all([
        db.collection('users').doc(callerUid).get(),
        db.collection('staff').doc(callerUid).get(),
        db.collection('staff').doc(targetUid).get(),
    ]);

    if (!targetStaffSnap.exists) {
        return { ok: false as const, status: 404, error: 'Target staff member not found.' };
    }

    const callerUserData = callerUserSnap.exists ? callerUserSnap.data() || {} : {};
    const callerStaffData = callerStaffSnap.exists ? callerStaffSnap.data() || {} : {};
    const targetStaffData = targetStaffSnap.data() || {};

    const callerRole = String(callerStaffData.role || callerUserData.role || '').trim();
    const callerSchoolId = String(callerStaffData.schoolId || callerUserData.schoolId || '').trim();
    const targetSchoolId = String(targetStaffData.schoolId || '').trim();

    const perm = canManageStaffSignature({
        callerRole,
        callerSchoolId,
        targetSchoolId,
        isSuperAdmin,
    });
    if (!perm.allowed) {
        return { ok: false as const, status: 403, error: perm.reason || 'Forbidden.' };
    }

    const callerName = String(
        decoded.name ||
        `${callerStaffData.firstName || ''} ${callerStaffData.lastName || ''}`.trim() ||
        callerStaffData.name ||
        callerUserData.name ||
        decoded.email ||
        callerUid
    ).trim();

    const targetName = String(
        `${targetStaffData.firstName || ''} ${targetStaffData.lastName || ''}`.trim() ||
        targetStaffData.name ||
        targetStaffData.email ||
        targetUid
    ).trim();

    return {
        ok: true as const,
        db,
        callerUid,
        callerRole,
        callerName,
        schoolId: targetSchoolId,
        targetUid,
        targetName,
    };
}

/**
 * POST /api/staff/signature
 * Allows a school Director, Owner, or Administrator to upload/update a staff member's
 * digital signature for their own school, with strict image validation and audit logging.
 */
export async function POST(req: Request) {
    try {
        const raw = await req.text().catch(() => '');
        if (raw.length > MAX_POST_BODY_BYTES) {
            return NextResponse.json({ error: 'Signature payload too large (max 750 KB).' }, { status: 413 });
        }

        let body: Record<string, any>;
        try {
            body = JSON.parse(raw);
            if (!body || typeof body !== 'object' || Array.isArray(body)) {
                return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
            }
        } catch {
            return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
        }

        const targetUid = typeof body.staffUid === 'string' ? body.staffUid.trim() : '';
        if (!targetUid || targetUid.length > 128 || targetUid.includes('/')) {
            return NextResponse.json({ error: 'Valid staffUid is required.' }, { status: 400 });
        }

        const imgCheck = validateSignatureImageDataUrl(body.signatureDataUrl);
        if (!imgCheck.valid) {
            return NextResponse.json({ error: imgCheck.error }, { status: 400 });
        }

        const ctx = await authenticateAndAuthorize(req, targetUid);
        if (!ctx.ok) {
            return NextResponse.json({ error: ctx.error }, { status: ctx.status });
        }

        const bucketName = resolveStorageBucketName();
        const bucket = getStorage(getAdminApp()).bucket(bucketName);
        const objectPath = `signatures/${ctx.schoolId}/${ctx.targetUid}/signature.png`;
        const downloadToken = crypto.randomUUID();

        await bucket.file(objectPath).save(imgCheck.buffer, {
            resumable: false,
            metadata: {
                contentType: imgCheck.mimeType,
                metadata: {
                    firebaseStorageDownloadTokens: downloadToken,
                    uploadedBy: ctx.callerUid,
                    schoolId: ctx.schoolId,
                },
            },
        });

        const downloadURL = `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucketName)}/o/${encodeURIComponent(objectPath)}?alt=media&token=${downloadToken}`;

        await Promise.all([
            ctx.db.collection('staff').doc(ctx.targetUid).update({
                signatureUrl: downloadURL,
                signatureBase64: imgCheck.dataUrl,
                signatureUploadedBy: ctx.callerUid,
                signatureUploadedByName: ctx.callerName,
                signatureUploadedAt: FieldValue.serverTimestamp(),
                updatedAt: FieldValue.serverTimestamp(),
            }),
            ctx.db.collection('auditLogs').add({
                schoolId: ctx.schoolId,
                action: 'STAFF_SIGNATURE_UPDATED',
                userName: ctx.callerName,
                userId: ctx.callerUid,
                userRole: ctx.callerRole,
                targetUid: ctx.targetUid,
                targetName: ctx.targetName,
                details: `${ctx.callerName} uploaded/updated digital signature for staff member ${ctx.targetName}.`,
                timestamp: FieldValue.serverTimestamp(),
            }),
        ]);

        return NextResponse.json({
            success: true,
            signatureUrl: downloadURL,
            signatureBase64: imgCheck.dataUrl,
        });
    } catch (err: any) {
        console.error('[POST /api/staff/signature] Error:', err?.message || err);
        return NextResponse.json({ error: 'Failed to save staff signature.' }, { status: 500 });
    }
}

/**
 * DELETE /api/staff/signature
 * Allows a school Director, Owner, or Administrator to revoke/remove a staff member's
 * digital signature in their own school with full audit logging.
 */
export async function DELETE(req: Request) {
    try {
        const raw = await req.text().catch(() => '');
        if (raw.length > MAX_DELETE_BODY_BYTES) {
            return NextResponse.json({ error: 'Request payload too large.' }, { status: 413 });
        }

        let body: Record<string, any>;
        try {
            body = JSON.parse(raw);
            if (!body || typeof body !== 'object' || Array.isArray(body)) {
                return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
            }
        } catch {
            return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
        }

        const targetUid = typeof body.staffUid === 'string' ? body.staffUid.trim() : '';
        if (!targetUid || targetUid.length > 128 || targetUid.includes('/')) {
            return NextResponse.json({ error: 'Valid staffUid is required.' }, { status: 400 });
        }

        const ctx = await authenticateAndAuthorize(req, targetUid);
        if (!ctx.ok) {
            return NextResponse.json({ error: ctx.error }, { status: ctx.status });
        }

        const bucketName = resolveStorageBucketName();
        const bucket = getStorage(getAdminApp()).bucket(bucketName);
        const objectPath = `signatures/${ctx.schoolId}/${ctx.targetUid}/signature.png`;
        await bucket.file(objectPath).delete({ ignoreNotFound: true }).catch(() => {});

        await Promise.all([
            ctx.db.collection('staff').doc(ctx.targetUid).update({
                signatureUrl: null,
                signatureBase64: null,
                signatureRemovedBy: ctx.callerUid,
                signatureRemovedAt: FieldValue.serverTimestamp(),
                updatedAt: FieldValue.serverTimestamp(),
            }),
            ctx.db.collection('auditLogs').add({
                schoolId: ctx.schoolId,
                action: 'STAFF_SIGNATURE_REMOVED',
                userName: ctx.callerName,
                userId: ctx.callerUid,
                userRole: ctx.callerRole,
                targetUid: ctx.targetUid,
                targetName: ctx.targetName,
                details: `${ctx.callerName} removed digital signature for staff member ${ctx.targetName}.`,
                timestamp: FieldValue.serverTimestamp(),
            }),
        ]);

        return NextResponse.json({ success: true });
    } catch (err: any) {
        console.error('[DELETE /api/staff/signature] Error:', err?.message || err);
        return NextResponse.json({ error: 'Failed to remove staff signature.' }, { status: 500 });
    }
}
