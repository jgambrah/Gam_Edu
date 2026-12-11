import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { format } from 'date-fns';
import { schoolDayDateStrUtc, schoolDayStartUtcFromInstant } from '@/lib/attendance-date';
import { isDailyTransportSubscriber, shouldBillDailyCanteen } from '@/lib/billing-predicates';
import { applyHeldCreditAfterBillingServer } from '@/lib/credit-allocation-server';
import { currentTermFromProfile, type TermStamp } from '@/lib/term';
import { BILLING_PAUSE_DOC_PATH, isServicePausedOnDate, parseBillingPauses } from '@/lib/billing-pause';
import { parseTermId } from '@/lib/term';
import { academicDayStatus, calendarDayDocId, type CalendarDayRecord } from '@/lib/school-calendar';
import {
  decideDailyServiceCharges,
  isArrangementWellFormed,
  isFixedTermCovered,
  legacyTermlyServiceBillIds,
  rateAuditFields,
  termlyServiceBillId,
  type ServiceArrangement,
  type ServiceChargeDecision,
  type ServiceKind,
} from '@/lib/service-charging';

const isAlreadyExists = (e: any) => e?.code === 6 || e?.code === 'already-exists' || String(e?.message || '').toUpperCase().includes('ALREADY_EXISTS');

function fixedTermIds(service: ServiceKind, uid: string, termStamp: TermStamp): string[] {
  const parsed = parseTermId(termStamp.termId);
  return [termlyServiceBillId(service, uid, termStamp.termId), ...(parsed ? legacyTermlyServiceBillIds(service, uid, parsed.academicYear, parsed.termNumber) : [])];
}

/** Same inputs as the dashboard and Cloud Functions paths (see loadDailyChargeInputs in src/lib/billing.ts). */
async function loadDailyChargeInputsServer(db: FirebaseFirestore.Firestore, schoolId: string, dateStr: string, uids: string[], termStamp: TermStamp | null) {
  const warn = (what: string) => (e: unknown) => { console.warn(`Daily billing (server): could not read ${what}:`, e); return null; };
  const ids = termStamp ? uids.flatMap(uid => [...fixedTermIds('canteen', uid, termStamp), ...fixedTermIds('transport', uid, termStamp)]) : [];
  const [arrSnap, schoolSnap, settingsSnap, daySnap, fixedSnaps] = await Promise.all([
    db.collection('serviceArrangements').where('schoolId', '==', schoolId).where('status', '==', 'Approved').get().catch(warn('service arrangements')),
    db.collection('schools').doc(schoolId).get().catch(warn('school profile')),
    db.collection('schoolSettings').doc(schoolId).get().catch(warn('school settings')),
    db.collection('schoolCalendarDays').doc(calendarDayDocId(schoolId, dateStr)).get().catch(warn('calendar day')),
    (ids.length ? db.getAll(...ids.map(id => db.collection('financialRecords').doc(id))) : Promise.resolve([])).catch(warn('fixed-term bills')),
  ]);
  const arrangements = (arrSnap?.docs || []).map(d => ({ ...(d.data() as any), id: d.id }) as Partial<ServiceArrangement>).filter(isArrangementWellFormed);
  const profile: any = { ...(settingsSnap?.exists ? settingsSnap.data() : {}), ...(schoolSnap?.exists ? schoolSnap.data() : {}) };
  const day = daySnap?.exists ? (daySnap.data() as CalendarDayRecord) : null;
  let dayServices = { canteen: true, transport: true };
  try {
    dayServices = academicDayStatus(dateStr, {
      termStartDate: profile.termStartDate, termEndDate: profile.termEndDate, schoolWeekDays: profile.schoolWeekDays,
      day: day && Array.isArray(day.classIds) && day.classIds.length ? { ...day, classIds: null } : day,
    }).services;
  } catch (e) { warn('calendar status')(e); }
  const fixedTermBills = new Map<string, any>();
  (fixedSnaps || []).forEach(s => { if (s.exists) fixedTermBills.set(s.id, s.data()); });
  return { arrangements, dayServices, fixedTermBills };
}

