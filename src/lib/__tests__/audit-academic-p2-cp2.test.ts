/**
 * Independent audit, Academic Calculation Integrity Phase 2, checkpoint 2 (Claude, auditor).
 * Candidate: da553de3ae9169dffde0741a9b81419a7784233e. Synthetic data only; the unlock tests run against an
 * in-memory fake Firestore, never a real project.
 *
 * Convention (unchanged from checkpoint 1):
 *   it()        = permanent acceptance assertion, or a CHARACTERISATION of current behaviour (named as such).
 *   it.fails()  = asserts the REQUIRED behaviour; passes only while the defect exists and turns red when fixed,
 *                 at which point it must become a plain it().
 * Static (source-text) tests prove WIRING: a function that exists but is never called by production code does
 * not protect any record.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { requestTermUnlock } from '../../../functions/src/term-management';
import { isAcademicSnapshotUsable } from '@/lib/academic-source-selection';
import { computeUnifiedSubjectScore, roundHalfUpScore } from '@/lib/academic-series';
import { buildPublishedReportCardRevision } from '@/lib/report-card-revision';
import { rankAcademicStandings, isStudentResultMateriallyIncomplete, type RankableStudentStanding } from '@/lib/academic-ranking';
import { validateAssessmentInput, isRawAssessmentRecordValid } from '@/lib/assessment-validation';
import {
    resolveAcademicPeriodConfig, buildLockedPeriodConfigSnapshot, buildAcademicPeriodConfigDocId,
    type AcademicPeriodConfigDoc,
} from '@/lib/academic-period-config';

const src = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');
afterEach(() => vi.restoreAllMocks());

// ------------------------------------------------------------------ in-memory Firestore (fault-injectable)
type Doc = Record<string, any>;
function makeFakeDb(seed: Record<string, Doc>, opts: { failBatchTouching?: string; failQueryOn?: string } = {}) {
    const store = new Map<string, Doc>(Object.entries(seed));
    const mkRef = (path: string): any => ({ path, id: path.split('/').pop(), collection: (n: string) => mkCol(`${path}/${n}`) });
    const mkSnap = (path: string) => ({ id: path.split('/').pop()!, ref: mkRef(path), data: () => store.get(path) });
    const mkCol = (colPath: string, filters: Array<[string, any]> = []): any => ({
        doc: (id: string) => mkRef(`${colPath}/${id}`),
        add: async (d: Doc) => { store.set(`${colPath}/auto_${store.size}`, d); },
        where: (f: string, _o: string, v: any) => mkCol(colPath, [...filters, [f, v]]),
        get: async () => {
            if (opts.failQueryOn && colPath === opts.failQueryOn) throw new Error('injected query failure');
            const docs = [...store.entries()]
                .filter(([p]) => p.startsWith(colPath + '/') && !p.slice(colPath.length + 1).includes('/'))
                .filter(([, d]) => filters.every(([f, v]) => d[f] === v)).map(([p]) => mkSnap(p));
            return { docs, forEach: (cb: any) => docs.forEach(cb), empty: docs.length === 0, size: docs.length };
        },
    });
    const db: any = {
        collection: (n: string) => mkCol(n),
        batch: () => {
            const ops: Array<{ path: string; run: () => void }> = [];
            return {
                set: (ref: any, d: Doc, o?: any) => ops.push({ path: ref.path, run: () => store.set(ref.path, o?.merge ? { ...(store.get(ref.path) || {}), ...d } : d) }),
                update: (ref: any, d: Doc) => ops.push({ path: ref.path, run: () => store.set(ref.path, { ...(store.get(ref.path) || {}), ...d }) }),
                delete: (ref: any) => ops.push({ path: ref.path, run: () => { store.delete(ref.path); } }),
                commit: async () => {
                    if (opts.failBatchTouching && ops.some(o => o.path.includes(opts.failBatchTouching!))) throw new Error('injected batch failure');
                    ops.forEach(o => o.run());
                },
            };
        },
    };
    return { db, store, has: (p: string) => store.has(p), get: (p: string) => store.get(p) };
}

const S1 = 'school-A', S2 = 'school-B', T = '2026-2027_first_term', T0 = '2025-2026_third_term';
const FROZEN = `term_report_cards/term_report_card_${S1}_st1_${T}`;
const card = (school: string, student: string, termId: string, total: number, extra: Doc = {}) => ({
    schoolId: school, studentId: student, termId, status: 'Published', caWeight: 50, examWeight: 50, overallAverage: total,
    digitalFingerprint: 'fp-' + student, headmasterSignedAt: '2026-12-01', ...extra,
});
const seed = () => ({
    [`report-cards/rc-${S1}-st1`]: { ...card(S1, 'st1', T, 78), isArchived: true, closedInTermId: T },
    [FROZEN]: { ...card(S1, 'st1', T, 78), isLocked: true, isArchived: true, sourceReportCardId: `rc-${S1}-st1` },
    [`term_report_cards/term_report_card_${S1}_st1_${T0}`]: { ...card(S1, 'st1', T0, 64), isLocked: true, isArchived: true },
    [`term_report_cards/term_report_card_${S2}_st9_${T}`]: { ...card(S2, 'st9', T, 55), isLocked: true, isArchived: true },
    [`academic_report_snapshots/snap-${S1}-${T}`]: { schoolId: S1, termId: T },
    [`academic_report_snapshots/snap-${S1}-${T0}`]: { schoolId: S1, termId: T0, isArchived: true },
    [`academic_report_snapshots/snap-${S2}-${T}`]: { schoolId: S2, termId: T },
});
const archives = (f: ReturnType<typeof makeFakeDb>) => [...f.store.entries()].filter(([p]) => p.startsWith('term_report_cards_archive/'));
const unlock = (f: ReturnType<typeof makeFakeDb>, reason = 'correct a mark') =>
    requestTermUnlock({ schoolId: S1, termId: T, reason, requestedBy: 'admin', db: f.db } as any);
/** What academic-rollover.ts does at re-close: plain set() of the current source card over the frozen id (no merge). */
const reclose = (f: ReturnType<typeof makeFakeDb>, corrected: Doc) =>
    f.store.set(FROZEN, { ...corrected, isLocked: true, isArchived: true, sourceReportCardId: `rc-${S1}-st1` });

