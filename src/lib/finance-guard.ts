import { getAdminAuth, getAdminDb } from '@/lib/firebaseAdmin';
import { AuthError } from '@/lib/admin-guard';

/**
 * Server-side authorisation guard for financial configuration, preview, and billing posting routes.
 *
 * Enforces:
 *  - Verified Firebase ID token (401 if missing/expired)
 *  - Explicit Finance or School Admin role (403 for Teacher, Parent, Student, Secretary, etc.)
 *  - Strict school membership (fails closed if caller is not a member of `schoolId`)
 *  - Distinguishes `isApprover` (Director / Administrator / SuperAdmin) from standard finance
 *    officers (`Accountant` / `Bursar` / `Finance Officer`) for fee schedule approvals,
 *    amount overrides, and controlled batch reversals.
 */

const SUPER_ADMIN_UIDS = new Set([
  'L4oE5XWweKRYrhtIXn6hB8IDHBC2',
  'gZxe3nMbGcQhNgEzkwEZwDBnkFR2',
  '7GVi5qCxC4YDnjKkjVwSjAYtQz73',
]);
const SUPER_ADMIN_EMAILS = new Set(['jamesgambrah@gmail.com', 'atampokaadongo@gmail.com']);

const APPROVER_ROLES = new Set([
  'director', 'administrator', 'admin', 'principal', 'headmaster', 'headmistress', 'head teacher', 'owner', 'super_admin', 'super admin',
]);

const FINANCE_ROLES = new Set([
  ...Array.from(APPROVER_ROLES),
  'accountant', 'accounts officer', 'finance', 'finance officer', 'bursar', 'cashier',
]);

export interface FinanceCaller {
  uid: string;
  name: string;
  role: string;
  isApprover: boolean;
}

export async function verifyFinanceStaffToken(
  idToken: string | undefined | null,
  schoolId: string,
): Promise<FinanceCaller> {
  if (!idToken) throw new AuthError('Sign in again: missing authorization token.', 401);
  if (!schoolId) throw new AuthError('Missing schoolId.', 400);

  let decoded: any;
  try {
    decoded = await getAdminAuth().verifyIdToken(idToken);
  } catch {
    throw new AuthError('Your session has expired. Sign in again.', 401);
  }

  const uid = String(decoded.uid || '');
  const email = String(decoded.email || '').toLowerCase();
  const name = String(decoded.name || decoded.email || uid);

  if (SUPER_ADMIN_UIDS.has(uid) || SUPER_ADMIN_EMAILS.has(email) || String(decoded.role || '').toLowerCase() === 'super_admin') {
    return { uid, name, role: 'SuperAdmin', isApprover: true };
  }

  const db = getAdminDb();
  const [staffSnap, userSnap] = await Promise.all([
    db.collection('staff').doc(uid).get(),
    db.collection('users').doc(uid).get(),
  ]);
  const staff: any = staffSnap.exists ? staffSnap.data() : null;
  const user: any = userSnap.exists ? userSnap.data() : null;

  const rawRoles = [decoded.role, staff?.role, user?.role].filter(Boolean).map((r: unknown) => String(r).trim());
  const lowerRoles = rawRoles.map(r => r.toLowerCase());

  if (!lowerRoles.some(r => FINANCE_ROLES.has(r))) {
    throw new AuthError('Only authorised finance staff or school administrators can perform this operation.', 403);
  }

  // Fail closed on tenant membership: caller must belong to `schoolId`
  const schools = [decoded.schoolId, staff?.schoolId, user?.schoolId].filter(Boolean).map(String);
  if (schools.length === 0 || !schools.includes(schoolId)) {
    throw new AuthError('You are not authorised for this school.', 403);
  }

  const isApprover = lowerRoles.some(r => APPROVER_ROLES.has(r));
  return { uid, name, role: rawRoles[0] || 'Accountant', isApprover };
}

export async function requireFinanceStaff(req: Request, schoolId: string): Promise<FinanceCaller> {
  const header = req.headers.get('Authorization') || '';
  if (!header.startsWith('Bearer ')) throw new AuthError('Sign in again: missing authorization token.', 401);
  return verifyFinanceStaffToken(header.slice(7), schoolId);
}