/** Reads the school's current term from the school profile. Returns null if it isn't set. Never throws. */
export async function fetchCurrentTermStampServer(db: FirebaseFirestore.Firestore, schoolId: string): Promise<TermStamp | null> {
  try {
    const snap = await db.collection('schools').doc(schoolId).get();
    const stamp = currentTermFromProfile(snap.exists ? snap.data() : null);
    if (stamp) return stamp;
    const settings = await db.collection('schoolSettings').doc(schoolId).get();
    return currentTermFromProfile(settings.exists ? settings.data() : null);
  } catch (e) {
    console.warn('Could not read current term (server); bill will be stamped by the backfill instead:', e);
    return null;
  }
}

const DAILY_RATES = {
  CANTEEN: 0.00,
  BUS: 0.00,
};

interface BillingResult {
  success: boolean;
  message: string;
  amountBilled: number;
}

/**
 * Server-side implementation of billing a student for canteen and/or bus services when they attend school.
 * Uses admin SDK to perform writes.
 * PARITY NOTICE: Mirrored in `functions/src/daily-billing.ts` (isolated Cloud Functions package)
 * and verified by `src/lib/daily-billing.parity.test.ts`. Keep IDs, rates, and restore logic in sync.
 */
export async function billStudentForAttendanceServer(
  db: FirebaseFirestore.Firestore,
  student: any,
  attendanceDate: Date,
  schoolId: string,
  providedRates?: { canteen: number; transport: number },
  termStamp?: TermStamp | null,
  decisions?: Record<ServiceKind, ServiceChargeDecision>
): Promise<BillingResult> {
  try {
    if (!student || !student.uid || !schoolId) {
      return {
        success: false,
        message: 'Invalid student or school data',
        amountBilled: 0
      };
    }

    // NORMALIZE DATE: Canonical UTC midnight independent of server host timezone
    const normalizedUtcDate = schoolDayStartUtcFromInstant(attendanceDate);
    const dateStr = schoolDayDateStrUtc(attendanceDate);
    const displayDate = new Date(
      normalizedUtcDate.getUTCFullYear(),
      normalizedUtcDate.getUTCMonth(),
      normalizedUtcDate.getUTCDate(),
    );

    // 1. Check preferences (shared predicates with client billing & reconciliation), or the shared decision
    const shouldBillCanteen = decisions ? decisions.canteen.amount != null : shouldBillDailyCanteen(student);
    const shouldBillTransport = decisions ? decisions.transport.amount != null : isDailyTransportSubscriber(student);

    if (!shouldBillCanteen && !shouldBillTransport) {
      return {
        success: true,
        message: 'No daily services to bill (skipped Termly or None subscribers)',
        amountBilled: 0
      };
    }

    // 2. Resolve Rates
    const canteenRate = decisions ? (decisions.canteen.amount ?? 0) : (providedRates && providedRates.canteen !== undefined) 
      ? providedRates.canteen 
      : DAILY_RATES.CANTEEN;
      
    const transportRate = decisions ? (decisions.transport.amount ?? 0) : (providedRates && providedRates.transport !== undefined)
      ? providedRates.transport
      : DAILY_RATES.BUS;

    const batch = db.batch();
    let totalBilled = 0;
    const billedServices: string[] = [];
    // Every new bill carries termId + academicYear + term (see src/lib/term.ts).
    const stamp = termStamp === undefined ? await fetchCurrentTermStampServer(db, schoolId) : termStamp;
    const termFields = stamp ? { ...stamp, isArchived: false } : { isArchived: false };

    // SAFETY: never overwrite a bill that already exists for this day (a repeat scan used to reset a
    // paid bill back to amountPaid 0 / Unpaid). If the check itself fails, billing continues as before.
    const canteenRecordId = `canteen-${student.uid}-${dateStr}`;
    const transportRecordId = `transport-${student.uid}-${dateStr}`;
    const alreadyBilled = new Set<string>();
    // Bills voided by an earlier absence correction are restored (not skipped, not overwritten).
    const voided = new Map<string, any>();
    try {
      const [cSnap, tSnap] = await db.getAll(
        db.collection('financialRecords').doc(canteenRecordId),
        db.collection('financialRecords').doc(transportRecordId)
      );
      for (const s of [cSnap, tSnap]) {
        if (!s.exists) continue;
        if ((s.data() as any)?.voided) voided.set(s.id, s.data());
        else alreadyBilled.add(s.id);
      }
    } catch (checkErr) {
      console.warn('Existing-bill check failed (server); continuing with billing:', checkErr);
    }

    const restoreVoided = (prev: any, rate: number) => {
      const paid = Number(prev?.amountPaid) || 0;
      const waiver = Number(prev?.originalWaiverAmount ?? prev?.waiverAmount) || 0;
      // The amount incurred on that day is restored, not today's rate (a later rate change never reprices it).
      const original = Number(prev?.originalBilledAmount);
      if (Number.isFinite(original) && original > 0) rate = original;
      return {
        billedAmount: rate,
        waiverAmount: waiver,
        voided: false,
        voidReason: null,
        restoredAt: FieldValue.serverTimestamp(),
        status: rate - paid - waiver <= 0.001 ? 'Paid' : 'Unpaid',
      };
    };

    // 3. Process Canteen Bill (Using Deterministic ID)
    if (shouldBillCanteen && canteenRate > 0 && voided.has(canteenRecordId)) {
      batch.update(db.collection('financialRecords').doc(canteenRecordId), restoreVoided(voided.get(canteenRecordId), canteenRate));
      totalBilled += canteenRate;
      billedServices.push('Canteen');
    } else if (shouldBillCanteen && canteenRate > 0 && !alreadyBilled.has(canteenRecordId)) {
      const canteenRef = db.collection('financialRecords').doc(canteenRecordId);
      
      // create(), never set(): a bill created meanwhile by another device or a payment on it is never overwritten.
      batch.create(canteenRef, {
        studentId: student.uid,
        studentName: `${student.firstName} ${student.lastName}`,
        classId: student.classId || '',
        type: 'Canteen Fee (Daily)',
        description: `Canteen - ${format(displayDate, 'PPP')}`,
        billedAmount: canteenRate,
        ...(decisions ? rateAuditFields(decisions.canteen) : {}),
        amountPaid: 0,
        waiverAmount: 0,
        status: 'Unpaid',
        dueDate: Timestamp.fromDate(normalizedUtcDate),
        createdAt: FieldValue.serverTimestamp(),
        schoolId: schoolId,
        ...termFields,
      });
      totalBilled += canteenRate;
      billedServices.push('Canteen');
    }

    // 4. Process Transport Bill (Using Deterministic ID)
    if (shouldBillTransport && transportRate > 0 && voided.has(transportRecordId)) {
      batch.update(db.collection('financialRecords').doc(transportRecordId), restoreVoided(voided.get(transportRecordId), transportRate));
      totalBilled += transportRate;
      billedServices.push('Transport');
    } else if (shouldBillTransport && transportRate > 0 && !alreadyBilled.has(transportRecordId)) {
      const transportRef = db.collection('financialRecords').doc(transportRecordId);
      
      batch.create(transportRef, {
        studentId: student.uid,
        studentName: `${student.firstName} ${student.lastName}`,
        classId: student.classId || '',
        type: 'Transport Fee (Daily)',
        description: `Transport - ${format(displayDate, 'PPP')}`,
        billedAmount: transportRate,
        ...(decisions ? rateAuditFields(decisions.transport) : {}),
        amountPaid: 0,
        waiverAmount: 0,
        status: 'Unpaid',
        dueDate: Timestamp.fromDate(normalizedUtcDate),
        createdAt: FieldValue.serverTimestamp(),
        schoolId: schoolId,
        ...termFields,
      });
      totalBilled += transportRate;
      billedServices.push('Transport');
    }

    if (billedServices.length > 0) {
      try {
        await batch.commit();
      } catch (e: any) {
        if (!isAlreadyExists(e)) throw e;
        return { success: true, message: 'Already billed for this day (recorded by another device)', amountBilled: 0 };
      }
      // Apply any credit the student is holding (e.g. prepaid the week). Never throws.
      const credited = await applyHeldCreditAfterBillingServer(db, schoolId, student);
      return {
        success: true,
        message: `Billed GHS ${totalBilled.toFixed(2)} for ${billedServices.join(' and ')}${credited > 0 ? ` (GHS ${credited.toFixed(2)} paid from credit)` : ''}`,
        amountBilled: totalBilled
      };
    }

    return {
      success: true,
      message: 'No bills generated (rates are 0 or student already billed)',
      amountBilled: 0
    };

  } catch (error: any) {
    console.error('Billing error (server):', error);
    return {
      success: false,
      message: `Billing failed: ${error.message}`,
      amountBilled: 0
    };
  }
}