// ================================================================ ACAD-13
describe('ACAD-13 term unlock / correction / re-close lifecycle', () => {
    it('unlock keeps the frozen card and writes an archive copy with the ORIGINAL figures, reason and actor', async () => {
        const f = makeFakeDb(seed()); await unlock(f);
        expect(f.has(FROZEN)).toBe(true);
        const [a] = archives(f);
        expect(archives(f)).toHaveLength(1);
        expect(a[1]).toMatchObject({ overallAverage: 78, digitalFingerprint: 'fp-st1', headmasterSignedAt: '2026-12-01', schoolId: S1, archivedReason: 'correct a mark', archivedBy: 'admin' });
        expect(f.get(FROZEN)).toMatchObject({ unlockedForCorrection: true, preservedArchiveId: a[0].split('/')[1] });
    });

    it('close, unlock, correct, re-close: the original 78 is still retrievable from the archive after the frozen card shows 83', async () => {
        const f = makeFakeDb(seed()); await unlock(f);
        reclose(f, card(S1, 'st1', T, 83, { revisionNumber: 1 }));
        expect(f.get(FROZEN)!.overallAverage).toBe(83);
        expect(archives(f).map(([, d]) => d.overallAverage)).toEqual([78]);
    });

    it('repeated unlock/correct/re-close cycles keep every superseded version (78 then 83) and the live card is 90', async () => {
        let t = 1_000; vi.spyOn(Date, 'now').mockImplementation(() => (t += 1000));
        const f = makeFakeDb(seed());
        await unlock(f, 'first correction'); reclose(f, card(S1, 'st1', T, 83));
        await unlock(f, 'second correction'); reclose(f, card(S1, 'st1', T, 90));
        expect(archives(f).map(([, d]) => d.overallAverage).sort()).toEqual([78, 83]);
        expect(f.get(FROZEN)!.overallAverage).toBe(90);
    });

    it('isolation: other school, other term and the cards of other students are untouched; archives carry the right tenant', async () => {
        const f = makeFakeDb(seed()); await unlock(f);
        expect(f.get(`term_report_cards/term_report_card_${S2}_st9_${T}`)!.unlockedForCorrection).toBeUndefined();
        expect(f.get(`term_report_cards/term_report_card_${S1}_st1_${T0}`)!.unlockedForCorrection).toBeUndefined();
        expect(archives(f).every(([, d]) => d.schoolId === S1 && d.termId === T)).toBe(true);
        expect(f.has(`academic_report_snapshots/snap-${S2}-${T}`)).toBe(true);
        expect(f.has(`academic_report_snapshots/snap-${S1}-${T0}`)).toBe(true);   // other-term snapshot now preserved (was ACAD-13 over-breadth)
        expect(f.has(`academic_report_snapshots/snap-${S1}-${T}`)).toBe(false);   // this term's disposable cache cleared
    });

    it('parent continuity (characterisation): the frozen card stays readable during the correction window (status still Published)', async () => {
        const f = makeFakeDb(seed()); await unlock(f);
        expect(f.get(FROZEN)!.status).toBe('Published');
    });

    // ---- failure behaviour
    it.fails('REQUIRED: if the archive copy cannot be written, the unlock must FAIL (or not proceed) rather than succeed without evidence', async () => {
        const f = makeFakeDb(seed(), { failBatchTouching: 'term_report_cards_archive' });
        await expect(unlock(f)).rejects.toThrow();
    });

    it('CHARACTERISATION (ACAD-13 residual): an archive write failure is swallowed; the unlock reports success and NO archive exists', async () => {
        const f = makeFakeDb(seed(), { failBatchTouching: 'term_report_cards_archive' });
        await expect(unlock(f)).resolves.toBeDefined();
        expect(archives(f)).toHaveLength(0);
    });

    it('CHARACTERISATION (ACAD-13 residual): after that silent failure, re-close overwrites the only copy of the issued card: the 78 is gone for good', async () => {
        const f = makeFakeDb(seed(), { failBatchTouching: 'term_report_cards_archive' });
        await unlock(f);
        f.store.set(`report-cards/rc-${S1}-st1`, { ...card(S1, 'st1', T, 83), isArchived: true, closedInTermId: T }); // administrator corrects the source card in the window
        reclose(f, card(S1, 'st1', T, 83));
        expect([...f.store.values()].filter(d => d.overallAverage === 78 && d.termId === T)).toHaveLength(0);
    });

    it('CHARACTERISATION: a failed frozen-card query is swallowed by .catch(() => null): unlock succeeds with nothing archived', async () => {
        const f = makeFakeDb(seed(), { failQueryOn: 'term_report_cards' });
        await expect(unlock(f)).resolves.toBeDefined();
        expect(archives(f)).toHaveLength(0);
    });

    it.fails('REQUIRED: the unlock audit entry must record how many official cards were archived (traceability)', async () => {
        const f = makeFakeDb(seed()); await unlock(f);
        const audit = [...f.store.entries()].find(([p]) => p.startsWith('auditLogs/'))![1];
        expect(Object.keys(audit).some(k => /archived|preserved/i.test(k))).toBe(true);
    });

    // ---- close path (ACAD-03 interaction)
    it.fails('REQUIRED: closing a term must clear only that term\'s snapshots, never other closed terms\' archived snapshots', () => {
        const s = src('functions/src/academic-rollover.ts');
        const i = s.indexOf("db.collection('academic_report_snapshots')");
        expect(s.slice(i, i + 160)).toMatch(/termId|academicYear/);
    });

    it('unlock snapshot matching is by termId or normalised year_term; it also matches on id substring (characterisation of a loose match)', () => {
        expect(src('functions/src/term-management.ts')).toContain('idLower.includes(normTermKey)');
    });

    it.fails('REQUIRED: firestore.rules protect the archive collection explicitly (deny client write) and keep it admin-readable', () => {
        expect(src('firestore.rules')).toContain('term_report_cards_archive');
    });

    it('functions/lib build output is in step with the TypeScript source for the archive path', () => {
        expect(src('functions/lib/term-management.js')).toContain('term_report_cards_archive');
    });
});

