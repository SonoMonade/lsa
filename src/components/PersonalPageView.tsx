import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Database,
  Inbox,
  ListTodo,
  Mail,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Reply,
  Save,
  Search,
  Send,
  Shield,
  ShoppingCart,
  Sliders,
  StickyNote,
  Trash2,
  UserRound,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  CasaleEvent,
  NavSection,
  PersonalAccentTheme,
  PersonalPagePrefs,
  ShoppingItem,
  TaskItem,
} from '../types';
import {
  DEFAULT_PERSONAL_PREFS,
  formatEuro,
  getCircleShort,
  getNavLabel,
  getSpaceName,
  makeSafeId,
  WORKSPACE_ID,
} from '../types';
import type { GoogleCalendarEvent } from '../utils/googleCalendar';
import {
  CASALE_MAILBOX_EMAIL,
  GmailApiError,
  sendGmailMessage,
  type GmailMessageSummary,
} from '../utils/gmailApi';
import {
  createGoogleTask,
  deleteGoogleTask,
  GoogleTasksApiError,
  updateGoogleTask,
  type GoogleTaskItem,
  type GoogleTaskList,
} from '../utils/googleTasksApi';

type PendingGoogleTaskAction =
  | {
      type: 'create';
      taskListId: string;
      taskListTitle: string;
      title: string;
      dueDate: string;
      notes: string;
    }
  | {
      type: 'toggle';
      task: GoogleTaskItem;
      nextStatus: 'needsAction' | 'completed';
    }
  | {
      type: 'update';
      task: GoogleTaskItem;
      title: string;
      dueDate: string;
      notes: string;
    }
  | {
      type: 'delete';
      task: GoogleTaskItem;
    };

interface Props {
  userUid: string;
  userName: string;
  userEmail: string;
  isAdmin: boolean;
  isGuest: boolean;
  prefs: PersonalPagePrefs;
  events: CasaleEvent[];
  googleEvents: GoogleCalendarEvent[];
  googleCalConnected: boolean;
  googleCalLoading: boolean;
  tasks: TaskItem[];
  shoppingItems: ShoppingItem[];
  googleAccessToken: string | null;
  gmailMessages: GmailMessageSummary[];
  gmailConnectedEmail: string;
  gmailLoading: boolean;
  gmailError: string | null;
  gmailFilterMode: 'casale' | 'unread' | 'inbox';
  googleTaskLists: GoogleTaskList[];
  googleTasks: GoogleTaskItem[];
  selectedGoogleTaskListId: string;
  googleTasksIncludeCompleted: boolean;
  googleTasksLoading: boolean;
  googleTasksError: string | null;
  onChangeGmailFilter: (mode: 'casale' | 'unread' | 'inbox') => void;
  onRefreshGmail: (searchQuery?: string) => void;
  onConnectGmail: (loginHint?: string) => void;
  onSelectGoogleTaskList: (listId: string) => void;
  onToggleGoogleTasksCompleted: (includeCompleted: boolean) => void;
  onRefreshGoogleTasks: () => void;
  onConnectGoogleTasks: () => void;
  onConnectGoogleCalendar: () => void;
  onRefreshGoogleCalendar: () => void;
  onSavePrefs: (next: Omit<PersonalPagePrefs, 'ownerId' | 'updatedAt'>) => Promise<void>;
  onNavigate: (section: NavSection) => void;
  onNotify: (msg: string) => void;
}

const ACCENT_THEMES: {
  id: PersonalAccentTheme;
  label: string;
  swatchClass: string;
  bannerClass: string;
  badgeClass: string;
}[] = [
  {
    id: 'brand',
    label: 'Casale',
    swatchClass: 'bg-brand',
    bannerClass: 'bg-brand text-brand-ink',
    badgeClass: 'bg-brand/12 text-brand',
  },
  {
    id: 'teal',
    label: 'Ottanio',
    swatchClass: 'bg-[#0D9488]',
    bannerClass: 'bg-[#0F766E] text-white',
    badgeClass: 'bg-[#0D9488]/12 text-[#0F766E]',
  },
  {
    id: 'blue',
    label: 'Blu',
    swatchClass: 'bg-[#2563EB]',
    bannerClass: 'bg-[#1D4ED8] text-white',
    badgeClass: 'bg-[#2563EB]/12 text-[#1D4ED8]',
  },
  {
    id: 'emerald',
    label: 'Verde',
    swatchClass: 'bg-[#059669]',
    bannerClass: 'bg-[#047857] text-white',
    badgeClass: 'bg-[#059669]/12 text-[#047857]',
  },
  {
    id: 'amber',
    label: 'Ambra',
    swatchClass: 'bg-[#D97706]',
    bannerClass: 'bg-[#B45309] text-white',
    badgeClass: 'bg-[#D97706]/14 text-[#B45309]',
  },
  {
    id: 'violet',
    label: 'Viola',
    swatchClass: 'bg-[#7C3AED]',
    bannerClass: 'bg-[#6D28D9] text-white',
    badgeClass: 'bg-[#7C3AED]/12 text-[#6D28D9]',
  },
  {
    id: 'rose',
    label: 'Rosa',
    swatchClass: 'bg-[#E11D48]',
    bannerClass: 'bg-[#BE123C] text-white',
    badgeClass: 'bg-[#E11D48]/12 text-[#BE123C]',
  },
];

const SHORTCUT_OPTIONS: {
  id: NavSection;
  icon: React.ComponentType<{ className?: string }>;
  tileBg: string;
  tileInk: string;
}[] = [
  { id: 'spaces', icon: Calendar, tileBg: 'bg-[#E11D48]/12', tileInk: 'text-[#BE123C]' },
  { id: 'economy', icon: Wallet, tileBg: 'bg-[#0D9488]/12', tileInk: 'text-[#0F766E]' },
  { id: 'governance', icon: Users, tileBg: 'bg-[#4F46E5]/12', tileInk: 'text-[#4338CA]' },
  { id: 'inventory', icon: Package, tileBg: 'bg-[#D97706]/14', tileInk: 'text-[#B45309]' },
  { id: 'aps', icon: BadgeCheck, tileBg: 'bg-[#059669]/12', tileInk: 'text-[#047857]' },
  { id: 'wiki', icon: BookOpen, tileBg: 'bg-[#7C3AED]/12', tileInk: 'text-[#6D28D9]' },
  { id: 'sovereignty', icon: Database, tileBg: 'bg-[#475569]/12', tileInk: 'text-[#334155]' },
  { id: 'admin', icon: Shield, tileBg: 'bg-[#1E293B]/12', tileInk: 'text-[#0F172A]' },
];

function extractEmailAddress(fromHeader: string): string {
  const match = fromHeader.match(/<([^>]+)>/);
  if (match?.[1]) return match[1].trim();
  return fromHeader.trim();
}

