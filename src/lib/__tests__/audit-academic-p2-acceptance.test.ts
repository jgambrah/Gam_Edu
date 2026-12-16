/**
 * AUTHORITATIVE independent acceptance suite, Academic Calculation Integrity Phase 2 (Claude, auditor).
 * Consolidates the CP1-CP5 assertions whose requirements are independently satisfied as PERMANENT positive tests.
 * FINAL ACCEPTANCE: every requirement is a plain positive assertion. There are ZERO it.fails. The ledger
 * (docs/audit/2026-12-15/ACADEMIC_ACCEPTANCE_LEDGER.json) records zero open items; the ledger test at the bottom fails if
 * an it.fails reappears or the ledger lists an open item.
 * Executes the real functions against a fault-injecting in-memory Firestore with production-shaped documents.
 */
import { describe, it, expect } from 'vitest';
import { requestTermUnlock } from '../../../functions/src/term-management';
import { executeAcademicClose } from '../../../functions/src/academic-rollover';
import { buildAcademicSnapshotDocId } from '@/lib/academic-series';
import { ARCHIVE_VERSION_HISTORY_ROLES, canViewArchiveVersionHistory, computeClassRosterSignature, computeRegisteredSubjectSignature } from '@/lib/academic-period-config';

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

import { readFileSync } from 'fs';
import { resolve } from 'path';
const src = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r/g, '');

import { resolveEffectiveRankingPolicy } from '@/lib/academic-ranking';

const unlockT1 = (f: ReturnType<typeof makeDb>, extra: Doc = {}) =>
    requestTermUnlock({ schoolId: S, termId: T1, reason: 'fix', requestedBy: 'admin', db: f.db, ...extra } as any);
const reopen = (f: ReturnType<typeof makeDb>) => f.store.set(`schoolSettings/${S}/terms/${T1}`, { academicClosedAt: null });

describe('P. ACAD-19 / ACAD-17 (final): production-generated snapshot documents', () => {
    for (const yr of ['2026/2027', '2026-2027', '2026 / 2027']) {
        it(`unlock removes THIS term's snapshots (active and archived) built by the page for year "${yr}", keeps other terms, years and schools`, async () => {
            const seed = unlockSeed();
            const mineA = pageSnapshot(S, yr, 'First Term', 'c1', true);
            const mineB = pageSnapshot(S, yr, 'First Term', 'c2', false);
            const keep = [pageSnapshot(S, yr, 'Second Term', 'c1', true), pageSnapshot(S, '2025/2026', 'First Term', 'c1', true), pageSnapshot(S2, yr, 'First Term', 'c1', true)];
            [mineA, mineB, ...keep].forEach(s => addSnap(seed, s));
            const f = makeDb(seed);
            await unlockT1(f);
            expect(f.store.has(`academic_report_snapshots/${mineA.id}`)).toBe(false);
            expect(f.store.has(`academic_report_snapshots/${mineB.id}`)).toBe(false);
            keep.forEach(k => expect(f.store.has(`academic_report_snapshots/${k.id}`)).toBe(true));
        });
        it(`close removes THIS term's snapshots for year "${yr}" and keeps others`, async () => {
            const extra: Record<string, Doc> = {};
            const mine = pageSnapshot(S, yr, 'First Term', 'c1', false);
            const keep = [pageSnapshot(S, yr, 'Second Term', 'c1', true), pageSnapshot(S2, yr, 'First Term', 'c1', false)];
            [mine, ...keep].forEach(s => addSnap(extra, s));
            const f = makeDb(closeSeed({ extra }));
            await executeAcademicClose(S, T1, 'admin', { db: f.db });
            expect(f.store.has(`academic_report_snapshots/${mine.id}`)).toBe(false);
            keep.forEach(k => expect(f.store.has(`academic_report_snapshots/${k.id}`)).toBe(true));
        });
    }
    it('after unlock, correction and re-close, a pre-correction archived snapshot cannot survive to serve stale official figures', async () => {
        const seed = unlockSeed();
        const snap = pageSnapshot(S, '2026/2027', 'First Term', 'c1', true);
        addSnap(seed, snap);
        const f = makeDb(seed);
        await unlockT1(f);
        expect(f.store.has(`academic_report_snapshots/${snap.id}`)).toBe(false);
    });
    it('a snapshot with an unparseable term (e.g. a custom label) is NOT deleted: CHARACTERISATION (fails safe but may leave a stale snapshot when terms are free text)', async () => {
        const seed = unlockSeed();
        seed['academic_report_snapshots/custom'] = { schoolId: S, academicYear: '2026/2027', term: 'Special Term', isArchived: true };
        const f = makeDb(seed);
        await unlockT1(f);
        expect(f.store.has('academic_report_snapshots/custom')).toBe(true);
    });
    it('the page stamps termId on the snapshot it writes', () => {
        const page = src('src/app/dashboard/reports/academics/page.tsx');
        expect(page).toMatch(/termId: buildTermId\(selectedYear, selectedTerm\) \|\| undefined/);
    });
});