// ================================================================ ACAD-03 / H1-H10
describe('ACAD-03 historical configuration: implementation vs end-to-end integrity', () => {
    const cfg = (over: Partial<AcademicPeriodConfigDoc> = {}): AcademicPeriodConfigDoc => ({
        id: 'x', schoolId: S1, academicYear: '2025-2026', term: 'First Term', termId: '2025-2026_first_term', configVersion: 1,
        state: 'historical_locked', roundingPolicy: 'half_up_component', rankingPolicy: 'average', aggregationPolicy: 'mean_tests_plus_slots',
        defaultWeights: { caWeight: 50, examWeight: 50 }, gradingSystem: [], updatedAt: '2025-12-01', ...over,
    } as AcademicPeriodConfigDoc);
    const resolve = (over: any) => resolveAcademicPeriodConfig({ schoolId: S1, academicYear: '2025-2026', term: 'First Term', series: 'end_of_term', isCurrentSession: false, ...over });

    it('WIRING (H1-H4): the resolver and the snapshot builder are called by NO production file', () => {
        const prod = ['src/app/dashboard/reports/academics/page.tsx', 'src/app/dashboard/report-cards/report-card-manager.tsx',
            'src/app/dashboard/my-grades/page.tsx', 'functions/src/academic-rollover.ts', 'functions/src/term-management.ts'];
        for (const p of prod) { const s = src(p); expect(s).not.toContain('resolveAcademicPeriodConfig'); expect(s).not.toContain('buildLockedPeriodConfigSnapshot'); }
    });
    it.fails('REQUIRED: some production path creates/locks a period configuration at term close', () => {
        expect(src('functions/src/academic-rollover.ts') + src('functions/src/term-management.ts')).toMatch(/academic_period_configs|buildLockedPeriodConfigSnapshot/);
    });
    it.fails('REQUIRED (H4): firestore.rules define the period configuration collection with immutable-when-locked and school-scoped access', () => {
        expect(src('firestore.rules')).toMatch(/academic_period_config/);
    });
    it.fails('REQUIRED: academicConfigVersion is written by something (otherwise config-version freshness is permanently null)', () => {
        const files = ['src/app/dashboard/settings/page.tsx', 'functions/src/academic-rollover.ts', 'functions/src/term-management.ts'];
        expect(files.some(p => { try { return /academicConfigVersion\s*[:=]|academicConfigVersion:/.test(src(p)); } catch { return false; } })).toBe(true);
    });

    it('both directions: embedded card weights 30/70 on a closed term beat live 50/50, and 50/50 beat live 30/70', () => {
        const a = resolve({ embeddedReportProvenance: { caWeight: 30, examWeight: 70 }, schoolSettings: { caWeight: 50, examWeight: 50 } });
        const b = resolve({ embeddedReportProvenance: { caWeight: 50, examWeight: 50 }, schoolSettings: { caWeight: 30, examWeight: 70 } });
        expect([a.caWeight, a.examWeight, a.resolvedFrom]).toEqual([30, 70, 'embedded_report_provenance']);
        expect([b.caWeight, b.examWeight, b.resolvedFrom]).toEqual([50, 50, 'embedded_report_provenance']);
    });
    it('no evidence for a closed term: explicit insufficient-evidence outcome with a warning (not fabricated as historical)', () => {
        const r = resolve({ schoolSettings: { caWeight: 30, examWeight: 70 } });
        expect(r.configState).toBe('insufficient_historical_evidence'); expect(r.historicalWeightsMissing).toBe(true); expect(r.historicalWarning).toMatch(/not recorded/);
    });
    it('tenant check: a period config for another school is ignored', () => {
        expect(resolve({ periodConfig: cfg({ schoolId: S2 }), schoolSettings: {} }).resolvedFrom).not.toBe('period_config');
    });
    it.fails('REQUIRED (H3): a DRAFT period configuration must not be treated as authoritative for a closed period', () => {
        expect(resolve({ periodConfig: cfg({ state: 'draft', defaultWeights: { caWeight: 10, examWeight: 90 } }), schoolSettings: {} }).resolvedFrom).not.toBe('period_config');
    });
    it('CHARACTERISATION (H2): a revision of the same period gets the SAME document id (one doc per period: previous revision is overwritten, not kept)', () => {
        const v1 = buildLockedPeriodConfigSnapshot({ schoolId: S1, academicYear: '2025-2026', term: 'First Term', schoolSettings: {} });
        const v2 = buildLockedPeriodConfigSnapshot({ schoolId: S1, academicYear: '2025-2026', term: 'First Term', schoolSettings: {}, previousConfigVersion: 1 });
        expect(v1.id).toBe(v2.id); expect(v2.configVersion).toBe(2);
    });
    it('H1 period identity: spelling variants of the same term map to one id', () => {
        const ids = ['First Term', 'first term', 'FIRST TERM'].map(t => buildAcademicPeriodConfigDocId(S1, '2025-2026', t));
        expect(new Set(ids).size).toBe(1);
    });
    it('CHARACTERISATION (provenance): an archived snapshot is accepted whatever its recorded weights or missing provenance, with no cross-check against the period record', () => {
        const snap = { classId: 'c1', reportSeries: 'end_of_term', calcVersion: 4, builtAt: 1, markVersion: 1, isArchived: true, caWeight: 30, examWeight: 70 };
        const ok = isAcademicSnapshotUsable({ snapshot: snap, targetSeries: 'end_of_term', targetClassId: 'c1', targetWeights: { caWeight: 50, examWeight: 50 },
            lastMarkWriteAtMs: 9_999_999, currentMarkVersion: 9, hasMarkVersionOnClassAvg: true, targetGradingSystemHash: 'new', targetRosterSignature: 'r2' } as any);
        expect(ok).toBe(true);
    });
    it('the page read path does NOT pass the roster or subject signature to the freshness check (those dependencies are dead code in production)', () => {
        const s = src('src/app/dashboard/reports/academics/page.tsx');
        const i = s.indexOf('isAcademicSnapshotUsable(');
        const call = s.slice(i, i + 900);
        expect(call).toContain('targetGradingSystemHash'); expect(call).not.toContain('targetRosterSignature'); expect(call).not.toContain('targetSubjectSignature');
    });
});

