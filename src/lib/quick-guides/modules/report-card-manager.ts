import type { QuickGuideModuleDefinition } from '../types';

export const reportCardManagerGuide: QuickGuideModuleDefinition = {
  id: 'report-card-manager',
  title: 'Report Card Manager',
  subtitle: 'Remarks, signatures, publishing, version history, and printing',
  route: '/dashboard/report-cards',
  version: '1.0.0',
  lastVerified: '2026-12-18',
  topics: [
    {
      id: 'getting-started-report-cards',
      category: 'getting-started',
      title: 'How report cards move from Draft to Published',
      summary:
        'Report cards follow a two-stage certification flow: first compile and review Drafts with remarks, then Sign & Publish so parents and students can see them.',
      steps: [
        'In Filter Student Records, select the Academic Year, Term, Report Type / Series, and Class.',
        'Compile either one student (Compile) or the whole class (Compile All Drafts).',
        'Review scores, attendance, and remarks in Review Comments & Actions, then click Save Draft.',
        'An Administrator or Director clicks Sign & Publish (or Bulk Publish Drafts) to certify and release the reports.',
      ],
      example:
        'Mrs. Mensah compiles all 32 drafts for Basic 6A, writes each pupil’s Class Teacher Remark, and saves drafts. The Headmaster then reviews and clicks Bulk Publish Drafts (32).',
      expectedResult:
        'Certified report cards move to Published status, receive a digital verification fingerprint, and become visible in the Parent and Student portals.',
      keywords: ['draft', 'published', 'workflow', 'compile', 'sign'],
    },
    {
      id: 'preparing-and-completeness',
      category: 'how-to',
      title: 'Preparing report cards and checking class completeness',
      steps: [
        'Select the Class and Report Type / Series in Filter Student Records.',
        'Check the Class Status Summary card to see counts for Published, Drafts Ready, and Not Compiled students.',
        'Click Compile All Drafts to generate drafts for every student not yet compiled (already Published cards are never overwritten).',
        'Use the View or Compile quick buttons inside the three status lists to jump directly to any student.',
      ],
      warning:
        'For current-term End of Term reports, Term Start Date and Term End Date must be set in School Settings before compiling. Otherwise the system displays a Dates Not Configured message.',
      tip: 'Students missing required subjects show a Provisional rank on their report card until the missing Gradebook scores are entered and the draft is recompiled.',
      expectedResult:
        'Every student in the class moves from Not Compiled to Drafts Ready with scores, grades, and attendance populated.',
      keywords: ['compile all', 'class status summary', 'completeness', 'not compiled', 'dates not configured'],
    },
    {
      id: 'remarks-and-promotions',
      category: 'how-to',
      title: 'Adding Teacher remarks, Head of School remarks, and promotions',
      steps: [
        'Select a student and scroll to Review Comments & Actions.',
        'Enter or verify Class Teacher’s Name and Class Teacher’s Remark (or click AI Draft to generate a starting comment).',
        'Administrators and Directors can enter Headmaster / Headmistress Name and Headmaster’s Remark.',
        'For Third Term (or historical End of Term) reports, choose the Promotion Decision (Promoted, Repeated, or Graduated) and Promote To Class.',
        'Click Save Draft to store changes before publishing.',
      ],
      tip: 'Promotion Decision fields are shown only for End of Term / Third Term reports, not for Mid-Term or Mock series.',
      expectedResult:
        'Remarks and promotion decisions appear immediately in the live report card preview.',
      keywords: ['remarks', 'comments', 'headmaster', 'class teacher', 'promotion', 'ai draft'],
    },
    {
      id: 'signature-configuration',
      category: 'how-to',
      title: 'Configuring Head of School and Class Teacher signatures',
      summary:
        'Electronic signatures are pulled automatically from School Profile and Staff profiles.',
      steps: [
        'Head of School Signature (Administrators/Directors): Open School Profile (/dashboard/admin/school-profile), scroll to Head of School Name & Official Signature, enter the name, and upload the Official Signature Image.',
        'Class Teacher Signature: Ensure the assigned class teacher has a signature image saved on their Staff profile.',
        'Return to Report Card Manager and preview a report card to confirm both signatures display cleanly.',
      ],
      warning:
        'If a signature image has not been uploaded yet, the report card displays "Awaiting Signature" or "Awaiting Approval". In the dedicated Signing Portal (/dashboard/report-cards/signing), uploading the Head of School signature is mandatory before signing.',
      allowedRoles: ['Director', 'Administrator', 'Teacher'],
      keywords: ['signature', 'stamp', 'school profile', 'awaiting approval', 'headmaster signature'],
    },
    {
      id: 'publishing-reports',
      category: 'how-to',
      title: 'Publishing individual and bulk report cards',
      steps: [
        'To publish one student: review the compiled draft and click Sign & Publish.',
        'To publish all drafts in a class: click Bulk Publish Drafts (N) in the Class Status Summary card, then confirm Publish All Drafts.',
        'Administrators and Directors can also authorize drafts from the Signing Portal (/dashboard/report-cards/signing) using Preview or Authorize & Sign.',
      ],
      warning:
        'Publishing immediately notifies linked parents and makes the report card visible on their portal. Verify all scores, remarks, and signatures before clicking Publish All Drafts.',
      allowedRoles: ['Director', 'Administrator'],
      expectedResult:
        'Each published card is locked from casual draft edits, stamped with a digital fingerprint, and released to parents and students.',
      keywords: ['sign and publish', 'bulk publish', 'notify parents', 'signing portal'],
    },
    {
      id: 'update-and-resign',
      category: 'how-to',
      title: 'Correcting a published report (Update & Re-Sign)',
      summary:
        'Once a report card is Published, Save Draft is locked. Authorized leaders must use Update & Re-Sign so every amendment is recorded in the audit history.',
      steps: [
        'Select the Published student report card.',
        'Notice that Save Draft now shows Published (Locked). Make the required remark or recompiled score adjustment.',
        'Click Update & Re-Sign.',
        'When prompted, enter the official reason for amending the published report card and confirm.',
      ],
      example:
        'A parent reports a spelling error in the Headmaster’s Remark after publication. The Director corrects the remark, clicks Update & Re-Sign, and enters "Corrected typographical error in remark".',
      warning:
        'A written correction reason is mandatory. Leaving it blank cancels the update. If the entire term was closed via Close Term (Academics), unlock the term first before recompiling changed scores.',
      allowedRoles: ['Director', 'Administrator'],
      expectedResult:
        'The previous published version is preserved immutably in Version History, the revision number increments, and the updated report card is re-signed.',
      keywords: ['update and re-sign', 'amend', 'correct', 'published locked', 'revision'],
    },
    {
      id: 'version-history',
      category: 'understanding-results',
      title: 'Viewing Version History and preserved archives',
      summary:
        'Directors and Administrators can inspect prior revisions of any amended published report card and pre-unlock frozen archives.',
      steps: [
        'Select the student whose report card has been published or amended.',
        'Click Version History in the Review Comments & Actions footer.',
        'Review Current Official Version (revision number, CA/Exam weights, and digital fingerprint), Published Report Amendments, and Pre-Unlock Preserved Frozen Archives. Click Inspect / Print Preserved Version to view or print a formatted historical report strictly from preserved archived values.',
      ],
      tip: 'Version History preserves the exact audit record of every Update & Re-Sign action.',
      allowedRoles: ['Director', 'Administrator'],
      keywords: ['version history', 'revisions', 'archive', 'audit', 'fingerprint'],
    },
    {
      id: 'printing-individual-and-bulk',
      category: 'how-to',
      title: 'Downloading and printing individual or class PDFs',
      steps: [
        'For one student: select the student and click Download PDF in Review Comments & Actions.',
        'For the entire class: click Download Combined PDF (N) in the Class Status Summary card.',
        'Open the downloaded A4 PDF file to print or archive.',
      ],
      tip: 'Download Combined PDF includes all compiled report cards in the class (both Draft and Published). Make sure every student is compiled first.',
      expectedResult:
        'A clean A4 PDF (single student or multi-page class pack) downloads to your computer.',
      keywords: ['download pdf', 'combined pdf', 'print', 'bulk print'],
    },
    {
      id: 'parent-student-visibility',
      category: 'understanding-results',
      title: 'Parent and student visibility and historical reports',
      summary:
        'Parents and students can only view report cards whose status is Published. Drafts remain completely hidden from families.',
      steps: [
        'Once Published, parents and students see the report card in their Report Cards / My Reports page (/dashboard/my-reports).',
        'For past academic years or classes whose students have been promoted, Administrators and Directors can switch Academic Year and Term to view the Historical Cohort (promoted students are labelled "Now in [Class]").',
      ],
      tip: 'Teachers are locked to the school’s active Academic Year and Term on this page; Administrators and Directors can switch to any historical period.',
      keywords: ['parent', 'student', 'visibility', 'my reports', 'historical cohort'],
    },
    {
      id: 'troubleshooting-report-cards',
      category: 'troubleshooting',
      title: 'Troubleshooting compiling, publishing, or missing signatures',
      steps: [
        'Dates Not Configured error: an Administrator must set Term Start Date and Term End Date in School Settings.',
        'Cannot edit a Published card: Teachers cannot edit Published cards; an Administrator or Director must use Update & Re-Sign.',
        'Missing signature image: upload the Head of School signature in School Profile or the Class Teacher signature in Staff settings.',
        'Download Combined PDF is disabled: compile at least one student draft first.',
      ],
      keywords: ['troubleshooting', 'locked', 'missing signature', 'disabled'],
    },
    {
      id: 'permissions-report-cards',
      category: 'permissions',
      title: 'Role permissions in Report Card Manager',
      steps: [
        'Teachers: can view their assigned classes for the active year and term, compile drafts, edit Class Teacher remarks, and click Save Draft. Teachers cannot publish, edit Published cards, or view Version History.',
        'Administrators and Directors: can view all classes and historical periods, edit Head of School remarks, Sign & Publish, Bulk Publish Drafts, Update & Re-Sign published cards, close academic terms, and inspect Version History.',
        'Students and Parents: automatically see only their own Published report cards.',
      ],
      keywords: ['permissions', 'roles', 'teacher', 'director', 'administrator'],
    },
  ],
};
