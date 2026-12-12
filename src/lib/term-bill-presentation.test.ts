import { describe, it, expect } from 'vitest';
import { buildTermBill, DAILY_CHARGING_BASIS } from './term-bill';
import { buildTermBillPdf } from './term-bill-pdf';
import {
  BILLING_ENQUIRIES_HEADING,
  BILLING_ENQUIRIES_NOTE,
  DEFAULT_BILLING_APPRECIATION,
  resolveBillingContact,
  resolveStudentClassDetailForPeriod,
  resolveStudentClassForPeriod,
  summarizePreviousBalance,
} from './term-bill-presentation';
import { makeTermStamp } from './term';

const T1 = makeTermStamp('2025-2026', 'First Term')!;
const T2 = makeTermStamp('2025-2026', 'Second Term')!;

function sunnysidePilotBill() {
  // Exact Sunnyside Academy owner pilot numbers:
  // Previous outstanding = GHc 1,803.00 (multiple items to test Summary grouping vs Detailed multi-page)
  // Incoming Second Term tuition = GHc 450.00
  // Expected Net Payable = GHc 2,253.00; future daily levies (GHc 17.00/day) excluded
  const records: any[] = [
    { id: 'prev-tuition', schoolId: 'sunnyside', studentId: 'stu1', type: 'Tuition Fee', description: 'First Term Tuition Balance', billedAmount: 1450, amountPaid: 0, waiverAmount: 0, ...T1, isArchived: false },
    { id: 'prev-books', schoolId: 'sunnyside', studentId: 'stu1', type: 'Books & Stationery', description: 'Term 1 Textbooks', billedAmount: 183, amountPaid: 0, waiverAmount: 0, ...T1, isArchived: false },
    ...Array.from({ length: 10 }, (_, i) => ({
      id: `prev-cant-${i + 1}`,
      schoolId: 'sunnyside',
      studentId: 'stu1',
      type: 'Canteen Fee (Daily)',
      description: `Canteen Daily Levy (2025-11-${String(i + 10).padStart(2, '0')})`,
      billedAmount: 17,
      amountPaid: 0,
      waiverAmount: 0,
      ...T1,
      isArchived: false,
    })),
    { id: 't2-tuition', schoolId: 'sunnyside', studentId: 'stu1', type: 'Tuition Fee', description: 'Second Term Tuition', billedAmount: 450, amountPaid: 0, waiverAmount: 0, ...T2, isArchived: false },
  ];

  return buildTermBill({
    studentKey: 'stu1',
    term: T2,
    records,
    today: '2025-12-15',
    reopeningDate: '2026-01-12',
    dailyRates: [{ service: 'Canteen', rate: 17, basis: 'Class-based rate (Basic 4)' }],
  });
}

