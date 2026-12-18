import type { QuickGuideModuleDefinition } from '../types';

export const bulkBillingGuide: QuickGuideModuleDefinition = {
  id: 'bulk-billing',
  title: 'Bulk Billing',
  subtitle: 'Fee prerequisites, bill previews, posting, arrears, and term bills',
  route: '/dashboard/accounts',
  version: '1.0.0',
  lastVerified: '2026-12-18',
  topics: [
    {
      id: 'getting-started-bulk-billing',
      category: 'getting-started',
      title: 'Understanding Bulk Bill Students vs Print / Download Term Bills',
      summary:
        'GAM EDU separates creating new fee charges from printing parent fee statements so billing remains safe and auditable.',
      steps: [
        'Use Bulk Bill Students to preview and post new termly fee charges to student accounts from Approved Fee Schedules.',
        'Use Print / Download Term Bills (Bulk) after charges are posted to generate read-only parent statements showing arrears brought forward, current term charges, and net payable.',
      ],
      tip: 'Print / Download Term Bills (Bulk) is 100% read-only — it never creates or modifies charges.',
      expectedResult:
        'You choose the right tool: Bulk Bill Students for posting charges, and Print / Download Term Bills (Bulk) for generating PDF statements.',
      keywords: ['bulk bill students', 'term bills', 'overview', 'difference'],
    },
    {
      id: 'fee-configuration-prerequisites',
      category: 'getting-started',
      title: 'Fee configuration prerequisites (Finance Settings)',
      summary:
        'Before running Bulk Bill Students, your school’s fee amounts must be configured and Approved in Finance Settings.',
      steps: [
        'Open Finance Settings (/dashboard/finance/settings) and locate Approved Fee Schedules (Bulk & Single Billing).',
        'Create each fee schedule for the target Academic Year and Term (for example, Tuition Fee, ICT Levy, or PTA Dues), including any Class-Specific or Day/Boarding amounts.',
        'Ensure a Director or Administrator clicks Approve on each schedule. Draft schedules do not appear in Bulk Billing.',
      ],
      example:
        'Before Second Term begins, the Accountant enters Tuition Fee schedules for KG, Primary, and JHS in Finance Settings. The Director approves them so they appear in Step 3 of Bulk Bill Students.',
      warning:
        'If no approved schedules exist for the selected period, Step 3 displays a notice asking you to configure and approve fee schedules in Finance Settings first.',
      keywords: ['prerequisites', 'fee schedules', 'finance settings', 'approved', 'draft'],
    },
    {
      id: 'selecting-period-and-students',
      category: 'how-to',
      title: 'Step 1 & Step 2: Selecting the academic period, classes, and students',
      steps: [
        'In Student Accounts & Invoices, click Bulk Bill Students.',
        'On 1. Period, verify Academic Year, Academic Term, Billing Date, and Payment Due Date, then click Next: Select Students.',
        'On 2. Students, choose your scope: Whole School, Multiple Classes, or Selected Students.',
        'Use the Active students only, Hide already-billed, and Day/Boarding category filters to narrow the list.',
        'Use the search box to find specific students if your school has more than 80 students in the list, then click Next: Select Fees.',
      ],
      tip: 'Closed or rolled-over terms cannot be billed again. Always confirm the active Academic Year and Term before advancing.',
      expectedResult:
        'The eligible student count updates accurately before you choose fee schedules.',
      keywords: ['period', 'students', 'whole school', 'multiple classes', 'day', 'boarding'],
    },
    {
      id: 'previewing-charges-and-totals',
      category: 'how-to',
      title: 'Step 3 & Step 4: Selecting fees, previewing charges, and reviewing totals',
      steps: [
        'On 3. Fees, tick one or more Approved Fee Schedules. Leave Occurrence Key as "term" for standard termly fees (or use a label like "inst-1" for instalments).',
        'Click Generate Authoritative Preview.',
        'On 4. Authoritative Preview, inspect the four summary cards: Eligible Students, Proposed Records, Total Net Proposed, and Duplicates / Review.',
        'Review Totals by Fee Type, Totals by Class, and the line-item table before confirming.',
      ],
      tip: 'The authoritative preview is read-only (0 charges posted) and remains valid for 15 minutes.',
      expectedResult:
        'You verify exact student counts, class totals, and any flagged lines before any financial record is written.',
      keywords: ['preview', 'totals', 'fee type', 'totals by class', 'occurrence key'],
    },
    {
      id: 'rate-not-configured',
      category: 'understanding-results',
      title: 'Understanding "Rate Not Configured" lines',
      summary:
        'If a student’s class or Day/Boarding category has no configured amount and the schedule has no positive default amount, the preview flags that line as Rate Not Configured instead of billing GH₵0.',
      steps: [
        'In 4. Authoritative Preview, check the Duplicates / Review card and look for rows with Status = needs_review and a "Rate Not Configured" explanation.',
        'Open Finance Settings (/dashboard/finance/settings) and add the missing class, category, or default rate to the Approved Fee Schedule.',
        'Return to Bulk Bill Students and click Generate Authoritative Preview again.',
      ],
      example:
        'If JHS 3 was omitted from the Tuition Fee class rates and the default rate is GH₵0, JHS 3 students appear as Rate Not Configured so they are never accidentally billed GH₵0.',
      warning:
        'Lines marked Rate Not Configured are excluded from posting until their rate is configured and approved in Finance Settings.',
      expectedResult:
        'Every student receives the exact approved rate for their class and category with zero accidental GH₵0 charges.',
      keywords: ['rate not configured', 'needs_review', 'zero', 'missing rate', 'finance settings'],
    },
    {
      id: 'confirming-posting-and-duplicates',
      category: 'how-to',
      title: 'Confirming posting and understanding previously billed items',
      steps: [
        'After verifying all preview totals on 4. Authoritative Preview, click Confirm & Post Charges.',
        'Wait for the Batch Posted & Reconciled confirmation banner showing the Batch ID, Posted count, and Skipped duplicates.',
        'Any student who was already billed for the same fee, term, and occurrence (including legacy records) is automatically flagged as duplicate_conflict and skipped so no student is billed twice.',
      ],
      warning:
        'If a batch is interrupted partway through, do not worry about double billing: run a fresh preview to see what remains unposted, then post the remaining charges.',
      expectedResult:
        'Eligible charges are posted once per student with duplicate protection, and a reconciled summary is displayed.',
      keywords: ['confirm and post', 'duplicate', 'previously billed', 'already billed', 'idempotent'],
    },
    {
      id: 'printing-term-bills-and-arrears',
      category: 'how-to',
      title: 'Printing term bills and understanding arrears / previous balances',
      steps: [
        'Click Print / Download Term Bills (Bulk) in the Student Accounts & Invoices toolbar.',
        'Choose Students scope (A class, Selected, or Whole school), pick the Term, and select Summary or Detailed format.',
        'Click Preview to check Students, Brought Forward, Term Charges, and Net Payable.',
        'Click PDF on an individual row or click Download all as one PDF for the full batch.',
      ],
      example:
        'A student with GH₵250 unpaid from First Term and GH₵900 billed for Second Term shows GH₵250 under Brought Forward, GH₵900 under Term Charges, and GH₵1,150 under Net Payable.',
      tip: 'Brought Forward includes unpaid fees and daily levies from earlier terms as well as carried-forward arrears/credits. Archived and reversed bills are excluded so arrears are never double-counted.',
      expectedResult:
        'Accurate, parent-ready PDF term bills with clear separation between previous balances and current term charges.',
      keywords: ['term bills', 'arrears', 'brought forward', 'previous balances', 'pdf', 'net payable'],
    },
    {
      id: 'common-mistakes-bulk-billing',
      category: 'common-mistakes',
      title: 'Common mistakes to avoid',
      steps: [
        'Using the older "Batch Bill Class (General)" option inside Termly Batch Operations: always use the main Bulk Bill Students button, which uses the verified authoritative preview flow.',
        'Forgetting to Approve a newly created Fee Schedule in Finance Settings (Draft schedules will not appear in Step 3).',
        'Waiting more than 15 minutes on Step 4 before clicking Confirm & Post — expired previews must be refreshed before posting.',
      ],
      keywords: ['mistakes', 'batch bill class', 'expired preview', 'draft schedule'],
    },
    {
      id: 'troubleshooting-bulk-billing',
      category: 'troubleshooting',
      title: 'Troubleshooting unsuccessful posting or preview errors',
      steps: [
        'Read-only inspection mode (HTTP 503): if posting returns a message that bulk billing posting is in read-only mode pending activation, previews remain available while owner activation is pending.',
        'Preview Updated (HTTP 409): if more than 15 minutes elapsed or student billing data changed during review, the system refreshes the preview automatically. Re-check the updated totals and click Confirm & Post again.',
        'One-off custom charge blocked: only Directors or Administrators may authorise one-off custom charges, and a one-off charge cannot duplicate an existing Approved Fee Schedule for the same fee and term.',
        'Term bills button says Academic Year/Term not set: confirm the active academic year and term in School Profile.',
      ],
      keywords: ['troubleshooting', '503', '409', 'read-only', 'preview updated', 'custom charge'],
    },
    {
      id: 'permissions-bulk-billing',
      category: 'permissions',
      title: 'Finance roles, approvals, and restrictions',
      steps: [
        'Accountants and Directors can access Student Accounts & Billing, run authoritative bulk previews, post approved scheduled bills (when posting is enabled), and download Bulk Term Bills.',
        'Approvers (Directors / Administrators) approve Fee Schedules in Finance Settings and are the only roles permitted to authorise one-off custom charges.',
        'All billing operations are strictly scoped to your own school.',
      ],
      warning:
        'If a posted charge requires correction after posting, contact your school Director or Finance Approver rather than attempting to rebill the class.',
      keywords: ['permissions', 'accountant', 'director', 'approver', 'restrictions'],
    },
  ],
};
