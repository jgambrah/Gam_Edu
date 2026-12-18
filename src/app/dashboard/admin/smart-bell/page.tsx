'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { QuickGuideButton, QuickGuideInfoButton } from '@/components/quick-guides';
import {
  AlertTriangle,
  Bell,
  BellOff,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  History,
  Laptop,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
  Smartphone,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useUser } from '@/firebase';
import { useRole } from '@/context/role-context';
import { useCurrentSchool } from '@/hooks/use-current-school';
import {
  BUILT_IN_SOUNDS,
  PRERECORDED_ANNOUNCEMENT_EXAMPLES,
  TEMPLATE_METADATA,
  buildScheduleFromTemplate,
  createDefaultSchoolBellConfig,
} from '@/lib/smart-bell/templates';
import { detectScheduleConflicts, getNextBellToday } from '@/lib/smart-bell/engine';
import { previewBellSoundInBrowser, stopBrowserBellPreview } from '@/lib/smart-bell/audio-synth';
import type {
  BellActivityLog,
  BellCalendarOverride,
  BellControllerDevice,
  BellEquipmentPathway,
  BellSchedule,
  BellScheduleEntry,
  BellScheduleTemplateType,
  BuiltInBellSoundId,
  SchoolBellConfig,
} from '@/lib/smart-bell/types';

const DAY_LABELS = [
  { id: 1, short: 'Mon' },
  { id: 2, short: 'Tue' },
  { id: 3, short: 'Wed' },
  { id: 4, short: 'Thu' },
  { id: 5, short: 'Fri' },
  { id: 6, short: 'Sat' },
  { id: 7, short: 'Sun' },
];

function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function isControllerOnline(dev?: BellControllerDevice | null): boolean {
  if (!dev || dev.status !== 'active' || !dev.lastSeenAt) return false;
  return Date.now() - new Date(dev.lastSeenAt).getTime() < 3 * 60_000;
}