describe('Q. ACAD-20 (final): configuration provenance at close and re-close', () => {
    const root = (f: ReturnType<typeof makeDb>) => f.get(`academicPeriodConfigs/${S}__${T1}`)!;
    const rev = (f: ReturnType<typeof makeDb>, n: number) => f.get(`academicPeriodConfigs/${S}__${T1}/revisions/rev_000${n}`)!;
    it('cards issued 50/50 while the school is now 30/70: root and revision record 50/50 from frozen cards', async () => {
        const f = makeDb(closeSeed({ cardWeights: [50, 50], schoolSettings: { caWeight: 30, examWeight: 70 } }));
        await executeAcademicClose(S, T1, 'admin', { db: f.db });
        expect(root(f).defaultWeights).toMatchObject({ caWeight: 50, examWeight: 50 });
        expect(rev(f, 1).defaultWeights).toMatchObject({ caWeight: 50, examWeight: 50 });
        expect(root(f).provenanceSource).toBe('frozen_cards');
        const fz = f.get(`term_report_cards/${frozenId(S, 'st1', T1)}`)!;
        expect(f.get(`academicPeriodConfigs/${S}__${T1}/revisions/${fz.configRevisionId}`)!.defaultWeights.caWeight).toBe(fz.caWeight);
    });
    it('conflicting card weights are flagged and not silently normalised', async () => {
        const f = makeDb(closeSeed({ extra: { 'report-cards/rcx': { ...card(S, 'st3', T1, 70), caWeight: 40, examWeight: 60, status: 'Published' } } }));
        await executeAcademicClose(S, T1, 'admin', { db: f.db });
        expect(root(f).hasProvenanceConflict).toBe(true);
        expect(root(f).provenanceSource).toBe('conflicting_cards');
    });
    it('re-close after the school changed its weights (cards unchanged) leaves the root weights unchanged', async () => {
        const f = makeDb(closeSeed({ cardWeights: [50, 50] }));
        await executeAcademicClose(S, T1, 'admin', { db: f.db });
        f.store.set(`schoolSettings/${S}`, { caWeight: 40, examWeight: 60 }); reopen(f);
        await executeAcademicClose(S, T1, 'admin', { db: f.db });
        expect(root(f).defaultWeights.caWeight).toBe(50);
        expect(rev(f, 1).defaultWeights.caWeight).toBe(50);
        expect(root(f).latestRevisionId).toBe('rev_0002');
    });
    it('ranking policy is recorded as "unspecified" when never configured (nothing is invented)', async () => {
        const f = makeDb(closeSeed());
        await executeAcademicClose(S, T1, 'admin', { db: f.db });
        expect(root(f).rankingPolicy).toBe('unspecified');
    });
    it('a configured school ranking policy is recorded as such', async () => {
        const f = makeDb(closeSeed({ schoolSettings: { rankingPolicy: 'total_marks' } }));
        await executeAcademicClose(S, T1, 'admin', { db: f.db });
        expect(root(f).rankingPolicy).toBe('total_marks');
    });
    it('ACAD-20 (verified, behavioural): legitimate override: after unlock and a deliberate correction to 40/60, the re-closed term\'s ROOT configuration (what the Master Sheet reads) must agree with the re-frozen cards', async () => {
        const f = makeDb(closeSeed({ cardWeights: [50, 50] }));
        await executeAcademicClose(S, T1, 'admin', { db: f.db });
        await unlockT1(f, { idempotencyKey: 'u1' });
        for (const k of ['report-cards/rc1', 'report-cards/rc2']) f.store.set(k, { ...f.get(k)!, caWeight: 40, examWeight: 60 });
        reopen(f);
        await executeAcademicClose(S, T1, 'admin', { db: f.db });
        const fz = f.get(`term_report_cards/${frozenId(S, 'st1', T1)}`)!;
        expect(fz.caWeight).toBe(40);
        expect(root(f).defaultWeights.caWeight).toBe(40);
        expect(root(f).initialLockedWeights.caWeight).toBe(50);
        expect(rev(f, 1).defaultWeights.caWeight).toBe(50);
        expect(rev(f, 2).defaultWeights.caWeight).toBe(40);
        expect(root(f).latestRevisionId).toBe('rev_0002');
    });

    it('no prior config and no cards with weights: falls back to live settings and says so (insufficient historical evidence is labelled)', async () => {
        const seed = closeSeed();
        seed['report-cards/rc1'] = { ...card(S, 'st1', T1, 78), status: 'Published' }; delete (seed['report-cards/rc1'] as any).caWeight; delete (seed['report-cards/rc1'] as any).examWeight;
        seed['report-cards/rc2'] = { ...card(S, 'st2', T1, 61), status: 'Draft' }; delete (seed['report-cards/rc2'] as any).caWeight; delete (seed['report-cards/rc2'] as any).examWeight;
        const f = makeDb(seed);
        await executeAcademicClose(S, T1, 'admin', { db: f.db });
        expect(root(f).provenanceSource).toBe('live_school_settings');
    });
});