describe('Term Bill — Billing Enquiries Contact Resolution', () => {
  it('uses dedicated Accounts Office contact with email, hours, and appreciation message', () => {
    const c = resolveBillingContact({
      billingContactDesignation: 'Accounts Office',
      billingContactPhone: '0302 555 100',
      billingContactEmail: 'accounts@sunnyside.edu.gh',
      billingContactHours: 'Mon-Fri 8:00 AM - 4:00 PM',
      phone: '0302 111 000',
      email: 'info@sunnyside.edu.gh',
    });
    expect(c.available).toBe(true);
    expect(c.isDedicated).toBe(true);
    expect(c.designation).toBe('Accounts Office');
    expect(c.phone).toBe('0302 555 100');
    expect(c.email).toBe('accounts@sunnyside.edu.gh');
    expect(c.officeHours).toBe('Mon-Fri 8:00 AM - 4:00 PM');
    expect(c.appreciationMessage).toBe(DEFAULT_BILLING_APPRECIATION);
  });

  it('supports Administrator, Director, and custom designations', () => {
    const admin = resolveBillingContact({
      billingContactDesignation: 'Administrator',
      billingContactPhone: '0244 000 111',
    });
    expect(admin.designation).toBe('Administrator');
    expect(admin.isDedicated).toBe(true);

    const director = resolveBillingContact({
      billingContactDesignation: 'Director',
      billingContactPhone: '0244 000 222',
    });
    expect(director.designation).toBe('Director');

    const custom = resolveBillingContact({
      billingContactDesignation: "Bursar's Desk",
      billingContactPhone: '0244 000 333',
    });
    expect(custom.designation).toBe("Bursar's Desk");
  });

  it('falls back to general school contact accurately labelled "School Office" (never "Accounts Office")', () => {
    const fallback = resolveBillingContact({
      billingContactDesignation: 'Accounts Office', // no dedicated phone/email entered
      phone: '0302 111 000',
      email: 'info@school.edu.gh',
    });
    expect(fallback.available).toBe(true);
    expect(fallback.isDedicated).toBe(false);
    expect(fallback.designation).toBe('School Office');
    expect(fallback.phone).toBe('0302 111 000');
    expect(fallback.email).toBe('info@school.edu.gh');
  });

  it('handles schools with no configured contact cleanly without inventing details', () => {
    const none = resolveBillingContact({});
    expect(none.available).toBe(false);
    expect(none.phone).toBeUndefined();
    expect(none.email).toBeUndefined();
  });

  it('preserves backward compatibility with legacy accountsContact field', () => {
    const legacy = resolveBillingContact({ accountsContact: '0302 999 888', phone: '0302 111 000' });
    expect(legacy.available).toBe(true);
    expect(legacy.isDedicated).toBe(true);
    expect(legacy.designation).toBe('Accounts Office');
    expect(legacy.phone).toBe('0302 999 888');
  });

  it('enforces cross-school contact isolation (School A contact never appears on School B)', () => {
    const schoolA = resolveBillingContact({ billingContactPhone: '0241 111 111', billingContactDesignation: 'Accounts Office' });
    const schoolB = resolveBillingContact({ phone: '0242 222 222' });
    expect(schoolA.phone).toBe('0241 111 111');
    expect(schoolB.phone).toBe('0242 222 222');
    expect(schoolB.designation).toBe('School Office');
  });
});

