"use strict";
/**
 * Academic calendar: is a date a valid day for routine attendance and for daily service charges?
 *
 * SINGLE SOURCE OF TRUTH shared by the dashboard (re-exported from `src/lib/school-day-eligibility.ts`) and Cloud
 * Functions (`daily-billing.ts`). The Firestore rules (`attendanceDateAllowed`, `dailyLevyDateAllowed` in
 * `firestore.rules`) implement the same decision at the write boundary; keep the three in step.
 *
 * Inputs are plain values so the logic is pure:
 *   - term window from the school profile (`termStartDate`, `termEndDate`, "yyyy-MM-dd");
 *   - the school's teaching weekdays (`schoolWeekDays`, ISO 1 = Monday … 7 = Sunday; default Monday–Friday);
 *   - an optional calendar-day record `schoolCalendarDays/{schoolId}_{yyyy-MM-dd}` written by an administrator
 *     (public holiday, mid-term break, closure → closed; exceptional school day, vacation session → open);
 *   - legacy single-date "Holiday" events from `school_calendar` (client-side transition only).
 * All dates are school-calendar day keys (Ghana, UTC+0), so the device timezone never matters.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_CALENDAR_RANGE_DAYS = exports.CALENDAR_EVENT_DAY_KIND = exports.DEFAULT_SCHOOL_WEEK_DAYS = exports.calendarDayDocId = exports.OPEN_DAY_KINDS = exports.CLOSED_DAY_KINDS = void 0;
exports.isDayKey = isDayKey;
exports.isoWeekdayOfKey = isoWeekdayOfKey;
exports.schoolWeekDaysOf = schoolWeekDaysOf;
exports.academicDayStatus = academicDayStatus;
exports.describeAcademicDayStatus = describeAcademicDayStatus;
exports.addDaysToKey = addDaysToKey;
exports.calendarDayRecordsForEvent = calendarDayRecordsForEvent;
exports.CLOSED_DAY_KINDS = ['Public Holiday', 'Mid-term Break', 'School Closure'];
exports.OPEN_DAY_KINDS = ['Exceptional School Day', 'Vacation Session'];
const calendarDayDocId = (schoolId, dateStr) => `${schoolId}_${dateStr}`;
exports.calendarDayDocId = calendarDayDocId;
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
exports.DEFAULT_SCHOOL_WEEK_DAYS = [1, 2, 3, 4, 5];
function isDayKey(v) {
    return typeof v === 'string' && DAY_KEY.test(v);
}
/** ISO weekday (1 = Monday … 7 = Sunday) of a yyyy-MM-dd key, computed in UTC. */
function isoWeekdayOfKey(dayKey) {
    const [y, m, d] = dayKey.split('-').map(Number);
    const js = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    return js === 0 ? 7 : js;
}
function schoolWeekDaysOf(value) {
    if (Array.isArray(value)) {
        const days = value.map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 7);
        if (days.length > 0)
            return days;
    }
    return exports.DEFAULT_SCHOOL_WEEK_DAYS;
}
const CLOSED_STATUS = {
    'Public Holiday': 'public-holiday',
    'Mid-term Break': 'mid-term-break',
    'School Closure': 'school-closure',
};
const NONE = { canteen: false, transport: false };
const ALL = { canteen: true, transport: true };
function academicDayStatus(dayKey, input) {
    var _a, _b;
    if (!isDayKey(dayKey))
        throw new Error(`Invalid day key: ${dayKey}`);
    const start = isDayKey(input.termStartDate) ? input.termStartDate : null;
    const end = isDayKey(input.termEndDate) ? input.termEndDate : null;
    const termDatesMissing = !start || !end;
    const day = input.day && typeof input.day === 'object' ? input.day : null;
    const result = (attendanceAllowed, status, services = attendanceAllowed ? ALL : NONE) => ({ attendanceAllowed, status, services: Object.assign({}, services), termDatesMissing });
    // 1. An administrator's calendar-day record decides first.
    if ((day === null || day === void 0 ? void 0 : day.attendance) === 'open') {
        const classes = Array.isArray(day.classIds) && day.classIds.length > 0 ? day.classIds : null;
        if (classes && !(input.classId && classes.includes(input.classId)))
            return result(false, 'not-open-for-class');
        return result(true, day.kind === 'Vacation Session' ? 'vacation-session' : 'exceptional-day', {
            canteen: ((_a = day.services) === null || _a === void 0 ? void 0 : _a.canteen) === true,
            transport: ((_b = day.services) === null || _b === void 0 ? void 0 : _b.transport) === true,
        });
    }
    if ((day === null || day === void 0 ? void 0 : day.attendance) === 'closed')
        return result(false, CLOSED_STATUS[String(day.kind)] || 'school-closure');
    // 2. Routine rules: term window, teaching weekdays, legacy holidays.
    if (start && dayKey < start)
        return result(false, 'before-reopening');
    if (end && dayKey > end)
        return result(false, 'after-closing');
    if (!schoolWeekDaysOf(input.schoolWeekDays).includes(isoWeekdayOfKey(dayKey)))
        return result(false, 'weekend');
    if (input.legacyHolidays && new Set(input.legacyHolidays).has(dayKey))
        return result(false, 'public-holiday');
    return result(true, 'school-day');
}
const STATUS_TEXT = {
    'school-day': 'a normal school day',
    weekend: 'not a teaching day (weekend)',
    'public-holiday': 'a public holiday',
    'mid-term-break': 'in the mid-term break',
    'school-closure': 'a day the school is closed',
    'exceptional-day': 'an authorised exceptional school day',
    'vacation-session': 'an authorised vacation session',
    'before-reopening': 'before the term re-opens',
    'after-closing': 'after the term closed',
    'not-open-for-class': 'an exceptional session for other classes only',
};
function describeAcademicDayStatus(status) {
    return STATUS_TEXT[status];
}
// ── Calendar events → per-day records ───────────────────────────────────────────────────────────────
/** School-calendar event types that decide attendance and daily charges, and the day kind they create. */
exports.CALENDAR_EVENT_DAY_KIND = {
    Holiday: 'Public Holiday',
    'Public Holiday': 'Public Holiday',
    'Mid-term Break': 'Mid-term Break',
    'School Closure': 'School Closure',
    'Exceptional School Day': 'Exceptional School Day',
    'Vacation Session': 'Vacation Session',
};
exports.MAX_CALENDAR_RANGE_DAYS = 120;
function addDaysToKey(dayKey, n) {
    const [y, m, d] = dayKey.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
/**
 * The per-day records (`schoolCalendarDays`) an event creates, one per date from `fromDate` to `toDate`
 * (inclusive). Empty for ordinary events (meetings, sports…). Throws on a reversed or over-long range.
 */
function calendarDayRecordsForEvent(e) {
    var _a, _b;
    const kind = exports.CALENDAR_EVENT_DAY_KIND[e.type];
    if (!kind)
        return [];
    const to = e.toDate || e.fromDate;
    if (!isDayKey(e.fromDate) || !isDayKey(to))
        throw new Error('Dates must be yyyy-MM-dd.');
    if (to < e.fromDate)
        throw new Error('The last day is before the first day.');
    const open = exports.OPEN_DAY_KINDS.includes(kind);
    const out = [];
    for (let day = e.fromDate; day <= to; day = addDaysToKey(day, 1)) {
        if (out.length >= exports.MAX_CALENDAR_RANGE_DAYS)
            throw new Error(`A calendar period can cover at most ${exports.MAX_CALENDAR_RANGE_DAYS} days.`);
        out.push(Object.assign(Object.assign({ schoolId: e.schoolId, dateStr: day, kind, attendance: open ? 'open' : 'closed' }, (open ? {
            classIds: e.classIds && e.classIds.length ? [...e.classIds] : null,
            services: { canteen: ((_a = e.services) === null || _a === void 0 ? void 0 : _a.canteen) === true, transport: ((_b = e.services) === null || _b === void 0 ? void 0 : _b.transport) === true },
        } : {})), { reason: e.reason || '', eventId: e.eventId, updatedBy: e.updatedBy }));
    }
    return out;
}
//# sourceMappingURL=school-calendar.js.map