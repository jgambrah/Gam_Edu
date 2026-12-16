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
    /** Numeric official competition rank (1, 2, 2, 4) for complete students, or '-' when untested/incomplete. */
    rank: number | '-';
    /** Official final rank (number for eligible complete students; null for untested or materially incomplete students). */
    officialRank: number | null;
    /** Optional provisional ordinal position among incomplete/all students (never displaces complete students). */
    provisionalRank: number | null;
    /** True when the student has materially incomplete non-exempt subjects (rank is provisional and never official). */
    isProvisionalRank: boolean;
    /** Human-readable rank label (e.g. "1", "2", "Provisional", "-"). */
    rankLabel: string;
}

export interface RankingOptions {
    /** Minimum fraction of required non-exempt subjects (default 1.0 = all required subjects; e.g. 0.5 for >= half). */
    completenessThresholdRatio?: number;
}

export const DEFAULT_UNCONFIGURED_RANKING_POLICY: Exclude<AcademicRankingPolicy, 'unspecified' | 'bece_aggregate'> = 'total_then_average';

/**
 * ACAD-21: Single authoritative ranking policy resolver shared across Master Score Sheet,
 * Report Card Manager, and historical period reporting so all modules select the exact same
 * policy and backward-compatible default (`total_then_average` when unconfigured).
 */
export function resolveEffectiveRankingPolicy(params: {
    isBece?: boolean;
    periodConfigRankingPolicy?: string | null;
    schoolRankingPolicy?: string | null;
}): AcademicRankingPolicy {
    if (params.isBece) return 'bece_aggregate';
    const valid = (v?: string | null): AcademicRankingPolicy | null => {
        if (v === 'average' || v === 'total_marks' || v === 'total_then_average' || v === 'bece_aggregate') {
            return v;
        }
        return null;
    };
    return (
        valid(params.periodConfigRankingPolicy) ||
        valid(params.schoolRankingPolicy) ||
        DEFAULT_UNCONFIGURED_RANKING_POLICY
    );
}

/**
 * Determines whether a student's results are materially incomplete.
 * Legitimate subject exemptions are subtracted from the class expected subject count so
 * exempt students are NEVER mislabelled as incomplete.
 */
export function isStudentResultMateriallyIncomplete(
    student: Pick<RankableStudentStanding, 'totalTestedSubjects' | 'exemptSubjectsCount' | 'expectedClassSubjectsCount'>,
    options?: RankingOptions
): boolean {
    const expected = student.expectedClassSubjectsCount ?? 0;
    if (expected <= 0) return false;
    const exempt = Math.max(0, student.exemptSubjectsCount ?? 0);
    const ratio = typeof options?.completenessThresholdRatio === 'number' && options.completenessThresholdRatio > 0 && options.completenessThresholdRatio <= 1
        ? options.completenessThresholdRatio
        : 1;
    const baseRequired = Math.max(1, expected - exempt);
    const required = Math.max(1, Math.ceil(baseRequired * ratio));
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
 *
 * ACAD-15 (Non-Displacement Completeness Gate):
 * - Complete students (not materially incomplete after accounting for legitimate subject exemptions)
 *   are ranked FIRST among themselves using standard competition ranking (1, 1, 3) so a materially
 *   incomplete student (e.g. 99% from 1 of 5 subjects) can NEVER displace a complete student from
 *   their official final class position.
 * - Materially incomplete students are placed AFTER complete students with `isProvisionalRank: true`,
 *   `officialRank: null`, `rank: '-'`, a separate `provisionalRank` among incomplete students, and
 *   `rankLabel: 'Provisional (Incomplete)'`.
 */
export function rankAcademicStandings<T extends RankableStudentStanding>(
    students: T[],
    policy: AcademicRankingPolicy = 'average',
    options?: RankingOptions
): Array<RankedStudentResult<T>> {
    if (!students || students.length === 0) return [];

    const complete: T[] = [];
    const incomplete: T[] = [];
    const untested: T[] = [];

    for (const s of students) {
        if ((s.totalTestedSubjects || 0) === 0) {
            untested.push(s);
        } else if (isStudentResultMateriallyIncomplete(s, options)) {
            incomplete.push(s);
        } else {
            complete.push(s);
        }
    }

    const sortedComplete = [...complete].sort((a, b) => compareAcademicStanding(a, b, policy));
    const sortedIncomplete = [...incomplete].sort((a, b) => compareAcademicStanding(a, b, policy));

    const results: Array<RankedStudentResult<T>> = [];

    let officialRank = 1;
    sortedComplete.forEach((item, idx) => {
        if (idx > 0 && compareAcademicStanding(sortedComplete[idx - 1], item, policy) < 0) {
            officialRank = idx + 1;
        }
        results.push({
            item,
            rank: officialRank,
            officialRank,
            provisionalRank: null,
            isProvisionalRank: false,
            rankLabel: String(officialRank),
        });
    });

    let provRank = 1;
    sortedIncomplete.forEach((item, idx) => {
        if (idx > 0 && compareAcademicStanding(sortedIncomplete[idx - 1], item, policy) < 0) {
            provRank = idx + 1;
        }
        results.push({
            item,
            rank: '-',
            officialRank: null,
            provisionalRank: provRank,
            isProvisionalRank: true,
            rankLabel: `Provisional #${provRank} (Incomplete)`,
        });
    });

    untested.forEach((item) => {
        results.push({
            item,
            rank: '-',
            officialRank: null,
            provisionalRank: null,
            isProvisionalRank: false,
            rankLabel: '-',
        });
    });

    return results;
}

/**
 * Flatten the ranker's wrapper objects ({ item, rank, ... }) into the row shape the Master Sheet renders and exports:
 * the student's own fields plus the rank fields (the display rank is the label for provisional standings).
 * Spreading the wrapper instead of `item` drops every student field (name, subject scores) and crashes the sheet.
 */
export function flattenRankedStandings<T extends RankableStudentStanding>(ranked: Array<RankedStudentResult<T>>) {
    return ranked.map(r => ({
        ...r.item,
        rank: r.isProvisionalRank ? r.rankLabel : r.rank,
        officialRank: r.officialRank,
        provisionalRank: r.provisionalRank,
        isProvisionalRank: r.isProvisionalRank,
        rankLabel: r.rankLabel,
    }));
}
