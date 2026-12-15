'use server';

import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { sanitizeErrorMessage } from '@/lib/error-handler';
import { savePendingCredential } from '@/lib/pending-credentials';
import { makeFriendlyPassword, isWeakDefaultPassword } from '@/lib/friendly-password';
import { evaluateCredentialAdministrationPermission, PLATFORM_SUPER_ADMIN_UIDS } from '@/lib/role-security';

const RESETTABLE_COLLECTIONS = new Set(['staff', 'students', 'parents']);

// Initialize Admin App
function getAdminApp() {
  const existingApp = getApps().find(app => app.name === 'admin');
  if (existingApp) return existingApp;

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error("Missing Firebase Admin credentials in .env file.");
  }

  return initializeApp({
    credential: cert({
      projectId,
      clientEmail,
      privateKey: privateKey.replace(/\\n/g, '\n'),
    }),
  }, 'admin');
}

export async function adminResetUserPassword(
  uid: string,
  newPassword: string,
  collectionName: string,
  idToken?: string
) {
  try {
    const adminApp = getAdminApp();
    const auth = getAuth(adminApp);
    const db = getFirestore(adminApp);

    // --- SECURE: Caller Authentication and Authorization Check ---
    if (!idToken) {
      throw new Error("Authentication token required.");
    }

    // Only the profile collections an account can have; never an arbitrary collection name from the client.
    if (!RESETTABLE_COLLECTIONS.has(collectionName)) {
      throw new Error("Unsupported account type.");
    }

    const decodedToken = await auth.verifyIdToken(idToken);
    const callerUid = decodedToken.uid;
    const isSuperAdmin = PLATFORM_SUPER_ADMIN_UIDS.has(callerUid) || decodedToken.role === 'super_admin';

    // Audit TOBS-30: a reset hands the caller the target's new password, so it follows the
    // least-privilege role policy (a delegated Administrator cannot take over a Director's account).
    const [callerUserSnap, callerStaffSnap, targetUserDoc, targetStaffDoc] = await Promise.all([
      db.collection('users').doc(callerUid).get(),
      db.collection('staff').doc(callerUid).get(),
      db.collection('users').doc(uid).get(),
      db.collection('staff').doc(uid).get(),
    ]);
    if (!isSuperAdmin && !callerUserSnap.exists && !callerStaffSnap.exists) {
      throw new Error("Unauthorized caller profile context.");
    }
    const callerData: any = { ...(callerUserSnap.data() || {}), ...(callerStaffSnap.data() || {}) };
    const targetUserData: any = targetUserDoc.data() || {};
    const targetStaffData: any = targetStaffDoc.data() || {};
    const policy = evaluateCredentialAdministrationPermission({
      callerUid,
      callerRole: String(callerData.role || ''),
      callerSchoolId: String(callerData.schoolId || ''),
      isSuperAdmin,
      targetUid: uid,
      targetCurrentRole: String(targetStaffData.role || targetUserData.role || ''),
      targetSchoolId: String(targetUserData.schoolId || targetStaffData.schoolId || ''),
    });
    if (!policy.allowed) {
      throw new Error(policy.error);
    }

    // No more shared defaults such as "password123": a personal temporary password is used instead (returned).
    if (isWeakDefaultPassword(newPassword)) newPassword = makeFriendlyPassword();

    // 1. Update the password in Firebase Auth directly
    await auth.updateUser(uid, { password: newPassword });

    // Keep it available to the school until the person chooses their own (see LoginDetailsCard).
    try {
      const [targetUser, authUser] = await Promise.all([db.collection('users').doc(uid).get(), auth.getUser(uid)]);
      const t: any = targetUser.data() || {};
      await savePendingCredential(db as any, {
        uid,
        schoolId: t.schoolId || '',
        password: newPassword,
        email: authUser.email || t.email || '',
        name: authUser.displayName || `${t.firstName || ''} ${t.lastName || ''}`.trim(),
        role: t.role || '',
        setBy: callerUid,
      });
    } catch (e) {
      console.warn('Reset done; temporary password not stored for later look-up:', e);
    }

    // 2. Reactivate the "First Login" lockout flag
    const updateData = { requirePasswordChange: true };
    
    // Update their specific role collection
    await db.collection(collectionName).doc(uid).set(updateData, { merge: true });
    
    // Update the master users collection
    await db.collection('users').doc(uid).set(updateData, { merge: true });

    return { success: true, password: newPassword };
  } catch (error: any) {
    const errorMessage = sanitizeErrorMessage(error);
    return { success: false, error: errorMessage };
  }
}
