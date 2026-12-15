'use server';
/**
 * Looking up a temporary password again (for a parent/pupil/staff member who comes for it later), and
 * clearing it once the person has chosen their own password.
 */
import { getAdminAuth, getAdminDb } from '@/lib/firebaseAdmin';
import { clearPendingCredential } from '@/lib/pending-credentials';
import { evaluateCredentialAdministrationPermission, PLATFORM_SUPER_ADMIN_UIDS } from '@/lib/role-security';

export type PendingCredentialView = { password: string; email: string; name: string; setAt: string | null };

/** Director/Administrator of the same school only. Returns null when the person has set their own password. */
export async function getPendingCredential(uid: string, idToken?: string): Promise<{ success: boolean; credential?: PendingCredentialView | null; error?: string }> {
    try {
        if (!uid || !idToken) throw new Error('Not signed in.');
        const auth = getAdminAuth();
        const db = getAdminDb();
        const caller = await auth.verifyIdToken(idToken);
        const [callerUser, callerStaff, pendingSnap, targetUser, targetStaff] = await Promise.all([
            db.collection('users').doc(caller.uid).get(),
            db.collection('staff').doc(caller.uid).get(),
            db.collection('pendingCredentials').doc(uid).get(),
            db.collection('users').doc(uid).get(),
            db.collection('staff').doc(uid).get(),
        ]);
        const callerData: any = { ...(callerUser.data() || {}), ...(callerStaff.data() || {}) };
        const isPlatformAdmin = PLATFORM_SUPER_ADMIN_UIDS.has(caller.uid) || caller.role === 'super_admin';
        const pending: any = pendingSnap.exists ? pendingSnap.data() : null;
        // Audit TOBS-30: viewing a temporary password lets the caller sign in as the target, so the
        // least-privilege role policy applies (no delegated Administrator access to a Director's login).
        const policy = evaluateCredentialAdministrationPermission({
            callerUid: caller.uid,
            callerRole: String(callerData.role || ''),
            callerSchoolId: String(callerData.schoolId || ''),
            isSuperAdmin: isPlatformAdmin,
            targetUid: uid,
            targetCurrentRole: String(targetStaff.data()?.role || targetUser.data()?.role || pending?.role || ''),
            targetSchoolId: String(targetUser.data()?.schoolId || targetStaff.data()?.schoolId || pending?.schoolId || ''),
        });
        if (!policy.allowed) {
            throw new Error(policy.error);
        }
        if (!pending) return { success: true, credential: null };
        const ms = pending.setAt?.toMillis?.() ?? null;
        return {
            success: true,
            credential: { password: String(pending.password || ''), email: String(pending.email || ''), name: String(pending.name || ''), setAt: ms ? new Date(ms).toISOString() : null },
        };
    } catch (e: any) {
        return { success: false, error: e?.message || 'Could not load login details.' };
    }
}

/** Called after a person sets their own password: the temporary one is forgotten. */
export async function clearMyPendingCredential(idToken?: string): Promise<{ success: boolean }> {
    try {
        if (!idToken) return { success: false };
        const caller = await getAdminAuth().verifyIdToken(idToken);
        await clearPendingCredential(getAdminDb(), caller.uid);
        return { success: true };
    } catch {
        return { success: false };
    }
}