/**
 * Main server-side billing function called when processing attendance batches.
 */
export async function billMultipleStudentsServer(
  db: FirebaseFirestore.Firestore,
  students: any[],
  attendanceDate: Date,
  schoolId: string
): Promise<{
  successful: number;
  failed: number;
  totalBilled: number;
  errors: string[];
}> {
  if (!students.length || !schoolId) {
    return { successful: 0, failed: 0, totalBilled: 0, errors: [] };
  }

  const normalizedUtcDate = schoolDayStartUtcFromInstant(attendanceDate);
  const dateStr = schoolDayDateStrUtc(attendanceDate);
  const displayDate = new Date(
    normalizedUtcDate.getUTCFullYear(),
    normalizedUtcDate.getUTCMonth(),
    normalizedUtcDate.getUTCDate(),
  );

  // 1. Run all setup reads in parallel (canteen rates, routes, current term, existing daily bills)
  const billRefs = students.flatMap(st =>
    st?.uid
      ? [
          db.collection('financialRecords').doc(`canteen-${st.uid}-${dateStr}`),
          db.collection('financialRecords').doc(`transport-${st.uid}-${dateStr}`),
        ]
      : []
  );

  const [canteenSettingsSnap, routesSnap, termStamp, existingSnaps, pausesSnap] = await Promise.all([
    db.collection('schoolSettings').doc(schoolId).collection('rates').doc('canteen').get(),
    db.collection('routes').where('schoolId', '==', schoolId).get(),
    fetchCurrentTermStampServer(db, schoolId),
    billRefs.length > 0 ? db.getAll(...billRefs) : Promise.resolve([]),
    // Director billing pause (kitchen closed, buses off the road...): attendance counts, billing is skipped.
    db.collection('schoolSettings').doc(schoolId).collection(BILLING_PAUSE_DOC_PATH[0]).doc(BILLING_PAUSE_DOC_PATH[1]).get()
      .catch(() => null),
  ]);

  const pauses = pausesSnap?.exists ? parseBillingPauses(pausesSnap.data()) : [];
  const canteenPaused = isServicePausedOnDate(pauses, dateStr, 'canteen');
  const transportPaused = isServicePausedOnDate(pauses, dateStr, 'transport');
  if (canteenPaused && transportPaused) {
    return { successful: students.length, failed: 0, totalBilled: 0, errors: [] };
  }

  const canteenData = canteenSettingsSnap.data();
  const chargeInputs = await loadDailyChargeInputsServer(db, schoolId, dateStr, students.map(s => s?.uid).filter(Boolean), termStamp);

  const studentToTransportRateMap = new Map<string, number>();
  routesSnap.docs.forEach(d => {
    const data = d.data();
    const dailyRate = Number(data.dailyRate) || 0;
    data.stops?.forEach((stop: any) => {
      stop.assignedStudentIds?.forEach((sid: string) => {
        studentToTransportRateMap.set(sid, dailyRate);
      });
    });
  });

  const existingBillIds = new Set<string>();
  const voidedBills = new Map<string, any>();
  for (const s of existingSnaps) {
    if (!s.exists) continue;
    if ((s.data() as any)?.voided) voidedBills.set(s.id, s.data());
    else existingBillIds.add(s.id);
  }

  const termFields = termStamp ? { ...termStamp, isArchived: false } : { isArchived: false };
  const formattedDate = format(displayDate, 'PPP');
  const dueTimestamp = Timestamp.fromDate(normalizedUtcDate);

  const restoreVoided = (prev: any, rate: number) => {
    const paid = Number(prev?.amountPaid) || 0;
    const waiver = Number(prev?.originalWaiverAmount ?? prev?.waiverAmount) || 0;
    // The amount incurred on that day is restored, not today's rate (a later rate change never reprices it).
    const original = Number(prev?.originalBilledAmount);
    if (Number.isFinite(original) && original > 0) rate = original;
    return {
      billedAmount: rate,
      waiverAmount: waiver,
      voided: false,
      voidReason: null,
      restoredAt: FieldValue.serverTimestamp(),
      status: rate - paid - waiver <= 0.001 ? 'Paid' : 'Unpaid',
    };
  };

  type PlannedWrite =
    | { kind: 'set'; ref: FirebaseFirestore.DocumentReference; data: Record<string, any> }
    | { kind: 'update'; ref: FirebaseFirestore.DocumentReference; data: Record<string, any> };
  type PlannedStudent = { student: any; writes: PlannedWrite[]; amountBilled: number; rates: { canteen: number; transport: number }; decision: Record<ServiceKind, ServiceChargeDecision> };

  let successful = 0;
  let failed = 0;
  let totalBilled = 0;
  const errors: string[] = [];
  const planned: PlannedStudent[] = [];

  for (const student of students) {
    if (!student || !student.uid) {
      failed++;
      errors.push(`${student?.firstName || 'Student'}: Invalid student or school data`);
      continue;
    }

    // One shared decision (src/lib/service-charging.ts): method, rate hierarchy, calendar, pause, fixed-term cover.
    const covered = (service: ServiceKind) => !!termStamp && isFixedTermCovered(chargeInputs.fixedTermBills, fixedTermIds(service, student.uid, termStamp));
    const decision = decideDailyServiceCharges(student, {
      dayKey: dateStr,
      arrangements: chargeInputs.arrangements,
      rates: {
        canteen: canteenData || null,
        route: studentToTransportRateMap.has(student.uid) ? { dailyRate: studentToTransportRateMap.get(student.uid) } : null,
      },
      dayServices: chargeInputs.dayServices,
      paused: { canteen: canteenPaused, transport: transportPaused },
      fixedTermCovered: { canteen: covered('canteen'), transport: covered('transport') },
    });
    const shouldBillCanteen = decision.canteen.amount != null;
    const shouldBillTransport = decision.transport.amount != null;
    if (!shouldBillCanteen && !shouldBillTransport) {
      successful++;
      continue;
    }
    const canteenRate = decision.canteen.amount ?? 0;
    const transportRate = decision.transport.amount ?? 0;

    const canteenRecordId = `canteen-${student.uid}-${dateStr}`;
    const transportRecordId = `transport-${student.uid}-${dateStr}`;
    const writes: PlannedWrite[] = [];
    let studentBilled = 0;

    if (shouldBillCanteen && canteenRate > 0 && voidedBills.has(canteenRecordId)) {
      writes.push({
        kind: 'update',
        ref: db.collection('financialRecords').doc(canteenRecordId),
        data: restoreVoided(voidedBills.get(canteenRecordId), canteenRate),
      });
      studentBilled += canteenRate;
    } else if (shouldBillCanteen && canteenRate > 0 && !existingBillIds.has(canteenRecordId)) {
      writes.push({
        kind: 'set',
        ref: db.collection('financialRecords').doc(canteenRecordId),
        data: {
          studentId: student.uid,
          studentName: `${student.firstName} ${student.lastName}`,
          classId: student.classId || '',
          type: 'Canteen Fee (Daily)',
          description: `Canteen - ${formattedDate}`,
          billedAmount: canteenRate,
          ...rateAuditFields(decision.canteen),
          amountPaid: 0,
          waiverAmount: 0,
          status: 'Unpaid',
          dueDate: dueTimestamp,
          createdAt: FieldValue.serverTimestamp(),
          schoolId,
          ...termFields,
        },
      });
      studentBilled += canteenRate;
    }

    if (shouldBillTransport && transportRate > 0 && voidedBills.has(transportRecordId)) {
      writes.push({
        kind: 'update',
        ref: db.collection('financialRecords').doc(transportRecordId),
        data: restoreVoided(voidedBills.get(transportRecordId), transportRate),
      });
      studentBilled += transportRate;
    } else if (shouldBillTransport && transportRate > 0 && !existingBillIds.has(transportRecordId)) {
      writes.push({
        kind: 'set',
        ref: db.collection('financialRecords').doc(transportRecordId),
        data: {
          studentId: student.uid,
          studentName: `${student.firstName} ${student.lastName}`,
          classId: student.classId || '',
          type: 'Transport Fee (Daily)',
          description: `Transport - ${formattedDate}`,
          billedAmount: transportRate,
          ...rateAuditFields(decision.transport),
          amountPaid: 0,
          waiverAmount: 0,
          status: 'Unpaid',
          dueDate: dueTimestamp,
          createdAt: FieldValue.serverTimestamp(),
          schoolId,
          ...termFields,
        },
      });
      studentBilled += transportRate;
    }

    if (writes.length > 0) {
      planned.push({ student, writes, amountBilled: studentBilled, rates: { canteen: canteenRate, transport: transportRate }, decision });
    } else {
      successful++;
    }
  }

  // 2. Commit all planned writes in batches of at most 200 ops
  const MAX_OPS_PER_BATCH = 200;
  const batches: PlannedStudent[][] = [];
  let currentGroup: PlannedStudent[] = [];
  let currentOps = 0;
  for (const item of planned) {
    if (currentGroup.length > 0 && currentOps + item.writes.length > MAX_OPS_PER_BATCH) {
      batches.push(currentGroup);
      currentGroup = [];
      currentOps = 0;
    }
    currentGroup.push(item);
    currentOps += item.writes.length;
  }
  if (currentGroup.length > 0) batches.push(currentGroup);

  const studentsToApplyCredit: any[] = [];

  for (const group of batches) {
    const batch = db.batch();
    for (const item of group) {
      for (const w of item.writes) {
        // create(), never set(): a bill created meanwhile (another device, a payment on it) is never overwritten;
        // ALREADY_EXISTS fails the batch and each student is retried on their own below.
        if (w.kind === 'set') batch.create(w.ref, w.data);
        else batch.update(w.ref, w.data);
      }
    }

    try {
      await batch.commit();
      for (const item of group) {
        successful++;
        totalBilled += item.amountBilled;
        if (item.student?.hasAccountCredit) {
          studentsToApplyCredit.push(item.student);
        }
      }
    } catch (batchErr: any) {
      console.warn('Batched server daily billing commit failed; falling back to per-student billing:', batchErr);
      for (const item of group) {
        const result = await billStudentForAttendanceServer(db, item.student, attendanceDate, schoolId, item.rates, termStamp, item.decision);
        if (result.success) {
          successful++;
          totalBilled += result.amountBilled;
        } else {
          failed++;
          errors.push(`${item.student.firstName}: ${result.message}`);
        }
      }
    }
  }

  if (studentsToApplyCredit.length > 0) {
    await Promise.allSettled(
      studentsToApplyCredit.map(st => applyHeldCreditAfterBillingServer(db, schoolId, st))
    );
  }

  return { successful, failed, totalBilled, errors };
}
