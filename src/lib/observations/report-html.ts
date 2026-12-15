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

/**
 * Only allows valid HTTPS image URLs for school crests/logos (TOBS-19, preserving OBS-AUD-01 XSS safety).
 * Blocks javascript:, data:, http:, quotes, angle brackets, and whitespace.
 */
export function safeHttpsLogoUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!/^https:\/\/[^\s"'<>]+$/i.test(trimmed)) return '';
  return trimmed;
}

const ACK_LABELS: Record<string, string> = {
  acknowledged_with_comments: 'Acknowledged with comments',
  acknowledged_without_comments: 'Acknowledged (receipt confirmed)',
};

const OBJECTIVES_LABELS: Record<string, string> = {
  fully: 'Fully achieved',
  partially: 'Partially achieved',
  not_yet: 'Not yet achieved',
  not_applicable: 'Not applicable',
};

const fmtDate = (iso: unknown) => {
  if (typeof iso !== 'string' || !iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
};

export interface ObservationReportOptions {
  schoolLogoUrl?: string;
}

export function buildObservationReportHtml(
  obs: ClassroomObservation,
  schoolName: string,
  opts: ObservationReportOptions = {}
): string {
  const isDraft = obs.status === 'draft' || obs.status === 'scheduled';
  const logoUrl = safeHttpsLogoUrl(opts.schoolLogoUrl);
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
      return `<tr><td><strong>${e(d.name)}</strong> (${e(d.weight)}%)${d.ntsReference ? `<div class="sub">${e(d.ntsReference)}</div>` : ''}</td><td>${val}</td><td>${e(r?.evidence || '—')}</td></tr>`;
    })
    .join('');

  const ev = obs.lessonDeliveryEvidence || {};
  const deliveryPairs = (
    [
      ['Planned Objectives', ev.plannedObjectivesNotes || ''],
      ['Actual Delivery', ev.actualDeliveryNotes || ''],
      ['Learning Activities', ev.activitiesNotes || ''],
      ['Learner Participation', ev.learnerParticipationNotes || ''],
      ['Resources & TLMs Used', ev.resourcesUsedNotes || ''],
      ['Assessment of Understanding', ev.assessmentOfUnderstandingNotes || ''],
      ['Objectives Achieved', ev.objectivesAchieved ? (OBJECTIVES_LABELS[ev.objectivesAchieved] || ev.objectivesAchieved) : ''],
    ] as Array<[string, string]>
  ).filter(([, val]) => Boolean(val));
  const deliveryHtml = deliveryPairs.length
    ? `<div class="box"><h3>Lesson Delivery Evidence</h3><div class="meta-inline">${deliveryPairs
        .map(([label, val]) => `<div><strong>${e(label)}:</strong> ${e(val)}</div>`)
        .join('')}</div></div>`
    : '';

  const actionRows = (obs.actionItems || [])
    .map((a) => {
      const teacherNote = a.teacherProgressNote || (a.teacherUpdatedAt ? a.completionEvidence : '') || '';
      const teacherMeta =
        teacherNote && (a.teacherProgressUpdatedBy || a.teacherProgressUpdatedAt || a.teacherUpdatedAt)
          ? `<div class="sub">${e(a.teacherProgressUpdatedBy || obs.teacherName)}${a.teacherProgressUpdatedAt || a.teacherUpdatedAt ? ` · ${e(fmtDate(a.teacherProgressUpdatedAt || a.teacherUpdatedAt))}` : ''}</div>`
          : '';
      // Audit TOBS-32: older records may hold progress text without a recorded author; it stays visible.
      const teacherCell = teacherNote
        ? `${e(teacherNote)}${teacherMeta}`
        : a.completionEvidence
          ? `${e(a.completionEvidence)}<div class="sub">Author not recorded</div>`
          : '—';

      const mgmtParts: string[] = [];
      if (a.managementProgressNote) {
        const mgmtMeta =
          a.managementProgressUpdatedBy || a.managementProgressUpdatedAt
            ? ` <span class="sub">(${e(a.managementProgressUpdatedBy || 'Management')}${a.managementProgressUpdatedAt ? ` · ${e(fmtDate(a.managementProgressUpdatedAt))}` : ''})</span>`
            : '';
        mgmtParts.push(`<div><strong>Update:</strong> ${e(a.managementProgressNote)}${mgmtMeta}</div>`);
      }
      if (a.followUpOutcome) {
        mgmtParts.push(`<div><strong>Outcome:</strong> ${e(a.followUpOutcome)}${a.followUpDate ? ` (${e(a.followUpDate)})` : ''}</div>`);
      }
      const mgmtCell = mgmtParts.length ? mgmtParts.join('') : '—';

      return `<tr><td>${e(a.area)}</td><td>${e(a.action)}</td><td>${e(a.supportRequired || '—')}</td><td>${e(a.targetDate || '—')}</td><td>${e(a.status)}</td><td>${teacherCell}</td><td>${mgmtCell}</td></tr>`;
    })
    .join('');

  const priorAckRows = (obs.acknowledgementHistory || [])
    .map((h) => {
      const label = ACK_LABELS[h.acknowledgementStatus || ''] || h.acknowledgementStatus || 'Acknowledged';
      const parts = [
        `<strong>v${e(h.acknowledgedVersion ?? '?')}</strong> (${e(fmtDate(h.acknowledgedAt) || 'date recorded')}) — ${e(label)}`,
      ];
      if (h.teacherComments) parts.push(`Comments: ${e(h.teacherComments)}`);
      if (h.teacherReflection) parts.push(`Reflection: ${e(h.teacherReflection)}`);
      if (h.teacherSupportRequest) parts.push(`Support requested: ${e(h.teacherSupportRequest)}`);
      return `<li>${parts.join(' · ')}</li>`;
    })
    .join('');

  const amendments = (obs.amendments || [])
    .map((a) => {
      const rc = a.ratingCorrection
        ? ` [Rating: ${e(a.ratingCorrection.domainName)} ${e(a.ratingCorrection.fromRating ?? 'unanswered')} → ${e(a.ratingCorrection.toRating)}; Score: ${e(a.ratingCorrection.fromScoreDisplay ?? 'N/A')}% → ${e(a.ratingCorrection.toScoreDisplay ?? 'N/A')}%]`
        : '';
      return `<li><strong>v${e(a.version)}</strong> (${e(fmtDate(a.amendedAt))}, ${e(a.amendedByName)}): ${e(a.reason)} — ${e(a.summary)}${rc}</li>`;
    })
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
        @page {
          size: A4 portrait;
          margin: 16mm 15mm 18mm 15mm;
          @bottom-right { content: "Page " counter(page) " of " counter(pages); font-size: 9px; color: #64748b; font-family: 'Segoe UI', Arial, sans-serif; }
          @bottom-left { content: "CONFIDENTIAL — ACADEMIC SUPERVISION RECORD"; font-size: 8.5px; color: #94a3b8; font-family: 'Segoe UI', Arial, sans-serif; }
        }
        body { font-family: 'Segoe UI', Arial, sans-serif; color: #1e293b; font-size: 10.5px; line-height: 1.45; margin: 0; }
        .wm { position: fixed; top: 40%; left: 18%; font-size: 68px; color: rgba(220,38,38,0.12); transform: rotate(-28deg); font-weight: 900; pointer-events: none; }
        .hdr { border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center; gap: 12px; }
        .hdr-left { display: flex; align-items: center; gap: 10px; }
        .logo { width: 44px; height: 44px; object-fit: contain; border-radius: 6px; border: 1px solid #e2e8f0; }
        .hdr h1 { margin: 0; font-size: 15px; letter-spacing: 0.2px; }
        .hdr-sub { font-size: 10px; color: #475569; margin-top: 2px; }
        .score-box { text-align: right; background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px 10px; min-width: 110px; }
        .score-box .big { font-size: 16px; font-weight: 800; color: #0f172a; }
        .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 14px; margin-bottom: 12px; background: #f8fafc; padding: 10px; border: 1px solid #cbd5e1; border-radius: 6px; }
        .meta-inline { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 12px; margin-top: 4px; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 9.8px; page-break-inside: auto; }
        thead { display: table-header-group; }
        tr { page-break-inside: avoid; }
        th, td { border: 1px solid #cbd5e1; padding: 6px 7px; text-align: left; vertical-align: top; }
        th { background: #1e293b; color: #fff; font-weight: 600; }
        .sub { font-size: 8.5px; color: #64748b; margin-top: 2px; }
        .box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; margin-bottom: 8px; page-break-inside: avoid; }
        .box h3 { margin: 0 0 5px 0; font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.3px; color: #334155; }
        .foot { border-top: 1px solid #cbd5e1; padding-top: 6px; margin-top: 12px; font-size: 9px; color: #64748b; }
      </style></head><body>
      ${isDraft ? '<div class="wm">DRAFT — UNRELEASED</div>' : ''}
      <div class="hdr">
        <div class="hdr-left">
          ${logoUrl ? `<img class="logo" src="${e(logoUrl)}" alt="School Crest" />` : ''}
          <div>
            <h1>${e(String(schoolName || 'School').toUpperCase())} — CLASSROOM OBSERVATION REPORT</h1>
            <div class="hdr-sub">${e(String(obs.observationType || '').toUpperCase())} (${e(obs.schedulingMode)}) · Rubric: ${e(obs.rubricSnapshot?.name || obs.rubricId)} (${e(obs.rubricVersion)}) · Record v${e(obs.version)}</div>
          </div>
        </div>
        <div class="score-box"><div class="big">${score}</div><div>Coverage: ${e(obs.scoring?.assessedCoveragePercent ?? 0)}%</div></div>
      </div>
      <div class="meta">
        <div><strong>Teacher:</strong> ${e(obs.teacherName)}</div>
        <div><strong>Observer:</strong> ${e(obs.observerName)}</div>
        <div><strong>Class &amp; Subject:</strong> ${e(obs.className)}${obs.subjectName ? ` · ${e(obs.subjectName)}` : ''}</div>
        <div><strong>Date &amp; Duration:</strong> ${e(obs.observationDate)}${obs.observationTime ? ` at ${e(obs.observationTime)}` : ''} (${e(obs.durationMinutes)} mins)</div>
        <div><strong>Lesson Topic:</strong> ${e(obs.lessonTopic)}</div>
        <div><strong>Lesson Plan Status:</strong> ${e(String(obs.lessonPlanAvailability || '').replace(/_/g, ' '))}${obs.lessonPlanSnapshot ? ` (plan v${e(obs.lessonPlanSnapshot.planVersion)})` : ''}</div>
        <div><strong>Academic Period:</strong> ${e(obs.term || '—')} · ${e(obs.academicYear || '—')}</div>
        <div><strong>Record Status:</strong> ${e(obs.status)}${obs.followUpRequired && obs.followUpDate ? ` · Follow-up due ${e(obs.followUpDate)}` : ''}</div>
      </div>
      ${deliveryHtml}
      <table><thead><tr><th style="width:28%">Domain &amp; Weight</th><th style="width:16%">Rating</th><th>Observed Classroom Evidence</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="box"><h3>Observed Strengths</h3><div>${e(obs.strengths || '—')}</div></div>
      <div class="box"><h3>Areas for Improvement</h3><div>${e(obs.improvementAreas || '—')}</div></div>
      <div class="box"><h3>Recommendations &amp; Support</h3><div>${e(obs.recommendations || '—')} ${obs.supportRequired ? `(${e(obs.supportRequired)})` : ''}</div></div>
      ${actionRows ? `<table><thead><tr><th>Focus Area</th><th>Action</th><th>Support</th><th>Target Date</th><th>Status</th><th>Teacher Progress</th><th>Management Update &amp; Follow-Up</th></tr></thead><tbody>${actionRows}</tbody></table>` : ''}
      <div class="box"><h3>Teacher Acknowledgement &amp; Response</h3><div><strong>Current Status:</strong> ${ack}</div>
        ${obs.teacherComments ? `<div><em>Comments:</em> ${e(obs.teacherComments)}</div>` : ''}
        ${obs.teacherReflection ? `<div><em>Reflection:</em> ${e(obs.teacherReflection)}</div>` : ''}
        ${obs.teacherSupportRequest ? `<div><em>Support requested:</em> ${e(obs.teacherSupportRequest)}</div>` : ''}
        ${obs.materialAmendmentSinceAck ? '<div><strong>Notice: A material amendment or rating correction was logged after this acknowledgement. Re-acknowledgement is requested.</strong></div>' : ''}
        ${priorAckRows ? `<div style="margin-top:6px;padding-top:6px;border-top:1px dashed #cbd5e1;"><strong>Prior Acknowledgements (Historical Record):</strong><ul style="margin:4px 0 0 16px;padding:0;">${priorAckRows}</ul></div>` : ''}
      </div>
      ${amendments ? `<div class="box"><h3>Audit-Logged Amendments &amp; Rating Corrections</h3><ul>${amendments}</ul></div>` : ''}
      <div class="foot">CONFIDENTIAL ACADEMIC SUPERVISION RECORD — Restricted to authorised school leadership and the observed teacher. Acknowledgement confirms receipt and review, not necessarily agreement with every finding.</div>
    </body></html>`;
}

export interface AppraisalObservationEvidenceRef {
  observationId: string;
  observationDate: string;
  version: number;
  rubricVersion: string;
  weightedScoreDisplay: number | null;
}

export interface AppraisalReportInput {
  rating: unknown;
  appraisalVersion?: number;
  reviewerName?: string;
  academicYear?: string;
  term?: string;
  metrics?: { teaching?: number; punctuality?: number; engagement?: number; professionalism?: number };
  strengths?: string;
  improvementAreas?: string;
  goals?: string;
  acknowledged?: boolean;
  acknowledgementStatus?: string;
  acknowledgedAtIso?: string;
  staffComments?: string;
  observationEvidenceRefs?: AppraisalObservationEvidenceRef[];
  acknowledgedVersion?: number;
  acknowledgementHistory?: Array<{ acknowledgedAtIso?: string | null; acknowledgedVersion?: number; acknowledgementStatus?: string | null; staffComments?: string }>;
  amendments?: Array<{ version?: number; amendedAt?: string; amendedByName?: string; reason?: string; previousSnapshot?: { rating?: number } }>;
}

export function buildAppraisalReportHtml(
  review: AppraisalReportInput,
  opts: { staffFullName: string; reviewDateLabel: string; schoolName?: string; schoolLogoUrl?: string }
): string {
  const m = review.metrics || {};
  const logoUrl = safeHttpsLogoUrl(opts.schoolLogoUrl);
  const obsRefRows = (review.observationEvidenceRefs || [])
    .map(
      (ref) =>
        `<tr><td>${e(ref.observationDate)}</td><td>v${e(ref.version)}</td><td>${e(ref.rubricVersion)}</td><td>${ref.weightedScoreDisplay !== null && ref.weightedScoreDisplay !== undefined ? `${e(ref.weightedScoreDisplay)}%` : 'N/A'}</td></tr>`
    )
    .join('');
  // Audit TOBS-33: a corrected appraisal prints its correction history and every earlier acknowledgement.
  const version = Number(review.appraisalVersion || 1);
  const ackCurrent = Boolean(review.acknowledged) && Number(review.acknowledgedVersion || 1) === version;
  const appraisalAmendments = (review.amendments || [])
    .map(
      (a) =>
        `<li><strong>v${e(a.version)}</strong> (${e(fmtDate(a.amendedAt))}) by ${e(a.amendedByName || '—')}${a.previousSnapshot?.rating !== undefined ? ` · previous rating ${e(a.previousSnapshot.rating)}` : ''} — ${e(a.reason || '')}</li>`
    )
    .join('');
  const appraisalPriorAcks = (review.acknowledgementHistory || [])
    .map(
      (h) =>
        `<li><strong>v${e(h.acknowledgedVersion ?? '?')}</strong> (${e(fmtDate(h.acknowledgedAtIso || undefined) || 'date recorded')})${h.staffComments ? ` — ${e(h.staffComments)}` : ''}</li>`
    )
    .join('');

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Staff Appraisal Report</title>
        <style>
          @page {
            size: A4 portrait;
            margin: 18mm 16mm;
            @bottom-right { content: "Page " counter(page) " of " counter(pages); font-size: 9px; color: #64748b; font-family: 'Segoe UI', Arial, sans-serif; }
            @bottom-left { content: "CONFIDENTIAL — PERSONNEL APPRAISAL RECORD"; font-size: 8.5px; color: #94a3b8; font-family: 'Segoe UI', Arial, sans-serif; }
          }
          body { font-family: 'Segoe UI', Arial, sans-serif; color: #1e293b; font-size: 11.5px; line-height: 1.5; margin: 0; }
          .hdr { border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 14px; display: flex; align-items: center; gap: 12px; }
          .logo { width: 44px; height: 44px; object-fit: contain; border-radius: 6px; border: 1px solid #e2e8f0; }
          .hdr h1 { margin: 0; font-size: 17px; }
          .hdr .school { font-size: 12.5px; font-weight: 700; color: #334155; text-transform: uppercase; }
          .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 14px; margin-bottom: 14px; font-size: 11px; background: #f8fafc; padding: 10px; border: 1px solid #cbd5e1; border-radius: 6px; }
          table { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 10px; }
          th, td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; }
          th { background: #1e293b; color: #fff; }
          .box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; margin-bottom: 10px; page-break-inside: avoid; }
          .box h3 { margin: 0 0 6px 0; font-size: 11px; text-transform: uppercase; color: #475569; }
          .foot { margin-top: 18px; border-top: 1px solid #cbd5e1; padding-top: 8px; font-size: 9.5px; color: #64748b; }
        </style></head><body>
        <div class="hdr">
          ${logoUrl ? `<img class="logo" src="${e(logoUrl)}" alt="School Crest" />` : ''}
          <div>
            ${opts.schoolName ? `<div class="school">${e(opts.schoolName)}</div>` : ''}
            <h1>CONFIDENTIAL — STAFF PERFORMANCE APPRAISAL REPORT</h1>
          </div>
        </div>
        <div class="meta">
          <div><strong>Staff Member:</strong> ${e(opts.staffFullName)}</div>
          <div><strong>Review Date:</strong> ${e(opts.reviewDateLabel)}</div>
          <div><strong>Reviewer:</strong> ${e(review.reviewerName || 'School Administration')}</div>
          <div><strong>Overall Rating:</strong> ${e(review.rating)} / 5 (v${e(review.appraisalVersion || 1)})</div>
          ${review.academicYear || review.term ? `<div><strong>Academic Period:</strong> ${e(review.term || '—')} · ${e(review.academicYear || '—')}</div>` : ''}
        </div>
        <div class="box"><h3>Core Metrics</h3>
          Teaching Quality: ${e(m.teaching ?? 'N/A')}/5 &nbsp;|&nbsp;
          Punctuality: ${e(m.punctuality ?? 'N/A')}/5 &nbsp;|&nbsp;
          Engagement: ${e(m.engagement ?? 'N/A')}/5 &nbsp;|&nbsp;
          Professionalism: ${e(m.professionalism ?? 'N/A')}/5
        </div>
        ${obsRefRows ? `<div class="box"><h3>Frozen Classroom Observation Evidence Referenced</h3><table><thead><tr><th>Date</th><th>Record Version</th><th>Rubric Version</th><th>Weighted Score</th></tr></thead><tbody>${obsRefRows}</tbody></table></div>` : ''}
        <div class="box"><h3>Strengths</h3><p>${e(review.strengths || '—')}</p></div>
        <div class="box"><h3>Areas for Improvement</h3><p>${e(review.improvementAreas || '—')}</p></div>
        <div class="box"><h3>Development Goals</h3><p>${e(review.goals || '—')}</p></div>
        <div class="box"><h3>Staff Acknowledgement &amp; Response</h3>
          <p><strong>Status:</strong> ${ackCurrent ? (review.acknowledgementStatus === 'acknowledged_with_comments' ? 'Acknowledged with comments' : 'Acknowledged (receipt confirmed)') : review.acknowledged ? `Amended to v${e(version)} after acknowledgement of v${e(review.acknowledgedVersion || 1)}; re-acknowledgement requested` : 'Pending staff acknowledgement'}</p>
          ${review.acknowledgedAtIso ? `<p><strong>Acknowledged At:</strong> ${e(fmtDate(review.acknowledgedAtIso))}</p>` : ''}
          ${review.staffComments ? `<p><strong>Staff Comments:</strong> ${e(review.staffComments)}</p>` : ''}
          ${appraisalPriorAcks ? `<p><strong>Prior Acknowledgements:</strong></p><ul>${appraisalPriorAcks}</ul>` : ''}
        </div>
        ${appraisalAmendments ? `<div class="box"><h3>Audit-Logged Appraisal Amendments</h3><ul>${appraisalAmendments}</ul></div>` : ''}
        <div class="foot">CONFIDENTIAL PERSONNEL RECORD — For authorised school management and the appraised staff member only. Acknowledgement confirms receipt and review, not necessarily agreement with every finding.</div>
      </body></html>`;
}
