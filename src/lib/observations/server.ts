import { getAdminAuth, getAdminDb } from '@/lib/firebaseAdmin';
import { TEACHING_ROLES } from '@/lib/staff-roles';
import { createDefaultFormalRubric, createDefaultWalkthroughRubric } from './rubrics';
import type { ClassroomObservation, ImprovementActionItem, LessonDeliveryEvidence, ObservationRubric } from './types';

export const OBSERVATIONS_COLLECTION = 'classroomObservations';
export const RUBRICS_COLLECTION = 'schoolObservationRubrics';

export const RELEASED_OBSERVATION_STATUSES = new Set([
  'released',
  'acknowledged',
  'follow_up_open',
  'closed',
]);

/** Roles with unconditional school-wide academic supervision authority (TOBS-17). */
export const SCHOOL_WIDE_ADMIN_ROLES = new Set([
  'Director',
  'Administrator',
  'Admin',
]);

/**
 * School leadership titles that receive school-wide supervision ONLY when explicitly authorised
 * (`academicSupervisionAuthorized === true` or `supervisionScope === 'school'`). Never inferred
 * merely from a title string (TOBS-17).
 */
export const PRINCIPAL_HEAD_ROLES = new Set([
  'Principal',
  'Head of School',
  'Head Teacher',
  'Headmaster',
  'Headmistress',
]);

/** Supervisory roles scoped to assigned teachers/departments unless explicitly elevated. */
export const DEPUTY_COORDINATOR_ROLES = new Set([
  'Deputy Head',
  'Vice Principal',
  'Academic Coordinator',
]);

/** Departmental heads scoped strictly to their assigned department(s) and teachers. */
export const DEPARTMENT_HEAD_ROLES = new Set([
  'Head of Department',
]);

const MANAGEMENT_OBSERVER_ROLES = new Set([
  ...SCHOOL_WIDE_ADMIN_ROLES,
  ...PRINCIPAL_HEAD_ROLES,
  ...DEPUTY_COORDINATOR_ROLES,
  ...DEPARTMENT_HEAD_ROLES,
]);

const TEACHING_ROLE_SET = new Set<string>(TEACHING_ROLES);

export type SupervisionScope = 'school' | 'assigned' | 'department' | 'teacher';

export interface ObservationCaller {
  uid: string;
  schoolId: string;
  role: string;
  name: string;
  isManagementObserver: boolean;
  isTeacher: boolean;
  supervisionScope: SupervisionScope;
  canManageRubrics: boolean;
  assignedTeacherIds: string[];
  assignedDepartments: string[];
}

function normalizeStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((x) => (typeof x === 'string' ? x.trim() : ''))
    .filter((x) => x.length > 0)
    .slice(0, 200);
}

export function resolveSupervisionScope(u: Record<string, any>, role: string): {
  supervisionScope: SupervisionScope;
  isManagementObserver: boolean;
  canManageRubrics: boolean;
  assignedTeacherIds: string[];
  assignedDepartments: string[];
} {
  const assignedTeacherIds = normalizeStringArray(u.assignedTeacherIds);
  const deptList = normalizeStringArray(u.assignedDepartments);
  const ownDept = typeof u.department === 'string' ? u.department.trim() : '';
  const assignedDepartments =
    ownDept && !deptList.some((d) => d.toLowerCase() === ownDept.toLowerCase())
      ? [...deptList, ownDept]
      : deptList;

  const explicitlySchoolWide =
    u.academicSupervisionAuthorized === true || u.supervisionScope === 'school';

  if (SCHOOL_WIDE_ADMIN_ROLES.has(role)) {
    return {
      supervisionScope: 'school',
      isManagementObserver: true,
      canManageRubrics: true,
      assignedTeacherIds,
      assignedDepartments,
    };
  }

  if (PRINCIPAL_HEAD_ROLES.has(role) || DEPUTY_COORDINATOR_ROLES.has(role)) {
    return {
      supervisionScope: explicitlySchoolWide ? 'school' : 'assigned',
      isManagementObserver: true,
      canManageRubrics: explicitlySchoolWide,
      assignedTeacherIds,
      assignedDepartments,
    };
  }

  if (DEPARTMENT_HEAD_ROLES.has(role)) {
    return {
      supervisionScope: 'department',
      isManagementObserver: true,
      canManageRubrics: false,
      assignedTeacherIds,
      assignedDepartments,
    };
  }

  return {
    supervisionScope: 'teacher',
    isManagementObserver: false,
    canManageRubrics: false,
    assignedTeacherIds: [],
    assignedDepartments: [],
  };
}

export function canSuperviseTeacher(
  caller: ObservationCaller,
  teacherId: string,
  teacherDepartment?: string
): boolean {
  if (caller.supervisionScope === 'school') return true;
  if (caller.supervisionScope === 'assigned' || caller.supervisionScope === 'department') {
    if (caller.assignedTeacherIds.includes(teacherId)) return true;
    const dept = (teacherDepartment || '').trim().toLowerCase();
    if (dept && caller.assignedDepartments.some((d) => d.toLowerCase() === dept)) return true;
    return false;
  }
  return false;
}

export function canViewObservation(
  caller: ObservationCaller,
  obs: Pick<ClassroomObservation, 'schoolId' | 'teacherId' | 'observerId' | 'status' | 'observationType' | 'department'>,
  teacherDepartment?: string
): boolean {
  if (obs.schoolId !== caller.schoolId) return false;
  if (caller.supervisionScope === 'school') return true;
  if (obs.observerId === caller.uid) return true;
  if (obs.teacherId === caller.uid && RELEASED_OBSERVATION_STATUSES.has(obs.status)) return true;
  if (caller.supervisionScope === 'assigned' || caller.supervisionScope === 'department') {
    return canSuperviseTeacher(caller, obs.teacherId, teacherDepartment || obs.department);
  }
  return false;
}

