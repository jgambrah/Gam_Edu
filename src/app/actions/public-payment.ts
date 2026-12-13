'use server';

import { getFirestore } from 'firebase-admin/firestore';
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { isInactiveFinancialRecord } from '@/lib/financial-lifecycle';
import { maskStudentNamePublic, verifyPaymentLinkToken } from '@/lib/paystack-posting-service';

function getAdminApp() {
  const existingApp = getApps().find(app => app.name === 'admin');
  if (existingApp) return existingApp;
  
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKeyRaw = process.env.FIREBASE_PRIVATE_KEY;

  if (!projectId || !clientEmail || !privateKeyRaw) {
    throw new Error("Missing Firebase Admin credentials in environment variables.");
  }

  return initializeApp({
    credential: cert({
      projectId,
      clientEmail,
      privateKey: privateKeyRaw.replace(/\\n/g, '\n'),
    }),
  }, 'admin');
}

export async function getPublicInvoiceDetails(recordId: string) {
  try {
    const db = getFirestore(getAdminApp());
    
    // 1. Fetch Financial Record
    const recordDoc = await db.collection('financialRecords').doc(recordId).get();
    if (!recordDoc.exists) return { success: false, error: "Invoice not found." };
    const recordData = recordDoc.data();
    if (recordData?.isArchived === true) {
        return { success: false, error: "This bill belongs to a closed term. Its balance was carried into the current term; please use the latest bill." };
    }
    if (isInactiveFinancialRecord(recordData)) {
        return { success: false, error: "This invoice is no longer active." };
    }

    // 2. Fetch School Settings for Branding & Paystack Keys
    const schoolDoc = await db.collection('schoolSettings').doc(recordData?.schoolId).get();
    const schoolData = schoolDoc.data();

    if (!schoolData?.enablePaystack || !schoolData?.paystackPubKey) {
        return { success: false, error: "Online payments are not enabled for this school." };
    }

    const balance = (recordData?.billedAmount || 0) - (recordData?.amountPaid || 0) - (recordData?.waiverAmount || 0);

    return { 
        success: true, 
        invoice: {
            id: recordDoc.id,
            description: recordData?.description,
            // PAY-009: Minimize publicly displayed student information on unauthenticated links
            studentName: maskStudentNamePublic(recordData?.studentName || 'Student'),
            studentId: recordData?.studentId,
            balance: balance,
            status: recordData?.status
        },
        school: {
            id: recordData?.schoolId,
            name: schoolData?.name,
            logoUrl: schoolData?.logoUrl || null,
            primaryColor: schoolData?.brandColor || '#2563eb',
            paystackPubKey: schoolData?.paystackPubKey
        }
    };
  } catch (error: any) {
    console.error("Public Fetch Error:", error);
    return { success: false, error: "System error retrieving invoice." };
  }
}

/**
 * Retrieve a signed, expiring transaction-specific payment request for `/pay/req/[token]`
 * (PAY-007 Private Checkout Isolation + PAY-009 Signed Payment Links).
 */
export async function getSignedPaymentRequestDetails(token: string) {
  try {
    const verified = verifyPaymentLinkToken(token);
    if (!verified.valid) {
      return {
        success: false,
        error: verified.reason === 'expired'
          ? 'This payment link has expired. Please request a fresh link from the school Accounts Office.'
          : 'Invalid payment link.',
      };
    }

    const db = getFirestore(getAdminApp());
    const [reqSnap, settingsSnap] = await Promise.all([
      db.collection('paymentRequests').doc(verified.reference).get(),
      db.collection('schoolSettings').doc(verified.schoolId).get(),
    ]);
    if (!reqSnap.exists) return { success: false, error: 'Payment request not found.' };
    const reqData = reqSnap.data() as any;
    if (String(reqData.schoolId || '') !== verified.schoolId) {
      return { success: false, error: 'Invalid school payment request.' };
    }
    const schoolData = settingsSnap.data() || {};

    return {
      success: true,
      request: {
        reference: reqData.reference,
        studentLabel: maskStudentNamePublic(reqData.studentName || 'Student'),
        grossAmount: Number(reqData.grossAmount || 0),
        studentCreditAmount: Number(reqData.studentCreditAmount || reqData.grossAmount || 0),
        disclosedParentFee: Math.max(0, Number(reqData.grossAmount || 0) - Number(reqData.studentCreditAmount || reqData.grossAmount || 0)),
        feePolicy: reqData.feePolicy || 'school_borne',
        currency: 'GHS',
        providerStatus: reqData.providerStatus,
        postingStatus: reqData.postingStatus,
        authorizationUrl: reqData.authorizationUrl || null,
        expiresAt: reqData.expiresAt || verified.expiresAtIso,
      },
      school: {
        name: schoolData.name || 'School Accounts',
        logoUrl: schoolData.logoUrl || null,
        primaryColor: schoolData.brandColor || '#2563eb',
      },
    };
  } catch (error: any) {
    console.error('Signed payment request fetch error:', error);
    return { success: false, error: 'Could not retrieve payment request.' };
  }
}