// ================================================================ ACAD-10
describe('ACAD-10 snapshot freshness against real mark changes', () => {
    const base = { classId: 'c1', reportSeries: 'end_of_term', calcVersion: 4, builtAt: 5000, markVersion: 3, caWeight: 50, examWeight: 50 };
    const usable = (snap: any, extra: any = {}) => isAcademicSnapshotUsable({ snapshot: snap, targetSeries: 'end_of_term', targetClassId: 'c1',
        targetWeights: { caWeight: 50, examWeight: 50 }, lastMarkWriteAtMs: 1000, currentMarkVersion: 3, hasMarkVersionOnClassAvg: true, ...extra } as any);
    it('a mark written after the snapshot was built invalidates it; a bumped mark version invalidates it', () => {
        expect(usable(base, { lastMarkWriteAtMs: 6000 })).toBe(false); expect(usable(base, { currentMarkVersion: 4 })).toBe(false);
    });
    it('regeneration is deterministic: identical inputs give an identical decision', () => {
        expect(Array.from({ length: 5 }, () => usable(base, { lastMarkWriteAtMs: 4000 }))).toEqual([true, true, true, true, true]);
    });
    it('CHARACTERISATION: freshness depends entirely on the writer stamping lastMarkWriteAt / markVersion; with no stamp a changed mark is invisible', () => {
        expect(usable(base, { lastMarkWriteAtMs: 0, currentMarkVersion: undefined, hasMarkVersionOnClassAvg: false })).toBe(true);
    });
    it('CHARACTERISATION: an ARCHIVED snapshot ignores mark writes entirely (relies on unlock deleting the term\'s snapshots)', () => {
        expect(usable({ ...base, isArchived: true }, { lastMarkWriteAtMs: 99999, currentMarkVersion: 99 })).toBe(true);
    });
});

