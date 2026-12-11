/**
 * calendar-readiness-report.ts — READ-ONLY (only `.get()` calls). Run BEFORE deploying the attendance-date and
 * daily-levy rules: lists, per school, whether those rules would refuse registers unexpectedly
 * (src/lib/calendar-readiness.ts). It reads only term-date fields and calendar-event dates — no financial
 * records, no personal data.
 *
 *   Default : counts by status, plus each school id with its blocking/warning codes (console).
 *   Usage   : npx tsx scripts/calendar-readiness-report.ts [--today=yyyy-MM-dd]
 *   Emulator: set FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 first (synthetic data).
 *
 * Production use needs the owner's approval (it reads school profiles of every school).
 */
import * as dotenv from 'dotenv';
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { calendarReadiness } from '../src/lib/calendar-readiness';

dotenv.config();
if (!getApps().length) {
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  initializeApp(clientEmail && privateKey
    ? { credential: cert({ projectId: process.env.FIREBASE_PROJECT_ID, clientEmail, privateKey }) }
    : { projectId: process.env.FIREBASE_PROJECT_ID || 'demo-gam-edu' });
}
const db = getFirestore();
const todayArg = process.argv.find(a => a.startsWith('--today='))?.slice(8);
const today = todayArg || new Date().toISOString().slice(0, 10); // Ghana is UTC+0

const toKey = (v: any): string => {
  if (typeof v === 'string') return v.slice(0, 10);
  const ms = typeof v?.toMillis === 'function' ? v.toMillis() : typeof v?.seconds === 'number' ? v.seconds * 1000 : NaN;
  return Number.isFinite(ms) ? new Date(ms + 12 * 3600 * 1000).toISOString().slice(0, 10) : '';
};

async function main() {
  const fields = ['termStartDate', 'termEndDate', 'schoolWeekDays'];
  const [schools, settings, holidays, days] = await Promise.all([
    db.collection('schools').select(...fields).get(),
    db.collection('schoolSettings').select(...fields).get(),
    db.collection('school_calendar').where('type', '==', 'Holiday').select('schoolId', 'date').get(),
    db.collection('schoolCalendarDays').select('schoolId').get(),
  ]);
  const ids = new Set([...schools.docs.map(d => d.id), ...settings.docs.map(d => d.id)]);
  const school = new Map(schools.docs.map(d => [d.id, d.data()]));
  const setting = new Map(settings.docs.map(d => [d.id, d.data()]));
  const dayIds = new Set(days.docs.map(d => d.id));
  const unapplied = new Map<string, number>();
  holidays.docs.forEach(h => {
    const { schoolId, date } = h.data() as any;
    const k = toKey(date);
    if (schoolId && k && !dayIds.has(`${schoolId}_${k}`)) unapplied.set(schoolId, (unapplied.get(schoolId) || 0) + 1);
  });
  const counts = { ready: 0, attention: 0, blocking: 0 };
  for (const id of Array.from(ids).sort()) {
    const r = calendarReadiness({ school: school.get(id) || null, settings: setting.get(id) || null, today, unappliedLegacyHolidays: unapplied.get(id) || 0 });
    counts[r.status]++;
    if (r.status !== 'ready') console.log(`${r.status.padEnd(9)} ${id}  ${r.issues.filter(i => i.severity !== 'info').map(i => i.code).join(', ')}`);
  }
  console.log(`\nAs at ${today}: ${counts.ready} ready, ${counts.attention} need attention, ${counts.blocking} blocking (of ${ids.size} schools).`);
}
main().catch(e => { console.error(e); process.exit(1); });
