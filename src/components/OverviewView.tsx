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
  Mail,
  Package,
  Shield,
  Tablet,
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

interface Props {
  userUid: string;
  userName: string;
  isAdmin: boolean;
  isGuest: boolean;
  settings: WorkspaceSettings;
  events: CasaleEvent[];
  inventory: InventoryItem[];
  tasks: TaskItem[];
  cashEntries: CashEntry[];
  assemblies: Assembly[];
  wikiPages: WikiPage[];
  apsPrivateMessages: ApsPrivateMessage[];
  apsMembers: ApsMember[];
  onNavigate: (section: NavSection) => void;
  onOpenCloudSave: () => void;
  onOpenKiosk: () => void;
  onNotify: (msg: string) => void;
}

export const OverviewView: React.FC<Props> = ({
  isAdmin,
  events,
  inventory,
  tasks,
  cashEntries,
  assemblies,
  wikiPages,
  apsPrivateMessages,
  apsMembers,
  onNavigate,
  onOpenCloudSave,
  onOpenKiosk,
  onNotify,
}) => {
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  // 1. Prossimi eventi in calendario (da oggi in poi)
  const upcomingEvents = useMemo(
    () =>
      [...events]
        .filter((e) => (e.date || '') >= todayIso)
        .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`))
        .slice(0, 4),
    [events, todayIso]
  );

  // 2. Mail e messaggi a cui rispondere (messaggi privati non letti + domande soci in attesa)
  const pendingReplies = useMemo(() => {
    const unreadMsgs = apsPrivateMessages
      .filter((m) => (isAdmin ? m.senderRole === 'socio' && !m.readByAdmin : m.senderRole === 'direttivo' && !m.readByMember))
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));

    const pendingApps = isAdmin
      ? apsMembers.filter((m) => m.status === 'in_attesa')
      : [];

    return {
      unreadMsgs: unreadMsgs.slice(0, 3),
      pendingApps: pendingApps.slice(0, 2),
      total: unreadMsgs.length + pendingApps.length,
    };
  }, [apsPrivateMessages, apsMembers, isAdmin]);

  // 3. Attività da svolgere (compiti aperti)
  const openTasks = useMemo(
    () =>
      [...tasks]
        .filter((t) => t.status !== 'fatto')
        .sort((a, b) => (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99'))
        .slice(0, 4),
    [tasks]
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

  const quickModules: {
    id: string;
    label: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
    accent?: boolean;
    onClick: () => void;
  }[] = [
    {
      id: 'spaces',
      label: getNavLabel('spaces'),
      subtitle: 'Calendario, sale e turni',
      icon: Calendar,
      count: events.length,
      onClick: () => onNavigate('spaces'),
    },
    {
      id: 'governance',
      label: getNavLabel('governance'),
      subtitle: 'OdG, verbali, compiti e sondaggi',
      icon: Users,
      count: assemblies.length,
      onClick: () => onNavigate('governance'),
    },
    {
      id: 'aps',
      label: getNavLabel('aps'),
      subtitle: 'Libro soci, mail, ricevute, ETS',
      icon: BadgeCheck,
      count: apsMembers.length,
      onClick: () => onNavigate('aps'),
    },
    {
      id: 'inventory',
      label: getNavLabel('inventory'),
      subtitle: 'Scorte bar QR, scadenze, prestiti',
      icon: Package,
      count: inventory.length,
      onClick: () => onNavigate('inventory'),
    },
    {
      id: 'economy',
      label: getNavLabel('economy'),
      subtitle: 'Prima nota, rimborsi, GAS e corsi',
      icon: Wallet,
      count: cashEntries.length,
      onClick: () => onNavigate('economy'),
    },
    {
      id: 'wiki',
      label: getNavLabel('wiki'),
      subtitle: 'Manuale del Casale e file',
      icon: BookOpen,
      count: wikiPages.length,
      onClick: () => onNavigate('wiki'),
    },
    {
      id: 'sovereignty',
      label: getNavLabel('sovereignty'),
      subtitle: 'Esportazioni JSON e registro',
      icon: Database,
      onClick: () => onNavigate('sovereignty'),
    },
    {
      id: 'cloud',
      label: 'Salvataggio Online',
      subtitle: 'Cloud Firebase e snapshot',
      icon: Cloud,
      accent: true,
      onClick: onOpenCloudSave,
    },
    {
      id: 'kiosk',
      label: 'Modalità Chiosco',
      subtitle: 'Schermata rapida serata bar',
      icon: Tablet,
      onClick: onOpenKiosk,
    },
    ...(isAdmin
      ? [
          {
            id: 'admin',
            label: getNavLabel('admin'),
            subtitle: 'Colori, nomi, utenti e reset',
            icon: Shield,
            accent: true,
            onClick: () => onNavigate('admin'),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      {/* TOP PRIORITY STRIP: Prossimi Eventi, Mail a cui rispondere, Attività da svolgere */}
      <section aria-label="Priorità operative" className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
        {/* 1. Prossimi eventi in calendario */}
        <div className="bg-surface border border-line rounded-2xl p-4 flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-brand/10 text-brand flex items-center justify-center shrink-0">
                  <Calendar className="w-4 h-4" />
                </div>
                <h2 className="text-sm font-semibold text-ink truncate">
                  Prossimi eventi
                </h2>
              </div>
              <span className="text-xs font-mono font-semibold text-ink-muted tabular-nums">
                {upcomingEvents.length}
              </span>
            </div>

            {upcomingEvents.length === 0 ? (
              <p className="text-xs text-ink-muted py-2">
                Nessun evento in calendario.
              </p>
            ) : (
              <div className="space-y-2">
                {upcomingEvents.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onNavigate('spaces')}
                    className="w-full text-left p-2.5 rounded-xl bg-canvas hover:border-brand border border-line/70 transition-colors"
                  >
                    <div className="text-xs font-semibold text-ink truncate">{ev.title}</div>
                    <div className="text-[11px] text-ink-muted font-mono tabular-nums mt-0.5 truncate">
                      {ev.date} · {ev.startTime} · {getSpaceName(ev.spaceId)}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('spaces')}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-canvas hover:bg-brand/8 text-xs font-semibold text-brand transition-colors"
          >
            <span>Apri calendario</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 2. Mail e messaggi a cui rispondere */}
        <div className="bg-surface border border-line rounded-2xl p-4 flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-accent/12 text-accent flex items-center justify-center shrink-0">
                  <Mail className="w-4 h-4" />
                </div>
                <h2 className="text-sm font-semibold text-ink truncate">
                  Mail a cui rispondere
                </h2>
              </div>
              <span
                className={`text-xs font-mono font-semibold tabular-nums ${
                  pendingReplies.total > 0 ? 'text-brand' : 'text-ink-muted'
                }`}
              >
                {pendingReplies.total}
              </span>
            </div>

            {pendingReplies.total === 0 ? (
              <p className="text-xs text-ink-muted py-2">
                Nessuna mail o richiesta in attesa di risposta.
              </p>
            ) : (
              <div className="space-y-2">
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
          </div>

          <button
            type="button"
            onClick={() => onNavigate('aps')}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-canvas hover:bg-accent/10 text-xs font-semibold text-accent transition-colors"
          >
            <span>Apri mail e messaggi</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 3. Attività da svolgere */}
        <div className="bg-surface border border-line rounded-2xl p-4 flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-warn/12 text-warn flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
                <h2 className="text-sm font-semibold text-ink truncate">
                  Attività da svolgere
                </h2>
              </div>
              <span className="text-xs font-mono font-semibold text-ink-muted tabular-nums">
                {openTasks.length}
              </span>
            </div>

            {openTasks.length === 0 ? (
              <p className="text-xs text-ink-muted py-2">
                Nessuna attività da svolgere.
              </p>
            ) : (
              <div className="space-y-2">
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
          </div>

          <button
            type="button"
            onClick={() => onNavigate('governance')}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-canvas hover:bg-warn/10 text-xs font-semibold text-ink transition-colors"
          >
            <span>Apri bacheca attività</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>

      {/* DIRECT FUNCTION LAUNCHPAD: Icone che rimandano alle funzioni */}
      <section aria-label="Funzioni principali" className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted px-0.5">
          Funzioni del Gestionale
        </h2>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {quickModules.map(({ id, label, subtitle, icon: Icon, count, accent, onClick }) => (
            <button
              key={id}
              type="button"
              onClick={onClick}
              className="group text-left bg-surface border border-line hover:border-brand rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3 transition-all active:scale-[0.99] min-h-[116px]"
            >
              <div className="flex items-start justify-between gap-2">
                <div
                  className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                    accent
                      ? 'bg-accent/12 text-accent group-hover:bg-accent group-hover:text-white'
                      : 'bg-brand/10 text-brand group-hover:bg-brand group-hover:text-brand-ink'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                {typeof count === 'number' && count > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-canvas border border-line text-[11px] font-mono font-semibold text-ink tabular-nums">
                    {count}
                  </span>
                )}
              </div>

              <div className="space-y-0.5">
                <div className="text-sm font-semibold text-ink leading-snug group-hover:text-brand transition-colors">
                  {label}
                </div>
                <div className="text-[11px] text-ink-muted leading-snug line-clamp-2">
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
