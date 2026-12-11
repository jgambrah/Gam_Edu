
'use client';

import { useState, useMemo, useEffect } from 'react';
import { useAuth, useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { useRole } from '@/context/role-context';
import { collection, query, orderBy, addDoc, deleteDoc, doc, Timestamp, serverTimestamp, where , onSnapshot, getDocs, writeBatch } from 'firebase/firestore';
import { CALENDAR_EVENT_DAY_KIND, calendarDayDocId, calendarDayRecordsForEvent } from '@/lib/school-calendar';
import { dayKeyOf } from '@/lib/term';
import { logAuditEvent } from '@/lib/audit';
import { CalendarReadinessPanel, useCalendarReadiness } from './CalendarReadinessPanel';
import { 
  Calendar as CalendarIcon, ChevronLeft, ChevronRight, Plus, 
  MapPin, Clock, Trash2, Loader2, Info, Wand2 
} from 'lucide-react';
import { 
  format, startOfMonth, endOfMonth, startOfWeek, endOfWeek, 
  eachDayOfInterval, isSameMonth, isSameDay, addMonths, subMonths 
} from 'date-fns';

// UI Components
import { SectionHeroBanner } from '@/components/common/SectionHeroBanner';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { ScrollArea } from '@/components/ui/scroll-area';
import { generateEvent } from '@/ai/flows/generate-event-flow';
import { useCurrentSchool } from '@/hooks/use-current-school'; // SAAS IMPORT

// --- TYPES ---
type EventType = 'Academic' | 'Holiday' | 'Sports' | 'Meeting' | 'Event'
  | 'Mid-term Break' | 'School Closure' | 'Exceptional School Day' | 'Vacation Session';

interface SchoolEvent {
  id: string;
  title: string;
  description?: string;
  date: Timestamp;
  /** Last day (yyyy-MM-dd) of a multi-day period; absent for one-day events. */
  endDateStr?: string;
  type: EventType;
  location?: string;
  time?: string;
  schoolId?: string; // SAAS
}

// --- HELPERS ---
const EVENT_COLORS: Record<EventType, string> = {
  'Academic': 'bg-blue-100 text-blue-700 border-blue-200',
  'Holiday': 'bg-red-100 text-red-700 border-red-200',
  'Sports': 'bg-green-100 text-green-700 border-green-200',
  'Meeting': 'bg-purple-100 text-purple-700 border-purple-200',
  'Event': 'bg-orange-100 text-orange-700 border-orange-200',
  'Mid-term Break': 'bg-rose-100 text-rose-700 border-rose-200',
  'School Closure': 'bg-rose-200 text-rose-800 border-rose-300',
  'Exceptional School Day': 'bg-sky-100 text-sky-700 border-sky-200',
  'Vacation Session': 'bg-teal-100 text-teal-700 border-teal-200',
};

/** Types that decide attendance and daily charges (written to schoolCalendarDays as well). */
const isAcademicDayType = (t: string) => !!CALENDAR_EVENT_DAY_KIND[t];
const isOpenSessionType = (t: string) => t === 'Exceptional School Day' || t === 'Vacation Session';

/** Does an event (one day, or a period up to endDateStr) cover this calendar day? */
function eventCovers(e: SchoolEvent, day: Date): boolean {
  const start = dayKeyOf(e.date);
  const key = format(day, 'yyyy-MM-dd');
  return !!start && key >= start && key <= (e.endDateStr || start);
}

// --- COMPONENT: Add Event Form ---
function AddEventForm({ open, setOpen, selectedDate, schoolId }: { open: boolean, setOpen: (o: boolean) => void, selectedDate: Date, schoolId: string }) {
    const firestore = useFirestore();
    const { toast } = useToast();
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isGenerating, setIsGenerating] = useState(false);

    const [aiKeyPoints, setAiKeyPoints] = useState('');
    const [title, setTitle] = useState('');
    const [type, setType] = useState<EventType>('Academic');
    const [dateStr, setDateStr] = useState(format(selectedDate, 'yyyy-MM-dd'));
    const [time, setTime] = useState('');
    const [location, setLocation] = useState('');
    const [description, setDescription] = useState('');
    const [endDateStr, setEndDateStr] = useState('');
    const [classIds, setClassIds] = useState<string[]>([]);
    const [services, setServices] = useState<{ canteen: boolean; transport: boolean }>({ canteen: false, transport: false });
    const { user } = useUser();
    const classesQuery = useMemoFirebase(() => (firestore && schoolId && open) ? query(collection(firestore, 'classes'), where('schoolId', '==', schoolId)) : null, [firestore, schoolId, open]);
    const { data: classList } = useCollection<any>(classesQuery);

    const handleGenerateWithAI = async () => {
      if (!aiKeyPoints.trim()) {
        toast({ variant: 'destructive', title: 'Key points required for AI.' });
        return;
      }
      setIsGenerating(true);
      toast({ title: 'AI is thinking...' });
      try {
        const result = await generateEvent({ keyPoints: aiKeyPoints });
        setTitle(result.title);
        setDescription(result.description);
        toast({ title: 'Event details generated!' });
      } catch (error) {
        toast({ variant: 'destructive', title: 'AI Error' });
      } finally {
        setIsGenerating(false);
      }
    };


    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!title || !dateStr || !firestore) return;
        
        setIsSubmitting(true);
        try {
            const eventDate = new Date(dateStr);
            const academic = isAcademicDayType(type);
            const lastDay = academic && endDateStr ? endDateStr : '';
            // Validate the range before anything is written.
            const preview = academic ? calendarDayRecordsForEvent({ schoolId, eventId: 'preview', type, fromDate: dateStr, toDate: lastDay || null, updatedBy: user?.uid || '' }) : [];

            const eventRef = await addDoc(collection(firestore, 'school_calendar'), {
                title,
                type,
                description,
                location,
                time,
                date: Timestamp.fromDate(eventDate),
                ...(lastDay ? { endDateStr: lastDay } : {}),
                ...(academic && isOpenSessionType(type) ? { classIds, services } : {}),
                createdAt: serverTimestamp(),
                schoolId: schoolId // SAAS
            });

            if (academic) {
                // The attendance register and daily charges read these per-day records (Firestore rules too).
                const records = calendarDayRecordsForEvent({
                    schoolId, eventId: eventRef.id, type, fromDate: dateStr, toDate: lastDay || null,
                    classIds: isOpenSessionType(type) ? classIds : null, services: isOpenSessionType(type) ? services : null,
                    reason: title, updatedBy: user?.uid || '',
                });
                const batch = writeBatch(firestore);
                records.forEach(r => batch.set(doc(firestore, 'schoolCalendarDays', calendarDayDocId(schoolId, r.dateStr)), { ...r, updatedAt: serverTimestamp() }));
                await batch.commit();
                void logAuditEvent({
                    firestore, schoolId, userId: user?.uid, userName: user?.displayName || user?.email || 'Administrator',
                    action: 'ACADEMIC_CALENDAR_DAYS_SET',
                    details: `${type}: ${dateStr}${lastDay ? ` to ${lastDay}` : ''} (${preview.length} day(s)) — ${title}`,
                }).catch(() => undefined);
            }

            toast({ title: 'Success', description: academic ? 'Added. Attendance and daily charges follow this from now on.' : 'Event added to calendar.' });
            setOpen(false);
            setTitle(''); setDescription(''); setTime(''); setLocation(''); setAiKeyPoints(''); setEndDateStr(''); setClassIds([]); setServices({ canteen: false, transport: false });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent className="sm:max-w-[600px]">
                <DialogHeader>
                    <DialogTitle>Add School Event</DialogTitle>
                    <DialogDescription>Add a new event to the public school calendar.</DialogDescription>
                </DialogHeader>
                 <div className="space-y-3 p-4 bg-muted/50 rounded-lg border">
                    <Label className="flex items-center gap-2 font-semibold"><Wand2 className="h-4 w-4 text-primary"/> AI Assistant</Label>
                    <div className="flex items-center gap-2">
                        <Input 
                            value={aiKeyPoints} 
                            onChange={e => setAiKeyPoints(e.target.value)} 
                            placeholder="e.g., PTA meeting for JHS 1 parents"
                        />
                        <Button onClick={handleGenerateWithAI} disabled={isGenerating || !aiKeyPoints.trim()}>
                            {isGenerating ? <Loader2 className="h-4 w-4 animate-spin"/> : "Generate"}
                        </Button>
                    </div>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4 py-2">
                    <div className="space-y-2">
                        <Label>Event Title *</Label>
                        <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="AI will generate this, or you can type it." required />
                    </div>
                    <div className="space-y-2">
                        <Label>Description</Label>
                        <Textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="AI will generate this, or you can type it." />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <Label>Date *</Label>
                            <Input type="date" value={dateStr} onChange={e => setDateStr(e.target.value)} required />
                        </div>
                        <div className="space-y-2">
                            <Label>Category</Label>
                            <Select value={type} onValueChange={(v) => setType(v as EventType)}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    {Object.keys(EVENT_COLORS).map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                    {isAcademicDayType(type) && (
                        <div className="space-y-3 rounded-lg border bg-slate-50 p-3">
                            <p className="text-xs text-slate-600">
                                {isOpenSessionType(type)
                                    ? 'Attendance may be recorded on these days. Daily charges apply only to the services ticked.'
                                    : 'No routine attendance and no daily canteen or transport charges on these days.'}
                            </p>
                            <div className="space-y-2">
                                <Label>Last day (optional, for a period)</Label>
                                <Input type="date" value={endDateStr} min={dateStr} onChange={e => setEndDateStr(e.target.value)} />
                            </div>
                            {isOpenSessionType(type) && (
                                <>
                                    <div className="flex flex-wrap gap-4 text-sm">
                                        <label className="flex items-center gap-2"><input type="checkbox" checked={services.canteen} onChange={e => setServices(s => ({ ...s, canteen: e.target.checked }))} /> Charge canteen</label>
                                        <label className="flex items-center gap-2"><input type="checkbox" checked={services.transport} onChange={e => setServices(s => ({ ...s, transport: e.target.checked }))} /> Charge transport</label>
                                    </div>
                                    <div className="space-y-1">
                                        <Label>Classes (none ticked = whole school)</Label>
                                        <div className="flex max-h-28 flex-wrap gap-2 overflow-y-auto text-xs">
                                            {(classList || []).map((c: any) => (
                                                <label key={c.id} className="flex items-center gap-1 rounded border bg-white px-2 py-1">
                                                    <input type="checkbox" checked={classIds.includes(c.id)} onChange={e => setClassIds(ids => e.target.checked ? [...ids, c.id] : ids.filter(x => x !== c.id))} />
                                                    {c.name || c.id}
                                                </label>
                                            ))}
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>
                    )}
                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2"><Label>Time (Optional)</Label><Input value={time} onChange={e => setTime(e.target.value)} placeholder="09:00 AM" /></div>
                        <div className="space-y-2"><Label>Location (Optional)</Label><Input value={location} onChange={e => setLocation(e.target.value)} placeholder="Main Hall" /></div>
                    </div>
                    <Button type="submit" className="w-full" disabled={isSubmitting}>
                        {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : "Save Event"}
                    </Button>
                </form>
            </DialogContent>
        </Dialog>
    );
}

// --- MAIN PAGE ---
export default function SchoolCalendarPageContent() {
  const firestore = useFirestore();
  const { role } = useRole();
  const { toast } = useToast();
  const { schoolId, loading: isLoadingSchool } = useCurrentSchool();

  const canManage = ['Administrator', 'Director'].includes(role || '');
  const { user } = useUser();
  const [isSyncingHolidays, setIsSyncingHolidays] = useState(false);

  // Calendar Navigation State
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [isAddOpen, setIsAddOpen] = useState(false);

    // Fetch Events (SAAS Aware with resilient fallback)
  const [events, setEvents] = useState<SchoolEvent[] | null>(null);
  const [isLoadingEvents, setIsLoadingEvents] = useState(true);

  useEffect(() => {
    if (!firestore || !schoolId) {
      setIsLoadingEvents(false);
      setEvents([]);
      return;
    }
    const q = query(
      collection(firestore, 'school_calendar'),
      where('schoolId', '==', schoolId),
      orderBy('date', 'asc')
    );
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const evs: SchoolEvent[] = [];
        snapshot.forEach(doc => {
          evs.push({ ...(doc.data() as SchoolEvent), id: doc.id });
        });
        setEvents(evs);
        setIsLoadingEvents(false);
      },
      (err) => {
        console.warn('[CalendarClient] Calendar events notice (graceful fallback):', err?.message);
        setEvents([]);
        setIsLoadingEvents(false);
      }
    );
    return () => unsubscribe();
  }, [firestore, schoolId]);

  const isLoading = isLoadingEvents || isLoadingSchool;
  const readiness = useCalendarReadiness(canManage ? schoolId : null, events?.length);

  // Generate Calendar Grid
  const daysInGrid = useMemo(() => {
      const monthStart = startOfMonth(currentMonth);
      const monthEnd = endOfMonth(monthStart);
      const startDate = startOfWeek(monthStart);
      const endDate = endOfWeek(monthEnd);
      return eachDayOfInterval({ start: startDate, end: endDate });
  }, [currentMonth]);

  // Navigation Handlers
  const nextMonth = () => setCurrentMonth(addMonths(currentMonth, 1));
  const prevMonth = () => setCurrentMonth(subMonths(currentMonth, 1));
  const jumpToToday = () => {
      const today = new Date();
      setCurrentMonth(today);
      setSelectedDate(today);
  };

  // Filter events for the selected date
  const selectedDayEvents = useMemo(() => {
      if (!events) return [];
      return events.filter(e => eventCovers(e, selectedDate));
  }, [events, selectedDate]);

  const handleDelete = async (id: string) => {
      if (!confirm("Delete this event?") || !firestore) return;
      try {
          const ev = events?.find(e => e.id === id);
          if (ev && isAcademicDayType(ev.type) && schoolId) {
              // Its days return to the normal rules. Records are kept (marked Cleared) for the audit trail.
              const snap = await getDocs(query(collection(firestore, 'schoolCalendarDays'), where('schoolId', '==', schoolId), where('eventId', '==', id)));
              if (!snap.empty) {
                  const batch = writeBatch(firestore);
                  snap.docs.forEach(d => batch.set(d.ref, { ...d.data(), kind: 'Cleared', attendance: 'routine', clearedFromEventType: ev.type, updatedBy: user?.uid || '', updatedAt: serverTimestamp() }));
                  await batch.commit();
              }
              void logAuditEvent({ firestore, schoolId, userId: user?.uid, userName: user?.displayName || user?.email || 'Administrator',
                  action: 'ACADEMIC_CALENDAR_DAYS_CLEARED', details: `${ev.type} "${ev.title}" removed (${snap.size} day(s) back to normal rules)` }).catch(() => undefined);
          }
          await deleteDoc(doc(firestore, 'school_calendar', id));
          toast({ title: "Deleted" });
      } catch (e: any) {
          toast({ variant: 'destructive', title: "Error", description: e.message });
      }
  };

  // Holidays added before the attendance controls existed have no per-day records yet (the rules cannot see them).
  const legacyHolidays = useMemo(() => (events || []).filter(e => e.type === 'Holiday'), [events]);
  const applyLegacyHolidays = async () => {
      if (!firestore || !schoolId || legacyHolidays.length === 0) return;
      setIsSyncingHolidays(true);
      try {
          const existing = await getDocs(query(collection(firestore, 'schoolCalendarDays'), where('schoolId', '==', schoolId)));
          const have = new Set(existing.docs.map(d => d.id));
          const batch = writeBatch(firestore);
          let n = 0;
          for (const ev of legacyHolidays) {
              const from = dayKeyOf(ev.date);
              if (!from) continue;
              for (const r of calendarDayRecordsForEvent({ schoolId, eventId: ev.id, type: 'Holiday', fromDate: from, toDate: ev.endDateStr || null, reason: ev.title, updatedBy: user?.uid || '' })) {
                  const id = calendarDayDocId(schoolId, r.dateStr);
                  if (have.has(id) || n >= 400) continue;
                  batch.set(doc(firestore, 'schoolCalendarDays', id), { ...r, updatedAt: serverTimestamp() });
                  have.add(id);
                  n++;
              }
          }
          if (n > 0) await batch.commit();
          void logAuditEvent({ firestore, schoolId, userId: user?.uid, userName: user?.displayName || user?.email || 'Administrator',
              action: 'ACADEMIC_CALENDAR_HOLIDAYS_APPLIED', details: `${n} holiday day(s) applied to attendance and daily charges` }).catch(() => undefined);
          toast({ title: 'Holidays applied', description: n > 0 ? `${n} holiday day(s) now block routine attendance and daily charges.` : 'All holidays were already applied.' });
      } catch (e: any) {
          toast({ variant: 'destructive', title: 'Error', description: e.message });
      } finally {
          setIsSyncingHolidays(false);
      }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {canManage && <CalendarReadinessPanel readiness={readiness} />}
      {canManage && schoolId && legacyHolidays.length > 0 && (
        <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between">
          <p>Holidays on this calendar decide attendance and daily charges once applied. Apply any added earlier.</p>
          <Button size="sm" variant="outline" onClick={applyLegacyHolidays} disabled={isSyncingHolidays}>
            {isSyncingHolidays && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Apply holidays
          </Button>
        </div>
      )}
      
      {/* STANDARDIZED SECTION HERO BANNER */}
      <SectionHeroBanner
        title="School Calendar"
        subtitle="Track upcoming campus events, institutional holidays, exam periods, and academic term schedules."
        eyebrow="CAMPUS SCHEDULE"
        icon={CalendarIcon}
        className="bg-gradient-to-r from-slate-900 via-slate-900 to-indigo-950/80 border border-slate-800/80 rounded-2xl"
        actions={
          canManage && schoolId ? (
            <Button
              onClick={() => setIsAddOpen(true)}
              className="h-9 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs uppercase tracking-wider px-4 gap-1.5 shadow-sm transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer flex items-center shrink-0"
            >
              <Plus className="h-4 w-4 text-slate-950" />
              <span>Add Event</span>
            </Button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          
          {/* LEFT: CALENDAR GRID */}
          <Card className="lg:col-span-2 border-t-4 border-t-indigo-500 shadow-sm">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <div className="flex items-center gap-2">
                      <h2 className="text-xl font-bold text-slate-800">
                          {format(currentMonth, 'MMMM yyyy')}
                      </h2>
                  </div>
                  <div className="flex gap-1">
                      <Button variant="outline" size="sm" onClick={prevMonth}><ChevronLeft className="h-4 w-4"/></Button>
                      <Button variant="outline" size="sm" onClick={jumpToToday}>Today</Button>
                      <Button variant="outline" size="sm" onClick={nextMonth}><ChevronRight className="h-4 w-4"/></Button>
                  </div>
              </CardHeader>
              <CardContent>
                  {/* Weekday Headers */}
                  <div className="grid grid-cols-7 mb-2 text-center">
                      {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                          <div key={day} className="text-xs font-bold text-slate-400 uppercase tracking-wider py-2">
                              {day}
                          </div>
                      ))}
                  </div>
                  
                  {/* Days Grid */}
                  <div className="grid grid-cols-7 gap-1">
                      {daysInGrid.map((day, idx) => {
                          const isToday = isSameDay(day, new Date());
                          const isSelected = isSameDay(day, selectedDate);
                          const isCurrentMonth = isSameMonth(day, currentMonth);
                          
                          // Find events for this specific day
                          const dayEvents = events?.filter(e => eventCovers(e, day)) || [];

                          return (
                              <div 
                                  key={idx}
                                  onClick={() => setSelectedDate(day)}
                                  className={`
                                      min-h-[100px] p-2 border rounded-md cursor-pointer transition-all flex flex-col justify-between group
                                      ${!isCurrentMonth ? 'bg-slate-50 text-slate-400' : 'bg-white'}
                                      ${isSelected ? 'ring-2 ring-indigo-500 z-10' : 'hover:border-indigo-300'}
                                      ${isToday ? 'bg-indigo-50 font-bold text-indigo-700' : ''}
                                  `}
                              >
                                  <div className="flex justify-between items-start">
                                      <span className={`text-sm ${!isCurrentMonth ? 'opacity-50' : ''}`}>{format(day, 'd')}</span>
                                      {isToday && <span className="h-2 w-2 rounded-full bg-indigo-500"></span>}
                                  </div>

                                  {/* Event Dots / Tiny Bars */}
                                  <div className="space-y-1 mt-1">
                                      {dayEvents.slice(0, 3).map(event => (
                                          <div 
                                              key={event.id} 
                                              className={`text-[10px] truncate px-1 rounded ${EVENT_COLORS[event.type]} bg-opacity-50 border-0`}
                                          >
                                              {event.title}
                                          </div>
                                      ))}
                                      {dayEvents.length > 3 && (
                                          <div className="text-[10px] text-slate-400 pl-1">
                                              + {dayEvents.length - 3} more
                                          </div>
                                      )}
                                  </div>
                              </div>
                          );
                      })}
                  </div>
              </CardContent>
          </Card>

          {/* RIGHT: SELECTED DAY DETAILS */}
          <div className="space-y-6">
              <Card className="h-full border-t-4 border-t-orange-400 shadow-sm flex flex-col">
                  <CardHeader className="pb-3 border-b bg-slate-50/50">
                      <CardTitle className="text-lg flex items-center gap-2">
                          <div className="bg-orange-100 p-2 rounded-md text-orange-600">
                              <span className="text-xl font-bold">{format(selectedDate, 'd')}</span>
                          </div>
                          <div className="flex flex-col">
                              <span>{format(selectedDate, 'EEEE')}</span>
                              <span className="text-xs text-muted-foreground font-normal">{format(selectedDate, 'MMMM yyyy')}</span>
                          </div>
                      </CardTitle>
                  </CardHeader>
                  <CardContent className="flex-1 p-0">
                      <ScrollArea className="h-[500px] p-4">
                          {isLoading ? (
                              <div className="text-center py-10"><Loader2 className="h-6 w-6 animate-spin mx-auto text-slate-400"/></div>
                          ) : selectedDayEvents.length === 0 ? (
                              <div className="text-center py-12 text-slate-400">
                                  <Info className="h-10 w-10 mx-auto mb-2 opacity-20"/>
                                  <p>No events scheduled for this day.</p>
                                  {canManage && (
                                      <Button variant="link" onClick={() => setIsAddOpen(true)} className="mt-2">
                                          + Add Event
                                      </Button>
                                  )}
                              </div>
                          ) : (
                              <div className="space-y-3">
                                  {selectedDayEvents.map(event => (
                                      <div key={event.id} className={`p-3 rounded-lg border ${EVENT_COLORS[event.type]} bg-opacity-10 relative group`}>
                                          <div className="flex justify-between items-start">
                                              <Badge variant="outline" className={`mb-2 ${EVENT_COLORS[event.type]} bg-white`}>
                                                  {event.type}
                                              </Badge>
                                              {canManage && (
                                                  <button onClick={() => handleDelete(event.id)} className="text-red-400 hover:text-red-600 opacity-0 group-hover:opacity-100 transition-opacity">
                                                      <Trash2 className="h-4 w-4"/>
                                                  </button>
                                              )}
                                          </div>
                                          <h4 className="font-bold text-slate-800">{event.title}</h4>
                                          
                                          {event.time && (
                                              <div className="flex items-center gap-2 text-sm text-slate-600 mt-1">
                                                  <Clock className="h-3 w-3"/> {event.time}
                                              </div>
                                          )}
                                          {event.location && (
                                              <div className="flex items-center gap-2 text-sm text-slate-600 mt-1">
                                                  <MapPin className="h-3 w-3"/> {event.location}
                                              </div>
                                          )}
                                          {event.description && (
                                              <p className="text-sm text-slate-500 mt-2 pt-2 border-t border-slate-200/50">
                                                  {event.description}
                                              </p>
                                          )}
                                      </div>
                                  ))}
                              </div>
                          )}
                      </ScrollArea>
                  </CardContent>
              </Card>
          </div>
      </div>

      {/* MODAL */}
      {schoolId && <AddEventForm open={isAddOpen} setOpen={setIsAddOpen} selectedDate={selectedDate} schoolId={schoolId}/>}
    </div>
  );
}
