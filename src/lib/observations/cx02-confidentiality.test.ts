// CX01-01. Real observation routes with synthetic token identities and an in-memory document store.
import { beforeEach, expect, it, vi } from 'vitest';
import { GET as list, POST as create } from '@/app/api/observations/route';
import { GET as detail, PATCH as change } from '@/app/api/observations/[id]/route';
import { GET as appraisal } from '@/app/api/observations/appraisal-evidence/route';
import { buildObservationReportHtml } from './report-html';
import type { ClassroomObservation } from './types';

type Row = Record<string, any>;
let data: Record<string, Record<string, Row>>;
let serial: number;
function doc(collection: string, id = 'row-' + ++serial) {
  return {
    id,
    get: async () => ({ exists: !!data[collection]?.[id], id, data: () => structuredClone(data[collection]?.[id]) }),
    set: (value: Row, opts?: {merge: boolean}) => {
      const rows = data[collection] ??= {};
      rows[id] = opts?.merge ? { ...rows[id], ...value } : value;
    },
  };
}
function collection(name: string) {
  const filters: [string, unknown][] = [];
  return {
    doc: (id?: string) => doc(name, id),
    where(k: string, op: string, value: unknown) {
      expect(op).toBe('==');
      filters.push([k, value]);
      return this;
    },
    get: async () => ({
      docs: Object.entries(data[name] || {}).filter(([, row]) => filters.every(([k,v]) => row[k] === v))
        .map(([id, row]) => ({ id, data: () => structuredClone(row) })),
    }),
  };
}
type Ref = ReturnType<typeof doc>;
const writer = {
  get: (ref: Ref) => ref.get(),
  set: (ref: Ref, value: Row, opts?: {merge: boolean}) => ref.set(value, opts),
  commit: async () => {},
};
vi.mock('@/lib/firebaseAdmin', () => ({
  getAdminAuth: () => ({ verifyIdToken: async (uid: string) => ({uid}) }),
  getAdminDb: () => ({ collection, batch: () => writer, runTransaction: (fn: (tx: typeof writer) => unknown) => fn(writer) }),
}));

beforeEach(() => {
  serial = 0;
  data = { users: {}, observationSupervisionAssignments: {} };
  function user(uid: string, role: string, assignment: Row = {}, schoolId = 'A') {
    data.users[uid] = { uid, role, name: uid, schoolId };
    data.observationSupervisionAssignments[schoolId + '__' + uid] = { schoolId, uid, ...assignment };
  }
  user('director', 'Director');
  user('admin', 'Administrator');
  user('head', 'Principal', { academicSupervisionAuthorized: true });
  user('principal', 'Principal');
  user('science', 'Head of Department', { department: 'Science' });
  user('arts', 'Head of Department', { department: 'Arts' });
  user('assigned', 'Head of Department', { assignedTeacherIds: ['teacher'] });
  user('deputy', 'Deputy Head', { assignedTeacherIds: ['teacher'] });
  user('teacher', 'Teacher', { department: 'Science' });
  user('other', 'Teacher');
  user('foreign', 'Director', {}, 'B');
});

const request = (uid: string, query = '', body?: Row, method = body ? 'POST' : 'GET') =>
  new Request('http://localhost/api/observations' + query, {
    method, headers: uid ? { Authorization: 'Bearer ' + uid } : {},
    body: body && JSON.stringify(body),
  });
const params = (id: string) => ({ params: Promise.resolve({id}) });
const patch = (who: string, id: string, action: string, fields: Row = {}) =>
  change(request(who, '/' + id, { action, ...fields }, 'PATCH'), params(id));
async function make(observer = 'director', status = 'draft', extra: Row = {}) {
  const res = await create(request(observer, '', {
    teacherId: 'teacher', classId: 'class', observationDate: '2026-12-18',
    observationType: 'formal', strengths: 'Private evidence', status, ...extra,
  }));
  expect(res.status).toBe(200);
  return (await res.json()).observation as ClassroomObservation;
}
const ratings = (o: ClassroomObservation) => ({
  domainRatings: o.rubricSnapshot.domains.map(d => ({domainId: d.id, rating: 4, evidence: 'Seen'})),
});

it.each(['draft','scheduled','released','acknowledged','follow_up_open','closed'] as const)(
  'CX-02 list and detail matrix for %s', async status => {
    const {id} = await make();
    data.classroomObservations[id].status = status;
    const released = status !== 'draft' && status !== 'scheduled';
    const access = {
      director: true, admin: true, head: true, principal: false,
      science: released, assigned: released, arts: false, deputy: true,
      teacher: released, other: false, foreign: false,
    };
    for (const [who, allowed] of Object.entries(access)) {
      const one = await detail(request(who), params(id));
      const rows = await list(request(who));
      expect(rows.status).toBe(200);
      expect.soft([one.status, (await rows.json()).observations.map((o: ClassroomObservation) => o.id)], who)
        .toEqual(allowed ? [200, [id]] : [403, []]);
    }
    expect((await detail(request(''), params(id))).status).toBe(401);
    expect((await list(request(''))).status).toBe(401);
  }
);

for (const who of ['science', 'assigned']) {
  for (const status of ['draft','scheduled']) {
    it.each(['save_draft','release','correct_rating','add_amendment','update_actions','close'])(
      who + ' cannot %s another observer’s ' + status, async action => {
        const o = await make('director', status);
        const before = structuredClone(data);
        const result = await patch(who, o.id, action, { strengths: 'Changed', ...ratings(o) });
        expect.soft(result.status).toBe(403);
        expect(data).toEqual(before);
      }
    );
  }
}

it('preserves a scoped author’s workflow and excludes a private follow-up from counts, print and appraisal', async () => {
  const o = await make('science', 'scheduled', { strengths: 'Public feedback' });
  expect((await detail(request('science'), params(o.id))).status).toBe(200);
  expect((await patch('science', o.id, 'save_draft', { strengths: 'Public feedback', ...ratings(o) })).status).toBe(200);
  expect((await patch('science', o.id, 'release', { strengths: 'Public feedback', ...ratings(o) })).status).toBe(200);
  const follow = await make('director', 'draft', { observationType: 'follow_up', followUpOfObservationId: o.id });
  const rows: ClassroomObservation[] = (await (await list(request('science'))).json()).observations;
  expect.soft(rows.map(r => r.id)).toEqual([o.id]);
  const html = rows.map(r => buildObservationReportHtml(r, 'Synthetic')).join('');
  expect(html).toContain('Public feedback');
  expect.soft(html).not.toContain('Private evidence');
  expect.soft((await (await list(request('science','?status=draft'))).json()).observations).toEqual([]);
  const {summary} = await (await appraisal(request('science','/appraisal-evidence?teacherId=teacher'))).json();
  expect(summary.eligibleCount).toBe(1);
  expect(JSON.stringify(summary)).not.toContain(follow.id);
  expect((await patch('assigned', o.id, 'close')).status).toBe(200);
});

it('preserves elevated release and blocks self-management, foreign, unrelated and anonymous writes', async () => {
  const o = await make('science');
  for (const who of ['foreign','arts','principal','teacher','other','']) {
    expect((await patch(who, o.id, 'release', ratings(o))).status).toBe(who ? 403 : 401);
  }
  expect((await patch('head', o.id, 'release', ratings(o))).status).toBe(200);
  data.classroomObservations[o.id].teacherId = 'admin';
  expect((await patch('admin', o.id, 'close')).status).toBe(403);
});
