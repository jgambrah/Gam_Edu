'use client';

/**
 * Audited appraisal amendment panel (TOBS-28, audit TOBS-33).
 *
 * The operational interface for POST /api/staff/performance/amend: an authorised Director, Owner or
 * Administrator corrects a recorded appraisal with a mandatory reason. The server keeps the previous
 * snapshot, raises the version and writes the audit log; the employee is then asked to acknowledge the
 * new version. Frozen observation evidence is never editable here.
 */
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';

type Metrics = { teaching?: number; punctuality?: number; engagement?: number; professionalism?: number };
type Amendment = {
  id?: string;
  version?: number;
  amendedAt?: string;
  amendedByName?: string;
  reason?: string;
  previousSnapshot?: { appraisalVersion?: number; rating?: number };
};

export interface AmendableReview {
  id: string;
  rating?: number;
  metrics?: Metrics;
  strengths?: string;
  improvementAreas?: string;
  goals?: string;
  appraisalVersion?: number;
  amendments?: Amendment[];
}

const METRIC_FIELDS: Array<[keyof Metrics, string]> = [
  ['teaching', 'Teaching'],
  ['punctuality', 'Punctuality'],
  ['engagement', 'Team Engagement'],
  ['professionalism', 'Professionalism'],
];

const clamp = (v: unknown, fallback: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(1, Math.min(5, n)) : fallback;
};

export function AppraisalAmendmentHistory({ review }: { review: AmendableReview }) {
  const list = Array.isArray(review.amendments) ? review.amendments : [];
  if (list.length === 0) return null;
  return (
    <div className="bg-slate-50 border border-slate-200 p-3.5 rounded-xl">
      <span className="text-[9px] font-black text-slate-600 uppercase tracking-widest">
        Amendment History (current version v{review.appraisalVersion || 1})
      </span>
      <ul className="mt-1.5 space-y-1 text-[11px] text-slate-700">
        {list.map((a, i) => (
          <li key={a.id || i}>
            <strong>v{a.version}</strong>
            {a.amendedAt ? ` · ${new Date(a.amendedAt).toLocaleDateString()}` : ''}
            {a.amendedByName ? ` · ${a.amendedByName}` : ''}
            {a.previousSnapshot?.rating !== undefined ? ` · previous rating ${a.previousSnapshot.rating}` : ''}
            {a.reason ? ` — ${a.reason}` : ''}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AppraisalAmendPanel({
  review,
  getToken,
}: {
  review: AmendableReview;
  getToken: () => Promise<string>;
}) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rating, setRating] = useState<number>(clamp(review.rating, 3));
  const [metrics, setMetrics] = useState<Required<Metrics>>({
    teaching: clamp(review.metrics?.teaching, 3),
    punctuality: clamp(review.metrics?.punctuality, 3),
    engagement: clamp(review.metrics?.engagement, 3),
    professionalism: clamp(review.metrics?.professionalism, 3),
  });
  const [strengths, setStrengths] = useState(review.strengths || '');
  const [improvementAreas, setImprovementAreas] = useState(review.improvementAreas || '');
  const [goals, setGoals] = useState(review.goals || '');
  const [reason, setReason] = useState('');

  const submit = async () => {
    if (!reason.trim()) {
      toast({ variant: 'destructive', title: 'Reason required', description: 'Enter the reason for this amendment.' });
      return;
    }
    setSaving(true);
    try {
      const token = await getToken();
      const body: Record<string, unknown> = { reviewId: review.id, reason: reason.trim(), rating, strengths, improvementAreas, goals };
      if (review.metrics) body.metrics = metrics;
      const resp = await fetch('/api/staff/performance/amend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.error || 'The amendment was not saved.');
      toast({
        title: `Appraisal amended to v${data.appraisalVersion}`,
        description: 'The previous version is kept in the amendment history and the employee is asked to acknowledge the new version.',
      });
      setReason('');
      setOpen(false);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Amendment failed', description: err.message || 'The amendment was not saved.' });
    } finally {
      setSaving(false);
    }
  };

  if (!open) {
    return (
      <Button type="button" variant="outline" size="sm" className="text-xs font-bold h-9 rounded-xl px-3.5" onClick={() => setOpen(true)}>
        Amend Appraisal
      </Button>
    );
  }

  return (
    <div className="w-full space-y-3 rounded-xl border border-amber-200 bg-amber-50/40 p-3.5" role="group" aria-label="Amend appraisal">
      <p className="text-[11px] font-semibold text-slate-600">
        Corrections are versioned and audit-logged with your name and reason. Linked observation evidence cannot be changed.
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        <label className="text-[11px] font-semibold text-slate-600">
          Overall rating (1–5)
          <Input type="number" min={1} max={5} value={rating} onChange={(e) => setRating(clamp(e.target.value, rating))} className="h-9 text-xs bg-white" />
        </label>
        {review.metrics &&
          METRIC_FIELDS.map(([key, label]) => (
            <label key={key} className="text-[11px] font-semibold text-slate-600">
              {label}
              <Input
                type="number"
                min={1}
                max={5}
                value={metrics[key]}
                onChange={(e) => setMetrics((m) => ({ ...m, [key]: clamp(e.target.value, m[key]) }))}
                className="h-9 text-xs bg-white"
              />
            </label>
          ))}
      </div>
      <Textarea aria-label="Core strengths" value={strengths} onChange={(e) => setStrengths(e.target.value)} placeholder="Core strengths" className="text-xs bg-white" />
      <Textarea aria-label="Areas of growth" value={improvementAreas} onChange={(e) => setImprovementAreas(e.target.value)} placeholder="Areas of growth" className="text-xs bg-white" />
      <Textarea aria-label="Development goals" value={goals} onChange={(e) => setGoals(e.target.value)} placeholder="Development goals" className="text-xs bg-white" />
      <label className="block text-[11px] font-semibold text-slate-600">
        Reason for amendment <span className="text-red-600">*</span>
        <Input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Punctuality score corrected after attendance records were reconciled" className="h-9 text-xs bg-white" />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" className="min-h-[44px]" disabled={saving} onClick={submit}>
          {saving ? 'Saving…' : 'Save Amendment'}
        </Button>
        <Button type="button" size="sm" variant="ghost" className="min-h-[44px]" disabled={saving} onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