export const PersonalPageView: React.FC<Props> = ({
  userUid,
  userName,
  userEmail,
  isAdmin,
  isGuest,
  prefs,
  events,
  googleEvents,
  googleCalConnected,
  googleCalLoading,
  tasks,
  shoppingItems,
  googleAccessToken,
  gmailMessages,
  gmailConnectedEmail,
  gmailLoading,
  gmailError,
  gmailFilterMode,
  googleTaskLists,
  googleTasks,
  selectedGoogleTaskListId,
  googleTasksIncludeCompleted,
  googleTasksLoading,
  googleTasksError,
  onChangeGmailFilter,
  onRefreshGmail,
  onConnectGmail,
  onSelectGoogleTaskList,
  onToggleGoogleTasksCompleted,
  onRefreshGoogleTasks,
  onConnectGoogleTasks,
  onConnectGoogleCalendar,
  onRefreshGoogleCalendar,
  onSavePrefs,
  onNavigate,
  onNotify,
}) => {
  const [customizing, setCustomizing] = useState(false);
  const [draft, setDraft] = useState<Omit<PersonalPagePrefs, 'ownerId' | 'updatedAt'>>({
    ...DEFAULT_PERSONAL_PREFS,
    ...prefs,
  });
  const [savingPrefs, setSavingPrefs] = useState(false);

  // Mail UI state
  const [mailSearch, setMailSearch] = useState('');
  const [selectedMail, setSelectedMail] = useState<GmailMessageSummary | null>(null);
  const [composingMail, setComposingMail] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [replyThreadId, setReplyThreadId] = useState<string | undefined>(undefined);
  const [replyMessageId, setReplyMessageId] = useState<string | undefined>(undefined);
  const [confirmSendOpen, setConfirmSendOpen] = useState(false);
  const [sendingMail, setSendingMail] = useState(false);

  // Tasks UI state (Casale + Google Tasks)
  const [taskSource, setTaskSource] = useState<'casale' | 'google'>('casale');
  const [taskScope, setTaskScope] = useState<'mine' | 'all'>('mine');
  const [quickTaskTitle, setQuickTaskTitle] = useState('');
  const [newGTaskTitle, setNewGTaskTitle] = useState('');
  const [newGTaskDue, setNewGTaskDue] = useState('');
  const [newGTaskNotes, setNewGTaskNotes] = useState('');
  const [editingGTaskId, setEditingGTaskId] = useState<string | null>(null);
  const [editGTaskTitle, setEditGTaskTitle] = useState('');
  const [editGTaskDue, setEditGTaskDue] = useState('');
  const [editGTaskNotes, setEditGTaskNotes] = useState('');
  const [pendingGTaskAction, setPendingGTaskAction] = useState<PendingGoogleTaskAction | null>(
    null
  );
  const [executingGTaskAction, setExecutingGTaskAction] = useState(false);

  // Private notes state
  const [notesDraft, setNotesDraft] = useState(prefs.personalNotes || '');
  const [savingNotes, setSavingNotes] = useState(false);

  const activeGTaskList = useMemo(
    () =>
      googleTaskLists.find((l) => l.id === selectedGoogleTaskListId) ||
      googleTaskLists[0] ||
      null,
    [googleTaskLists, selectedGoogleTaskListId]
  );

  const openGoogleTasksCount = useMemo(
    () => googleTasks.filter((t) => t.status === 'needsAction').length,
    [googleTasks]
  );

  const handleRequestCreateGoogleTask = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newGTaskTitle.trim();
    if (!title || !googleAccessToken) return;
    setPendingGTaskAction({
      type: 'create',
      taskListId: activeGTaskList?.id || '@default',
      taskListTitle: activeGTaskList?.title || 'Le mie attività',
      title,
      dueDate: newGTaskDue,
      notes: newGTaskNotes.trim(),
    });
  };

  const handleConfirmGoogleTaskAction = async () => {
    if (!pendingGTaskAction || !googleAccessToken) return;
    setExecutingGTaskAction(true);
    try {
      if (pendingGTaskAction.type === 'create') {
        await createGoogleTask(googleAccessToken, pendingGTaskAction.taskListId, {
          title: pendingGTaskAction.title,
          dueDate: pendingGTaskAction.dueDate,
          notes: pendingGTaskAction.notes,
        });
        setNewGTaskTitle('');
        setNewGTaskDue('');
        setNewGTaskNotes('');
        onNotify(`Attività "${pendingGTaskAction.title}" aggiunta su Google Tasks.`);
      } else if (pendingGTaskAction.type === 'toggle') {
        await updateGoogleTask(
          googleAccessToken,
          pendingGTaskAction.task.taskListId,
          pendingGTaskAction.task.id,
          { status: pendingGTaskAction.nextStatus }
        );
        onNotify(
          pendingGTaskAction.nextStatus === 'completed'
            ? `Attività "${pendingGTaskAction.task.title}" completata su Google Tasks.`
            : `Attività "${pendingGTaskAction.task.title}" riaperta su Google Tasks.`
        );
      } else if (pendingGTaskAction.type === 'update') {
        await updateGoogleTask(
          googleAccessToken,
          pendingGTaskAction.task.taskListId,
          pendingGTaskAction.task.id,
          {
            title: pendingGTaskAction.title,
            dueDate: pendingGTaskAction.dueDate || null,
            notes: pendingGTaskAction.notes,
          }
        );
        setEditingGTaskId(null);
        onNotify(`Attività "${pendingGTaskAction.title}" aggiornata su Google Tasks.`);
      } else if (pendingGTaskAction.type === 'delete') {
        await deleteGoogleTask(
          googleAccessToken,
          pendingGTaskAction.task.taskListId,
          pendingGTaskAction.task.id
        );
        onNotify(`Attività "${pendingGTaskAction.task.title}" eliminata da Google Tasks.`);
      }
      setPendingGTaskAction(null);
      onRefreshGoogleTasks();
    } catch (err) {
      if (err instanceof GoogleTasksApiError) {
        onNotify(err.message);
      } else {
        onNotify('Errore durante l’aggiornamento su Google Tasks.');
      }
    } finally {
      setExecutingGTaskAction(false);
    }
  };

  React.useEffect(() => {
    setDraft({ ...DEFAULT_PERSONAL_PREFS, ...prefs });
    setNotesDraft(prefs.personalNotes || '');
  }, [prefs]);

  const theme = ACCENT_THEMES.find((t) => t.id === (prefs.accentTheme || 'brand')) || ACCENT_THEMES[0];
  const mailboxAddress = prefs.mailboxAddress || CASALE_MAILBOX_EMAIL;

  const todayIso = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, []);

  // Combined Upcoming Appointments (Casale + Google Calendar)
  const upcomingAppointments = useMemo(() => {
    const casale = events
      .filter((e) => (e.date || '') >= todayIso)
      .map((e) => ({
        id: `casale:${e.id}`,
        title: e.title,
        date: e.date,
        timeLabel: e.startTime || '',
        meta: getSpaceName(e.spaceId),
        source: 'casale' as const,
        hasMyShift: (e.shifts || []).some(
          (s) =>
            s.volunteerUid === userUid ||
            (s.volunteerName && s.volunteerName.toLowerCase() === userName.toLowerCase())
        ),
      }));

    const google = googleEvents
      .filter((g) => (g.date || '') >= todayIso)
      .map((g) => ({
        id: `gcal:${g.id}`,
        title: g.summary,
        date: g.date,
        timeLabel: g.isAllDay ? 'Tutto il giorno' : g.startTime,
        meta: g.location || 'Google Calendar',
        source: 'google' as const,
        hasMyShift: false,
      }));

    return [...casale, ...google]
      .sort((a, b) => `${a.date} ${a.timeLabel}`.localeCompare(`${b.date} ${b.timeLabel}`))
      .slice(0, 8);
  }, [events, googleEvents, todayIso, userUid, userName]);

  // My Upcoming Shifts
  const myShifts = useMemo(() => {
    const out: { eventTitle: string; date: string; role: string; startTime: string; endTime: string }[] = [];
    for (const ev of events) {
      if ((ev.date || '') < todayIso) continue;
      for (const s of ev.shifts || []) {
        if (
          s.volunteerUid === userUid ||
          (s.volunteerName && s.volunteerName.toLowerCase() === userName.toLowerCase())
        ) {
          out.push({
            eventTitle: ev.title,
            date: ev.date,
            role: s.role,
            startTime: s.startTime,
            endTime: s.endTime,
          });
        }
      }
    }
    return out.sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
  }, [events, todayIso, userUid, userName]);

  // My Tasks / Open Tasks
  const visibleTasks = useMemo(() => {
    const open = tasks.filter((t) => t.status !== 'fatto');
    const filtered =
      taskScope === 'mine'
        ? open.filter(
            (t) =>
              t.createdBy === userUid ||
              (t.assigneeName && t.assigneeName.toLowerCase().includes(userName.toLowerCase()))
          )
        : open;
    return filtered.sort((a, b) => (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99'));
  }, [tasks, taskScope, userUid, userName]);

  // Shopping items involving me (or all pending if none assigned to me)
  const myShoppingItems = useMemo(() => {
    const pending = shoppingItems.filter((s) => s.status === 'da_comprare');
    const mine = pending.filter(
      (s) =>
        s.buyerName.toLowerCase() === userName.toLowerCase() ||
        (s.contributors || []).some((c) => c.name.toLowerCase() === userName.toLowerCase())
    );
    return { mine, allPendingCount: pending.length };
  }, [shoppingItems, userName]);

  const handleSaveCustomPrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrefs(true);
    try {
      await onSavePrefs({
        ...draft,
        personalNotes: notesDraft,
      });
      setCustomizing(false);
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleSaveNotesOnly = async () => {
    setSavingNotes(true);
    try {
      await onSavePrefs({
        ...DEFAULT_PERSONAL_PREFS,
        ...prefs,
        personalNotes: notesDraft.slice(0, 4000),
      });
    } finally {
      setSavingNotes(false);
    }
  };

  const handleQuickAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTaskTitle.trim()) return;
    const id = makeSafeId('tsk');
    try {
      await setDoc(doc(db, 'tasks', id), {
        title: quickTaskTitle.trim().slice(0, 160),
        circle: 'assemblea',
        assigneeName: userName.slice(0, 80),
        dueDate: todayIso,
        status: 'da_fare',
        sourceAssemblyId: '',
        sourceEquipmentId: '',
        comments: [],
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setQuickTaskTitle('');
      onNotify('Attività aggiunta alla tua lista.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `tasks/${id}`);
    }
  };

  const handleStartReply = (msg: GmailMessageSummary) => {
    setComposingMail(true);
    setComposeTo(extractEmailAddress(msg.from));
    setComposeSubject(msg.subject.toLowerCase().startsWith('re:') ? msg.subject : `Re: ${msg.subject}`);
    setComposeBody('');
    setReplyThreadId(msg.threadId || undefined);
    setReplyMessageId(msg.messageIdHeader || undefined);
  };

  const handleStartNewEmail = () => {
    setSelectedMail(null);
    setComposingMail(true);
    setComposeTo('');
    setComposeSubject('');
    setComposeBody('');
    setReplyThreadId(undefined);
    setReplyMessageId(undefined);
  };

  const handleRequestSendConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!composeTo.trim() || !composeBody.trim()) return;
    setConfirmSendOpen(true);
  };

  const handleConfirmSendMail = async () => {
    if (!googleAccessToken) {
      setConfirmSendOpen(false);
      onConnectGmail(mailboxAddress);
      return;
    }
    setSendingMail(true);
    try {
      await sendGmailMessage(googleAccessToken, {
        to: composeTo,
        subject: composeSubject || 'Messaggio da LSA 100celle',
        body: composeBody,
        replyTo: mailboxAddress,
        threadId: replyThreadId,
        inReplyToMessageId: replyMessageId,
      });
      setConfirmSendOpen(false);
      setComposingMail(false);
      setComposeTo('');
      setComposeSubject('');
      setComposeBody('');
      onNotify(`Email inviata a ${composeTo}.`);
      onRefreshGmail(mailSearch);
    } catch (err) {
      setConfirmSendOpen(false);
      const message =
        err instanceof GmailApiError
          ? err.message
          : 'Errore durante l’invio della mail. Riprova dopo aver ricollegato Gmail.';
      onNotify(message);
    } finally {
      setSendingMail(false);
    }
  };

  const pinnedModules = useMemo(() => {
    const allowed = SHORTCUT_OPTIONS.filter((opt) => opt.id !== 'admin' || isAdmin);
    const chosen = (prefs.pinnedShortcuts || DEFAULT_PERSONAL_PREFS.pinnedShortcuts).filter(
      (id) => id !== 'admin' || isAdmin
    );
    return allowed.filter((opt) => chosen.includes(opt.id));
  }, [prefs.pinnedShortcuts, isAdmin]);

  return (
    <div className="space-y-6">
      {/* Personalizable Header Banner */}
      <div className={`rounded-2xl p-5 sm:p-6 shadow-xs ${theme.bannerClass}`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <UserRound className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight truncate">
                {prefs.customTitle || `Spazio di ${userName}`}
              </h1>
              <p className="text-xs sm:text-sm opacity-90 mt-0.5">
                {prefs.customSubtitle || `Ciao ${userName} · ${userEmail}`}
              </p>
              <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px] opacity-90">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/15 font-mono">
                  <Mail className="w-3 h-3" />
                  {mailboxAddress}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/15">
                  <Calendar className="w-3 h-3" />
                  {upcomingAppointments.length} appuntamenti
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/15">
                  <CheckCircle2 className="w-3 h-3" />
                  {visibleTasks.length} attività
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setCustomizing((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-white/18 hover:bg-white/25 border border-white/25 transition-colors shrink-0"
          >
            <Sliders className="w-3.5 h-3.5" />
            {customizing ? 'Chiudi personalizzazione' : 'Personalizza la mia pagina'}
          </button>
        </div>
      </div>

      {/* Personal Page Customization Panel */}
      {customizing && (
        <form
          onSubmit={handleSaveCustomPrefs}
          className="bg-surface border border-line rounded-2xl p-5 space-y-5 shadow-xs"
        >
          <div className="flex items-center justify-between gap-2 border-b border-line pb-3">
            <div>
              <h2 className="text-sm font-bold text-ink">Personalizza la tua Pagina Personale</h2>
              <p className="text-xs text-ink-muted">
                Queste impostazioni sono solo tue: scegli titolo, colore, quali blocchi vedere e da quale pagina partire all’avvio.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-ink-muted mb-1">Titolo della tua pagina</label>
              <input
                type="text"
                maxLength={80}
                required
                value={draft.customTitle}
                onChange={(e) => setDraft({ ...draft, customTitle: e.target.value })}
                placeholder={`Es. Scrivania di ${userName}`}
                className="w-full px-3 py-2 text-sm border border-line rounded-lg bg-surface text-ink"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-muted mb-1">Sottotitolo</label>
              <input
                type="text"
                maxLength={140}
                value={draft.customSubtitle}
                onChange={(e) => setDraft({ ...draft, customSubtitle: e.target.value })}
                placeholder="Es. Mail, calendario e priorità della settimana"
                className="w-full px-3 py-2 text-sm border border-line rounded-lg bg-surface text-ink"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-ink-muted mb-1.5">Colore personale</label>
              <div className="flex flex-wrap items-center gap-2">
                {ACCENT_THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDraft({ ...draft, accentTheme: t.id })}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg border transition-colors ${
                      draft.accentTheme === t.id
                        ? 'border-ink bg-canvas font-semibold text-ink'
                        : 'border-line text-ink-muted hover:text-ink'
                    }`}
                  >
                    <span className={`w-3.5 h-3.5 rounded-full ${t.swatchClass}`} />
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-muted mb-1.5">
                Schermata di apertura predefinita
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, defaultLanding: 'personal' })}
                  className={`px-3 py-1.5 text-xs rounded-lg border ${
                    draft.defaultLanding === 'personal'
                      ? 'border-brand bg-brand/10 text-brand font-semibold'
                      : 'border-line text-ink-muted'
                  }`}
                >
                  Apri subito su La Mia Pagina
                </button>
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, defaultLanding: 'overview' })}
                  className={`px-3 py-1.5 text-xs rounded-lg border ${
                    draft.defaultLanding === 'overview'
                      ? 'border-brand bg-brand/10 text-brand font-semibold'
                      : 'border-line text-ink-muted'
                  }`}
                >
                  Apri su Quadro Operativo (icone)
                </button>
              </div>
            </div>
          </div>

          {/* Toggle widgets */}
          <div>
            <label className="block text-xs font-medium text-ink-muted mb-2">
              Sezioni visibili nella tua Pagina Personale
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {(
                [
                  ['showMailWidget', `Mail (${CASALE_MAILBOX_EMAIL})`],
                  ['showCalendarWidget', 'Appuntamenti & Calendario'],
                  ['showTasksWidget', 'Attività da svolgere'],
                  ['showShiftsWidget', 'I miei turni'],
                  ['showShoppingWidget', 'Cose da comprare'],
                  ['showNotesWidget', 'Appunti personali privati'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center gap-2 p-2.5 rounded-lg border border-line bg-canvas/60 text-xs text-ink cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(draft[key])}
                    onChange={(e) => setDraft({ ...draft, [key]: e.target.checked })}
                    className="rounded border-line"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Pinned quick shortcuts */}
          <div>
            <label className="block text-xs font-medium text-ink-muted mb-2">
              Scorciatoie rapide fissate nella tua pagina
            </label>
            <div className="flex flex-wrap gap-2">
              {SHORTCUT_OPTIONS.filter((opt) => opt.id !== 'admin' || isAdmin).map((opt) => {
                const pinned = (draft.pinnedShortcuts || []).includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      const next = pinned
                        ? draft.pinnedShortcuts.filter((x) => x !== opt.id)
                        : [...draft.pinnedShortcuts, opt.id];
                      setDraft({ ...draft, pinnedShortcuts: next });
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border ${
                      pinned
                        ? 'border-brand bg-brand/10 text-brand font-semibold'
                        : 'border-line text-ink-muted hover:text-ink'
                    }`}
                  >
                    <opt.icon className="w-3.5 h-3.5" />
                    {getNavLabel(opt.id)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-line">
            <button
              type="button"
              onClick={() => setCustomizing(false)}
              className="px-3.5 py-2 text-xs text-ink-muted border border-line rounded-lg hover:text-ink"
            >
              Annulla
            </button>
            <button
              type="submit"
              disabled={savingPrefs || isGuest}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {savingPrefs ? 'Salvataggio...' : 'Salva personalizzazione'}
            </button>
          </div>
        </form>
      )}

      {/* Pinned Shortcuts Bar */}
      {pinnedModules.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {pinnedModules.map(({ id, icon: Icon, tileBg, tileInk }) => (
            <button
              key={id}
              type="button"
              onClick={() => onNavigate(id)}
              className="group bg-surface border border-line hover:border-brand rounded-xl p-3.5 flex items-center gap-3 text-left transition-colors"
            >
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${tileBg} ${tileInk}`}>
                <Icon className="w-5 h-5" />
              </div>
              <span className="text-xs sm:text-sm font-semibold text-ink group-hover:text-brand truncate">
                {getNavLabel(id)}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Main Personal Grid: Mail + Appointments */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* WIDGET 1: MAIL info@lsacentocelle.it (Live Gmail API) */}
        {prefs.showMailWidget && (
          <div className="xl:col-span-7 bg-surface border border-line rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-line flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#0284C7]/12 text-[#0369A1] flex items-center justify-center shrink-0">
                  <Mail className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-ink truncate">
                    Posta · {mailboxAddress}
                  </h2>
                  <p className="text-[11px] text-ink-muted truncate">
                    {googleAccessToken && gmailConnectedEmail
                      ? `Gmail collegato (${gmailConnectedEmail})`
                      : 'Collega Gmail per leggere e rispondere da info@lsacentocelle.it'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {googleAccessToken ? (
                  <>
                    <button
                      type="button"
                      onClick={handleStartNewEmail}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Scrivi mail
                    </button>
                    <button
                      type="button"
                      onClick={() => onRefreshGmail(mailSearch)}
                      disabled={gmailLoading}
                      title="Aggiorna posta"
                      className="p-1.5 rounded-lg border border-line text-ink-muted hover:text-ink disabled:opacity-50"
                    >
                      <RefreshCw className={`w-4 h-4 ${gmailLoading ? 'animate-spin' : ''}`} />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => onConnectGmail(mailboxAddress)}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#1F1F1F] bg-white border border-[#DADCE0] hover:bg-[#F8FAFC] rounded-xl shadow-xs"
                  >
                    <svg viewBox="0 0 48 48" className="w-4 h-4 shrink-0" aria-hidden="true">
                      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                    </svg>
                    Collega Gmail ({mailboxAddress})
                  </button>
                )}
              </div>
            </div>

            {googleAccessToken && (
              <div className="px-4 py-2.5 bg-canvas/60 border-b border-line flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  {(
                    [
                      ['casale', mailboxAddress],
                      ['unread', 'Non lette'],
                      ['inbox', 'Tutta la posta'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => onChangeGmailFilter(mode)}
                      className={`px-2.5 py-1 text-xs rounded-md transition-colors ${
                        gmailFilterMode === mode
                          ? 'bg-surface text-ink font-semibold shadow-xs'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    onRefreshGmail(mailSearch);
                  }}
                  className="flex items-center gap-1.5"
                >
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={mailSearch}
                      onChange={(e) => setMailSearch(e.target.value)}
                      placeholder="Cerca email..."
                      className="pl-7 pr-2.5 py-1 text-xs bg-surface border border-line rounded-md w-40"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-2 py-1 text-xs font-medium text-accent border border-line rounded-md bg-surface hover:border-accent"
                  >
                    Cerca
                  </button>
                </form>
              </div>
            )}

            {gmailError && (
              <div className="m-4 p-3 rounded-xl bg-warn/10 border border-warn/30 text-xs text-ink space-y-2">
                <p>{gmailError}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onConnectGmail(mailboxAddress)}
                    className="font-semibold text-brand hover:underline"
                  >
                    Accedi/Collega con {mailboxAddress}
                  </button>
                  <button
                    type="button"
                    onClick={() => onConnectGmail()}
                    className="font-semibold text-accent hover:underline"
                  >
                    Usa il tuo account Google attuale
                  </button>
                </div>
              </div>
            )}

            {/* Compose / Reply Email Panel */}
            {composingMail && (
              <form onSubmit={handleRequestSendConfirm} className="p-4 bg-canvas/70 border-b border-line space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-ink">
                    {replyThreadId ? 'Rispondi alla mail' : 'Nuova email'} (Reply-To: {mailboxAddress})
                  </span>
                  <button
                    type="button"
                    onClick={() => setComposingMail(false)}
                    className="text-ink-muted hover:text-ink"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="email"
                    required
                    value={composeTo}
                    onChange={(e) => setComposeTo(e.target.value)}
                    placeholder="Destinatario (email)..."
                    className="px-3 py-1.5 text-xs bg-surface border border-line rounded-lg"
                  />
                  <input
                    type="text"
                    required
                    value={composeSubject}
                    onChange={(e) => setComposeSubject(e.target.value)}
                    placeholder="Oggetto..."
                    className="px-3 py-1.5 text-xs bg-surface border border-line rounded-lg"
                  />
                </div>
                <textarea
                  rows={4}
                  required
                  value={composeBody}
                  onChange={(e) => setComposeBody(e.target.value)}
                  placeholder="Scrivi il messaggio..."
                  className="w-full px-3 py-2 text-xs bg-surface border border-line rounded-lg"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setComposingMail(false)}
                    className="px-3 py-1.5 text-xs text-ink-muted border border-line rounded-lg bg-surface"
                  >
                    Annulla
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Invia email
                  </button>
                </div>
              </form>
            )}

            {/* Selected Email Reader */}
            {selectedMail && (
              <div className="p-4 bg-canvas/50 border-b border-line space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-ink">{selectedMail.subject}</h3>
                    <div className="text-xs text-ink-muted mt-0.5">
                      Da: <span className="text-ink font-medium">{selectedMail.from}</span>
                      {selectedMail.date ? ` · ${selectedMail.date}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleStartReply(selectedMail)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-brand-ink bg-brand rounded-lg"
                    >
                      <Reply className="w-3.5 h-3.5" />
                      Rispondi
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedMail(null)}
                      className="p-1.5 text-ink-muted hover:text-ink"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-surface border border-line text-xs text-ink whitespace-pre-wrap max-h-60 overflow-y-auto leading-relaxed">
                  {selectedMail.bodyText || selectedMail.snippet}
                </div>
              </div>
            )}

            {/* Email List */}
            {!googleAccessToken ? (
              <div className="p-6 text-center space-y-3">
                <Inbox className="w-8 h-8 text-ink-muted mx-auto opacity-60" />
                <div className="space-y-1 max-w-sm mx-auto">
                  <div className="text-sm font-semibold text-ink">
                    Collega la posta di {mailboxAddress}
                  </div>
                  <p className="text-xs text-ink-muted leading-relaxed">
                    Accedi con l’account Google collegato a <strong>{mailboxAddress}</strong> (o con un account che riceve le sue email) per leggere i messaggi in arrivo e rispondere direttamente da qui.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onConnectGmail(mailboxAddress)}
                    className="px-4 py-2 text-xs font-semibold text-brand-ink bg-brand rounded-xl hover:opacity-90"
                  >
                    Collega {mailboxAddress}
                  </button>
                  <button
                    type="button"
                    onClick={() => onConnectGmail()}
                    className="px-3.5 py-2 text-xs font-medium text-ink bg-canvas border border-line rounded-xl hover:border-brand"
                  >
                    Scegli altro account Google
                  </button>
                </div>
              </div>
            ) : gmailLoading && gmailMessages.length === 0 ? (
              <div className="p-4 space-y-2.5">
                <div className="h-14 rounded-xl bg-canvas animate-pulse" />
                <div className="h-14 rounded-xl bg-canvas animate-pulse" />
                <div className="h-14 rounded-xl bg-canvas animate-pulse" />
              </div>
            ) : gmailMessages.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <p className="text-xs text-ink-muted">
                  Nessuna email trovata per il filtro corrente ({gmailFilterMode === 'casale' ? mailboxAddress : gmailFilterMode}).
                </p>
                {gmailFilterMode === 'casale' && (
                  <button
                    type="button"
                    onClick={() => onChangeGmailFilter('inbox')}
                    className="text-xs font-semibold text-accent hover:underline"
                  >
                    Mostra tutta la posta in arrivo dell’account collegato
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-line/60 max-h-[430px] overflow-y-auto">
                {gmailMessages.map((msg) => {
                  const active = selectedMail?.id === msg.id;
                  return (
                    <button
                      key={msg.id}
                      type="button"
                      onClick={() => setSelectedMail(msg)}
                      className={`w-full text-left px-4 py-3 hover:bg-canvas transition-colors ${
                        active ? 'bg-brand/6' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {msg.isUnread && (
                            <span className="w-2 h-2 rounded-full bg-brand shrink-0" />
                          )}
                          <span
                            className={`text-xs truncate ${
                              msg.isUnread ? 'font-bold text-ink' : 'font-medium text-ink'
                            }`}
                          >
                            {msg.from}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono text-ink-muted shrink-0">
                          {msg.date}
                        </span>
                      </div>
                      <div
                        className={`text-xs mt-0.5 truncate ${
                          msg.isUnread ? 'font-semibold text-ink' : 'text-ink'
                        }`}
                      >
                        {msg.subject}
                      </div>
                      <div className="text-[11px] text-ink-muted line-clamp-1 mt-0.5">
                        {msg.snippet}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* WIDGET 2: APPUNTAMENTI & CALENDARIO */}
        {prefs.showCalendarWidget && (
          <div className="xl:col-span-5 bg-surface border border-line rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#E11D48]/12 text-[#BE123C] flex items-center justify-center shrink-0">
                  <Calendar className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-ink truncate">I Miei Appuntamenti</h2>
                  <p className="text-[11px] text-ink-muted truncate">
                    {googleCalConnected ? 'Google Calendar collegato' : 'Calendario Casale & Google'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {googleCalConnected ? (
                  <button
                    type="button"
                    onClick={onRefreshGoogleCalendar}
                    disabled={googleCalLoading}
                    title="Aggiorna Google Calendar"
                    className="p-1.5 rounded-lg border border-line text-ink-muted hover:text-ink"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${googleCalLoading ? 'animate-spin' : ''}`} />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onConnectGoogleCalendar}
                    className="px-2.5 py-1 text-xs font-semibold text-brand border border-brand/30 rounded-lg hover:bg-brand/5"
                  >
                    Collega
                  </button>
                )}
              </div>
            </div>

            {upcomingAppointments.length === 0 ? (
              <p className="text-xs text-ink-muted py-4 text-center">
                Nessun appuntamento in calendario nei prossimi giorni.
              </p>
            ) : (
              <div className="space-y-2 max-h-[340px] overflow-y-auto">
                {upcomingAppointments.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onNavigate('spaces')}
                    className="w-full text-left p-2.5 rounded-xl bg-canvas border border-line/70 hover:border-brand transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink truncate">{ev.title}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        {ev.hasMyShift && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-accent/15 text-accent">
                            Tuo turno
                          </span>
                        )}
                        {ev.source === 'google' && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#4285F4]/12 text-[#1A73E8]">
                            Google
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-[11px] text-ink-muted font-mono tabular-nums mt-0.5 truncate">
                      {ev.date} · {ev.timeLabel} · {ev.meta}
                    </div>
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => onNavigate('spaces')}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-canvas hover:bg-brand/8 text-xs font-semibold text-brand transition-colors"
            >
              <span>Apri calendario completo</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Second Row: Tasks, Shifts/Shopping, Private Notes */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        {/* WIDGET 3: ATTIVITA' (Casale + Google Tasks) */}
        {prefs.showTasksWidget && (
          <div className="bg-surface border border-line rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    taskSource === 'google'
                      ? 'bg-[#4285F4]/12 text-[#1A73E8]'
                      : 'bg-[#D97706]/14 text-[#B45309]'
                  }`}
                >
                  {taskSource === 'google' ? (
                    <ListTodo className="w-4 h-4" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-ink truncate">
                    {taskSource === 'google' ? 'Google Tasks' : 'Le Mie Attività'}
                  </h2>
                  <p className="text-[11px] text-ink-muted truncate">
                    {taskSource === 'google'
                      ? googleAccessToken
                        ? `${openGoogleTasksCount} aperte · ${activeGTaskList?.title || 'Elenco'}`
                        : 'Collega il tuo account Google'
                      : `${visibleTasks.length} aperte del Casale`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-canvas border border-line text-[11px] shrink-0">
                <button
                  type="button"
                  onClick={() => setTaskSource('casale')}
                  className={`px-2 py-0.5 rounded transition-colors ${
                    taskSource === 'casale'
                      ? 'bg-surface font-semibold text-ink shadow-2xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Casale
                </button>
                <button
                  type="button"
                  onClick={() => setTaskSource('google')}
                  className={`px-2 py-0.5 rounded transition-colors ${
                    taskSource === 'google'
                      ? 'bg-surface font-semibold text-[#1A73E8] shadow-2xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Google{openGoogleTasksCount > 0 ? ` (${openGoogleTasksCount})` : ''}
                </button>
              </div>
            </div>

            {taskSource === 'casale' ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-ink-muted">Filtro attività Casale</span>
                  <div className="flex items-center gap-1 p-0.5 rounded-lg bg-canvas border border-line text-[11px]">
                    <button
                      type="button"
                      onClick={() => setTaskScope('mine')}
                      className={`px-2 py-0.5 rounded ${
                        taskScope === 'mine' ? 'bg-surface font-semibold text-ink' : 'text-ink-muted'
                      }`}
                    >
                      Mie
                    </button>
                    <button
                      type="button"
                      onClick={() => setTaskScope('all')}
                      className={`px-2 py-0.5 rounded ${
                        taskScope === 'all' ? 'bg-surface font-semibold text-ink' : 'text-ink-muted'
                      }`}
                    >
                      Tutte
                    </button>
                  </div>
                </div>

                <form onSubmit={handleQuickAddTask} className="flex gap-1.5">
                  <input
                    type="text"
                    value={quickTaskTitle}
                    onChange={(e) => setQuickTaskTitle(e.target.value)}
                    placeholder="Nuova attività rapida..."
                    className="flex-1 px-2.5 py-1.5 text-xs bg-canvas border border-line rounded-lg"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1.5 text-xs font-semibold text-brand-ink bg-brand rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </form>

                {visibleTasks.length === 0 ? (
                  <p className="text-xs text-ink-muted py-3 text-center">
                    Nessuna attività in sospeso.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {visibleTasks.slice(0, 6).map((t) => (
                      <div
                        key={t.id}
                        className="p-2.5 rounded-xl bg-canvas border border-line/70 flex items-start gap-2"
                      >
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await updateDoc(doc(db, 'tasks', t.id), {
                                status: 'fatto',
                                updatedAt: serverTimestamp(),
                              });
                              onNotify(`Attività "${t.title}" completata.`);
                            } catch (err) {
                              handleFirestoreError(err, OperationType.UPDATE, `tasks/${t.id}`);
                            }
                          }}
                          className="mt-0.5 text-ink-muted hover:text-accent shrink-0"
                        >
                          <Circle className="w-4 h-4" />
                        </button>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-ink truncate">{t.title}</div>
                          <div className="text-[11px] text-ink-muted truncate">
                            {getCircleShort(t.circle)}
                            {t.dueDate ? ` · entro ${t.dueDate}` : ''}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : !googleAccessToken ? (
              <div className="p-4 rounded-xl bg-canvas border border-line text-center space-y-2.5">
                <ListTodo className="w-7 h-7 text-[#1A73E8] mx-auto opacity-80" />
                <p className="text-xs text-ink-muted leading-relaxed">
                  Collega il tuo account Google per visualizzare, creare e completare i tuoi elenchi di <strong>Google Tasks</strong> direttamente qui.
                </p>
                <button
                  type="button"
                  onClick={onConnectGoogleTasks}
                  className="w-full py-2 px-3 rounded-xl bg-white border border-[#DADCE0] hover:bg-[#F8FAFC] text-[#1F1F1F] text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <svg viewBox="0 0 48 48" className="w-4 h-4 shrink-0" aria-hidden="true">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                  </svg>
                  Collega Google Tasks
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {/* List selector + Completed toggle + Refresh */}
                <div className="flex items-center gap-1.5">
                  <select
                    value={activeGTaskList?.id || ''}
                    onChange={(e) => onSelectGoogleTaskList(e.target.value)}
                    aria-label="Elenco Google Tasks"
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-canvas border border-line rounded-lg text-ink"
                  >
                    {googleTaskLists.length === 0 ? (
                      <option value="">Nessun elenco</option>
                    ) : (
                      googleTaskLists.map((list) => (
                        <option key={list.id} value={list.id}>
                          {list.title}
                        </option>
                      ))
                    )}
                  </select>
                  <button
                    type="button"
                    onClick={() => onToggleGoogleTasksCompleted(!googleTasksIncludeCompleted)}
                    className={`px-2 py-1.5 text-[11px] font-medium rounded-lg border transition-colors shrink-0 ${
                      googleTasksIncludeCompleted
                        ? 'bg-accent/12 text-accent border-accent/30'
                        : 'bg-canvas text-ink-muted border-line hover:text-ink'
                    }`}
                  >
                    {googleTasksIncludeCompleted ? 'Completate: ON' : 'Completate'}
                  </button>
                  <button
                    type="button"
                    onClick={onRefreshGoogleTasks}
                    disabled={googleTasksLoading}
                    title="Aggiorna Google Tasks"
                    aria-label="Aggiorna Google Tasks"
                    className="p-1.5 rounded-lg border border-line text-ink-muted hover:text-ink disabled:opacity-50 shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${googleTasksLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                {googleTasksError && (
                  <div className="p-2.5 rounded-xl bg-warn/10 border border-warn/30 text-[11px] text-ink space-y-1.5">
                    <p className="leading-snug">{googleTasksError}</p>
                    <button
                      type="button"
                      onClick={onConnectGoogleTasks}
                      className="font-semibold text-brand hover:underline"
                    >
                      Ricollega Google Tasks
                    </button>
                  </div>
                )}

                {/* Quick Create Google Task Form */}
                <form onSubmit={handleRequestCreateGoogleTask} className="space-y-1.5">
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      maxLength={200}
                      value={newGTaskTitle}
                      onChange={(e) => setNewGTaskTitle(e.target.value)}
                      placeholder="Nuovo task su Google Tasks..."
                      className="flex-1 px-2.5 py-1.5 text-xs bg-canvas border border-line rounded-lg text-ink"
                    />
                    <button
                      type="submit"
                      disabled={!newGTaskTitle.trim()}
                      title="Aggiungi a Google Tasks"
                      className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#1A73E8] rounded-lg hover:opacity-90 disabled:opacity-40"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {newGTaskTitle.trim().length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      <input
                        type="date"
                        value={newGTaskDue}
                        onChange={(e) => setNewGTaskDue(e.target.value)}
                        aria-label="Scadenza Google Task"
                        className="px-2 py-1 text-[11px] bg-canvas border border-line rounded-lg text-ink"
                      />
                      <input
                        type="text"
                        maxLength={240}
                        value={newGTaskNotes}
                        onChange={(e) => setNewGTaskNotes(e.target.value)}
                        placeholder="Note opzionali..."
                        className="px-2 py-1 text-[11px] bg-canvas border border-line rounded-lg text-ink"
                      />
                    </div>
                  )}
                </form>

                {/* Live Google Tasks List */}
                {googleTasksLoading && googleTasks.length === 0 ? (
                  <div className="space-y-2 py-1">
                    <div className="h-11 rounded-xl bg-canvas animate-pulse" />
                    <div className="h-11 rounded-xl bg-canvas animate-pulse" />
                  </div>
                ) : googleTasks.length === 0 ? (
                  <p className="text-xs text-ink-muted py-3 text-center">
                    Nessun task in questo elenco Google Tasks.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {googleTasks.map((gt) => {
                      const isDone = gt.status === 'completed';
                      const isEditing = editingGTaskId === gt.id;

                      if (isEditing) {
                        return (
                          <div
                            key={gt.id}
                            className="p-2.5 rounded-xl bg-canvas border border-brand/40 space-y-2"
                          >
                            <input
                              type="text"
                              maxLength={200}
                              value={editGTaskTitle}
                              onChange={(e) => setEditGTaskTitle(e.target.value)}
                              className="w-full px-2 py-1 text-xs bg-surface border border-line rounded-lg text-ink"
                            />
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                type="date"
                                value={editGTaskDue}
                                onChange={(e) => setEditGTaskDue(e.target.value)}
                                className="px-2 py-1 text-[11px] bg-surface border border-line rounded-lg text-ink"
                              />
                              <input
                                type="text"
                                maxLength={240}
                                value={editGTaskNotes}
                                onChange={(e) => setEditGTaskNotes(e.target.value)}
                                placeholder="Note..."
                                className="px-2 py-1 text-[11px] bg-surface border border-line rounded-lg text-ink"
                              />
                            </div>
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingGTaskId(null)}
                                className="px-2 py-1 text-[11px] text-ink-muted hover:text-ink"
                              >
                                Annulla
                              </button>
                              <button
                                type="button"
                                disabled={!editGTaskTitle.trim()}
                                onClick={() =>
                                  setPendingGTaskAction({
                                    type: 'update',
                                    task: gt,
                                    title: editGTaskTitle.trim(),
                                    dueDate: editGTaskDue,
                                    notes: editGTaskNotes.trim(),
                                  })
                                }
                                className="px-2.5 py-1 text-[11px] font-semibold text-white bg-[#1A73E8] rounded-md disabled:opacity-40"
                              >
                                Salva
                              </button>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={gt.id}
                          className="p-2.5 rounded-xl bg-canvas border border-line/70 flex items-start gap-2"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setPendingGTaskAction({
                                type: 'toggle',
                                task: gt,
                                nextStatus: isDone ? 'needsAction' : 'completed',
                              })
                            }
                            aria-label={
                              isDone ? `Riapri ${gt.title}` : `Completa ${gt.title}`
                            }
                            className={`mt-0.5 shrink-0 ${
                              isDone
                                ? 'text-[#059669]'
                                : 'text-ink-muted hover:text-[#1A73E8]'
                            }`}
                          >
                            {isDone ? (
                              <CheckCircle2 className="w-4 h-4" />
                            ) : (
                              <Circle className="w-4 h-4" />
                            )}
                          </button>
                          <div className="min-w-0 flex-1">
                            <div
                              className={`text-xs font-semibold truncate ${
                                isDone ? 'line-through text-ink-muted' : 'text-ink'
                              }`}
                            >
                              {gt.title}
                            </div>
                            {(gt.dueDate || gt.notes) && (
                              <div className="text-[11px] text-ink-muted line-clamp-1 mt-0.5">
                                {gt.dueDate ? `entro ${gt.dueDate}` : ''}
                                {gt.dueDate && gt.notes ? ' · ' : ''}
                                {gt.notes}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingGTaskId(gt.id);
                                setEditGTaskTitle(gt.title);
                                setEditGTaskDue(gt.dueDate || '');
                                setEditGTaskNotes(gt.notes || '');
                              }}
                              title="Modifica task"
                              aria-label={`Modifica ${gt.title}`}
                              className="p-1 text-ink-muted hover:text-ink rounded"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingGTaskAction({
                                  type: 'delete',
                                  task: gt,
                                })
                              }
                              title="Elimina task"
                              aria-label={`Elimina ${gt.title}`}
                              className="p-1 text-ink-muted hover:text-danger rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* WIDGET 4: I MIEI TURNI & COSE DA COMPRARE */}
        {(prefs.showShiftsWidget || prefs.showShoppingWidget) && (
          <div className="bg-surface border border-line rounded-2xl p-4 space-y-4">
            {prefs.showShiftsWidget && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl bg-[#4F46E5]/12 text-[#4338CA] flex items-center justify-center">
                    <Clock className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-ink">I Miei Turni</h2>
                    <p className="text-[11px] text-ink-muted">{myShifts.length} in programma</p>
                  </div>
                </div>
                {myShifts.length === 0 ? (
                  <p className="text-xs text-ink-muted">Nessun turno prenotato nei prossimi giorni.</p>
                ) : (
                  <div className="space-y-1.5">
                    {myShifts.slice(0, 4).map((s, idx) => (
                      <div key={idx} className="p-2.5 rounded-xl bg-canvas border border-line/70 text-xs">
                        <div className="font-semibold text-ink truncate">{s.role} · {s.eventTitle}</div>
                        <div className="text-[11px] font-mono text-ink-muted">
                          {s.date} · {s.startTime}–{s.endTime}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {prefs.showShoppingWidget && (
              <div className={`space-y-2.5 ${prefs.showShiftsWidget ? 'pt-3 border-t border-line' : ''}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-9 h-9 rounded-xl bg-[#0D9488]/12 text-[#0F766E] flex items-center justify-center">
                      <ShoppingCart className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-ink">Da Comprare</h2>
                      <p className="text-[11px] text-ink-muted">
                        {myShoppingItems.mine.length} tuoi · {myShoppingItems.allPendingCount} totali
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('economy')}
                    className="text-xs font-semibold text-accent hover:underline"
                  >
                    Apri
                  </button>
                </div>

                {myShoppingItems.mine.length === 0 ? (
                  <p className="text-xs text-ink-muted">
                    Nessun acquisto assegnato a te al momento.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {myShoppingItems.mine.slice(0, 4).map((item) => (
                      <div
                        key={item.id}
                        className="p-2.5 rounded-xl bg-canvas border border-line/70 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-medium text-ink truncate">{item.name}</span>
                        {item.estimatedCost > 0 && (
                          <span className="font-mono text-brand font-semibold shrink-0">
                            {formatEuro(item.estimatedCost)}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* WIDGET 5: APPUNTI PERSONALI PRIVATI */}
        {prefs.showNotesWidget && (
          <div className="bg-surface border border-line rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-[#7C3AED]/12 text-[#6D28D9] flex items-center justify-center">
                  <StickyNote className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-ink">Appunti Personali</h2>
                  <p className="text-[11px] text-ink-muted">Visibili solo a te</p>
                </div>
              </div>
              <button
                type="button"
                disabled={savingNotes || isGuest}
                onClick={handleSaveNotesOnly}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90 disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                {savingNotes ? '...' : 'Salva'}
              </button>
            </div>
            <textarea
              rows={8}
              maxLength={4000}
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              placeholder="Scrivi qui i tuoi promemoria privati, bozze di risposte o numeri utili..."
              className="w-full p-3 text-xs bg-canvas border border-line rounded-xl text-ink leading-relaxed"
            />
          </div>
        )}
      </div>

      {/* MANDATORY Explicit Confirmation Dialog before sending any Gmail message */}
      {confirmSendOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Conferma invio email"
        >
          <div className="w-full max-w-md bg-surface border border-line rounded-2xl p-5 space-y-4 shadow-xl">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-brand/12 text-brand flex items-center justify-center shrink-0">
                <Send className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-ink">Conferma invio email</h3>
                <p className="text-xs text-ink-muted">
                  Stai per inviare questa email tramite Gmail (Reply-To: {mailboxAddress}).
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-canvas border border-line text-xs space-y-1.5">
              <div>
                <span className="text-ink-muted">A:</span>{' '}
                <strong className="text-ink font-mono">{composeTo}</strong>
              </div>
              <div>
                <span className="text-ink-muted">Oggetto:</span>{' '}
                <strong className="text-ink">{composeSubject || 'Messaggio da LSA 100celle'}</strong>
              </div>
              <div className="pt-1.5 border-t border-line/60 text-ink whitespace-pre-wrap max-h-36 overflow-y-auto">
                {composeBody}
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={sendingMail}
                onClick={() => setConfirmSendOpen(false)}
                className="px-3.5 py-2 text-xs font-medium text-ink-muted border border-line rounded-lg hover:text-ink"
              >
                Annulla
              </button>
              <button
                type="button"
                disabled={sendingMail}
                onClick={handleConfirmSendMail}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                {sendingMail ? 'Invio in corso...' : 'Conferma e invia'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MANDATORY Explicit Confirmation Dialog before any mutating Google Tasks operation */}
      {pendingGTaskAction && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Conferma modifica Google Tasks"
        >
          <div className="w-full max-w-md bg-surface border border-line rounded-2xl p-5 space-y-4 shadow-xl">
            <div className="flex items-center gap-2.5">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  pendingGTaskAction.type === 'delete'
                    ? 'bg-danger/12 text-danger'
                    : 'bg-[#4285F4]/12 text-[#1A73E8]'
                }`}
              >
                {pendingGTaskAction.type === 'delete' ? (
                  <Trash2 className="w-5 h-5" />
                ) : (
                  <ListTodo className="w-5 h-5" />
                )}
              </div>
              <div>
                <h3 className="text-base font-bold text-ink">
                  {pendingGTaskAction.type === 'create'
                    ? 'Conferma creazione su Google Tasks'
                    : pendingGTaskAction.type === 'toggle'
                    ? pendingGTaskAction.nextStatus === 'completed'
                      ? 'Conferma completamento Google Task'
                      : 'Conferma riapertura Google Task'
                    : pendingGTaskAction.type === 'update'
                    ? 'Conferma modifica Google Task'
                    : 'Conferma eliminazione da Google Tasks'}
                </h3>
                <p className="text-xs text-ink-muted">
                  Questa operazione aggiornerà direttamente il tuo account Google Tasks.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-canvas border border-line text-xs space-y-1">
              <div>
                <span className="text-ink-muted">Attività:</span>{' '}
                <strong className="text-ink">
                  {pendingGTaskAction.type === 'create' || pendingGTaskAction.type === 'update'
                    ? pendingGTaskAction.title
                    : pendingGTaskAction.task.title}
                </strong>
              </div>
              {pendingGTaskAction.type === 'create' && (
                <div>
                  <span className="text-ink-muted">Elenco:</span>{' '}
                  <span className="text-ink">{pendingGTaskAction.taskListTitle}</span>
                </div>
              )}
              {(pendingGTaskAction.type === 'create' || pendingGTaskAction.type === 'update') &&
                pendingGTaskAction.dueDate && (
                  <div>
                    <span className="text-ink-muted">Scadenza:</span>{' '}
                    <span className="font-mono text-ink">{pendingGTaskAction.dueDate}</span>
                  </div>
                )}
              {pendingGTaskAction.type === 'delete' && (
                <p className="text-danger font-medium pt-1">
                  L’eliminazione da Google Tasks non può essere annullata.
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={executingGTaskAction}
                onClick={() => setPendingGTaskAction(null)}
                className="px-3.5 py-2 text-xs font-medium text-ink-muted border border-line rounded-lg hover:text-ink"
              >
                Annulla
              </button>
              <button
                type="button"
                disabled={executingGTaskAction}
                onClick={handleConfirmGoogleTaskAction}
                className={`px-4 py-2 text-xs font-semibold text-white rounded-lg hover:opacity-90 disabled:opacity-50 ${
                  pendingGTaskAction.type === 'delete' ? 'bg-danger' : 'bg-[#1A73E8]'
                }`}
              >
                {executingGTaskAction
                  ? 'Applico...'
                  : pendingGTaskAction.type === 'delete'
                  ? 'Conferma elimina'
                  : 'Conferma'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
