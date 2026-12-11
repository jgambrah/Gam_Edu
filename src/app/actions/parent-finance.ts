'use server';
/**
 * Parent / student financial records with verified identity resolution (BILL-17, BILL-26). Read-only: writes
 * nothing. The caller is identified from their ID token; children and legacy numbers are verified on the server.
 */
import { getAdminAuth, getAdminDb } from '@/lib/firebaseAdmin';
import { linkedChildrenFinance, ParentFinanceError, type LinkedFinance } from '@/lib/parent-finance-server';

export async function getLinkedFinanceAction(idToken: string): Promise<{ ok: true; data: LinkedFinance } | { ok: false; error: string }> {
  try {
    if (!idToken) return { ok: false, error: 'Sign in again.' };
    let decoded: any;
    try { decoded = await getAdminAuth().verifyIdToken(idToken); } catch { return { ok: false, error: 'Your session has expired. Sign in again.' }; }
    const data = await linkedChildrenFinance(getAdminDb(), decoded.uid, { role: decoded.role, schoolId: decoded.schoolId });
    return { ok: true, data };
  } catch (e: any) {
    if (e instanceof ParentFinanceError) return { ok: false, error: e.message };
    console.error('[parent-finance] failed:', e?.code || e?.message);
    return { ok: false, error: 'Your records could not be confirmed right now.' };
  }
}
