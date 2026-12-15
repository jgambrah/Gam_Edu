import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '@/lib/firebaseAdmin';
import {
  evaluateRoleAssignmentPermission,
  PLATFORM_SUPER_ADMIN_UIDS,
  wouldLeaveSchoolWithoutOwner,
} from '@/lib/role-security';

const MAX_BODY_BYTES = 8 * 1024;

/**
 * Trusted server-side role-management endpoint (TOBS-27).
 *
 * Enforces least-privilege role transitions, protects Director/Owner authority,
 * prevents self-escalation, prevents leaving a school without an active owner,
 * updates both `users/{uid}` and `staff/{uid}` atomically inside a transaction,
 * and writes an immutable audit log entry with officer, previous role, new role,
 * reason, and server timestamp.
 */
export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('authorization') || req.headers.get('Authorization') || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match?.[1]) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const raw = await req.text().catch(() => '');
    if (raw.length > MAX_BODY_BYTES) {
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

    const targetUid = typeof body.targetUid === 'string' ? body.targetUid.trim() : '';
    const newRole = typeof body.newRole === 'string' ? body.newRole.trim().slice(0, 60) : '';
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 400) : '';

    if (!targetUid || !newRole) {
      return NextResponse.json({ error: 'targetUid and newRole are required.' }, { status: 400 });
    }
    if (!reason) {
      return NextResponse.json(
        { error: 'A documented reason is required for all role changes.' },
        { status: 400 }
      );
    }

    const auth = getAdminAuth();
    const decoded = await auth.verifyIdToken(match[1].trim());
    const callerUid = decoded.uid;
    const isSuperAdmin =
      PLATFORM_SUPER_ADMIN_UIDS.has(callerUid) || decoded.role === 'super_admin';

    const db = getAdminDb();

    const result = await db.runTransaction(async (tx) => {
      const callerUserRef = db.collection('users').doc(callerUid);
      const callerStaffRef = db.collection('staff').doc(callerUid);
      const targetUserRef = db.collection('users').doc(targetUid);
      const targetStaffRef = db.collection('staff').doc(targetUid);

      const [callerUserSnap, callerStaffSnap, targetUserSnap, targetStaffSnap] = await Promise.all([
        tx.get(callerUserRef),
        tx.get(callerStaffRef),
        tx.get(targetUserRef),
        tx.get(targetStaffRef),
      ]);

      if (!targetUserSnap.exists && !targetStaffSnap.exists) {
        return { ok: false as const, status: 404, error: 'Target account not found.' };
      }

      const callerUserData = callerUserSnap.exists ? callerUserSnap.data() || {} : {};
      const callerStaffData = callerStaffSnap.exists ? callerStaffSnap.data() || {} : {};
      const callerRole = String(callerStaffData.role || callerUserData.role || '').trim();
      const callerSchoolId = String(callerStaffData.schoolId || callerUserData.schoolId || '').trim();
      const callerName = String(
        decoded.name ||
          callerStaffData.name ||
          `${callerStaffData.firstName || ''} ${callerStaffData.lastName || ''}`.trim() ||
          callerUserData.name ||
          decoded.email ||
          callerUid
      );

      const targetUserData = targetUserSnap.exists ? targetUserSnap.data() || {} : {};
      const targetStaffData = targetStaffSnap.exists ? targetStaffSnap.data() || {} : {};
      const targetCurrentRole = String(targetStaffData.role || targetUserData.role || '').trim();
      const targetSchoolId = String(targetStaffData.schoolId || targetUserData.schoolId || '').trim();
      const targetName = String(
        targetStaffData.name ||
          `${targetStaffData.firstName || ''} ${targetStaffData.lastName || ''}`.trim() ||
          targetUserData.name ||
          targetUserData.email ||
          targetUid
      );

      const decision = evaluateRoleAssignmentPermission({
        callerUid,
        callerRole,
        callerSchoolId,
        isSuperAdmin,
        targetUid,
        targetCurrentRole,
        targetNewRole: newRole,
        targetSchoolId,
      });

      if (!decision.allowed) {
        return { ok: false as const, status: decision.status, error: decision.error };
      }

      // Check last-owner safeguard atomically inside the transaction
      if (targetSchoolId) {
        const schoolStaffSnap = await tx.get(
          db.collection('staff').where('schoolId', '==', targetSchoolId)
        );
        const schoolStaffList = schoolStaffSnap.docs.map((d) => ({
          uid: d.id,
          role: String(d.data()?.role || ''),
          isActive: d.data()?.isActive !== false,
        }));
        if (wouldLeaveSchoolWithoutOwner(schoolStaffList, targetUid, targetCurrentRole, newRole)) {
          return {
            ok: false as const,
            status: 409,
            error:
              'Cannot demote the last active Director/Owner of the school. Assign another Director/Owner first.',
          };
        }
      }

      const nowIso = new Date().toISOString();
      if (targetUserSnap.exists) {
        tx.set(
          targetUserRef,
          {
            role: newRole,
            roleUpdatedAt: nowIso,
            roleUpdatedBy: callerUid,
          },
          { merge: true }
        );
      }
      if (targetStaffSnap.exists) {
        tx.set(
          targetStaffRef,
          {
            role: newRole,
            roleUpdatedAt: nowIso,
            roleUpdatedBy: callerUid,
          },
          { merge: true }
        );
      }

      tx.set(db.collection('auditLogs').doc(), {
        schoolId: targetSchoolId,
        userId: callerUid,
        userName: callerName,
        officerRole: isSuperAdmin ? 'super_admin' : callerRole,
        action: 'CHANGE_STAFF_ROLE',
        targetUid,
        targetName,
        previousRole: targetCurrentRole,
        newRole,
        reason,
        details: `Changed role of ${targetName} (${targetUid}) from "${targetCurrentRole}" to "${newRole}". Reason: ${reason}`,
        timestamp: FieldValue.serverTimestamp(),
      });

      return {
        ok: true as const,
        targetUid,
        previousRole: targetCurrentRole,
        newRole,
        updatedAt: nowIso,
      };
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    // Revoke refresh tokens so any stale custom claims are refreshed on next token exchange
    try {
      await auth.revokeRefreshTokens(targetUid);
    } catch {
      // Non-fatal if user has no Auth record (e.g., synthetic test user)
    }

    return NextResponse.json(result);
  } catch (err: any) {
    if (err?.code?.startsWith?.('auth/')) {
      return NextResponse.json({ error: 'Invalid or expired authentication token.' }, { status: 401 });
    }
    return NextResponse.json({ error: 'Role update failed.' }, { status: 500 });
  }
}
