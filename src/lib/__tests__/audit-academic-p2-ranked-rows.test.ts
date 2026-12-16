/**
 * Regression found by the signed-in browser workflow (ACAD-14): the Master Sheet spread the ranker's WRAPPER objects
 * ({ item, rank, ... }) instead of the student's fields, so every row lost its name and subject scores and the page
 * crashed ("Cannot read properties of undefined (reading 'sub_math')"). The flatten helper is the single shape contract.
 */
import { describe, it, expect } from 'vitest';
import * as nodeFs from 'node:fs';
import * as nodePath from 'node:path';
import { rankAcademicStandings, flattenRankedStandings } from '@/lib/academic-ranking';

const stu = (id: string, name: string, avg: number, tested = 1, scores: Record<string, number> = { sub_math: avg }) => ({
    studentId: id, studentName: name, average: avg, totalMarks: avg, totalTestedSubjects: tested,
    subjectScores: scores, subjectSubScores: {}, exemptSubjectsCount: 0, expectedClassSubjectsCount: 1,
});

describe('Master Sheet ranked rows keep the student fields', () => {
    const rows = flattenRankedStandings(rankAcademicStandings([stu('b', 'Kofi', 65), stu('a', 'Ama', 71), stu('z', 'Zed', 0, 0, {})], 'average', { completenessThresholdRatio: 1 }));
    it('every row exposes name, id and subjectScores (no wrapper fields leak instead)', () => {
        expect(rows.map(r => r.studentName)).toEqual(['Ama', 'Kofi', 'Zed']);
        expect(rows[0].subjectScores.sub_math).toBe(71);
        expect(rows[1].subjectScores.sub_math).toBe(65);
        expect((rows[0] as any).item).toBeUndefined();
    });
    it('ranks are 1, 2 and "-" for an untested pupil, and ordering is highest first', () => {
        expect(rows.map(r => r.rank)).toEqual([1, 2, '-']);
        expect(rows.map(r => r.isProvisionalRank)).toEqual([false, false, false]);
    });
    it('a materially incomplete pupil gets the provisional label as the display rank and never displaces a complete pupil', () => {
        const r = flattenRankedStandings(rankAcademicStandings([
            { ...stu('i', 'Inc', 95), expectedClassSubjectsCount: 4, totalTestedSubjects: 1 },
            stu('c', 'Complete', 60),
        ], 'average', { completenessThresholdRatio: 1 }));
        expect(r[0].studentName).toBe('Complete');
        expect(r[1].isProvisionalRank).toBe(true);
        expect(String(r[1].rank)).toMatch(/Provisional/);
    });
    it('the Master Sheet uses the helper and no longer spreads the wrapper', () => {
        const page = nodeFs.readFileSync(nodePath.resolve(process.cwd(), 'src/app/dashboard/reports/academics/page.tsx'), 'utf8');
        expect(page).toContain('flattenRankedStandings(ranked)');
        expect(page).not.toMatch(/ranked\.map\(item => \(\{\s*\.\.\.item,/);
    });
});
