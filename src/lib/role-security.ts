/**
 * GAM EDU — Least-Privilege Core Role Management Policy (TOBS-27)
 *
 * Single source of truth for role-management authorisation across:
 *   - POST /api/staff/role (trusted server-side role transitions)
 *   - src/app/actions/create-user.ts (staff/user account creation)
 *   - src/app/actions/staff-admin.ts (staff deactivation)
 *
 * Security invariants:
 *   1. No user may elevate their own privileges or change their own role.
 *   2. School-wide operational titles (Principal, Headmaster, Deputy Head, Registrar, Admissions, etc.)
 *      do NOT confer role-management authority.
 *   3. Delegated Operational Administrators (Administrator / Admin) may manage operational roles
 *      (Teacher, HoD, Accountant, Principal, etc.), but CANNOT grant, modify, or revoke
 *      Director, Owner, Administrator, Admin, or super_admin authority.
 *   4. Director / Owner authority is protected: only a Platform Super Admin or a same-school
 *      Director / Owner may grant, modify, or revoke Director, Owner, or Administrator roles.
 *   5. No school may be left without at least one active Director / Owner.
 */

export const PLATFORM_SUPER_ADMIN_UIDS = new Set([
  'L4oE5XWweKRYrhtIXn6hB8IDHBC2',
  'gZxe3nMbGcQhNgEzkwEZwDBnkFR2',
  '7GVi5qCxC4YDnjKkjVwSjAYtQz73',
]);

export const SCHOOL_OWNER_ROLES = new Set(['director', 'owner']);
export const DELEGATED_ADMIN_ROLES = new Set(['administrator', 'admin']);
export const PRIVILEGED_GOVERNANCE_ROLES = new Set([
  'super_admin',
  'director',
  'owner',
  'administrator',
  'admin',
]);

export function normalizeRoleKey(role: unknown): string {
  return typeof role === 'string' ? role.trim().toLowerCase() : '';
}

export function isSchoolOwnerRole(role: unknown): boolean {
  return SCHOOL_OWNER_ROLES.has(normalizeRoleKey(role));
}

export function isDelegatedAdminRole(role: unknown): boolean {
  return DELEGATED_ADMIN_ROLES.has(normalizeRoleKey(role));
}

export function isPrivilegedGovernanceRole(role: unknown): boolean {
  return PRIVILEGED_GOVERNANCE_ROLES.has(normalizeRoleKey(role));
}

export interface RoleChangePolicyInput {
  callerUid: string;
  callerRole: string;
  callerSchoolId: string;
  isSuperAdmin: boolean;
  targetUid: string;
  targetCurrentRole: string;
  targetNewRole: string;
  targetSchoolId: string;
  isCreation?: boolean;
}

export type RolePolicyDecision =
  | { allowed: true }
  | { allowed: false; status: number; error: string };

/**
 * Evaluates whether a caller is authorised to assign `targetNewRole` to `targetUid`
 * (either during account creation or an existing-account role change).
 */
export function evaluateRoleAssignmentPermission(input: RoleChangePolicyInput): RolePolicyDecision {
  const newRoleKey = normalizeRoleKey(input.targetNewRole);
  const currentRoleKey = normalizeRoleKey(input.targetCurrentRole);
  const callerRoleKey = normalizeRoleKey(input.callerRole);

  if (!newRoleKey) {
    return { allowed: false, status: 400, error: 'A valid target role is required.' };
  }

  // Platform super_admin can never be assigned through school role-management routes.
  if (newRoleKey === 'super_admin') {
    return {
      allowed: false,
      status: 403,
      error: 'Platform super_admin authority cannot be assigned through school role management.',
    };
  }

  if (input.isSuperAdmin) {
    return { allowed: true };
  }

  // Audit TOBS-30: platform administrator accounts are never managed from a school.
  if (!input.isCreation && PLATFORM_SUPER_ADMIN_UIDS.has(input.targetUid)) {
    return { allowed: false, status: 403, error: 'Protected platform administrator accounts cannot be changed here.' };
  }

  // Strictly enforce school tenant boundary.
  if (!input.callerSchoolId || !input.targetSchoolId || input.callerSchoolId !== input.targetSchoolId) {
    return {
      allowed: false,
      status: 403,
      error: 'Cross-school role management is strictly denied.',
    };
  }

  // No self-escalation or self role modification.
  if (!input.isCreation && input.callerUid === input.targetUid) {
    return {
      allowed: false,
      status: 403,
      error: 'Users cannot modify or elevate their own role.',
    };
  }

  // Only Director / Owner or Delegated Operational Administrator (Administrator / Admin) may manage roles.
  // Operational leadership titles (Principal, Deputy Head, Registrar, Admissions, etc.) are strictly denied.
  const callerIsOwner = isSchoolOwnerRole(callerRoleKey);
  const callerIsDelegatedAdmin = isDelegatedAdminRole(callerRoleKey);

  if (!callerIsOwner && !callerIsDelegatedAdmin) {
    return {
      allowed: false,
      status: 403,
      error: 'Role management is restricted to authorised School Directors/Owners and delegated Administrators.',
    };
  }

  // Delegated Operational Administrators cannot grant, modify, or revoke Director/Owner/Administrator authority.
  if (callerIsDelegatedAdmin) {
    if (isPrivilegedGovernanceRole(newRoleKey)) {
      return {
        allowed: false,
        status: 403,
        error: 'Operational Administrators cannot assign Director, Owner, or Administrator roles. A School Director or Owner must perform this action.',
      };
    }
    if (!input.isCreation && isPrivilegedGovernanceRole(currentRoleKey)) {
      return {
        allowed: false,
        status: 403,
        error: 'Operational Administrators cannot modify the role of a Director, Owner, or fellow Administrator.',
      };
    }
  }

  return { allowed: true };
}

