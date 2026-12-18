import type { QuickGuideModuleDefinition } from '../types';

export const masterSheetGuide: QuickGuideModuleDefinition = {
  id: 'master-sheet',
  title: 'Master Sheet',
  subtitle: 'Class totals, averages, provisional ranking, snapshots, and exports',
  route: '/dashboard/reports/academics',
  version: '1.0.0',
  lastVerified: '2026-12-18',
  topics: [
    {
      id: 'getting-started-master-sheet',
      category: 'getting-started',
      title: 'What the Master Sheet does',
      summary:
        'The Academic Reporting Panel compiles continuous assessment (SBA) and examination scores into a class Master List and Overview Dashboard.',
      steps: [
        'Open the Filter Selection card at the top of the page.',
        'Choose the Academic Year, Term, Report Type / Series, and Class.',
        'Click Generate Analytics to compile or load the class results.',
        'Switch between Overview Dashboard and Master List using the view tabs.',
      ],
      example:
        'At the end of First Term, a JHS 2 class teacher selects 2025-2026, First Term, End of Term (SBA + Exam), and JHS 2A, then clicks Generate Analytics to review every subject score in one table.',
      expectedResult:
        'The Overview Dashboard and Master List display student totals, averages, subject grades, and class positions for the selected period.',
      keywords: ['generate analytics', 'overview dashboard', 'master list', 'filter selection'],
    },
    {
      id: 'generating-and-viewing-results',
      category: 'how-to',
      title: 'Generating and viewing class or subject results',
      steps: [
        'In Filter Selection, pick the Academic Year and Term.',
        'Choose Report Type / Series (End of Term (SBA + Exam), Mid-Term Report (100%), or a Mock exam).',
        'Select your Class. Administrators and Directors may also select Entire School (All Classes).',
        'Optionally choose a subject in Subject Zoom to inspect one subject in detail.',
        'Click Generate Analytics, then click Master List to view the full broadsheet.',
      ],
      tip: 'Selecting a single class loads much faster than Entire School (All Classes), because single-class reports can use the saved institutional snapshot.',
      expectedResult:
        'The full class Master List opens with each student’s subject marks, total marks, overall average, and position.',
      keywords: ['subject zoom', 'entire school', 'mid-term', 'mock', 'end of term'],
    },
    {
      id: 'exporting-and-printing-results',
      category: 'how-to',
      title: 'Printing and exporting the Master Sheet',
      steps: [
        'Generate the report and switch to the Master List tab.',
        'To print on A4 Landscape paper, click Print Master List (or Print Record in the top header).',
        'To download a spreadsheet, click Export Excel / CSV.',
      ],
      tip: 'Export Excel / CSV is visible when the Master List tab is active. Genuine zero scores export as 0, while missing marks export as blank cells.',
      expectedResult:
        'Your browser opens the A4 Landscape print preview or downloads a CSV file ready for Excel.',
      keywords: ['export', 'csv', 'excel', 'print', 'landscape'],
    },
    {
      id: 'totals-and-averages',
      category: 'understanding-results',
      title: 'Understanding totals and averages',
      summary:
        'Totals and averages are calculated from raw Gradebook assessments using the active period’s CA and Exam weightings.',
      steps: [
        'Each subject score combines Continuous Assessment (CA) and Term Examination marks using the weights shown in the header (for example, 30% CA / 70% Exam).',
        'Total Marks is the rounded sum of a student’s subject scores.',
        'Average (%) divides the sum of subject percentages only by the number of subjects the student was actually tested in.',
      ],
      example:
        'If a student is tested in 8 subjects and scores 640 total marks, their average is 80%. An untested subject shown as "—" does not lower the denominator.',
      tip: 'A dash ("—") means no mark was entered for that component, while "0" means the student was graded zero.',
      keywords: ['total marks', 'average', 'weights', 'ca', 'exam', 'zero', 'dash'],
    },
    {
      id: 'provisional-ranking',
      category: 'understanding-results',
      title: 'Ranking and Provisional Ranking',
      summary:
        'Students with complete subject records receive official competition ranks (1, 2, 2, 4). Students missing required subjects receive a Provisional rank.',
      steps: [
        'Complete students are ranked first according to the school’s active ranking policy (Total Marks / Average, or BECE Aggregate for JHS Mock exams).',
        'If two complete students tie, they share the same rank and the next rank skips (for example: 1, 2, 2, 4).',
        'Students who are missing required subjects are placed below all complete students and labelled Provisional #N (Incomplete).',
        'Students with zero tested subjects show "-" in the Position column.',
      ],
      example:
        'If JHS 1 has 9 class subjects and Kojo only has marks in 5 subjects, Kojo receives a Provisional rank below all classmates who completed all 9 subjects, so an incomplete record cannot displace a complete student.',
      warning:
        'Enter any missing subject marks in Gradebook and click Recompile Snapshot (or Refresh) to convert a Provisional rank into an official rank.',
      expectedResult:
        'Fair class positions where incomplete records are clearly flagged instead of distorting the class order.',
      keywords: ['provisional', 'incomplete', 'position', 'rank', 'tie', 'bece aggregate'],
    },
    {
      id: 'missing-assessment-handling',
      category: 'understanding-results',
      title: 'How missing assessments and data-quality markers work',
      summary:
        'The Master Sheet distinguishes between a genuine 0 score and a missing assessment, and flags partial records with an amber asterisk (*).',
      steps: [
        'Check any cell showing "—" — this means no score was recorded in Gradebook for that component.',
        'Hover over an amber asterisk (*) next to a subject total to read the data-quality note.',
        'Raw Gradebook assessments always take priority over older saved report card summaries.',
      ],
      tip: 'If a student was absent and should not receive 0, leave the Gradebook score blank rather than typing 0.',
      keywords: ['missing', 'asterisk', 'data quality', 'zero', 'absent'],
    },
    {
      id: 'recompile-snapshot',
      category: 'how-to',
      title: 'Refreshing results and Recompile Snapshot',
      summary:
        'To keep reports fast, the system caches a 1-Read Institutional Academic Snapshot for each class after compilation.',
      steps: [
        'If teachers have entered or corrected marks in Gradebook after the last compilation, click Recompile Snapshot on the blue snapshot banner (or click Refresh in the action bar).',
        'Wait for the system to re-query the raw assessment collections and rebuild the class totals and ranks.',
        'For Administrators and Directors on a single class (outside correction mode), the updated snapshot is saved automatically.',
      ],
      example:
        'After the Mathematics teacher corrects a typo in JHS 3B Gradebook, the Academic Administrator opens Master Sheet for JHS 3B and clicks Recompile Snapshot so the new score appears immediately.',
      expectedResult:
        'The Master List updates with the latest Gradebook marks and recalculated positions.',
      keywords: ['recompile', 'snapshot', 'refresh', 'stale', 'updated marks'],
    },
    {
      id: 'historical-academic-configurations',
      category: 'understanding-results',
      title: 'Historical academic periods and locked configurations',
      summary:
        'Past terms preserve the exact CA/Exam weighting and ranking policy that applied when the term was closed.',
      steps: [
        'When viewing a past term, check the Historical Period banner for the weighting source: Official Locked Config, Embedded Report Provenance, or Recalculated Preview (Unverified Config).',
        'Archived terms display the Archived Term (Historical Record) notice to prevent accidental changes.',
        'If an Administrator or Director must correct an archived term, click Request Term Correction / Re-Sync to open a temporary timed correction window.',
      ],
      warning:
        'While a Term Correction window is active, snapshot caching is paused so every change reflects live data until the window closes.',
      allowedRoles: ['Director', 'Administrator', 'Teacher'],
      keywords: ['historical', 'archived', 'locked config', 'term correction', 'unlock'],
    },
    {
      id: 'common-mistakes-master-sheet',
      category: 'common-mistakes',
      title: 'Common mistakes to avoid',
      steps: [
        'Viewing an outdated snapshot after entering new marks: always click Recompile Snapshot or Refresh after Gradebook edits.',
        'Selecting the wrong Report Type / Series (for example, checking End of Term when marks were entered under Mid-Term or Mock 1).',
        'Typing 0 for an absent student in Gradebook, which lowers their average instead of leaving the cell blank.',
      ],
      keywords: ['mistakes', 'outdated', 'wrong series', 'zero'],
    },
    {
      id: 'troubleshooting-master-sheet',
      category: 'troubleshooting',
      title: 'Troubleshooting empty or unexpected results',
      steps: [
        'If no marks appear, check the empty-state suggestions — the page automatically scans for marks entered under another Exam Series or Term and offers one-click switches.',
        'If you see Data Retrieval Failed, check your internet connection and click Retry Retrieval.',
        'If a student is missing from a subject total, verify the score was saved in Gradebook under the matching Academic Year, Term, and Assessment Type, then click Recompile Snapshot.',
      ],
      expectedResult:
        'You quickly locate where the marks were recorded or reload the latest Gradebook entries cleanly.',
      keywords: ['empty', 'missing marks', 'data retrieval failed', 'retry', 'unexpected'],
    },
    {
      id: 'permissions-master-sheet',
      category: 'permissions',
      title: 'Who can view and compile Master Sheets',
      summary:
        'Access to the Academic Reporting Panel is restricted to teaching and academic leadership staff.',
      steps: [
        'Directors and Administrators can view all classes, select Entire School (All Classes), save compiled snapshots, and request archived term corrections.',
        'Teachers can view and compile Master Sheets for classes where they are the assigned class teacher, co-teacher, timetable teacher, or explicitly assigned subject teacher.',
        'Students, Parents, and non-academic staff cannot access the Master Sheet.',
      ],
      warning:
        'If you are a Teacher and do not see a class in the Class dropdown, ask an Administrator to confirm you are assigned as the class teacher for that class.',
      keywords: ['permissions', 'teacher', 'administrator', 'director', 'class teacher'],
    },
  ],
};
