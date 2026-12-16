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

describe('X. ACAD-19/17: snapshot identity with PRODUCTION-generated documents (no artificial termId field)', () => {
    const years = ['2026/2027', '2026-2027'];
    for (const yr of years) {
        it.fails(`REQUIRED ACAD-19: unlock deletes the unlocked term's page-written snapshot (year "${yr}") and keeps other terms`, async () => {
            const seed = unlockSeed();
            const mine = pageSnapshot(S, yr, 'First Term', 'c1', true);
            const other = pageSnapshot(S, yr, 'Second Term', 'c1', true);
            addSnap(seed, mine); addSnap(seed, other);
            const f = makeDb(seed);
            await requestTermUnlock({ schoolId: S, termId: T1, reason: 'fix', requestedBy: 'admin', db: f.db } as any);
            expect(f.store.has(`academic_report_snapshots/${mine.id}`)).toBe(false);
            expect(f.store.has(`academic_report_snapshots/${other.id}`)).toBe(true);
        });
        it.fails(`REQUIRED ACAD-19: term close deletes the closing term's active page-written snapshot (year "${yr}")`, async () => {
            const extra: Record<string, Doc> = {};
            const mine = pageSnapshot(S, yr, 'First Term', 'c1', false);
            addSnap(extra, mine);
            const f = makeDb(closeSeed({ extra }));
            await executeAcademicClose(S, T1, 'admin', { db: f.db });
            expect(f.store.has(`academic_report_snapshots/${mine.id}`)).toBe(false);
        });
    }
    it('ACAD-17 (preservation half) holds: other terms/years/schools archived snapshots survive unlock and close', async () => {
        const seed = unlockSeed();
        const keep = [pageSnapshot(S, '2026/2027', 'Second Term', 'c1', true), pageSnapshot(S, '2025/2026', 'First Term', 'c1', true), pageSnapshot(S2, '2026/2027', 'First Term', 'c1', true)];
        keep.forEach(k => addSnap(seed, k));
        const f = makeDb(seed);
        await requestTermUnlock({ schoolId: S, termId: T1, reason: 'fix', requestedBy: 'admin', db: f.db } as any);
        keep.forEach(k => expect(f.store.has(`academic_report_snapshots/${k.id}`)).toBe(true));
    });
    it('CHARACTERISATION: the loose id-substring match was removed in CP4, so the production-id snapshot is now never matched by any rule (the correction in CP4 narrows the bug, it does not fix it)', async () => {
        const seed = unlockSeed();
        const mine = pageSnapshot(S, '2026/2027', 'First Term', 'c1', true);
        addSnap(seed, mine);
        const f = makeDb(seed);
        const r = await requestTermUnlock({ schoolId: S, termId: T1, reason: 'fix', requestedBy: 'admin', db: f.db } as any);
        expect(r.invalidatedSnapshotIds).toEqual([]);
    });
    it('the page does not stamp termId on the snapshot it writes (root cause of ACAD-19)', () => {
        const page = src('src/app/dashboard/reports/academics/page.tsx');
        const w = page.indexOf('rosterSignature: computeIdListSignature(effectiveStudents');
        const block = page.slice(Math.max(0, w - 1800), w + 400);
        expect(block).not.toMatch(/termId\s*[:,]/);
    });
});

