import type { QuickGuideModuleDefinition } from '../types';

export const gradebookGuide: QuickGuideModuleDefinition = {
  id: 'gradebook',
  title: 'Gradebook',
  subtitle: 'Continuous assessments, exam scores, weightings, and period locks',
  route: '/dashboard/academics/gradebook/manual-entry',
  version: '1.0.0',
  lastVerified: '2026-12-18',
  topics: [
    {
      id: 'getting-started-gradebook',
      category: 'getting-started',
      title: 'Selecting Academic Year, Term, Class, and Subject',
      summary:
        'Batch Entry & Gradebook lets you enter End of Term (SBA), Mid-Term, Mock Exams, or Single Assessment scores for an entire class on one sheet.',
      steps: [
        'Choose your entry tab at the top: End of Term (SBA), Mid-Term, Mock Exams, or Single Assessment.',
        'In the filter card, confirm Academic Year and Term (locked to the active school term for Teachers; selectable for Administrators and Directors).',
        'Select your Class and Subject.',
        'For Mock Exams, also choose the Mock Exam Series (or click Create New Mock). For Single Assessment, select Assessment Type, Title, and Max Score.',
      ],
      expectedResult:
        'The class roster loads with any previously saved marks populated so you can enter or update scores.',
      keywords: ['academic year', 'term', 'class', 'subject', 'tabs', 'filter'],
    },
    {
      id: 'entering-scores-and-max-marks',
      category: 'how-to',
      title: 'Entering scores, adding tests, and setting Maximum Marks',
      steps: [
        'Click Max Scores to verify or adjust the maximum mark for each column (defaults: Class Test 20, Homework 20, Project 20, Mid-Term 40, Exam 100), or choose a quick preset such as Standard NaCCA (20/40/100).',
        'Click Add Test Column (or Add Test in Mid-Term) if you conducted multiple class tests — the Gradebook automatically averages active test columns.',
        'Type each student’s mark into the appropriate column. Use a column’s Fill button to apply one score to empty cells quickly.',
        'Optionally click Auto-Fill Remarks to populate grade-aligned remarks.',
        'Click Save All Matrix Scores (or Save Mid-Term Marks / Save Mock Marks / Save All Scores) to save.',
      ],
      example:
        'A Primary 5 English teacher gives two class tests out of 20. They click Add Test Column to add Test 2, enter both scores plus Homework, Project, and Exam (/100), then click Save All Matrix Scores.',
      expectedResult:
        'CA Scaled, Ex Scaled, Total %, and Grade calculate live and all scores save to the class ledger.',
      keywords: ['max scores', 'add test column', 'fill', 'save all matrix scores', 'auto-fill remarks'],
    },
    {
      id: 'zero-vs-missing-marks',
      category: 'understanding-results',
      title: 'Distinguishing zero (0) from missing (blank) marks',
      summary:
        'Entering 0 and leaving a cell blank mean two very different things in GAM EDU calculations.',
      steps: [
        'Type 0 ONLY when a student actually took the assessment and scored zero. A saved 0 counts in the student’s subject total and class average.',
        'Leave the cell blank when a student was absent or has not yet taken the assessment. Blank cells are not saved and appear as "—" on the Master Sheet.',
        'Unused CA columns left completely blank for the entire class are automatically excluded from the CA denominator so students are not penalised.',
      ],
      warning:
        'If a Teacher clears an already-saved score to blank and clicks Save, Firestore security rules prevent Teachers from deleting existing marks. Overwrite with the corrected score, or ask an Administrator to delete the mistaken entry.',
      keywords: ['zero', 'blank', 'missing', 'absent', 'clear', 'delete'],
    },
    {
      id: 'assessment-weightings',
      category: 'understanding-results',
      title: 'Assessment weightings (Continuous Assessment vs Examination)',
      summary:
        'The proportion bar shows how Continuous Assessment (CA) and Examination marks combine into each student’s Total % (for example, 30% CA / 70% Exam).',
      steps: [
        'Check the Proportion indicator above the filters (for example, Proportion: 30% CA / 70% Exam).',
        'To change the weighting, click Configure Proportions, pick a preset (30/70, 40/60, 50/50, or 0/100) or enter custom percentages that sum to exactly 100%.',
        'Click Apply to Current Session for this entry only, or Save as Class Default to save it for the class.',
      ],
      tip: 'In End of Term (SBA), multiple Test columns are averaged first, then combined with Homework, Project, and Mid-Term into CA Scaled. If no CA marks exist for the class (or CA is 0%), the Exam scales to 100%.',
      expectedResult:
        'CA Scaled + Ex Scaled combine cleanly into Total % (capped at 100%).',
      keywords: ['weightings', 'proportions', 'configure proportions', 'ca', 'exam', 'sba'],
    },
    {
      id: 'correcting-entries-and-batches',
      category: 'how-to',
      title: 'Correcting saved entries and managing Recorded Batches',
      steps: [
        'To correct a student’s mark in the matrix, simply edit the number in the cell and click Save All Matrix Scores.',
        'To review or edit previously saved assessment batches, scroll down to Recorded Batches in Ledger.',
        'Click Edit Batch on a batch card to load and adjust its marks, or click Reload marks to refresh from the server.',
        'Administrators can click Delete → Confirm Delete to permanently remove an erroneous batch.',
      ],
      warning:
        'Deleting a batch permanently removes all scores in that batch. Confirm the batch title and date before clicking Confirm Delete.',
      expectedResult:
        'Updated marks save cleanly. Remember to click Recompile Snapshot in Master Sheet to refresh any cached class report.',
      keywords: ['correct', 'edit batch', 'delete batch', 'reload marks', 'recorded batches'],
    },
    {
      id: 'academic-period-lock',
      category: 'permissions',
      title: 'Locked academic periods and closed terms',
      summary:
        'Once an academic term is closed/archived, its Gradebook marks are locked for Teachers to protect published report cards and historical transcripts.',
      steps: [
        'Teachers are automatically locked to the school’s active Academic Year and Term in the top selectors.',
        'If a term has been closed, the Recorded Batches section displays "This term is closed — marks are locked for teachers" and saving or deleting is blocked with a Term Closed notice.',
        'If a genuine post-closure correction is required, contact a School Administrator or Director to make the correction (or unlock the term briefly for controlled re-sync).',
      ],
      warning:
        'Do not attempt to re-enter closed-term marks under the new term. Ask an Administrator to handle archived-term corrections properly.',
      keywords: ['locked', 'term closed', 'archived', 'academic period lock', 'past term'],
    },
    {
      id: 'common-validation-errors',
      category: 'troubleshooting',
      title: 'Common validation errors and how to fix them',
      steps: [
        '"Score (X) cannot exceed maximum score (Y)" / red cell border: either correct the typo or click Max Scores to raise the column’s maximum score.',
        '"Score cannot be negative": enter a number 0 or higher.',
        '"Maximum score must be greater than 0": if you chose the 100% Exam Only (No CA) preset, leave CA cells blank (do not type into a 0-max column), or raise the column max score first.',
        '"Must Equal 100%": in Configure Proportions, ensure CA % + Exam % adds up to exactly 100.',
        '"Cleared Marks Not Removed": Teachers cannot delete previously saved marks; enter the corrected score or ask an Administrator to delete the entry.',
      ],
      keywords: ['validation', 'exceeds max', 'negative', 'must equal 100', 'cleared marks not removed'],
    },
    {
      id: 'permissions-gradebook',
      category: 'permissions',
      title: 'Gradebook permissions by role',
      steps: [
        'Teachers: see their assigned classes and subjects for the active Academic Year and Term, enter/update marks in open terms, and cannot edit closed terms or delete saved marks.',
        'Administrators and Directors: can switch Academic Years and Terms, view all classes and subjects, configure proportions, delete erroneous batches, and perform authorised corrections on archived terms.',
      ],
      keywords: ['permissions', 'teacher', 'administrator', 'director', 'access restricted'],
    },
  ],
};
