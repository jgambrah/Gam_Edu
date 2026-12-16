/**
 * Independent audit, Academic Calculation Integrity Phase 2, checkpoint 3 (Claude, auditor).
 * Executes the REAL Cloud Function code (executeAcademicClose, requestTermUnlock) against an in-memory Firestore with
 * fault injection, using document shapes and identifiers exactly as the production page and functions produce them
 * (real term ids "YYYY-YYYY_Tn", real snapshot ids from buildAcademicSnapshotDocId). Synthetic data only.
 *
 * Convention (as in checkpoints 1 and 2): it.fails = the REQUIRED behaviour is asserted and the test passes only while
 * the defect exists; CHARACTERISATION pins current behaviour; plain it() = permanent acceptance assertion.
 */
import { describe, it, expect } from 'vitest';
import { requestTermUnlock } from '../../../functions/src/term-management';
import { executeAcademicClose } from '../../../functions/src/academic-rollover';
import { buildAcademicSnapshotDocId } from '@/lib/academic-series';

// ------------------------------------------------------------------ in-memory Firestore with fault injection
type Doc = Record<string, any>;
function makeDb(seed: Record<string, Doc> = {}, opts: { failCommitNumbers?: number[] } = {}) {
    const store = new Map<string, Doc>(Object.entries(seed));
    let commitCount = 0;
    const log: string[] = [];
    const mkRef = (path: string): any => ({
        path, id: path.split('/').pop(),
        get: async () => ({ exists: store.has(path), id: path.split('/').pop(), data: () => store.get(path), ref: mkRef(path) }),
        set: async (d: Doc, o?: any) => { store.set(path, o?.merge ? { ...(store.get(path) || {}), ...d } : d); },
        collection: (n: string) => mkCol(`${path}/${n}`),
    });
    const cmp = (a: any, op: string, b: any) => {
        const av = a?.toMillis ? a.toMillis() : a instanceof Date ? a.getTime() : a, bv = b instanceof Date ? b.getTime() : b;
        return op === '==' ? av === bv : op === '>=' ? av >= bv : op === '<=' ? av <= bv : false;
    };
    const mkCol = (col: string, filters: Array<[string, string, any]> = []): any => ({
        doc: (id: string) => mkRef(`${col}/${id}`),
        add: async (d: Doc) => { store.set(`${col}/auto_${store.size}_${Math.random().toString(36).slice(2, 7)}`, d); },
        where: (f: string, op: string, v: any) => mkCol(col, [...filters, [f, op, v]]),
        get: async () => {
            const docs = [...store.entries()]
                .filter(([p]) => p.startsWith(col + '/') && !p.slice(col.length + 1).includes('/'))
                .filter(([, d]) => filters.every(([f, op, v]) => cmp(d[f], op, v)))
                .map(([p]) => ({ id: p.split('/').pop()!, ref: mkRef(p), exists: true, data: () => store.get(p) }));
            return { docs, forEach: (cb: any) => docs.forEach(cb), empty: docs.length === 0, size: docs.length };
        },
    });
    const db: any = {
        collection: (n: string) => mkCol(n),
        runTransaction: async (fn: any) => fn({ get: (r: any) => r.get(), set: (r: any, d: Doc, o?: any) => r.set(d, o) }),
        batch: () => {
            const ops: Array<() => void> = [];
            return {
                set: (r: any, d: Doc, o?: any) => ops.push(() => store.set(r.path, o?.merge ? { ...(store.get(r.path) || {}), ...d } : d)),
                update: (r: any, d: Doc) => ops.push(() => store.set(r.path, { ...(store.get(r.path) || {}), ...d })),
                delete: (r: any) => ops.push(() => { store.delete(r.path); }),
                commit: async () => {
                    commitCount++;
                    log.push(`commit#${commitCount}(${ops.length} ops)`);
                    if (opts.failCommitNumbers?.includes(commitCount)) throw new Error(`injected commit failure #${commitCount}`);
                    ops.forEach(f => f());
                },
            };
        },
    };
    const keys = (prefix: string) => [...store.keys()].filter(k => k.startsWith(prefix));
    return { db, store, keys, log, get: (p: string) => store.get(p) };
}

