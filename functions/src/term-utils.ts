/**
 * term-utils — the ONE definition of "which term is this?" for the whole app.
 *
 * Pure functions only (no Firebase imports), so the Next.js app (client + server) and the Cloud
 * Functions share exactly the same logic. The web app re-exports this file from `src/lib/term.ts`.
 *
 * The school profile (Admin → School Profile) is the source of truth. It stores, on both
 * `schools/{schoolId}` and `schoolSettings/{schoolId}`:
 *   academicYear: "2025-2026"          term: "First Term" | "Second Term" | "Third Term"
 *   termStartDate / termEndDate / nextTermDate: "yyyy-MM-dd"
 *
 * Every bill and payment is stamped with:
 *   termId:       "2025-2026_T1"   (canonical, used for queries and the rollover)
 *   academicYear: "2025-2026"
 *   term:         "First Term"
 */

export type TermNumber = 1 | 2 | 3;

export interface TermStamp {
  termId: string;
  academicYear: string;
  term: string;
}

const TERM_LABELS: Record<TermNumber, string> = {
  1: 'First Term',
  2: 'Second Term',
  3: 'Third Term',
};

/** "2025/2026", "2025 - 2026", "2025" → "2025-2026". Returns '' when it cannot be read. */
export function normalizeYear(value: unknown): string {
  if (value === null || value === undefined) return '';
  const s = String(value).trim();
  if (!s) return '';
  const pair = s.match(/(\d{4})\s*[\/-]\s*(\d{4})/);
  if (pair) return `${pair[1]}-${pair[2]}`;
  const single = s.match(/^(\d{4})$/);
  if (single) {
    const y = parseInt(single[1], 10);
    return `${y}-${y + 1}`;
  }
  return '';
}

/** "First Term", "Term 1", "1st term", "T1", "term-1" → 1. Returns null when it cannot be read. */
export function termNumber(value: unknown): TermNumber | null {
  if (value === null || value === undefined) return null;
  const s = String(value).trim().toLowerCase();
  if (!s) return null;
  // A canonical id such as "2025-2026_T2": read the part after the underscore.
  const canon = s.match(/_t([123])$/);
  if (canon) return Number(canon[1]) as TermNumber;
  if (/\bfirst\b|\b1st\b/.test(s)) return 1;
  if (/\bsecond\b|\b2nd\b/.test(s)) return 2;
  if (/\bthird\b|\b3rd\b/.test(s)) return 3;
  const digit = s.replace(/\d{4}\s*[\/-]\s*\d{4}/g, '').match(/[123]/);
  return digit ? (Number(digit[0]) as TermNumber) : null;
}

export function termLabel(n: TermNumber): string {
  return TERM_LABELS[n];
}

export function buildTermId(academicYear: unknown, term: unknown): string {
  const year = normalizeYear(academicYear);
  const n = termNumber(term);
  if (!year || !n) return '';
  return `${year}_T${n}`;
}

export function parseTermId(termId: unknown): { academicYear: string; termNumber: TermNumber } | null {
  const m = String(termId || '').match(/^(\d{4}-\d{4})_T([123])$/);
  if (!m) return null;
  return { academicYear: m[1], termNumber: Number(m[2]) as TermNumber };
}

/** Full stamp from a year + term. Returns null when either part is missing/unreadable. */
export function makeTermStamp(academicYear: unknown, term: unknown): TermStamp | null {
  const year = normalizeYear(academicYear);
  const n = termNumber(term);
  if (!year || !n) return null;
  return { termId: `${year}_T${n}`, academicYear: year, term: TERM_LABELS[n] };
}

export function stampFromTermId(termId: unknown): TermStamp | null {
  const p = parseTermId(termId);
  return p ? { termId: `${p.academicYear}_T${p.termNumber}`, academicYear: p.academicYear, term: TERM_LABELS[p.termNumber] } : null;
}

/**
 * The school's CURRENT term, read from the school profile document (`schools/{id}`) or its mirror
 * (`schoolSettings/{id}`). The human-entered `term` field wins over legacy `currentTermId` values
 * (some of which are free text such as "Term 1-next").
 */
export function currentTermFromProfile(profile: any): TermStamp | null {
  if (!profile) return null;
  const year = profile.academicYear || profile.activeAcademicYear;
  const term = profile.term || profile.currentTerm || profile.activeTerm;
  return makeTermStamp(year, term) || stampFromTermId(profile.currentTermId);
}

