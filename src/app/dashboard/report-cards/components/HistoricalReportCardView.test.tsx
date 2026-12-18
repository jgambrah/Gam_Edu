// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, beforeEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { HistoricalReportCardView } from './HistoricalReportCardView';

describe('HistoricalReportCardView (QG-02)', () => {
  beforeEach(() => {
    cleanup();
  });

  it('renders a superseded published amendment revision as a formatted historical report (never raw JSON <pre>)', () => {
    const { container } = render(
      <HistoricalReportCardView
        kind="amendment"
        record={{
          revisionNumber: 2,
          revisionId: 'rev-002',
          previousAcademicYear: '2025-2026',
          previousTerm: 'First Term',
          previousReportSeries: 'end_of_term',
          previousOverallAverage: 74.5,
          previousOverallTotal: 149,
          previousTotalSubjects: 2,
          previousClassPosition: 3,
          previousCaWeight: 30,
          previousExamWeight: 70,
          previousGradingSystemHash: 'hash-abc123',
          previousRows: [
            { subjectId: 'math', subjectName: 'Mathematics', ca: 24, exam: 60, total: 84, grade: 'A', remark: 'Excellent' },
            { subjectId: 'eng', subjectName: 'English', ca: 0, exam: 65, total: 65, grade: 'C', remark: 'Good' },
          ],
          previousClassTeacherComment: 'Consistent effort.',
          previousHeadmasterComment: 'Well done.',
          previousHeadmasterName: 'Mr. Kofi Mensah',
          previousDigitalFingerprint: 'AUTH-112233',
          correctionReason: 'Fixed typo in remark',
          revisedByName: 'Director One',
          revisedAt: '2026-12-10T10:00:00Z',
          configRevisionId: 'cfg-v1',
        }}
      />
    );

    expect(container.querySelector('pre')).toBeNull();
    const view = screen.getByTestId('historical-report-view');
    expect(view.getAttribute('data-render-mode')).toBe('amendment-revision-transcript');
    expect(view.textContent).toContain('SUPERSEDED REVISION #2');
    expect(view.textContent).toContain('Mathematics');
    expect(view.textContent).toContain('84');
    // Genuine zero score must be preserved as '0', not '—'
    expect(view.textContent).toContain('English');
    expect(view.textContent).toContain('0');
    expect(view.textContent).toContain('Fixed typo in remark');
    expect(view.textContent).toContain('hash-abc123');
    // Honest provenance notice for fields not stored in revision snapshot
    expect(screen.getByTestId('historical-snapshot-completeness-notice')).toBeTruthy();
  });

  it('renders a complete preserved frozen archive using ReportCardTemplate strictly from archived fields', () => {
    const { container } = render(
      <HistoricalReportCardView
        kind="archive"
        record={{
          id: 'arch-1',
          termId: '2025-2026_First_Term',
          archivedReason: 'Post-closure correction',
          schoolName: 'Archived Heritage Academy',
          academicYear: '2025-2026',
          term: 'First Term',
          className: 'JHS 2A',
          student: { firstName: 'Ama', lastName: 'Mensah' },
          caWeight: 40,
          examWeight: 60,
          overallAverage: 88,
          classPosition: 1,
          gradingSystem: [
            { grade: 'A1', minScore: 80, maxScore: 100, remark: 'Excellent' },
            { grade: 'B2', minScore: 70, maxScore: 79, remark: 'Very Good' },
          ],
          rows: [
            { subjectId: 'math', subjectName: 'Mathematics', ca: 34, exam: 54, total: 88, grade: 'A1', autoRemark: 'Excellent' },
          ],
          classTeacherComment: 'Archived teacher comment.',
          headmasterComment: 'Archived head comment.',
          digitalFingerprint: 'AUTH-ARCHIVED',
        }}
      />
    );

    expect(container.querySelector('pre')).toBeNull();
    const view = screen.getByTestId('historical-report-view');
    expect(view.getAttribute('data-render-mode')).toBe('archive-template');
    expect(view.textContent).toContain('Archived Heritage Academy');
    expect(view.textContent).toContain('Archived teacher comment.');
    expect(view.textContent).toContain('AUTH-ARCHIVED');
  });

  it('handles incomplete legacy archives honestly without fabricating missing fields', () => {
    const { container } = render(
      <HistoricalReportCardView
        kind="archive"
        record={{
          id: 'legacy-1',
          termId: '2024-2025_Third_Term',
          archivedReason: 'Legacy rollover',
          overallAverage: 62,
          rows: [],
        }}
      />
    );

    expect(container.querySelector('pre')).toBeNull();
    const view = screen.getByTestId('historical-report-view');
    expect(view.getAttribute('data-render-mode')).toBe('legacy-archive-transcript');
    expect(view.textContent).toContain('No subject rows were preserved in this legacy snapshot.');
    expect(screen.getByTestId('historical-snapshot-completeness-notice')).toBeTruthy();
  });
});