const S = 'school-A', S2 = 'school-B';
const T1 = '2026-2027_T1', T2 = '2026-2027_T2';
const frozenId = (school: string, stu: string, t: string) => `term_report_card_${school}_${stu}_${t}`;
const card = (school: string, stu: string, t: string, total: number, extra: Doc = {}) => ({
    schoolId: school, studentId: stu, termId: t, academicYear: t.slice(0, 9), term: t.endsWith('T1') ? 'First Term' : 'Second Term',
    status: 'Published', caWeight: 50, examWeight: 50, overallTotal: total, classId: 'c1',
    digitalFingerprint: 'fp-' + stu, headmasterSignedAt: '2026-12-01', headmasterSignatureUrl: 'sig://' + stu, ...extra,
});
// A snapshot exactly as reports/academics/page.tsx writes it (no termId field; id from buildAcademicSnapshotDocId)
const pageSnapshot = (school: string, year: string, term: string, cls: string, archived: boolean) => ({
    id: buildAcademicSnapshotDocId(school, year, term, cls, 'end_of_term'),
    doc: { schoolId: school, academicYear: year, term, classId: cls, reportSeries: 'end_of_term', isArchived: archived, calcVersion: 4, caWeight: 50, examWeight: 50 },
});
const addSnap = (seed: Record<string, Doc>, s: ReturnType<typeof pageSnapshot>) => { seed[`academic_report_snapshots/${s.id}`] = s.doc; };

const unlockSeed = (n = 1) => {
    const seed: Record<string, Doc> = {};
    for (let i = 1; i <= n; i++) {
        seed[`term_report_cards/${frozenId(S, 'st' + i, T1)}`] = { ...card(S, 'st' + i, T1, 78), isLocked: true, isArchived: true };
    }
    seed[`term_report_cards/${frozenId(S, 'st1', T2)}`] = { ...card(S, 'st1', T2, 64), isLocked: true, isArchived: true };
    seed[`term_report_cards/${frozenId(S2, 'st9', T1)}`] = { ...card(S2, 'st9', T1, 55), isLocked: true, isArchived: true };
    return seed;
};
const unlock = (f: ReturnType<typeof makeDb>, extra: Doc = {}) =>
    requestTermUnlock({ schoolId: S, termId: T1, reason: 'correct a mark', requestedBy: 'admin', db: f.db, ...extra } as any);
const termMeta = (f: ReturnType<typeof makeDb>, school = S, t = T1) => f.get(`schoolSettings/${school}/terms/${t}`);

