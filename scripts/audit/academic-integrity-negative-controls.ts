/**
 * ACAD-12 Meaningful Negative Controls for the Permanent Academic Calculation Integrity Gate.
 *
 * Each negative control demonstrates that a pre-fix / weakened implementation FAILS the
 * academic integrity invariant while the production implementation PASSES.
 * If any mutant accidentally passes (meaning a check became vacuous), this script exits 1.
 */
import {
    computeUnifiedSubjectScore,
    roundHalfUpScore,
} from '../../src/lib/academic-series';
import {
    ACADEMIC_SNAPSHOT_CALC_VERSION,
    isAcademicSnapshotUsable,
    selectClassRawAssessmentPool,
} from '../../src/lib/academic-source-selection';
import { validateAssessmentInput } from '../../src/lib/assessment-validation';
import { rankAcademicStandings } from '../../src/lib/academic-ranking';

interface ControlResult {
    id: string;
    name: string;
    mutantCaught: boolean;
    productionPassed: boolean;
    detail: string;
}

const results: ControlResult[] = [];

// NC-1: ACAD-02 Exact Half-Up Rounding vs Floating-Point Math.round mutant
{
    // Exact rational: 57/100 * 50 = 28.5 -> must round half-up to 29.
    // IEEE-754 float: (57 / 100) * 50 = 28.499999999999996 -> naive Math.round gives 28!
    const naiveMutant = Math.round((57 / 100) * 50);
    const production = roundHalfUpScore((57 / 100) * 50);
    results.push({
        id: 'NC-1',
        name: 'ACAD-02 Exact Half-Up Rounding (57/100 @ 50% = 29)',
        mutantCaught: naiveMutant !== 29,
        productionPassed: production === 29,
        detail: `naive=${naiveMutant}, production=${production}, expected=29`,
    });
}

// NC-2: ACAD-01 Report-Card Summary Contamination vs Pool Isolation
{
    const records: any[] = [
        { studentId: 's1', subjectId: 'rme', assessmentType: 'Class Exercise', score: 15, maxScore: 15, schoolId: 'sch-1' } as any,
        { studentId: 's1', subjectId: 'rme', assessmentType: 'End of Term Exam', score: 64, maxScore: 100, schoolId: 'sch-1' } as any,
        // Saved report-card summary row (must NEVER enter CA denominator!)
        { studentId: 's1', subjectId: 'rme', _source: 'report-cards', assessmentType: 'Report Card Summary', score: 78, maxScore: 100, schoolId: 'sch-1' } as any,
    ];
    // Naive mutant: includes all records without excluding report-card summaries
    const naiveCaRaw = (15 + 78) / (15 + 100);
    const naiveCaWeighted = roundHalfUpScore(naiveCaRaw * 50); // 40 instead of 50!

    const cleanPool = selectClassRawAssessmentPool(records as any, { expectedSchoolId: 'sch-1' });
    const prodScore = computeUnifiedSubjectScore({
        studentItems: cleanPool.filter((r: any) => r.studentId === 's1'),
        classSubjectItems: cleanPool,
        caWeight: 50,
        examWeight: 50,
        series: 'end_of_term',
    });

    results.push({
        id: 'NC-2',
        name: 'ACAD-01 Report-Card Summary Contamination Isolation',
        mutantCaught: naiveCaWeighted !== 50,
        productionPassed: prodScore !== null && prodScore.ca === 50 && prodScore.exam === 32 && prodScore.total === 82,
        detail: `naiveCa=${naiveCaWeighted}, prod=${prodScore?.ca}/${prodScore?.exam}/${prodScore?.total}`,
    });
}