describe('Y. ACAD-16 hardening at re-close (CP4) and ACAD-20/21 status', () => {
    it('re-close archives a prior frozen card that has no preservedArchiveId before overwriting it', async () => {
        const seed = closeSeed();
        seed[`term_report_cards/${frozenId(S, 'st1', T1)}`] = { ...card(S, 'st1', T1, 99), isLocked: true };
        const f = makeDb(seed);
        await executeAcademicClose(S, T1, 'admin', { db: f.db });
        const arch = f.keys('term_report_cards_archive/').map(k => f.get(k)!);
        expect(arch.some(a => a.overallTotal === 99 && a.originalCardId === frozenId(S, 'st1', T1))).toBe(true);
    });
    it.fails('REQUIRED ACAD-20: provenance stamped on the card describes the configuration the card was issued under (card 50/50, live 30/70)', async () => {
        const f = makeDb(closeSeed({ cardWeights: [50, 50], schoolSettings: { caWeight: 30, examWeight: 70 } }));
        await executeAcademicClose(S, T1, 'admin', { db: f.db });
        const fz = f.get(`term_report_cards/${frozenId(S, 'st1', T1)}`)!;
        expect(f.get(`academicPeriodConfigs/${S}__${T1}/revisions/${fz.configRevisionId}`)!.defaultWeights.caWeight).toBe(fz.caWeight);
    });
    it.fails('REQUIRED ACAD-20: re-close does not rewrite the root configuration of a historical_locked period', async () => {
        const f = makeDb(closeSeed());
        await executeAcademicClose(S, T1, 'admin', { db: f.db });
        f.store.set(`schoolSettings/${S}`, { caWeight: 40, examWeight: 60 });
        f.store.set(`schoolSettings/${S}/terms/${T1}`, { academicClosedAt: null });
        await executeAcademicClose(S, T1, 'admin', { db: f.db });
        expect(f.get(`academicPeriodConfigs/${S}__${T1}`)!.defaultWeights.caWeight).toBe(30);
    });
    it.fails('REQUIRED ACAD-21: no fabricated ranking policy on a closed period', async () => {
        const f = makeDb(closeSeed());
        await executeAcademicClose(S, T1, 'admin', { db: f.db });
        expect(f.get(`academicPeriodConfigs/${S}__${T1}`)!.rankingPolicy).not.toBe('average');
    });
    it.fails('REQUIRED ACAD-21: Report Card Manager and Master Sheet resolve the same default ranking policy', () => {
        const mgr = src('src/app/dashboard/report-cards/report-card-manager.tsx');
        const page = src('src/app/dashboard/reports/academics/page.tsx');
        const d1 = /rankingPolicy as AcademicRankingPolicy\) \|\| '([a-z_]+)'/.exec(mgr)?.[1];
        const d2 = /return '(total_then_average|average|total_marks)';\n\s*\}, \[isMockSeries/.exec(page)?.[1];
        expect(d1).toBe(d2);
    });
    it.fails('REQUIRED ACAD-03: Report Card Manager consumes the historical period configuration', () => {
        expect(src('src/app/dashboard/report-cards/report-card-manager.tsx')).toMatch(/academicPeriodConfigs|resolveAcademicPeriodConfig/);
    });
    it.fails('REQUIRED ACAD-13: an authorised app workflow retrieves archived versions', () => {
        const all = src('src/app/dashboard/report-cards/report-card-manager.tsx') + src('src/app/dashboard/reports/academics/page.tsx');
        expect(all).toMatch(/term_report_cards_archive|listPreservedTermReportCardArchives/);
    });
    it.fails('REQUIRED ACAD-08: rules reject score greater than maxScore unless bonus is explicit', () => {
        const rules = src('firestore.rules');
        const i = rules.indexOf('function isValidAssessmentPayload');
        expect(rules.slice(i, i + 800)).toMatch(/score\s*<=|<=\s*[^;]*maxScore/);
    });
});

