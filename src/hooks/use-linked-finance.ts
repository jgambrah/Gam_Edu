'use client';
/**
 * The signed-in parent's (or student's) linked children and their verified financial records, from the server
 * (BILL-17, BILL-26). `failed` means the records could not be confirmed: callers must show the balance as not final.
 */
import { useEffect, useState } from 'react';
import { Timestamp } from 'firebase/firestore';
import { useUser } from '@/firebase';
import { getLinkedFinanceAction } from '@/app/actions/parent-finance';
import type { LinkedFinance } from '@/lib/parent-finance-server';

export function revive(v: any): any {
  if (v == null) return v;
  if (Array.isArray(v)) return v.map(revive);
  if (typeof v === 'object') {
    if (typeof v.__ms === 'number' && Object.keys(v).length === 1) return Timestamp.fromMillis(v.__ms);
    const o: any = {};
    for (const [k, x] of Object.entries(v)) o[k] = revive(x);
    return o;
  }
  return v;
}

export function useLinkedFinance(enabled: boolean, refreshKey = '') {
  const { user } = useUser();
  const [data, setData] = useState<LinkedFinance | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!enabled || !user) { setData(null); return; }
    let live = true;
    setLoading(true);
    user.getIdToken()
      .then(t => getLinkedFinanceAction(t))
      .then(res => {
        if (!live) return;
        if (res.ok) { setData(revive(res.data)); setFailed(false); } else { setData(null); setFailed(true); }
      })
      .catch(() => { if (live) { setData(null); setFailed(true); } })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [enabled, user, refreshKey]);
  return { data, failed, loading };
}
