// Your web app's Firebase configuration with fail-closed Preview isolation (Section 6).
const PRODUCTION_FIREBASE_PROJECT_ID = 'gamedu-69888475-f5783';
const isVercelPreview = process.env.NEXT_PUBLIC_VERCEL_ENV === 'preview';

const resolvedProjectId = isVercelPreview
  ? (process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '')
  : (process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || PRODUCTION_FIREBASE_PROJECT_ID);

if (isVercelPreview && (!resolvedProjectId || resolvedProjectId === PRODUCTION_FIREBASE_PROJECT_ID)) {
  throw new Error(
    '[GAM EDU Preview Safety Guard] Refusing to start Vercel Preview against production Firebase project. Configure Preview-scoped NEXT_PUBLIC_FIREBASE_* env vars for an isolated non-production project (e.g. gam-sms-dev).',
  );
}

export const firebaseConfig = {
  apiKey: isVercelPreview
    ? (process.env.NEXT_PUBLIC_FIREBASE_API_KEY || '')
    : (process.env.NEXT_PUBLIC_FIREBASE_API_KEY || 'AIzaSyBwTYgwwcHA5C1UdHGBvhyVoE_-sULCyHI'),
  authDomain: isVercelPreview
    ? (process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || '')
    : (process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || 'gamedu-69888475-f5783.firebaseapp.com'),
  projectId: resolvedProjectId,
  storageBucket: isVercelPreview
    ? (process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || '')
    : (process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || 'gamedu-69888475-f5783.firebasestorage.app'),
  messagingSenderId: isVercelPreview
    ? (process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '')
    : (process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '667443968578'),
  appId: isVercelPreview
    ? (process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '')
    : (process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '1:667443968578:web:bfddf34703726808e60bdb'),
};
