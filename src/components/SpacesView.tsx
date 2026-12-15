import React, { useMemo, useRef, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  AlertTriangle,
  Bike,
  Calendar,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  List,
  Map as MapIcon,
  MapPin,
  Pencil,
  Plus,
  Presentation,
  RefreshCw,
  Sprout,
  Store,
  Trash2,
  UploadCloud,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { clearGoogleAccessToken, db, handleFirestoreError, OperationType } from '../firebase';
import type { CasaleEvent, CircleId, ShiftSlot, SpaceId } from '../types';
import {
  CASALE_SPACES,
  CIRCLES,
  getCircleLabel,
  getCircleShort,
  getSpaceName,
  hoursUntilEvent,
  makeSafeId,
  WORKSPACE_ID,
} from '../types';
import { exportEventsToIcs } from '../utils/exportAndIcs';
import {
  createSharedGoogleCalendarEvent,
  deleteSharedGoogleCalendarEvent,
  GoogleCalendarApiError,
  SHARED_GOOGLE_CALENDAR_AGENDA_EMBED_URL,
  SHARED_GOOGLE_CALENDAR_EMBED_URL,
  SHARED_GOOGLE_CALENDAR_SHORT_URL,
  type CreateGoogleCalendarEventInput,
  type GoogleCalendarEvent,
} from '../utils/googleCalendar';

interface Props {
  userUid: string;
  userName: string;
  isAdmin: boolean;
  activeCircle: CircleId | 'all';
  events: CasaleEvent[];
  googleAccessToken: string | null;
  googleEvents: GoogleCalendarEvent[];
  googleCalLoading: boolean;
  googleCalError: string | null;
  onConnectGoogleCalendar: () => void;
  onRefreshGoogleCalendar: () => void;
  onNotify: (msg: string) => void;
}

type SpacesTab = 'calendar' | 'gcal' | 'list' | 'map';

const DEFAULT_SHIFT_ROLES = [
  'Bar / Spina',
  'Cucina',
  'Cassa',
  'Pulizie',
  'Banchi Mercato',
  'Apertura / Chiusura',
];

const WEEKDAYS_IT = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];

const MONTHS_IT = [
  'Gennaio',
  'Febbraio',
  'Marzo',
  'Aprile',
  'Maggio',
  'Giugno',
  'Luglio',
  'Agosto',
  'Settembre',
  'Ottobre',
  'Novembre',
  'Dicembre',
];

const SPACE_ICONS: Record<SpaceId, React.ComponentType<{ className?: string }>> = {
  taverna: UtensilsCrossed,
  cortile_mercato: Store,
  ciclofficina: Bike,
  sala_corsi: Presentation,
  sala_riunioni: Users,
  orto: Sprout,
};

function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function toIsoDate(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

function formatItalianFullDate(isoDate: string): string {
  const dt = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(dt.getTime())) return isoDate;
  return dt.toLocaleDateString('it-IT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function buildMonthGrid(year: number, monthIndex: number): { iso: string; day: number; inMonth: boolean }[] {
  const firstDay = new Date(year, monthIndex, 1);
  // Monday = 0 ... Sunday = 6
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const prevMonthDays = new Date(year, monthIndex, 0).getDate();

  const cells: { iso: string; day: number; inMonth: boolean }[] = [];

  // Leading days from previous month
  const prevDate = new Date(year, monthIndex - 1, 1);
  for (let i = startOffset - 1; i >= 0; i--) {
    const d = prevMonthDays - i;
    cells.push({
      iso: toIsoDate(prevDate.getFullYear(), prevDate.getMonth(), d),
      day: d,
      inMonth: false,
    });
  }

  // Current month days
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      iso: toIsoDate(year, monthIndex, d),
      day: d,
      inMonth: true,
    });
  }

  // Trailing days to complete 5 or 6 full weeks
  const nextDate = new Date(year, monthIndex + 1, 1);
  let nextDay = 1;
  while (cells.length % 7 !== 0) {
    cells.push({
      iso: toIsoDate(nextDate.getFullYear(), nextDate.getMonth(), nextDay),
      day: nextDay,
      inMonth: false,
    });
    nextDay++;
  }

  return cells;
}

