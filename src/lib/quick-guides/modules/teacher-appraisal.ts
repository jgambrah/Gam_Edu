import type { QuickGuideModuleDefinition } from '../types';

export const teacherAppraisalGuide: QuickGuideModuleDefinition = {
  id: 'teacher-appraisal',
  title: 'Teacher Observation & Appraisal',
  subtitle: 'Classroom observations, rubrics, confidential feedback, and appraisals',
  route: '/dashboard/academics/observations',
  version: '1.0.0',
  lastVerified: '2026-12-18',
  topics: [
    {
      id: 'getting-started-observations',
      category: 'getting-started',
      title: 'How Classroom Observations and Appraisals work together',
      summary:
        'GAM EDU links NTS-aligned classroom observations (/dashboard/academics/observations) with formal staff appraisals (/dashboard/staff/performance) while keeping confidential drafts strictly protected.',
      steps: [
        'Supervisors schedule or conduct observations using Formal Observation or Quick Walkthrough.',
        'Draft observations stay private to the author and authorised school-wide leaders until released.',
        'Once released, the observed teacher reviews the report, records action progress, and submits their acknowledgement and reflection.',
        'Formal released observations supply read-only evidence during Staff Performance Appraisals.',
      ],
      tip: 'Quick Walkthroughs and Self-Reflections support coaching and growth; they are marked Appraisal Eligible: No so they do not distort formal appraisal averages.',
      keywords: ['overview', 'nts', 'walkthrough', 'formal observation', 'appraisal'],
    },
    {
      id: 'configuring-rubrics',
      category: 'how-to',
      title: 'Configuring assessment domains and rubrics',
      summary:
        'GAM EDU ships with six ready-to-use rubric templates (Standard 10-Domain, Quick Walkthrough, Early Years, Primary, JHS, and SHS). Authorised leaders can customise domain names and weights.',
      steps: [
        'Open the Rubric Settings tab.',
        'Select the rubric template you want to customise.',
        'Edit domain names or adjust percentage weights so the total equals exactly 100%.',
        'Click Save Versioned Rubric.',
      ],
      warning:
        'Only Directors, Administrators, and explicitly elevated school-wide academic supervisors can save rubric changes. Heads of Department and Teachers cannot modify school-wide rubrics.',
      allowedRoles: ['Director', 'Administrator', 'Admin', 'Principal', 'Head of School', 'Head Teacher', 'Deputy Head', 'Vice Principal', 'Academic Coordinator'],
      expectedResult:
        'A new versioned rubric is saved for future observations while existing observations keep the exact rubric version they were scored with.',
      keywords: ['rubric', 'domains', 'weights', '100%', 'versioned rubric'],
    },
    {
      id: 'scheduling-and-conducting',
      category: 'how-to',
      title: 'Scheduling and conducting formal observations or walkthroughs',
      steps: [
        'In the page header, click Formal Observation (full rubric) or Quick Walkthrough (4-indicator coaching check).',
        'Choose Visit Mode (Scheduled Visit or Unannounced Visit), Rubric Template, Teacher, Class, Observation Date, and Duration (mins).',
        'Optionally select a Linked Lesson Plan and click Show Linked Lesson Plan to reference the teacher’s plan during the lesson.',
        'To plan a future visit without scoring yet, click Save Scheduled.',
        'To record scores and evidence during or after the lesson, rate each observed domain (1 to 5), enter Observed Strengths, Areas Requiring Improvement, and Constructive Recommendations.',
      ],
      example:
        'An Academic Coordinator schedules a JHS 2 Mathematics visit for Tuesday by filling the context fields and clicking Save Scheduled. After observing the class, they click Continue Draft, score the domains, and save.',
      allowedRoles: ['Director', 'Administrator', 'Admin', 'Principal', 'Head of School', 'Head Teacher', 'Headmaster', 'Headmistress', 'Deputy Head', 'Vice Principal', 'Academic Coordinator', 'Head of Department', 'HoD'],
      expectedResult:
        'The visit is saved as Scheduled or Draft and appears in your Observations list.',
      keywords: ['formal observation', 'quick walkthrough', 'save scheduled', 'visit mode', 'linked lesson plan'],
    },
    {
      id: 'self-reflection-teacher',
      category: 'how-to',
      title: 'Logging a Teacher Self-Reflection',
      steps: [
        'Click Log Self-Reflection in the page header or open the Self-Reflection tab directly.',
        'Choose your Class, Observation Date, Rubric Template, and Lesson Topic (plus optional Lesson Delivery Evidence).',
        'Rate your own lesson indicators and enter your reflections and areas for growth.',
        'Click Save Confidential Draft to save privately, and use Continue Draft later to resume editing.',
      ],
      tip: 'Self-reflections are private to you and marked Appraisal Eligible: No.',
      allowedRoles: ['Teacher'],
      expectedResult:
        'Your self-reflection is saved in your Observations list for personal professional growth.',
      keywords: ['self-reflection', 'log self-reflection', 'teacher'],
    },
    {
      id: 'understanding-scoring-and-coverage',
      category: 'understanding-results',
      title: 'Understanding domain ratings, Not Observed, and minimum coverage',
      summary:
        'Domains are rated from 1 (Requires significant support) to 5 (Exemplary practice). Domains marked Not Observed or Not Applicable are excluded from the denominator so teachers are never penalised.',
      steps: [
        'Rate each domain you actually observed from 1 to 5.',
        'Select Not Observed if the indicator did not occur during the lesson.',
        'Select Not Applicable only when an indicator cannot apply to the lesson, and enter the required justification.',
        'Watch the Assessed coverage indicator: Formal Observations require at least 60% assessed coverage and Walkthroughs require at least 50% before they can be formally released.',
      ],
      warning:
        'Release Feedback to Teacher stays disabled until minimum assessed coverage and required feedback fields are satisfied.',
      expectedResult:
        'Fair percentage scoring based only on assessed domains, with clear coverage compliance.',
      keywords: ['scoring', 'coverage', 'not observed', 'not applicable', '60%', '50%', 'rating anchors'],
    },
    {
      id: 'confidential-drafts-and-releasing',
      category: 'how-to',
      title: 'Saving confidential drafts and releasing feedback',
      steps: [
        'While preparing your notes, click Save Confidential Draft. Drafts remain completely hidden from the observed teacher and from other Heads of Department.',
        'When your ratings, evidence, and improvement actions are complete, click Release Feedback to Teacher.',
        'Use Continue Draft from the Observations list whenever you need to return to an unfinished draft.',
      ],
      warning:
        'Once released, the observation becomes visible to the observed teacher and cannot be silently overwritten. Any later rating change must use Controlled Audit-Logged Rating Correction.',
      allowedRoles: ['Director', 'Administrator', 'Admin', 'Principal', 'Head of School', 'Head Teacher', 'Headmaster', 'Headmistress', 'Deputy Head', 'Vice Principal', 'Academic Coordinator', 'Head of Department', 'HoD'],
      expectedResult:
        'Confidential drafts remain private during preparation; released reports are delivered cleanly to the teacher for acknowledgement.',
      keywords: ['confidential draft', 'release feedback', 'continue draft', 'hidden'],
    },
    {
      id: 'improvement-actions-and-followup',
      category: 'how-to',
      title: 'Improvement actions, follow-up observations, and closing',
      steps: [
        'While conducting an observation, click + Add Action to assign specific improvement areas, target dates, and Support Required (such as Mentoring/Coaching or Demonstration Lesson).',
        'Toggle Follow-up observation required and set a target date when a return visit is needed.',
        'After release, open Report & Feedback to update management progress notes, click Schedule Follow-Up for the return visit, or click Save Action Progress & Follow-Up Outcomes.',
        'Once all actions and follow-up outcomes are complete, click Close Observation.',
      ],
      allowedRoles: ['Director', 'Administrator', 'Admin', 'Principal', 'Head of School', 'Head Teacher', 'Headmaster', 'Headmistress', 'Deputy Head', 'Vice Principal', 'Academic Coordinator', 'Head of Department', 'HoD'],
      expectedResult:
        'Action items track both teacher progress and management verification separately in the final report.',
      keywords: ['actions', 'follow-up', 'schedule follow-up', 'close observation', 'support'],
    },
    {
      id: 'teacher-acknowledgement-and-progress',
      category: 'how-to',
      title: 'Teacher acknowledgement, reflection, and action progress',
      steps: [
        'Open a Released observation from your Observations list and click View Report.',
        'Read the domain ratings, strengths, recommendations, and assigned improvement actions.',
        'Update your progress status and evidence on each action item.',
        'To save progress without re-acknowledging the report, click Save Action Progress Only.',
        'To formally acknowledge the report, enter your Teacher comments, Teacher reflection, and any Teacher support request, then click Acknowledge & Save Reflection.',
      ],
      tip: 'If management later makes an audit-logged rating correction, the report will prompt you to review the updated version and submit an updated acknowledgement.',
      expectedResult:
        'Your acknowledgement and reflection are timestamped and preserved in the report’s acknowledgement history.',
      keywords: ['acknowledge', 'reflection', 'save action progress only', 'teacher response'],
    },
    {
      id: 'appraisals-and-amendments',
      category: 'how-to',
      title: 'Creating Staff Appraisals and recording amendments',
      summary:
        'Formal staff appraisals are managed in Staff Performance (/dashboard/staff/performance) and incorporate frozen evidence from released formal observations.',
      steps: [
        'Directors and Administrators open Staff Performance (/dashboard/staff/performance) and click Log Evaluation Review.',
        'Select the Staff Member, Review Date, Academic Year, and Academic Term. Review the read-only Classroom Observation Evidence summary, rate the 4 appraisal metrics (1–5), and click Submit Staff Appraisal.',
        'To amend a submitted appraisal, open the appraisal accordion and click Amend Appraisal → Save Amendment. Prior snapshots are preserved in the amendment history.',
        'Staff members open their own profile and click Acknowledge Receipt (or Acknowledge Amended Version after an amendment).',
        'For released observations, supervisors can also apply Controlled Audit-Logged Rating Correction or Append Amendment in Report & Feedback.',
      ],
      expectedResult:
        'Appraisals and observation amendments maintain a complete, tamper-evident version and acknowledgement trail.',
      keywords: ['appraisal', 'log evaluation review', 'amend appraisal', 'rating correction', 'addendum'],
    },
    {
      id: 'printing-and-reporting-observations',
      category: 'how-to',
      title: 'Printing observation and appraisal reports',
      steps: [
        'In Classroom Observations, open Report & Feedback for any observation and click Print / PDF.',
        'In Staff Performance, expand an appraisal record and click Print Appraisal.',
      ],
      tip: 'Unpublished Draft or Scheduled observations automatically print with a "DRAFT — UNRELEASED" watermark so confidential working copies are clearly marked.',
      expectedResult:
        'A clean A4 printable report opens showing ratings, evidence, separate teacher/management action progress, acknowledgements, and amendments.',
      keywords: ['print', 'pdf', 'watermark', 'print appraisal'],
    },
    {
      id: 'permissions-and-confidentiality',
      category: 'permissions',
      title: 'Role permissions and CX-02 confidentiality rules',
      summary:
        'GAM EDU enforces strict server-side confidentiality boundaries so drafts and supervisory records are visible only to authorised staff.',
      steps: [
        'Directors and Administrators manage Supervision Settings (assigning departments, specific teachers, or school-wide supervision) and have full school-wide visibility.',
        'Heads of Department can view and edit their own authored drafts/scheduled visits, and view released observations for teachers in their supervised department or assigned list. They cannot view another observer’s unpublished draft or scheduled visit.',
        'Teachers see only their own released observations and their own self-reflections. Teachers never see another observer’s draft or scheduled visit, and can never modify or release observations about themselves.',
        'Non-teaching staff, Students, and Parents cannot access Classroom Observations.',
      ],
      warning:
        'Supervision assignments are controlled strictly inside Supervision Settings by Directors and Administrators.',
      keywords: ['confidentiality', 'cx-02', 'hod', 'supervision settings', 'draft privacy', 'permissions'],
    },
    {
      id: 'troubleshooting-observations',
      category: 'troubleshooting',
      title: 'Troubleshooting missing observations or blocked actions',
      steps: [
        'Teacher cannot see a recent observation: confirm the observer clicked Release Feedback to Teacher. Unpublished drafts and scheduled visits are intentionally hidden from teachers.',
        'HoD cannot see another supervisor’s draft: by confidentiality design, HoDs only see another observer’s record after it is released.',
        'Supervisor cannot see a teacher in the dropdown: ask a Director or Administrator to verify the assignment in Supervision Settings.',
        'Rubric Settings appears as Read-Only: only Directors, Administrators, or school-wide authorised supervisors can edit and save school-wide rubrics; Heads of Department have read-only access.',
        'Check the filter bar (All Teachers, All Types, All Statuses, All Years, All Terms) and click Refresh if an older record is filtered out.',
      ],
      keywords: ['missing observation', 'cannot see', 'troubleshooting', 'filter', 'supervision'],
    },
  ],
};
