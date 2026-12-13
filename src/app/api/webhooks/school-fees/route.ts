import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { NotificationService } from '@/lib/notification-service';
import { getSchoolSecrets } from '@/lib/school-secrets';
import { postVerifiedPaystackPayment } from '@/lib/paystack-posting-service';

/**
 * Initializes and returns the Firebase Admin App instance.
 */
function getAdminApp() {
  const existingApp = getApps().find(app => app.name === 'admin');
  if (existingApp) return existingApp;
  
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error("Missing Firebase Admin credentials in environment variables.");
  }

  return initializeApp({
    credential: cert({
      projectId,
      clientEmail,
      privateKey,
    }),
  }, 'admin');
}

/**
 * Webhook handler for institutional school fee payments via Paystack.
 * Dynamically retrieves school-specific secret keys for signature verification.
 */
export async function POST(req: NextRequest) {
  try {
    const text = await req.text();
    if (!text) {
        return NextResponse.json({ error: 'Empty body' }, { status: 400 });
    }

    let body;
    try {
        body = JSON.parse(text);
    } catch (e) {
        return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
    }

    const event = body.event;
    const data = body.data;

    // 1. Filter for supported payment types
    if (event === 'charge.success') {
      const paymentType = data.metadata?.type;

      if (paymentType === 'school_fee_payment') {
        const { schoolId, studentId } = data.metadata || {};
        
        if (!schoolId || !studentId) {
            console.error(`Webhook error: Missing schoolId or studentId metadata for fee payment.`);
            return NextResponse.json({ error: 'Incomplete metadata' }, { status: 400 });
        }

        const adminApp = getAdminApp();
        const db = getFirestore(adminApp);

        // 2. Fetch the specific School's Secret Key from Firestore (Tenant isolation)
        const secret = (await getSchoolSecrets(db, schoolId)).paystackSecKey;

        if (!secret) {
          console.error(`Webhook failed: No secret key found for school ${schoolId}`);
          return NextResponse.json({ error: 'Tenant configuration error' }, { status: 400 });
        }

        // 3. Verify Signature using the SCHOOL'S secret key
        const hash = crypto.createHmac('sha512', secret).update(text).digest('hex');
        const signature = req.headers.get('x-paystack-signature');

        if (hash !== signature) {
          console.error(`Webhook failed: Invalid signature for school ${schoolId}`);
          return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
        }

        // 4. Delegate to the single authoritative Paystack posting engine (PAY-001..PAY-004)
        const outcome = await postVerifiedPaystackPayment({
          db,
          schoolId,
          paystackData: data,
          source: 'webhook',
        });

        if (outcome.alreadyProcessed) {
          console.log(`Webhook: payment ${data.reference} was already recorded; ignoring repeat delivery.`);
          return NextResponse.json({ status: 'already_processed' }, { status: 200 });
        }

        console.log(`✅ Successfully processed online payment ${data.reference} for Student ${studentId} in School ${schoolId} (Receipt: ${outcome.receiptId})`);
      } else if (paymentType === 'wallet_topup') {
        const { schoolId, studentId, parentId, parentName } = data.metadata || {};
        
        if (!schoolId || !studentId) {
            console.error(`Webhook error: Missing metadata for wallet top-up.`);
            return NextResponse.json({ error: 'Incomplete metadata' }, { status: 400 });
        }

        const adminApp = getAdminApp();
        const db = getFirestore(adminApp);

        // Fetch School's Secret Key
        const secret = (await getSchoolSecrets(db, schoolId)).paystackSecKey;

        if (!secret) {
          console.error(`Webhook failed: No secret key found for school ${schoolId}`);
          return NextResponse.json({ error: 'Tenant configuration error' }, { status: 400 });
        }

        // Verify Signature
        const hash = crypto.createHmac('sha512', secret).update(text).digest('hex');
        const signature = req.headers.get('x-paystack-signature');

        if (hash !== signature) {
          console.error(`Webhook failed: Invalid signature for school ${schoolId}`);
          return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
        }

        // Fetch student profile to get name
        const studentDoc = await db.collection('students').doc(studentId).get();
        if (!studentDoc.exists) {
          console.error(`Webhook failed: Student ${studentId} not found.`);
          return NextResponse.json({ error: 'Student not found' }, { status: 404 });
        }
        const studentData = studentDoc.data()!;
        const studentName = `${studentData.firstName || ''} ${studentData.lastName || ''}`.trim() || 'Student';
        const amountFromPaystack = data.amount / 100;

        // Perform Wallet Topup in a transaction
        const walletEventRef = db.collection('paystackEvents').doc(String(data.reference));
        const transactionResult = await db.runTransaction(async (t) => {
          const walletRef = db.collection('student_wallets').doc(studentId);
          const [walletEventSnap, walletSnap] = await Promise.all([t.get(walletEventRef), t.get(walletRef)]);
          if (walletEventSnap.exists) return { balance: walletSnap.data()?.balance || 0, duplicate: true };

          let currentBalance = 0;
          if (walletSnap.exists) {
            currentBalance = walletSnap.data()?.balance || 0;
          }

          const newBalance = currentBalance + amountFromPaystack;

          t.set(walletRef, {
            id: studentId,
            studentId,
            studentName,
            schoolId,
            balance: newBalance,
            updatedAt: new Date(),
          }, { merge: true });

          const transactionRef = db.collection('wallet_transactions').doc();
          t.set(transactionRef, {
            id: transactionRef.id,
            studentId,
            schoolId,
            amount: amountFromPaystack,
            type: 'Credit',
            description: `Momo Pocket Money Refill (Ref: ${data.reference})`,
            reference: data.reference,
            recordedById: parentId || 'SYSTEM',
            recordedByName: parentName || 'Parent Online',
            timestamp: new Date(),
          });
          t.set(walletEventRef, { reference: data.reference, type: 'wallet_topup', schoolId, studentId, amount: amountFromPaystack, processedAt: new Date() });

          return { balance: newBalance, duplicate: false };
        });
        if ((transactionResult as any).duplicate) {
          console.log(`Webhook: wallet top-up ${data.reference} was already recorded; ignoring repeat delivery.`);
          return NextResponse.json({ status: 'already_processed' }, { status: 200 });
        }

        // Trigger Wallet Event Notification
        try {
          await NotificationService.triggerWalletTransactionEvent(
            db,
            studentId,
            studentName,
            schoolId,
            {
              amount: amountFromPaystack,
              type: 'Credit',
              description: `Momo Pocket Money Refill (Ref: ${data.reference})`,
              reference: data.reference,
              balance: transactionResult.balance,
              recordedByName: parentName || 'Parent Online',
            }
          );
        } catch (err) {
          console.error('Failed to trigger wallet top-up notification:', err);
        }

        console.log(`✅ Successfully processed wallet top-up payment for Student ${studentId} in School ${schoolId}`);
      }
    }

    return NextResponse.json({ status: 'success' }, { status: 200 });

  } catch (error: any) {
    console.error('Webhook processing error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