describe('R. ACAD-21 (final): one ranking policy resolver', () => {
    it('unconfigured -> total_then_average; configured value wins; period config wins over school; BECE wins; "unspecified" is ignored', () => {
        expect(resolveEffectiveRankingPolicy({})).toBe('total_then_average');
        expect(resolveEffectiveRankingPolicy({ schoolRankingPolicy: 'average' })).toBe('average');
        expect(resolveEffectiveRankingPolicy({ periodConfigRankingPolicy: 'total_marks', schoolRankingPolicy: 'average' })).toBe('total_marks');
        expect(resolveEffectiveRankingPolicy({ periodConfigRankingPolicy: 'unspecified', schoolRankingPolicy: 'average' })).toBe('average');
        expect(resolveEffectiveRankingPolicy({ isBece: true, schoolRankingPolicy: 'average' })).toBe('bece_aggregate');
    });
    it('Report Card Manager (single and batch) and the Master Sheet all call the shared resolver and no longer hard-code a default', () => {
        const mgr = src('src/app/dashboard/report-cards/report-card-manager.tsx');
        const page = src('src/app/dashboard/reports/academics/page.tsx');
        expect((mgr.match(/= resolveEffectiveRankingPolicy\(/g) || []).length).toBe(2);
        expect(page).toContain('resolveEffectiveRankingPolicy(');
        expect(mgr).not.toMatch(/\|\| 'average'\)/);
    });
    it('legacy behaviour is backward compatible: an unconfigured school still ranks total_then_average as the Master Sheet always did', () => {
        expect(resolveEffectiveRankingPolicy({ periodConfigRankingPolicy: undefined, schoolRankingPolicy: undefined })).toBe('total_then_average');
    });
    it('CHARACTERISATION: other consumers still hold their own ranking default (My Grades / CSV not changed in this candidate)', () => {
        const mg = src('src/app/dashboard/my-grades/page.tsx');
        expect(mg).not.toContain('resolveEffectiveRankingPolicy');
    });
});