/** First → Second → Third → First of the following academic year. */
export function nextTermStamp(current: TermStamp): TermStamp {
  const n = termNumber(current.term) || 1;
  if (n < 3) return makeTermStamp(current.academicYear, n + 1) as TermStamp;
  const start = parseInt(current.academicYear.slice(0, 4), 10) + 1;
  return makeTermStamp(`${start}-${start + 1}`, 1) as TermStamp;
}

/**
 * The term a single bill/payment belongs to: its own stamp when it has one, otherwise its legacy
 * `academicYear` + `term` fields. Returns null when the record carries no usable term information
 * (e.g. daily canteen bills created before stamping existed).
 */
export function termStampOfRecord(r: any): TermStamp | null {
  if (!r) return null;
  return stampFromTermId(r.termId) || makeTermStamp(r.academicYear, r.term);
}

// ── Bills raised before the school re-opens ─────────────────────────────────────────────────────────
// Schools send next term's bills during the vacation, while the School Profile still points at the term
// that is closing. These helpers decide which term such a bill belongs to.

/** A date-only "yyyy-MM-dd" for a Firestore Timestamp, Date, {seconds} or date string; '' when unreadable. */
export function dayKeyOf(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  let ms = NaN;
  const v: any = value;
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim())) return v.trim();
  if (typeof v?.toMillis === 'function') ms = v.toMillis();
  else if (typeof v?.seconds === 'number') ms = v.seconds * 1000;
  else if (v instanceof Date) ms = v.getTime();
  else ms = new Date(v).getTime();
  if (!Number.isFinite(ms)) return '';
  // +12h: a date picked at local midnight east of UTC is stored a few hours before UTC midnight.
  return new Date(ms + 12 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** A balance carried from an earlier term (Arrears / Credit Brought Forward, opening balance). */
export function isCarriedBalanceRecord(r: any): boolean {
  return r?.isCarryForward === true || r?.isOpeningBalance === true || r?.category === 'Arrears' ||
    /brought forward|opening balance|arrears/i.test(`${r?.title || ''} ${r?.description || ''}`);
}

/**
 * Supplementary evidence only: an open bill due on or after the re-opening date (`nextTermStartDate`,
 * "yyyy-MM-dd"). It never decides a bill's term on its own: an outgoing-term bill may legitimately be
 * given a later due date. The rollover uses it to flag ambiguous records for review.
 */
export function isBillDueInUpcomingTerm(r: any, nextTermStartDate: unknown): boolean {
  const start = dayKeyOf(nextTermStartDate);
  if (!start || !r || isCarriedBalanceRecord(r)) return false;
  const due = dayKeyOf(r.dueDate);
  return !!due && due >= start;
}

/**
 * True when a bill was raised after the closing term ended (during the vacation) but is not due in the
 * new term. It may be next term's bill stamped with the old term; the rollover lists it for review.
 */
export function isBillRaisedAfterTermEnd(r: any, termEndDate: unknown): boolean {
  const end = dayKeyOf(termEndDate);
  if (!end || !r || isCarriedBalanceRecord(r)) return false;
  if (/\(daily\)/i.test(String(r.type || ''))) return false; // daily levies follow attendance dates
  const created = dayKeyOf(r.createdAt);
  return !!created && created > end;
}

export type RolloverReviewReason = 'no-term-stamp' | 'raised-after-term-end' | 'due-on-or-after-reopening';

/**
 * How the end-of-term rollover treats one open record when `closing` closes.
 *
 * The academic period a bill was created for (its termId / academicYear + term) is AUTHORITATIVE:
 *  - stamped with a LATER term than the one closing → 'keep' (an upcoming-term bill prepared in advance; it is
 *    left untouched whatever its due date, and whether or not a re-opening date is set);
 *  - stamped with the closing term or an earlier one → 'carry' (its balance goes into the brought-forward
 *    figure, even if its due date was extended past re-opening);
 *  - no usable stamp (legacy) → 'carry', as before.
 * Dates are only supplementary evidence: they add review reasons, never change the action.
 */
export function classifyRecordForRollover(
  r: any,
  closing: TermStamp,
  calendar: { termEndDate?: unknown; nextTermDate?: unknown } | null | undefined,
): { action: 'keep' | 'carry'; stamp: TermStamp | null; reviewReasons: RolloverReviewReason[] } {
  const stamp = termStampOfRecord(r);
  if (stamp && compareTermIds(stamp.termId, closing.termId) > 0) {
    return { action: 'keep', stamp, reviewReasons: [] };
  }
  const reviewReasons: RolloverReviewReason[] = [];
  if (!isCarriedBalanceRecord(r)) {
    // Raised during the vacation, or due after re-opening, yet stamped with the closing term (or with no
    // term at all): possibly next term's bill created before the "Bill for" choice existed. Only a person
    // can tell, so it is listed — never moved automatically. Legacy bills dated inside the term are not listed.
    const raisedLate = isBillRaisedAfterTermEnd(r, calendar?.termEndDate);
    const dueLate = isBillDueInUpcomingTerm(r, calendar?.nextTermDate);
    if (!stamp && (raisedLate || dueLate)) reviewReasons.push('no-term-stamp');
    if (raisedLate) {
      reviewReasons.push('raised-after-term-end');
      if (dueLate) reviewReasons.push('due-on-or-after-reopening');
    } else if (!stamp && dueLate) {
      reviewReasons.push('due-on-or-after-reopening');
    }
  }
  return { action: 'carry', stamp, reviewReasons };
}

/**
 * The term a NEW bill should be stamped with by default.
 * Once the current term has ended (its end date has passed) — or a re-opening date is set and today is
 * after the current term's end — new bills are most likely for the coming term, so the next term is the
 * default. `today` is "yyyy-MM-dd".
 */
export function defaultBillingTerm(
  profile: any,
  today: string,
): { stamp: TermStamp; isNextTerm: boolean; dueDate: string | null } | null {
  const current = currentTermFromProfile(profile);
  if (!current) return null;
  const end = dayKeyOf(profile?.termEndDate);
  const reopen = dayKeyOf(profile?.nextTermDate);
  if (end && today > end) {
    return { stamp: nextTermStamp(current), isNextTerm: true, dueDate: reopen || null };
  }
  return { stamp: current, isNextTerm: false, dueDate: null };
}

/** Order two canonical term ids. Negative when a is earlier. Unparseable ids sort first. */
export function compareTermIds(a: string, b: string): number {
  const pa = parseTermId(a);
  const pb = parseTermId(b);
  if (!pa && !pb) return 0;
  if (!pa) return -1;
  if (!pb) return 1;
  if (pa.academicYear !== pb.academicYear) return pa.academicYear < pb.academicYear ? -1 : 1;
  return pa.termNumber - pb.termNumber;
}

/**
 * Spelling variants an academic year may have been saved with (matches `src/lib/academic-match.ts`),
 * e.g. "2026-2027" -> ["2026-2027", "2026/2027", "2026 - 2027", "2026 / 2027", "2026/27", "2026-27"].
 */
export function academicYearVariantsForStamp(year?: string | null): string[] {
  const raw = String(year || '').trim();
  if (!raw) return [];
  const out = new Set<string>([raw]);
  const m = raw.match(/(\d{4})\s*[\/\\-]\s*(\d{2,4})/);
  if (m) {
    const a = m[1];
    const b = m[2].length === 2 ? `${a.slice(0, 2)}${m[2]}` : m[2];
    const bb = b.slice(-2);
    [`${a}-${b}`, `${a}/${b}`, `${a} - ${b}`, `${a} / ${b}`, `${a}/${bb}`, `${a}-${bb}`].forEach(v => out.add(v));
  }
  return Array.from(out).slice(0, 10);
}

/**
 * Spelling variants a term may have been saved with (matches `src/lib/academic-match.ts`),
 * e.g. "First Term" -> ["First Term", "Term 1", "1st Term", "first term", "term 1", "FIRST TERM", "T1"].
 */
export function termVariantsForStamp(term?: string | null): string[] {
  const raw = String(term || '').trim();
  if (!raw) return [];
  const n = termNumber(raw);
  const words: Record<number, [string, string]> = { 1: ['First', '1st'], 2: ['Second', '2nd'], 3: ['Third', '3rd'] };
  const out = new Set<string>([raw]);
  if (n && words[n]) {
    const [word, ord] = words[n];
    [`${word} Term`, `Term ${n}`, `${ord} Term`, `${word} term`.toLowerCase(), `term ${n}`, `${word} Term`.toUpperCase(), `T${n}`]
      .forEach(v => out.add(v));
  }
  return Array.from(out).slice(0, 10);
}