// ================================================================ ACAD-09
describe('ACAD-09 published Report Card revisions', () => {
    const existing = { studentId: 'st1', overallAverage: 78, classPosition: '3rd', caWeight: 50, examWeight: 50, rows: [{ subjectName: 'Maths', ca: 40, exam: 38, total: 78, grade: 'B' }],
        classTeacherComment: 'ok', headmasterComment: 'good', digitalFingerprint: 'fp', headmasterSignedAt: '2026-12-01', attendance: { present: 60 }, student: { firstName: 'A', lastName: 'B' } };
    const make = (reason: string, ex: any = existing) => buildPublishedReportCardRevision({ existingCard: ex, updatedCard: { overallAverage: 83 }, correctionReason: reason, revisedBy: 'u1', revisedByName: 'Head', nowIso: '2026-12-10T00:00:00Z' });
    it('a blank or whitespace correction reason is rejected; an anonymous actor is rejected', () => {
        expect(() => make('   ')).toThrow(/reason/i);
        expect(() => buildPublishedReportCardRevision({ existingCard: existing, updatedCard: {}, correctionReason: 'r', revisedBy: '', revisedByName: '' })).toThrow();
    });
    it('records previous figures, reason, actor and an accurate audit description', () => {
        const r = make('mark typo');
        expect(r.revisionHistory[0]).toMatchObject({ previousOverallAverage: 78, previousClassPosition: '3rd', correctionReason: 'mark typo', revisedBy: 'u1' });
        expect(r.auditAction).toBe('AMEND_PUBLISHED_REPORT_CARD'); expect(r.auditDetails).toMatch(/78 -> newAvg=83/); expect(r.auditDetails).toContain('mark typo');
    });
    it('repeated sequential amendments append and number correctly (1, 2, 3)', () => {
        const r1 = make('one'); const c1 = { ...existing, revisionNumber: r1.revisionNumber, revisionHistory: r1.revisionHistory };
        const r2 = make('two', c1); const c2 = { ...c1, revisionNumber: r2.revisionNumber, revisionHistory: r2.revisionHistory };
        const r3 = make('three', c2);
        expect([r1.revisionNumber, r2.revisionNumber, r3.revisionNumber]).toEqual([1, 2, 3]); expect(r3.revisionHistory).toHaveLength(3);
    });
    it('CHARACTERISATION (concurrency): two amendments built from the same stored card both claim revision 2 and the later setDoc(merge) replaces the earlier array', () => {
        const base = make('seed'); const stored = { ...existing, revisionNumber: 1, revisionHistory: base.revisionHistory };
        const a = make('admin A edit', stored); const b = make('admin B edit', stored);
        expect(a.revisionNumber).toBe(2); expect(b.revisionNumber).toBe(2);
        const afterBoth = { ...stored, ...{ revisionHistory: a.revisionHistory }, ...{ revisionHistory: b.revisionHistory } }; // merge: last array wins
        expect(afterBoth.revisionHistory.map((h: any) => h.correctionReason)).toEqual(['seed', 'admin B edit']); // A's revision is lost
    });
    it.fails('REQUIRED: the amend/re-sign write is a transaction (or revision entries are separate immutable documents) so concurrent amendments cannot overwrite each other', () => {
        expect(src('src/app/dashboard/report-cards/report-card-manager.tsx')).toMatch(/runTransaction/);
    });
    it.fails('REQUIRED: the stored revision keeps the COMPLETE prior official evidence (fingerprint, signature time, attendance, status) not only averages and rows', () => {
        const e = make('x').revisionHistory[0] as any;
        expect(e.previousDigitalFingerprint !== undefined || e.previousSnapshot !== undefined).toBe(true);
    });
    it.fails('REQUIRED: firestore.rules make report-card revisionHistory append-only (an administrator can otherwise rewrite or erase it)', () => {
        const s = src('firestore.rules'); const i = s.indexOf('match /report-cards/{reportId}');
        expect(s.slice(i, i + 4000)).toContain('revisionHistory');
    });
    it('both Update & Re-Sign and Save Progress prompt for a mandatory reason and read the stored card before overwriting', () => {
        const s = src('src/app/dashboard/report-cards/report-card-manager.tsx');
        expect((s.match(/buildPublishedReportCardRevision\(/g) || []).length).toBe(2);
        expect((s.match(/Correction Reason Required/g) || []).length).toBe(2);
    });
});

// ================================================================ ACAD-08
describe('ACAD-08 assessment validation: implemented vs available', () => {
    const ok = { schoolId: S1, studentId: 's', classId: 'c', subjectId: 'm', academicYear: '2026-2027', term: 'First Term', assessmentType: 'Class Test', maxScore: 20 };
    it('shared validator: genuine zero is valid and recorded; blank is missing; every non-scored status is distinct and carries no score', () => {
        expect(validateAssessmentInput({ ...ok, score: 0 })).toMatchObject({ valid: true, normalizedStatus: 'recorded', normalizedScore: 0 });
        expect(validateAssessmentInput({ ...ok, score: '' })).toMatchObject({ normalizedStatus: 'missing', normalizedScore: null });
        for (const s of ['absent', 'exempt', 'deferred', 'not_conducted'] as const) expect(validateAssessmentInput({ ...ok, score: 5, status: s })).toMatchObject({ normalizedStatus: s, normalizedScore: null });
    });
    it('shared validator rejects negative, over-maximum, non-finite, maximum 0, and cross-school writes', () => {
        for (const bad of [{ score: -1 }, { score: 21 }, { score: NaN }, { score: Infinity }, { score: 5, maxScore: 0 }, { score: 5, schoolId: S2 }])
            expect(validateAssessmentInput({ ...ok, ...bad }, { expectedSchoolId: S1 }).valid).toBe(false);
    });
    it.fails('REQUIRED: the Manual Gradebook Entry page (the main teacher write path) uses the shared validator', () => {
        expect(src('src/app/dashboard/academics/gradebook/manual-entry/page.tsx')).toContain('validateAssessmentInput');
    });
    it.fails('REQUIRED: the Assessment Feedback form write path uses the shared validator', () => {
        expect(src('src/app/dashboard/assessments/assessment-feedback-form.tsx')).toContain('validateAssessmentInput');
    });
    it.fails('REQUIRED: the Assignment grading dialog write path uses the shared validator', () => {
        expect(src('src/app/dashboard/assignments/grade-submission-dialog.tsx')).toContain('validateAssessmentInput');
    });
    it('only the Admin Migration grade import calls the shared validator (characterisation of coverage)', () => {
        const using = ['src/app/dashboard/admin/migration/page.tsx', 'src/app/dashboard/academics/gradebook/manual-entry/page.tsx',
            'src/app/dashboard/assessments/assessment-feedback-form.tsx', 'src/app/dashboard/assignments/grade-submission-dialog.tsx'].filter(p => src(p).includes('validateAssessmentInput'));
        expect(using).toEqual(['src/app/dashboard/admin/migration/page.tsx']);
    });
    it.fails('REQUIRED: a legacy record with status "absent" is a non-scored status in the scoring engine (it currently counts as a score)', () => {
        expect(isRawAssessmentRecordValid({ status: 'absent', score: 0, maxScore: 20 }).valid).toBe(false);
    });
    it('legacy invalid input is excluded from totals and counted (negative exam never gives a negative total)', () => {
        const r: any = computeUnifiedSubjectScore({ series: 'end_of_term', caWeight: 30, examWeight: 70,
            studentItems: [{ assessmentType: 'Class Test', score: 10, maxScore: 20 }, { assessmentType: 'End of Term Exam', score: -40, maxScore: 100 }] } as any);
        expect(r.total).toBeGreaterThanOrEqual(0); expect(r.hasInvalidRecords).toBe(true); expect(r.invalidRecordCount).toBe(1);
    });
    it('CHARACTERISATION: a subject whose only records are invalid vanishes (null) with no invalid flag: indistinguishable from "not taught"', () => {
        const r = computeUnifiedSubjectScore({ series: 'end_of_term', caWeight: 30, examWeight: 70, studentItems: [{ assessmentType: 'End of Term Exam', score: -5, maxScore: 100 }] } as any);
        expect(r).toBeNull();
    });
    it.fails('REQUIRED: a visible data-quality warning consumes hasInvalidRecords (Report Card, Master Sheet, or Subject Zoom)', () => {
        const files = ['src/app/dashboard/reports/academics/page.tsx', 'src/app/dashboard/report-cards/report-card-manager.tsx', 'src/app/dashboard/my-grades/page.tsx'];
        expect(files.some(p => /hasInvalidRecords|invalidRecordCount/.test(src(p)))).toBe(true);
    });
});

// ================================================================ ACAD-11 / ACAD-15
describe('ACAD-11 / ACAD-15 ranking', () => {
    type P = RankableStudentStanding;
    const mk = (id: string, subjects: number, total: number, extra: Partial<P> = {}): P => ({ studentId: id, totalMarks: total, average: subjects ? total / subjects : 0, totalTestedSubjects: subjects, ...extra });
    // independent oracles, exact rational (cross-multiplication), standard competition ranking
    const rank = (ps: P[], better: (a: P, b: P) => boolean) => Object.fromEntries(ps.map(p => [p.studentId, 1 + ps.filter(q => q !== p && better(q, p)).length]));
    const avgCmp = (a: P, b: P) => a.totalMarks * b.totalTestedSubjects - b.totalMarks * a.totalTestedSubjects;
    const policies: Record<string, (a: P, b: P) => boolean> = {
        total_marks: (a, b) => a.totalMarks > b.totalMarks,
        average: (a, b) => avgCmp(a, b) > 0 || (avgCmp(a, b) === 0 && a.totalMarks > b.totalMarks),
        total_then_average: (a, b) => a.totalMarks > b.totalMarks || (a.totalMarks === b.totalMarks && avgCmp(a, b) > 0),
    };
    const got = (ps: P[], pol: any) => Object.fromEntries(rankAcademicStandings(ps, pol).map(r => [r.item.studentId, r.rank]));

    it('every supported policy matches the independent oracle across 400 random complete classes (standard competition ties)', () => {
        let seed = 12345; const rnd = (n: number) => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed % n; };
        for (let c = 0; c < 400; c++) {
            const n = 3 + rnd(8); const ps = Array.from({ length: n }, (_, i) => { const s = 3 + rnd(4); return mk('p' + i, s, rnd(s * 20) * 5); });
            for (const pol of Object.keys(policies)) expect(got(ps, pol)).toEqual(rank(ps.filter(p => p.totalTestedSubjects > 0), policies[pol]));
        }
    });
    it('untested pupils get "-" and never occupy a position', () => {
        const r = rankAcademicStandings([mk('a', 4, 300), mk('z', 0, 0)], 'average'); expect(r.find(x => x.item.studentId === 'z')!.rank).toBe('-');
    });
    it('legitimate exemption does not make a pupil provisional; a real shortfall does', () => {
        expect(isStudentResultMateriallyIncomplete({ totalTestedSubjects: 4, exemptSubjectsCount: 1, expectedClassSubjectsCount: 5 })).toBe(false);
        expect(isStudentResultMateriallyIncomplete({ totalTestedSubjects: 4, exemptSubjectsCount: 0, expectedClassSubjectsCount: 5 })).toBe(true);
    });
    const withIncomplete = [mk('A', 5, 400, { expectedClassSubjectsCount: 5 }), mk('B', 5, 350, { expectedClassSubjectsCount: 5 }), mk('C', 1, 99, { expectedClassSubjectsCount: 5 })];
    it('incomplete pupil is LABELLED provisional', () => {
        const r = rankAcademicStandings(withIncomplete, 'average'); expect(r.find(x => x.item.studentId === 'C')!.rankLabel).toBe('1 (Provisional)');
    });
    it.fails('REQUIRED (ACAD-15): an incomplete pupil must not push complete pupils down: A should be OFFICIAL 1st among complete pupils', () => {
        expect(got(withIncomplete, 'average').A).toBe(1);
    });
    it('CHARACTERISATION: the provisional pupil still takes 1st place so the best complete pupil is shown 2nd (position distortion)', () => {
        expect(got(withIncomplete, 'average')).toEqual({ C: 1, A: 2, B: 3 });
    });
    it('CHARACTERISATION: with no expected-subject count supplied nobody is ever provisional', () => {
        expect(rankAcademicStandings([mk('C', 1, 99)], 'average')[0].isProvisionalRank).toBe(false);
    });
    it('WIRING: the Master Sheet passes no expected/exempt counts, so provisional labelling never fires in production', () => {
        const s = src('src/app/dashboard/reports/academics/page.tsx'); expect(s).not.toContain('expectedClassSubjectsCount'); expect(s).not.toContain('rankAcademicStandings');
    });
    it.fails('REQUIRED (ACAD-11): Report Card Manager uses the shared ranking contract', () => {
        expect(src('src/app/dashboard/report-cards/report-card-manager.tsx')).toMatch(/academic-ranking/);
    });
    it('CHARACTERISATION (owner decision: average default): the Master Sheet defaults an unconfigured school to total_then_average, not average', () => {
        expect(src('src/app/dashboard/reports/academics/page.tsx')).toMatch(/return 'total_then_average'/);
    });
});

