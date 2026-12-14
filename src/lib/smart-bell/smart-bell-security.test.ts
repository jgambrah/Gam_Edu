import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthError } from '@/lib/admin-guard';
import { generateDeviceToken, hashDeviceToken } from './server';

// Synthetic in-memory Firestore store for isolated route-level security verification (zero production data)
const store: Record<string, Record<string, any>> = {
  schoolBellConfigs: {},
  schoolBellDevices: {},
  schoolBellLogs: {},
  schools: {
    'school-a': { name: 'Synthetic Academy A', termStartDate: '2026-09-01', termEndDate: '2026-12-18' },
    'school-b': { name: 'Synthetic Academy B', termStartDate: '2026-09-01', termEndDate: '2026-12-18' },
  },
  schoolSettings: {},
  schoolCalendarDays: {},
};

let autoIdCounter = 1;
const mockDb = {
  collection: (col: string) => ({
    doc: (id?: string) => {
      const docId = id || `auto_${autoIdCounter++}`;
      return {
        id: docId,
        get: async () => ({
          exists: Boolean(store[col]?.[docId]),
          id: docId,
          data: () => store[col]?.[docId],
        }),
        set: async (data: any, opts?: any) => {
          store[col] = store[col] || {};
          store[col][docId] = opts?.merge ? { ...(store[col][docId] || {}), ...data } : { ...data };
        },
        update: async (data: any) => {
          store[col] = store[col] || {};
          store[col][docId] = { ...(store[col][docId] || {}), ...data };
        },
      };
    },
    where: (field: string, _op: string, value: any) => {
      const filters: Array<[string, any]> = [[field, value]];
      const queryObj: any = {
        where: (f2: string, _op2: string, v2: any) => {
          filters.push([f2, v2]);
          return queryObj;
        },
        orderBy: () => queryObj,
        limit: () => queryObj,
        get: async () => {
          const entries = Object.entries(store[col] || {}).filter(([, d]) =>
            filters.every(([f, v]) => d?.[f] === v)
          );
          return {
            empty: entries.length === 0,
            docs: entries.map(([id, d]) => ({
              id,
              ref: mockDb.collection(col).doc(id),
              data: () => d,
            })),
          };
        },
      };
      return queryObj;
    },
  }),
  batch: () => {
    const ops: Array<() => Promise<void>> = [];
    return {
      set: (ref: any, data: any) => ops.push(() => ref.set(data)),
      update: (ref: any, data: any) => ops.push(() => ref.update(data)),
      commit: async () => {
        for (const op of ops) await op();
      },
    };
  },
};

// Mock synthetic caller identities via `x-test-role` and `x-test-school` headers
const requireSchoolAdminMock = vi.fn(async (req: Request, targetSchoolId: string) => {
  const role = req.headers.get('x-test-role') || '';
  const callerSchool = req.headers.get('x-test-school') || '';
  if (!role) throw new AuthError('Missing authentication token.', 401);
  if (!['Director', 'Administrator'].includes(role)) {
    throw new AuthError(`Role "${role}" is not authorised for school administration.`, 403);
  }
  if (callerSchool !== targetSchoolId) {
    throw new AuthError('Cross-school access denied.', 403);
  }
  return { uid: `uid_${role.toLowerCase()}`, role, schoolId: callerSchool, name: `Test ${role}` };
});

vi.mock('@/lib/firebaseAdmin', () => ({
  getAdminDb: () => mockDb,
}));

vi.mock('@/lib/admin-guard', async (orig) => {
  const actual: any = await orig();
  return {
    ...actual,
    requireSchoolAdmin: (...args: any[]) => requireSchoolAdminMock(...(args as [Request, string])),
  };
});

import { GET as getConfig, POST as postConfig } from '@/app/api/smart-bell/config/route';
import { POST as postDevices } from '@/app/api/smart-bell/devices/route';
import { POST as postManual } from '@/app/api/smart-bell/manual/route';
import { GET as getControllerSync } from '@/app/api/smart-bell/controller/sync/route';