export interface DeactivationPolicyInput {
  callerUid: string;
  callerRole: string;
  callerSchoolId: string;
  isSuperAdmin: boolean;
  targetUid: string;
  targetCurrentRole: string;
  targetSchoolId: string;
}

export function evaluateStaffDeactivationPermission(input: DeactivationPolicyInput): RolePolicyDecision {
  if (input.callerUid === input.targetUid) {
    return { allowed: false, status: 403, error: 'You cannot deactivate your own account.' };
  }
  if (PLATFORM_SUPER_ADMIN_UIDS.has(input.targetUid)) {
    return { allowed: false, status: 403, error: 'Protected platform administrator accounts cannot be removed here.' };
  }
  if (input.isSuperAdmin) {
    return { allowed: true };
  }
  if (!input.callerSchoolId || !input.targetSchoolId || input.callerSchoolId !== input.targetSchoolId) {
    return { allowed: false, status: 403, error: 'You can only remove staff of your own school.' };
  }

  const callerIsOwner = isSchoolOwnerRole(input.callerRole);
  const callerIsDelegatedAdmin = isDelegatedAdminRole(input.callerRole);
  if (!callerIsOwner && !callerIsDelegatedAdmin) {
    return { allowed: false, status: 403, error: 'Only an authorised School Director/Owner or delegated Administrator can remove staff.' };
  }
  if (callerIsDelegatedAdmin && isPrivilegedGovernanceRole(input.targetCurrentRole)) {
    return {
      allowed: false,
      status: 403,
      error: 'Operational Administrators cannot deactivate a Director, Owner, or fellow Administrator.',
    };
  }
  return { allowed: true };
}

export interface CredentialAdministrationInput {
  callerUid: string;
  callerRole: string;
  callerSchoolId: string;
  isSuperAdmin: boolean;
  targetUid: string;
  targetCurrentRole: string;
  targetSchoolId: string;
}

/**
 * Audit TOBS-30: who may reset another account's password or view its pending temporary password.
 * Either action hands the caller the ability to sign in as the target, so it follows the same
 * least-privilege policy as deactivation: same school, Director/Owner or delegated Administrator,
 * and a delegated Administrator never for a Director, Owner or fellow Administrator account.
 * Platform administrator accounts are never handled from a school.
 */
export function evaluateCredentialAdministrationPermission(input: CredentialAdministrationInput): RolePolicyDecision {
  if (input.isSuperAdmin) return { allowed: true };
  if (PLATFORM_SUPER_ADMIN_UIDS.has(input.targetUid)) {
    return { allowed: false, status: 403, error: 'Protected platform administrator accounts cannot be handled here.' };
  }
  if (!input.callerSchoolId || !input.targetSchoolId || input.callerSchoolId !== input.targetSchoolId) {
    return { allowed: false, status: 403, error: 'You can only manage login details for your own school.' };
  }
  const callerIsOwner = isSchoolOwnerRole(input.callerRole);
  const callerIsDelegatedAdmin = isDelegatedAdminRole(input.callerRole);
  if (!callerIsOwner && !callerIsDelegatedAdmin) {
    return { allowed: false, status: 403, error: 'Only a School Director/Owner or delegated Administrator can manage login details.' };
  }
  if (callerIsDelegatedAdmin && input.callerUid !== input.targetUid && isPrivilegedGovernanceRole(input.targetCurrentRole)) {
    return {
      allowed: false,
      status: 403,
      error: 'Operational Administrators cannot manage the login details of a Director, Owner, or fellow Administrator.',
    };
  }
  return { allowed: true };
}

/**
 * Ensures no school can be accidentally left without at least one active Director / Owner.
 */
export function wouldLeaveSchoolWithoutOwner(
  schoolStaffRecords: Array<{ uid: string; role?: string; isActive?: boolean }>,
  targetUid: string,
  targetCurrentRole: string,
  nextRoleOrNull: string | null
): boolean {
  if (!isSchoolOwnerRole(targetCurrentRole)) return false;
  if (nextRoleOrNull && isSchoolOwnerRole(nextRoleOrNull)) return false;

  const remainingActiveOwners = schoolStaffRecords.filter((s) => {
    if (s.uid === targetUid) return false;
    if (s.isActive === false) return false;
    return isSchoolOwnerRole(s.role);
  });
  return remainingActiveOwners.length === 0;
}