// ================================================================ U: unlock transaction and archive lifecycle (ACAD-13, ACAD-16)
describe('U. Term unlock: archive lifecycle and failure handling (ACAD-13, ACAD-16)', () => {
    it('successful unlock: archive holds the ORIGINAL figures, fingerprint and signature; frozen card kept; audit lists counts', async () => {
        const f = makeDb(unlockSeed());
        const r = await unlock(f);
        const arch = f.get(`term_report_cards_archive/${r.preservedArchiveIds[0]}`)!;
        expect(arch.overallTotal).toBe(78); expect(arch.digitalFingerprint).toBe('fp-st1'); expect(arch.headmasterSignatureUrl).toBe('sig://st1');
        expect(arch.schoolId).toBe(S); expect(arch.archivedReason).toBe('correct a mark');
        expect(f.get(`term_report_cards/${frozenId(S, 'st1', T1)}`)!.overallTotal).toBe(78);
        const audit = f.get(r.auditLogId)!; void audit;
        const a = [...f.store.entries()].find(([p]) => p.startsWith('auditLogs/'))![1];
        expect(a.preservedFrozenCardsCount).toBe(1);
    });

    it('ACAD-16 CLOSED: a failed archive write makes the unlock FAIL; no unlock metadata, no audit entry', async () => {
        const f = makeDb(unlockSeed(), { failCommitNumbers: [1] });
        await expect(unlock(f)).rejects.toThrow(/injected commit failure/);
        expect(termMeta(f)).toBeUndefined();
        expect(f.keys('auditLogs/').length).toBe(0);
        expect(f.get('schoolSettings/' + S)?.isTermCorrectionActive).toBeUndefined();
    });

    it('ACAD-16 CLOSED: a failed frozen-card QUERY is no longer swallowed (unlock fails)', async () => {
        const f = makeDb(unlockSeed());
        const realCollection = f.db.collection;
        f.db.collection = (n: string) => {
            const c = realCollection(n);
            if (n === 'term_report_cards') return { ...c, where: () => ({ where: () => ({ get: async () => { throw new Error('query down'); } }) }) };
            return c;
        };
        await expect(unlock(f)).rejects.toThrow(/query down/);
        expect(termMeta(f)).toBeUndefined();
    });

    it('partial archive failure (250 cards, second archive batch fails): unlock fails closed; first 200 archived; frozen cards untouched; no unlock state', async () => {
        const f = makeDb(unlockSeed(250), { failCommitNumbers: [2] });
        await expect(unlock(f, { idempotencyKey: 'k1' })).rejects.toThrow();
        expect(f.keys('term_report_cards_archive/').length).toBe(200);
        expect(termMeta(f)).toBeUndefined();
        for (let i = 1; i <= 250; i++) expect(f.get(`term_report_cards/${frozenId(S, 'st' + i, T1)}`)!.overallTotal).toBe(78);
    });

    it('retry after failure with the same idempotency key is idempotent: 250 archives, no duplicates, unlock completes', async () => {
        const seed = unlockSeed(250);
        const f = makeDb(seed, { failCommitNumbers: [2] });
        await expect(unlock(f, { idempotencyKey: 'k1' })).rejects.toThrow();
        await unlock(f, { idempotencyKey: 'k1' });
        expect(f.keys('term_report_cards_archive/').length).toBe(250);
        expect(termMeta(f)!.isUnlockedForCorrection).toBe(true);
    });

    it('CHARACTERISATION: a retry WITHOUT a key creates a second full set of archives (no deduplication; storage growth, not loss)', async () => {
        const f = makeDb(unlockSeed(3), { failCommitNumbers: [2] });
        await expect(unlock(f)).rejects.toThrow();            // archive batch committed once (3 docs) then metadata... fails at commit 2? see below
        const before = f.keys('term_report_cards_archive/').length;
        await new Promise(r => setTimeout(r, 5));
        await unlock(f);
        expect(f.keys('term_report_cards_archive/').length).toBeGreaterThanOrEqual(before + 3);
    });

    it('concurrent unlock requests with different keys both succeed and each writes a full archive set (CHARACTERISATION: no mutual exclusion; originals remain intact)', async () => {
        const f = makeDb(unlockSeed(2));
        await Promise.all([unlock(f, { idempotencyKey: 'a' }), unlock(f, { idempotencyKey: 'b' })]);
        expect(f.keys('term_report_cards_archive/').length).toBe(4);
        expect(f.get(`term_report_cards/${frozenId(S, 'st1', T1)}`)!.overallTotal).toBe(78);
    });

    it('other school and other term: frozen cards untouched, nothing archived for them', async () => {
        const f = makeDb(unlockSeed());
        await unlock(f);
        expect(f.keys('term_report_cards_archive/').every(k => k.includes(S) && k.includes(T1))).toBe(true);
        expect(f.get(`term_report_cards/${frozenId(S2, 'st9', T1)}`)!.unlockedForCorrection).toBeUndefined();
        expect(f.get(`term_report_cards/${frozenId(S, 'st1', T2)}`)!.unlockedForCorrection).toBeUndefined();
    });

    it('operational limit: the audit entry embeds every archive id (array); size grows linearly with cohort (CHARACTERISATION)', async () => {
        const f = makeDb(unlockSeed(600));
        await unlock(f);
        const a = [...f.store.entries()].find(([p]) => p.startsWith('auditLogs/'))![1];
        const bytes = JSON.stringify(a).length;
        expect(a.preservedArchiveIds.length).toBe(600);
        // 1 MiB Firestore document ceiling is reached at roughly this many cards:
        const perCard = bytes / 600;
        expect(Math.floor(1_000_000 / perCard)).toBeGreaterThan(5000);
        expect(Math.floor(1_000_000 / perCard)).toBeLessThan(40000);
    });
});

