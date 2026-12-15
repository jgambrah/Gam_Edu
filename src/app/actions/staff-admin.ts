'use server';
/**
 * Removing a staff member properly (server side).
 *
 * Before, "Delete" only removed the staff/{uid} document. The person could still sign in, and their
 * users/{uid} record still said "Director"/"Teacher" — which the security rules and server actions also
 * trust — so a removed staff member kept their access.
 *
 * This action (callable only by a Director/Administrator of the SAME school):
 *   1. disables the sign-in account and signs it out everywhere;
 *   2. marks users/{uid} as "Former Staff" (keeping the old role/school for the record);
 *   3. removes staff/{uid}.
 */
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '@/lib/firebaseAdmin';
import { sanitizeErrorMessage } from '@/lib/error-handler';
import {
  evaluateStaffDeactivationPermission,
  PLATFORM_SUPER_ADMIN_UIDS,
  wouldLeaveSchoolWithoutOwner,
} from '@/lib/role-security';

export async function deactivateStaffAccount(uid: string, idToken?: string, reason?: string): Promise<{ success: boolean; error?: string }> {
  try {
    if (!uid) throw new Error('Missing staff member.');
    if (!idToken) throw new Error('Authentication token required.');
    const auth = getAdminAuth();
    const db = getAdminDb();
    const caller = await auth.verifyIdToken(idToken);
    const isPlatformAdmin = PLATFORM_SUPER_ADMIN_UIDS.has(caller.uid) || caller.role === 'super_admin';

    const [callerUser, callerStaff, targetStaff, targetUser] = await Promise.all([
      db.collection('users').doc(caller.uid).get(),
      db.collection('staff').doc(caller.uid).get(),
      db.collection('staff').doc(uid).get(),
      db.collection('users').doc(uid).get(),
    ]);
    const callerData: any = { ...(callerUser.data() || {}), ...(callerStaff.data() || {}) };
    const callerSchool = String(callerData.schoolId || '');
    const callerRole = String(callerData.role || '');
    const callerName = String(
      caller.name ||
      callerData.name ||
      `${callerData.firstName || ''} ${callerData.lastName || ''}`.trim() ||
      caller.email ||
      caller.uid
    );

    const target: any = targetStaff.exists ? targetStaff.data() : (targetUser.data() || {});
    const targetSchool = String(target?.schoolId || '');
    const targetCurrentRole = String(target?.role || targetUser.data()?.role || '');
    const targetName = String(
      target?.name ||
      `${target?.firstName || ''} ${target?.lastName || ''}`.trim() ||
      target?.email ||
      uid
    );

    const policy = evaluateStaffDeactivationPermission({
      callerUid: caller.uid,
      callerRole,
      callerSchoolId: callerSchool,
      isSuperAdmin: isPlatformAdmin,
      targetUid: uid,
      targetCurrentRole,
      targetSchoolId: targetSchool,
    });
    if (!policy.allowed) {
      throw new Error(policy.error);
    }

    if (targetSchool) {
      const schoolStaffSnap = await db.collection('staff').where('schoolId', '==', targetSchool).get();
      const schoolStaffList = schoolStaffSnap.docs.map((d) => ({
        uid: d.id,
        role: String(d.data()?.role || ''),
        isActive: d.data()?.isActive !== false,
      }));
      if (wouldLeaveSchoolWithoutOwner(schoolStaffList, uid, targetCurrentRole, null)) {
        throw new Error('Cannot deactivate the last active Director/Owner of the school. Assign another Director/Owner first.');
      }
    }

    // 1. Sign-in disabled and existing sessions ended (ignore if the auth account no longer exists).
    try {
      await auth.updateUser(uid, { disabled: true });
      await auth.revokeRefreshTokens(uid);
    } catch (e: any) {
      if (e?.code !== 'auth/user-not-found') throw e;
    }

    // 2 + 3. Access records + audit log.
    const cleanReason = (reason || 'Staff deactivation via School Administration').trim().slice(0, 400);
    const batch = db.batch();
    batch.set(db.collection('users').doc(uid), {
      role: 'Former Staff',
      formerRole: targetCurrentRole || null,
      formerSchoolId: targetSchool || null,
      schoolId: FieldValue.delete(),
      deactivatedAt: FieldValue.serverTimestamp(),
      deactivatedBy: caller.uid,
    }, { merge: true });
    if (targetStaff.exists) batch.delete(db.collection('staff').doc(uid));
    batch.set(db.collection('auditLogs').doc(), {
      schoolId: targetSchool,
      userId: caller.uid,
      userName: callerName,
      officerRole: isPlatformAdmin ? 'super_admin' : callerRole,
      action: 'DEACTIVATE_STAFF_ACCOUNT',
      targetUid: uid,
      targetName,
      previousRole: targetCurrentRole,
      newRole: 'Former Staff',
      reason: cleanReason,
      details: `Deactivated ${targetName} (${uid}, previous role: ${targetCurrentRole}). Reason: ${cleanReason}`,
      timestamp: FieldValue.serverTimestamp(),
    });
    await batch.commit();

    return { success: true };
  } catch (error: any) {
    return { success: false, error: sanitizeErrorMessage(error) };
  }
}
