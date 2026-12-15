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

    // Audit TOBS-31: the last-Director check and the access-record writes run in ONE transaction that
    // re-reads the target and the school's staff list, so two concurrent removals (or a removal racing a
    // role change through /api/staff/role) cannot both pass the check and leave the school without a
    // Director/Owner. Sign-in is disabled only after the records have been committed.
    const cleanReason = (reason || 'Staff deactivation via School Administration').trim().slice(0, 400);
    const staffRef = db.collection('staff').doc(uid);
    const userRef = db.collection('users').doc(uid);
    const outcome = await db.runTransaction(async (tx: any) => {
      const [txStaff, txUser, txCallerUser, txCallerStaff] = await Promise.all([
        tx.get(staffRef),
        tx.get(userRef),
        tx.get(db.collection('users').doc(caller.uid)),
        tx.get(db.collection('staff').doc(caller.uid)),
      ]);
      const txTarget: any = txStaff.exists ? txStaff.data() : (txUser.data() || {});
      const txRole = String(txTarget?.role || txUser.data()?.role || '');
      const txSchool = String(txTarget?.schoolId || '');
      const txCaller: any = { ...(txCallerUser.data() || {}), ...(txCallerStaff.data() || {}) };
      if (txRole !== targetCurrentRole || txSchool !== targetSchool
        || String(txCaller.role || '') !== callerRole || String(txCaller.schoolId || '') !== callerSchool) {
        return { ok: false as const, error: 'This staff record changed while it was being removed. Reload and try again.' };
      }
      if (targetSchool) {
        const schoolStaffSnap = await tx.get(db.collection('staff').where('schoolId', '==', targetSchool));
        const schoolStaffList = schoolStaffSnap.docs.map((d: any) => ({
          uid: d.id,
          role: String(d.data()?.role || ''),
          isActive: d.data()?.isActive !== false,
        }));
        if (wouldLeaveSchoolWithoutOwner(schoolStaffList, uid, targetCurrentRole, null)) {
          return { ok: false as const, error: 'Cannot deactivate the last active Director/Owner of the school. Assign another Director/Owner first.' };
        }
      }
      tx.set(userRef, {
        role: 'Former Staff',
        formerRole: targetCurrentRole || null,
        formerSchoolId: targetSchool || null,
        schoolId: FieldValue.delete(),
        deactivatedAt: FieldValue.serverTimestamp(),
        deactivatedBy: caller.uid,
      }, { merge: true });
      if (txStaff.exists) tx.delete(staffRef);
      tx.set(db.collection('auditLogs').doc(), {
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
      return { ok: true as const };
    });
    if (!outcome.ok) throw new Error(outcome.error);

    // Sign-in disabled and existing sessions ended (ignore if the auth account no longer exists).
    try {
      await auth.updateUser(uid, { disabled: true });
      await auth.revokeRefreshTokens(uid);
    } catch (e: any) {
      if (e?.code !== 'auth/user-not-found') {
        throw new Error('The staff record was removed, but the sign-in account could not be disabled. Please retry or contact support.');
      }
    }

    return { success: true };
  } catch (error: any) {
    return { success: false, error: sanitizeErrorMessage(error) };
  }
}
