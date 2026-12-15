import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowRight,
  Bike,
  BookOpen,
  Calendar,
  Landmark,
  Package,
  Sparkles,
  Sprout,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  Assembly,
  CasaleEvent,
  CashEntry,
  InventoryItem,
  NavSection,
  TaskItem,
  WikiPage,
  WorkspaceSettings,
} from '../types';
import {
  daysUntil,
  formatEuro,
  getSpaceName,
  hoursUntilEvent,
} from '../types';
import { seedStarterWorkspace } from '../utils/seedStarterData';

interface Props {
  userUid: string;
  userName: string;
  settings: WorkspaceSettings;
  events: CasaleEvent[];
  inventory: InventoryItem[];
  tasks: TaskItem[];
  cashEntries: CashEntry[];
  assemblies: Assembly[];
  wikiPages: WikiPage[];
  onNavigate: (section: NavSection) => void;
  onNotify: (msg: string) => void;
}

export const OverviewView: React.FC<Props> = ({
  userUid,
  userName,
  settings,
  events,
  inventory,
  tasks,
  cashEntries,
  assemblies,
  wikiPages,
  onNavigate,
  onNotify,
}) => {
  const [seeding, setSeeding] = useState(false);

  const isEmptyWorkspace =
    events.length === 0 &&
    inventory.length === 0 &&
    assemblies.length === 0 &&
    wikiPages.length === 0;

  const uncovered48hCount = useMemo(() => {
    let count = 0;
    for (const ev of events) {
      const hrs = hoursUntilEvent(ev.date, ev.startTime);
      if (hrs !== null && hrs > -2 && hrs <= 48) {
        count += ev.shifts.filter((s) => !s.volunteerUid).length;
      }
    }
    return count;
  }, [events]);

  const lowStockItems = useMemo(
    () => inventory.filter((i) => i.quantity <= i.minThreshold),
    [inventory]
  );

  const expiringItems = useMemo(
    () =>
      inventory.filter((i) => {
        const d = daysUntil(i.expiryDate);
        return d !== null && d <= 7;
      }),
    [inventory]
  );

  const totalCashBalance = useMemo(
    () =>
      cashEntries.reduce(
        (sum, c) => (c.entryType === 'uscita' ? sum - Math.abs(c.amount) : sum + c.amount),
        0
      ),
    [cashEntries]
  );

  const openTasks = useMemo(() => tasks.filter((t) => t.status !== 'fatto'), [tasks]);

  const upcomingEvents = useMemo(
    () =>
      [...events]
        .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`))
        .slice(0, 4),
    [events]
  );

  const handleQuickClaimShift = async (ev: CasaleEvent, shiftId: string) => {
    const nextShifts = ev.shifts.map((s) =>
      s.id === shiftId && !s.volunteerUid
        ? { ...s, volunteerUid: userUid, volunteerName: userName }
        : s
    );
    try {
      await updateDoc(doc(db, 'events', ev.id), {
        shifts: nextShifts,
        updatedAt: serverTimestamp(),
      });
      onNotify(`Ti sei candidatə per il turno di ${ev.title}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${ev.id}`);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await seedStarterWorkspace(userUid, userName);
      onNotify('Dati di esempio del Casale caricati.');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Pictogram & Architectural Vector Hero Banner (Zero Photos) */}
      <section className="rounded-2xl border border-line bg-surface overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-8 p-6 sm:p-8 flex flex-col justify-center space-y-3">
            <div className="text-xs font-medium text-accent">
              {settings.appSubtitle}
            </div>
            <h1 className="text-2xl sm:text-3xl font-semibold text-ink tracking-tight text-balance">
              Buon lavoro al Casale, {userName.split(' ')[0]}
            </h1>
            <p className="text-sm text-ink-muted leading-relaxed max-w-2xl">
              Turni volontari, verbali attivi, scorte bar con QR, cassa trasparente, ordini GAS e manuali sempre pronti — anche offline in dispensa e in orto.
            </p>
            {isEmptyWorkspace && (
              <div className="pt-2">
                <button
                  type="button"
                  disabled={seeding}
                  onClick={handleSeed}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90 transition-opacity whitespace-nowrap"
                >
                  <Sparkles className="w-4 h-4" />
                  {seeding ? 'Caricamento dati...' : 'Carica dati di esempio Casale'}
                </button>
              </div>
            )}
          </div>

          {/* Crisp Pictogram Mosaic Panel (independently configurable via heroBgColor) */}
          <div className="lg:col-span-4 bg-hero p-6 flex flex-col justify-between text-white">
            <div className="flex items-center justify-between">
              <div className="w-11 h-11 rounded-xl bg-white/12 flex items-center justify-center">
                <Landmark className="w-6 h-6 text-white" />
              </div>
              <span className="text-xs font-mono text-white/80">{settings.appName}</span>
            </div>

            <div className="grid grid-cols-4 gap-2.5 my-6">
              {[
                { icon: UtensilsCrossed, label: 'Taverna' },
                { icon: Bike, label: 'Ciclo' },
                { icon: Sprout, label: 'Orto' },
                { icon: Wallet, label: 'Cassa' },
              ].map(({ icon: Icon, label }) => (
                <div
                  key={label}
                  className="rounded-lg bg-white/10 p-2.5 flex flex-col items-center justify-center gap-1.5"
                >
                  <Icon className="w-4 h-4 text-white" />
                  <span className="text-[11px] text-white/85">{label}</span>
                </div>
              ))}
            </div>

            <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
              <div className="h-full w-2/3 bg-accent" />
            </div>
          </div>
        </div>
      </section>

      {/* Full-Width 4-Column Operational KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => onNavigate('spaces')}
          className="text-left bg-surface border border-line rounded-xl p-4 sm:p-5 hover:border-accent transition-colors"
        >
          <div className="flex items-center justify-between">
            <div className="text-xs text-ink-muted">Turni scoperti (48h)</div>
            <Calendar className="w-4 h-4 text-accent" />
          </div>
          <div
            className={`text-3xl font-semibold font-mono tabular-nums mt-2 ${
              uncovered48hCount > 0 ? 'text-danger' : 'text-accent'
            }`}
          >
            {uncovered48hCount}
          </div>
          <div className="text-xs text-ink-muted mt-1">
            {uncovered48hCount > 0 ? 'Richiede copertura volontari' : 'Turni imminenti coperti'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="text-left bg-surface border border-line rounded-xl p-5 hover:border-accent transition-colors"
        >
          <div className="flex items-center justify-between">
            <div className="text-xs text-ink-muted">Prodotti sottoscorta</div>
            <Package className="w-4 h-4 text-brand" />
          </div>
          <div
            className={`text-3xl font-semibold font-mono tabular-nums mt-2 ${
              lowStockItems.length > 0 ? 'text-danger' : 'text-ink'
            }`}
          >
            {lowStockItems.length}
          </div>
          <div className="text-xs text-ink-muted mt-1">
            {expiringItems.length > 0
              ? `${expiringItems.length} in scadenza entro 7 gg`
              : 'Lista spesa automatica pronta'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('economy')}
          className="text-left bg-surface border border-line rounded-xl p-5 hover:border-accent transition-colors"
        >
          <div className="flex items-center justify-between">
            <div className="text-xs text-ink-muted">Saldo Casse Casale</div>
            <Wallet className="w-4 h-4 text-accent" />
          </div>
          <div className="text-3xl font-semibold font-mono tabular-nums text-ink mt-2">
            {formatEuro(totalCashBalance)}
          </div>
          <div className="text-xs text-ink-muted mt-1">
            Somma delle casse del Casale
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('governance')}
          className="text-left bg-surface border border-line rounded-xl p-5 hover:border-accent transition-colors"
        >
          <div className="flex items-center justify-between">
            <div className="text-xs text-ink-muted">Impegni aperti in bacheca</div>
            <BookOpen className="w-4 h-4 text-brand" />
          </div>
          <div className="text-3xl font-semibold font-mono tabular-nums text-ink mt-2">
            {openTasks.length}
          </div>
          <div className="text-xs text-ink-muted mt-1">
            {assemblies.length} verbali registrati
          </div>
        </button>
      </section>

      {/* Operational Priorities Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-surface border border-line rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-line flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-brand" />
              <h2 className="text-sm font-semibold text-ink">
                Prossime Aperture & Turni da Coprire
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('spaces')}
              className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
            >
              Calendario completo <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-line/60">
            {upcomingEvents.length === 0 ? (
              <div className="p-6 text-sm text-ink-muted">
                Nessuna attività in programma. Prenota una sala o carica i dati di esempio qui sopra.
              </div>
            ) : (
              upcomingEvents.map((ev) => {
                const openShifts = ev.shifts.filter((s) => !s.volunteerUid);
                return (
                  <div key={ev.id} className="p-4 space-y-2.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="text-sm font-semibold text-ink">{ev.title}</div>
                      <div className="text-xs font-mono tabular-nums text-ink-muted whitespace-nowrap">
                        {ev.date} · {ev.startTime}
                      </div>
                    </div>
                    <div className="text-xs text-ink-muted">
                      {getSpaceName(ev.spaceId)} ·{' '}
                      {openShifts.length > 0 ? (
                        <span className="text-danger font-medium">
                          {openShifts.length} turni scoperti
                        </span>
                      ) : (
                        <span className="text-accent font-medium">Tutti i turni coperti</span>
                      )}
                    </div>
                    {openShifts.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {openShifts.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => handleQuickClaimShift(ev, s.id)}
                            className="px-2.5 py-1 text-xs font-medium text-accent bg-accent/10 hover:bg-accent/20 rounded-md transition-colors"
                          >
                            + Mi candido: {s.role}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="bg-surface border border-line rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-warn" />
                <h2 className="text-sm font-semibold text-ink">Avvisi Magazzino & FIFO</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="text-xs font-medium text-accent hover:underline"
              >
                Apri magazzino
              </button>
            </div>
            {lowStockItems.length === 0 && expiringItems.length === 0 ? (
              <p className="text-xs text-ink-muted">
                Nessun avviso critico: tutte le scorte e scadenze sono sotto controllo.
              </p>
            ) : (
              <div className="space-y-2 text-xs">
                {lowStockItems.map((i) => (
                  <div key={`low-${i.id}`} className="flex items-center justify-between text-danger">
                    <span className="font-medium">{i.name}</span>
                    <span className="font-mono tabular-nums">
                      {i.quantity} {i.dischargeUnit} (soglia {i.minThreshold})
                    </span>
                  </div>
                ))}
                {expiringItems.map((i) => (
                  <div key={`exp-${i.id}`} className="flex items-center justify-between text-warn">
                    <span className="font-medium">{i.name}</span>
                    <span className="font-mono tabular-nums">Scade {i.expiryDate}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-surface border border-line rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-accent" />
                <h2 className="text-sm font-semibold text-ink">Manuale del Casale</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('wiki')}
                className="text-xs font-medium text-accent hover:underline"
              >
                Tutte le guide
              </button>
            </div>
            {wikiPages.length === 0 ? (
              <p className="text-xs text-ink-muted">
                Le guide per apertura/chiusura, impianto audio e cucina appariranno qui.
              </p>
            ) : (
              <div className="divide-y divide-line/60">
                {wikiPages.slice(0, 3).map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => onNavigate('wiki')}
                    className="w-full text-left py-2.5 text-xs hover:text-brand transition-colors flex items-center justify-between gap-2"
                  >
                    <span className="font-medium text-ink truncate">{w.title}</span>
                    <span className="font-mono text-ink-muted shrink-0">v{w.version}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
