import { describe, it, expect } from 'vitest';
import {
    computeAcademicHealthFromAssessments,
    extractAcademicHealthFromSummaryDoc,
    resolveAcademicHealthSubjectName,
} from '@/lib/academic-health';

describe('Academic Health 1-Read Rollup Helper', () => {
    it('extracts live average, passing rate, and lead subject from academicSummary/{schoolId}__{termId}', () => {
        const res = extractAcademicHealthFromSummaryDoc({
            schoolId: 'school-1',
            termId: '2026-2027_T1',
            totals: { s: 8650, c: 100, p: 92 },
            subjects: {
                math: { name: 'Mathematics', s: 4100, c: 50, p: 45 },
                eng: { name: 'English Language', s: 4550, c: 50, p: 47 },
            },
            updatedAt: '2026-12-16T15:00:00.000Z',
        });

        expect(res).toEqual({
            avgScore: 87,
            passingRate: 92,
            topSubject: 'English Language',
            topSubjectId: 'eng',
            topSubjectScore: 91,
            totalAssessments: 100,
            syncedAt: '2026-12-16T15:00:00.000Z',
        });
    });

    it('resolves raw Firestore subject IDs to human-readable subject names using loaded subjects', () => {
        const raw = extractAcademicHealthFromSummaryDoc({
            totals: { s: 830, c: 10, p: 9 },
            subjects: {
                prTNvHniSz6TIS9M3ODf: { s: 460, c: 5, p: 5 },
                otherSubId: { s: 370, c: 5, p: 4 },
            },
            updatedAt: '2026-12-16T15:00:00.000Z',
        });
        expect(raw?.topSubject).toBe('prTNvHniSz6TIS9M3ODf');
        expect(raw?.topSubjectId).toBe('prTNvHniSz6TIS9M3ODf');

        const subjects = [
            { id: 'prTNvHniSz6TIS9M3ODf', name: 'Creative Arts' },
            { id: 'otherSubId', name: 'Mathematics' },
        ];
        const resolved = resolveAcademicHealthSubjectName(raw!, subjects);
        expect(resolved.topSubject).toBe('Creative Arts');
        expect(resolved.topSubjectScore).toBe(92);

        const direct = extractAcademicHealthFromSummaryDoc(
            {
                totals: { s: 830, c: 10, p: 9 },
                subjects: {
                    prTNvHniSz6TIS9M3ODf: { name: 'prTNvHniSz6TIS9M3ODf', s: 460, c: 5, p: 5 },
                },
            },
            subjects,
        );
        expect(direct?.topSubject).toBe('Creative Arts');
    });

    it('returns null when academicSummary has no recorded marks yet', () => {
        expect(extractAcademicHealthFromSummaryDoc(null)).toBeNull();
        expect(extractAcademicHealthFromSummaryDoc({ totals: { s: 0, c: 0, p: 0 } })).toBeNull();
    });

    it('ignores invalid negative or zero-max assessments in fallback calculation', () => {
        const res = computeAcademicHealthFromAssessments([
            { score: 80, maxScore: 100, subjectName: 'Mathematics' },
            { score: 90, maxScore: 100, subjectName: 'Science' },
            { score: -20, maxScore: 100, subjectName: 'Mathematics' },
            { score: 50, maxScore: 0, subjectName: 'Science' },
        ]);
        expect(res.avgScore).toBe(85);
        expect(res.passingRate).toBe(100);
        expect(res.topSubject).toBe('Science');
        expect(res.topSubjectScore).toBe(90);
        expect(res.totalAssessments).toBe(2);
    });
});
