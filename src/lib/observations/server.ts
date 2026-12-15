import { getAdminAuth, getAdminDb } from '@/lib/firebaseAdmin';
import { TEACHING_ROLES } from '@/lib/staff-roles';
import { createDefaultFormalRubric, createDefaultWalkthroughRubric } from './rubrics';
import type { ObservationRubric } from './types';

export const OBSERVATIONS_COLLECTION = 'classroomObservations';
export const RUBRICS_COLLECTION = 'schoolObservationRubrics';

const MANAGEMENT_OBSERVER_ROLES = new Set([
  'Director',
  'Administrator',
  'Admin',
  'Head of School',
  'Head Teacher',
  'Headmaster',
  'Headmistress',
  'Academic Coordinator',
  'Head of Department',
]);

const TEACHING_ROLE_SET = new Set<string>(TEACHING_ROLES);

export interface ObservationCaller {
  uid: string;
  schoolId: string;
  role: string;
  name: string;
  isManagementObserver: boolean;
  isTeacher: boolean;
}

export async function authenticateObservationCaller(
  req: Request
): Promise<
  | { ok: true; caller: ObservationCaller }
  | { ok: false; status: number; error: string }
> {
  const authHeader = req.headers.get('authorization') || req.headers.get('Authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match?.[1]) {
    return { ok: false, status: 401, error: 'Authentication required.' };
  }
  try {
    const decoded = await getAdminAuth().verifyIdToken(match[1].trim());
    const db = getAdminDb();
    const userSnap = await db.collection('users').doc(decoded.uid).get();
    if (!userSnap.exists) {
      return { ok: false, status: 403, error: 'User profile not found.' };
    }
    const u = userSnap.data() || {};
    const schoolId = String(u.schoolId || '').trim();
    const role = String(u.role || '').trim();
    if (!schoolId) {
      return { ok: false, status: 403, error: 'School context missing.' };
    }

    const isManagementObserver = MANAGEMENT_OBSERVER_ROLES.has(role);
    const isTeacher = TEACHING_ROLE_SET.has(role);

    // Strictly deny parents, students, accountants, librarians, and other non-teaching staff
    // from accessing confidential classroom observations.
    if (!isManagementObserver && !isTeacher) {
      return {
        ok: false,
        status: 403,
        error: 'Classroom observation records are restricted to authorised academic supervisors and teaching staff.',
      };
    }

    return {
      ok: true,
      caller: {
        uid: decoded.uid,
        schoolId,
        role,
        name: String(decoded.name || u.name || decoded.email || decoded.uid),
        isManagementObserver,
        isTeacher,
      },
    };
  } catch {
    return { ok: false, status: 401, error: 'Invalid or expired authentication token.' };
  }
}

export async function loadSchoolRubrics(schoolId: string): Promise<ObservationRubric[]> {
  const db = getAdminDb();
  const snap = await db
    .collection(RUBRICS_COLLECTION)
    .where('schoolId', '==', schoolId)
    .get();

  const custom = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }) as ObservationRubric);
  const defaults: ObservationRubric[] = [
    createDefaultFormalRubric(schoolId, 'general'),
    createDefaultWalkthroughRubric(schoolId),
    createDefaultFormalRubric(schoolId, 'early_years'),
    createDefaultFormalRubric(schoolId, 'primary'),
    createDefaultFormalRubric(schoolId, 'jhs'),
    createDefaultFormalRubric(schoolId, 'shs'),
  ];

  const customIds = new Set(custom.map((c) => c.id));
  return [...custom, ...defaults.filter((d) => !customIds.has(d.id))];
}
