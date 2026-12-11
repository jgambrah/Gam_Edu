/**
 * Who may see a school's financial records in the app (BILL-16). Mirrors isFinanceRole() in firestore.rules:
 * administrator roles (isAdminRole) and the finance roles. The rules are the real control; this only keeps
 * screens from running queries the rules would refuse.
 */
const ADMIN_ROLES = [
  'director', 'administrator', 'admin', 'principal', 'headmaster', 'headmistress', 'head teacher',
  'registrar', 'admissions', 'owner', 'deputy head', 'vice principal',
];
const FINANCE_ROLES = ['accountant', 'finance', 'bursar', 'cashier', 'accounts officer', 'finance officer'];

export function isFinanceRoleName(role: unknown): boolean {
  const r = String(role || '').trim().toLowerCase();
  return ADMIN_ROLES.includes(r) || FINANCE_ROLES.includes(r);
}
