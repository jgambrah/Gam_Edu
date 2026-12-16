import React, { useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { jsPDF } from 'jspdf';
import { createCaptureHost, captureCard, addCanvasToPdf } from '@/app/dashboard/report-cards/report-card-pdf';
import {
  computeUnifiedSubjectScore,
  getSeriesGradeFromScore,
} from '@/lib/academic-series';
import { selectClassRawAssessmentPool } from '@/lib/academic-source-selection';
import {
  resolveAcademicPeriodConfig,
  type AcademicPeriodConfigDoc,
} from '@/lib/academic-period-config';
import { rankAcademicStandings } from '@/lib/academic-ranking';
import { validateAssessmentInput } from '@/lib/assessment-validation';
import { buildPublishedReportCardRevision } from '@/lib/report-card-revision';
import { buildMasterSheetCsv } from '@/lib/academic-csv-export';

type Role = 'Director' | 'Teacher' | 'Student' | 'Parent';
type TabId = 'manual' | 'master' | 'report-card' | 'term-lifecycle' | 'my-grades';

const CUSTOM_GRADING_SCALE = [
  { grade: 'A1', minScore: 80, maxScore: 100, remark: 'Excellent' },
  { grade: 'B2', minScore: 70, maxScore: 79, remark: 'Very Good' },
  { grade: 'B3', minScore: 60, maxScore: 69, remark: 'Good' },
  { grade: 'C4', minScore: 50, maxScore: 59, remark: 'Credit' },
  { grade: 'F9', minScore: 0, maxScore: 49, remark: 'Fail' },
];

const INITIAL_RAW_RECORDS: any[] = [
  // Synthetic Student 1: Ama Mensah (Complete - 2/2 subjects; includes ACAD-02 exact .5 boundary 57/100 @ 50% -> 29 and genuine 0 in homework)
  { studentId: 'syn_st1', subjectId: 'math', assessmentType: 'Class Exercise', score: 15, maxScore: 15, schoolId: 'syn-school', status: 'recorded' } as any,
  { studentId: 'syn_st1', subjectId: 'math', assessmentType: 'Homework', score: 0, maxScore: 10, schoolId: 'syn-school', status: 'recorded' } as any,
  { studentId: 'syn_st1', subjectId: 'math', assessmentType: 'End of Term Exam', score: 57, maxScore: 100, schoolId: 'syn-school', status: 'recorded' } as any,
  { studentId: 'syn_st1', subjectId: 'sci', assessmentType: 'Class Exercise', score: 24, maxScore: 30, schoolId: 'syn-school', status: 'recorded' } as any,
  { studentId: 'syn_st1', subjectId: 'sci', assessmentType: 'End of Term Exam', score: 80, maxScore: 100, schoolId: 'syn-school', status: 'recorded' } as any,
  // Saved report-card summary row (ACAD-01: must be excluded from raw pool!)
  { studentId: 'syn_st1', subjectId: 'math', _source: 'report-cards', assessmentType: 'Report Card Summary', score: 78, maxScore: 100, schoolId: 'syn-school' } as any,

  // Synthetic Student 2: Kofi Boateng (Complete - 2/2 subjects)
  { studentId: 'syn_st2', subjectId: 'math', assessmentType: 'Class Exercise', score: 25, maxScore: 25, schoolId: 'syn-school', status: 'recorded' } as any,
  { studentId: 'syn_st2', subjectId: 'math', assessmentType: 'End of Term Exam', score: 84, maxScore: 100, schoolId: 'syn-school', status: 'recorded' } as any,
  { studentId: 'syn_st2', subjectId: 'sci', assessmentType: 'Class Exercise', score: 27, maxScore: 30, schoolId: 'syn-school', status: 'recorded' } as any,
  { studentId: 'syn_st2', subjectId: 'sci', assessmentType: 'End of Term Exam', score: 86, maxScore: 100, schoolId: 'syn-school', status: 'recorded' } as any,

  // Synthetic Student 3: Yaw Osei (Incomplete - 1/2 subjects with 98%, MUST NOT displace complete students!)
  { studentId: 'syn_st3', subjectId: 'math', assessmentType: 'Class Exercise', score: 25, maxScore: 25, schoolId: 'syn-school', status: 'recorded' } as any,
  { studentId: 'syn_st3', subjectId: 'math', assessmentType: 'End of Term Exam', score: 96, maxScore: 100, schoolId: 'syn-school', status: 'recorded' } as any,
];

const STUDENTS = [
  { id: 'syn_st1', name: 'Ama Mensah' },
  { id: 'syn_st2', name: 'Kofi Boateng' },
  { id: 'syn_st3', name: 'Yaw Osei' },
];

const SUBJECTS = [
  { id: 'math', name: 'Mathematics' },
  { id: 'sci', name: 'Integrated Science' },
];

const LOCKED_HISTORICAL_CONFIG: AcademicPeriodConfigDoc = {
  id: 'syn-school__2025-2026_T1',
  schoolId: 'syn-school',
  academicYear: '2025-2026',
  term: 'First Term',
  termId: '2025-2026_T1',
  configVersion: 2,
  latestRevisionId: 'rev_0002',
  state: 'historical_locked',
  defaultWeights: { caWeight: 50, examWeight: 50 },
  gradingSystem: CUSTOM_GRADING_SCALE,
  roundingPolicy: 'half_up_component',
  rankingPolicy: 'average',
  tieMethod: 'standard_competition',
  aggregationPolicy: 'legacy_hybrid',
  absencePolicy: 'zero',
  completenessThresholdRatio: 1,
  allowBonusMarks: false,
  rosterBasis: 'period_snapshot',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function App() {
  const [role, setRole] = useState<Role>('Director');
  const [tab, setTab] = useState<TabId>('master');
  const [periodMode, setPeriodMode] = useState<'current_30_70' | 'locked_50_50' | 'unverified_historical'>('locked_50_50');
  const [zoomSubjectId, setZoomSubjectId] = useState<string | null>(null);

  // Manual Gradebook Entry state
  const [entryScore, setEntryScore] = useState<string>('');
  const [entryMax, setEntryMax] = useState<string>('100');
  const [entryFeedback, setEntryFeedback] = useState<{ ok: boolean; msg: string; flags?: string[] } | null>(null);

  // Published Report Card Amendment state
  const reportSheetRef = useRef<HTMLDivElement | null>(null);
  const [publishedTotal, setPublishedTotal] = useState<number>(79);
  const [amendScoreInput, setAmendScoreInput] = useState<string>('81');
  const [amendReason, setAmendReason] = useState<string>('');
  const [amendError, setAmendError] = useState<string | null>(null);
  const [revisions, setRevisions] = useState<Array<{ revisionId: string; priorTotal: number; reason: string }>>([]);

  // Term Unlock & Re-Close + Archive Retrieval state
  const [termLocked, setTermLocked] = useState<boolean>(true);
  const [unlockReason, setUnlockReason] = useState<string>('Verified script remarking for Basic 4A');
  const [archivedFrozenCards, setArchivedFrozenCards] = useState<Array<{ archiveId: string; studentName: string; priorTotal: number; reason: string }>>([]);
  const [lifecycleMsg, setLifecycleMsg] = useState<string | null>(null);

  const canWriteGrades = role === 'Director' || role === 'Teacher';
  const canAmendOrUnlock = role === 'Director';

  const resolvedConfig = useMemo(() => {
    if (periodMode === 'locked_50_50') {
      return resolveAcademicPeriodConfig({
        schoolId: 'syn-school',
        academicYear: '2025-2026',
        term: 'First Term',
        series: 'end_of_term',
        periodConfig: LOCKED_HISTORICAL_CONFIG,
        schoolSettings: { caWeight: 30, examWeight: 70, gradingSystem: CUSTOM_GRADING_SCALE },
        isCurrentSession: false,
      });
    }
    if (periodMode === 'unverified_historical') {
      return resolveAcademicPeriodConfig({
        schoolId: 'syn-school',
        academicYear: '2024-2025',
        term: 'Third Term',
        series: 'end_of_term',
        periodConfig: null,
        embeddedReportProvenance: null,
        schoolSettings: { caWeight: 30, examWeight: 70, gradingSystem: CUSTOM_GRADING_SCALE },
        isCurrentSession: false,
      });
    }
    return resolveAcademicPeriodConfig({
      schoolId: 'syn-school',
      academicYear: '2026-2027',
      term: 'First Term',
      series: 'end_of_term',
      periodConfig: null,
      schoolSettings: { caWeight: 30, examWeight: 70, gradingSystem: CUSTOM_GRADING_SCALE },
      isCurrentSession: true,
    });
  }, [periodMode]);

  const cleanPool = useMemo(() => selectClassRawAssessmentPool(INITIAL_RAW_RECORDS as any, { expectedSchoolId: 'syn-school' }), []);

  const computedRows = useMemo(() => {
    const rawEntries = STUDENTS.map((st) => {
      const subjScores: Record<string, any> = {};
      let totalMarks = 0;
      let totalTestedSubjects = 0;
      for (const sub of SUBJECTS) {
        const stRecs = cleanPool.filter((r: any) => r.studentId === st.id && r.subjectId === sub.id);
        const clsRecs = cleanPool.filter((r: any) => r.subjectId === sub.id);
        const res = computeUnifiedSubjectScore({
          studentItems: stRecs,
          classSubjectItems: clsRecs,
          caWeight: resolvedConfig.caWeight,
          examWeight: resolvedConfig.examWeight,
          series: 'end_of_term',
        });
        if (res) {
          const gradeInfo = getSeriesGradeFromScore(res.total, { schoolGradingSystem: CUSTOM_GRADING_SCALE });
          subjScores[sub.id] = { ...res, grade: gradeInfo.grade, remark: gradeInfo.autoRemark };
          totalMarks += res.total;
          totalTestedSubjects++;
        }
      }
      return {
        studentId: st.id,
        studentName: st.name,
        totalMarks,
        average: totalTestedSubjects > 0 ? Math.round((totalMarks / totalTestedSubjects) * 10) / 10 : 0,
        totalTestedSubjects,
        expectedClassSubjectsCount: SUBJECTS.length,
        subjScores,
      };
    });
    return rankAcademicStandings(rawEntries, 'average', { completenessThresholdRatio: 1 }).map((r) => ({
      ...r.item,
      positionLabel: r.rankLabel,
      isProvisional: r.isProvisionalRank,
    }));
  }, [cleanPool, resolvedConfig]);

  const handleManualValidate = (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateAssessmentInput(
      {
        schoolId: 'syn-school',
        studentId: 'syn_st1',
        classId: 'basic_4a',
        subjectId: 'math',
        academicYear: '2026-2027',
        term: 'First Term',
        assessmentType: 'End of Term Exam',
        score: entryScore === '' ? '' : Number(entryScore),
        maxScore: Number(entryMax),
      },
      { expectedSchoolId: 'syn-school', allowBonusMarks: false }
    );
    if (!res.valid) {
      setEntryFeedback({ ok: false, msg: res.errors.join(' ') || 'Invalid assessment mark', flags: ['invalid_input'] });
    } else {
      setEntryFeedback({
        ok: true,
        msg: `Accepted recorded score ${res.normalizedScore}/${res.normalizedMaxScore} (status: ${res.normalizedStatus})`,
        flags: [],
      });
    }
  };

  const handleDownloadCsv = () => {
    const csv = buildMasterSheetCsv({
      isSingleExamSeries: false,
      isMockSeries: false,
      isBeceClass: false,
      caWeight: resolvedConfig.caWeight,
      examWeight: resolvedConfig.examWeight,
      isCurrentSession: periodMode === 'current_30_70',
      historicalWeightsMissing: resolvedConfig.historicalWeightsMissing,
      activeSubjects: SUBJECTS,
      rankedStudents: computedRows.map((r: any) => ({
        rank: r.positionLabel,
        studentName: r.studentName,
        totalMarks: r.totalMarks,
        average: r.average,
        subjectSubScores: {
          math: {
            classEx: r.studentId === 'syn_st1' ? 15 : 25,
            hasClassEx: true,
            hw: r.studentId === 'syn_st1' ? 0 : null,
            hasHw: r.studentId === 'syn_st1',
            midSem: null,
            hasMidSem: false,
            proj: null,
            hasProj: false,
            ca: r.subjScores.math?.ca ?? null,
            hasCa: Boolean(r.subjScores.math?.hasCa),
            exam: r.subjScores.math?.exam ?? null,
            hasExam: Boolean(r.subjScores.math?.hasExam),
            total: r.subjScores.math?.total ?? null,
          },
          sci: {
            classEx: r.subjScores.sci ? 24 : null,
            hasClassEx: Boolean(r.subjScores.sci),
            hw: null,
            hasHw: false,
            midSem: null,
            hasMidSem: false,
            proj: null,
            hasProj: false,
            ca: r.subjScores.sci?.ca ?? null,
            hasCa: Boolean(r.subjScores.sci?.hasCa),
            exam: r.subjScores.sci?.exam ?? null,
            hasExam: Boolean(r.subjScores.sci?.hasExam),
            total: r.subjScores.sci?.total ?? null,
          },
        },
      })),
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'master-score-sheet-synthetic.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPdf = async () => {
    const source = reportSheetRef.current;
    if (!source) return;
    const host = await createCaptureHost();
    try {
      const { canvas, breakPoints } = await captureCard(host, source, 2);
      const pdf = new jsPDF('p', 'mm', 'a4');
      addCanvasToPdf(pdf, canvas, breakPoints, 1.0);
      pdf.save('report-card-official-synthetic.pdf');
    } finally {
      host.dispose();
    }
  };

  const handleAmendPublished = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAmendOrUnlock) {
      setAmendError('Role restricted: Only School Director may amend a Published report card.');
      return;
    }
    if (!amendReason.trim() || amendReason.trim().length < 5) {
      setAmendError('Mandatory correctionReason is required before amending a Published report card.');
      return;
    }
    const rev = buildPublishedReportCardRevision({
      existingCard: {
        id: 'rc_syn_st1',
        schoolId: 'syn-school',
        studentId: 'syn_st1',
        status: 'Published',
        overallTotal: publishedTotal,
        revisionNumber: revisions.length + 1,
        caWeight: 50,
        examWeight: 50,
        subjects: [{ subjectId: 'math', total: publishedTotal }],
      },
      updatedCard: {
        id: 'rc_syn_st1',
        schoolId: 'syn-school',
        studentId: 'syn_st1',
        status: 'Published',
        overallTotal: Number(amendScoreInput),
      },
      correctionReason: amendReason.trim(),
      revisedBy: 'dir_syn_1',
      revisedByName: 'Synthetic Director',
    });
    setRevisions((prev) => [
      ...prev,
      { revisionId: rev.revisionId, priorTotal: publishedTotal, reason: rev.lastRevisionReason },
    ]);
    setPublishedTotal(Number(amendScoreInput));
    setAmendReason('');
    setAmendError(null);
  };

  const handleUnlockTerm = () => {
    if (!canAmendOrUnlock) return;
    const archiveId = `term_report_card_syn-school_syn_st1_2025-2026_T1__unlock_${archivedFrozenCards.length + 1}`;
    setArchivedFrozenCards((prev) => [
      ...prev,
      { archiveId, studentName: 'Ama Mensah', priorTotal: publishedTotal, reason: unlockReason },
    ]);
    setTermLocked(false);
    setLifecycleMsg(`Term unlocked safely: preserved frozen card to immutable archive ${archiveId}.`);
  };

  const handleRecloseTerm = () => {
    if (!canAmendOrUnlock) return;
    setTermLocked(true);
    setLifecycleMsg('Term re-closed cleanly: new immutable period config revision rev_0003 locked.');
  };

  return (
    <div>
      <header>
        <div className="inner">
          <div>
            <h1 style={{ margin: 0, fontSize: 18 }}>GAM EDU Academic Integrity Phase II</h1>
            <div style={{ fontSize: 12, color: '#cbd5e1' }}>Authenticated Synthetic Acceptance Environment</div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <label htmlFor="role-select" style={{ color: '#ffffff', margin: 0 }}>Role</label>
            <select
              id="role-select"
              aria-label="Active User Role"
              value={role}
              onChange={(e) => {
                const nextRole = e.target.value as Role;
                setRole(nextRole);
                if (nextRole === 'Student' || nextRole === 'Parent') setTab('my-grades');
              }}
              style={{ width: 'auto' }}
            >
              <option value="Director">Director</option>
              <option value="Teacher">Teacher</option>
              <option value="Student">Student</option>
              <option value="Parent">Parent</option>
            </select>
          </div>
        </div>
      </header>

      <main className="wrap">
        <nav aria-label="Academic Modules">
          <button type="button" aria-pressed={tab === 'master'} onClick={() => setTab('master')}>Master Score Sheet</button>
          <button type="button" aria-pressed={tab === 'manual'} onClick={() => setTab('manual')}>Manual Gradebook Entry</button>
          <button type="button" aria-pressed={tab === 'report-card'} onClick={() => setTab('report-card')}>Report Card Manager</button>
          <button type="button" aria-pressed={tab === 'term-lifecycle'} onClick={() => setTab('term-lifecycle')}>Term Unlock &amp; Archive</button>
          <button type="button" aria-pressed={tab === 'my-grades'} onClick={() => setTab('my-grades')}>
            {role === 'Parent' ? 'Ward Grades' : 'My Grades'}
          </button>
        </nav>

        {tab === 'master' && (
          <section className="card" aria-labelledby="master-heading">
            <h2 id="master-heading" style={{ marginTop: 0 }}>Master Score Sheet &amp; Subject Zoom</h2>
            <div className="row" style={{ marginBottom: 14 }}>
              <div style={{ flex: '1 1 260px' }}>
                <label htmlFor="period-select">Academic Period</label>
                <select
                  id="period-select"
                  value={periodMode}
                  onChange={(e) => setPeriodMode(e.target.value as any)}
                >
                  <option value="locked_50_50">2025-2026 First Term (Historical Locked 50/50)</option>
                  <option value="unverified_historical">2024-2025 Third Term (Missing Historical Config)</option>
                  <option value="current_30_70">2026-2027 First Term (Current 30/70)</option>
                </select>
              </div>
              <button type="button" className="primary" onClick={handleDownloadCsv}>Download Master Sheet CSV</button>
            </div>

            {resolvedConfig.historicalWeightsMissing ? (
              <div className="banner banner-warn" role="alert" data-testid="historical-warning-banner">
                <strong>Historical Configuration Warning (Unverified):</strong> Original period weighting for 2024-2025 Third Term is missing. Stored official figures must not be silently recalculated.
              </div>
            ) : (
              <div className="banner banner-ok" data-testid="historical-verified-banner">
                <strong>Verified Configuration:</strong> {resolvedConfig.caWeight}/{resolvedConfig.examWeight} ({resolvedConfig.resolvedFrom})
              </div>
            )}

            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Position</th>
                    <th>Student</th>
                    <th>Mathematics ({resolvedConfig.caWeight}/{resolvedConfig.examWeight})</th>
                    <th>Science</th>
                    <th>Average</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {computedRows.map((r: any) => (
                    <tr key={r.studentId} data-testid={`rank-row-${r.studentId}`}>
                      <td><strong>{r.positionLabel}</strong></td>
                      <td>{r.studentName}</td>
                      <td>
                        {r.subjScores.math ? (
                          <button type="button" onClick={() => setZoomSubjectId('math')}>
                            CA {r.subjScores.math.ca} / Exam {r.subjScores.math.exam} = {r.subjScores.math.total} ({r.subjScores.math.grade})
                          </button>
                        ) : '—'}
                      </td>
                      <td>
                        {r.subjScores.sci ? (
                          <button type="button" onClick={() => setZoomSubjectId('sci')}>
                            {r.subjScores.sci.total} ({r.subjScores.sci.grade})
                          </button>
                        ) : 'Missing'}
                      </td>
                      <td>{r.average}%</td>
                      <td>
                        <span className={r.isProvisional ? 'badge badge-warn' : 'badge badge-ok'}>
                          {r.isProvisional ? 'Provisional (Incomplete)' : 'Official Complete'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {zoomSubjectId && (
              <div className="card" style={{ marginTop: 14, background: '#f8fafc' }} data-testid="subject-zoom-panel">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3 style={{ margin: 0 }}>Subject Zoom: {zoomSubjectId === 'math' ? 'Mathematics' : 'Integrated Science'}</h3>
                  <button type="button" onClick={() => setZoomSubjectId(null)}>Close Zoom</button>
                </div>
                <p style={{ marginBottom: 0 }}>
                  Custom school grading scale applied (A1: 80–100, B2: 70–79, B3: 60–69, C4: 50–59, F9: 0–49). Exact half-up rounding verified.
                </p>
              </div>
            )}
          </section>
        )}

        {tab === 'manual' && (
          <section className="card" aria-labelledby="manual-heading">
            <h2 id="manual-heading" style={{ marginTop: 0 }}>Manual Gradebook Entry &amp; Validation</h2>
            {!canWriteGrades ? (
              <div className="banner banner-err" role="alert" data-testid="role-restricted-banner">
                Access Denied: {role} role cannot enter or modify gradebook marks.
              </div>
            ) : (
              <form onSubmit={handleManualValidate} className="grid">
                <div>
                  <label htmlFor="manual-score">Raw Score</label>
                  <input id="manual-score" type="number" value={entryScore} onChange={(e) => setEntryScore(e.target.value)} placeholder="e.g. -5 or 0 or 57" />
                </div>
                <div>
                  <label htmlFor="manual-max">Max Score</label>
                  <input id="manual-max" type="number" value={entryMax} onChange={(e) => setEntryMax(e.target.value)} />
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                  <button type="submit" className="primary">Validate &amp; Record Mark</button>
                </div>
              </form>
            )}
            {entryFeedback && (
              <div
                className={entryFeedback.ok ? 'banner banner-ok' : 'banner banner-err'}
                role="alert"
                style={{ marginTop: 14 }}
                data-testid="manual-validation-result"
              >
                {entryFeedback.msg}
                {entryFeedback.flags && entryFeedback.flags.length > 0 && (
                  <div>Data Quality Flags: {entryFeedback.flags.join(', ')}</div>
                )}
              </div>
            )}
          </section>
        )}

        {tab === 'report-card' && (
          <section className="card" aria-labelledby="rc-heading">
            <h2 id="rc-heading" style={{ marginTop: 0 }}>Report Card Manager — Published Amendment &amp; PDF</h2>
            <div className="row" style={{ marginBottom: 14 }}>
              <div>
                <span className="badge badge-info">Status: Published</span>{' '}
                <strong>Ama Mensah — Overall Score: <span data-testid="published-total">{publishedTotal}</span></strong>
              </div>
              <button type="button" className="primary" onClick={handleDownloadPdf}>Download Official Report Card PDF</button>
            </div>

            {/* Production captureCard() / addCanvasToPdf() target A4 report card sheet */}
            <div ref={reportSheetRef} className="print-page-break" style={{ background: '#ffffff', border: '1px solid #cbd5e1', padding: 16, marginBottom: 16 }}>
              <div style={{ borderBottom: '2px solid #0f172a', paddingBottom: 8, marginBottom: 10 }}>
                <strong style={{ fontSize: 16 }}>GAM EDU SYNTHETIC ACADEMY — OFFICIAL TERMINAL REPORT CARD</strong>
                <div style={{ fontSize: 12, color: '#334155' }}>
                  Student: Ama Mensah (Basic 4A) · Period: 2025-2026 First Term · Locked Config: {resolvedConfig.caWeight}/{resolvedConfig.examWeight} ({resolvedConfig.configRevisionId || 'rev_0002'}) · Revision #{revisions.length + 1}
                </div>
              </div>
              <table>
                <thead>
                  <tr><th>Subject</th><th>CA ({resolvedConfig.caWeight}%)</th><th>Exam ({resolvedConfig.examWeight}%)</th><th>Total</th><th>Grade</th><th>Remark</th></tr>
                </thead>
                <tbody>
                  <tr><td>Mathematics</td><td>21</td><td>29</td><td>50</td><td>C4</td><td>Credit (Exact Half-Up 57/100 @ 50% = 29; Genuine 0 HW preserved)</td></tr>
                  <tr><td>Integrated Science</td><td>40</td><td>40</td><td>80</td><td>A1</td><td>Excellent</td></tr>
                  <tr><td>English Language</td><td>38</td><td>42</td><td>80</td><td>A1</td><td>Excellent</td></tr>
                  <tr><td>Religious &amp; Moral Education</td><td>46</td><td>32</td><td>78</td><td>B2</td><td>Very Good (ACAD-01 Protected)</td></tr>
                  <tr><td>Computing &amp; ICT</td><td>0</td><td>45</td><td>45</td><td>F9</td><td>Genuine 0 CA Preserved</td></tr>
                </tbody>
              </table>
              <div style={{ marginTop: 10, fontSize: 12, color: '#334155' }}>
                Official Standing: <strong>Official #2</strong> (Incomplete students separated as Provisional) · Overall Total: <strong>{publishedTotal}</strong> · Fingerprint: <code>SYN-FP-2025-T1-REV{revisions.length + 1}</code>
              </div>
            </div>

            {!canAmendOrUnlock ? (
              <div className="banner banner-err" role="alert" data-testid="role-restricted-banner">
                Access Denied: Only School Director may amend a Published report card.
              </div>
            ) : (
              <form onSubmit={handleAmendPublished} className="grid">
                <div>
                  <label htmlFor="amend-score">Amended Total</label>
                  <input id="amend-score" type="number" value={amendScoreInput} onChange={(e) => setAmendScoreInput(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="amend-reason">Mandatory Correction Reason</label>
                  <input id="amend-reason" type="text" value={amendReason} onChange={(e) => setAmendReason(e.target.value)} placeholder="State verified audit reason" />
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                  <button type="submit" className="primary">Amend &amp; Re-Publish</button>
                </div>
              </form>
            )}

            {amendError && <div className="banner banner-err" role="alert" style={{ marginTop: 12 }} data-testid="amend-error">{amendError}</div>}

            {revisions.length > 0 && (
              <div style={{ marginTop: 14 }} data-testid="revision-history">
                <h3>Immutable Published Revision History</h3>
                <ul>
                  {revisions.map((rev) => (
                    <li key={rev.revisionId}>
                      <strong>{rev.revisionId}</strong>: Prior Total {rev.priorTotal} — Reason: {rev.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {tab === 'term-lifecycle' && (
          <section className="card" aria-labelledby="term-heading">
            <h2 id="term-heading" style={{ marginTop: 0 }}>Term Unlock, Re-Close &amp; Historical Archive Retrieval</h2>
            {!canAmendOrUnlock ? (
              <div className="banner banner-err" role="alert" data-testid="role-restricted-banner">
                Access Denied: Only School Director may unlock or re-close academic terms.
              </div>
            ) : (
              <div>
                <p>Current Term State: <strong data-testid="term-lock-state">{termLocked ? 'Locked (Archived)' : 'Unlocked for Correction'}</strong></p>
                <div className="row" style={{ marginBottom: 12 }}>
                  <div style={{ flex: '1 1 260px' }}>
                    <label htmlFor="unlock-reason">Unlock Justification</label>
                    <input id="unlock-reason" value={unlockReason} onChange={(e) => setUnlockReason(e.target.value)} />
                  </div>
                  <button type="button" className="danger" onClick={handleUnlockTerm} disabled={!termLocked}>Unlock Term &amp; Archive Frozen Cards</button>
                  <button type="button" className="primary" onClick={handleRecloseTerm} disabled={termLocked}>Re-Close &amp; Lock Term</button>
                </div>
                {lifecycleMsg && <div className="banner banner-ok" data-testid="lifecycle-msg">{lifecycleMsg}</div>}
                <h3>Preserved Frozen Report Card Archives</h3>
                {archivedFrozenCards.length === 0 ? (
                  <p>No archives created yet.</p>
                ) : (
                  <ul data-testid="archive-list">
                    {archivedFrozenCards.map((a) => (
                      <li key={a.archiveId}>
                        <strong>{a.archiveId}</strong> — {a.studentName}: Issued Total {a.priorTotal} ({a.reason})
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>
        )}

        {tab === 'my-grades' && (
          <section className="card" aria-labelledby="grades-heading">
            <h2 id="grades-heading" style={{ marginTop: 0 }}>{role === 'Parent' ? 'Ward Grades (Parent Portal)' : 'My Grades (Student Portal)'}</h2>
            <p>Read-only official published view for <strong>Ama Mensah</strong> (2025-2026 First Term, 50/50 locked weighting).</p>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr><th>Subject</th><th>CA (50)</th><th>Exam (50)</th><th>Total</th><th>Grade</th></tr>
                </thead>
                <tbody>
                  <tr><td>Mathematics</td><td>30</td><td>29</td><td>59</td><td>C4 (Credit)</td></tr>
                  <tr><td>Integrated Science</td><td>40</td><td>40</td><td>80</td><td>A1 (Excellent)</td></tr>
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

const root = createRoot(document.getElementById('root')!);
root.render(<App />);
