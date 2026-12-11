'use client';

/**
 * Individual canteen / transport arrangements for one student: individual rate, discount, exemption, or a
 * different charging method (daily instead of termly or the reverse), each with start and optional end dates.
 *
 * Finance staff REQUEST an arrangement (status Pending). Only the Director (or super-admin) approves, rejects,
 * ends or revokes one — the same authority as fee waivers — and the Firestore rules enforce this. Approved
 * terms are never edited: a change is a new arrangement, so the history of what applied when is kept. Bills
 * already created are never repriced.
 */
import { useMemo, useState } from 'react';
import { addDoc, collection, doc, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { BadgePercent, Loader2 } from 'lucide-react';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { useRole } from '@/context/role-context';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { schoolTodayDateStr } from '@/lib/attendance-date';
import {
  arrangementDraftProblems,
  overlappingArrangements,
  type ArrangementMethod,
  type ServiceArrangement,
  type ServiceKind,
} from '@/lib/service-charging';

const APPROVER_ROLES = ['director', 'owner'];

export function canApproveArrangements(role: string | null | undefined): boolean {
  return APPROVER_ROLES.includes(String(role || '').toLowerCase());
}

const METHOD_TEXT: Record<ArrangementMethod, string> = { Daily: 'Daily', Term: 'Termly', Exempt: 'Exempt' };

export function describeArrangement(a: Partial<ServiceArrangement>): string {
  const what = a.method === 'Exempt'
    ? 'Exempt'
    : `${METHOD_TEXT[a.method as ArrangementMethod] || a.method}: ${a.rate != null ? `GH₵${Number(a.rate).toFixed(2)} ${a.method === 'Daily' ? 'per day' : 'per term'}` : a.discountPercent ? `${a.discountPercent}% off the standard rate` : 'standard rate'}`;
  return `${what} · from ${a.effectiveFrom}${a.effectiveTo ? ` to ${a.effectiveTo}` : ''}`;
}

export function ServiceArrangementsDialog({ student, schoolId }: { student: any; schoolId: string }) {
  const firestore = useFirestore();
  const { user } = useUser();
  const { role } = useRole();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const isApprover = canApproveArrangements(role);
  const studentId = student?.uid || student?.id;

  const q = useMemoFirebase(() => (firestore && open && schoolId && studentId)
    ? query(collection(firestore, 'serviceArrangements'), where('schoolId', '==', schoolId), where('studentId', '==', studentId))
    : null, [firestore, open, schoolId, studentId]);
  const { data } = useCollection<ServiceArrangement>(q);
  const list = useMemo(() => [...(data || [])].sort((a, b) => (b.effectiveFrom || '').localeCompare(a.effectiveFrom || '')), [data]);

  const [draft, setDraft] = useState<{ service: ServiceKind; method: ArrangementMethod; amountKind: 'rate' | 'discount' | 'standard'; amount: string; effectiveFrom: string; effectiveTo: string; reason: string }>(
    { service: 'canteen', method: 'Daily', amountKind: 'rate', amount: '', effectiveFrom: schoolTodayDateStr(), effectiveTo: '', reason: '' });

  const candidate: Partial<ServiceArrangement> = {
    studentId,
    service: draft.service,
    method: draft.method,
    effectiveFrom: draft.effectiveFrom,
    effectiveTo: draft.effectiveTo || null,
    reason: draft.reason,
    ...(draft.method !== 'Exempt' && draft.amountKind === 'rate' ? { rate: draft.amount === '' ? NaN : Number(draft.amount) } : {}),
    ...(draft.method !== 'Exempt' && draft.amountKind === 'discount' ? { discountPercent: draft.amount === '' ? NaN : Number(draft.amount) } : {}),
  };
  const problems = arrangementDraftProblems(candidate);

  async function submit() {
    if (!firestore || problems.length) return;
    const overlap = overlappingArrangements(list, { id: '', studentId, service: draft.service, effectiveFrom: draft.effectiveFrom, effectiveTo: draft.effectiveTo || null });
    if (isApprover && overlap.length) {
      toast({ variant: 'destructive', title: 'Overlapping arrangement', description: 'End the current arrangement first, so only one applies on any day.' });
      return;
    }
    setBusy('new');
    try {
      await addDoc(collection(firestore, 'serviceArrangements'), {
        ...candidate,
        schoolId,
        studentName: `${student?.firstName || ''} ${student?.lastName || ''}`.trim(),
        classId: student?.classId || '',
        status: isApprover ? 'Approved' : 'Pending',
        requestedBy: user?.uid || '',
        requestedAt: serverTimestamp(),
        ...(isApprover ? { approvedBy: user?.uid || '', approvedAt: serverTimestamp() } : {}),
      });
      toast({ title: isApprover ? 'Arrangement approved' : 'Sent for approval', description: isApprover ? 'It applies to charges from its start date.' : 'The Director must approve it before it applies.' });
      setDraft(d => ({ ...d, amount: '', reason: '' }));
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Could not save', description: e.message });
    } finally { setBusy(null); }
  }

  async function decide(a: ServiceArrangement, status: 'Approved' | 'Rejected') {
    if (!firestore) return;
    if (status === 'Approved' && overlappingArrangements(list, a).length) {
      toast({ variant: 'destructive', title: 'Overlapping arrangement', description: 'Another approved arrangement covers some of these dates. End it first.' });
      return;
    }
    setBusy(a.id);
    try {
      await updateDoc(doc(firestore, 'serviceArrangements', a.id), status === 'Approved'
        ? { status, approvedBy: user?.uid || '', approvedAt: serverTimestamp() }
        : { status, rejectedBy: user?.uid || '', rejectedAt: serverTimestamp() });
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Not allowed', description: e.message });
    } finally { setBusy(null); }
  }

  async function endOn(a: ServiceArrangement) {
    if (!firestore) return;
    const day = window.prompt('Last day this arrangement applies (yyyy-mm-dd):', schoolTodayDateStr());
    if (!day) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < a.effectiveFrom) {
      toast({ variant: 'destructive', title: 'Invalid date', description: `Use yyyy-mm-dd, on or after ${a.effectiveFrom}.` });
      return;
    }
    setBusy(a.id);
    try {
      await updateDoc(doc(firestore, 'serviceArrangements', a.id), { effectiveTo: day, endedBy: user?.uid || '', endedAt: serverTimestamp() });
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Not allowed', description: e.message });
    } finally { setBusy(null); }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-1.5" data-testid="service-arrangements-trigger">
          <BadgePercent className="h-4 w-4" /> Service rates
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Canteen and transport arrangements</DialogTitle>
          <DialogDescription>
            Individual rates, discounts and exemptions for {student?.firstName} {student?.lastName}. Without an approved
            arrangement the class or route rate applies, then the school rate. Charges already made are never changed.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2" data-testid="arrangement-list">
          {list.length === 0 && <p className="text-sm text-slate-500">No individual arrangements. Standard rates apply.</p>}
          {list.map(a => (
            <div key={a.id} className="flex flex-col gap-2 rounded-lg border p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="font-semibold capitalize">{a.service} <Badge variant={a.status === 'Approved' ? 'default' : 'secondary'} className="ml-1">{a.status}</Badge></div>
                <div className="text-slate-600">{describeArrangement(a)}</div>
                {a.reason && <div className="text-xs text-slate-500">Reason: {a.reason}</div>}
              </div>
              {isApprover && (
                <div className="flex gap-2">
                  {a.status === 'Pending' && <>
                    <Button size="sm" disabled={!!busy} onClick={() => decide(a, 'Approved')}>Approve</Button>
                    <Button size="sm" variant="outline" disabled={!!busy} onClick={() => decide(a, 'Rejected')}>Reject</Button>
                  </>}
                  {a.status === 'Approved' && !a.effectiveTo && <Button size="sm" variant="outline" disabled={!!busy} onClick={() => endOn(a)}>End…</Button>}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="mt-4 space-y-3 rounded-lg border bg-slate-50 p-3">
          <p className="text-sm font-semibold">{isApprover ? 'Add an arrangement' : 'Request an arrangement'}</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label>Service</Label>
              <Select value={draft.service} onValueChange={v => setDraft(d => ({ ...d, service: v as ServiceKind }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="canteen">Canteen</SelectItem><SelectItem value="transport">Transport</SelectItem></SelectContent>
              </Select>
            </div>
            <div>
              <Label>Charging</Label>
              <Select value={draft.method} onValueChange={v => setDraft(d => ({ ...d, method: v as ArrangementMethod }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Daily">Daily (per day used)</SelectItem>
                  <SelectItem value="Term">Termly (fixed per term)</SelectItem>
                  <SelectItem value="Exempt">Exempt (no charge)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {draft.method !== 'Exempt' && <>
              <div>
                <Label>Amount</Label>
                <Select value={draft.amountKind} onValueChange={v => setDraft(d => ({ ...d, amountKind: v as any }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="rate">Individual rate (GH₵)</SelectItem>
                    <SelectItem value="discount">Discount on the standard rate (%)</SelectItem>
                    <SelectItem value="standard">Standard rate</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {draft.amountKind !== 'standard' && (
                <div>
                  <Label>{draft.amountKind === 'rate' ? (draft.method === 'Daily' ? 'GH₵ per day' : 'GH₵ per term') : 'Discount %'}</Label>
                  <Input inputMode="decimal" value={draft.amount} onChange={e => setDraft(d => ({ ...d, amount: e.target.value }))} />
                </div>
              )}
            </>}
            <div>
              <Label>Starts</Label>
              <Input type="date" value={draft.effectiveFrom} onChange={e => setDraft(d => ({ ...d, effectiveFrom: e.target.value }))} />
            </div>
            <div>
              <Label>Ends (optional)</Label>
              <Input type="date" value={draft.effectiveTo} onChange={e => setDraft(d => ({ ...d, effectiveTo: e.target.value }))} />
            </div>
          </div>
          <div>
            <Label>Reason</Label>
            <Input value={draft.reason} onChange={e => setDraft(d => ({ ...d, reason: e.target.value }))} placeholder="e.g. Staff child, approved by the Board" />
          </div>
          {problems.length > 0 && <ul className="list-disc pl-5 text-xs text-amber-700">{problems.map(p => <li key={p}>{p}</li>)}</ul>}
          <Button onClick={submit} disabled={problems.length > 0 || busy === 'new'} className="w-full sm:w-auto">
            {busy === 'new' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {isApprover ? 'Save and approve' : 'Send for approval'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