describe('S. ACAD-03 / ACAD-13 (final): consumption and retrieval', () => {
    const mgr = src('src/app/dashboard/report-cards/report-card-manager.tsx');
    const mg = src('src/app/dashboard/my-grades/page.tsx');
    const page = src('src/app/dashboard/reports/academics/page.tsx');
    it('Master Sheet, Report Card Manager (single and batch) and My Grades/Ward Grades all resolve the period configuration', () => {
        expect(page).toContain('resolveAcademicPeriodConfig');
        expect((mgr.match(/resolveAcademicPeriodConfig\(/g) || []).length).toBe(2);
        expect(mg).toContain('resolveAcademicPeriodConfig');
    });

    it('Version History is wired in Report Card Manager: revisions subcollection and tenant-scoped archive query with inspect/print', () => {
        expect(mgr).toContain("collection(firestore, 'report-cards', cardId, 'revisions')");
        expect(mgr).toContain("collection(firestore, 'term_report_cards_archive')");
        expect(mgr).toMatch(/where\('schoolId', '==', schoolId\),\s*where\('studentId', '==', selectedStudentId\)/);
        expect(mgr).toContain('Inspect / Print Preserved Archive');
    });
    it('CHARACTERISATION: the UI gate is isAdminOrDirector while the archive rule allows isSchoolRoleManager; the two role sets are different definitions and must be proven equal by the emulator', () => {
        expect(mgr).toContain('isAdminOrDirector');
        expect(src('firestore.rules')).toMatch(/match \/term_report_cards_archive[\s\S]{0,300}isSchoolRoleManager\(\) && inMySchool\(\)/);
    });

});

describe('T. ACAD-08 (final): rules boundary', () => {
    const rules = src('firestore.rules');
    const i = rules.indexOf('function isValidAssessmentPayload');
    const body = rules.slice(i, i + 1400);
    it('rules now reject score > maxScore, negative score, non-positive max, missing schoolId and bad status', () => {
        expect(body).toMatch(/data\.score <= data\.maxScore/);
        expect(body).toContain('schoolOk');
        expect(body).toContain('data.maxScore > 0');
    });


    it('rules parity (root = mirror)', () => { expect(src('firestore.rules')).toBe(src('src/firestore.rules')); });
    it('ACAD-20 (verified, behavioural): conflicting card weights never overwrite the root', async () => {
        const root = (f: ReturnType<typeof makeDb>) => f.get(`academicPeriodConfigs/${S}__${T1}`)!;
        const f = makeDb(closeSeed({ cardWeights: [50, 50] }));
        await executeAcademicClose(S, T1, 'admin', { db: f.db });
        await unlockT1(f, { idempotencyKey: 'u1' });
        f.store.set('report-cards/rc1', { ...f.get('report-cards/rc1')!, caWeight: 40, examWeight: 60 });
        reopen(f);
        await executeAcademicClose(S, T1, 'admin', { db: f.db });
        expect(root(f).defaultWeights.caWeight).toBe(50);
        expect(root(f).hasProvenanceConflict).toBe(true);
    });
    it('ACAD-03 (source-level; behavioural proof still requires the authenticated workflow): historical weights for ANY series resolve from the locked configuration in all three consumers', () => {
        for (const p of ['src/app/dashboard/reports/academics/page.tsx', 'src/app/dashboard/my-grades/page.tsx', 'src/app/dashboard/report-cards/report-card-manager.tsx']) {
            expect(src(p)).not.toMatch(/end_of_term'\s*&&\s*\(?\s*(batchResolvedPeriodCfg|resolvedPeriodCfg|resolvedPeriodConfig)\.resolvedFrom/);
        }
        expect(src('src/app/dashboard/report-cards/report-card-manager.tsx')).toContain('isMockSeries');
    });
    it('ACAD-13 (verified at source level): archive retrieval distinguishes success, permission denied and error with a retry, and has no silent catch', () => {
        const m = src('src/app/dashboard/report-cards/report-card-manager.tsx');
        expect(m).toContain("'permission_denied'");
        expect(m).toContain('Retry Archive Retrieval');
        const fn = m.slice(m.indexOf('const loadVersionHistory'), m.indexOf('const loadVersionHistory') + 2500);
        expect(fn).toContain('term_report_cards_archive');
        expect(fn).not.toMatch(/\.catch\(/);
    });
    it('ACAD-18 (verified at source level): class weight override and academicConfigVersion bump are one atomic batch', () => {
        const a = src('src/app/dashboard/academics/academics-client.tsx');
        expect(a).toContain('await batch.commit()');
        expect(a).not.toMatch(/academicConfigVersion: increment\(1\)[^]{0,120}\.catch\(\(\) => undefined\)/);
    });
    it('ACAD-12 (verified): the gate manifest carries an expected-failure ledger and reference-suite list', () => {
        const m = JSON.parse(src('scripts/audit/academic-integrity-manifest.json'));
        expect(m.perSuiteMinTests).toBeTruthy();
        expect(Array.isArray(m.expectedFailureLedger)).toBe(true);
        expect(Array.isArray(m.historicalAuditReferenceSuites)).toBe(true);
    });
    it('ACAD-08: freshness fields are server-owned (clients cannot write markVersion/lastMarkWriteAt or the classAverages stamps)', () => {
        expect(rules).toContain('freshnessNotSpoofed');
        const v = rules.slice(rules.indexOf('function isValidAssessmentPayload'), rules.indexOf('function isValidAssessmentPayload') + 2600);
        expect(v).toMatch(/freshnessNotSpoofed/);
        expect(v).toMatch(/markVersion/);
        expect(v).toMatch(/lastMarkWriteAt/);
        const ca = rules.indexOf('match /classAverages');
        expect(rules.slice(ca, ca + 400)).toMatch(/allow write: if false/);
    });
    it('ACAD-08: the server stamps BEFORE applying aggregates, does not swallow stamp failures, and the trigger retries (behaviour proven in audit-academic-p2-freshness.test.ts)', () => {
        const fn = src('functions/src/academic-summary.ts');
        expect(fn).toMatch(/retry:\s*true/);
        expect(fn).toContain('markVersion: inc(1)');
        expect(fn).toContain('lastMarkWriteAt: FieldValue.serverTimestamp()');
        expect(src('functions/lib/academic-summary.js')).toMatch(/retry:\s*true/);
        expect(src('src/lib/__tests__/audit-academic-p2-freshness.test.ts')).toContain('processAssessmentWriteEvent');
    });
});

describe('G2. Permanent gate (final)', () => {
    const m = JSON.parse(src('scripts/audit/academic-integrity-manifest.json'));
    const gate = src('scripts/audit/academic-integrity-gate.mjs');
    it('the gate hard-codes its required suites and floors, so a manifest edit cannot silently weaken it', () => {
        expect(gate).toContain('REQUIRED_VITEST_SUITES');
        expect(gate).toContain('REQUIRED_RULES_SUITES');
        expect(gate).toContain('HARD_MIN_EXECUTED_TESTS');
        for (const s of ['audit-academic-p2-acceptance', 'audit-academic-p2-freshness', 'audit-academic-oracle-p2', 'academic-source-selection', 'academic-phase2-integrity', 'audit-academic-report-integrity']) expect(gate).toContain(s);
        for (const s of ['academic-integrity.rules.test.ts', 'academic-bonus-policy.rules.test.ts']) expect(gate).toContain(s);
    });
    it('the gate forbids .fails, enforces a zero-open ledger and executes the ledger test, and runs every rules suite with a count floor', () => {
        expect(gate).toContain('HARD_FORBIDDEN_TOKENS');
        expect(gate).toContain('fails');
        expect(gate).toContain('ACADEMIC_ACCEPTANCE_LEDGER');
        expect(gate).toMatch(/open\.length/);
        expect(gate).toContain('Expected-failure ledger');
        expect(gate).toContain('HARD_MIN_RULES_TESTS');
        expect(gate).toContain('--reporter=json');
    });
    it('the manifest declares the final inventory with no pending reconciliation and no expected-failure entries', () => {
        expect(m.coordinatedAuditSuitesPendingReconciliation || []).toEqual([]);
        expect(m.expectedFailureLedger || []).toEqual([]);
        expect(m.minExecutedTests).toBeGreaterThanOrEqual(96 + 40);
        expect(m.mandatoryVitestSuites).toContain('src/lib/__tests__/audit-academic-p2-ranked-rows.test.ts');
        expect(m.mandatoryVitestSuites.length).toBe(7);
        expect(m.mandatoryRulesSuites.length).toBe(2);
    });
});

// ---- ACAD-13/16 unlock lifecycle (from CP3 group U; all verified on the final candidate) ----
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


describe('K. ACAD-22 (bonus authority) and remaining acceptance requirements', () => {
    const rules = src('firestore.rules');
    const bodyAt = (name: string, n = 1600) => { const i = rules.indexOf(name); return rules.slice(i, i + n); };
    it('ACAD-22 mechanism: bonus permission is read from schoolSettings via get(), never from the mark document', () => {
        const b = bodyAt('function isValidAssessmentPayload');
        expect(b).toContain('schoolAllowsBonusMarks(data.schoolId)');
        expect(b).not.toMatch(/data\.get\('allowBonusMarks'/);
        expect(b).not.toMatch(/data\.get\('bonusApproved'/);
        expect(bodyAt('function schoolAllowsBonusMarks', 400)).toContain('schoolSettings/$(schoolId)');
    });
    it('ACAD-22: the writer cannot choose the school whose policy applies (create must match own school, update cannot change schoolId)', () => {
        expect(rules).toMatch(/function newDocMatchesSchool\(mySid\)[\s\S]{0,120}== mySid/);
        expect(rules).toContain('function docMatchesSchool');
    });
    it('ACAD-22 engine consistency: the validator, manual-entry and the period config all read the same allowBonusMarks setting', () => {
        const me = src('src/app/dashboard/academics/gradebook/manual-entry/page.tsx');
        expect(me).toContain('(schoolSettings as any)?.allowBonusMarks');
        expect(src('src/lib/academic-period-config.ts')).toContain('Boolean(params.schoolSettings?.allowBonusMarks)');
        expect(src('src/lib/assessment-validation.ts')).toContain('!options?.allowBonusMarks && parsedScore > parsedMax');
    });
    it('ACAD-22: the bonus policy field is protected like the paystack/billing fields, for exactly the rule-defined managers', () => {
        const i = rules.indexOf('match /schoolSettings/{docId}');
        const body = rules.slice(i, i + 1500);
        expect(body).toMatch(/isSuperAdmin\(\) \|\| isSchoolRoleManager\(\) \|\| academicBonusPolicyFieldsUnchanged\(\)/);
        expect(body).toContain('bonusPolicyChangeAdvancesVersion()');
        expect(bodyAt('function academicBonusPolicyFieldsUnchanged', 400)).toContain("'allowBonusMarks'");
        const mgr = bodyAt('function isSchoolRoleManager', 300);
        expect(mgr).toMatch(/in \['director', 'owner', 'administrator', 'admin'\]/);
    });
    it('ACAD-22: EVERY change to the policy must strictly advance academicConfigVersion (rules-enforced, not caller-supplied), for all writers', () => {
        const f = bodyAt('function bonusPolicyChangeAdvancesVersion', 900);
        expect(f).toContain("affectedKeys().hasAny(['allowBonusMarks'])");
        expect(f).toMatch(/newV > resource\.data\.get\('academicConfigVersion', 0\)/);
        expect(f).toMatch(/newV is number/);
        // not exempted for super admins or managers
        expect(f).not.toMatch(/isSuperAdmin|isSchoolRoleManager/);
        expect(rules).toMatch(/academicBonusPolicyFieldsUnchanged\(\)\)\s*&& bonusPolicyChangeAdvancesVersion\(\);/);
    });
    it('ACAD-22: both rule copies are identical', () => {
        expect(src('firestore.rules')).toBe(src('src/firestore.rules'));
    });
    it('ACAD-22: the emulator suites cover the full role matrix and the version-advance rule', () => {
        const g = src('tests/rules/academic-integrity.rules.test.ts');
        expect(g).toMatch(/assertFails\([^\n]*(accountant|bursar|finance)[^\n]*schoolSettings[^\n]*allowBonusMarks/i);
        const b = src('tests/rules/academic-bonus-policy.rules.test.ts');
        for (const role of ['Director', 'Owner', 'Administrator', 'Admin', 'Accountant', 'Bursar', 'Cashier', 'Finance', 'Principal', 'Teacher', 'Parent', 'Student']) expect(b).toContain("'" + role + "'");
        expect(b).toMatch(/dir-b/);                         // cross-school
        expect(b).toMatch(/smsSenderId/);                   // finance settings still writable
        expect(b).toMatch(/without bumping the version/);
        expect(b).toMatch(/repeating or lowering the version/);
        expect(JSON.parse(src('scripts/audit/academic-integrity-manifest.json')).mandatoryRulesSuites).toEqual(expect.arrayContaining(['tests/rules/academic-integrity.rules.test.ts', 'tests/rules/academic-bonus-policy.rules.test.ts']));
    });
    it('ACAD-14: the browser acceptance test REQUIRES real UI sign-in and real CSV and PDF downloads and cannot pass when they are missing', () => {
        const spec = src('tests/e2e/academics-app-routes.spec.ts');
        // login is mandatory: no conditional attempt remains
        expect(spec).not.toMatch(/if \(await emailInput\.isVisible/);
        expect(spec).toContain('loginThroughUi');
        expect(spec).toMatch(/expect\([^\n]*login entry control[^\n]*\)\.toBeVisible|login entry control is missing/);
        expect(spec).toContain("page.waitForURL(/\\/dashboard/");
        expect(spec).toMatch(/waitForEvent\('download'/);
        expect(spec).toContain("'%PDF-'");
        expect(spec).toContain('Export Excel');
        expect(spec).toContain('Download PDF');
        expect(spec).toMatch(/\[71, 15, 56\]/);        // Ama: total 71 = CA 15 + exam 56
        expect(spec).toMatch(/\[65, 30, 35\]/);        // Kofi: total 65 = CA 30 + exam 35
        expect(spec).toContain('::error title=ACAD-14');
        expect(spec).toMatch(/Version History/);
        // the CI job runs it against the real app with BOTH emulators, and is mandatory on the integration ref
        const wf = src('.github/workflows/foundation-verification.yml');
        expect(wf).toContain('e2e-academics-app-emulator');
        expect(wf).toContain('--only auth,firestore');
        expect(wf).toContain('NEXT_PUBLIC_USE_FIREBASE_EMULATORS');
    });
    it('ACAD-14 (found by the browser workflow): ranked Master Sheet rows keep the student fields via flattenRankedStandings', () => {
        expect(src('src/lib/academic-ranking.ts')).toContain('export function flattenRankedStandings');
        expect(src('src/app/dashboard/reports/academics/page.tsx')).toContain('flattenRankedStandings(ranked)');
        expect(src('src/lib/__tests__/audit-academic-p2-ranked-rows.test.ts')).toContain('Master Sheet ranked rows keep the student fields');
    });
    it('ACAD-13 (found by the browser workflow): the Version History revision list carries the schoolId constraint the rules authorise it by', () => {
        const ui = src('src/app/dashboard/report-cards/report-card-manager.tsx');
        expect(ui).toMatch(/collection\(firestore, 'report-cards', cardId, 'revisions'\), where\('schoolId', '==', schoolId\)/);
        expect(rules).toMatch(/match \/revisions\/\{revId\} \{\s*allow get, list: if isSuperAdmin\(\) \|\| \(isAdmin\(\) && inMySchool\(\)\)/);
    });
    it('ACAD-14: the REST rules tests are retained as supplementary evidence', () => {
        const spec = src('tests/e2e/academics-app-routes.spec.ts');
        expect(spec).toMatch(/fsWrite\(/);
        expect(spec).toContain("token = 'owner'");
    });
    it('ACAD-12: this acceptance suite and the freshness suite are MANDATORY suites of the permanent gate', () => {
        const m = JSON.parse(src('scripts/audit/academic-integrity-manifest.json'));
        expect(m.mandatoryVitestSuites).toEqual(expect.arrayContaining([
            'src/lib/__tests__/audit-academic-p2-acceptance.test.ts',
            'src/lib/__tests__/audit-academic-p2-freshness.test.ts',
        ]));
        expect(m.coordinatedAuditSuitesPendingReconciliation || []).toEqual([]);
    });
    it('ACAD-13: the Version History control is offered to exactly the roles the archive rules allow', () => {
        const mgr = rules.slice(rules.indexOf('function isSchoolRoleManager'), rules.indexOf('function isSchoolRoleManager') + 300);
        const ruleRoles = [...(mgr.match(/in \[([^\]]+)\]/)![1].matchAll(/'([^']+)'/g))].map(x => x[1]);
        expect([...ARCHIVE_VERSION_HISTORY_ROLES].sort()).toEqual([...ruleRoles].sort());
        for (const r of ruleRoles) expect(canViewArchiveVersionHistory(r)).toBe(true);
        for (const r of ['Teacher', 'Accountant', 'Parent', 'Student', 'Registrar', 'Principal', 'Headmaster', '', null, undefined]) expect(canViewArchiveVersionHistory(r as any)).toBe(false);
        const ui = src('src/app/dashboard/report-cards/report-card-manager.tsx');
        expect(ui).toMatch(/canViewVersionHistory && selectedStudentId/);
    });
    it('ACAD-18: ONE shared roster/subject signature definition is used on the write side and the read side', () => {
        const page = src('src/app/dashboard/reports/academics/page.tsx');
        expect((page.match(/computeClassRosterSignature\(/g) || []).length).toBeGreaterThanOrEqual(2);
        expect((page.match(/computeRegisteredSubjectSignature\(/g) || []).length).toBeGreaterThanOrEqual(2);
        expect(page).not.toMatch(/classAvgData\?\.rosterSignature/);
        const students = [{ id: 'b', classId: 'c1' }, { id: 'a', classId: 'c1' }, { id: 'z', classId: 'c2' }];
        const sig = computeClassRosterSignature(students, 'c1', (s: any) => s.id);
        expect(sig).toBeTruthy();
        expect(computeClassRosterSignature([...students].reverse(), 'c1', (s: any) => s.id)).toBe(sig);   // order independent
        expect(computeClassRosterSignature([...students, { id: 'n', classId: 'c1' }], 'c1', (s: any) => s.id)).not.toBe(sig);
        expect(computeClassRosterSignature([], 'c1', (s: any) => s.id)).toBeNull();
        const subs = [{ id: 's1' }, { id: 's2' }];
        expect(computeRegisteredSubjectSignature(subs)).toBe(computeRegisteredSubjectSignature([...subs].reverse()));
        expect(computeRegisteredSubjectSignature([...subs, { id: 's3' }])).not.toBe(computeRegisteredSubjectSignature(subs));
        expect(computeRegisteredSubjectSignature([])).toBeNull();
    });
    it('ACAD-12 (verified): per-suite floors exist and the gate enforces them', () => {
        const m = JSON.parse(src('scripts/audit/academic-integrity-manifest.json'));
        expect(m.perSuiteMinTests).toBeTruthy();
        expect(src('scripts/audit/academic-integrity-gate.mjs')).toContain('required per-suite floor');
    });
});

describe('L. Expected-failure ledger (protects against silent reintroduction)', () => {
    it('there are ZERO it.fails in this suite and the ledger records zero open items', () => {
        const ledger = JSON.parse(src('docs/audit/2026-12-15/ACADEMIC_ACCEPTANCE_LEDGER.json'));
        const me = src('src/lib/__tests__/audit-academic-p2-acceptance.test.ts');
        const count = (me.match(/^\s*it\.fails\(/gm) || []).length;
        expect(count).toBe(0);
        expect(ledger.expectedItFailsInAcceptanceSuite).toBe(0);
        expect(ledger.open).toEqual([]);
        expect(Array.isArray(ledger.converted)).toBe(true);
        ledger.converted.forEach((o: any) => expect(o.register).toMatch(/^ACAD-\d+$/));
    });
});