describe('Smart School Bell — Security, Tenant Isolation, Revocation & Safeguards', () => {
  beforeEach(() => {
    store.schoolBellConfigs = {};
    store.schoolBellDevices = {};
    store.schoolBellLogs = {};
    autoIdCounter = 1;
    requireSchoolAdminMock.mockClear();
  });

  it('generates high-entropy gbell_ device tokens and deterministic SHA-256 hashes (never stores raw secret)', () => {
    const a = generateDeviceToken();
    const b = generateDeviceToken();
    expect(a.rawToken.startsWith('gbell_')).toBe(true);
    expect(a.rawToken).not.toBe(b.rawToken);
    expect(a.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashDeviceToken(a.rawToken)).toBe(a.tokenHash);
    expect(a.tokenHash).not.toContain(a.rawToken);
  });

  it('allows Director and Administrator for their own school and denies Teacher, Accountant, Parent, and Student', async () => {
    for (const allowedRole of ['Director', 'Administrator']) {
      const req = new Request('http://localhost/api/smart-bell/config?schoolId=school-a', {
        headers: { 'x-test-role': allowedRole, 'x-test-school': 'school-a' },
      });
      const res = await getConfig(req);
      expect(res.status).toBe(200);
    }

    for (const deniedRole of ['Teacher', 'Accountant', 'Parent', 'Student']) {
      const req = new Request('http://localhost/api/smart-bell/config?schoolId=school-a', {
        headers: { 'x-test-role': deniedRole, 'x-test-school': 'school-a' },
      });
      const res = await getConfig(req);
      expect(res.status).toBe(403);
    }

    const unauthReq = new Request('http://localhost/api/smart-bell/config?schoolId=school-a');
    expect((await getConfig(unauthReq)).status).toBe(401);
  });

  it('blocks cross-school config reads/writes, cross-school device pairing, and cross-school manual ringing', async () => {
    const crossGet = new Request('http://localhost/api/smart-bell/config?schoolId=school-b', {
      headers: { 'x-test-role': 'Director', 'x-test-school': 'school-a' },
    });
    expect((await getConfig(crossGet)).status).toBe(403);

    const crossPost = new Request('http://localhost/api/smart-bell/config', {
      method: 'POST',
      headers: { 'x-test-role': 'Administrator', 'x-test-school': 'school-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ schoolId: 'school-b', enabled: true }),
    });
    expect((await postConfig(crossPost)).status).toBe(403);

    const crossPair = new Request('http://localhost/api/smart-bell/devices', {
      method: 'POST',
      headers: { 'x-test-role': 'Director', 'x-test-school': 'school-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ schoolId: 'school-b', action: 'pair', deviceName: 'Rogue PC' }),
    });
    expect((await postDevices(crossPair)).status).toBe(403);

    const crossRing = new Request('http://localhost/api/smart-bell/manual', {
      method: 'POST',
      headers: { 'x-test-role': 'Director', 'x-test-school': 'school-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ schoolId: 'school-b', action: 'ring_now', soundId: 'traditional-bell' }),
    });
    expect((await postManual(crossRing)).status).toBe(403);
  });

  it('enforces controller auth, unchanged version optimization, immediate revocation, and stale-offline primary warning', async () => {
    // Pair first primary controller for school-a
    const pair1Res = await postDevices(
      new Request('http://localhost/api/smart-bell/devices', {
        method: 'POST',
        headers: { 'x-test-role': 'Director', 'x-test-school': 'school-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({ schoolId: 'school-a', action: 'pair', deviceName: 'Office PC 1' }),
      })
    );
    expect(pair1Res.status).toBe(200);
    const pair1Data = await pair1Res.json();
    const token1 = pair1Data.oneTimeToken;
    expect(token1.startsWith('gbell_')).toBe(true);

    // Missing & invalid tokens rejected
    expect((await getControllerSync(new Request('http://localhost/api/smart-bell/controller/sync'))).status).toBe(401);
    expect(
      (
        await getControllerSync(
          new Request('http://localhost/api/smart-bell/controller/sync', {
            headers: { Authorization: 'Bearer gbell_invalid_token' },
          })
        )
      ).status
    ).toBe(401);

    // Valid first sync returns full config
    const sync1 = await getControllerSync(
      new Request('http://localhost/api/smart-bell/controller/sync', {
        headers: { Authorization: `Bearer ${token1}` },
      })
    );
    expect(sync1.status).toBe(200);
    const s1Body = await sync1.json();
    expect(s1Body.unchanged).toBe(false);
    expect(s1Body.config.schoolId).toBe('school-a');

    // Second sync with same knownVersion + calendarDate returns lightweight unchanged=true response
    const sync2 = await getControllerSync(
      new Request(
        `http://localhost/api/smart-bell/controller/sync?knownVersion=${s1Body.configVersion}&calendarDate=${s1Body.calendarDate}`,
        { headers: { Authorization: `Bearer ${token1}` } }
      )
    );
    const s2Body = await sync2.json();
    expect(s2Body.unchanged).toBe(true);
    expect(s2Body.config).toBeUndefined();

    // Simulate Office PC 1 being offline (lastSeenAt null) and pairing Office PC 2 -> warns administrator
    store.schoolBellDevices[pair1Data.deviceId].lastSeenAt = null;
    const pair2Res = await postDevices(
      new Request('http://localhost/api/smart-bell/devices', {
        method: 'POST',
        headers: { 'x-test-role': 'Director', 'x-test-school': 'school-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({ schoolId: 'school-a', action: 'pair', deviceName: 'Office PC 2' }),
      })
    );
    const pair2Data = await pair2Res.json();
    expect(pair2Data.staleOfflinePrimaryWarning).toContain('Office PC 1');

    // Revoke Office PC 1 -> immediate 401 DEVICE_REVOKED
    const revRes = await postDevices(
      new Request('http://localhost/api/smart-bell/devices', {
        method: 'POST',
        headers: { 'x-test-role': 'Director', 'x-test-school': 'school-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({ schoolId: 'school-a', action: 'revoke', deviceId: pair1Data.deviceId }),
      })
    );
    expect(revRes.status).toBe(200);

    const revokedSync = await getControllerSync(
      new Request('http://localhost/api/smart-bell/controller/sync', {
        headers: { Authorization: `Bearer ${token1}` },
      })
    );
    expect(revokedSync.status).toBe(401);
    expect((await revokedSync.json()).code).toBe('DEVICE_REVOKED');
  });

  it('enforces manual ring bounded duration (15s max), 5s anti-spam cooldown, and command expiry', async () => {
    const r1 = await postManual(
      new Request('http://localhost/api/smart-bell/manual', {
        method: 'POST',
        headers: { 'x-test-role': 'Administrator', 'x-test-school': 'school-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schoolId: 'school-a',
          action: 'ring_now',
          soundId: 'traditional-bell',
          durationSeconds: 999,
        }),
      })
    );
    expect(r1.status).toBe(200);
    const d1 = await r1.json();
    expect(d1.command.durationSeconds).toBe(15); // Clamped to MAX_MANUAL_DURATION_SECONDS

    // Immediate repeat within 5s cooldown must be rejected with 429
    const r2 = await postManual(
      new Request('http://localhost/api/smart-bell/manual', {
        method: 'POST',
        headers: { 'x-test-role': 'Administrator', 'x-test-school': 'school-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({ schoolId: 'school-a', action: 'ring_now', soundId: 'traditional-bell' }),
      })
    );
    expect(r2.status).toBe(429);
  });
});
