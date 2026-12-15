/**
 * Authoritative Master Score Sheet CSV generator (ACAD-14).
 *
 * Guarantees:
 * - Genuine recorded zero (`0`) in EVERY column (Class Ex, H/W, Mid Sem, Proj, CA, Exam, Total)
 *   is exported as `"0"`, NEVER converted to blank `""`.
 * - Missing / unavailable components (`null` or `undefined` or `hasX === false`) are exported as `""`,
 *   remaining strictly distinguishable from genuine zero.
 * - Historical report headers use the resolved historical `caWeight` / `examWeight`, or explicitly
 *   label `"Unverified"` when historical configuration evidence is missing (never silently printing
 *   today's live weighting as historical).
 */

export interface MasterSheetCsvSubject {
    id: string;
    name: string;
}

export interface MasterSheetCsvSubScore {
    classEx?: number | null;
    hw?: number | null;
    midSem?: number | null;
    proj?: number | null;
    hasClassEx?: boolean;
    hasHw?: boolean;
    hasMidSem?: boolean;
    hasProj?: boolean;
    ca?: number | null;
    exam?: number | null;
    hasCa?: boolean;
    hasExam?: boolean;
    total?: number | null;
    rawScore?: number | null;
    rawMax?: number | null;
    grade?: string | null;
}

export interface MasterSheetCsvStudentRow {
    rank: number | string;
    rankLabel?: string;
    isProvisionalRank?: boolean;
    studentName: string;
    totalTestedSubjects?: number;
    totalMarks: number;
    average: number;
    beceAggregate?: number | null;
    subjectSubScores?: Record<string, MasterSheetCsvSubScore>;
}

function escapeCsvCell(value: string): string {
    const str = String(value ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
}

function formatNumericSlot(value: number | null | undefined, hasFlag?: boolean): string {
    if (hasFlag === false) return '';
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return '';
    return String(value);
}

export function buildMasterSheetCsv(params: {
    rankedStudents: MasterSheetCsvStudentRow[];
    activeSubjects: MasterSheetCsvSubject[];
    isSingleExamSeries: boolean;
    isMockSeries?: boolean;
    isBeceClass?: boolean;
    caWeight: number;
    examWeight: number;
    isCurrentSession?: boolean;
    historicalWeightsMissing?: boolean;
}): string {
    const {
        rankedStudents,
        activeSubjects,
        isSingleExamSeries,
        isMockSeries = false,
        isBeceClass = false,
        caWeight,
        examWeight,
        isCurrentSession = true,
        historicalWeightsMissing = false,
    } = params;

    let csvContent = '';

    if (isSingleExamSeries) {
        const header = ['Position', 'Student Name'];
        activeSubjects.forEach(sub => {
            header.push(escapeCsvCell(`${sub.name} (%)`), escapeCsvCell(`${sub.name} Grade`));
        });
        header.push('Subjects', 'Total Marks', 'Average (%)');
        if (isMockSeries && isBeceClass) header.push('BECE Aggregate');
        csvContent += header.join(',') + '\n';

        rankedStudents.forEach(s => {
            const posLabel = s.rankLabel || String(s.rank ?? '-');
            const rowData = [escapeCsvCell(posLabel), escapeCsvCell(s.studentName)];
            activeSubjects.forEach(sub => {
                const subScore = s.subjectSubScores?.[sub.id];
                if (subScore && subScore.total !== null && subScore.total !== undefined) {
                    rowData.push(String(subScore.total), escapeCsvCell(subScore.grade || ''));
                } else {
                    rowData.push('', '');
                }
            });
            rowData.push(
                String(s.totalTestedSubjects ?? 0),
                String(s.totalMarks),
                `${s.average}%`
            );
            if (isMockSeries && isBeceClass) {
                rowData.push(s.beceAggregate !== null && s.beceAggregate !== undefined ? String(s.beceAggregate) : '');
            }
            csvContent += rowData.join(',') + '\n';
        });
        return csvContent;
    }

    const unverifiedHeader = !isCurrentSession && historicalWeightsMissing;
    const caHeader = unverifiedHeader ? '"C.A. (Unverified)"' : `"C.A. (${caWeight}%)"`;
    const examHeader = unverifiedHeader ? '"Exams (Unverified)"' : `"Exams (${examWeight}%)"`;

    // Row 1 Header
    const row1 = ['Position', 'Student Name'];
    activeSubjects.forEach(sub => {
        row1.push(escapeCsvCell(sub.name), '', '', '', '', '', '');
    });
    row1.push('Total Marks', 'Average (%)');
    csvContent += row1.join(',') + '\n';

    // Row 2 Header
    const row2 = ['', ''];
    activeSubjects.forEach(() => {
        row2.push('"Class Ex"', '"H/W"', '"Mid Sem"', '"Proj"', caHeader, examHeader, '"Total"');
    });
    row2.push('', '');
    csvContent += row2.join(',') + '\n';

    // Student Data Rows
    rankedStudents.forEach(s => {
        const posLabel = s.rankLabel || String(s.rank ?? '-');
        const rowData = [escapeCsvCell(posLabel), escapeCsvCell(s.studentName)];
        activeSubjects.forEach(sub => {
            const subScore = s.subjectSubScores?.[sub.id];
            if (subScore) {
                const caVal = subScore.ca !== undefined ? subScore.ca : null;
                const examVal = subScore.exam !== undefined ? subScore.exam : null;
                const totalVal = subScore.total !== undefined ? subScore.total : null;
                const hasCaVal = caVal !== null && (subScore.hasCa !== false || caVal > 0);
                const hasExamVal = examVal !== null && (subScore.hasExam !== false || examVal > 0);
                rowData.push(
                    formatNumericSlot(subScore.classEx, subScore.hasClassEx),
                    formatNumericSlot(subScore.hw, subScore.hasHw),
                    formatNumericSlot(subScore.midSem, subScore.hasMidSem),
                    formatNumericSlot(subScore.proj, subScore.hasProj),
                    hasCaVal ? String(caVal) : '',
                    hasExamVal ? String(examVal) : '',
                    totalVal !== null ? String(totalVal) : ''
                );
            } else {
                rowData.push('', '', '', '', '', '', '');
            }
        });
        rowData.push(String(s.totalMarks), `${s.average}%`);
        csvContent += rowData.join(',') + '\n';
    });

    return csvContent;
}