// ================================================================ V: snapshot scoping with PRODUCTION identifiers (ACAD-17)
describe('V. Snapshot scoping at unlock with production snapshot identifiers (ACAD-17)', () => {
    const variants = ['2026/2027', '2026-2027', '2026 / 2027'];
    for (const yr of variants) {
        it.fails(`REQUIRED: unlock deletes the unlocked term's own snapshot (page-written id, year "${yr}") and keeps other terms`, async () => {
            const seed = unlockSeed();
            const mine = pageSnapshot(S, yr, 'First Term', 'c1', true);
            const other = pageSnapshot(S, yr, 'Second Term', 'c1', true);
            addSnap(seed, mine); addSnap(seed, other);
            const f = makeDb(seed);
            await unlock(f);
            expect(f.store.has(`academic_report_snapshots/${mine.id}`)).toBe(false);   // must be invalidated
            expect(f.store.has(`academic_report_snapshots/${other.id}`)).toBe(true);   // must survive
        });
    }
    it('CHARACTERISATION: with production identifiers the term match finds NOTHING: neither the unlocked term nor any other snapshot is touched', async () => {
        const seed = unlockSeed();
        const mine = pageSnapshot(S, '2026/2027', 'First Term', 'c1', true);
        addSnap(seed, mine);
        const f = makeDb(seed);
        const r = await unlock(f);
        expect(r.invalidatedSnapshotIds).toEqual([]);
        expect(f.store.has(`academic_report_snapshots/${mine.id}`)).toBe(true);
    });
    it('the unit-test style fixture (explicit termId field on the snapshot) matches, which is why Gemini\'s tests are green (CHARACTERISATION of the test gap)', async () => {
        const seed = unlockSeed();
        seed[`academic_report_snapshots/x`] = { schoolId: S, termId: T1 };
        const f = makeDb(seed);
        const r = await unlock(f);
        expect(r.invalidatedSnapshotIds).toEqual(['x']);
    });
    it.fails('REQUIRED: after unlock, correction and re-close, an archived snapshot built BEFORE the correction must not survive to serve old figures', async () => {
        const seed = unlockSeed();
        const snap = pageSnapshot(S, '2026/2027', 'First Term', 'c1', true);
        addSnap(seed, snap);
        const f = makeDb(seed);
        await unlock(f);
        expect(f.store.has(`academic_report_snapshots/${snap.id}`)).toBe(false);
    });
});

// ================================================================ C: term close, period configuration persistence (ACAD-03)
const closeSeed = (over: { schoolSettings?: Doc; cardWeights?: [number, number]; extra?: Record<string, Doc> } = {}) => {
    const seed: Record<string, Doc> = {
        [`schoolSettings/${S}`]: { caWeight: 30, examWeight: 70, ...(over.schoolSettings || {}) },
        [`classes/c1`]: { schoolId: S, name: 'Basic 4' },
        [`report-cards/rc1`]: { ...card(S, 'st1', T1, 78), caWeight: over.cardWeights?.[0] ?? 50, examWeight: over.cardWeights?.[1] ?? 50, status: 'Published' },
        [`report-cards/rc2`]: { ...card(S, 'st2', T1, 61), caWeight: over.cardWeights?.[0] ?? 50, examWeight: over.cardWeights?.[1] ?? 50, status: 'Draft' },
        ...(over.extra || {}),
    };
    return seed;
};
const close = (f: ReturnType<typeof makeDb>) => executeAcademicClose(S, T1, 'admin', { db: f.db });