// ================================================================ ACAD-04 / ACAD-06
describe('ACAD-04 / ACAD-06 rounding and custom scales', () => {
    it('half-up is exact where binary floating point is not: 57/100 of 50 is 28.5 -> 29, and the old Math.round form can give 28', () => {
        const raw = (57 / 100) * 50; expect(roundHalfUpScore(raw)).toBe(29); expect(Math.round(raw)).toBe(raw >= 28.5 ? 29 : 28);
    });
    it('the end-of-term manual-entry paths now use half-up', () => {
        expect(src('src/app/dashboard/academics/gradebook/manual-entry/page.tsx')).toContain('roundHalfUpScore(caWeighted) + roundHalfUpScore(examWeighted)');
    });
    it.fails('REQUIRED (ACAD-04): NO Math.round remains in the manual-entry weighted-total paths (mid-term lines 1142 and 2267 still use it)', () => {
        const s = src('src/app/dashboard/academics/gradebook/manual-entry/page.tsx');
        expect(s).not.toMatch(/Math\.round\(caW\)|Math\.round\(exW\)|Math\.round\(caWeighted\)|Math\.round\(examWeighted\)/);
    });
    it.fails('REQUIRED (ACAD-04): the percentage conversions in the manual-entry paths use half-up (lines 1138, 1988, 2263, 3629)', () => {
        expect(src('src/app/dashboard/academics/gradebook/manual-entry/page.tsx')).not.toMatch(/Math\.min\(100, Math\.round\(\(/);
    });
    it('ACAD-06: Subject Zoom grade bucket now follows the school scale for the Master Sheet grade column', () => {
        expect(src('src/app/dashboard/reports/academics/page.tsx')).toContain('seriesGrade?.grade || getGradeForScore');
    });
    it.fails('REQUIRED (ACAD-06): the Subject Zoom grade distribution has no hard-coded A-F fallback or A-F-only counters', () => {
        expect(src('src/app/dashboard/reports/academics/page.tsx')).not.toMatch(/gradeDistribution\[bucketChar\]\+\+|if \(bucketChar === 'A'/);
    });
});
