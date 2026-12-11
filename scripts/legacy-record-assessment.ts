/**
 * legacy-record-assessment.ts — READ-ONLY (only `.get()` calls; nothing is written, moved or repaired).
 * Reports, per school, how bills can be attributed to students (BILL-17) and which attendance records carry no
 * schoolId and who owns them (BILL-27). Counts and totals only: no names, no record contents.
 *
 *   Usage    : npx tsx scripts/legacy-record-assessment.ts [--school=<schoolId>] [--financial] [--attendance]
 *   Emulator : FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 (synthetic data) — the default and the only mode allowed
 *              without the explicit --owner-approved-production flag.
 *
 * NOT authorised against production in WS-02. Production use needs the owner's written approval, because it reads
 * every bill and attendance record of the schools it covers.
 */
import * as dotenv from 'dotenv';
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { assessAttendanceOwnership, assessFinancialIdentity } from '../src/lib/legacy-record-assessment';

dotenv.config();
const arg = (name: string) => process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const flag = (name: string) => process.argv.includes(`--${name}`);
if (!process.env.FIRESTORE_EMULATOR_HOST && !flag('owner-approved-production')) {
  console.error('Refusing to run: FIRESTORE_EMULATOR_HOST is not set. This assessment is emulator-only unless the owner approves a production run.');
  process.exit(2);
}
if (!getApps().length) {
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  initializeApp(clientEmail && privateKey && !process.env.FIRESTORE_EMULATOR_HOST
    ? { credential: cert({ projectId: process.env.FIREBASE_PROJECT_ID, clientEmail, privateKey }) }
    : { projectId: process.env.FIREBASE_PROJECT_ID || 'demo-gam-edu' });
}
const db = getFirestore();
const only = arg('school');
const doFinancial = flag('financial') || !flag('attendance');
const doAttendance = flag('attendance') || !flag('financial');

async function main() {
  const studentsSnap = await (only ? db.collection('students').where('schoolId', '==', only) : db.collection('students'))
    .select('schoolId', 'uid', 'studentId', 'admissionNo', 'admissionNumber').get();
  const students = studentsSnap.docs.map(d => ({ id: d.id, ...(d.data() as any) }));
  const schools = only ? [only] : Array.from(new Set(students.map(s => s.schoolId).filter(Boolean))).sort();

  if (doFinancial) {
    console.log('Financial identity (current records): canonical | legacy-unique | ambiguous | unmatched  (count / outstanding GH₵)');
    for (const sid of schools) {
      const recs = await db.collection('financialRecords').where('schoolId', '==', sid)
        .select('schoolId', 'studentId', 'studentUid', 'uid', 'admissionNumber', 'admissionNo', 'billedAmount', 'amountPaid', 'waiverAmount', 'status', 'isArchived').get();
      const a = assessFinancialIdentity(sid, students.filter(s => s.schoolId === sid), recs.docs.map(d => ({ id: d.id, ...(d.data() as any) })));
      const f = (x: { count: number; outstanding: number }) => `${x.count}/${x.outstanding.toFixed(2)}`;
      console.log(`${sid}  ${f(a.canonical)} | ${f(a.legacyUnique)} | ${f(a.ambiguous)} | ${f(a.unmatched)}  (students with legacy-numbered records: ${a.studentsAffected})`);
    }
  }
  if (doAttendance) {
    const [att, classes] = await Promise.all([
      db.collection('attendance').select('schoolId', 'studentId', 'classId').get(),
      db.collection('classes').select('schoolId').get(),
    ]);
    const studentSchool = new Map<string, string>();
    students.forEach(s => { if (s.schoolId) { studentSchool.set(s.id, s.schoolId); if (s.uid) studentSchool.set(s.uid, s.schoolId); } });
    const classSchool = new Map(classes.docs.map(d => [d.id, String((d.data() as any).schoolId || '')] as [string, string]).filter(([, v]) => v));
    const a = assessAttendanceOwnership(att.docs.map(d => d.data()), studentSchool, classSchool);
    console.log(`\nAttendance: ${a.records} records, ${a.withSchoolId} with schoolId; legacy owned via student ${a.legacyOwnedViaStudent}, via class ${a.legacyOwnedViaClass}; conflicting ${a.legacyConflicting}; unowned ${a.legacyUnowned}.`);
    Object.entries(a.bySchool).filter(([k]) => !only || k === only).forEach(([k, v]) => console.log(`  ${k}: ${v} legacy record(s)`));
  }
}
main().catch(e => { console.error(e); process.exit(1); });