describe('C. Term close: period configuration persistence and provenance (ACAD-03)', () => {
    it('close persists a root period config and an immutable revision with the school weights', async () => {
        const f = makeDb(closeSeed());
        const r = await close(f);
        expect(r.periodConfigId).toBe(`${S}__${T1}`);
        const root = f.get(`academicPeriodConfigs/${S}__${T1}`)!;
        const rev = f.get(`academicPeriodConfigs/${S}__${T1}/revisions/rev_0001`)!;
        expect(root.state).toBe('historical_locked'); expect(rev.immutable).toBe(true);
        expect(rev.defaultWeights).toMatchObject({ caWeight: 30, examWeight: 70 });
        expect(root.schoolId).toBe(S);
    });

    it('frozen cards are stamped with config id, revision id and version', async () => {
        const f = makeDb(closeSeed());
        await close(f);
        const fz = f.get(`term_report_cards/${frozenId(S, 'st1', T1)}`)!;
        expect(fz.configDocId).toBe(`${S}__${T1}`); expect(fz.configRevisionId).toBe('rev_0001'); expect(fz.configVersion).toBe(1);
    });

    it.fails('REQUIRED: the provenance stamped on a card must describe the configuration the card was actually issued under (card says 50/50)', async () => {
        const f = makeDb(closeSeed({ cardWeights: [50, 50], schoolSettings: { caWeight: 30, examWeight: 70 } }));
        await close(f);
        const fz = f.get(`term_report_cards/${frozenId(S, 'st1', T1)}`)!;
        const rev = f.get(`academicPeriodConfigs/${S}__${T1}/revisions/${fz.configRevisionId}`)!;
        expect(rev.defaultWeights.caWeight).toBe(fz.caWeight);
    });

    it('CHARACTERISATION: the period configuration is captured from the school settings at close time, whatever the cards say (it can contradict the issued cards)', async () => {
        const f = makeDb(closeSeed({ cardWeights: [50, 50], schoolSettings: { caWeight: 30, examWeight: 70 } }));
        await close(f);
        const root = f.get(`academicPeriodConfigs/${S}__${T1}`)!;
        expect(root.defaultWeights.caWeight).toBe(30);
        expect(f.get(`term_report_cards/${frozenId(S, 'st1', T1)}`)!.caWeight).toBe(50);
    });

    it.fails('REQUIRED (H7 / no invented evidence): a closed period must not be stamped with a ranking policy nobody configured (live behaviour was total / total-then-average)', async () => {
        const f = makeDb(closeSeed());
        await close(f);
        expect(f.get(`academicPeriodConfigs/${S}__${T1}`)!.rankingPolicy).not.toBe('average');
    });

    it.fails('REQUIRED: re-closing after a correction keeps the root configuration of the closed period unchanged when the school has since changed its weights', async () => {
        const f = makeDb(closeSeed());
        await close(f);
        // school moves to 40/60 for later terms; an administrator then corrects term 1 and re-closes it
        f.store.set(`schoolSettings/${S}`, { caWeight: 40, examWeight: 60 });
        f.store.set(`schoolSettings/${S}/terms/${T1}`, { ...(f.get(`schoolSettings/${S}/terms/${T1}`) || {}), academicClosedAt: null });
        await close(f);
        expect(f.get(`academicPeriodConfigs/${S}__${T1}`)!.defaultWeights.caWeight).toBe(30);
    });

    it('CHARACTERISATION: a re-close adds revision 2 with the NEW weights; revision 1 stays immutable but the root (read by the Master Sheet) now shows 40/60', async () => {
        const f = makeDb(closeSeed());
        await close(f);
        f.store.set(`schoolSettings/${S}`, { caWeight: 40, examWeight: 60 });
        f.store.set(`schoolSettings/${S}/terms/${T1}`, { academicClosedAt: null });
        await close(f);
        expect(f.get(`academicPeriodConfigs/${S}__${T1}/revisions/rev_0001`)!.defaultWeights.caWeight).toBe(30);
        expect(f.get(`academicPeriodConfigs/${S}__${T1}/revisions/rev_0002`)!.defaultWeights.caWeight).toBe(40);
        expect(f.get(`academicPeriodConfigs/${S}__${T1}`)!.defaultWeights.caWeight).toBe(40);
    });

    it('interrupted close (second chunk fails): the term is NOT marked closed, but a historical_locked configuration is already persisted (CHARACTERISATION)', async () => {
        const seed = closeSeed();
        for (let i = 3; i <= 450; i++) seed[`report-cards/rc${i}`] = { ...card(S, 'st' + i, T1, 50), status: 'Draft' };
        const f = makeDb(seed, { failCommitNumbers: [2] });
        await expect(close(f)).rejects.toThrow();
        expect(f.get(`academicPeriodConfigs/${S}__${T1}`)!.state).toBe('historical_locked');
        expect(f.get(`schoolSettings/${S}/terms/${T1}`)!.academicClosedAt).toBeFalsy();
    });

    it.fails('REQUIRED (ACAD-17): closing a term deletes only that term\'s snapshots, using production snapshot ids; other closed terms\' archived snapshots survive', async () => {
        const extra: Record<string, Doc> = {};
        const mine = pageSnapshot(S, '2026/2027', 'First Term', 'c1', false);
        const other = pageSnapshot(S, '2026/2027', 'Second Term', 'c1', true);
        const otherYear = pageSnapshot(S, '2025/2026', 'First Term', 'c1', true);
        [mine, other, otherYear].forEach(s => addSnap(extra, s));
        const f = makeDb(closeSeed({ extra }));
        await close(f);
        expect(f.store.has(`academic_report_snapshots/${mine.id}`)).toBe(false);
        expect(f.store.has(`academic_report_snapshots/${other.id}`)).toBe(true);
        expect(f.store.has(`academic_report_snapshots/${otherYear.id}`)).toBe(true);
    });

    it('CHARACTERISATION (ACAD-17 after fix): with production ids the close removes NO snapshot (term match never fires); older terms are safe because nothing is deleted at all', async () => {
        const extra: Record<string, Doc> = {};
        const mine = pageSnapshot(S, '2026/2027', 'First Term', 'c1', false);
        const other = pageSnapshot(S, '2025/2026', 'First Term', 'c1', true);
        [mine, other].forEach(s => addSnap(extra, s));
        const f = makeDb(closeSeed({ extra }));
        await close(f);
        expect(f.store.has(`academic_report_snapshots/${mine.id}`)).toBe(true);
        expect(f.store.has(`academic_report_snapshots/${other.id}`)).toBe(true);
    });

    it('cross-school isolation at close: another school\'s cards, snapshots and configs are untouched', async () => {
        const extra: Record<string, Doc> = {
            [`report-cards/other`]: { ...card(S2, 'x', T1, 40), status: 'Published' },
            [`academicPeriodConfigs/${S2}__${T1}`]: { schoolId: S2, defaultWeights: { caWeight: 20, examWeight: 80 } },
        };
        const f = makeDb(closeSeed({ extra }));
        await close(f);
        expect(f.get(`academicPeriodConfigs/${S2}__${T1}`)!.defaultWeights.caWeight).toBe(20);
        expect(f.keys('term_report_cards/').every(k => !k.includes(S2))).toBe(true);
    });

    it('full cycle close -> unlock -> correct -> re-close keeps every issued version retrievable (archive 78), live frozen card shows the correction', async () => {
        const f = makeDb(closeSeed());
        await close(f);
        await requestTermUnlock({ schoolId: S, termId: T1, reason: 'fix', requestedBy: 'admin', db: f.db, idempotencyKey: 'u1' } as any);
        f.store.set('report-cards/rc1', { ...f.get('report-cards/rc1')!, overallTotal: 83 });
        f.store.set(`schoolSettings/${S}/terms/${T1}`, { ...(f.get(`schoolSettings/${S}/terms/${T1}`) || {}), academicClosedAt: null });
        await close(f);
        const fz = f.get(`term_report_cards/${frozenId(S, 'st1', T1)}`)!;
        expect(fz.overallTotal).toBe(83);
        const archived = f.keys('term_report_cards_archive/').map(k => f.get(k)!.overallTotal);
        expect(archived).toContain(78);
    });
});

