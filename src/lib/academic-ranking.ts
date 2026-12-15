import type { AcademicRankingPolicy } from '@/lib/academic-period-config';

export interface RankableStudentStanding {
    studentId: string;
    totalMarks: number;
    average: number;
    totalTestedSubjects: number;
    /** Number of subjects the student is legitimately exempt from (does NOT count as incomplete). */
    exemptSubjectsCount?: number;
    /** Expected number of subjects for the class (used to detect materially incomplete results). */
    expectedClassSubjectsCount?: number;
    beceAggregate?: number | null;
    beceIsCompleteSix?: boolean;
}

export interface RankedStudentResult<T extends RankableStudentStanding> {
    item: T;
    /** Numeric competition rank (1, 2, 2, 4) or '-' when untested. */
    rank: number | '-';
    /** True when the student has materially incomplete non-exempt subjects (rank is provisional). */
    isProvisionalRank: boolean;
    /** Human-readable rank label (e.g. "1", "2", "3 (Provisional)", "-"). */
    rankLabel: string;
}

/**
 * Determines whether a student's results are materially incomplete.
 * Legitimate subject exemptions are subtracted from the class expected subject count so
 * exempt students are NEVER mislabelled as incomplete.
 */
export function isStudentResultMateriallyIncomplete(
    student: Pick<RankableStudentStanding, 'totalTestedSubjects' | 'exemptSubjectsCount' | 'expectedClassSubjectsCount'>
): boolean {
    const expected = student.expectedClassSubjectsCount ?? 0;
    if (expected <= 0) return false;
    const exempt = Math.max(0, student.exemptSubjectsCount ?? 0);
    const required = Math.max(1, expected - exempt);
    return student.totalTestedSubjects > 0 && student.totalTestedSubjects < required;
}

/**
 * Shared comparator used by BOTH Master Score Sheet and Report Card Manager so equivalent
 * academic scopes produce identical rankings and tie handling.
 *
 * Returns `< 0` when `a` ranks ahead of `b`, `> 0` when `b` ranks ahead of `a`, and `0` on an exact tie.
 */
export function compareAcademicStanding(
    a: RankableStudentStanding,
    b: RankableStudentStanding,
    policy: AcademicRankingPolicy = 'average'
): number {
    if ((a.totalTestedSubjects || 0) === 0 && (b.totalTestedSubjects || 0) === 0) return 0;
    if ((a.totalTestedSubjects || 0) === 0) return 1;
    if ((b.totalTestedSubjects || 0) === 0) return -1;

    if (policy === 'bece_aggregate') {
        if (a.beceIsCompleteSix && !b.beceIsCompleteSix) return -1;
        if (!a.beceIsCompleteSix && b.beceIsCompleteSix) return 1;
        if (
            a.beceIsCompleteSix &&
            b.beceIsCompleteSix &&
            a.beceAggregate !== null &&
            b.beceAggregate !== null &&
            a.beceAggregate !== undefined &&
            b.beceAggregate !== undefined
        ) {
            if (a.beceAggregate !== b.beceAggregate) {
                return a.beceAggregate - b.beceAggregate;
            }
        }
        if (b.totalMarks !== a.totalMarks) return b.totalMarks - a.totalMarks;
        return (b.average || 0) - (a.average || 0);
    }

    if (policy === 'total_marks') {
        return b.totalMarks - a.totalMarks;
    }

    if (policy === 'total_then_average') {
        if (b.totalMarks !== a.totalMarks) return b.totalMarks - a.totalMarks;
        return (b.average || 0) - (a.average || 0);
    }

    // Recommended default: `'average'` — fair across students taking different subject combinations
    if ((b.average || 0) !== (a.average || 0)) {
        return (b.average || 0) - (a.average || 0);
    }
    return b.totalMarks - a.totalMarks;
}

/**
 * Ranks students using standard competition ranking (1, 2, 2, 4) under the specified policy.
 * Materially incomplete students (excluding legitimate subject exemptions) are flagged with
 * `isProvisionalRank: true` and labelled `"N (Provisional)"` so they never receive an
 * unqualified official final class position.
 */
export function rankAcademicStandings<T extends RankableStudentStanding>(
    students: T[],
    policy: AcademicRankingPolicy = 'average'
): Array<RankedStudentResult<T>> {
    if (!students || students.length === 0) return [];
    const sorted = [...students].sort((a, b) => compareAcademicStanding(a, b, policy));

    let currentRank = 1;
    return sorted.map((item, idx) => {
        if ((item.totalTestedSubjects || 0) === 0) {
            return {
                item,
                rank: '-',
                isProvisionalRank: false,
                rankLabel: '-',
            };
        }
        if (
            idx > 0 &&
            (sorted[idx - 1].totalTestedSubjects || 0) > 0 &&
            compareAcademicStanding(sorted[idx - 1], item, policy) < 0
        ) {
            currentRank = idx + 1;
        }
        const provisional = isStudentResultMateriallyIncomplete(item);
        return {
            item,
            rank: currentRank,
            isProvisionalRank: provisional,
            rankLabel: provisional ? `${currentRank} (Provisional)` : String(currentRank),
        };
    });
}