describe('Z. ACAD-18 (CP4): signatures and configuration version', () => {
    const page = src('src/app/dashboard/reports/academics/page.tsx');
    it('the page now supplies targetRosterSignature and targetSubjectSignature to the freshness check', () => {
        expect(page).toMatch(/targetRosterSignature[,:]/);
        expect(page).toMatch(/targetSubjectSignature[,:]/);
    });
    it('school settings save and class weight overrides bump academicConfigVersion', () => {
        expect(src('src/app/dashboard/admin/school-profile/page.tsx')).toContain('academicConfigVersion: increment(1)');
        expect(src('src/app/dashboard/academics/academics-client.tsx')).toContain('academicConfigVersion: increment(1)');
    });
    it('CHARACTERISATION: the class-weight version bump swallows its own failure (.catch(() => undefined)), so a failed bump leaves stale snapshots usable', () => {
        expect(src('src/app/dashboard/academics/academics-client.tsx')).toMatch(/academicConfigVersion: increment\(1\),\s*\}, \{ merge: true \}\)\.catch\(\(\) => undefined\)/);
    });
    it('CHARACTERISATION: freshness fails OPEN when a snapshot or the target lacks a signature (legacy compat, but a missing writer-side signature disables the check)', () => {
        const s = src('src/lib/academic-source-selection.ts');
        expect(s).toMatch(/!params\.targetRosterSignature \|\|\s*\n\s*!data\.rosterSignature/);
    });
    it('nothing in functions/src writes rosterSignature, so the read side always recomputes from client data', () => {
        const fn = src('functions/src/academic-summary.ts');
        expect(fn).not.toContain('rosterSignature');
    });
});

describe('G. Permanent gate: independent inspection (ACAD-12)', () => {
    const m = JSON.parse(src('scripts/audit/academic-integrity-manifest.json'));
    it('the mandatory manifest runs the oracle, report-integrity, source-selection and phase2 suites', () => {
        expect(m.mandatoryVitestSuites.length).toBeGreaterThanOrEqual(4);
    });
    it.fails('REQUIRED: the Claude CP1/CP2/CP3 audit suites are in the mandatory list, not merely "pending reconciliation"', () => {
        const all = JSON.stringify(m.mandatoryVitestSuites);
        expect(all).toContain('audit-academic-p2-cp2');
        expect(all).toContain('audit-academic-p2-cp3');
    });
    it.fails('REQUIRED: the manifest enforces a per-suite minimum test count (a deleted test must not be hidden by the global floor)', () => {
        expect(JSON.stringify(m)).toMatch(/minTestsPerSuite|perSuiteMin|minTests"/);
    });
    it.fails('REQUIRED: the gate forbids converting audit it.fails requirements into plain tests (it.fails count may not silently drop)', () => {
        expect(src('scripts/audit/academic-integrity-gate.mjs')).toMatch(/it\\\.fails|expectedFailCount|itFails/);
    });
    it('the mandatory oracle file in the candidate is a Gemini-modified copy of the audit file (it.fails converted to it): CHARACTERISATION of ownership drift', () => {
        const mine = src('src/lib/__tests__/audit-academic-oracle-p2.test.ts');
        expect(mine.includes('RESOLVED in Checkpoint 2') || mine.includes('CONFIRMED DEFECT ACAD-05')).toBe(true);
    });
});

describe('B. Browser and export evidence (CP4 Playwright suite)', () => {
    const spec = src('tests/e2e/academic-integrity-acceptance.spec.ts');
    const harness = src('tests/e2e/academics-harness/entry.tsx');
    it('CHARACTERISATION: the Playwright suite serves a standalone esbuild harness, not the Next.js application', () => {
        expect(spec).toContain('academics-harness');
        expect(spec).not.toMatch(/localhost:3000|webServer|next dev|next start/);
    });
    it('CHARACTERISATION: roles are a local dropdown and access denial is a React boolean, not Firebase Auth or Firestore rules', () => {
        expect(harness).toContain("useState<Role>('Director')");
        expect(harness).not.toMatch(/signInWith|getAuth\(|initializeTestEnvironment/);
    });
    it('CHARACTERISATION: the PDF is built inside the harness with jsPDF, not by report-card-pdf.tsx or report-card-manager', () => {
        expect(harness).toContain("from 'jspdf'");
        expect(harness).not.toContain('report-card-pdf');
    });
    it('the CSV comes from the production buildMasterSheetCsv function (shared code), fed by harness-built inputs', () => {
        expect(harness).toContain("from '@/lib/academic-csv-export'");
    });
    it.fails('REQUIRED: browser evidence exercises the real /dashboard routes with Firebase emulator authentication', () => {
        expect(spec).toMatch(/\/dashboard\/(reports\/academics|report-cards)/);
    });
});