describe('Term Bill — Summary vs Detailed Equivalence, Multi-Page Continuation & Sunnyside Pilot', () => {
  it('preserves Sunnyside Academy pilot exact numbers (1,803 + 450 = 2,253; future GHc 17 excluded)', () => {
    const bill = sunnysidePilotBill();
    expect(bill.previous.total).toBe(1803);
    expect(bill.current.netCharges).toBe(450);
    expect(bill.summary.netPayable).toBe(2253);

    const grouped = summarizePreviousBalance(bill.previous);
    const groupedTotal = Math.round(grouped.reduce((sum, g) => sum + g.amount, 0) * 100) / 100;
    expect(groupedTotal).toBe(bill.previous.total);
    expect(grouped.length).toBeLessThan(bill.previous.fees.length + bill.previous.dailyLevies.length);
  });

  it('explicitly states Absent and Excused students do not incur attendance-based daily levies', () => {
    expect(DAILY_CHARGING_BASIS).toContain('Absent and Excused');
    expect(DAILY_CHARGING_BASIS).toContain('do not incur attendance-based daily levies');
  });

  it('generates compact 1-page Summary PDF and multi-page Detailed PDF with continuation headers & identical payable total', () => {
    const bill = sunnysidePilotBill();
    const billingContact = resolveBillingContact({
      billingContactDesignation: 'Accounts Office',
      billingContactPhone: '0302 555 100',
      billingContactEmail: 'accounts@sunnyside.edu.gh',
      billingContactHours: 'Mon-Fri, 8:00 AM - 4:00 PM',
      phone: '0302 111 000',
    });
    const school = {
      name: 'Sunnyside Academy',
      contactLine: '0302 111 000 | info@sunnyside.edu.gh',
      paymentInstructions: 'Pay via MoMo 024 000 0000 or Bank Transfer. Quote reference.',
      billingContact,
    };
    const student = { name: 'Ama Mensah', code: 'SS-2026-0001', className: 'Basic 4' };

    const summaryPdf = buildTermBillPdf({ bill, student, school, format: 'summary', compress: false });
    const detailedPdf = buildTermBillPdf({ bill, student, school, format: 'detailed', compress: false });

    expect(summaryPdf.getNumberOfPages()).toBe(1);

    const unescapePdf = (raw: string) => raw.replace(/\\\(/g, '(').replace(/\\\)/g, ')');
    const summaryText = unescapePdf(summaryPdf.output());
    const detailedText = unescapePdf(detailedPdf.output());

    // Both formats contain exact payable amount, class name, enquiries section, and Absent/Excused wording
    for (const txt of [summaryText, detailedText]) {
      expect(txt).toContain('2,253.00');
      expect(txt).toContain('Basic 4');
      expect(txt).toContain(BILLING_ENQUIRIES_HEADING);
      expect(txt).toContain('Accounts Office: Tel: 0302 555 100');
      expect(txt).toContain('Absent and Excused');
      expect(txt).toContain(DEFAULT_BILLING_APPRECIATION);
      // General school letterhead remains intact
      expect(txt).toContain('0302 111 000 | info@sunnyside.edu.gh');
    }

    // Detailed format preserves all 10 daily levy lines without silent truncation
    expect(detailedText).toContain('Canteen Daily Levy (2025-11-10)');
    expect(detailedText).toContain('Canteen Daily Levy (2025-11-19)');

    // Multi-page Detailed PDF renders continuation header with student identity & reference on Page 2+
    const longRecords: any[] = [
      ...Array.from({ length: 35 }, (_, i) => ({
        id: `d-${i + 1}`,
        schoolId: 'sunnyside',
        studentId: 'stu1',
        type: 'Canteen Fee (Daily)',
        description: `Canteen Daily Levy #${i + 1}`,
        billedAmount: 17,
        amountPaid: 0,
        waiverAmount: 0,
        ...T1,
        isArchived: false,
      })),
      { id: 't2-tuition', schoolId: 'sunnyside', studentId: 'stu1', type: 'Tuition Fee', description: 'Second Term Tuition', billedAmount: 450, amountPaid: 0, waiverAmount: 0, ...T2, isArchived: false },
    ];
    const longBill = buildTermBill({ studentKey: 'stu1', term: T2, records: longRecords, today: '2025-12-15', reopeningDate: '2026-01-12' });
    const longDetailedPdf = buildTermBillPdf({ bill: longBill, student, school, format: 'detailed', compress: false });
    const longSummaryPdf = buildTermBillPdf({ bill: longBill, student, school, format: 'summary', compress: false });

    expect(longSummaryPdf.getNumberOfPages()).toBe(1);
    expect(longDetailedPdf.getNumberOfPages()).toBeGreaterThanOrEqual(2);
    const longDetailedText = unescapePdf(longDetailedPdf.output());
    expect(longDetailedText).toContain('Term Bill (Continued)');
    expect(longDetailedText).toContain('AMA MENSAH (SS-2026-0001)');
    expect(longDetailedText).toContain('Canteen Daily Levy #35');
  });

  it('produces identical per-student page counts between individual and combined bulk PDFs', () => {
    const bill = sunnysidePilotBill();
    const school = { name: 'Sunnyside Academy', billingContact: resolveBillingContact({ phone: '0302 111 000' }) };
    const student = { name: 'Ama Mensah', code: 'SS-2026-0001', className: 'Basic 4' };

    for (const fmt of ['summary', 'detailed'] as const) {
      const single = buildTermBillPdf({ bill, student, school, format: fmt });
      let combined = buildTermBillPdf({ bill, student, school, format: fmt });
      combined = buildTermBillPdf({ bill, student: { ...student, name: 'Kofi Boateng' }, school, format: fmt, appendTo: combined });
      expect(combined.getNumberOfPages()).toBe(single.getNumberOfPages() * 2);
    }
  });
});