// ================================================================ W: production wiring (static, ACAD-18 / ACAD-11 / ACAD-03 consumption)
import { readFileSync } from 'fs';
import { resolve } from 'path';
const src = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r/g, '');
describe('W. Production wiring checks (static source inspection; supplements the behavioural tests above)', () => {
    const page = src('src/app/dashboard/reports/academics/page.tsx');
    const mgr = src('src/app/dashboard/report-cards/report-card-manager.tsx');
    it('ACAD-18 progress: freshness call supplies config version/revision, grading hash, ranking, absence, aggregation and roster basis', () => {
        for (const k of ['targetConfigVersion', 'targetConfigRevisionId', 'targetGradingSystemHash', 'targetRankingPolicy', 'targetAbsencePolicy', 'targetAggregationPolicy', 'targetRosterBasis']) expect(page).toContain(k + ':');
    });
    it.fails('REQUIRED (ACAD-18): the production freshness call also supplies the roster and subject signatures', () => {
        expect(page).toMatch(/targetRosterSignature\s*:/);
        expect(page).toMatch(/targetSubjectSignature\s*:/);
    });
    it('ACAD-03 consumption: only the Master Sheet reads academicPeriodConfigs; Report Card Manager does not (CHARACTERISATION of the gap)', () => {
        expect(page).toContain('academicPeriodConfigs');
        expect(mgr).not.toContain('academicPeriodConfigs');
        expect(mgr).not.toContain('resolveAcademicPeriodConfig');
    });
    it.fails('REQUIRED (ACAD-03 criterion: consumed by every reporting path): Report Card Manager resolves the historical period configuration', () => {
        expect(mgr).toMatch(/academicPeriodConfigs|resolveAcademicPeriodConfig/);
    });
    it('ACAD-11 inconsistency: Report Card Manager defaults the ranking policy to "average" whereas the Master Sheet defaults to "total_then_average" (CHARACTERISATION)', () => {
        expect(mgr).toMatch(/rankingPolicy as AcademicRankingPolicy\) \|\| 'average'/);
        expect(page).toMatch(/return 'total_then_average';\n\s*\}, \[isMockSeries/);
    });
    it.fails('REQUIRED (ACAD-11): the Report Card Manager and the Master Sheet resolve the same ranking policy for the same school and period', () => {
        const d1 = /rankingPolicy as AcademicRankingPolicy\) \|\| '([a-z_]+)'/.exec(mgr)?.[1];
        const d2 = /return '(total_then_average|average|total_marks)';\n\s*\}, \[isMockSeries/.exec(page)?.[1];
        expect(d1).toBe(d2);
    });
    it('ACAD-15: neither production ranking caller passes expected-subject counts via options; counts come from the standing inputs', () => {
        expect(mgr).toContain('expectedClassSubjectsCount');
    });
    it('ACAD-09 progress: both amend and re-publish paths run in a Firestore transaction and write an immutable revisions document', () => {
        expect((mgr.match(/runTransaction\(firestore!/g) || []).length).toBeGreaterThanOrEqual(2);
        expect((mgr.match(/'revisions', rev\.revisionId/g) || []).length).toBeGreaterThanOrEqual(2);
    });
    it.fails('REQUIRED (ACAD-09): the amend path stamps the card\'s own historical configRevisionId (not only the live school config version)', () => {
        const amend = mgr.slice(mgr.indexOf('Transactional read-modify-write'), mgr.indexOf('Transactional read-modify-write') + 1500);
        expect(amend).toMatch(/configRevisionId/);
    });
    it('ACAD-13 retrieval: the archive reader exists only in functions/src and no route or UI calls it (CHARACTERISATION)', () => {
        const fn = src('functions/src/term-management.ts');
        expect(fn).toContain('listPreservedTermReportCardArchives');
        expect(page + mgr).not.toContain('listPreservedTermReportCardArchives');
        expect(page + mgr).not.toContain('term_report_cards_archive');
    });
    it.fails('REQUIRED (ACAD-13): authorised users can retrieve archived versions through a real app workflow', () => {
        expect(page + mgr).toMatch(/term_report_cards_archive|listPreservedTermReportCardArchives/);
    });
    it('ACAD-08 rules boundary is shallow: it checks scores/maxScore/status only, not school identity, bonus policy or authorised corrections (CHARACTERISATION)', () => {
        const rules = src('firestore.rules');
        const fnBody = rules.slice(rules.indexOf('function isValidAssessmentPayload'), rules.indexOf('function isValidAssessmentPayload') + 600);
        expect(fnBody).not.toMatch(/exemptionApprovedBy|allowBonus|schoolId/);
        expect(fnBody).toContain('data.score >= 0');
    });
    it('rules parity: firestore.rules and src/firestore.rules are byte-identical', () => {
        expect(src('firestore.rules')).toBe(src('src/firestore.rules'));
    });
    it.fails('REQUIRED (ACAD-08): rules reject score > maxScore on a non-bonus assessment (client validator is bypassable by direct writes)', () => {
        const rules = src('firestore.rules');
        const fnBody = rules.slice(rules.indexOf('function isValidAssessmentPayload'), rules.indexOf('function isValidAssessmentPayload') + 600);
        expect(fnBody).toMatch(/score\s*<=\s*[^;]*maxScore|maxScore\s*>=\s*[^;]*score/);
    });
});