export function canManageObservation(
  caller: ObservationCaller,
  obs: Pick<ClassroomObservation, 'schoolId' | 'teacherId' | 'observerId' | 'department'>,
  teacherDepartment?: string
): boolean {
  if (obs.schoolId !== caller.schoolId) return false;
  if (caller.supervisionScope === 'school') return true;
  if (caller.supervisionScope === 'assigned' || caller.supervisionScope === 'department') {
    if (obs.observerId === caller.uid) return true;
    return canSuperviseTeacher(caller, obs.teacherId, teacherDepartment || obs.department);
  }
  return false;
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

    const scopeInfo = resolveSupervisionScope(u, role);
    const isTeacher = TEACHING_ROLE_SET.has(role);

    // Strictly deny parents, students, accountants, librarians, and other non-teaching staff
    // from accessing confidential classroom observations.
    if (!scopeInfo.isManagementObserver && !isTeacher) {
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
        isManagementObserver: scopeInfo.isManagementObserver,
        isTeacher,
        supervisionScope: scopeInfo.supervisionScope,
        canManageRubrics: scopeInfo.canManageRubrics,
        assignedTeacherIds: scopeInfo.assignedTeacherIds,
        assignedDepartments: scopeInfo.assignedDepartments,
      },
    };
  } catch {
    return { ok: false, status: 401, error: 'Invalid or expired authentication token.' };
  }
}

/** Upper bound for observation API request bodies (audit OBS-AUD-12). */
export const MAX_OBSERVATION_BODY_BYTES = 64 * 1024;

/** Reads a JSON object body, refusing oversized or malformed payloads. */
export async function readBoundedJson(
  req: Request,
  maxBytes = MAX_OBSERVATION_BODY_BYTES
): Promise<{ ok: true; body: Record<string, any> } | { ok: false; status: number; error: string }> {
  const raw = await req.text().catch(() => '');
  if (raw.length > maxBytes) return { ok: false, status: 413, error: 'Request payload too large.' };
  try {
    const body = JSON.parse(raw);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return { ok: false, status: 400, error: 'Invalid JSON payload.' };
    }
    return { ok: true, body };
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON payload.' };
  }
}

const ACTION_STATUSES = new Set(['open', 'in_progress', 'completed']);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/**
 * Normalises client-supplied improvement actions (audit OBS-AUD-05): only the documented fields, bounded strings,
 * a valid status, and a stable id. Arbitrary nested objects are never persisted.
 */
export function sanitizeActionItems(raw: unknown): ImprovementActionItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 12)
    .filter((a) => a && typeof a === 'object')
    .map((a: any, i: number) => {
      const item: ImprovementActionItem = {
        id: str(a.id, 60) || `act_${i + 1}`,
        area: str(a.area, 200),
        action: str(a.action, 600),
        expectedOutcome: str(a.expectedOutcome, 400),
        responsiblePerson: str(a.responsiblePerson, 120),
        supportRequired: str(a.supportRequired, 200),
        targetDate: str(a.targetDate, 10),
        status: ACTION_STATUSES.has(a.status) ? a.status : 'open',
      };
      if (str(a.completionEvidence, 500)) item.completionEvidence = str(a.completionEvidence, 500);
      if (str(a.followUpDate, 10)) item.followUpDate = str(a.followUpDate, 10);
      if (str(a.followUpOutcome, 800)) item.followUpOutcome = str(a.followUpOutcome, 800);
      return item;
    });
}

const OBJECTIVES_ACHIEVED = new Set(['fully', 'partially', 'not_yet', 'not_applicable']);

/** Normalises lesson delivery evidence to its documented bounded string fields (audit OBS-AUD-05). */
export function sanitizeDeliveryEvidence(raw: unknown): LessonDeliveryEvidence {
  const r: any = raw && typeof raw === 'object' ? raw : {};
  const out: LessonDeliveryEvidence = {};
  for (const k of [
    'plannedObjectivesNotes',
    'actualDeliveryNotes',
    'activitiesNotes',
    'learnerParticipationNotes',
    'resourcesUsedNotes',
    'assessmentOfUnderstandingNotes',
  ] as const) {
    if (str(r[k], 1500)) out[k] = str(r[k], 1500);
  }
  if (OBJECTIVES_ACHIEVED.has(r.objectivesAchieved)) out.objectivesAchieved = r.objectivesAchieved;
  return out;
}

/**
 * The observed teacher must be a teaching member of the caller's own school (audit OBS-AUD-08).
 * Returns the teacher's display name from the server-side profile, never trusting the client-supplied name.
 */
export async function resolveTeacherInSchool(
  teacherId: string,
  schoolId: string
): Promise<{ ok: true; name: string; department: string } | { ok: false }> {
  if (!teacherId) return { ok: false };
  const db = getAdminDb();
  const snap = await db.collection('users').doc(teacherId).get();
  const u = snap.exists ? snap.data() || {} : null;
  if (!u || String(u.schoolId || '') !== schoolId) return { ok: false };
  const role = String(u.role || '');
  if (!TEACHING_ROLE_SET.has(role) && !MANAGEMENT_OBSERVER_ROLES.has(role)) return { ok: false };
  return {
    ok: true,
    name: String(u.name || u.displayName || '').trim(),
    department: String(u.department || '').trim(),
  };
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