describe('Term Bill — Historical Student Class Accuracy & Financial Edge Cases', () => {
  it('resolves historical period class after promotion/transfer, handles renamed classes, rejects "all", and never invents unassigned class', () => {
    const classes = { c4: 'Basic 4 (Renamed)', c5: 'Basic 5' };

    // Promoted student (currently in c5, but T1 bills were in c4) -> T1 bill shows Basic 4 (Renamed)
    expect(resolveStudentClassForPeriod({
      student: { classId: 'c5', className: 'Basic 5' },
      records: [{ termId: '2025-2026_T1', classId: 'c4' }],
      termId: '2025-2026_T1',
      classNames: classes,
    })).toBe('Basic 4 (Renamed)');

    // Current T2 bill uses current class c5
    expect(resolveStudentClassForPeriod({
      student: { classId: 'c5', className: 'Old Stale Name' },
      records: [{ termId: '2025-2026_T1', classId: 'c4' }],
      termId: '2025-2026_T2',
      classNames: classes,
    })).toBe('Basic 5');

    // Corrupted legacy classId: "all" on bill is ignored in favor of authoritative student.classId
    expect(resolveStudentClassForPeriod({
      student: { classId: 'c5' },
      records: [{ termId: '2025-2026_T2', classId: 'all' }],
      termId: '2025-2026_T2',
      classNames: classes,
    })).toBe('Basic 5');

    // Unassigned student returns undefined (renders '—', never invents a class)
    expect(resolveStudentClassForPeriod({
      student: { classId: '', className: '' },
      records: [],
      termId: '2025-2026_T2',
      classNames: classes,
    })).toBeUndefined();

    // Mid-term transfer (multiple distinct classIds in same term) is explicitly disclosed
    const transfer = resolveStudentClassDetailForPeriod({
      student: { classId: 'c5' },
      records: [
        { termId: '2025-2026_T1', classId: 'c4' },
        { termId: '2025-2026_T1', classId: 'c5' },
      ],
      termId: '2025-2026_T1',
      isHistoricalTerm: true,
      classNames: classes,
    });
    expect(transfer.source).toBe('ambiguous_transfer');
    expect(transfer.className).toBe('Basic 4 (Renamed) / Basic 5');
    expect(transfer.note).toContain('Multiple classes recorded');

    // Deleted historical class (not in classNames and no record.className) discloses unavailability
    const deleted = resolveStudentClassDetailForPeriod({
      student: { classId: 'c5', enrollmentStatus: 'Graduated' },
      records: [{ termId: '2025-2026_T1', classId: 'deleted-class-id' }],
      termId: '2025-2026_T1',
      isHistoricalTerm: true,
      classNames: classes,
    });
    expect(deleted.source).toBe('none');
    expect(deleted.className).toBeUndefined();
    expect(deleted.note).toContain('no longer exists');

    // Historical term without period records explicitly discloses current-class fallback
    const fallback = resolveStudentClassDetailForPeriod({
      student: { classId: 'c5' },
      records: [],
      termId: '2025-2026_T1',
      isHistoricalTerm: true,
      classNames: classes,
    });
    expect(fallback.source).toBe('current_fallback');
    expect(fallback.className).toBe('Basic 5');
    expect(fallback.note).toContain('Current class shown');
  });

  it('maintains 100% Summary === Detailed financial equivalence across arrears, partial/advance payments, waivers, credits, zero balance, and rounding', () => {
    const scenarios = [
      // 1. Partial payment + waiver + rounding (.33 + .67)
      [
        { id: 'r1', schoolId: 's1', studentId: 'u1', type: 'Tuition Fee', billedAmount: 450.33, amountPaid: 100.11, waiverAmount: 50.22, ...T2, isArchived: false },
        { id: 'r2', schoolId: 's1', studentId: 'u1', type: 'Arrears B/F', billedAmount: 199.99, amountPaid: 0, waiverAmount: 0, ...T1, isArchived: false },
      ],
      // 2. Credit balance (advance overpayment)
      [
        { id: 'r3', schoolId: 's1', studentId: 'u1', type: 'Tuition Fee', billedAmount: 400, amountPaid: 650, waiverAmount: 0, ...T2, isArchived: false },
      ],
      // 3. Exact zero balance
      [
        { id: 'r4', schoolId: 's1', studentId: 'u1', type: 'Tuition Fee', billedAmount: 500, amountPaid: 500, waiverAmount: 0, ...T2, isArchived: false },
      ],
      // 4. Reversed / voided record excluded
      [
        { id: 'r5', schoolId: 's1', studentId: 'u1', type: 'Tuition Fee', billedAmount: 500, amountPaid: 0, waiverAmount: 0, status: 'Reversed', ...T2, isArchived: false },
      ],
    ];

    for (const recs of scenarios) {
      const bill = buildTermBill({ studentKey: 'u1', term: T2, records: recs as any, today: '2025-12-15' });
      const groupedPrev = summarizePreviousBalance(bill.previous);
      const sumGrouped = Math.round(groupedPrev.reduce((a, b) => a + b.amount, 0) * 100) / 100;
      expect(sumGrouped).toBe(bill.previous.total);
      const sumPdf = buildTermBillPdf({ bill, student: { name: 'Test' }, school: { name: 'School' }, format: 'summary', compress: false });
      const detPdf = buildTermBillPdf({ bill, student: { name: 'Test' }, school: { name: 'School' }, format: 'detailed', compress: false });
      const expectedAmt = Math.abs(bill.summary.netPayable).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      expect(sumPdf.output()).toContain(expectedAmt);
      expect(detPdf.output()).toContain(expectedAmt);
    }
  });
});
