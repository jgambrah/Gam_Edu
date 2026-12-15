'use server';

import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { initializeApp, getApps, App, ServiceAccount, cert } from 'firebase-admin/app';
import { sendSchoolCredentialsEmail } from '@/lib/email';
import { sanitizeErrorMessage } from '@/lib/error-handler';
import { savePendingCredential } from '@/lib/pending-credentials';
import { makeFriendlyPassword, isWeakDefaultPassword } from '@/lib/friendly-password';
import { evaluateRoleAssignmentPermission, PLATFORM_SUPER_ADMIN_UIDS } from '@/lib/role-security';
import { FieldValue } from 'firebase-admin/firestore';

// --- HELPER: Fixes Vercel Key Formatting Issues ---
const formatPrivateKey = (key: string) => {
  return key.replace(/\\n/g, '\n').replace(/"/g, ''); 
};

function getAdminApp(): App {
  const existingApp = getApps().find(app => app.name === 'admin');
  if (existingApp) return existingApp;

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKeyRaw = process.env.FIREBASE_PRIVATE_KEY;

  if (!projectId || !clientEmail || !privateKeyRaw) {
    console.error("❌ FIREBASE CREDENTIALS MISSING:", {
      projectId: !!projectId,
      clientEmail: !!clientEmail,
      privateKey: !!privateKeyRaw
    });
    throw new Error("Missing Firebase Admin credentials.");
  }
  
  const privateKey = formatPrivateKey(privateKeyRaw);
  
  const serviceAccount = { projectId, clientEmail, privateKey };

  return initializeApp({
    credential: cert(serviceAccount),
  }, 'admin');
}

export async function createNewUser(
  email: string,
  password: string,
  role?: string,
  details?: { firstName: string, lastName: string, phone?: string },
  schoolId?: string,
  idToken?: string
) {
  console.log("🚀 Starting User Creation for:", email);

  try {
    const adminApp = getAdminApp();
    const auth = getAuth(adminApp);
    const firestore = getFirestore(adminApp);

    // --- SECURE: Caller Authentication and Authorization Check ---
    if (!idToken) {
      throw new Error("Authentication token required.");
    }

    const decodedToken = await auth.verifyIdToken(idToken);
    const callerUid = decodedToken.uid;
    const isSuperAdmin = PLATFORM_SUPER_ADMIN_UIDS.has(callerUid) || decodedToken.role === 'super_admin';

    let callerSchoolId = "";
    let callerRole = "";
    let callerName = String(decodedToken.name || decodedToken.email || callerUid);

    if (!isSuperAdmin) {
      const [callerUserSnap, callerStaffSnap] = await Promise.all([
        firestore.collection('users').doc(callerUid).get(),
        firestore.collection('staff').doc(callerUid).get(),
      ]);
      if (!callerUserSnap.exists && !callerStaffSnap.exists) {
        throw new Error("Unauthorized caller profile context.");
      }
      const callerData = { ...(callerUserSnap.data() || {}), ...(callerStaffSnap.data() || {}) };
      callerSchoolId = String(callerData.schoolId || "");
      callerRole = String(callerData.role || "");
      callerName = String(callerData.name || `${callerData.firstName || ''} ${callerData.lastName || ''}`.trim() || callerName);
    }

    // Force target schoolId to match caller's schoolId unless Super Admin
    const targetSchoolId = isSuperAdmin ? (schoolId || "") : callerSchoolId;
    if (!targetSchoolId) {
      throw new Error("School ID context is required.");
    }

    const assignedRole = (role || 'Parent').trim();
    const policy = evaluateRoleAssignmentPermission({
      callerUid,
      callerRole,
      callerSchoolId,
      isSuperAdmin,
      targetUid: 'new-account',
      targetCurrentRole: '',
      targetNewRole: assignedRole,
      targetSchoolId,
      isCreation: true,
    });
    if (!policy.allowed) {
      throw new Error(policy.error);
    }

    // 1. Check if user already exists
    try {
      await auth.getUserByEmail(email);
      // If the above line does not throw, the user exists.
      throw new Error(`User with email ${email} already exists. Please try a different email address.`);
    } catch (error: any) {
      if (error.code !== 'auth/user-not-found') {
        throw error;
      }
    }
    
    // 2. Auth Creation with standardized displayName
    console.log("Creating new Auth User...");
    const displayName = `${details?.firstName || ''} ${details?.lastName || ''}`.trim();
    // New accounts never get "password123" (or another shared/weak default) — if a screen still sends one,
    // a personal temporary password is used instead and returned, so the school sees the real one.
    if (isWeakDefaultPassword(password)) password = makeFriendlyPassword();
    
    const userRecord = await auth.createUser({
        email,
        password,
        displayName: displayName || email,
    });
    
    // 3. Firestore Profile Creation
    let collectionName: string;
    switch (role) {
        case 'Student':
            collectionName = 'students';
            break;
        case 'Parent':
            collectionName = 'parents';
            break;
        default:
            collectionName = 'staff';
            break;
    }
    
    const cleanPhone = details?.phone?.trim() || '';

    const profileData: any = {
        uid: userRecord.uid,
        email,
        firstName: details?.firstName,
        lastName: details?.lastName,
        role: role || 'Parent',
        createdAt: new Date(),
        isActive: true,
        requirePasswordChange: true 
    };

    if (cleanPhone) {
        profileData.phone = cleanPhone;
        profileData.phoneNumber = cleanPhone;
    }

    if (targetSchoolId) profileData.schoolId = targetSchoolId;

    await firestore.collection(collectionName).doc(userRecord.uid).set(profileData, { merge: true });
    
    // 4. User Mapping
    const userDocData: any = {
        role: role || 'Parent',
        schoolId: targetSchoolId,
        email,
        requirePasswordChange: true 
    };
    if (cleanPhone) {
        userDocData.phone = cleanPhone;
        userDocData.phoneNumber = cleanPhone;
    }

    await firestore.collection('users').doc(userRecord.uid).set(userDocData, { merge: true });

    // Audit-log privileged/staff account creation (TOBS-27)
    await firestore.collection('auditLogs').doc().set({
        schoolId: targetSchoolId,
        userId: callerUid,
        userName: callerName,
        officerRole: isSuperAdmin ? 'super_admin' : callerRole,
        action: 'CREATE_USER_ACCOUNT',
        targetUid: userRecord.uid,
        targetName: displayName || email,
        previousRole: '',
        newRole: assignedRole,
        reason: 'Account creation via Staff/User Onboarding',
        details: `Created ${assignedRole} account for ${displayName || email} (${userRecord.uid}).`,
        timestamp: FieldValue.serverTimestamp(),
    });

    // Keep the temporary password so the school can hand it over whenever the person turns up
    // (removed automatically once they choose their own password).
    await savePendingCredential(firestore as any, {
        uid: userRecord.uid,
        schoolId: targetSchoolId,
        password,
        email,
        name: displayName,
        role: role || 'Parent',
        setBy: callerUid,
    });
    
    // 5. Send Credentials Email
    if (details?.firstName && targetSchoolId) {
        const schoolDoc = await firestore.collection('schools').doc(targetSchoolId).get();
        const schoolName = schoolDoc.data()?.name || 'Your School';
        await sendSchoolCredentialsEmail(email, details.firstName, schoolName, password);
    }

    console.log("✅ User Created Successfully");
    return { uid: userRecord.uid, success: true, password };

  } catch (error: any) {
    const errorMessage = sanitizeErrorMessage(error);
    return { error: errorMessage };
  }
}