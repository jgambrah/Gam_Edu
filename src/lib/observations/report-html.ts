/**
 * Printable (A4 / "Save as PDF") report documents for Classroom Observations and Staff Appraisals.
 *
 * Audit OBS-AUD-01: these documents are written into a same-origin popup window, so any unescaped value would run as
 * script in the application origin with the signed-in user's session. Teacher-controlled text (a lesson-plan topic
 * that becomes the observation topic, reflections, action items) reaches a Director's browser here, so EVERY
 * interpolated value goes through escapeHtml. Kept as pure functions so they can be unit-tested and rendered to PDF.
 */
import type { ClassroomObservation } from './types';

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const e = escapeHtml;

const ACK_LABELS: Record<string, string> = {
  acknowledged_with_comments: 'Acknowledged with comments',
  acknowledged_without_comments: 'Acknowledged (receipt confirmed)',
};

const fmtDate = (iso: unknown) => {
  if (typeof iso !== 'string' || !iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
};

export function buildObservationReportHtml(obs: ClassroomObservation, schoolName: string): string {
  const isDraft = obs.status === 'draft' || obs.status === 'scheduled';
  const rows = (obs.rubricSnapshot?.domains || [])
    .map((d) => {
      const r = (obs.domainRatings || []).find((x) => x.domainId === d.id);
      const val =
        r?.rating === 'not_applicable'
          ? `N/A (${e(r.exclusionReason || '')})`
          : r?.rating === 'not_observed'
            ? 'Not Observed'
            : typeof r?.rating === 'number'
              ? `${e(r.rating)} / 5`
              : 'Unanswered';
      return `<tr><td><strong>${e(d.name)}</strong> (${e(d.weight)}%)</td><td>${val}</td><td>${e(r?.evidence || '—')}</td></tr>`;
    })
    .join('');
  const actionRows = (obs.actionItems || [])
    .map(
      (a) =>
        `<tr><td>${e(a.area)}</td><td>${e(a.action)}</td><td>${e(a.supportRequired)}</td><td>${e(a.targetDate)}</td><td>${e(a.status)}</td><td>${e(a.completionEvidence || '')}</td></tr>`
    )
    .join('');
  const amendments = (obs.amendments || [])
    .map((a) => `<li><strong>v${e(a.version)}</strong> (${e(fmtDate(a.amendedAt))}, ${e(a.amendedByName)}): ${e(a.reason)} — ${e(a.summary)}</li>`)
    .join('');
  const score =
    obs.scoring?.weightedScoreDisplay !== null && obs.scoring?.weightedScoreDisplay !== undefined
      ? `${e(obs.scoring.weightedScoreDisplay)}%`
      : 'Insufficient Coverage';
  const ack = obs.acknowledged
    ? `${e(ACK_LABELS[obs.acknowledgementStatus || ''] || obs.acknowledgementStatus || 'Acknowledged')}${obs.acknowledgedAt ? ` (${e(fmtDate(obs.acknowledgedAt))}, record v${e(obs.acknowledgedVersion ?? '')})` : ''}`
    : 'Pending';

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Classroom Observation Report</title>
      <style>
        @page { size: A4 portrait; margin: 16mm; }
        body { font-family: 'Segoe UI', Arial, sans-serif; color: #1e293b; font-size: 11px; line-height: 1.4; }
        .wm { position: fixed; top: 40%; left: 18%; font-size: 72px; color: rgba(220,38,38,0.12); transform: rotate(-28deg); font-weight: 900; pointer-events: none; }
        .hdr { border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center; }
        .hdr h1 { margin: 0; font-size: 16px; }
        .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 14px; margin-bottom: 12px; background: #f8fafc; padding: 10px; border: 1px solid #cbd5e1; border-radius: 6px; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 10px; page-break-inside: auto; }
        tr { page-break-inside: avoid; }
        th, td { border: 1px solid #cbd5e1; padding: 6px 7px; text-align: left; vertical-align: top; }
        th { background: #1e293b; color: #fff; }
        .box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; margin-bottom: 8px; page-break-inside: avoid; }
        .foot { border-top: 1px solid #cbd5e1; padding-top: 6px; margin-top: 14px; font-size: 9.5px; color: #64748b; }
      </style></head><body>
      ${isDraft ? '<div class="wm">DRAFT — UNRELEASED</div>' : ''}
      <div class="hdr">
        <div><h1>${e(String(schoolName || 'School').toUpperCase())} — CLASSROOM OBSERVATION REPORT</h1><div>${e(String(obs.observationType || '').toUpperCase())} (${e(obs.schedulingMode)}) · Rubric: ${e(obs.rubricVersion)} · Record v${e(obs.version)}</div></div>
        <div><strong>${score}</strong><br/>Coverage: ${e(obs.scoring?.assessedCoveragePercent ?? 0)}%</div>
      </div>
      <div class="meta">
        <div><strong>Teacher:</strong> ${e(obs.teacherName)}</div>
        <div><strong>Observer:</strong> ${e(obs.observerName)}</div>
        <div><strong>Class &amp; Subject:</strong> ${e(obs.className)}${obs.subjectName ? ` · ${e(obs.subjectName)}` : ''}</div>
        <div><strong>Date &amp; Duration:</strong> ${e(obs.observationDate)} (${e(obs.durationMinutes)} mins)</div>
        <div><strong>Lesson Topic:</strong> ${e(obs.lessonTopic)}</div>
        <div><strong>Lesson Plan Status:</strong> ${e(String(obs.lessonPlanAvailability || '').replace('_', ' '))}${obs.lessonPlanSnapshot ? ` (plan v${e(obs.lessonPlanSnapshot.planVersion)})` : ''}</div>
        <div><strong>Academic Period:</strong> ${e(obs.term || '—')} ${e(obs.academicYear || '')}</div>
        <div><strong>Status:</strong> ${e(obs.status)}</div>
      </div>
      <table><thead><tr><th style="width:28%">Domain &amp; Weight</th><th style="width:18%">Rating</th><th>Observed Classroom Evidence</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="box"><strong>Strengths:</strong> ${e(obs.strengths || '—')}</div>
      <div class="box"><strong>Areas for Improvement:</strong> ${e(obs.improvementAreas || '—')}</div>
      <div class="box"><strong>Recommendations &amp; Support:</strong> ${e(obs.recommendations || '—')} ${obs.supportRequired ? `(${e(obs.supportRequired)})` : ''}</div>
      ${actionRows ? `<table><thead><tr><th>Area</th><th>Action</th><th>Support</th><th>Target Date</th><th>Status</th><th>Progress Evidence</th></tr></thead><tbody>${actionRows}</tbody></table>` : ''}
      <div class="box"><strong>Teacher Acknowledgement &amp; Response:</strong> ${ack}
        ${obs.teacherComments ? `<br/><em>Comments:</em> ${e(obs.teacherComments)}` : ''}
        ${obs.teacherReflection ? `<br/><em>Reflection:</em> ${e(obs.teacherReflection)}` : ''}
        ${obs.teacherSupportRequest ? `<br/><em>Support requested:</em> ${e(obs.teacherSupportRequest)}` : ''}
        ${obs.materialAmendmentSinceAck ? '<br/><strong>A material amendment was logged after this acknowledgement.</strong>' : ''}
      </div>
      ${amendments ? `<div class="box"><strong>Audit-Logged Amendments:</strong><ul>${amendments}</ul></div>` : ''}
      <div class="foot">CONFIDENTIAL ACADEMIC SUPERVISION RECORD — Restricted to authorised school leadership and the observed teacher. Acknowledgement confirms receipt and review, not necessarily agreement with every finding.</div>
    </body></html>`;
}

export interface AppraisalReportInput {
  rating: unknown;
  appraisalVersion?: number;
  reviewerName?: string;
  metrics?: { teaching?: number; punctuality?: number; engagement?: number; professionalism?: number };
  strengths?: string;
  improvementAreas?: string;
  goals?: string;
  acknowledged?: boolean;
  acknowledgementStatus?: string;
  acknowledgedAtIso?: string;
  staffComments?: string;
}

export function buildAppraisalReportHtml(
  review: AppraisalReportInput,
  opts: { staffFullName: string; reviewDateLabel: string; schoolName?: string }
): string {
  const m = review.metrics || {};
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Staff Appraisal Report</title>
        <style>
          @page { size: A4 portrait; margin: 18mm; }
          body { font-family: 'Segoe UI', Arial, sans-serif; color: #1e293b; font-size: 12px; line-height: 1.5; }
          .hdr { border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 14px; }
          .hdr h1 { margin: 0; font-size: 18px; }
          .hdr .school { font-size: 13px; font-weight: 700; color: #334155; }
          .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 14px; font-size: 11px; }
          .box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; margin-bottom: 10px; page-break-inside: avoid; }
          .box h3 { margin: 0 0 6px 0; font-size: 12px; text-transform: uppercase; color: #475569; }
          .foot { margin-top: 20px; border-top: 1px solid #cbd5e1; padding-top: 8px; font-size: 10px; color: #64748b; }
        </style></head><body>
        <div class="hdr">${opts.schoolName ? `<div class="school">${e(opts.schoolName)}</div>` : ''}<h1>CONFIDENTIAL — STAFF PERFORMANCE APPRAISAL REPORT</h1></div>
        <div class="meta">
          <div><strong>Staff Member:</strong> ${e(opts.staffFullName)}</div>
          <div><strong>Review Date:</strong> ${e(opts.reviewDateLabel)}</div>
          <div><strong>Reviewer:</strong> ${e(review.reviewerName || 'School Administration')}</div>
          <div><strong>Overall Rating:</strong> ${e(review.rating)} / 5 (v${e(review.appraisalVersion || 1)})</div>
        </div>
        <div class="box"><h3>Core Metrics</h3>
          Teaching Quality: ${e(m.teaching ?? 'N/A')}/5 &nbsp;|&nbsp;
          Punctuality: ${e(m.punctuality ?? 'N/A')}/5 &nbsp;|&nbsp;
          Engagement: ${e(m.engagement ?? 'N/A')}/5 &nbsp;|&nbsp;
          Professionalism: ${e(m.professionalism ?? 'N/A')}/5
        </div>
        <div class="box"><h3>Strengths</h3><p>${e(review.strengths || '—')}</p></div>
        <div class="box"><h3>Areas for Improvement</h3><p>${e(review.improvementAreas || '—')}</p></div>
        <div class="box"><h3>Development Goals</h3><p>${e(review.goals || '—')}</p></div>
        <div class="box"><h3>Staff Acknowledgement &amp; Response</h3>
          <p><strong>Status:</strong> ${review.acknowledged ? (review.acknowledgementStatus === 'acknowledged_with_comments' ? 'Acknowledged with comments' : 'Acknowledged (receipt confirmed)') : 'Pending staff acknowledgement'}</p>
          ${review.acknowledgedAtIso ? `<p><strong>Acknowledged At:</strong> ${e(fmtDate(review.acknowledgedAtIso))}</p>` : ''}
          ${review.staffComments ? `<p><strong>Staff Comments:</strong> ${e(review.staffComments)}</p>` : ''}
        </div>
        <div class="foot">CONFIDENTIAL PERSONNEL RECORD — For authorised school management and the appraised staff member only. Acknowledgement confirms receipt and review, not necessarily agreement with every finding.</div>
      </body></html>`;
}
