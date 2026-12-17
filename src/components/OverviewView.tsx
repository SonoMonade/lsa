import React, { useMemo } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Calendar,
  CheckCircle2,
  Circle,
  Cloud,
  Database,
  ExternalLink,
  Mail,
  Package,
  RefreshCw,
  Shield,
  Tablet,
  UserRound,
  Users,
  Wallet,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  ApsMember,
  ApsPrivateMessage,
  Assembly,
  CasaleEvent,
  CashEntry,
  InventoryItem,
  NavSection,
  TaskItem,
  WikiPage,
  WorkspaceSettings,
} from '../types';
import { getCircleShort, getNavLabel, getSpaceName } from '../types';
import {
  SHARED_GOOGLE_CALENDAR_SHORT_URL,
  type GoogleCalendarEvent,
} from '../utils/googleCalendar';
import { CASALE_MAILBOX_EMAIL, type GmailMessageSummary } from '../utils/gmailApi';
import type { GoogleTaskItem } from '../utils/googleTasksApi';

interface Props {
  userUid: string;
  userName: string;
  isAdmin: boolean;
  isGuest: boolean;
  settings: WorkspaceSettings;
  events: CasaleEvent[];
  googleEvents: GoogleCalendarEvent[];
  googleCalConnected: boolean;
  googleCalLoading: boolean;
  googleCalError: string | null;
  gmailMessages?: GmailMessageSummary[];
  gmailConnected?: boolean;
  gmailConnectedEmail?: string;
  gmailLoading?: boolean;
  googleTasks?: GoogleTaskItem[];
  googleTasksConnected?: boolean;
  googleTasksLoading?: boolean;
  googleTasksError?: string | null;
  inventory: InventoryItem[];
  tasks: TaskItem[];
  cashEntries: CashEntry[];
  shoppingPendingCount?: number;
  assemblies: Assembly[];
  wikiPages: WikiPage[];
  apsPrivateMessages: ApsPrivateMessage[];
  apsMembers: ApsMember[];
  pendingAccessCount?: number;
  onNavigate: (section: NavSection) => void;
  onConnectGoogleCalendar: () => void;
  onRefreshGoogleCalendar: () => void;
  onConnectGmail?: (loginHint?: string) => void;
  onRefreshGmail?: () => void;
  onConnectGoogleTasks?: () => void;
  onRefreshGoogleTasks?: () => void;
  onOpenCloudSave: () => void;
  onOpenKiosk: () => void;
  onNotify: (msg: string) => void;
}

interface UnifiedUpcomingEvent {
  id: string;
  title: string;
  date: string;
  timeLabel: string;
  meta: string;
  source: 'casale' | 'google';
}

