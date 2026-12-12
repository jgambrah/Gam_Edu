'use client';

/**
 * School Fee Schedules Configuration Card (Workstream B — Stage B2).
 *
 * Allows authorised finance staff to draft school-defined fee schedules (class-specific,
 * category-specific, compulsory/optional, effective dates) and Directors/Administrators
 * to approve or deactivate versioned schedules. Changing schedules never retroactively
 * alters previously posted `financialRecords`.
 */
import { useCallback, useEffect, useState } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { CheckCircle2, Layers, Loader2, Plus, ShieldCheck, XCircle } from 'lucide-react';
import { useFirestore, useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';

const getDefaultAcademicYear = () => {
  const y = new Date().getFullYear();
  return `${y}-${y + 1}`;
};

export function FeeSchedulesCard({ schoolId, role }: { schoolId: string; role?: string | null }) {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();
  const isApprover = ['Administrator', 'Director', 'Admin', 'SuperAdmin'].includes(role || '');

  const [schedules, setSchedules] = useState<any[]>([]);
  const [classes, setClasses] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // New schedule form state
  const [feeType, setFeeType] = useState('Tuition Fee');
  const [label, setLabel] = useState('');
  const [academicYear, setAcademicYear] = useState(getDefaultAcademicYear());
  const [term, setTerm] = useState('Second Term');
  const [defaultAmount, setDefaultAmount] = useState('');
  const [compulsory, setCompulsory] = useState(true);
  const [effectiveDate, setEffectiveDate] = useState(new Date().toISOString().slice(0, 10));
  const [classAmounts, setClassAmounts] = useState<Record<string, string>>({});
  const [boardingAmount, setBoardingAmount] = useState('');
  const [dayAmount, setDayAmount] = useState('');
  const [approveImmediately, setApproveImmediately] = useState(false);

  const loadSchedules = useCallback(async () => {
    if (!user || !schoolId) return;
    setLoading(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/finance/fee-schedules?schoolId=${encodeURIComponent(schoolId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.schedules)) setSchedules(data.schedules);
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  }, [user, schoolId]);

  useEffect(() => {
    loadSchedules();
    if (!firestore || !schoolId) return;
    getDocs(query(collection(firestore, 'classes'), where('schoolId', '==', schoolId)))
      .then(s => setClasses(s.docs.map(d => ({ id: d.id, name: String((d.data() as any).name || d.id) }))))
      .catch(() => undefined);
  }, [loadSchedules, firestore, schoolId]);

  const handleCreate = async () => {
    if (!user || !schoolId || !feeType.trim()) return;
    setSaving(true);
    try {
      const token = await user.getIdToken();
      const parsedClassAmounts: Record<string, number> = {};
      for (const [cid, val] of Object.entries(classAmounts)) {
        if (val.trim() !== '' && Number.isFinite(Number(val))) parsedClassAmounts[cid] = Number(val);
      }
      const categoryAmounts: Record<string, number> = {};
      if (boardingAmount.trim() !== '' && Number.isFinite(Number(boardingAmount))) categoryAmounts.Boarding = Number(boardingAmount);
      if (dayAmount.trim() !== '' && Number.isFinite(Number(dayAmount))) categoryAmounts.Day = Number(dayAmount);

      const res = await fetch('/api/finance/fee-schedules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action: 'create',
          schoolId,
          feeType: feeType.trim(),
          label: label.trim() || `${term} ${feeType.trim()}`,
          academicYear,
          term,
          defaultAmount: Number(defaultAmount || 0),
          compulsory,
          effectiveDate,
          classAmounts: parsedClassAmounts,
          categoryAmounts,
          approveImmediately: isApprover && approveImmediately,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create fee schedule.');
      toast({ title: 'Fee Schedule Created', description: `Saved v${data.version} (${data.status}).` });
      setLabel('');
      setDefaultAmount('');
      setClassAmounts({});
      setBoardingAmount('');
      setDayAmount('');
      await loadSchedules();
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e?.message || 'Failed to save schedule.' });
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (scheduleId: string, action: 'approve' | 'deactivate') => {
    if (!user || !isApprover) return;
    setSaving(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/finance/fee-schedules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action, schoolId, scheduleId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Status update failed.');
      toast({ title: action === 'approve' ? 'Schedule Approved' : 'Schedule Deactivated' });
      await loadSchedules();
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e?.message || 'Update failed.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="border border-slate-200/80 shadow-sm rounded-2xl overflow-hidden bg-white" data-testid="fee-schedules-card">
      <CardHeader className="bg-slate-50/70 border-b border-slate-100 pb-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl border border-emerald-100">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-slate-900 font-black tracking-tight text-lg">
                Approved Fee Schedules (Bulk &amp; Single Billing)
              </CardTitle>
              <CardDescription className="text-xs font-medium text-slate-500">
                Configure versioned fee schedules by term, class, and category. Approving a new version never alters previously posted bills.
              </CardDescription>
            </div>
          </div>
          {!isApprover && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-[11px] font-bold text-amber-800">
              <ShieldCheck className="h-3.5 w-3.5" /> Drafts require Director / Admin approval
            </span>
          )}
        </div>
      </CardHeader>

      <CardContent className="p-6 space-y-6">
        {/* Create New Schedule Form */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-4">
          <p className="text-xs font-black uppercase tracking-wider text-slate-600">New Fee Schedule / Version</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-bold">Fee Type</Label>
              <Input value={feeType} onChange={e => setFeeType(e.target.value)} placeholder="e.g. Tuition Fee, Exam Fee, PTA" className="rounded-xl bg-white" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Schedule Label</Label>
              <Input value={label} onChange={e => setLabel(e.target.value)} placeholder="e.g. Second Term Tuition" className="rounded-xl bg-white" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Default Amount (GH₵)</Label>
              <Input type="number" min="0" step="0.01" value={defaultAmount} onChange={e => setDefaultAmount(e.target.value)} placeholder="0.00" className="rounded-xl bg-white" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Academic Year</Label>
              <Input value={academicYear} onChange={e => setAcademicYear(e.target.value)} placeholder="2025-2026" className="rounded-xl bg-white" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Term</Label>
              <select value={term} onChange={e => setTerm(e.target.value)} className="h-10 w-full rounded-xl border bg-white px-3 text-sm">
                <option value="First Term">First Term</option>
                <option value="Second Term">Second Term</option>
                <option value="Third Term">Third Term</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Effective Date</Label>
              <Input type="date" value={effectiveDate} onChange={e => setEffectiveDate(e.target.value)} className="rounded-xl bg-white" />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-bold">Day Student Amount (optional override, GH₵)</Label>
              <Input type="number" min="0" step="0.01" value={dayAmount} onChange={e => setDayAmount(e.target.value)} placeholder="Uses default if blank" className="rounded-xl bg-white" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Boarding Student Amount (optional override, GH₵)</Label>
              <Input type="number" min="0" step="0.01" value={boardingAmount} onChange={e => setBoardingAmount(e.target.value)} placeholder="Uses default if blank" className="rounded-xl bg-white" />
            </div>
          </div>

          {classes.length > 0 && (
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Class-Specific Amounts (optional, GH₵)</Label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {classes.map(c => (
                  <div key={c.id} className="space-y-0.5">
                    <span className="text-[11px] font-semibold text-slate-600">{c.name}</span>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Default"
                      value={classAmounts[c.id] || ''}
                      onChange={e => setClassAmounts(prev => ({ ...prev, [c.id]: e.target.value }))}
                      className="h-8 rounded-lg bg-white text-xs"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-5">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <Switch checked={compulsory} onCheckedChange={setCompulsory} /> Compulsory fee
              </label>
              {isApprover && (
                <label className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
                  <Switch checked={approveImmediately} onCheckedChange={setApproveImmediately} /> Approve immediately
                </label>
              )}
            </div>
            <Button onClick={handleCreate} disabled={saving || !feeType.trim()} className="bg-emerald-600 hover:bg-emerald-700 rounded-xl font-bold">
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
              Save Schedule
            </Button>
          </div>
        </div>

        {/* Existing Schedules List */}
        {loading ? (
          <div className="flex justify-center p-6"><Loader2 className="h-6 w-6 animate-spin text-indigo-600" /></div>
        ) : schedules.length === 0 ? (
          <p className="text-center text-xs text-slate-500 py-4">No fee schedules configured yet.</p>
        ) : (
          <div className="space-y-2">
            {schedules.map(s => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 text-sm">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900">{s.label || s.feeType}</span>
                    <Badge variant="outline" className="text-[10px]">v{s.version || 1}</Badge>
                    <Badge className={s.status === 'Approved' ? 'bg-emerald-100 text-emerald-800' : s.status === 'Draft' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}>
                      {s.status}
                    </Badge>
                    <span className="text-xs text-slate-500">{s.term} {s.academicYear}</span>
                  </div>
                  <p className="text-xs text-slate-600">
                    Type: {s.feeType} · Default: GH₵{Number(s.defaultAmount || 0).toFixed(2)}
                    {s.classAmounts && Object.keys(s.classAmounts).length > 0 ? ` · ${Object.keys(s.classAmounts).length} class-specific rate(s)` : ''}
                    {s.compulsory ? ' · Compulsory' : ' · Optional'}
                    {s.effectiveDate ? ` · Effective ${s.effectiveDate}` : ''}
                  </p>
                </div>
                {isApprover && (
                  <div className="flex items-center gap-2">
                    {s.status === 'Draft' && (
                      <Button size="sm" variant="outline" className="text-emerald-700 border-emerald-200" onClick={() => handleStatusChange(s.id, 'approve')} disabled={saving}>
                        <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Approve
                      </Button>
                    )}
                    {s.status === 'Approved' && (
                      <Button size="sm" variant="outline" className="text-rose-700 border-rose-200" onClick={() => handleStatusChange(s.id, 'deactivate')} disabled={saving}>
                        <XCircle className="mr-1 h-3.5 w-3.5" /> Deactivate
                      </Button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