export const SpacesView: React.FC<Props> = ({
  userUid,
  userName,
  isAdmin,
  activeCircle,
  events,
  googleAccessToken,
  googleEvents,
  googleCalLoading,
  googleCalError,
  onConnectGoogleCalendar,
  onRefreshGoogleCalendar,
  onNotify,
}) => {
  const todayIso = useMemo(() => {
    const now = new Date();
    return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  const [viewTab, setViewTab] = useState<SpacesTab>('calendar');
  const [selectedSpace, setSelectedSpace] = useState<SpaceId | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<CasaleEvent['status'] | 'all'>('all');

  // Visual Calendar month & selected day card
  const [calYear, setCalYear] = useState(() => new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(() => new Date().getMonth());
  const [selectedDayIso, setSelectedDayIso] = useState<string>(todayIso);
  const dayPanelRef = useRef<HTMLDivElement | null>(null);

  // New Booking Form
  const [showBookingForm, setShowBookingForm] = useState(false);
  const [title, setTitle] = useState('');
  const [spaceId, setSpaceId] = useState<SpaceId>('taverna');
  const [circle, setCircle] = useState<CircleId>('taverna');
  const [date, setDate] = useState<string>(todayIso);
  const [startTime, setStartTime] = useState('19:00');
  const [endTime, setEndTime] = useState('23:00');
  const [recurrence, setRecurrence] = useState<CasaleEvent['recurrence']>('nessuna');
  const [status, setStatus] = useState<CasaleEvent['status']>('proposta');
  const [notes, setNotes] = useState('');
  const [selectedShiftRoles, setSelectedShiftRoles] = useState<string[]>(['Bar / Spina', 'Cassa']);
  const [conflictMessage, setConflictMessage] = useState('');

  // Inline Event Editing State
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editSpaceId, setEditSpaceId] = useState<SpaceId>('taverna');
  const [editCircle, setEditCircle] = useState<CircleId>('taverna');
  const [editDate, setEditDate] = useState('');
  const [editStartTime, setEditStartTime] = useState('');
  const [editEndTime, setEditEndTime] = useState('');
  const [editRecurrence, setEditRecurrence] = useState<CasaleEvent['recurrence']>('nessuna');
  const [editStatus, setEditStatus] = useState<CasaleEvent['status']>('proposta');
  const [editNotes, setEditNotes] = useState('');
  const [confirmDeleteEventId, setConfirmDeleteEventId] = useState<string | null>(null);

  // Inline Shift Add & Edit State
  const [addingShiftEventId, setAddingShiftEventId] = useState<string | null>(null);
  const [newShiftRole, setNewShiftRole] = useState('Bar / Spina');
  const [newShiftStart, setNewShiftStart] = useState('19:00');
  const [newShiftEnd, setNewShiftEnd] = useState('23:00');
  const [editingShiftKey, setEditingShiftKey] = useState<string | null>(null); // `${evId}:${shiftId}`
  const [editShiftRole, setEditShiftRole] = useState('');
  const [editShiftStart, setEditShiftStart] = useState('');
  const [editShiftEnd, setEditShiftEnd] = useState('');
  const [editShiftVolunteer, setEditShiftVolunteer] = useState('');

  // Google Calendar create/sync/delete state with mandatory confirmation dialog
  const [showGcalForm, setShowGcalForm] = useState(false);
  const [gcalTitle, setGcalTitle] = useState('');
  const [gcalDate, setGcalDate] = useState<string>(todayIso);
  const [gcalStartTime, setGcalStartTime] = useState('18:00');
  const [gcalEndTime, setGcalEndTime] = useState('20:00');
  const [gcalLocation, setGcalLocation] = useState('LSA 100celle');
  const [gcalDescription, setGcalDescription] = useState('');
  const [showGcalEmbed, setShowGcalEmbed] = useState(false);
  const [gcalActionBusy, setGcalActionBusy] = useState(false);
  const [pendingGcalCreate, setPendingGcalCreate] = useState<CreateGoogleCalendarEventInput | null>(null);
  const [pendingGcalDelete, setPendingGcalDelete] = useState<GoogleCalendarEvent | null>(null);

  const visibleEvents = useMemo(() => {
    return events
      .filter((ev) => (activeCircle === 'all' ? true : ev.circle === activeCircle))
      .filter((ev) => (selectedSpace === 'all' ? true : ev.spaceId === selectedSpace))
      .filter((ev) => (statusFilter === 'all' ? true : ev.status === statusFilter))
      .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
  }, [events, activeCircle, selectedSpace, statusFilter]);

  const eventsByDate = useMemo(() => {
    const map: Record<string, CasaleEvent[]> = {};
    for (const ev of visibleEvents) {
      if (!map[ev.date]) map[ev.date] = [];
      map[ev.date].push(ev);
    }
    return map;
  }, [visibleEvents]);

  const googleEventsByDate = useMemo(() => {
    const map: Record<string, GoogleCalendarEvent[]> = {};
    for (const ev of googleEvents) {
      if (!map[ev.date]) map[ev.date] = [];
      map[ev.date].push(ev);
    }
    return map;
  }, [googleEvents]);

  const monthCells = useMemo(() => buildMonthGrid(calYear, calMonth), [calYear, calMonth]);
  const selectedDayEvents = eventsByDate[selectedDayIso] || [];
  const selectedDayGoogleEvents = googleEventsByDate[selectedDayIso] || [];

  const handleConfirmCreateGoogleEvent = async () => {
    if (!pendingGcalCreate || !googleAccessToken) return;
    setGcalActionBusy(true);
    try {
      await createSharedGoogleCalendarEvent(googleAccessToken, pendingGcalCreate);
      setPendingGcalCreate(null);
      setShowGcalForm(false);
      setGcalTitle('');
      setGcalDescription('');
      onNotify('Evento aggiunto al calendario Google condiviso.');
      onRefreshGoogleCalendar();
    } catch (err) {
      if (err instanceof GoogleCalendarApiError && err.status === 401) {
        clearGoogleAccessToken();
      }
      onNotify(err instanceof Error ? err.message : 'Errore creazione evento su Google Calendar.');
    } finally {
      setGcalActionBusy(false);
    }
  };

  const handleConfirmDeleteGoogleEvent = async () => {
    if (!pendingGcalDelete || !googleAccessToken) return;
    setGcalActionBusy(true);
    try {
      await deleteSharedGoogleCalendarEvent(googleAccessToken, pendingGcalDelete.id);
      setPendingGcalDelete(null);
      onNotify('Evento eliminato dal calendario Google condiviso.');
      onRefreshGoogleCalendar();
    } catch (err) {
      if (err instanceof GoogleCalendarApiError && err.status === 401) {
        clearGoogleAccessToken();
      }
      onNotify(err instanceof Error ? err.message : 'Errore eliminazione evento su Google Calendar.');
    } finally {
      setGcalActionBusy(false);
    }
  };

  const checkConflict = (
    targetSpace: SpaceId,
    targetDate: string,
    targetStart: string,
    targetEnd: string,
    excludeEventId?: string
  ): string | null => {
    if (!targetDate || !targetStart || !targetEnd) return null;
    const s1 = timeToMinutes(targetStart);
    const e1 = timeToMinutes(targetEnd);
    if (e1 <= s1) return 'L’orario di fine deve essere successivo all’orario di inizio.';
    const overlap = events.find((ev) => {
      if (excludeEventId && ev.id === excludeEventId) return false;
      if (ev.spaceId !== targetSpace || ev.date !== targetDate) return false;
      const s2 = timeToMinutes(ev.startTime);
      const e2 = timeToMinutes(ev.endTime);
      return s1 < e2 && e1 > s2;
    });
    if (overlap) {
      return `Conflitto rilevato: ${getSpaceName(targetSpace)} è già prenotato il ${targetDate} dalle ${overlap.startTime} alle ${overlap.endTime} per "${overlap.title}".`;
    }
    return null;
  };

  const liveConflict = useMemo(
    () => checkConflict(spaceId, date, startTime, endTime),
    [events, spaceId, date, startTime, endTime]
  );

  const editConflict = useMemo(() => {
    if (!editingEventId) return null;
    return checkConflict(editSpaceId, editDate, editStartTime, editEndTime, editingEventId);
  }, [events, editingEventId, editSpaceId, editDate, editStartTime, editEndTime]);

  const openBookingForDay = (isoDate: string) => {
    setDate(isoDate);
    setSelectedDayIso(isoDate);
    if (selectedSpace !== 'all') setSpaceId(selectedSpace);
    setShowBookingForm(true);
    setConflictMessage('');
  };

  const goPrevMonth = () => {
    if (calMonth === 0) {
      setCalMonth(11);
      setCalYear((y) => y - 1);
    } else {
      setCalMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (calMonth === 11) {
      setCalMonth(0);
      setCalYear((y) => y + 1);
    } else {
      setCalMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    const now = new Date();
    setCalYear(now.getFullYear());
    setCalMonth(now.getMonth());
    setSelectedDayIso(todayIso);
  };

  const selectCalendarDay = (iso: string, inMonth: boolean) => {
    setSelectedDayIso(iso);
    if (!inMonth) {
      const [y, m] = iso.split('-').map(Number);
      if (y && m) {
        setCalYear(y);
        setCalMonth(m - 1);
      }
    }
    setTimeout(() => {
      dayPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 30);
  };

  // --- CREATE EVENT ---
  const handleBookSpace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (liveConflict) {
      setConflictMessage(liveConflict);
      return;
    }
    setConflictMessage('');
    const id = makeSafeId('ev');
    const shifts: ShiftSlot[] = selectedShiftRoles.slice(0, 16).map((role) => ({
      id: makeSafeId('sh'),
      role,
      startTime,
      endTime,
      volunteerUid: '',
      volunteerName: '',
    }));

    try {
      await setDoc(doc(db, 'events', id), {
        title: title.trim().slice(0, 140),
        spaceId,
        circle,
        date,
        startTime,
        endTime,
        recurrence,
        status,
        promoTextReady: false,
        promoGraphicReady: false,
        promoPublished: false,
        shifts,
        notes: notes.trim().slice(0, 400),
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTitle('');
      setNotes('');
      setShowBookingForm(false);
      setSelectedDayIso(date);
      const [y, m] = date.split('-').map(Number);
      if (y && m) {
        setCalYear(y);
        setCalMonth(m - 1);
      }
      onNotify(`Spazio ${getSpaceName(spaceId)} prenotato senza conflitti.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `events/${id}`);
    }
  };

  // --- EDIT EVENT ---
  const startEditEvent = (ev: CasaleEvent) => {
    setEditingEventId(ev.id);
    setEditTitle(ev.title);
    setEditSpaceId(ev.spaceId);
    setEditCircle(ev.circle);
    setEditDate(ev.date);
    setEditStartTime(ev.startTime);
    setEditEndTime(ev.endTime);
    setEditRecurrence(ev.recurrence);
    setEditStatus(ev.status);
    setEditNotes(ev.notes);
  };

  const handleSaveEventEdit = async (ev: CasaleEvent) => {
    if (!editTitle.trim() || editConflict) return;
    try {
      await updateDoc(doc(db, 'events', ev.id), {
        title: editTitle.trim().slice(0, 140),
        spaceId: editSpaceId,
        circle: editCircle,
        date: editDate,
        startTime: editStartTime,
        endTime: editEndTime,
        recurrence: editRecurrence,
        status: editStatus,
        notes: editNotes.trim().slice(0, 400),
        updatedAt: serverTimestamp(),
      });
      setEditingEventId(null);
      setSelectedDayIso(editDate);
      onNotify('Evento aggiornato nel calendario.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${ev.id}`);
    }
  };

  // --- SHIFT HANDLERS (1-tap signup, add, inline edit, delete) ---
  const handleToggleShift = async (ev: CasaleEvent, shiftId: string) => {
    const nextShifts = ev.shifts.map((s) => {
      if (s.id !== shiftId) return s;
      if (s.volunteerUid === userUid) {
        return { ...s, volunteerUid: '', volunteerName: '' };
      }
      if (!s.volunteerUid && !s.volunteerName) {
        return { ...s, volunteerUid: userUid, volunteerName: userName };
      }
      return s;
    });
    try {
      await updateDoc(doc(db, 'events', ev.id), {
        shifts: nextShifts,
        updatedAt: serverTimestamp(),
      });
      onNotify('Tabellone turni aggiornato.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${ev.id}`);
    }
  };

  const handleAddShiftSlot = async (ev: CasaleEvent) => {
    if (!newShiftRole.trim() || ev.shifts.length >= 16) return;
    const nextSlot: ShiftSlot = {
      id: makeSafeId('sh'),
      role: newShiftRole.trim().slice(0, 60),
      startTime: newShiftStart || ev.startTime,
      endTime: newShiftEnd || ev.endTime,
      volunteerUid: '',
      volunteerName: '',
    };
    try {
      await updateDoc(doc(db, 'events', ev.id), {
        shifts: [...ev.shifts, nextSlot].slice(0, 16),
        updatedAt: serverTimestamp(),
      });
      setAddingShiftEventId(null);
      setNewShiftRole('Bar / Spina');
      onNotify('Slot turno aggiunto all’evento.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${ev.id}`);
    }
  };

  const startEditShift = (ev: CasaleEvent, shift: ShiftSlot) => {
    setEditingShiftKey(`${ev.id}:${shift.id}`);
    setEditShiftRole(shift.role);
    setEditShiftStart(shift.startTime);
    setEditShiftEnd(shift.endTime);
    setEditShiftVolunteer(shift.volunteerName);
  };

  const handleSaveShiftEdit = async (ev: CasaleEvent, shiftId: string) => {
    if (!editShiftRole.trim()) return;
    const cleanVol = editShiftVolunteer.trim().slice(0, 60);
    const nextShifts = ev.shifts.map((s) => {
      if (s.id !== shiftId) return s;
      return {
        ...s,
        role: editShiftRole.trim().slice(0, 60),
        startTime: editShiftStart || s.startTime,
        endTime: editShiftEnd || s.endTime,
        volunteerName: cleanVol,
        volunteerUid: cleanVol
          ? s.volunteerName === cleanVol
            ? s.volunteerUid
            : 'manual'
          : '',
      };
    });
    try {
      await updateDoc(doc(db, 'events', ev.id), {
        shifts: nextShifts,
        updatedAt: serverTimestamp(),
      });
      setEditingShiftKey(null);
      onNotify('Turno aggiornato.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${ev.id}`);
    }
  };

  const handleDeleteShiftSlot = async (ev: CasaleEvent, shiftId: string) => {
    try {
      await updateDoc(doc(db, 'events', ev.id), {
        shifts: ev.shifts.filter((s) => s.id !== shiftId),
        updatedAt: serverTimestamp(),
      });
      onNotify('Slot turno rimosso.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${ev.id}`);
    }
  };

  const handleStatusChange = async (ev: CasaleEvent, nextStatus: CasaleEvent['status']) => {
    try {
      await updateDoc(doc(db, 'events', ev.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      onNotify(`Stato evento aggiornato a "${nextStatus.replace('_', ' ')}".`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${ev.id}`);
    }
  };

  const handleTogglePromo = async (
    ev: CasaleEvent,
    field: 'promoTextReady' | 'promoGraphicReady' | 'promoPublished'
  ) => {
    try {
      await updateDoc(doc(db, 'events', ev.id), {
        promoTextReady: field === 'promoTextReady' ? !ev.promoTextReady : ev.promoTextReady,
        promoGraphicReady: field === 'promoGraphicReady' ? !ev.promoGraphicReady : ev.promoGraphicReady,
        promoPublished: field === 'promoPublished' ? !ev.promoPublished : ev.promoPublished,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${ev.id}`);
    }
  };

  const myShiftEvents = useMemo(
    () => events.filter((ev) => ev.shifts.some((s) => s.volunteerUid === userUid)),
    [events, userUid]
  );

  const publicEvents = useMemo(() => events.filter((ev) => ev.status === 'pubblico'), [events]);

  const statusBadgeClass = (st: CasaleEvent['status']) => {
    if (st === 'pubblico') return 'bg-accent/12 text-accent border-accent/25';
    if (st === 'confermato_interno') return 'bg-brand/10 text-brand border-brand/25';
    return 'bg-warn/12 text-warn border-warn/25';
  };

  const statusLabel = (st: CasaleEvent['status']) => {
    if (st === 'pubblico') return 'Pubblico';
    if (st === 'confermato_interno') return 'Confermato';
    return 'Proposta';
  };

  // --- REUSABLE FULL-FEATURED EVENT CARD (Editable event + Editable shifts) ---
  const renderEventCard = (ev: CasaleEvent) => {
    const uncovered = ev.shifts.filter((s) => !s.volunteerName && !s.volunteerUid).length;
    const hrs = hoursUntilEvent(ev.date, ev.startTime);
    const urgent48h = uncovered > 0 && hrs !== null && hrs > -2 && hrs <= 48;
    const isEditing = editingEventId === ev.id;

    return (
      <div
        key={ev.id}
        className="bg-surface border border-line rounded-xl p-5 space-y-4"
      >
        {isEditing ? (
          <div className="space-y-3 p-4 rounded-xl bg-canvas border border-brand/30">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-brand">Modifica blocco evento</span>
              <button
                type="button"
                onClick={() => setEditingEventId(null)}
                className="text-xs text-ink-muted hover:text-ink"
              >
                Annulla
              </button>
            </div>

            {editConflict && (
              <div className="p-3 rounded-lg bg-danger/10 border border-danger/30 text-xs text-danger flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{editConflict}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <input
                type="text"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="sm:col-span-2 px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg outline-none focus:border-brand"
              />
              <select
                value={editSpaceId}
                onChange={(e) => setEditSpaceId(e.target.value as SpaceId)}
                className="px-3 py-2 text-xs bg-surface text-ink border border-line rounded-lg"
              >
                {CASALE_SPACES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {getSpaceName(s.id)}
                  </option>
                ))}
              </select>
              <select
                value={editCircle}
                onChange={(e) => setEditCircle(e.target.value as CircleId)}
                className="px-3 py-2 text-xs bg-surface text-ink border border-line rounded-lg"
              >
                {CIRCLES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {getCircleShort(c.id)}
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                className="px-3 py-2 text-xs font-mono bg-surface text-ink border border-line rounded-lg"
              />
              <input
                type="time"
                value={editStartTime}
                onChange={(e) => setEditStartTime(e.target.value)}
                className="px-3 py-2 text-xs font-mono bg-surface text-ink border border-line rounded-lg"
              />
              <input
                type="time"
                value={editEndTime}
                onChange={(e) => setEditEndTime(e.target.value)}
                className="px-3 py-2 text-xs font-mono bg-surface text-ink border border-line rounded-lg"
              />
              <select
                value={editRecurrence}
                onChange={(e) => setEditRecurrence(e.target.value as CasaleEvent['recurrence'])}
                className="px-3 py-2 text-xs bg-surface text-ink border border-line rounded-lg"
              >
                <option value="nessuna">Singolo evento</option>
                <option value="settimanale">Ricorrente settimanale</option>
                <option value="mensile">Ricorrente mensile</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as CasaleEvent['status'])}
                className="px-3 py-2 text-xs bg-surface text-ink border border-line rounded-lg"
              >
                <option value="proposta">Proposta (in assemblea)</option>
                <option value="confermato_interno">Confermato Interno</option>
                <option value="pubblico">Evento Pubblico</option>
              </select>
              <input
                type="text"
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Note tecniche o logistiche..."
                className="px-3 py-2 text-xs bg-surface text-ink border border-line rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingEventId(null)}
                className="px-3 py-1.5 text-xs text-ink-muted hover:text-ink"
              >
                Annulla
              </button>
              <button
                type="button"
                disabled={!!editConflict}
                onClick={() => handleSaveEventEdit(ev)}
                className="px-4 py-1.5 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90 disabled:opacity-40"
              >
                Salva modifiche
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1 min-w-0 flex-1">
              <div className="text-xs text-ink-muted font-mono tabular-nums flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>
                  {ev.date} · {ev.startTime}–{ev.endTime}
                </span>
                <span>·</span>
                <span className="font-sans font-medium text-ink">{getSpaceName(ev.spaceId)}</span>
                <span>·</span>
                <span className="font-sans">{getCircleLabel(ev.circle)}</span>
                {ev.recurrence !== 'nessuna' && (
                  <>
                    <span>·</span>
                    <span className="font-sans text-accent">{ev.recurrence}</span>
                  </>
                )}
              </div>
              <h3 className="text-lg font-semibold text-ink">{ev.title}</h3>
              {ev.notes && <p className="text-xs text-ink-muted">{ev.notes}</p>}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <select
                value={ev.status}
                onChange={(e) => handleStatusChange(ev, e.target.value as CasaleEvent['status'])}
                className="px-2.5 py-1.5 text-xs font-medium border border-line rounded-lg bg-canvas text-ink"
              >
                <option value="proposta">Proposta (in assemblea)</option>
                <option value="confermato_interno">Confermato Interno</option>
                <option value="pubblico">Evento Pubblico</option>
              </select>

              <button
                type="button"
                onClick={() => {
                  if (!googleAccessToken) {
                    onConnectGoogleCalendar();
                    return;
                  }
                  setPendingGcalCreate({
                    title: ev.title,
                    date: ev.date,
                    startTime: ev.startTime,
                    endTime: ev.endTime,
                    location: `${getSpaceName(ev.spaceId)} — LSA 100celle`,
                    description: `${getCircleLabel(ev.circle)}${ev.notes ? `\n\n${ev.notes}` : ''}`,
                  });
                }}
                title="Copia questo evento sul Google Calendar condiviso"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1A73E8] bg-[#4285F4]/8 border border-[#4285F4]/25 rounded-lg hover:bg-[#4285F4]/15 whitespace-nowrap"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                Su Google
              </button>

              <button
                type="button"
                onClick={() => startEditEvent(ev)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-ink bg-surface border border-line rounded-lg hover:bg-canvas whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5 text-accent" />
                Modifica
              </button>

              {(ev.createdBy === userUid || isAdmin) &&
                (confirmDeleteEventId === ev.id ? (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await deleteDoc(doc(db, 'events', ev.id));
                          setConfirmDeleteEventId(null);
                          onNotify('Evento rimosso dal calendario.');
                        } catch (err) {
                          handleFirestoreError(err, OperationType.DELETE, `events/${ev.id}`);
                        }
                      }}
                      className="px-2.5 py-1.5 text-xs font-medium text-white bg-danger rounded-lg"
                    >
                      Conferma
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteEventId(null)}
                      className="p-1 text-ink-muted hover:text-ink"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteEventId(ev.id)}
                    aria-label="Elimina evento"
                    className="p-1.5 text-ink-muted hover:text-danger rounded"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                ))}
            </div>
          </div>
        )}

        {urgent48h && (
          <div className="px-3.5 py-2 rounded-lg bg-danger/10 border border-danger/25 text-xs text-danger flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Avviso 48h: mancano ancora <strong>{uncovered}</strong> turni volontari da coprire prima dell’inizio.
            </span>
          </div>
        )}

        {/* Volunteer Shift Board (Always accessible: add/edit/delete slots directly) */}
        <div className="space-y-2.5 pt-2 border-t border-line/60">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-ink-muted">
              <Users className="w-3.5 h-3.5 text-accent" />
              Turni volontari ({ev.shifts.length - uncovered}/{ev.shifts.length} coperti)
            </div>
            <button
              type="button"
              onClick={() => {
                setAddingShiftEventId(addingShiftEventId === ev.id ? null : ev.id);
                setNewShiftStart(ev.startTime);
                setNewShiftEnd(ev.endTime);
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
            >
              <Plus className="w-3.5 h-3.5" />
              Aggiungi turno
            </button>
          </div>

          {addingShiftEventId === ev.id && (
            <div className="p-3 rounded-lg bg-canvas border border-accent/30 flex flex-wrap items-center gap-2">
              <input
                type="text"
                list={`shift-presets-${ev.id}`}
                value={newShiftRole}
                onChange={(e) => setNewShiftRole(e.target.value)}
                placeholder="Ruolo turno (es. Bar, Accoglienza...)"
                className="flex-1 min-w-[160px] px-2.5 py-1.5 text-xs bg-surface text-ink border border-line rounded-md"
              />
              <datalist id={`shift-presets-${ev.id}`}>
                {DEFAULT_SHIFT_ROLES.map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
              <input
                type="time"
                value={newShiftStart}
                onChange={(e) => setNewShiftStart(e.target.value)}
                className="px-2 py-1.5 text-xs font-mono bg-surface text-ink border border-line rounded-md"
              />
              <input
                type="time"
                value={newShiftEnd}
                onChange={(e) => setNewShiftEnd(e.target.value)}
                className="px-2 py-1.5 text-xs font-mono bg-surface text-ink border border-line rounded-md"
              />
              <button
                type="button"
                onClick={() => handleAddShiftSlot(ev)}
                className="px-3 py-1.5 text-xs font-medium text-white bg-accent rounded-md hover:opacity-90"
              >
                Salva slot
              </button>
              <button
                type="button"
                onClick={() => setAddingShiftEventId(null)}
                className="p-1 text-ink-muted hover:text-ink"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {ev.shifts.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {ev.shifts.map((shift) => {
                const shiftKey = `${ev.id}:${shift.id}`;
                const isEditingShift = editingShiftKey === shiftKey;
                const isMine = shift.volunteerUid === userUid;
                const isOpen = !shift.volunteerName && !shift.volunteerUid;

                if (isEditingShift) {
                  return (
                    <div
                      key={shift.id}
                      className="p-3 rounded-lg border border-brand/35 bg-canvas space-y-2"
                    >
                      <input
                        type="text"
                        value={editShiftRole}
                        onChange={(e) => setEditShiftRole(e.target.value)}
                        placeholder="Postazione / Ruolo"
                        className="w-full px-2 py-1 text-xs bg-surface text-ink border border-line rounded"
                      />
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="time"
                          value={editShiftStart}
                          onChange={(e) => setEditShiftStart(e.target.value)}
                          className="px-2 py-1 text-xs font-mono bg-surface text-ink border border-line rounded"
                        />
                        <input
                          type="time"
                          value={editShiftEnd}
                          onChange={(e) => setEditShiftEnd(e.target.value)}
                          className="px-2 py-1 text-xs font-mono bg-surface text-ink border border-line rounded"
                        />
                      </div>
                      <input
                        type="text"
                        value={editShiftVolunteer}
                        onChange={(e) => setEditShiftVolunteer(e.target.value)}
                        placeholder="Nome volontario (vuoto = scoperto)"
                        className="w-full px-2 py-1 text-xs bg-surface text-ink border border-line rounded"
                      />
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingShiftKey(null)}
                          className="px-2 py-1 text-[11px] text-ink-muted"
                        >
                          Annulla
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveShiftEdit(ev, shift.id)}
                          className="px-2.5 py-1 text-[11px] font-medium text-brand-ink bg-brand rounded"
                        >
                          Salva
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={shift.id}
                    className="p-3 rounded-lg border border-line bg-canvas/70 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-ink truncate">{shift.role}</div>
                      <div className="text-xs text-ink-muted font-mono tabular-nums mt-0.5 truncate">
                        {shift.startTime}–{shift.endTime} ·{' '}
                        <span
                          className={
                            isOpen ? 'text-danger font-medium' : 'text-accent font-medium'
                          }
                        >
                          {shift.volunteerName || 'Scoperto'}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={!isOpen && !isMine}
                        onClick={() => handleToggleShift(ev, shift.id)}
                        className={`px-2 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                          isOpen
                            ? 'bg-accent text-white hover:opacity-90'
                            : isMine
                            ? 'bg-surface border border-line text-ink-muted hover:text-brand'
                            : 'bg-transparent text-ink-muted cursor-default'
                        }`}
                      >
                        {isOpen ? 'Mi candido' : isMine ? 'Libera' : 'Coperto'}
                      </button>
                      <button
                        type="button"
                        onClick={() => startEditShift(ev, shift)}
                        aria-label="Modifica turno"
                        title="Modifica turno o assegna nome"
                        className="p-1 text-ink-muted hover:text-ink rounded"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteShiftSlot(ev, shift.id)}
                        aria-label="Elimina turno"
                        title="Rimuovi slot turno"
                        className="p-1 text-ink-muted hover:text-danger rounded"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {ev.status !== 'proposta' && (
          <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-line/60 text-xs">
            <span className="font-medium text-ink-muted">Checklist Comunicazione:</span>
            {(
              [
                ['promoTextReady', 'Testo pronto', ev.promoTextReady],
                ['promoGraphicReady', 'Grafica caricata', ev.promoGraphicReady],
                ['promoPublished', 'Pubblicato su sito/social', ev.promoPublished],
              ] as const
            ).map(([field, label, checked]) => (
              <button
                key={field}
                type="button"
                onClick={() => handleTogglePromo(ev, field)}
                className={`inline-flex items-center gap-1.5 transition-colors ${
                  checked ? 'text-accent font-medium' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Check className={`w-3.5 h-3.5 ${checked ? 'opacity-100' : 'opacity-30'}`} />
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            Spazi del Casale, Calendario & Turni
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Calendario visivo con schede giornaliere, blocco automatico conflitti, modifica di ogni evento/turno e sincronizzazione .ics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-line/45 rounded-lg">
            {(
              [
                ['calendar', 'Calendario Visivo', CalendarDays],
                ['gcal', `Google Calendar (${googleEvents.length})`, Calendar],
                ['list', `Elenco (${visibleEvents.length})`, List],
                ['map', 'Mappa Sale', MapIcon],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setViewTab(id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  viewTab === id
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() =>
              exportEventsToIcs(
                myShiftEvents,
                'lsa-100celle-miei-turni.ics',
                'LSA 100celle - I Miei Turni'
              )
            }
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink bg-surface border border-line rounded-lg hover:bg-canvas whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-accent" />
            Miei turni (.ics)
          </button>
          <button
            type="button"
            onClick={() =>
              exportEventsToIcs(
                publicEvents,
                'lsa-100celle-eventi-pubblici.ics',
                'LSA 100celle - Eventi Pubblici'
              )
            }
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink bg-surface border border-line rounded-lg hover:bg-canvas whitespace-nowrap"
          >
            <Calendar className="w-3.5 h-3.5 text-accent" />
            Pubblici (.ics)
          </button>
          <button
            type="button"
            onClick={() => openBookingForDay(selectedDayIso || todayIso)}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Prenota spazio
          </button>
        </div>
      </div>

      {/* Compact Space & Status Filter Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="w-full lg:w-auto flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => setSelectedSpace('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              selectedSpace === 'all'
                ? 'bg-brand text-brand-ink border-brand'
                : 'bg-surface text-ink-muted border-line hover:text-ink'
            }`}
          >
            Tutti gli spazi ({events.length})
          </button>
          {CASALE_SPACES.map((sp) => {
            const Icon = SPACE_ICONS[sp.id];
            const active = selectedSpace === sp.id;
            const count = events.filter((e) => e.spaceId === sp.id).length;
            return (
              <button
                key={sp.id}
                type="button"
                onClick={() => setSelectedSpace(active ? 'all' : sp.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-accent text-white border-accent'
                    : 'bg-surface text-ink-muted border-line hover:text-ink'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                {getSpaceName(sp.id)}
                <span className="font-mono text-[11px] opacity-80">({count})</span>
              </button>
            );
          })}
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as CasaleEvent['status'] | 'all')}
          className="px-3 py-1.5 text-xs bg-surface text-ink border border-line rounded-lg"
        >
          <option value="all">Tutti gli stati</option>
          <option value="proposta">Solo Proposte (assemblea)</option>
          <option value="confermato_interno">Solo Confermati Interni</option>
          <option value="pubblico">Solo Eventi Pubblici</option>
        </select>
      </div>

      {/* Booking Form with Automatic Conflict Blocker */}
      {showBookingForm && (
        <form
          onSubmit={handleBookSpace}
          className="bg-surface border border-brand/35 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">
              Nuova Prenotazione Spazio & Turni Volontari
            </h2>
            <button
              type="button"
              onClick={() => setShowBookingForm(false)}
              className="text-xs text-ink-muted hover:text-ink"
            >
              Chiudi
            </button>
          </div>

          {(liveConflict || conflictMessage) && (
            <div className="p-3.5 rounded-lg bg-danger/10 border border-danger/30 text-xs text-danger flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{liveConflict || conflictMessage}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Nome attività o evento..."
              className="sm:col-span-2 px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg outline-none focus:border-brand"
            />
            <select
              value={spaceId}
              onChange={(e) => setSpaceId(e.target.value as SpaceId)}
              className="px-3 py-2 text-sm border border-line rounded-lg bg-surface text-ink"
            >
              {CASALE_SPACES.map((s) => (
                <option key={s.id} value={s.id}>
                  {getSpaceName(s.id)}
                </option>
              ))}
            </select>
            <select
              value={circle}
              onChange={(e) => setCircle(e.target.value as CircleId)}
              className="px-3 py-2 text-sm border border-line rounded-lg bg-surface text-ink"
            >
              {CIRCLES.map((c) => (
                <option key={c.id} value={c.id}>
                  {getCircleShort(c.id)}
                </option>
              ))}
            </select>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="px-3 py-2 text-sm font-mono bg-surface text-ink border border-line rounded-lg"
            />
            <input
              type="time"
              required
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="px-3 py-2 text-sm font-mono bg-surface text-ink border border-line rounded-lg"
            />
            <input
              type="time"
              required
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="px-3 py-2 text-sm font-mono bg-surface text-ink border border-line rounded-lg"
            />
            <select
              value={recurrence}
              onChange={(e) => setRecurrence(e.target.value as CasaleEvent['recurrence'])}
              className="px-3 py-2 text-sm border border-line rounded-lg bg-surface text-ink"
            >
              <option value="nessuna">Singolo evento</option>
              <option value="settimanale">Ricorrente settimanale</option>
              <option value="mensile">Ricorrente mensile</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as CasaleEvent['status'])}
              className="px-3 py-2 text-sm border border-line rounded-lg bg-surface text-ink"
            >
              <option value="proposta">Bozza / Proposta (in attesa assemblea)</option>
              <option value="confermato_interno">Confermato Interno</option>
              <option value="pubblico">Evento Pubblico</option>
            </select>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Note tecniche o logistiche..."
              className="px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg"
            />
          </div>

          <div>
            <div className="text-xs font-medium text-ink-muted mb-2">
              Slot Turni Volontari necessari (clicca per includere)
            </div>
            <div className="flex flex-wrap gap-2">
              {DEFAULT_SHIFT_ROLES.map((role) => {
                const active = selectedShiftRoles.includes(role);
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() =>
                      setSelectedShiftRoles((prev) =>
                        prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]
                      )
                    }
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                      active
                        ? 'bg-brand text-brand-ink border-brand'
                        : 'bg-surface text-ink-muted border-line hover:bg-canvas'
                    }`}
                  >
                    {role}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowBookingForm(false)}
              className="px-4 py-2 text-xs text-ink-muted hover:text-ink"
            >
              Annulla
            </button>
            <button
              type="submit"
              disabled={!!liveConflict}
              className="px-4 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90 disabled:opacity-40"
            >
              Conferma prenotazione
            </button>
          </div>
        </form>
      )}

      {/* VIEW 1: VISUAL MONTHLY CALENDAR WITH DAY CARDS */}
      {viewTab === 'calendar' && (
        <div className="space-y-6">
          <div className="bg-surface border border-line rounded-xl p-4 sm:p-5 space-y-4">
            {/* Calendar Month Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={goPrevMonth}
                  aria-label="Mese precedente"
                  className="p-2 border border-line rounded-lg text-ink hover:bg-canvas"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <h2 className="text-lg font-semibold text-ink min-w-[170px] text-center">
                  {MONTHS_IT[calMonth]} {calYear}
                </h2>
                <button
                  type="button"
                  onClick={goNextMonth}
                  aria-label="Mese successivo"
                  className="p-2 border border-line rounded-lg text-ink hover:bg-canvas"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={goToday}
                  className="ml-1 px-3 py-1.5 text-xs font-medium text-ink bg-canvas border border-line rounded-lg hover:border-brand"
                >
                  Oggi
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#1A73E8] inline-block" />
                  Google Calendar
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-accent inline-block" />
                  Pubblico
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-brand inline-block" />
                  Confermato
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-warn inline-block" />
                  Proposta
                </span>
              </div>
            </div>

            {/* Weekday Header */}
            <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center text-[11px] sm:text-xs font-semibold text-ink-muted pb-1">
              {WEEKDAYS_IT.map((wd) => (
                <div key={wd} className="py-1">
                  {wd}
                </div>
              ))}
            </div>

            {/* 7-Column Visual Day Cards Grid */}
            <div className="grid grid-cols-7 gap-1 sm:gap-2">
              {monthCells.map((cell) => {
                const dayEvents = eventsByDate[cell.iso] || [];
                const dayGoogleEvents = googleEventsByDate[cell.iso] || [];
                const totalDayItems = dayEvents.length + dayGoogleEvents.length;
                const isToday = cell.iso === todayIso;
                const isSelected = cell.iso === selectedDayIso;
                const openShiftsCount = dayEvents.reduce(
                  (sum, ev) => sum + ev.shifts.filter((s) => !s.volunteerName && !s.volunteerUid).length,
                  0
                );

                return (
                  <div
                    key={cell.iso}
                    onClick={() => selectCalendarDay(cell.iso, cell.inMonth)}
                    className={`group min-h-[64px] sm:min-h-[116px] p-1 sm:p-2 rounded-lg sm:rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-1 ${
                      isSelected
                        ? 'border-brand bg-brand/[0.06] ring-1 ring-brand/30'
                        : cell.inMonth
                        ? 'border-line bg-surface hover:border-accent/60'
                        : 'border-line/50 bg-canvas/50 opacity-50 hover:opacity-80'
                    }`}
                  >
                    {/* Day Card Top Bar */}
                    <div className="flex items-center justify-between gap-0.5">
                      <span
                        className={`w-5 h-5 sm:w-6 sm:h-6 rounded-md flex items-center justify-center text-[11px] sm:text-xs font-mono tabular-nums font-semibold ${
                          isToday
                            ? 'bg-brand text-brand-ink'
                            : isSelected
                            ? 'text-brand'
                            : 'text-ink'
                        }`}
                      >
                        {cell.day}
                      </span>

                      <div className="flex items-center gap-0.5">
                        {openShiftsCount > 0 && (
                          <span
                            title={`${openShiftsCount} turni scoperti`}
                            className="text-[9px] sm:text-[10px] font-mono font-semibold text-danger px-1 rounded bg-danger/10"
                          >
                            {openShiftsCount}!
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openBookingForDay(cell.iso);
                          }}
                          title={`Aggiungi attività il ${cell.iso}`}
                          aria-label={`Aggiungi attività il ${cell.iso}`}
                          className="hidden sm:flex w-5 h-5 rounded items-center justify-center text-ink-muted opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-brand hover:text-brand-ink transition-all"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Mobile compact event dots */}
                    {totalDayItems > 0 && (
                      <div className="sm:hidden flex flex-wrap items-center gap-1 pt-0.5">
                        {dayGoogleEvents.slice(0, 2).map((gev) => (
                          <span key={`g-${gev.id}`} className="w-2 h-2 rounded-full bg-[#1A73E8]" />
                        ))}
                        {dayEvents.slice(0, 3).map((ev) => (
                          <span
                            key={ev.id}
                            className={`w-2 h-2 rounded-full ${
                              ev.status === 'pubblico'
                                ? 'bg-accent'
                                : ev.status === 'confermato_interno'
                                ? 'bg-brand'
                                : 'bg-warn'
                            }`}
                          />
                        ))}
                        {totalDayItems > 3 && (
                          <span className="text-[9px] font-mono text-ink-muted">
                            +{totalDayItems - 3}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Desktop/Tablet Day Card Events Preview */}
                    <div className="hidden sm:block flex-1 space-y-1 overflow-hidden">
                      {dayGoogleEvents.slice(0, 2).map((gev) => (
                        <div
                          key={`g-${gev.id}`}
                          className="px-1.5 py-1 rounded border text-[11px] leading-tight truncate bg-[#4285F4]/10 text-[#1A73E8] border-[#4285F4]/30"
                          title={`Google Calendar: ${gev.startTime} ${gev.summary}`}
                        >
                          <span className="font-mono text-[10px] mr-1">
                            {gev.isAllDay ? 'G' : gev.startTime}
                          </span>
                          <span className="font-medium">{gev.summary}</span>
                        </div>
                      ))}
                      {dayEvents.slice(0, Math.max(1, 3 - Math.min(2, dayGoogleEvents.length))).map((ev) => (
                        <div
                          key={ev.id}
                          className={`px-1.5 py-1 rounded border text-[11px] leading-tight truncate ${statusBadgeClass(
                            ev.status
                          )}`}
                          title={`${ev.startTime} ${ev.title} (${getSpaceName(ev.spaceId)})`}
                        >
                          <span className="font-mono text-[10px] mr-1">
                            {ev.startTime}
                          </span>
                          <span className="font-medium">{ev.title}</span>
                        </div>
                      ))}
                      {totalDayItems > 3 && (
                        <div className="text-[10px] font-mono text-ink-muted px-1">
                          +{totalDayItems - 3} altri
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* SELECTED DAY DETAIL CARD (Scheda del Giorno) */}
          <div
            ref={dayPanelRef}
            className="bg-surface border border-line rounded-xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
              <div>
                <div className="text-xs font-mono text-accent uppercase tracking-wide">
                  Scheda del Giorno · {selectedDayIso}
                </div>
                <h3 className="text-xl font-semibold text-ink capitalize mt-0.5">
                  {formatItalianFullDate(selectedDayIso)}
                </h3>
                <p className="text-xs text-ink-muted mt-0.5">
                  {selectedDayEvents.length + selectedDayGoogleEvents.length === 0
                    ? 'Giornata libera: nessuna attività in programma con i filtri attuali.'
                    : `${selectedDayEvents.length} eventi Casale · ${selectedDayGoogleEvents.length} eventi Google Calendar.`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openBookingForDay(selectedDayIso)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Prenota spazio per questo giorno
                </button>
              </div>
            </div>

            {selectedDayGoogleEvents.length > 0 && (
              <div className="space-y-2.5">
                <div className="text-xs font-semibold text-[#1A73E8] flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" />
                  Dal Google Calendar condiviso ({selectedDayGoogleEvents.length})
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {selectedDayGoogleEvents.map((gev) => (
                    <div
                      key={gev.id}
                      className="p-4 rounded-xl bg-[#4285F4]/6 border border-[#4285F4]/25 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="text-xs font-mono text-[#1A73E8] font-semibold">
                          {gev.isAllDay
                            ? 'Tutto il giorno'
                            : `${gev.startTime}${gev.endTime ? `–${gev.endTime}` : ''}`}
                        </div>
                        <div className="text-sm font-semibold text-ink">{gev.summary}</div>
                        {gev.location && (
                          <div className="text-xs text-ink-muted flex items-center gap-1">
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span className="truncate">{gev.location}</span>
                          </div>
                        )}
                        {gev.description && (
                          <p className="text-xs text-ink-muted line-clamp-2">{gev.description}</p>
                        )}
                      </div>
                      <a
                        href={gev.htmlLink}
                        target="_blank"
                        rel="noreferrer"
                        className="shrink-0 p-1.5 rounded-lg text-[#1A73E8] hover:bg-[#4285F4]/12"
                        title="Apri su Google Calendar"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedDayEvents.length === 0 && selectedDayGoogleEvents.length === 0 ? (
              <div className="p-8 rounded-xl border border-dashed border-line bg-canvas/50 text-center space-y-3">
                <p className="text-sm text-ink-muted">
                  Nessuna attività programmata per il{' '}
                  <strong className="text-ink">{formatItalianFullDate(selectedDayIso)}</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => openBookingForDay(selectedDayIso)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-accent border border-accent/35 rounded-lg hover:bg-accent/5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Inserisci prima attività del giorno
                </button>
              </div>
            ) : (
              selectedDayEvents.length > 0 && (
                <div className="space-y-4">{selectedDayEvents.map((ev) => renderEventCard(ev))}</div>
              )
            )}
          </div>
        </div>
      )}

      {/* VIEW 1B: DEDICATED SHARED GOOGLE CALENDAR TAB */}
      {viewTab === 'gcal' && (
        <section className="space-y-4">
          <div className="bg-surface border border-line rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-ink flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#1A73E8]" />
                  Google Calendar Condiviso LSA 100celle
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Collegato a{' '}
                  <a
                    href={SHARED_GOOGLE_CALENDAR_SHORT_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#1A73E8] font-medium hover:underline"
                  >
                    {SHARED_GOOGLE_CALENDAR_SHORT_URL}
                  </a>{' '}
                  (fuso orario Europe/Rome).
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {googleAccessToken && (
                  <>
                    <button
                      type="button"
                      onClick={onRefreshGoogleCalendar}
                      disabled={googleCalLoading}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink bg-canvas border border-line rounded-lg hover:border-accent disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${googleCalLoading ? 'animate-spin' : ''}`} />
                      Aggiorna
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setGcalDate(selectedDayIso || todayIso);
                        setShowGcalForm((v) => !v);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1A73E8] rounded-lg hover:opacity-90"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Nuovo su Google Calendar
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setShowGcalEmbed((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink bg-canvas border border-line rounded-lg hover:border-brand"
                >
                  {showGcalEmbed ? 'Nascondi vista incorporata' : 'Mostra calendario incorporato'}
                </button>
                <a
                  href={SHARED_GOOGLE_CALENDAR_SHORT_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1A73E8] border border-[#4285F4]/30 bg-[#4285F4]/8 rounded-lg hover:bg-[#4285F4]/15"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Apri su Google
                </a>
              </div>
            </div>

            {!googleAccessToken ? (
              <div className="p-6 rounded-xl bg-canvas border border-line text-center space-y-3">
                <p className="text-sm font-semibold text-ink">
                  Collega il tuo account Google per sincronizzare il calendario condiviso
                </p>
                <p className="text-xs text-ink-muted max-w-md mx-auto">
                  Con il tuo permesso potrai leggere qui in tempo reale gli eventi del calendario condiviso e aggiungerne di nuovi con conferma esplicita.
                </p>
                <button
                  type="button"
                  onClick={onConnectGoogleCalendar}
                  className="inline-flex items-center justify-center gap-2.5 px-5 py-2.5 rounded-xl bg-white border border-[#DADCE0] hover:bg-[#F8FAFC] text-[#1F1F1F] text-sm font-semibold shadow-xs"
                >
                  <svg viewBox="0 0 48 48" className="w-5 h-5 shrink-0" aria-hidden="true">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                  </svg>
                  Accedi con Google Calendar
                </button>
              </div>
            ) : (
              <>
                {googleCalError && (
                  <div className="p-3.5 rounded-xl bg-warn/10 border border-warn/30 text-xs text-ink flex flex-wrap items-center justify-between gap-3">
                    <span>{googleCalError}</span>
                    <button
                      type="button"
                      onClick={onConnectGoogleCalendar}
                      className="px-3 py-1.5 rounded-lg bg-brand text-brand-ink font-semibold"
                    >
                      Ricollega Google
                    </button>
                  </div>
                )}

                {showGcalForm && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!gcalTitle.trim() || !gcalDate) return;
                      setPendingGcalCreate({
                        title: gcalTitle.trim(),
                        date: gcalDate,
                        startTime: gcalStartTime,
                        endTime: gcalEndTime,
                        location: gcalLocation.trim(),
                        description: gcalDescription.trim(),
                      });
                    }}
                    className="p-4 rounded-xl bg-canvas border border-[#4285F4]/35 space-y-3"
                  >
                    <div className="text-xs font-bold text-[#1A73E8]">
                      Nuovo evento sul Google Calendar condiviso
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      <input
                        type="text"
                        required
                        value={gcalTitle}
                        onChange={(e) => setGcalTitle(e.target.value)}
                        placeholder="Titolo evento..."
                        className="sm:col-span-2 px-3 py-2 text-sm bg-surface border border-line rounded-lg text-ink"
                      />
                      <input
                        type="date"
                        required
                        value={gcalDate}
                        onChange={(e) => setGcalDate(e.target.value)}
                        className="px-3 py-2 text-xs font-mono bg-surface border border-line rounded-lg text-ink"
                      />
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="time"
                          required
                          value={gcalStartTime}
                          onChange={(e) => setGcalStartTime(e.target.value)}
                          className="px-2 py-2 text-xs font-mono bg-surface border border-line rounded-lg text-ink"
                        />
                        <input
                          type="time"
                          required
                          value={gcalEndTime}
                          onChange={(e) => setGcalEndTime(e.target.value)}
                          className="px-2 py-2 text-xs font-mono bg-surface border border-line rounded-lg text-ink"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={gcalLocation}
                        onChange={(e) => setGcalLocation(e.target.value)}
                        placeholder="Luogo (es. Taverna, Cortile...)"
                        className="px-3 py-2 text-xs bg-surface border border-line rounded-lg text-ink"
                      />
                      <input
                        type="text"
                        value={gcalDescription}
                        onChange={(e) => setGcalDescription(e.target.value)}
                        placeholder="Descrizione o note (opzionale)..."
                        className="px-3 py-2 text-xs bg-surface border border-line rounded-lg text-ink"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowGcalForm(false)}
                        className="px-3 py-1.5 text-xs text-ink-muted"
                      >
                        Annulla
                      </button>
                      <button
                        type="submit"
                        className="px-4 py-1.5 text-xs font-semibold text-white bg-[#1A73E8] rounded-lg hover:opacity-90"
                      >
                        Continua e conferma
                      </button>
                    </div>
                  </form>
                )}

                {googleCalLoading && googleEvents.length === 0 ? (
                  <div className="space-y-2.5">
                    <div className="h-16 rounded-xl bg-canvas animate-pulse" />
                    <div className="h-16 rounded-xl bg-canvas animate-pulse" />
                    <div className="h-16 rounded-xl bg-canvas animate-pulse" />
                  </div>
                ) : googleEvents.length === 0 ? (
                  <div className="p-6 rounded-xl bg-canvas border border-dashed border-line text-center text-sm text-ink-muted">
                    Nessun evento trovato nel periodo (-30 / +180 giorni) su questo calendario Google.
                  </div>
                ) : (
                  <div className="divide-y divide-line/60 border border-line rounded-xl overflow-hidden">
                    {googleEvents.map((gev) => (
                      <div
                        key={gev.id}
                        className="p-4 bg-surface hover:bg-canvas/60 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="text-xs font-mono text-[#1A73E8] font-semibold">
                            {gev.date} ·{' '}
                            {gev.isAllDay
                              ? 'Tutto il giorno'
                              : `${gev.startTime}${gev.endTime ? `–${gev.endTime}` : ''}`}
                          </div>
                          <div className="text-sm font-semibold text-ink">{gev.summary}</div>
                          {gev.location && (
                            <div className="text-xs text-ink-muted flex items-center gap-1">
                              <MapPin className="w-3 h-3 shrink-0" />
                              <span className="truncate">{gev.location}</span>
                            </div>
                          )}
                          {gev.description && (
                            <p className="text-xs text-ink-muted line-clamp-2">{gev.description}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <a
                            href={gev.htmlLink}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1A73E8] bg-[#4285F4]/8 border border-[#4285F4]/25 rounded-lg hover:bg-[#4285F4]/15"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Apri
                          </a>
                          <button
                            type="button"
                            onClick={() => setPendingGcalDelete(gev)}
                            aria-label={`Elimina ${gev.summary} da Google Calendar`}
                            className="p-1.5 text-ink-muted hover:text-danger rounded-lg"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {showGcalEmbed && (
              <div className="pt-2 space-y-2">
                <div className="text-xs font-semibold text-ink-muted">
                  Vista Google Calendar incorporata (richiede sessione Google attiva nel browser)
                </div>
                <div className="rounded-xl overflow-hidden border border-line bg-white">
                  <iframe
                    title="Google Calendar condiviso LSA 100celle"
                    src={
                      typeof window !== 'undefined' && window.innerWidth < 640
                        ? SHARED_GOOGLE_CALENDAR_AGENDA_EMBED_URL
                        : SHARED_GOOGLE_CALENDAR_EMBED_URL
                    }
                    className="w-full h-[540px] border-0"
                  />
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* VIEW 2: FULL AGENDA LIST & SHIFTS */}
      {viewTab === 'list' && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">
              Elenco Completo Attività & Tabellone Turni ({visibleEvents.length})
            </h2>
          </div>

          {visibleEvents.length === 0 ? (
            <div className="bg-surface border border-line rounded-xl p-8 text-sm text-ink-muted">
              Nessuna prenotazione trovata per i filtri selezionati.
            </div>
          ) : (
            <div className="space-y-4">{visibleEvents.map((ev) => renderEventCard(ev))}</div>
          )}
        </section>
      )}

      {/* VIEW 3: INTERACTIVE CASALE FLOORPLAN & ROOM EQUIPMENT */}
      {viewTab === 'map' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-surface border border-line rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">Mappa Sale del Casale</h2>
              {selectedSpace !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedSpace('all')}
                  className="text-xs font-medium text-accent hover:underline"
                >
                  Mostra tutti gli spazi
                </button>
              )}
            </div>

            <svg
              viewBox="0 0 420 260"
              className="w-full h-auto rounded-lg bg-canvas border border-line"
              role="img"
              aria-label="Mappa interattiva degli spazi del Casale"
            >
              {/* Orto */}
              <g
                onClick={() => {
                  setSelectedSpace('orto');
                  setViewTab('calendar');
                }}
                className="cursor-pointer transition-opacity hover:opacity-90"
              >
                <rect
                  x="12"
                  y="12"
                  width="116"
                  height="236"
                  rx="6"
                  fill={selectedSpace === 'orto' ? 'var(--brand-primary)' : '#EEF7F8'}
                  stroke="var(--brand-secondary)"
                  strokeWidth="1.4"
                />
                <text
                  x="70"
                  y="122"
                  textAnchor="middle"
                  fontSize="11.5"
                  fontWeight="600"
                  fill={selectedSpace === 'orto' ? '#FFFFFF' : '#14191F'}
                >
                  {getSpaceName('orto').slice(0, 14)}
                </text>
                <text
                  x="70"
                  y="140"
                  textAnchor="middle"
                  fontSize="10"
                  fill={selectedSpace === 'orto' ? '#FFFFFF' : '#525C68'}
                >
                  Cap. 40
                </text>
              </g>

              {/* Cortile / Mercato */}
              <g
                onClick={() => {
                  setSelectedSpace('cortile_mercato');
                  setViewTab('calendar');
                }}
                className="cursor-pointer transition-opacity hover:opacity-90"
              >
                <rect
                  x="140"
                  y="12"
                  width="148"
                  height="112"
                  rx="6"
                  fill={selectedSpace === 'cortile_mercato' ? 'var(--brand-primary)' : '#FFFFFF'}
                  stroke={selectedSpace === 'cortile_mercato' ? 'var(--brand-primary)' : '#CBD2D9'}
                  strokeWidth="1.2"
                />
                <text
                  x="214"
                  y="62"
                  textAnchor="middle"
                  fontSize="11.5"
                  fontWeight="600"
                  fill={selectedSpace === 'cortile_mercato' ? '#FFFFFF' : '#14191F'}
                >
                  {getSpaceName('cortile_mercato').slice(0, 18)}
                </text>
                <text
                  x="214"
                  y="80"
                  textAnchor="middle"
                  fontSize="10"
                  fill={selectedSpace === 'cortile_mercato' ? '#FFFFFF' : '#525C68'}
                >
                  Cap. 180 · Pergolato
                </text>
              </g>

              {/* Taverna */}
              <g
                onClick={() => {
                  setSelectedSpace('taverna');
                  setViewTab('calendar');
                }}
                className="cursor-pointer transition-opacity hover:opacity-90"
              >
                <rect
                  x="140"
                  y="136"
                  width="148"
                  height="112"
                  rx="6"
                  fill={selectedSpace === 'taverna' ? 'var(--brand-primary)' : '#FDF5F6'}
                  stroke="var(--brand-primary)"
                  strokeWidth="1.2"
                />
                <text
                  x="214"
                  y="186"
                  textAnchor="middle"
                  fontSize="11.5"
                  fontWeight="600"
                  fill={selectedSpace === 'taverna' ? '#FFFFFF' : '#14191F'}
                >
                  {getSpaceName('taverna').slice(0, 18)}
                </text>
                <text
                  x="214"
                  y="204"
                  textAnchor="middle"
                  fontSize="10"
                  fill={selectedSpace === 'taverna' ? '#FFFFFF' : '#525C68'}
                >
                  Cap. 65 · Spina & Audio
                </text>
              </g>

              {/* Sala Corsi */}
              <g
                onClick={() => {
                  setSelectedSpace('sala_corsi');
                  setViewTab('calendar');
                }}
                className="cursor-pointer transition-opacity hover:opacity-90"
              >
                <rect
                  x="300"
                  y="12"
                  width="108"
                  height="72"
                  rx="6"
                  fill={selectedSpace === 'sala_corsi' ? 'var(--brand-primary)' : '#FFFFFF'}
                  stroke="#CBD2D9"
                  strokeWidth="1.2"
                />
                <text
                  x="354"
                  y="44"
                  textAnchor="middle"
                  fontSize="10.5"
                  fontWeight="600"
                  fill={selectedSpace === 'sala_corsi' ? '#FFFFFF' : '#14191F'}
                >
                  {getSpaceName('sala_corsi').slice(0, 14)}
                </text>
                <text
                  x="354"
                  y="60"
                  textAnchor="middle"
                  fontSize="9.5"
                  fill={selectedSpace === 'sala_corsi' ? '#FFFFFF' : '#525C68'}
                >
                  1°P · Cap. 35
                </text>
              </g>

              {/* Sala Riunioni */}
              <g
                onClick={() => {
                  setSelectedSpace('sala_riunioni');
                  setViewTab('calendar');
                }}
                className="cursor-pointer transition-opacity hover:opacity-90"
              >
                <rect
                  x="300"
                  y="94"
                  width="108"
                  height="70"
                  rx="6"
                  fill={selectedSpace === 'sala_riunioni' ? 'var(--brand-primary)' : '#FFFFFF'}
                  stroke="#CBD2D9"
                  strokeWidth="1.2"
                />
                <text
                  x="354"
                  y="125"
                  textAnchor="middle"
                  fontSize="10.5"
                  fontWeight="600"
                  fill={selectedSpace === 'sala_riunioni' ? '#FFFFFF' : '#14191F'}
                >
                  {getSpaceName('sala_riunioni').slice(0, 14)}
                </text>
                <text
                  x="354"
                  y="141"
                  textAnchor="middle"
                  fontSize="9.5"
                  fill={selectedSpace === 'sala_riunioni' ? '#FFFFFF' : '#525C68'}
                >
                  1°P · Cap. 22
                </text>
              </g>

              {/* Ciclofficina */}
              <g
                onClick={() => {
                  setSelectedSpace('ciclofficina');
                  setViewTab('calendar');
                }}
                className="cursor-pointer transition-opacity hover:opacity-90"
              >
                <rect
                  x="300"
                  y="174"
                  width="108"
                  height="74"
                  rx="6"
                  fill={selectedSpace === 'ciclofficina' ? 'var(--brand-primary)' : '#FFFFFF'}
                  stroke="#CBD2D9"
                  strokeWidth="1.2"
                />
                <text
                  x="354"
                  y="206"
                  textAnchor="middle"
                  fontSize="10.5"
                  fontWeight="600"
                  fill={selectedSpace === 'ciclofficina' ? '#FFFFFF' : '#14191F'}
                >
                  {getSpaceName('ciclofficina').slice(0, 14)}
                </text>
                <text
                  x="354"
                  y="222"
                  textAnchor="middle"
                  fontSize="9.5"
                  fill={selectedSpace === 'ciclofficina' ? '#FFFFFF' : '#525C68'}
                >
                  PT · Cap. 18
                </text>
              </g>
            </svg>

            <p className="text-xs text-ink-muted">
              Clicca uno spazio sulla pianta per filtrare subito il Calendario Visivo su quella sala.
            </p>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {CASALE_SPACES.map((sp) => {
              const count = events.filter((e) => e.spaceId === sp.id).length;
              const isSelected = selectedSpace === sp.id;
              const Icon = SPACE_ICONS[sp.id];
              return (
                <div
                  key={sp.id}
                  onClick={() => {
                    setSelectedSpace(isSelected ? 'all' : sp.id);
                    setViewTab('calendar');
                  }}
                  className={`cursor-pointer bg-surface border rounded-xl p-4 transition-colors flex flex-col justify-between gap-3 ${
                    isSelected ? 'border-brand bg-brand/[0.03]' : 'border-line hover:border-accent'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                          isSelected ? 'bg-brand text-brand-ink' : 'bg-accent/10 text-accent'
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-ink">{getSpaceName(sp.id)}</h3>
                        <div className="text-xs text-ink-muted">
                          {sp.floorArea} · Capienza {sp.capacity}
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-ink-muted shrink-0">
                      {count} prenot.
                    </span>
                  </div>
                  <div className="text-xs text-ink-muted leading-relaxed border-t border-line/60 pt-2.5">
                    {sp.equipment.join(' · ')}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* MANDATORY CONFIRMATION DIALOG: Create / Sync Event on Google Calendar */}
      {pendingGcalCreate && (
        <div className="fixed inset-0 z-50 bg-[#14191F]/55 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-surface border border-line rounded-2xl p-5 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-ink">
              Conferma aggiunta su Google Calendar
            </h3>
            <p className="text-xs text-ink-muted leading-relaxed">
              Stai per aggiungere il seguente evento sul calendario Google condiviso LSA 100celle:
            </p>
            <div className="p-3.5 rounded-xl bg-canvas border border-line text-xs space-y-1">
              <div className="font-semibold text-ink">{pendingGcalCreate.title}</div>
              <div className="font-mono text-ink-muted">
                {pendingGcalCreate.date} · {pendingGcalCreate.startTime}–{pendingGcalCreate.endTime}
              </div>
              {pendingGcalCreate.location && (
                <div className="text-ink-muted">Luogo: {pendingGcalCreate.location}</div>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={gcalActionBusy}
                onClick={() => setPendingGcalCreate(null)}
                className="px-4 py-2 text-xs font-medium text-ink-muted hover:text-ink rounded-lg"
              >
                Annulla
              </button>
              <button
                type="button"
                disabled={gcalActionBusy}
                onClick={() => void handleConfirmCreateGoogleEvent()}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#1A73E8] rounded-lg hover:opacity-90 disabled:opacity-50"
              >
                {gcalActionBusy ? 'Salvataggio...' : 'Conferma e aggiungi'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MANDATORY CONFIRMATION DIALOG: Delete Event on Google Calendar */}
      {pendingGcalDelete && (
        <div className="fixed inset-0 z-50 bg-[#14191F]/55 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-surface border border-danger/35 rounded-2xl p-5 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-danger">
              Conferma eliminazione da Google Calendar
            </h3>
            <p className="text-xs text-ink-muted leading-relaxed">
              Vuoi eliminare definitivamente questo evento dal calendario Google condiviso? L’operazione non può essere annullata.
            </p>
            <div className="p-3.5 rounded-xl bg-canvas border border-line text-xs space-y-1">
              <div className="font-semibold text-ink">{pendingGcalDelete.summary}</div>
              <div className="font-mono text-ink-muted">
                {pendingGcalDelete.date} · {pendingGcalDelete.startTime}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={gcalActionBusy}
                onClick={() => setPendingGcalDelete(null)}
                className="px-4 py-2 text-xs font-medium text-ink-muted hover:text-ink rounded-lg"
              >
                Annulla
              </button>
              <button
                type="button"
                disabled={gcalActionBusy}
                onClick={() => void handleConfirmDeleteGoogleEvent()}
                className="px-4 py-2 text-xs font-semibold text-white bg-danger rounded-lg hover:opacity-90 disabled:opacity-50"
              >
                {gcalActionBusy ? 'Eliminazione...' : 'Conferma eliminazione'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