export default function SmartSchoolBellPage() {
  const { user } = useUser();
  const { role } = useRole();
  const { schoolId } = useCurrentSchool();
  const { toast } = useToast();

  const isAuthorized = role === 'Director' || role === 'Administrator';

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [config, setConfig] = useState<SchoolBellConfig | null>(null);
  const [devices, setDevices] = useState<BellControllerDevice[]>([]);
  const [logs, setLogs] = useState<BellActivityLog[]>([]);
  const [calendarSnap, setCalendarSnap] = useState<any>(null);
  const [now, setNow] = useState<Date>(() => new Date());
  const [stationMode, setStationMode] = useState(false);

  // Manual controls state
  const [manualSoundId, setManualSoundId] = useState<BuiltInBellSoundId>('traditional-bell');
  const [manualDuration, setManualDuration] = useState(4);
  const [manualVolume, setManualVolume] = useState(80);
  const [previewingSoundId, setPreviewingSoundId] = useState<string | null>(null);

  // Schedule editor state
  const [selectedScheduleId, setSelectedScheduleId] = useState<string>('');
  const [newTemplateType, setNewTemplateType] = useState<BellScheduleTemplateType>('friday');

  // Override form state
  const [ovName, setOvName] = useState('');
  const [ovStart, setOvStart] = useState('');
  const [ovEnd, setOvEnd] = useState('');
  const [ovMode, setOvMode] = useState<'suspend_all' | 'use_schedule'>('suspend_all');
  const [ovScheduleId, setOvScheduleId] = useState('');

  // Device pairing form state
  const [pairName, setPairName] = useState('Main Office Bell PC');
  const [pairLocation, setPairLocation] = useState('Administration Block');
  const [pairPathway, setPairPathway] = useState<BellEquipmentPathway>('computer-audio');
  const [latestPairingBundle, setLatestPairingBundle] = useState<any>(null);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => {
      clearInterval(id);
      stopBrowserBellPreview();
    };
  }, []);

  const authFetch = useCallback(
    async (url: string, init?: RequestInit) => {
      if (!user) throw new Error('Not signed in.');
      const token = await user.getIdToken();
      const resp = await fetch(url, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          ...(init?.headers || {}),
        },
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.error || `Request failed (${resp.status})`);
      return data;
    },
    [user]
  );

  const loadAll = useCallback(async () => {
    if (!schoolId || !user || !isAuthorized) return;
    setLoading(true);
    try {
      const res = await authFetch(`/api/smart-bell/config?schoolId=${encodeURIComponent(schoolId)}`);
      setConfig(res.config);
      setDevices(res.devices || []);
      setLogs(res.logs || []);
      setCalendarSnap(res.calendar || null);
      if (res.config?.schedules?.length && !selectedScheduleId) {
        setSelectedScheduleId(res.config.schedules[0].id);
      }
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Could not load Smart School Bell', description: err.message });
      if (!config && schoolId) setConfig(createDefaultSchoolBellConfig(schoolId));
    } finally {
      setLoading(false);
    }
  }, [schoolId, user, isAuthorized, authFetch, toast, selectedScheduleId, config]);

  useEffect(() => {
    if (schoolId && user && isAuthorized) {
      loadAll();
    } else if (!isAuthorized) {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolId, user, isAuthorized]);

  const saveConfig = async (next: SchoolBellConfig, changeSummary?: string) => {
    setSaving(true);
    try {
      const res = await authFetch('/api/smart-bell/config', {
        method: 'POST',
        body: JSON.stringify({ ...next, changeSummary }),
      });
      setConfig(res.config);
      toast({ title: 'Saved', description: changeSummary || 'Smart School Bell configuration updated.' });
      loadAll();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Save failed', description: err.message });
    } finally {
      setSaving(false);
    }
  };

  const runManualAction = async (action: string, extra: Record<string, any> = {}) => {
    if (!schoolId) return;
    try {
      await authFetch('/api/smart-bell/manual', {
        method: 'POST',
        body: JSON.stringify({ schoolId, action, ...extra }),
      });
      toast({ title: 'Command recorded', description: `Action "${action.replace('_', ' ')}" sent to designated controller.` });
      await loadAll();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Action blocked', description: err.message });
    }
  };

  const handleBrowserPreview = async (soundId: BuiltInBellSoundId, dur = 4, vol = 80) => {
    setPreviewingSoundId(soundId);
    const res = await previewBellSoundInBrowser(soundId, dur, vol);
    if (!res.ok) {
      setPreviewingSoundId(null);
      toast({ variant: 'destructive', title: 'Preview unavailable', description: res.error });
    } else {
      setTimeout(() => setPreviewingSoundId((cur) => (cur === soundId ? null : cur)), dur * 1000 + 250);
    }
  };

  const handleStopSound = async () => {
    stopBrowserBellPreview();
    setPreviewingSoundId(null);
    if (schoolId) {
      await runManualAction('stop_sound');
    }
  };

  const handlePairDevice = async () => {
    if (!schoolId || !pairName.trim()) return;
    try {
      const res = await authFetch('/api/smart-bell/devices', {
        method: 'POST',
        body: JSON.stringify({
          schoolId,
          action: 'pair',
          deviceName: pairName.trim(),
          locationLabel: pairLocation.trim(),
          pathway: pairPathway,
          makePrimary: true,
        }),
      });
      setDevices(res.devices || []);
      setLatestPairingBundle({
        ...res.pairingBundle,
        serverUrl: typeof window !== 'undefined' ? window.location.origin : 'https://gam-it-service.app',
      });
      toast({
        title: res.staleOfflinePrimaryWarning ? 'Controller paired — Action Needed on Old PC' : 'Controller paired',
        description:
          res.staleOfflinePrimaryWarning ||
          'Download pairing-config.json now — the device token is shown only once.',
        variant: res.staleOfflinePrimaryWarning ? 'destructive' : 'default',
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Pairing failed', description: err.message });
    }
  };

  const handleDownloadPairingConfig = () => {
    if (!latestPairingBundle) return;
    const blob = new Blob([JSON.stringify(latestPairingBundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pairing-config.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRevokeDevice = async (deviceId: string) => {
    if (!schoolId) return;
    try {
      const res = await authFetch('/api/smart-bell/devices', {
        method: 'POST',
        body: JSON.stringify({ schoolId, action: 'revoke', deviceId }),
      });
      setDevices(res.devices || []);
      toast({ title: 'Controller revoked', description: 'Device token has been invalidated immediately.' });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Revoke failed', description: err.message });
    }
  };

  const handleSetPrimary = async (deviceId: string) => {
    if (!schoolId) return;
    try {
      const res = await authFetch('/api/smart-bell/devices', {
        method: 'POST',
        body: JSON.stringify({ schoolId, action: 'set_primary', deviceId }),
      });
      setDevices(res.devices || []);
      toast({ title: 'Primary controller updated', description: 'Only the primary controller plays scheduled bells.' });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Update failed', description: err.message });
    }
  };

  const activeConfig = config || (schoolId ? createDefaultSchoolBellConfig(schoolId) : null);

  const liveEval = useMemo(() => {
    if (!activeConfig) return null;
    const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: activeConfig.timeZone || 'Africa/Accra' }).format(now);
    const dayRecord = calendarSnap?.dayRecords?.[todayKey] || null;
    return getNextBellToday(activeConfig, now, {
      termStartDate: calendarSnap?.termStartDate,
      termEndDate: calendarSnap?.termEndDate,
      schoolWeekDays: calendarSnap?.schoolWeekDays,
      dayRecord,
    });
  }, [activeConfig, now, calendarSnap]);

  const conflicts = useMemo(
    () => (activeConfig ? detectScheduleConflicts(activeConfig.schedules) : []),
    [activeConfig]
  );

  const primaryDevice = useMemo(
    () => devices.find((d) => d.status === 'active' && d.isPrimary) || null,
    [devices]
  );
  const controllerOnline = isControllerOnline(primaryDevice);

  const selectedSchedule = useMemo(
    () => activeConfig?.schedules.find((s) => s.id === selectedScheduleId) || activeConfig?.schedules[0] || null,
    [activeConfig, selectedScheduleId]
  );

  if (!isAuthorized) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <Card className="border-red-200 bg-red-50/50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-red-800">
              <ShieldAlert className="h-5 w-5" /> Restricted to School Administration
            </CardTitle>
            <CardDescription className="text-red-700">
              Only an authorised School Director or Administrator can view, configure, or activate the Smart School Bell.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  if (loading || !activeConfig || !liveEval) {
    return (
      <div className="p-8 flex items-center justify-center text-muted-foreground gap-2">
        <RefreshCw className="h-5 w-5 animate-spin" /> Loading Smart School Bell...
      </div>
    );
  }

  const updateScheduleInDraft = (updated: BellSchedule) => {
    setConfig({
      ...activeConfig,
      schedules: activeConfig.schedules.map((s) => (s.id === updated.id ? updated : s)),
    });
  };

  const addEntryToSelected = () => {
    if (!selectedSchedule) return;
    const nextEntry: BellScheduleEntry = {
      id: `ent-${Date.now()}`,
      activityName: 'New Bell Activity',
      time: '09:00',
      daysOfWeek: selectedSchedule.daysOfWeek || [1, 2, 3, 4, 5],
      soundId: 'double-bell',
      durationSeconds: 3,
      volume: 80,
      active: true,
    };
    updateScheduleInDraft({ ...selectedSchedule, entries: [...selectedSchedule.entries, nextEntry] });
  };

  const addTemplateSchedule = () => {
    const created = buildScheduleFromTemplate(newTemplateType, `sched-${Date.now()}`);
    const next = { ...activeConfig, schedules: [...activeConfig.schedules, created] };
    setConfig(next);
    setSelectedScheduleId(created.id);
    toast({
      title: 'Template added (inactive)',
      description: `"${created.name}" added as inactive. Review its times, then activate and save.`,
    });
  };

  const duplicateSelectedSchedule = () => {
    if (!selectedSchedule) return;
    const copyId = `sched-${Date.now()}`;
    const copy: BellSchedule = {
      ...selectedSchedule,
      id: copyId,
      name: `${selectedSchedule.name} (Copy)`,
      active: false,
      entries: selectedSchedule.entries.map((e, i) => ({ ...e, id: `${copyId}-${i + 1}` })),
    };
    setConfig({ ...activeConfig, schedules: [...activeConfig.schedules, copy] });
    setSelectedScheduleId(copyId);
  };

  const deleteSelectedSchedule = () => {
    if (!selectedSchedule) return;
    const remaining = activeConfig.schedules.filter((s) => s.id !== selectedSchedule.id);
    setConfig({ ...activeConfig, schedules: remaining });
    setSelectedScheduleId(remaining[0]?.id || '');
  };

  const addOverride = () => {
    if (!ovName.trim() || !ovStart || !ovEnd) {
      toast({ variant: 'destructive', title: 'Missing fields', description: 'Provide a name, start date, and end date.' });
      return;
    }
    const newOv: BellCalendarOverride = {
      id: `ov-${Date.now()}`,
      name: ovName.trim(),
      startDate: ovStart,
      endDate: ovEnd,
      mode: ovMode,
      scheduleId: ovMode === 'use_schedule' ? ovScheduleId : undefined,
    };
    const next = { ...activeConfig, overrides: [...activeConfig.overrides, newOv] };
    saveConfig(next, `Added calendar override "${newOv.name}" (${ovStart} to ${ovEnd}).`);
    setOvName('');
  };

  const statusBadge = !activeConfig.enabled ? (
    <Badge variant="secondary">Disabled</Badge>
  ) : activeConfig.paused ? (
    <Badge className="bg-amber-500 text-white">Paused</Badge>
  ) : liveEval.muted ? (
    <Badge className="bg-amber-600 text-white">Muted Temporarily</Badge>
  ) : liveEval.resolved.suppressed ? (
    <Badge className="bg-sky-600 text-white">Calendar Suspended</Badge>
  ) : (
    <Badge className="bg-emerald-600 text-white">Active &amp; Scheduled</Badge>
  );

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b pb-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="p-2 rounded-xl bg-indigo-600 text-white">
              <Bell className="h-5 w-5" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight">Smart School Bell</h1>
            {statusBadge}
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Automated school bell &amp; routine chime scheduler — cloud-managed, executed reliably on your local school controller with offline support.
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg border bg-card">
            <Switch
              id="master-bell-toggle"
              checked={activeConfig.enabled}
              onCheckedChange={(checked) =>
                saveConfig(
                  { ...activeConfig, enabled: checked },
                  checked ? 'Enabled Smart School Bell.' : 'Disabled Smart School Bell.'
                )
              }
            />
            <Label htmlFor="master-bell-toggle" className="text-sm font-medium cursor-pointer">
              {activeConfig.enabled ? 'Automatic Bells ON' : 'Automatic Bells OFF'}
            </Label>
          </div>
          <Button
            variant={stationMode ? 'default' : 'outline'}
            size="sm"
            onClick={() => setStationMode((v) => !v)}
          >
            <Laptop className="h-4 w-4 mr-1.5" />
            {stationMode ? 'Exit Control Station' : 'Control Station View'}
          </Button>
          <Button variant="outline" size="sm" onClick={loadAll}>
            <RefreshCw className="h-4 w-4 mr-1.5" /> Refresh
          </Button>
          <QuickGuideButton moduleId="smart-bell" />
        </div>
      </div>

      {/* Safety & Operational Notices */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="flex items-start gap-2.5 p-3 rounded-lg border border-amber-200 bg-amber-50/70 text-amber-900 text-xs">
          <ShieldAlert className="h-4 w-4 mt-0.5 shrink-0 text-amber-600" />
          <div>
            <strong>Routine School Bells Only (Not a Fire / Life-Safety Alarm):</strong> Do not use Smart School Bell as a certified fire alarm or emergency evacuation system. Keep existing emergency alarm infrastructure separate.
          </div>
        </div>
        {liveEval.resolved.calendarIncomplete ? (
          <div className="flex items-start gap-2.5 p-3 rounded-lg border border-sky-200 bg-sky-50/70 text-sky-900 text-xs">
            <Calendar className="h-4 w-4 mt-0.5 shrink-0 text-sky-600" />
            <div>
              <strong>Academic Calendar Term Dates Not Configured:</strong> Term reopening/closing dates are missing in School Profile. Holiday records still apply, but vacation periods cannot be suspended automatically until term dates are set.
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-2.5 p-3 rounded-lg border border-emerald-200 bg-emerald-50/70 text-emerald-900 text-xs">
            <ShieldCheck className="h-4 w-4 mt-0.5 shrink-0 text-emerald-600" />
            <div>
              <strong>Academic Calendar Connected:</strong> Term window ({calendarSnap?.termStartDate} to {calendarSnap?.termEndDate}) and configured public holidays/closures automatically suspend routine bells.
            </div>
          </div>
        )}
      </div>

      {/* Top Live Status Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" /> School Clock ({activeConfig.timeZone})
            </CardDescription>
            <CardTitle className="text-2xl font-mono">
              {liveEval.zoned.timeStr}:{String(liveEval.zoned.second).padStart(2, '0')}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {liveEval.zoned.dateStr} · {DAY_LABELS.find((d) => d.id === liveEval.zoned.isoWeekday)?.short}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Next Scheduled Bell</CardDescription>
            <CardTitle className="text-lg truncate">
              {liveEval.nextBell ? liveEval.nextBell.entry.activityName : 'No more bells today'}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs flex items-center justify-between">
            {liveEval.nextBell ? (
              <>
                <span className="font-mono font-semibold text-indigo-700">
                  {liveEval.nextBell.entry.time} · in {formatCountdown(liveEval.nextBell.secondsUntil)}
                </span>
                {liveEval.nextBell.skipped && <Badge variant="outline">Skipped</Badge>}
              </>
            ) : (
              <span className="text-muted-foreground">
                {liveEval.resolved.suppressionReason || 'All scheduled bells completed.'}
              </span>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Active Schedule Today</CardDescription>
            <CardTitle className="text-lg truncate">
              {liveEval.resolved.activeSchedule?.name || 'None active'}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {liveEval.resolved.suppressed
              ? liveEval.resolved.suppressionReason
              : `${liveEval.resolved.entries.length} bell(s) scheduled today`}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Designated Local Controller</CardDescription>
            <CardTitle className="text-lg flex items-center gap-2 truncate">
              {controllerOnline ? (
                <Wifi className="h-4 w-4 text-emerald-600 shrink-0" />
              ) : (
                <WifiOff className="h-4 w-4 text-amber-600 shrink-0" />
              )}
              <span className="truncate">{primaryDevice?.deviceName || 'Not Paired Yet'}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {primaryDevice
              ? controllerOnline
                ? `Online · Synced v${primaryDevice.lastSyncVersion || 0}`
                : primaryDevice.lastSyncAt
                  ? `Offline · Last sync ${new Date(primaryDevice.lastSyncAt).toLocaleTimeString()}`
                  : 'Paired — awaiting first sync'
              : 'Pair a school PC in Controller & Pairing'}
          </CardContent>
        </Card>
      </div>

      {/* Dedicated Control Station Panel (always visible in Station Mode, or inside Overview tab) */}
      {stationMode ? (
        <Card className="border-2 border-indigo-200">
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              <span>Dedicated School Bell Control Station</span>
              <Badge variant="outline">Bounded Safe Controls</Badge>
            </CardTitle>
            <CardDescription>
              Authorised operator controls for immediate bell ringing, testing, emergency stop, pause/resume, skip, and temporary mute.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label>Bell Sound</Label>
                <Select value={manualSoundId} onValueChange={(v) => setManualSoundId(v as BuiltInBellSoundId)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {BUILT_IN_SOUNDS.map((s) => (
                      <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Duration (1–15s max)</Label>
                <Input
                  type="number"
                  min={1}
                  max={15}
                  value={manualDuration}
                  onChange={(e) => setManualDuration(Math.max(1, Math.min(15, Number(e.target.value) || 4)))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Volume ({manualVolume}%)</Label>
                <Input
                  type="range"
                  min={10}
                  max={100}
                  value={manualVolume}
                  onChange={(e) => setManualVolume(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <Button
                className="bg-indigo-600 hover:bg-indigo-700"
                onClick={() => {
                  handleBrowserPreview(manualSoundId, manualDuration, manualVolume);
                  runManualAction('ring_now', { soundId: manualSoundId, durationSeconds: manualDuration, volume: manualVolume });
                }}
              >
                <Bell className="h-4 w-4 mr-1.5" /> Ring Now
              </Button>
              <Button
                variant="outline"
                onClick={() => handleBrowserPreview(manualSoundId, Math.min(3, manualDuration), manualVolume)}
              >
                <Volume2 className="h-4 w-4 mr-1.5" /> Test Sound (Browser Preview)
              </Button>
              <Button variant="destructive" onClick={handleStopSound}>
                <Square className="h-4 w-4 mr-1.5" /> Stop Sound
              </Button>
              {activeConfig.paused ? (
                <Button variant="outline" onClick={() => runManualAction('resume')}>
                  <Play className="h-4 w-4 mr-1.5" /> Resume Schedule
                </Button>
              ) : (
                <Button variant="outline" onClick={() => runManualAction('pause', { reason: 'Paused from Control Station' })}>
                  <Pause className="h-4 w-4 mr-1.5" /> Pause Schedule
                </Button>
              )}
              {liveEval.nextBell && !liveEval.nextBell.skipped && (
                <Button
                  variant="outline"
                  onClick={() =>
                    runManualAction('skip_next', {
                      eventKey: liveEval.nextBell!.entry.eventKey,
                      activityName: liveEval.nextBell!.entry.activityName,
                    })
                  }
                >
                  <SkipForward className="h-4 w-4 mr-1.5" /> Skip Next Bell
                </Button>
              )}
              <Button variant="outline" onClick={() => runManualAction('mute_temp', { minutes: 30 })}>
                <VolumeX className="h-4 w-4 mr-1.5" /> Mute 30m
              </Button>
            </div>

            <div className="text-xs text-muted-foreground border-t pt-3">
              <strong>Browser Demo vs Production Controller:</strong> Clicking <em>Test Sound</em> previews audio in this browser tab for demonstration. For dependable unattended school-wide playback (including offline operation and auto-start after PC reboot), pair and run the lightweight <strong>Windows Local Controller</strong> on your designated school computer.
            </div>
          </CardContent>
        </Card>
      ) : (
        <Tabs defaultValue="overview" className="space-y-4">
          <TabsList className="grid grid-cols-2 sm:grid-cols-5 w-full">
            <TabsTrigger value="overview">Overview &amp; Controls</TabsTrigger>
            <TabsTrigger value="schedules">
              Schedules {conflicts.length > 0 ? `(${conflicts.length}!)` : ''}
            </TabsTrigger>
            <TabsTrigger value="sounds">Sound Library</TabsTrigger>
            <TabsTrigger value="controller">Controller &amp; Pairing</TabsTrigger>
            <TabsTrigger value="logs">Activity Log</TabsTrigger>
          </TabsList>

          {/* TAB 1: OVERVIEW & MANUAL CONTROLS */}
          <TabsContent value="overview" className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle className="text-base">Quick Manual Bell Controls</CardTitle>
                  <CardDescription>
                    Authorised administrators only. Manual rings are capped at 15s with a 5s anti-spam cooldown.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <Label className="text-xs">Sound</Label>
                      <Select value={manualSoundId} onValueChange={(v) => setManualSoundId(v as BuiltInBellSoundId)}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {BUILT_IN_SOUNDS.map((s) => (
                            <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-xs">Duration (1–15s)</Label>
                      <Input
                        type="number"
                        min={1}
                        max={15}
                        value={manualDuration}
                        onChange={(e) => setManualDuration(Math.max(1, Math.min(15, Number(e.target.value) || 4)))}
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Volume ({manualVolume}%)</Label>
                      <Input
                        type="range"
                        min={10}
                        max={100}
                        value={manualVolume}
                        onChange={(e) => setManualVolume(Number(e.target.value))}
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      className="bg-indigo-600 hover:bg-indigo-700"
                      onClick={() => {
                        handleBrowserPreview(manualSoundId, manualDuration, manualVolume);
                        runManualAction('ring_now', { soundId: manualSoundId, durationSeconds: manualDuration, volume: manualVolume });
                      }}
                    >
                      <Bell className="h-4 w-4 mr-1.5" /> Ring Now
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleBrowserPreview(manualSoundId, Math.min(3, manualDuration), manualVolume)}
                    >
                      <Volume2 className="h-4 w-4 mr-1.5" /> Test Sound
                    </Button>
                    <Button size="sm" variant="destructive" onClick={handleStopSound}>
                      <Square className="h-4 w-4 mr-1.5" /> Stop Sound
                    </Button>
                    {activeConfig.paused ? (
                      <Button size="sm" variant="outline" onClick={() => runManualAction('resume')}>
                        <Play className="h-4 w-4 mr-1.5" /> Resume
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" onClick={() => runManualAction('pause', { reason: 'Paused manually' })}>
                        <Pause className="h-4 w-4 mr-1.5" /> Pause
                      </Button>
                    )}
                    {liveEval.nextBell && !liveEval.nextBell.skipped && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          runManualAction('skip_next', {
                            eventKey: liveEval.nextBell!.entry.eventKey,
                            activityName: liveEval.nextBell!.entry.activityName,
                          })
                        }
                      >
                        <SkipForward className="h-4 w-4 mr-1.5" /> Skip Next
                      </Button>
                    )}
                    <Button size="sm" variant="outline" onClick={() => runManualAction('mute_temp', { minutes: 30 })}>
                      <VolumeX className="h-4 w-4 mr-1.5" /> Mute 30m
                    </Button>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">School Settings</CardTitle>
                  <CardDescription>Calendar &amp; timezone rules</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <div className="space-y-1">
                    <Label className="text-xs">Time Zone</Label>
                    <Input
                      value={activeConfig.timeZone}
                      onChange={(e) => setConfig({ ...activeConfig, timeZone: e.target.value })}
                      placeholder="Africa/Accra"
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <Label className="text-xs">Suspend on Academic Holidays / Vacations</Label>
                    <Switch
                      checked={activeConfig.respectAcademicCalendar}
                      onCheckedChange={(v) => setConfig({ ...activeConfig, respectAcademicCalendar: v })}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <Label className="text-xs">Exclude Weekends (Sat/Sun)</Label>
                    <Switch
                      checked={activeConfig.suspendOnWeekends}
                      onCheckedChange={(v) => setConfig({ ...activeConfig, suspendOnWeekends: v })}
                    />
                  </div>
                  <Button
                    size="sm"
                    className="w-full"
                    disabled={saving}
                    onClick={() => saveConfig(activeConfig, 'Updated Smart School Bell global settings.')}
                  >
                    Save Settings
                  </Button>
                </CardContent>
              </Card>
            </div>

            {/* Today's Timeline */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Today&apos;s Bell Sequence ({liveEval.zoned.dateStr})</CardTitle>
                <CardDescription>
                  {liveEval.resolved.suppressed
                    ? `Suppressed: ${liveEval.resolved.suppressionReason}`
                    : liveEval.resolved.activeSchedule
                      ? `Running "${liveEval.resolved.activeSchedule.name}"`
                      : 'No active schedule applies today. Activate a schedule in the Schedules tab.'}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {liveEval.resolved.entries.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-4 text-center">No bells scheduled for today.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {liveEval.resolved.entries.map((entry) => {
                      const isNext = liveEval.nextBell?.entry.eventKey === entry.eventKey;
                      const isSkipped = activeConfig.skippedEventKey === entry.eventKey;
                      return (
                        <div
                          key={entry.eventKey}
                          className={`p-3 rounded-lg border flex items-center justify-between gap-2 ${
                            isNext ? 'border-indigo-500 bg-indigo-50/50' : 'bg-card'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-mono font-bold text-sm">{entry.time}</div>
                            <div className="text-sm font-medium truncate">{entry.activityName}</div>
                            <div className="text-xs text-muted-foreground">
                              {BUILT_IN_SOUNDS.find((s) => s.id === entry.soundId)?.name || entry.soundId} · {entry.durationSeconds}s
                            </div>
                          </div>
                          {isSkipped ? (
                            <Badge variant="outline">Skipped</Badge>
                          ) : isNext ? (
                            <Badge className="bg-indigo-600 text-white">Next</Badge>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 2: SCHEDULES & OVERRIDES */}
          <TabsContent value="schedules" className="space-y-4">
            {conflicts.length > 0 && (
              <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-red-900 text-xs space-y-1">
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 text-red-600" /> {conflicts.length} Schedule Conflict(s) Detected
                </div>
                {conflicts.slice(0, 5).map((c, idx) => (
                  <div key={idx}>• {c.reason}</div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
              {/* Schedule list & templates */}
              <Card className="lg:col-span-1">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Schedules</CardTitle>
                  <CardDescription className="text-xs">Templates are added inactive until reviewed.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="space-y-1.5">
                    {activeConfig.schedules.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSelectedScheduleId(s.id)}
                        className={`w-full text-left p-2.5 rounded-lg border text-xs transition ${
                          selectedSchedule?.id === s.id
                            ? 'border-indigo-500 bg-indigo-50/70 font-semibold'
                            : 'hover:bg-muted/50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate">{s.name}</span>
                          <Badge variant={s.active ? 'default' : 'secondary'} className="text-[10px]">
                            {s.active ? 'Active' : 'Off'}
                          </Badge>
                        </div>
                        <div className="text-[11px] text-muted-foreground mt-0.5">
                          {s.entries.length} bells · Priority {s.priority}
                        </div>
                      </button>
                    ))}
                  </div>

                  <div className="border-t pt-3 space-y-2">
                    <Label className="text-xs">Add from Template</Label>
                    <Select
                      value={newTemplateType}
                      onValueChange={(v) => setNewTemplateType(v as BellScheduleTemplateType)}
                    >
                      <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {(Object.keys(TEMPLATE_METADATA) as BellScheduleTemplateType[]).map((k) => (
                          <SelectItem key={k} value={k}>{TEMPLATE_METADATA[k].label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button size="sm" variant="outline" className="w-full" onClick={addTemplateSchedule}>
                      <Plus className="h-3.5 w-3.5 mr-1" /> Add Template
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {/* Selected schedule editor */}
              <Card className="lg:col-span-3">
                {selectedSchedule ? (
                  <>
                    <CardHeader className="pb-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex-1 min-w-[200px]">
                          <Input
                            value={selectedSchedule.name}
                            onChange={(e) => updateScheduleInDraft({ ...selectedSchedule, name: e.target.value })}
                            className="font-semibold text-base"
                          />
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded border text-xs">
                            <Switch
                              checked={selectedSchedule.active}
                              onCheckedChange={(v) => updateScheduleInDraft({ ...selectedSchedule, active: v })}
                            />
                            <span>{selectedSchedule.active ? 'Active' : 'Inactive'}</span>
                          </div>
                          <Button size="sm" variant="outline" onClick={duplicateSelectedSchedule}>
                            <Copy className="h-3.5 w-3.5 mr-1" /> Duplicate
                          </Button>
                          <Button size="sm" variant="outline" onClick={deleteSelectedSchedule}>
                            <Trash2 className="h-3.5 w-3.5 text-red-600" />
                          </Button>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
                        <div>
                          <Label className="text-[11px]">Priority (higher wins)</Label>
                          <Input
                            type="number"
                            value={selectedSchedule.priority}
                            onChange={(e) =>
                              updateScheduleInDraft({ ...selectedSchedule, priority: Number(e.target.value) || 10 })
                            }
                            className="h-8 text-xs"
                          />
                        </div>
                        <div>
                          <Label className="text-[11px]">Optional Start Date</Label>
                          <Input
                            type="date"
                            value={selectedSchedule.startDate || ''}
                            onChange={(e) =>
                              updateScheduleInDraft({ ...selectedSchedule, startDate: e.target.value || undefined })
                            }
                            className="h-8 text-xs"
                          />
                        </div>
                        <div>
                          <Label className="text-[11px]">Optional End Date</Label>
                          <Input
                            type="date"
                            value={selectedSchedule.endDate || ''}
                            onChange={(e) =>
                              updateScheduleInDraft({ ...selectedSchedule, endDate: e.target.value || undefined })
                            }
                            className="h-8 text-xs"
                          />
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                        {selectedSchedule.entries.map((entry, idx) => (
                          <div
                            key={entry.id}
                            className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 rounded-lg border bg-muted/20"
                          >
                            <Input
                              type="time"
                              value={entry.time}
                              onChange={(e) => {
                                const entries = [...selectedSchedule.entries];
                                entries[idx] = { ...entry, time: e.target.value };
                                updateScheduleInDraft({ ...selectedSchedule, entries });
                              }}
                              className="sm:col-span-2 h-8 text-xs font-mono"
                            />
                            <Input
                              value={entry.activityName}
                              onChange={(e) => {
                                const entries = [...selectedSchedule.entries];
                                entries[idx] = { ...entry, activityName: e.target.value };
                                updateScheduleInDraft({ ...selectedSchedule, entries });
                              }}
                              placeholder="Activity name"
                              className="sm:col-span-4 h-8 text-xs"
                            />
                            <Select
                              value={entry.soundId}
                              onValueChange={(v) => {
                                const entries = [...selectedSchedule.entries];
                                entries[idx] = { ...entry, soundId: v as BuiltInBellSoundId };
                                updateScheduleInDraft({ ...selectedSchedule, entries });
                              }}
                            >
                              <SelectTrigger className="sm:col-span-3 h-8 text-xs"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                {BUILT_IN_SOUNDS.map((s) => (
                                  <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <Input
                              type="number"
                              min={1}
                              max={30}
                              value={entry.durationSeconds}
                              onChange={(e) => {
                                const entries = [...selectedSchedule.entries];
                                entries[idx] = {
                                  ...entry,
                                  durationSeconds: Math.max(1, Math.min(30, Number(e.target.value) || 4)),
                                };
                                updateScheduleInDraft({ ...selectedSchedule, entries });
                              }}
                              className="sm:col-span-1 h-8 text-xs"
                              title="Duration (seconds)"
                            />
                            <div className="sm:col-span-2 flex items-center justify-end gap-1">
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-7 w-7"
                                title="Preview sound"
                                onClick={() =>
                                  handleBrowserPreview(
                                    entry.soundId as BuiltInBellSoundId,
                                    Math.min(4, entry.durationSeconds),
                                    entry.volume
                                  )
                                }
                              >
                                <Volume2 className="h-3.5 w-3.5" />
                              </Button>
                              <Switch
                                checked={entry.active}
                                onCheckedChange={(v) => {
                                  const entries = [...selectedSchedule.entries];
                                  entries[idx] = { ...entry, active: v };
                                  updateScheduleInDraft({ ...selectedSchedule, entries });
                                }}
                              />
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-7 w-7 text-red-600"
                                onClick={() => {
                                  const entries = selectedSchedule.entries.filter((x) => x.id !== entry.id);
                                  updateScheduleInDraft({ ...selectedSchedule, entries });
                                }}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t">
                        <Button size="sm" variant="outline" onClick={addEntryToSelected}>
                          <Plus className="h-4 w-4 mr-1" /> Add Bell Entry
                        </Button>
                        <Button
                          size="sm"
                          disabled={saving}
                          onClick={() => saveConfig(activeConfig, `Saved schedule "${selectedSchedule.name}".`)}
                        >
                          {saving ? 'Saving...' : 'Save All Schedule Changes'}
                        </Button>
                      </div>
                    </CardContent>
                  </>
                ) : (
                  <CardContent className="p-8 text-center text-sm text-muted-foreground">
                    Add a schedule from the template selector on the left.
                  </CardContent>
                )}
              </Card>
            </div>

            {/* Temporary Overrides */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-1.5">
                  <span>Temporary Calendar Overrides (Exams, Holidays, Special Events)</span>
                  <QuickGuideInfoButton
                    moduleId="smart-bell"
                    topicId="temporary-bell-override"
                    label="Temporary Bell Override"
                  />
                </CardTitle>
                <CardDescription>
                  Temporarily suspend bells or switch to an alternative schedule for specific dates without altering your normal schedule.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-end">
                  <div>
                    <Label className="text-xs">Override Name</Label>
                    <Input value={ovName} onChange={(e) => setOvName(e.target.value)} placeholder="e.g. End of Term Exams" />
                  </div>
                  <div>
                    <Label className="text-xs">Start Date</Label>
                    <Input type="date" value={ovStart} onChange={(e) => setOvStart(e.target.value)} />
                  </div>
                  <div>
                    <Label className="text-xs">End Date</Label>
                    <Input type="date" value={ovEnd} onChange={(e) => setOvEnd(e.target.value)} />
                  </div>
                  <div>
                    <Label className="text-xs">Action</Label>
                    <Select value={ovMode} onValueChange={(v) => setOvMode(v as any)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="suspend_all">Suspend All Bells</SelectItem>
                        <SelectItem value="use_schedule">Use Alternative Schedule</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <Button onClick={addOverride}>Add Override</Button>
                </div>
                {ovMode === 'use_schedule' && (
                  <div className="max-w-xs">
                    <Label className="text-xs">Select Override Schedule</Label>
                    <Select value={ovScheduleId} onValueChange={setOvScheduleId}>
                      <SelectTrigger><SelectValue placeholder="Choose schedule" /></SelectTrigger>
                      <SelectContent>
                        {activeConfig.schedules.map((s) => (
                          <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {activeConfig.overrides.length > 0 && (
                  <div className="space-y-2">
                    {activeConfig.overrides.map((ov) => (
                      <div key={ov.id} className="flex items-center justify-between p-2.5 rounded border text-xs">
                        <div>
                          <strong>{ov.name}</strong> · {ov.startDate} to {ov.endDate} ·{' '}
                          <Badge variant="outline">
                            {ov.mode === 'suspend_all' ? 'Suspend All' : 'Override Schedule'}
                          </Badge>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            saveConfig(
                              { ...activeConfig, overrides: activeConfig.overrides.filter((x) => x.id !== ov.id) },
                              `Removed override "${ov.name}".`
                            )
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5 text-red-600" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 3: SOUND LIBRARY */}
          <TabsContent value="sounds" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Built-In Original Sound Library (8 Routine Sounds)</CardTitle>
                <CardDescription>
                  Programmatically synthesized, zero-copyright, cached locally offline by the controller, and distinct from emergency fire alarms. Zero AI or SMS credits consumed.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {BUILT_IN_SOUNDS.map((sound) => (
                  <div key={sound.id} className="p-3.5 rounded-lg border flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="font-semibold text-sm flex items-center gap-2">
                        {sound.name}
                        <Badge variant="outline" className="text-[10px]">{sound.defaultDurationSeconds}s</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">{sound.description}</p>
                      <p className="text-[11px] text-emerald-700">{sound.distinctFromFireAlarmNote}</p>
                    </div>
                    <Button
                      size="sm"
                      variant={previewingSoundId === sound.id ? 'destructive' : 'outline'}
                      onClick={() =>
                        previewingSoundId === sound.id
                          ? handleStopSound()
                          : handleBrowserPreview(sound.id, sound.defaultDurationSeconds, manualVolume)
                      }
                    >
                      {previewingSoundId === sound.id ? (
                        <><Square className="h-3.5 w-3.5 mr-1" /> Stop</>
                      ) : (
                        <><Volume2 className="h-3.5 w-3.5 mr-1" /> Preview</>
                      )}
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Reusable Prerecorded Announcements (Zero AI Credit Usage)</CardTitle>
                <CardDescription>
                  Schools may record short announcements once as local WAV/MP3 files (max 2 MB, 30s) and reuse them offline without invoking AI services per playback.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {PRERECORDED_ANNOUNCEMENT_EXAMPLES.map((a) => (
                  <div key={a.id} className="p-2.5 rounded border bg-muted/20">
                    <strong>{a.label}:</strong> &ldquo;{a.text}&rdquo;
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 4: CONTROLLER & PAIRING */}
          <TabsContent value="controller" className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <Card className="border-emerald-200 bg-emerald-50/30">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Laptop className="h-4 w-4 text-emerald-700" /> Pathway A — Existing PC + Speakers
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground space-y-2.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Badge className="bg-emerald-600 text-white">Ready Now (Primary)</Badge>
                    <Badge variant="outline" className="text-[11px]">Controller v1.1.0 · Win 10/11 · Node 18+ LTS</Badge>
                  </div>
                  <p>
                    Download the Windows Local Controller package below, extract to <code>C:\SmartBell\</code>, drop in your <code>pairing-config.json</code>, and double-click <code>setup.bat</code>. Runs silently in the background, works offline, and auto-starts after Windows sign-in (works without administrator rights).
                  </p>
                  <div className="pt-0.5 flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="default" asChild className="bg-emerald-700 hover:bg-emerald-800 text-white">
                      <a href="/downloads/GAM_EDU_SmartSchoolBell_Windows_Controller.zip" download="GAM_EDU_SmartSchoolBell_Windows_Controller.zip">
                        <Download className="h-3.5 w-3.5 mr-1.5" /> Download Windows Controller (.zip)
                      </a>
                    </Button>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Contains zero school credentials or tokens. Starts automatically after Windows sign-in (for unattended startup before sign-in, enable Windows auto-sign-in or ask IT to set the Scheduled Task).
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Smartphone className="h-4 w-4 text-indigo-700" /> Pathway B — Dedicated Android Device
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  <Badge variant="outline" className="mb-2">Architectural Provision</Badge>
                  <p>Pairing &amp; sync APIs are ready for a dedicated Android kiosk companion. Standard mobile browser tabs are not recommended for unattended background bells.</p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Zap className="h-4 w-4 text-amber-700" /> Pathway C — Physical Electric Siren
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  <Badge variant="outline" className="mb-2">Future Hardware Adapter</Badge>
                  <p>Output adapter is decoupled from scheduling for future certified relay integration. Mains electrical installation must be done by a qualified electrician.</p>
                </CardContent>
              </Card>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Pair a New Local Controller</CardTitle>
                  <CardDescription>
                    Only paired primary devices execute bell schedules. Opening GAM EDU on phones or teacher laptops never triggers bells.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div>
                    <Label className="text-xs">Device Name</Label>
                    <Input value={pairName} onChange={(e) => setPairName(e.target.value)} placeholder="Main Office Bell PC" />
                  </div>
                  <div>
                    <Label className="text-xs">Physical Location</Label>
                    <Input value={pairLocation} onChange={(e) => setPairLocation(e.target.value)} placeholder="Administration Block" />
                  </div>
                  <div>
                    <Label className="text-xs">Equipment Pathway</Label>
                    <Select value={pairPathway} onValueChange={(v) => setPairPathway(v as BellEquipmentPathway)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="computer-audio">Pathway A — Computer &amp; Loudspeakers (Supported)</SelectItem>
                        <SelectItem value="android-kiosk">Pathway B — Dedicated Android Device (Provision)</SelectItem>
                        <SelectItem value="hardware-relay">Pathway C — Physical Electric Siren Relay (Future)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <Button onClick={handlePairDevice} className="w-full">
                    Generate Secure Pairing Bundle
                  </Button>

                  {latestPairingBundle && (
                    <div className="p-3 rounded-lg border border-emerald-300 bg-emerald-50 space-y-2 text-xs">
                      <div className="font-semibold text-emerald-900 flex items-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4" /> Pairing Token Created (Shown Once)
                      </div>
                      <p className="text-emerald-800">
                        Download <code>pairing-config.json</code> and place it on the school bell PC. Only the SHA-256 hash is stored on the server.
                      </p>
                      <Button size="sm" onClick={handleDownloadPairingConfig}>
                        <Download className="h-3.5 w-3.5 mr-1.5" /> Download pairing-config.json
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Paired Controller Devices ({devices.length})</CardTitle>
                  <CardDescription>
                    Only ONE primary controller per zone plays bells, preventing duplicate playback.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {devices.length === 0 ? (
                    <p className="text-sm text-muted-foreground py-6 text-center">No controllers paired yet.</p>
                  ) : (
                    devices.map((dev) => (
                      <div key={dev.id} className="p-3 rounded-lg border flex items-center justify-between gap-2 text-xs">
                        <div className="space-y-0.5 min-w-0">
                          <div className="font-semibold flex items-center gap-1.5 flex-wrap">
                            <span>{dev.deviceName}</span>
                            {dev.status === 'revoked' ? (
                              <Badge variant="destructive">Revoked</Badge>
                            ) : dev.isPrimary ? (
                              <Badge className="bg-emerald-600 text-white">Primary</Badge>
                            ) : (
                              <Badge variant="secondary">Standby</Badge>
                            )}
                          </div>
                          <div className="text-muted-foreground">
                            {dev.pathway} · {dev.locationLabel || dev.zone}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {dev.lastSeenAt
                              ? `Last seen: ${new Date(dev.lastSeenAt).toLocaleString()}`
                              : 'Never connected yet'}
                          </div>
                        </div>
                        {dev.status === 'active' && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            {!dev.isPrimary && (
                              <Button size="sm" variant="outline" onClick={() => handleSetPrimary(dev.id)}>
                                Set Primary
                              </Button>
                            )}
                            <Button size="sm" variant="destructive" onClick={() => handleRevokeDevice(dev.id)}>
                              Revoke
                            </Button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* TAB 5: ACTIVITY & AUDIT LOG */}
          <TabsContent value="logs">
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <History className="h-4 w-4" /> Recent Bell Activity &amp; Audit Log
                </CardTitle>
                <CardDescription>
                  Note: &ldquo;Software-Reported Played&rdquo; means the local controller executed audio playback without OS error; physical loudspeaker output depends on amplifier/speaker power.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {logs.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-6 text-center">No bell activity logged yet.</p>
                ) : (
                  <div className="space-y-2">
                    {logs.map((log) => (
                      <div key={log.id} className="p-2.5 rounded border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs">
                        <div>
                          <div className="font-medium flex items-center gap-1.5 flex-wrap">
                            <Badge variant="outline" className="text-[10px]">{log.kind}</Badge>
                            <span>{log.summary}</span>
                          </div>
                          <div className="text-[11px] text-muted-foreground mt-0.5">
                            Outcome: {log.outcome}
                            {log.actorName ? ` · By ${log.actorName}` : ''}
                            {log.deviceName ? ` · Device: ${log.deviceName}` : ''}
                          </div>
                        </div>
                        <div className="text-[11px] text-muted-foreground font-mono shrink-0">
                          {new Date(log.timestamp).toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
