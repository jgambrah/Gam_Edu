import { collection, doc, getDoc, getDocs, limit, query, where, type Firestore } from 'firebase/firestore';
import type { StudentKeyFinder } from '@/lib/student-identity';

/** Client-SDK finder for verifiedFinancialKeys: which students of the school carry a given identifier. */
export function clientStudentFinder(firestore: Firestore, schoolId: string): StudentKeyFinder {
  return async (field, key) => {
    if (field === 'id') {
      const s = await getDoc(doc(firestore, 'students', key));
      return s.exists() && (s.data() as any)?.schoolId === schoolId ? [String((s.data() as any)?.uid || s.id)] : [];
    }
    const snap = await getDocs(query(collection(firestore, 'students'), where('schoolId', '==', schoolId), where(field, '==', key), limit(2)));
    return snap.docs.map(d => String((d.data() as any)?.uid || d.id));
  };
}
