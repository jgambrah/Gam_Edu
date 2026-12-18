'use client';

import React from 'react';
import { Badge } from '@/components/ui/badge';
import { AlertTriangle, Archive, FileCheck2, History, ShieldCheck } from 'lucide-react';
import ReportCardTemplate from './ReportCardTemplate';

export interface HistoricalReportCardViewProps {
  kind: 'amendment' | 'archive';
  record: Record<string, any>;
}

function formatScoreCell(val: unknown): string {
  if (val === null || val === undefined || val === '') return '—';
  return String(val);
}

function isCompleteArchivedTemplateSnapshot(record: Record<string, any>): boolean {
  return Boolean(
    Array.isArray(record.rows) &&
      record.rows.length > 0 &&
      typeof record.schoolName === 'string' &&
      record.schoolName.trim().length > 0 &&
      record.student &&
      typeof record.student === 'object' &&
      Array.isArray(record.gradingSystem) &&
      record.gradingSystem.length > 0 &&
      typeof record.caWeight === 'number' &&
      typeof record.examWeight === 'number'
  );
}

/**
 * Renders a preserved historical report card strictly from immutable archived
 * or revision snapshot values — never substituting live marks, live signatures,
 * or current school settings without verified historical provenance.
 */
export function HistoricalReportCardView({
  kind,
  record,
}: HistoricalReportCardViewProps) {
  const isArchive = kind === 'archive';
  const useFullTemplate = isArchive && isCompleteArchivedTemplateSnapshot(record);

  if (useFullTemplate) {
    return (
      <div className="space-y-3" data-testid="historical-report-view" data-render-mode="archive-template">
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <div className="flex items-center gap-1.5 font-semibold">
            <Archive className="h-3.5 w-3.5 text-amber-700 shrink-0" />
            <span>Preserved Frozen Archive ({record.termId || record.term || record.id})</span>
          </div>
          <span className="font-mono text-[11px] text-amber-900">
            Config {record.caWeight}/{record.examWeight} · {record.configRevisionId || 'legacy'} · Reason: {record.archivedReason || '—'}
          </span>
        </div>
        <div className="bg-white rounded-lg border shadow-sm overflow-x-auto">
          <ReportCardTemplate
            data={{
              ...record,
              digitalFingerprint: record.digitalFingerprint || 'Not recorded in archived snapshot',
            }}
            classTeacherComment={
              record.classTeacherComment || 'Not recorded in archived snapshot.'
            }
            headmasterComment={
              record.headmasterComment || 'Not recorded in archived snapshot.'
            }
            classTeacherName={record.classTeacherName}
            headmasterName={record.headmasterName}
            caWeight={record.caWeight}
            examWeight={record.examWeight}
          />
        </div>
      </div>
    );
  }

  // Amendment revision snapshot OR incomplete legacy archive:
  // Render a clean, printable historical transcript strictly from fields present in the snapshot.
  const rows: any[] = isArchive
    ? Array.isArray(record.rows)
      ? record.rows
      : []
    : Array.isArray(record.previousRows)
      ? record.previousRows
      : [];

  const academicYear = isArchive
    ? record.academicYear ?? null
    : record.previousAcademicYear ?? null;
  const term = isArchive ? record.term ?? null : record.previousTerm ?? null;
  const reportSeries = isArchive
    ? record.reportSeries ?? null
    : record.previousReportSeries ?? null;
  const overallAverage = isArchive
    ? record.overallAverage ?? null
    : record.previousOverallAverage ?? null;
  const overallTotal = isArchive
    ? record.overallTotal ?? null
    : record.previousOverallTotal ?? null;
  const totalSubjects = isArchive
    ? record.totalSubjects ?? rows.length
    : record.previousTotalSubjects ?? rows.length;
  const classPosition = isArchive
    ? record.classPosition ?? null
    : record.previousClassPosition ?? null;
  const caWeight = isArchive
    ? record.caWeight ?? null
    : record.previousCaWeight ?? null;
  const examWeight = isArchive
    ? record.examWeight ?? null
    : record.previousExamWeight ?? null;
  const classTeacherComment = isArchive
    ? record.classTeacherComment ?? null
    : record.previousClassTeacherComment ?? null;
  const headmasterComment = isArchive
    ? record.headmasterComment ?? null
    : record.previousHeadmasterComment ?? null;
  const headmasterName = isArchive
    ? record.headmasterName ?? null
    : record.previousHeadmasterName ?? null;
  const headmasterSignatureUrl = isArchive
    ? record.headmasterSignatureUrl ?? null
    : record.previousHeadmasterSignatureUrl ?? null;
  const fingerprint = isArchive
    ? record.digitalFingerprint ?? null
    : record.previousDigitalFingerprint ?? null;
  const gradingSystemHash = isArchive
    ? record.gradingSystemHash ?? null
    : record.previousGradingSystemHash ?? null;

  const missingLegacyFields: string[] = [];
  if (!record.schoolName) missingLegacyFields.push('school branding');
  if (!record.student) missingLegacyFields.push('student header');
  if (!Array.isArray(record.gradingSystem) || record.gradingSystem.length === 0) {
    missingLegacyFields.push('full grading scale table');
  }
  if (record.studentPresentDays === undefined && record.totalClassDays === undefined) {
    missingLegacyFields.push('attendance summary');
  }

  return (
    <div
      className="report-card-sheet bg-white text-slate-900 rounded-xl border border-slate-200 shadow-sm p-6 space-y-5 text-xs"
      data-testid="historical-report-view"
      data-render-mode={isArchive ? 'legacy-archive-transcript' : 'amendment-revision-transcript'}
    >
      {/* Header & Provenance Banner */}
      <div className="border-b-2 border-slate-800 pb-3 flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge className={isArchive ? 'bg-amber-700 text-white' : 'bg-indigo-700 text-white'}>
              {isArchive ? (
                <><Archive className="h-3 w-3 mr-1" /> PRESERVED FROZEN ARCHIVE</>
              ) : (
                <><History className="h-3 w-3 mr-1" /> SUPERSEDED REVISION #{record.revisionNumber ?? record.id}</>
              )}
            </Badge>
            {reportSeries && (
              <Badge variant="outline" className="text-[10px] uppercase">
                {String(reportSeries).replace(/_/g, ' ')}
              </Badge>
            )}
          </div>
          <h3 className="text-base font-black tracking-tight text-slate-900">
            {record.schoolName || 'Preserved Historical Academic Record'}
          </h3>
          <p className="text-[11px] text-slate-600">
            Academic Year: <strong>{academicYear || 'Not recorded'}</strong> · Term:{' '}
            <strong>{term || 'Not recorded'}</strong>
            {record.className ? (
              <> · Class: <strong>{record.className}</strong></>
            ) : null}
          </p>
          {record.student && (
            <p className="text-[11px] text-slate-700">
              Student:{' '}
              <strong>
                {[record.student.firstName, record.student.lastName].filter(Boolean).join(' ') ||
                  record.student.name ||
                  'Not recorded'}
              </strong>
            </p>
          )}
        </div>

        <div className="text-right text-[11px] text-slate-600 space-y-0.5 font-mono">
          <div>
            Weights:{' '}
            <strong>
              {caWeight !== null && examWeight !== null
                ? `${caWeight}% CA / ${examWeight}% Exam`
                : 'Not preserved'}
            </strong>
          </div>
          <div>Config Revision: {record.configRevisionId || 'Not recorded'}</div>
          <div>
            Fingerprint: <strong>{fingerprint || 'Not recorded'}</strong>
          </div>
          {gradingSystemHash && <div>Grading Hash: {gradingSystemHash}</div>}
        </div>
      </div>

      {/* Audit / Provenance Reason */}
      <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 space-y-1 text-[11px] text-amber-950">
        <div className="font-bold flex items-center gap-1.5">
          <FileCheck2 className="h-3.5 w-3.5 text-amber-700 shrink-0" />
          <span>{isArchive ? 'Archive Preservation Metadata' : 'Amendment Audit Record'}</span>
        </div>
        {isArchive ? (
          <div>
            Unlock / Archive Reason: <strong>{record.archivedReason || 'Not recorded'}</strong> ·
            Archived By: <strong>{record.archivedBy || 'Not recorded'}</strong>
          </div>
        ) : (
          <div>
            Correction Reason: <strong>{record.correctionReason || 'Not recorded'}</strong> ·
            Revised By: <strong>{record.revisedByName || record.revisedBy || 'Not recorded'}</strong>
            {record.revisedAt ? ` (${record.revisedAt})` : ''}
          </div>
        )}
      </div>

      {/* Honest Legacy / Partial Snapshot Notice */}
      {missingLegacyFields.length > 0 && (
        <div
          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 flex items-start gap-2"
          data-testid="historical-snapshot-completeness-notice"
        >
          <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
          <span>
            <strong>Immutable Snapshot Provenance:</strong> This preserved record displays only
            archived values stored at the time of capture. Fields not stored in this snapshot (
            {missingLegacyFields.join(', ')}) are intentionally omitted rather than substituted from
            current live school settings.
          </span>
        </div>
      )}

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-lg border p-2.5 bg-slate-50/70">
          <div className="text-[10px] uppercase font-bold text-slate-500">Overall Average</div>
          <div className="text-sm font-black text-slate-900">
            {overallAverage !== null ? `${overallAverage}%` : '—'}
          </div>
        </div>
        <div className="rounded-lg border p-2.5 bg-slate-50/70">
          <div className="text-[10px] uppercase font-bold text-slate-500">Overall Total</div>
          <div className="text-sm font-black text-slate-900">{formatScoreCell(overallTotal)}</div>
        </div>
        <div className="rounded-lg border p-2.5 bg-slate-50/70">
          <div className="text-[10px] uppercase font-bold text-slate-500">Class Position</div>
          <div className="text-sm font-black text-slate-900">{formatScoreCell(classPosition)}</div>
        </div>
        <div className="rounded-lg border p-2.5 bg-slate-50/70">
          <div className="text-[10px] uppercase font-bold text-slate-500">Subjects Recorded</div>
          <div className="text-sm font-black text-slate-900">{formatScoreCell(totalSubjects)}</div>
        </div>
      </div>

      {/* Preserved Subject Scores Table */}
      <div className="space-y-1.5">
        <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
          Preserved Subject Scores
        </h4>
        {rows.length === 0 ? (
          <p className="text-xs text-slate-500 italic border rounded-lg p-3">
            No subject rows were preserved in this legacy snapshot.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-200 text-[11px] uppercase text-slate-700">
                  <th className="p-2 font-bold">Subject</th>
                  <th className="p-2 font-bold text-right">
                    CA {caWeight !== null ? `(${caWeight}%)` : ''}
                  </th>
                  <th className="p-2 font-bold text-right">
                    Exam {examWeight !== null ? `(${examWeight}%)` : ''}
                  </th>
                  <th className="p-2 font-bold text-right">Total</th>
                  <th className="p-2 font-bold text-center">Grade</th>
                  <th className="p-2 font-bold">Remark</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row: any, idx: number) => (
                  <tr key={row.subjectId || row.subjectName || idx} className="border-b last:border-b-0">
                    <td className="p-2 font-semibold text-slate-900">
                      {row.subjectName || row.subjectId || `Subject ${idx + 1}`}
                    </td>
                    <td className="p-2 text-right font-mono">{formatScoreCell(row.ca)}</td>
                    <td className="p-2 text-right font-mono">{formatScoreCell(row.exam)}</td>
                    <td className="p-2 text-right font-mono font-bold">
                      {formatScoreCell(row.total)}
                    </td>
                    <td className="p-2 text-center font-bold">{formatScoreCell(row.grade)}</td>
                    <td className="p-2 text-slate-600">
                      {formatScoreCell(row.autoRemark ?? row.remark)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Preserved Remarks & Authorisation */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <div className="rounded-lg border p-3 space-y-1">
          <div className="text-[10px] font-bold uppercase text-slate-500">
            Class Teacher’s Remark
          </div>
          <p className="text-xs text-slate-800">
            {classTeacherComment || 'Not recorded in snapshot.'}
          </p>
          {record.classTeacherName && (
            <div className="text-[11px] text-slate-500 pt-1">— {record.classTeacherName}</div>
          )}
        </div>

        <div className="rounded-lg border p-3 space-y-1">
          <div className="text-[10px] font-bold uppercase text-slate-500">
            Head of School’s Remark &amp; Authorisation
          </div>
          <p className="text-xs text-slate-800">
            {headmasterComment || 'Not recorded in snapshot.'}
          </p>
          <div className="pt-2 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-700">
              {headmasterName || 'Head of School (not recorded)'}
            </span>
            {headmasterSignatureUrl ? (
              <img
                src={headmasterSignatureUrl}
                alt="Preserved Head of School Signature"
                className="h-8 max-w-[120px] object-contain"
              />
            ) : (
              <span className="text-[10px] text-slate-400 italic">
                No signature image stored in snapshot
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="pt-2 border-t flex items-center justify-between text-[10px] text-slate-500">
        <span className="inline-flex items-center gap-1">
          <ShieldCheck className="h-3 w-3 text-emerald-600" />
          Read-Only Preserved Snapshot — Immutable Historical Record
        </span>
        <span>Snapshot ID: {record.revisionId || record.id || '—'}</span>
      </div>
    </div>
  );
}