export const OverviewView: React.FC<Props> = ({
  isAdmin,
  events,
  googleEvents,
  googleCalConnected,
  googleCalLoading,
  googleCalError,
  gmailMessages = [],
  gmailConnected = false,
  gmailConnectedEmail = '',
  gmailLoading = false,
  googleTasks = [],
  googleTasksConnected = false,
  googleTasksLoading = false,
  googleTasksError = null,
  inventory,
  tasks,
  cashEntries,
  shoppingPendingCount = 0,
  assemblies,
  wikiPages,
  apsPrivateMessages,
  apsMembers,
  pendingAccessCount = 0,
  onNavigate,
  onConnectGoogleCalendar,
  onRefreshGoogleCalendar,
  onConnectGmail,
  onRefreshGmail,
  onConnectGoogleTasks,
  onRefreshGoogleTasks,
  onOpenCloudSave,
  onOpenKiosk,
  onNotify,
}) => {
  const todayIso = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, []);

  // 1. Prossimi eventi in calendario (Casale + Google Calendar condiviso, ordinati per data e ora)
  const upcomingEvents = useMemo<UnifiedUpcomingEvent[]>(() => {
    const casaleUpcoming: UnifiedUpcomingEvent[] = events
      .filter((e) => (e.date || '') >= todayIso)
      .map((e) => ({
        id: `casale:${e.id}`,
        title: e.title,
        date: e.date,
        timeLabel: e.startTime || '',
        meta: getSpaceName(e.spaceId),
        source: 'casale',
      }));

    const googleUpcoming: UnifiedUpcomingEvent[] = googleEvents
      .filter((g) => (g.date || '') >= todayIso)
      .map((g) => ({
        id: `gcal:${g.id}`,
        title: g.summary,
        date: g.date,
        timeLabel: g.isAllDay ? 'Tutto il giorno' : g.startTime,
        meta: g.location || 'Google Calendar',
        source: 'google',
      }));

    return [...casaleUpcoming, ...googleUpcoming]
      .sort((a, b) => `${a.date} ${a.timeLabel}`.localeCompare(`${b.date} ${b.timeLabel}`))
      .slice(0, 4);
  }, [events, googleEvents, todayIso]);

  // 2. Mail e messaggi a cui rispondere (messaggi privati non letti + domande soci in attesa)
  const pendingReplies = useMemo(() => {
    const unreadMsgs = apsPrivateMessages
      .filter((m) =>
        isAdmin
          ? m.senderRole === 'socio' && !m.readByAdmin
          : m.senderRole === 'direttivo' && !m.readByMember
      )
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));

    const pendingApps = isAdmin ? apsMembers.filter((m) => m.status === 'in_attesa') : [];

    const gmailUnread = gmailMessages.filter((g) => g.isUnread);
    const gmailPreview = (gmailUnread.length > 0 ? gmailUnread : gmailMessages).slice(0, 3);

    return {
      gmailPreview,
      gmailUnreadCount: gmailUnread.length,
      unreadMsgs: unreadMsgs.slice(0, 2),
      pendingApps: pendingApps.slice(0, 2),
      total: gmailUnread.length + unreadMsgs.length + pendingApps.length,
    };
  }, [apsPrivateMessages, apsMembers, isAdmin, gmailMessages]);

  // 3. Attività da svolgere (compiti aperti del Casale + Google Tasks)
  const openTasks = useMemo(
    () =>
      [...tasks]
        .filter((t) => t.status !== 'fatto')
        .sort((a, b) => (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99'))
        .slice(0, 3),
    [tasks]
  );

  const openGoogleTasks = useMemo(
    () =>
      googleTasks
        .filter((g) => g.status === 'needsAction')
        .sort((a, b) => (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99'))
        .slice(0, 3),
    [googleTasks]
  );

  const handleCompleteTask = async (task: TaskItem) => {
    try {
      await updateDoc(doc(db, 'tasks', task.id), {
        status: 'fatto',
        updatedAt: serverTimestamp(),
      });
      onNotify(`Attività "${task.title}" completata.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
    }
  };

  // Large, instantly recognizable color-coded icon tiles for rapid recognition on smartphone & desktop
  const quickModules: {
    id: string;
    label: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    tileBg: string;
    tileInk: string;
    count?: number;
    onClick: () => void;
  }[] = [
    {
      id: 'personal',
      label: getNavLabel('personal'),
      subtitle: 'Mail info@lsacentocelle.it, agenda e note',
      icon: UserRound,
      tileBg: 'bg-brand/14 group-hover:bg-brand',
      tileInk: 'text-brand group-hover:text-brand-ink',
      count: pendingReplies.gmailUnreadCount > 0 ? pendingReplies.gmailUnreadCount : undefined,
      onClick: () => onNavigate('personal'),
    },
    {
      id: 'spaces',
      label: getNavLabel('spaces'),
      subtitle: 'Google Calendar, sale e turni',
      icon: Calendar,
      tileBg: 'bg-[#E11D48]/12 group-hover:bg-[#E11D48]',
      tileInk: 'text-[#BE123C] group-hover:text-white',
      count: events.length + googleEvents.length,
      onClick: () => onNavigate('spaces'),
    },
    {
      id: 'governance',
      label: getNavLabel('governance'),
      subtitle: 'Assemblee, verbali e compiti',
      icon: Users,
      tileBg: 'bg-[#4F46E5]/12 group-hover:bg-[#4F46E5]',
      tileInk: 'text-[#4338CA] group-hover:text-white',
      count: assemblies.length,
      onClick: () => onNavigate('governance'),
    },
    {
      id: 'aps',
      label: getNavLabel('aps'),
      subtitle: 'Soci, tessere, mail e ETS',
      icon: BadgeCheck,
      tileBg: 'bg-[#059669]/12 group-hover:bg-[#059669]',
      tileInk: 'text-[#047857] group-hover:text-white',
      count: apsMembers.length,
      onClick: () => onNavigate('aps'),
    },
    {
      id: 'inventory',
      label: getNavLabel('inventory'),
      subtitle: 'Scorte QR, bar e prestiti',
      icon: Package,
      tileBg: 'bg-[#D97706]/14 group-hover:bg-[#D97706]',
      tileInk: 'text-[#B45309] group-hover:text-white',
      count: inventory.length,
      onClick: () => onNavigate('inventory'),
    },
    {
      id: 'economy',
      label: getNavLabel('economy'),
      subtitle:
        shoppingPendingCount > 0
          ? `${shoppingPendingCount} cose da comprare · Casse & Rimborsi`
          : 'Casse, rimborsi, da comprare e GAS',
      icon: Wallet,
      tileBg: 'bg-[#0D9488]/12 group-hover:bg-[#0D9488]',
      tileInk: 'text-[#0F766E] group-hover:text-white',
      count: cashEntries.length + shoppingPendingCount,
      onClick: () => onNavigate('economy'),
    },
    {
      id: 'wiki',
      label: getNavLabel('wiki'),
      subtitle: 'Manuale, archivio e Google Drive',
      icon: BookOpen,
      tileBg: 'bg-[#7C3AED]/12 group-hover:bg-[#7C3AED]',
      tileInk: 'text-[#6D28D9] group-hover:text-white',
      count: wikiPages.length,
      onClick: () => onNavigate('wiki'),
    },
    {
      id: 'sovereignty',
      label: getNavLabel('sovereignty'),
      subtitle: 'Backup JSON e registro log',
      icon: Database,
      tileBg: 'bg-[#475569]/12 group-hover:bg-[#475569]',
      tileInk: 'text-[#334155] group-hover:text-white',
      onClick: () => onNavigate('sovereignty'),
    },
    {
      id: 'cloud',
      label: 'Salva Online',
      subtitle: 'Salvataggio Cloud sicuro',
      icon: Cloud,
      tileBg: 'bg-[#0284C7]/12 group-hover:bg-[#0284C7]',
      tileInk: 'text-[#0369A1] group-hover:text-white',
      onClick: onOpenCloudSave,
    },
    {
      id: 'kiosk',
      label: 'Chiosco Serata',
      subtitle: 'Modalità rapida bar/eventi',
      icon: Tablet,
      tileBg: 'bg-[#DB2777]/12 group-hover:bg-[#DB2777]',
      tileInk: 'text-[#BE185D] group-hover:text-white',
      onClick: onOpenKiosk,
    },
    ...(isAdmin
      ? [
          {
            id: 'admin',
            label: getNavLabel('admin'),
            subtitle:
              pendingAccessCount > 0
                ? `${pendingAccessCount} richieste accesso in attesa`
                : 'Colori, nomi, utenti e reset',
            icon: Shield,
            tileBg: 'bg-[#1E293B]/12 group-hover:bg-[#1E293B]',
            tileInk: 'text-[#0F172A] group-hover:text-white',
            count: pendingAccessCount > 0 ? pendingAccessCount : undefined,
            onClick: () => onNavigate('admin'),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6 sm:space-y-7">
      {/* TOP PRIORITY STRIP: Prossimi Eventi (con Google Calendar), Mail a cui rispondere, Attività da svolgere */}
      <section aria-label="Priorità operative" className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
        {/* 1. Prossimi eventi in calendario (Casale + Google Calendar) */}
        <div className="bg-surface border border-line rounded-2xl p-4 flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#E11D48]/12 text-[#BE123C] flex items-center justify-center shrink-0">
                  <Calendar className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-ink truncate">
                    Prossimi eventi
                  </h2>
                  <div className="text-[11px] text-ink-muted truncate">
                    {googleCalConnected ? 'Google Calendar attivo' : 'Calendario Casale & Google'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {googleCalConnected && (
                  <button
                    type="button"
                    onClick={onRefreshGoogleCalendar}
                    disabled={googleCalLoading}
                    title="Aggiorna Google Calendar"
                    aria-label="Aggiorna Google Calendar"
                    className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-canvas disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${googleCalLoading ? 'animate-spin' : ''}`} />
                  </button>
                )}
                <span className="text-xs font-mono font-semibold text-ink-muted tabular-nums">
                  {upcomingEvents.length}
                </span>
              </div>
            </div>

            {googleCalLoading && upcomingEvents.length === 0 ? (
              <div className="space-y-2 py-1">
                <div className="h-11 rounded-xl bg-canvas animate-pulse" />
                <div className="h-11 rounded-xl bg-canvas animate-pulse" />
              </div>
            ) : upcomingEvents.length === 0 ? (
              <div className="space-y-2 py-1">
                <p className="text-xs text-ink-muted">
                  {googleCalConnected
                    ? 'Nessun evento in programma nei prossimi giorni.'
                    : 'Collega Google Calendar per vedere qui gli eventi condivisi.'}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {upcomingEvents.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onNavigate('spaces')}
                    className="w-full text-left p-2.5 rounded-xl bg-canvas hover:border-brand border border-line/70 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink truncate">{ev.title}</span>
                      {ev.source === 'google' && (
                        <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#4285F4]/12 text-[#1A73E8]">
                          Google
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-ink-muted font-mono tabular-nums mt-0.5 truncate">
                      {ev.date} · {ev.timeLabel} · {ev.meta}
                    </div>
                  </button>
                ))}
              </div>
            )}

            {googleCalError && (
              <div className="p-2.5 rounded-xl bg-warn/10 border border-warn/30 text-[11px] text-ink space-y-1.5">
                <p className="leading-snug">{googleCalError}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onConnectGoogleCalendar}
                    className="font-semibold text-brand hover:underline"
                  >
                    Ricollega Google
                  </button>
                  <a
                    href={SHARED_GOOGLE_CALENDAR_SHORT_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-accent hover:underline"
                  >
                    Apri link calendario
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            )}

            {!googleCalConnected && !googleCalError && (
              <button
                type="button"
                onClick={onConnectGoogleCalendar}
                className="w-full py-2 px-3 rounded-xl bg-white border border-[#DADCE0] hover:bg-[#F8FAFC] text-[#1F1F1F] text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <svg viewBox="0 0 48 48" className="w-4 h-4 shrink-0" aria-hidden="true">
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                </svg>
                Collega Google Calendar
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('spaces')}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-canvas hover:bg-brand/8 text-xs font-semibold text-brand transition-colors"
          >
            <span>Apri calendario completo</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 2. Mail info@lsacentocelle.it e messaggi a cui rispondere */}
        <div className="bg-surface border border-line rounded-2xl p-4 flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#0284C7]/12 text-[#0369A1] flex items-center justify-center shrink-0">
                  <Mail className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-ink truncate">
                    Mail a cui rispondere
                  </h2>
                  <div className="text-[11px] text-ink-muted truncate">
                    {gmailConnected
                      ? gmailConnectedEmail || CASALE_MAILBOX_EMAIL
                      : `${CASALE_MAILBOX_EMAIL} & soci`}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {gmailConnected && onRefreshGmail && (
                  <button
                    type="button"
                    onClick={onRefreshGmail}
                    disabled={gmailLoading}
                    title="Aggiorna Gmail"
                    aria-label="Aggiorna Gmail"
                    className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-canvas disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${gmailLoading ? 'animate-spin' : ''}`} />
                  </button>
                )}
                <span
                  className={`text-xs font-mono font-semibold tabular-nums ${
                    pendingReplies.total > 0 ? 'text-brand' : 'text-ink-muted'
                  }`}
                >
                  {pendingReplies.total}
                </span>
              </div>
            </div>

            {gmailLoading && pendingReplies.gmailPreview.length === 0 && pendingReplies.total === 0 ? (
              <div className="space-y-2 py-1">
                <div className="h-11 rounded-xl bg-canvas animate-pulse" />
                <div className="h-11 rounded-xl bg-canvas animate-pulse" />
              </div>
            ) : pendingReplies.gmailPreview.length === 0 && pendingReplies.total === 0 ? (
              <p className="text-xs text-ink-muted py-1">
                {gmailConnected
                  ? `Nessuna mail da leggere su ${CASALE_MAILBOX_EMAIL}.`
                  : `Collega ${CASALE_MAILBOX_EMAIL} per leggere e rispondere qui alle email del Casale.`}
              </p>
            ) : (
              <div className="space-y-2">
                {pendingReplies.gmailPreview.map((gm) => (
                  <button
                    key={gm.id}
                    type="button"
                    onClick={() => onNavigate('personal')}
                    className="w-full text-left p-2.5 rounded-xl bg-canvas hover:border-brand border border-line/70 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink truncate">
                        {gm.subject}
                      </span>
                      {gm.isUnread && (
                        <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-brand/12 text-brand">
                          Nuova
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-ink-muted line-clamp-1 mt-0.5">
                      {gm.from} · {gm.snippet}
                    </div>
                  </button>
                ))}
                {pendingReplies.unreadMsgs.map((msg) => (
                  <button
                    key={msg.id}
                    type="button"
                    onClick={() => onNavigate('aps')}
                    className="w-full text-left p-2.5 rounded-xl bg-canvas hover:border-accent border border-line/70 transition-colors"
                  >
                    <div className="text-xs font-semibold text-ink truncate">
                      {msg.senderName}
                    </div>
                    <div className="text-[11px] text-ink-muted line-clamp-1 mt-0.5">
                      {msg.text}
                    </div>
                  </button>
                ))}
                {pendingReplies.pendingApps.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onNavigate('aps')}
                    className="w-full text-left p-2.5 rounded-xl bg-canvas hover:border-brand border border-brand/25 transition-colors"
                  >
                    <div className="text-xs font-semibold text-brand truncate">
                      Domanda iscrizione: {m.fullName}
                    </div>
                    <div className="text-[11px] text-ink-muted truncate mt-0.5">
                      {m.email || 'In attesa di risposta / approvazione'}
                    </div>
                  </button>
                ))}
              </div>
            )}

            {!gmailConnected && onConnectGmail && (
              <button
                type="button"
                onClick={() => onConnectGmail(CASALE_MAILBOX_EMAIL)}
                className="w-full py-2 px-3 rounded-xl bg-white border border-[#DADCE0] hover:bg-[#F8FAFC] text-[#1F1F1F] text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <Mail className="w-3.5 h-3.5 text-[#0369A1] shrink-0" />
                Collega {CASALE_MAILBOX_EMAIL}
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('personal')}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-canvas hover:bg-accent/10 text-xs font-semibold text-accent transition-colors"
          >
            <span>Apri mail & La Mia Pagina</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 3. Attività da svolgere (Casale + Google Tasks) */}
        <div className="bg-surface border border-line rounded-2xl p-4 flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#D97706]/14 text-[#B45309] flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-ink truncate">
                    Attività da svolgere
                  </h2>
                  <div className="text-[11px] text-ink-muted truncate">
                    {googleTasksConnected ? 'Casale & Google Tasks' : 'Compiti Casale & Google Tasks'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {googleTasksConnected && onRefreshGoogleTasks && (
                  <button
                    type="button"
                    onClick={onRefreshGoogleTasks}
                    disabled={googleTasksLoading}
                    title="Aggiorna Google Tasks"
                    aria-label="Aggiorna Google Tasks"
                    className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-canvas disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${googleTasksLoading ? 'animate-spin' : ''}`}
                    />
                  </button>
                )}
                <span className="text-xs font-mono font-semibold text-ink-muted tabular-nums">
                  {openTasks.length + openGoogleTasks.length}
                </span>
              </div>
            </div>

            {googleTasksLoading && openTasks.length === 0 && openGoogleTasks.length === 0 ? (
              <div className="space-y-2 py-1">
                <div className="h-11 rounded-xl bg-canvas animate-pulse" />
                <div className="h-11 rounded-xl bg-canvas animate-pulse" />
              </div>
            ) : openTasks.length === 0 && openGoogleTasks.length === 0 ? (
              <p className="text-xs text-ink-muted py-1">
                {googleTasksConnected
                  ? 'Nessuna attività da svolgere al momento.'
                  : 'Nessun compito aperto. Collega Google Tasks per vedere qui anche i tuoi elenchi Google.'}
              </p>
            ) : (
              <div className="space-y-2">
                {openGoogleTasks.map((gt) => (
                  <button
                    key={`gtask:${gt.id}`}
                    type="button"
                    onClick={() => onNavigate('personal')}
                    className="w-full text-left p-2.5 rounded-xl bg-canvas hover:border-[#1A73E8] border border-line/70 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink truncate">{gt.title}</span>
                      <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#4285F4]/12 text-[#1A73E8]">
                        Tasks
                      </span>
                    </div>
                    <div className="text-[11px] text-ink-muted truncate mt-0.5">
                      {gt.taskListTitle || 'Google Tasks'}
                      {gt.dueDate ? ` · entro ${gt.dueDate}` : ''}
                    </div>
                  </button>
                ))}
                {openTasks.map((t) => (
                  <div
                    key={t.id}
                    className="p-2.5 rounded-xl bg-canvas border border-line/70 flex items-start gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => handleCompleteTask(t)}
                      aria-label={`Segna completata: ${t.title}`}
                      className="mt-0.5 text-ink-muted hover:text-accent shrink-0"
                    >
                      <Circle className="w-4 h-4" />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-ink truncate">{t.title}</div>
                      <div className="text-[11px] text-ink-muted truncate mt-0.5">
                        {getCircleShort(t.circle)}
                        {t.assigneeName ? ` · ${t.assigneeName}` : ''}
                        {t.dueDate ? ` · entro ${t.dueDate}` : ''}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {googleTasksError && (
              <div className="p-2.5 rounded-xl bg-warn/10 border border-warn/30 text-[11px] text-ink space-y-1">
                <p className="leading-snug">{googleTasksError}</p>
                {onConnectGoogleTasks && (
                  <button
                    type="button"
                    onClick={onConnectGoogleTasks}
                    className="font-semibold text-brand hover:underline"
                  >
                    Ricollega Google Tasks
                  </button>
                )}
              </div>
            )}

            {!googleTasksConnected && !googleTasksError && onConnectGoogleTasks && (
              <button
                type="button"
                onClick={onConnectGoogleTasks}
                className="w-full py-2 px-3 rounded-xl bg-white border border-[#DADCE0] hover:bg-[#F8FAFC] text-[#1F1F1F] text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-[#1A73E8] shrink-0" />
                Collega Google Tasks
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('personal')}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-canvas hover:bg-warn/10 text-xs font-semibold text-ink transition-colors"
          >
            <span>Gestisci attività & Google Tasks</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>

      {/* LARGE, INSTANT-RECOGNITION FUNCTION LAUNCHPAD */}
      <section aria-label="Funzioni principali" className="space-y-3">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
            Accesso Rapido Funzioni
          </h2>
          <span className="text-[11px] text-ink-muted">
            Tocca un’icona per aprire subito
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
          {quickModules.map(({ id, label, subtitle, icon: Icon, tileBg, tileInk, count, onClick }) => (
            <button
              key={id}
              type="button"
              onClick={onClick}
              className="group relative text-center bg-surface border border-line hover:border-brand hover:shadow-sm rounded-2xl p-4 sm:p-5 flex flex-col items-center justify-center gap-3.5 transition-all active:scale-[0.98] min-h-[156px] sm:min-h-[172px]"
            >
              {typeof count === 'number' && count > 0 && (
                <span className="absolute top-3 right-3 px-2 py-0.5 rounded-full bg-canvas border border-line text-[11px] font-mono font-bold text-ink tabular-nums">
                  {count}
                </span>
              )}

              <div
                className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl flex items-center justify-center shrink-0 transition-all duration-150 group-hover:scale-105 ${tileBg} ${tileInk}`}
              >
                <Icon className="w-9 h-9 sm:w-10 sm:h-10 stroke-[1.9]" />
              </div>

              <div className="space-y-0.5 w-full">
                <div className="text-sm sm:text-[15px] font-bold text-ink leading-tight group-hover:text-brand transition-colors line-clamp-2">
                  {label}
                </div>
                <div className="text-[11px] sm:text-xs text-ink-muted leading-snug line-clamp-1">
                  {subtitle}
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