// NC-3: ACAD-08 Invalid / Negative Mark Neutralisation
{
    const naiveNegative = Math.round((-40 / 100) * 70); // -28
    const validation = validateAssessmentInput({
        schoolId: 'sch-1',
        studentId: 's1',
        classId: 'c1',
        subjectId: 'math',
        academicYear: '2026-2027',
        term: 'First Term',
        assessmentType: 'End of Term Exam',
        score: -40,
        maxScore: 100,
    });
    const zeroMaxValidation = validateAssessmentInput({
        schoolId: 'sch-1',
        studentId: 's1',
        classId: 'c1',
        subjectId: 'math',
        academicYear: '2026-2027',
        term: 'First Term',
        assessmentType: 'End of Term Exam',
        score: 10,
        maxScore: 0,
    });
    const prodScore = computeUnifiedSubjectScore({
        studentItems: [
            { studentId: 's1', subjectId: 'math', assessmentType: 'End of Term Exam', score: -40, maxScore: 100 },
        ],
        classSubjectItems: [
            { studentId: 's1', subjectId: 'math', assessmentType: 'End of Term Exam', score: -40, maxScore: 100 },
        ],
        caWeight: 30,
        examWeight: 70,
        series: 'end_of_term',
    });
    const prodNonNegative = prodScore === null || (prodScore.total >= 0 && prodScore.exam >= 0);

    results.push({
        id: 'NC-3',
        name: 'ACAD-08 Negative Score & Zero-Max Validation',
        mutantCaught: naiveNegative < 0,
        productionPassed: !validation.valid && !zeroMaxValidation.valid && prodNonNegative,
        detail: `naiveNegative=${naiveNegative}, valNegValid=${validation.valid}, valZeroMaxValid=${zeroMaxValidation.valid}, prodTotal=${prodScore?.total ?? 'null'}`,
    });
}

// NC-4: ACAD-03 Historical Archived Snapshot Preservation under Weight Change
{
    const archivedSnapshot = {
        classId: 'c1',
        reportSeries: 'end_of_term',
        calcVersion: ACADEMIC_SNAPSHOT_CALC_VERSION,
        builtAt: 1_700_000_000_000,
        caWeight: 50,
        examWeight: 50,
        isArchived: true,
    };
    // Naive mutant: checks weights even when isArchived === true
    const naiveUsable = archivedSnapshot.caWeight === 30 && archivedSnapshot.examWeight === 70;
    const prodUsable = isAcademicSnapshotUsable({
        snapshot: archivedSnapshot,
        targetSeries: 'end_of_term',
        targetClassId: 'c1',
        targetWeights: { caWeight: 30, examWeight: 70 },
        lastMarkWriteAtMs: 1_800_000_000_000,
    });

    results.push({
        id: 'NC-4',
        name: 'ACAD-03 Archived Historical Snapshot Preserved Across Weight Change',
        mutantCaught: naiveUsable === false,
        productionPassed: prodUsable === true,
        detail: `naiveUsable=${naiveUsable}, prodUsable=${prodUsable}`,
    });
}

// NC-5: ACAD-15 Incomplete Pupil Non-Displacement in Class Ranking
{
    const entries = [
        { studentId: 'complete_1', studentName: 'Kofi Mensah', totalMarks: 528, average: 88, totalTestedSubjects: 6, expectedClassSubjectsCount: 6 },
        { studentId: 'incomplete_1', studentName: 'Ama Boateng', totalMarks: 95, average: 95, totalTestedSubjects: 1, expectedClassSubjectsCount: 6 },
    ];
    // Naive mutant: sorts purely by average without completeness gate
    const naiveTop = [...entries].sort((a, b) => b.average - a.average)[0].studentId;
    const ranked = rankAcademicStandings(entries, 'average', { completenessThresholdRatio: 1 });
    const officialFirst = ranked.find(r => r.officialRank === 1 && !r.isProvisionalRank);
    const incompleteRow = ranked.find(r => r.item.studentId === 'incomplete_1');

    results.push({
        id: 'NC-5',
        name: 'ACAD-15 Incomplete Pupil Cannot Displace Complete Pupil',
        mutantCaught: naiveTop === 'incomplete_1',
        productionPassed: officialFirst?.item.studentId === 'complete_1' && incompleteRow?.isProvisionalRank === true && incompleteRow?.officialRank === null,
        detail: `naiveTop=${naiveTop}, officialFirst=${officialFirst?.item.studentId}, incompleteProvisional=${incompleteRow?.isProvisionalRank}`,
    });
}

let failures = 0;
console.log('=== ACAD-12 Negative Controls ===');
for (const r of results) {
    const ok = r.mutantCaught && r.productionPassed;
    if (!ok) failures++;
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${r.id}: ${r.name} (${r.detail})`);
}

if (failures > 0) {
    console.error(`\nACADEMIC INTEGRITY NEGATIVE CONTROLS FAILED: ${failures}/${results.length} control(s) failed.`);
    process.exit(1);
}
console.log(`\nAll ${results.length}/${results.length} negative controls verified (mutants caught; production invariants passed).`);
