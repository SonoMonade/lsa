import React, { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Database,
  Lock,
  Mail,
  Menu,
  Palette,
  Plus,
  RotateCcw,
  Save,
  Shield,
  Sliders,
  Sparkles,
  Tag,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AdminRecord,
  AdminWhitelistEntry,
  Assembly,
  CasaleEvent,
  CashEntry,
  CircleId,
  CourseItem,
  EquipmentItem,
  FundId,
  GasOrder,
  GasProduct,
  InventoryItem,
  Member,
  MemberPrivate,
  NavSection,
  PollItem,
  ReimbursementItem,
  SpaceId,
  TaskItem,
  WikiPage,
  WorkspaceSettings,
} from '../types';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  CASALE_SPACES,
  CIRCLES,
  DEFAULT_NAV_LABELS,
  DEFAULT_SETTINGS,
  FUNDS,
  WORKSPACE_ID,
} from '../types';

interface Props {
  userUid: string;
  userName: string;
  userEmail: string;
  initialTab?: AdminTab;
  settings: WorkspaceSettings;
  members: Member[];
  assemblies: Assembly[];
  polls: PollItem[];
  tasks: TaskItem[];
  events: CasaleEvent[];
  inventory: InventoryItem[];
  equipment: EquipmentItem[];
  cashEntries: CashEntry[];
  reimbursements: ReimbursementItem[];
  gasCatalog: GasProduct[];
  gasOrders: GasOrder[];
  courses: CourseItem[];
  wikiPages: WikiPage[];
  onPreviewSettings: (draft: WorkspaceSettings) => void;
  onNotify: (msg: string) => void;
}

type AdminTab = 'theme' | 'labels' | 'users' | 'backend';

type ColorFieldKey =
  | 'primaryColor'
  | 'primaryTextColor'
  | 'secondaryColor'
  | 'heroBgColor'
  | 'backgroundColor'
  | 'surfaceColor'
  | 'sidebarColor'
  | 'borderColor'
  | 'textPrimaryColor'
  | 'textMutedColor'
  | 'dangerColor'
  | 'warningColor';

interface ColorParamDef {
  key: ColorFieldKey;
  label: string;
  hint: string;
}

const COLOR_GROUPS: { title: string; subtitle: string; fields: ColorParamDef[] }[] = [
  {
    title: 'Brand, Azioni & Copertina',
    subtitle: 'Bottoni principali, accenti petrolio e pannello copertina del Casale.',
    fields: [
      { key: 'primaryColor', label: 'Primario (Bottoni & Azioni)', hint: 'Pulsanti di salvataggio e azioni chiave' },
      { key: 'primaryTextColor', label: 'Testo su Primario', hint: 'Colore testo/icone dentro i bottoni primari' },
      { key: 'secondaryColor', label: 'Secondario / Accento', hint: 'Link, icone, filtri GdL e indicatori' },
      { key: 'heroBgColor', label: 'Pannello Copertina / Banner', hint: 'Sfondo mosaico pittogrammi e schermata login' },
    ],
  },
  {
    title: 'Sfondi, Superfici & Bordi',
    subtitle: 'Tela della pagina, schede dati, barra laterale e divisori.',
    fields: [
      { key: 'backgroundColor', label: 'Sfondo Pagina (Tela)', hint: 'Sfondo esterno dietro le schede' },
      { key: 'surfaceColor', label: 'Sfondo Card & Modali', hint: 'Superficie interna di pannelli e tabelle' },
      { key: 'sidebarColor', label: 'Barra Laterale & Testata', hint: 'Menu di navigazione e barra superiore' },
      { key: 'borderColor', label: 'Bordi & Linee Divisorie', hint: 'Contorni sottili di card, input e righe' },
    ],
  },
  {
    title: 'Tipografia & Stati Operativi',
    subtitle: 'Leggibilità testi e colori di segnalazione operativa.',
    fields: [
      { key: 'textPrimaryColor', label: 'Testo Principale & Titoli', hint: 'Titoli, valori numerici e voci attive' },
      { key: 'textMutedColor', label: 'Testo Secondario & Note', hint: 'Descrizioni, date, etichette di campo' },
      { key: 'dangerColor', label: 'Avvisi Critici / Uscite', hint: 'Sottoscorta, turni scoperti, uscite cassa' },
      { key: 'warningColor', label: 'Attenzione / Scadenze', hint: 'Scadenze FIFO, rimborsi e stati in corso' },
    ],
  },
];

type PaletteColors = Pick<WorkspaceSettings, ColorFieldKey>;

const COLOR_PRESETS: { id: string; name: string; desc: string; colors: PaletteColors }[] = [
  {
    id: 'bordeaux-petrolio',
    name: 'Bianco · Bordeaux · Petrolio',
    desc: 'Palette ufficiale ad alto contrasto',
    colors: {
      primaryColor: '#7B1E2B',
      primaryTextColor: '#FFFFFF',
      secondaryColor: '#2F7F8E',
      heroBgColor: '#7B1E2B',
      backgroundColor: '#F9FAFB',
      surfaceColor: '#FFFFFF',
      sidebarColor: '#FFFFFF',
      borderColor: '#E2E6EA',
      textPrimaryColor: '#14191F',
      textMutedColor: '#525C68',
      dangerColor: '#B91C1C',
      warningColor: '#B45309',
    },
  },
  {
    id: 'boulder-soft',
    name: 'Rosso Boulder · Petrolio Chiaro',
    desc: 'Toni polverosi morbidi su bianco pulito',
    colors: {
      primaryColor: '#B86B77',
      primaryTextColor: '#FFFFFF',
      secondaryColor: '#2E8696',
      heroBgColor: '#C47D87',
      backgroundColor: '#F7F8FA',
      surfaceColor: '#FFFFFF',
      sidebarColor: '#FFFFFF',
      borderColor: '#E5E8EC',
      textPrimaryColor: '#1C2127',
      textMutedColor: '#5B6570',
      dangerColor: '#B43A46',
      warningColor: '#B66A19',
    },
  },
  {
    id: 'petrolio-dominante',
    name: 'Petrolio Chiaro & Bordeaux',
    desc: 'Copertina petrolio con azioni bordeaux',
    colors: {
      primaryColor: '#7B1E2B',
      primaryTextColor: '#FFFFFF',
      secondaryColor: '#2F7F8E',
      heroBgColor: '#2F7F8E',
      backgroundColor: '#F4F8F9',
      surfaceColor: '#FFFFFF',
      sidebarColor: '#FFFFFF',
      borderColor: '#D8E4E7',
      textPrimaryColor: '#132026',
      textMutedColor: '#4E626A',
      dangerColor: '#B91C1C',
      warningColor: '#B45309',
    },
  },
  {
    id: 'carta-calda',
    name: 'Carta Calda · Bordeaux · Petrolio',
    desc: 'Sfondo avorio morbido riposante',
    colors: {
      primaryColor: '#8A2534',
      primaryTextColor: '#FFFFFF',
      secondaryColor: '#2D7B89',
      heroBgColor: '#6D1D29',
      backgroundColor: '#F6F3EE',
      surfaceColor: '#FFFDF9',
      sidebarColor: '#FAF7F2',
      borderColor: '#E5DFD5',
      textPrimaryColor: '#1E1A18',
      textMutedColor: '#635B55',
      dangerColor: '#B42318',
      warningColor: '#B45309',
    },
  },
];

// --- Pure Color Math Helpers (HEX <-> HSL + Contrast Ratio) ---
function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1) : '7B1E2B';
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const { r: r255, g: g255, b: b255 } = hexToRgb(hex);
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h *= 60;
  }
  return {
    h: Math.round(h),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

function hslToHex(h: number, s: number, l: number): string {
  const hNorm = ((h % 360) + 360) % 360;
  const sNorm = clamp(s, 0, 100) / 100;
  const lNorm = clamp(l, 0, 100) / 100;
  const c = (1 - Math.abs(2 * lNorm - 1)) * sNorm;
  const x = c * (1 - Math.abs(((hNorm / 60) % 2) - 1));
  const m = lNorm - c / 2;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hNorm < 60) [r1, g1, b1] = [c, x, 0];
  else if (hNorm < 120) [r1, g1, b1] = [x, c, 0];
  else if (hNorm < 180) [r1, g1, b1] = [0, c, x];
  else if (hNorm < 240) [r1, g1, b1] = [0, x, c];
  else if (hNorm < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];

  const toHex = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${toHex(r1)}${toHex(g1)}${toHex(b1)}`;
}

function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const conv = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * conv(r) + 0.7152 * conv(g) + 0.0722 * conv(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export const AdminView: React.FC<Props> = ({
  userUid,
  userName,
  userEmail,
  initialTab,
  settings,
  members,
  assemblies,
  polls,
  tasks,
  events,
  inventory,
  equipment,
  cashEntries,
  reimbursements,
  gasCatalog,
  gasOrders,
  courses,
  wikiPages,
  onPreviewSettings,
  onNotify,
}) => {
  const [tab, setTab] = useState<AdminTab>(initialTab || 'theme');
  const [draft, setDraft] = useState<WorkspaceSettings>(settings);
  const [activeColorKey, setActiveColorKey] = useState<ColorFieldKey>('primaryColor');
  const [saving, setSaving] = useState(false);
  const [wiping, setWiping] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);

  const isSuperAdmin =
    userEmail.trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  const [adminsList, setAdminsList] = useState<AdminRecord[]>([]);
  const [adminWhitelist, setAdminWhitelist] = useState<AdminWhitelistEntry[]>([]);
  const [privateRecords, setPrivateRecords] = useState<Record<string, MemberPrivate>>({});
  const [loadedAdminData, setLoadedAdminData] = useState(false);

  const [whitelistEmail, setWhitelistEmail] = useState('');
  const [whitelistName, setWhitelistName] = useState('');
  const [whitelistRole, setWhitelistRole] = useState('Admin & Back-End');
  const [whitelistError, setWhitelistError] = useState('');
  const [savingWhitelist, setSavingWhitelist] = useState(false);

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  useEffect(() => {
    if (tab !== 'users' || loadedAdminData) return;
    let active = true;
    (async () => {
      try {
        const [adminsSnap, privSnap, whitelistSnap] = await Promise.all([
          getDocs(query(collection(db, 'admins'), limit(50))),
          getDocs(query(collection(db, 'memberPrivate'), limit(80))),
          getDocs(query(collection(db, 'adminWhitelist'), limit(50))),
        ]);
        if (!active) return;
        setAdminsList(
          adminsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdminRecord, 'id'>) }))
        );
        setAdminWhitelist(
          whitelistSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AdminWhitelistEntry, 'id'>),
          }))
        );
        const pMap: Record<string, MemberPrivate> = {};
        privSnap.docs.forEach((d) => {
          pMap[d.id] = d.data() as MemberPrivate;
        });
        setPrivateRecords(pMap);
        setLoadedAdminData(true);
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'admins');
      }
    })();
    return () => {
      active = false;
    };
  }, [tab, loadedAdminData]);

  const updateDraft = (next: WorkspaceSettings) => {
    setDraft(next);
    onPreviewSettings(next);
  };

  const setColorField = (key: ColorFieldKey, hex: string) => {
    updateDraft({ ...draft, [key]: hex });
  };

  const nudgeLightness = (key: ColorFieldKey, deltaL: number) => {
    const { h, s, l } = hexToHsl(draft[key]);
    setColorField(key, hslToHex(h, s, clamp(l + deltaL, 4, 98)));
  };

  const applyPreset = (colors: PaletteColors) => {
    updateDraft({ ...draft, ...colors });
  };

  const handleSaveSettings = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSaving(true);
    try {
      const cleanHex = (val: string, fallback: string) =>
        /^#[0-9a-fA-F]{6}$/.test((val || '').trim()) ? val.trim().toUpperCase() : fallback;

      const payload = {
        appName: draft.appName.trim().slice(0, 60) || DEFAULT_SETTINGS.appName,
        appSubtitle: draft.appSubtitle.trim().slice(0, 140),
        primaryColor: cleanHex(draft.primaryColor, DEFAULT_SETTINGS.primaryColor),
        primaryTextColor: cleanHex(draft.primaryTextColor, DEFAULT_SETTINGS.primaryTextColor),
        secondaryColor: cleanHex(draft.secondaryColor, DEFAULT_SETTINGS.secondaryColor),
        heroBgColor: cleanHex(draft.heroBgColor, DEFAULT_SETTINGS.heroBgColor),
        backgroundColor: cleanHex(draft.backgroundColor, DEFAULT_SETTINGS.backgroundColor),
        surfaceColor: cleanHex(draft.surfaceColor, DEFAULT_SETTINGS.surfaceColor),
        sidebarColor: cleanHex(draft.sidebarColor, DEFAULT_SETTINGS.sidebarColor),
        textPrimaryColor: cleanHex(draft.textPrimaryColor, DEFAULT_SETTINGS.textPrimaryColor),
        textMutedColor: cleanHex(draft.textMutedColor, DEFAULT_SETTINGS.textMutedColor),
        borderColor: cleanHex(draft.borderColor, DEFAULT_SETTINGS.borderColor),
        dangerColor: cleanHex(draft.dangerColor, DEFAULT_SETTINGS.dangerColor),
        warningColor: cleanHex(draft.warningColor, DEFAULT_SETTINGS.warningColor),
        circleLabels: draft.circleLabels || {},
        spaceLabels: draft.spaceLabels || {},
        fundLabels: draft.fundLabels || {},
        navLabels: draft.navLabels || {},
        apsConfig: draft.apsConfig || DEFAULT_SETTINGS.apsConfig,
        workspaceId: WORKSPACE_ID,
        updatedBy: userUid,
        updatedAt: serverTimestamp(),
      };

      await setDoc(doc(db, 'settings', 'workspace'), payload);
      onNotify('Impostazioni identità, 12 parametri colore e nomi salvate per tutto il collettivo.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/workspace');
    } finally {
      setSaving(false);
    }
  };

  const handleResetPalette = () => {
    applyPreset(COLOR_PRESETS[0].colors);
  };

  const handleAddWhitelistEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    setWhitelistError('');
    const cleanEmail = whitelistEmail.trim().toLowerCase();
    if (!/^[^/\s@]+@[^/\s@]+\.[^/\s@]+$/.test(cleanEmail) || cleanEmail.length > 120) {
      setWhitelistError('Inserisci un indirizzo email Google valido.');
      return;
    }
    if (cleanEmail === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
      setWhitelistError('Questa email è già il Super-Admin proprietario.');
      return;
    }
    setSavingWhitelist(true);
    try {
      const combinedLabel = [whitelistName.trim(), whitelistRole.trim()]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 80);
      const payload = {
        email: cleanEmail,
        label: combinedLabel || 'Admin & Back-End',
        addedBy: userUid,
        createdAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'adminWhitelist', cleanEmail), payload);
      setAdminWhitelist((prev) => [
        ...prev.filter((w) => w.id !== cleanEmail),
        {
          id: cleanEmail,
          email: cleanEmail,
          label: payload.label,
          addedBy: userUid,
        },
      ]);
      setWhitelistEmail('');
      setWhitelistName('');
      setWhitelistRole('Admin & Back-End');
      onNotify(`${cleanEmail} aggiunta alla lista ristretta Admin & Back-End.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `adminWhitelist/${cleanEmail}`);
    } finally {
      setSavingWhitelist(false);
    }
  };

  const handleRemoveWhitelistEmail = async (entry: AdminWhitelistEntry) => {
    if (!isSuperAdmin) return;
    try {
      await deleteDoc(doc(db, 'adminWhitelist', entry.id));
      setAdminWhitelist((prev) => prev.filter((w) => w.id !== entry.id));
      onNotify(`${entry.email} rimossa dalla lista Admin & Back-End.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `adminWhitelist/${entry.id}`);
    }
  };

  const handleToggleAdmin = async (member: Member, currentlyAdmin: boolean) => {
    if (!isSuperAdmin || member.uid === userUid) return;
    try {
      if (currentlyAdmin) {
        await deleteDoc(doc(db, 'admins', member.uid));
        setAdminsList((prev) => prev.filter((a) => a.uid !== member.uid));
        onNotify(`Privilegi admin revocati a ${member.displayName}.`);
      } else {
        await setDoc(doc(db, 'admins', member.uid), {
          uid: member.uid,
          displayName: member.displayName.slice(0, 80),
          addedBy: userUid,
          createdAt: serverTimestamp(),
        });
        setAdminsList((prev) => [
          ...prev,
          { id: member.uid, uid: member.uid, displayName: member.displayName, addedBy: userUid },
        ]);
        onNotify(`${member.displayName} aggiunto come amministratore.`);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `admins/${member.uid}`);
    }
  };

  const handleToggleMemberActive = async (member: Member) => {
    try {
      await updateDoc(doc(db, 'members', member.uid), {
        isActive: !member.isActive,
        updatedAt: serverTimestamp(),
      });
      onNotify(`Stato di ${member.displayName} aggiornato.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `members/${member.uid}`);
    }
  };

  const handleUnlockAssembly = async (asm: Assembly) => {
    try {
      await updateDoc(doc(db, 'assemblies', asm.id), {
        status: 'in_corso',
        updatedAt: serverTimestamp(),
      });
      onNotify(`Verbale "${asm.title}" riaperto per modifiche.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `assemblies/${asm.id}`);
    }
  };

  const handleReopenPoll = async (poll: PollItem) => {
    try {
      await updateDoc(doc(db, 'polls', poll.id), {
        status: 'aperto',
        updatedAt: serverTimestamp(),
      });
      onNotify(`Sondaggio "${poll.title}" riaperto.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `polls/${poll.id}`);
    }
  };

  const activeFieldMeta =
    COLOR_GROUPS.flatMap((g) => g.fields).find((f) => f.key === activeColorKey) ??
    COLOR_GROUPS[0].fields[0];
  const activeHex = draft[activeColorKey] || DEFAULT_SETTINGS[activeColorKey];
  const activeHsl = hexToHsl(activeHex);
  const autoShades = [22, 34, 46, 58, 72, 88].map((l) => hslToHex(activeHsl.h, activeHsl.s, l));

  const primaryContrast = contrastRatio(draft.primaryColor, draft.primaryTextColor);
  const textContrast = contrastRatio(draft.textPrimaryColor, draft.surfaceColor);

  const collectionStats = [
    { label: 'Attivisti registrati', count: members.length },
    { label: 'Assemblee e verbali', count: assemblies.length },
    { label: 'Compiti in bacheca', count: tasks.length },
    { label: 'Sondaggi asincroni', count: polls.length },
    { label: 'Prenotazioni ed eventi', count: events.length },
    { label: 'Prodotti magazzino QR', count: inventory.length },
    { label: 'Attrezzature e prestiti', count: equipment.length },
    { label: 'Movimenti Prima Nota', count: cashEntries.length },
    { label: 'Richieste rimborso', count: reimbursements.length },
    { label: 'Prodotti listino GAS', count: gasCatalog.length },
    { label: 'Ordini individuali GAS', count: gasOrders.length },
    { label: 'Corsi attivi', count: courses.length },
    { label: 'Manuali e archivio Wiki', count: wikiPages.length },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand/10 text-brand flex items-center justify-center shrink-0">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink">
              Amministrazione & Back-End
            </h1>
            <p className="text-sm text-ink-muted mt-0.5">
              Personalizza nomi, tutti i 12 parametri colore, etichette di gruppi/spazi/casse, amministratori e archivi Firestore.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-line/45 rounded-lg">
          {(
            [
              ['theme', 'Identità & Colori (12)'],
              ['labels', 'Nomi Menu, Gruppi, Sale & Casse'],
              ['users', 'Utenti, Admin & Tessere'],
              ['backend', 'Gestione Back-End'],
            ] as const
          ).map(([id, label]) => {
            const pendingCount = id === 'users' ? members.filter((m) => !m.isActive).length : 0;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  tab === id
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <span>{label}</span>
                {pendingCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-md bg-warn text-white leading-none">
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {tab === 'theme' && (
        <form onSubmit={handleSaveSettings} className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left Column: Name + Presets + 12 Granular Color Parameters */}
          <div className="xl:col-span-7 space-y-6">
            {/* App Identity */}
            <div className="bg-surface border border-line rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4 text-brand" />
                <h2 className="text-base font-semibold text-ink">Identità dello Spazio</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-ink-muted mb-1">
                    Nome spazio / piattaforma
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={60}
                    value={draft.appName}
                    onChange={(e) => updateDraft({ ...draft, appName: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-muted mb-1">
                    Sottotitolo operativo
                  </label>
                  <input
                    type="text"
                    maxLength={140}
                    value={draft.appSubtitle}
                    onChange={(e) => updateDraft({ ...draft, appSubtitle: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg outline-none focus:border-brand"
                  />
                </div>
              </div>
            </div>

            {/* 1-Click Color Presets */}
            <div className="bg-surface border border-line rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-ink">
                  Palette Preimpostate (Punto di partenza rapido)
                </h2>
                <button
                  type="button"
                  onClick={handleResetPalette}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Ripristina predefinita
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {COLOR_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.colors)}
                    className="text-left p-3.5 rounded-lg border border-line hover:border-brand transition-colors space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink">{preset.name}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        {[
                          preset.colors.backgroundColor,
                          preset.colors.primaryColor,
                          preset.colors.heroBgColor,
                          preset.colors.secondaryColor,
                        ].map((hex, i) => (
                          <span
                            key={i}
                            className="w-4 h-4 rounded-sm border border-black/10"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="text-[11px] text-ink-muted">{preset.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* 3 Groups × 4 Granular Color Controls = 12 Parameters */}
            {COLOR_GROUPS.map((group) => (
              <div key={group.title} className="bg-surface border border-line rounded-xl p-6 space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-ink">{group.title}</h2>
                  <p className="text-xs text-ink-muted mt-0.5">{group.subtitle}</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {group.fields.map((field) => {
                    const value = draft[field.key] || DEFAULT_SETTINGS[field.key];
                    const isFocused = activeColorKey === field.key;
                    return (
                      <div
                        key={field.key}
                        onClick={() => setActiveColorKey(field.key)}
                        className={`p-3.5 rounded-lg border transition-colors cursor-pointer space-y-2.5 ${
                          isFocused
                            ? 'border-brand bg-brand/4'
                            : 'border-line hover:border-ink-muted/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-ink truncate">
                              {field.label}
                            </div>
                            <div className="text-[11px] text-ink-muted truncate">{field.hint}</div>
                          </div>
                          {isFocused && (
                            <span className="text-[10px] font-mono text-brand shrink-0">
                              HSL attivo
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : DEFAULT_SETTINGS[field.key]}
                            onChange={(e) => setColorField(field.key, e.target.value.toUpperCase())}
                            aria-label={field.label}
                            className="w-9 h-8 rounded cursor-pointer border border-line shrink-0 bg-transparent"
                          />
                          <input
                            type="text"
                            value={value}
                            onChange={(e) => setColorField(field.key, e.target.value.toUpperCase())}
                            className="w-full min-w-0 px-2.5 py-1.5 text-xs font-mono uppercase bg-surface text-ink border border-line rounded-md outline-none focus:border-brand"
                          />
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              title="Scurisci del 6%"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveColorKey(field.key);
                                nudgeLightness(field.key, -6);
                              }}
                              className="w-7 h-8 text-xs font-mono border border-line rounded-md hover:bg-canvas text-ink"
                            >
                              −
                            </button>
                            <button
                              type="button"
                              title="Schiarisci del 6%"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveColorKey(field.key);
                                nudgeLightness(field.key, 6);
                              }}
                              className="w-7 h-8 text-xs font-mono border border-line rounded-md hover:bg-canvas text-ink"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}

            {/* Save Bar */}
            <div className="bg-surface border border-line rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-ink-muted">
                Le modifiche sono già visibili in anteprima. Salva per applicarle a tutti gli utenti.
              </span>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Salvataggio...' : 'Salva e applica a tutti'}
              </button>
            </div>
          </div>

          {/* Right Column (Sticky): HSL Fine-Tuner + Live Full-Interface Preview */}
          <div className="xl:col-span-5 xl:sticky xl:top-20 space-y-6">
            {/* HSL Fine Mixer */}
            <div className="bg-surface border border-line rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-mono text-ink-muted">
                    Regolazione fine HSL
                  </div>
                  <h3 className="text-sm font-semibold text-ink">{activeFieldMeta.label}</h3>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div
                    className="w-8 h-8 rounded-lg border border-line"
                    style={{ backgroundColor: activeHex }}
                  />
                  <span className="text-xs font-mono tabular-nums text-ink">{activeHex}</span>
                </div>
              </div>

              <div className="space-y-3">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-ink-muted font-mono tabular-nums">
                    <span>Tonalità (Hue)</span>
                    <span>{activeHsl.h}°</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={360}
                    value={activeHsl.h}
                    onChange={(e) =>
                      setColorField(
                        activeColorKey,
                        hslToHex(Number(e.target.value), activeHsl.s, activeHsl.l)
                      )
                    }
                    className="w-full accent-brand cursor-pointer"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-ink-muted font-mono tabular-nums">
                    <span>Saturazione</span>
                    <span>{activeHsl.s}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={activeHsl.s}
                    onChange={(e) =>
                      setColorField(
                        activeColorKey,
                        hslToHex(activeHsl.h, Number(e.target.value), activeHsl.l)
                      )
                    }
                    className="w-full accent-brand cursor-pointer"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-ink-muted font-mono tabular-nums">
                    <span>Luminosità</span>
                    <span>{activeHsl.l}%</span>
                  </div>
                  <input
                    type="range"
                    min={4}
                    max={98}
                    value={activeHsl.l}
                    onChange={(e) =>
                      setColorField(
                        activeColorKey,
                        hslToHex(activeHsl.h, activeHsl.s, Number(e.target.value))
                      )
                    }
                    className="w-full accent-brand cursor-pointer"
                  />
                </div>
              </div>

              {/* Quick Luminance Shades for Active Hue */}
              <div className="space-y-1.5 pt-1">
                <div className="text-[11px] text-ink-muted">Varianti rapide della stessa tinta</div>
                <div className="grid grid-cols-6 gap-1.5">
                  {autoShades.map((shade) => (
                    <button
                      key={shade}
                      type="button"
                      onClick={() => setColorField(activeColorKey, shade)}
                      title={shade}
                      className="h-7 rounded-md border border-black/10 transition-transform hover:scale-105"
                      style={{ backgroundColor: shade }}
                    />
                  ))}
                </div>
              </div>

              {/* Contrast Readability Check */}
              <div className="pt-3 border-t border-line grid grid-cols-2 gap-3 text-xs font-mono tabular-nums">
                <div>
                  <div className="text-[11px] font-sans text-ink-muted">Contrasto Bottoni</div>
                  <div
                    className={
                      primaryContrast >= 4.5 ? 'text-accent font-semibold' : 'text-warn font-semibold'
                    }
                  >
                    {primaryContrast}:1 {primaryContrast >= 4.5 ? '(Ottimo AA)' : '(Basso)'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-sans text-ink-muted">Contrasto Testo/Card</div>
                  <div
                    className={
                      textContrast >= 4.5 ? 'text-accent font-semibold' : 'text-warn font-semibold'
                    }
                  >
                    {textContrast}:1 {textContrast >= 4.5 ? '(Ottimo AA)' : '(Basso)'}
                  </div>
                </div>
              </div>
            </div>

            {/* Mini Full-Interface Live Preview */}
            <div className="bg-surface border border-line rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-ink">Anteprima Interfaccia Completa</h3>
                <span className="text-[11px] text-ink-muted">12 parametri attivi</span>
              </div>

              <div
                className="rounded-xl border overflow-hidden grid grid-cols-12"
                style={{
                  backgroundColor: draft.backgroundColor,
                  borderColor: draft.borderColor,
                }}
              >
                {/* Mini Sidebar */}
                <div
                  className="col-span-4 p-3 border-r space-y-2.5"
                  style={{
                    backgroundColor: draft.sidebarColor,
                    borderColor: draft.borderColor,
                  }}
                >
                  <div className="flex items-center gap-1.5">
                    <div
                      className="w-5 h-5 rounded text-[9px] font-bold flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: draft.primaryColor,
                        color: draft.primaryTextColor,
                      }}
                    >
                      {draft.appName.slice(0, 2).toUpperCase()}
                    </div>
                    <span
                      className="text-[11px] font-semibold truncate"
                      style={{ color: draft.textPrimaryColor }}
                    >
                      {draft.appName}
                    </span>
                  </div>
                  <div className="space-y-1 text-[10px]">
                    <div
                      className="px-2 py-1 rounded font-medium"
                      style={{
                        backgroundColor: `${draft.primaryColor}1A`,
                        color: draft.primaryColor,
                      }}
                    >
                      Quadro
                    </div>
                    <div className="px-2 py-1" style={{ color: draft.textMutedColor }}>
                      Spazi & Turni
                    </div>
                    <div
                      className="px-2 py-1 rounded text-white font-medium"
                      style={{ backgroundColor: draft.secondaryColor }}
                    >
                      GdL Attivo
                    </div>
                  </div>
                </div>

                {/* Mini Main Area */}
                <div className="col-span-8 p-3 space-y-2.5">
                  <div
                    className="rounded-lg border overflow-hidden"
                    style={{
                      backgroundColor: draft.surfaceColor,
                      borderColor: draft.borderColor,
                    }}
                  >
                    <div className="p-2.5 space-y-1">
                      <div
                        className="text-[9px] font-medium truncate"
                        style={{ color: draft.secondaryColor }}
                      >
                        {draft.appSubtitle}
                      </div>
                      <div
                        className="text-xs font-semibold"
                        style={{ color: draft.textPrimaryColor }}
                      >
                        Buon lavoro al Casale
                      </div>
                      <div className="text-[10px]" style={{ color: draft.textMutedColor }}>
                        Turni, magazzino QR e cassa.
                      </div>
                      <div className="pt-1 flex flex-wrap gap-1.5">
                        <span
                          className="px-2 py-1 rounded text-[10px] font-medium"
                          style={{
                            backgroundColor: draft.primaryColor,
                            color: draft.primaryTextColor,
                          }}
                        >
                          Azione
                        </span>
                        <span
                          className="px-2 py-1 rounded text-[10px] font-medium text-white"
                          style={{ backgroundColor: draft.secondaryColor }}
                        >
                          Accento
                        </span>
                      </div>
                    </div>
                    <div
                      className="px-2.5 py-2 text-[10px] text-white flex items-center justify-between"
                      style={{ backgroundColor: draft.heroBgColor }}
                    >
                      <span>Banner Copertina</span>
                      <span
                        className="h-1.5 w-10 rounded-full inline-block"
                        style={{ backgroundColor: draft.secondaryColor }}
                      />
                    </div>
                  </div>

                  {/* Status Samples */}
                  <div
                    className="rounded-lg border p-2 flex items-center justify-between text-[10px] font-mono"
                    style={{
                      backgroundColor: draft.surfaceColor,
                      borderColor: draft.borderColor,
                    }}
                  >
                    <span style={{ color: draft.dangerColor }}>2 sottoscorta</span>
                    <span style={{ color: draft.warningColor }}>1 scadenza FIFO</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </form>
      )}

      {tab === 'labels' && (
        <form onSubmit={handleSaveSettings} className="space-y-6">
          {/* Sidebar Menu Navigation Labels */}
          <div className="bg-surface border border-line rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Menu className="w-4 h-4 text-brand" />
                <div>
                  <h2 className="text-sm font-semibold text-ink">
                    Nomi Voci del Menu Laterale (Sezioni)
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Rinomina qualsiasi sezione della barra laterale: l’anteprima si aggiorna subito.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => updateDraft({ ...draft, navLabels: {} })}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Ripristina voci predefinite
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {(Object.keys(DEFAULT_NAV_LABELS) as NavSection[]).map((navId) => (
                <div key={navId}>
                  <label className="block text-[11px] font-mono text-ink-muted mb-1">
                    {navId}
                  </label>
                  <input
                    type="text"
                    maxLength={48}
                    value={draft.navLabels?.[navId] ?? DEFAULT_NAV_LABELS[navId]}
                    onChange={(e) =>
                      updateDraft({
                        ...draft,
                        navLabels: { ...(draft.navLabels || {}), [navId]: e.target.value },
                      })
                    }
                    className="w-full px-3 py-1.5 text-sm bg-surface text-ink border border-line rounded-lg outline-none focus:border-brand"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Circles */}
            <div className="bg-surface border border-line rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Tag className="w-4 h-4 text-brand" />
                <h2 className="text-sm font-semibold text-ink">Nomi Gruppi di Lavoro (GdL)</h2>
              </div>
              <div className="space-y-3">
                {CIRCLES.map((c) => (
                  <div key={c.id}>
                    <label className="block text-[11px] font-mono text-ink-muted mb-1">{c.id}</label>
                    <input
                      type="text"
                      value={draft.circleLabels[c.id] ?? c.label}
                      onChange={(e) =>
                        updateDraft({
                          ...draft,
                          circleLabels: { ...draft.circleLabels, [c.id as CircleId]: e.target.value },
                        })
                      }
                      className="w-full px-3 py-1.5 text-sm bg-surface text-ink border border-line rounded-lg outline-none focus:border-brand"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Spaces */}
            <div className="bg-surface border border-line rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-accent" />
                <h2 className="text-sm font-semibold text-ink">Nomi Spazi del Casale</h2>
              </div>
              <div className="space-y-3">
                {CASALE_SPACES.map((s) => (
                  <div key={s.id}>
                    <label className="block text-[11px] font-mono text-ink-muted mb-1">{s.id}</label>
                    <input
                      type="text"
                      value={draft.spaceLabels[s.id] ?? s.name}
                      onChange={(e) =>
                        updateDraft({
                          ...draft,
                          spaceLabels: { ...draft.spaceLabels, [s.id as SpaceId]: e.target.value },
                        })
                      }
                      className="w-full px-3 py-1.5 text-sm bg-surface text-ink border border-line rounded-lg outline-none focus:border-accent"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Funds */}
            <div className="bg-surface border border-line rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-brand" />
                <h2 className="text-sm font-semibold text-ink">Nomi Casse / Progetti</h2>
              </div>
              <div className="space-y-3">
                {FUNDS.map((f) => (
                  <div key={f.id}>
                    <label className="block text-[11px] font-mono text-ink-muted mb-1">{f.id}</label>
                    <input
                      type="text"
                      value={draft.fundLabels[f.id] ?? f.label}
                      onChange={(e) =>
                        updateDraft({
                          ...draft,
                          fundLabels: { ...draft.fundLabels, [f.id as FundId]: e.target.value },
                        })
                      }
                      className="w-full px-3 py-1.5 text-sm bg-surface text-ink border border-line rounded-lg outline-none focus:border-brand"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Salvataggio...' : 'Salva tutti i nomi personalizzati'}
            </button>
          </div>
        </form>
      )}

      {tab === 'users' && (
        <div className="space-y-6">
          {/* Restricted Admin & Back-End Email Whitelist */}
          <div className="bg-surface border border-brand/35 rounded-xl overflow-hidden">
            <div className="px-5 py-4 bg-brand/8 border-b border-brand/20 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-brand" />
                <div>
                  <h2 className="text-sm font-bold text-ink">
                    Lista Ristretta Admin & Back-End ({adminWhitelist.length + 1})
                  </h2>
                  <p className="text-[11px] text-ink-muted">
                    Solo le persone presenti in questa lista possono accedere al pannello Admin e al Back-End del Casale.
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-brand/12 text-brand">
                {isSuperAdmin ? 'Gestione esclusiva Super-Admin' : 'Solo lettura'}
              </span>
            </div>

            <div className="p-5 space-y-4">
              {isSuperAdmin ? (
                <form
                  onSubmit={handleAddWhitelistEmail}
                  className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end bg-canvas border border-line rounded-xl p-3.5"
                >
                  <div className="md:col-span-5">
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                      Email Google autorizzata *
                    </label>
                    <input
                      type="email"
                      required
                      maxLength={120}
                      value={whitelistEmail}
                      onChange={(e) => setWhitelistEmail(e.target.value)}
                      placeholder="nome.cognome@gmail.com"
                      className="w-full px-3 py-2 text-xs bg-surface border border-line rounded-lg text-ink outline-none focus:border-brand"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                      Nome persona
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={whitelistName}
                      onChange={(e) => setWhitelistName(e.target.value)}
                      placeholder="Es. Marco Rossi"
                      className="w-full px-3 py-2 text-xs bg-surface border border-line rounded-lg text-ink outline-none focus:border-brand"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                      Ruolo
                    </label>
                    <input
                      type="text"
                      maxLength={60}
                      value={whitelistRole}
                      onChange={(e) => setWhitelistRole(e.target.value)}
                      placeholder="Admin & Back-End"
                      className="w-full px-3 py-2 text-xs bg-surface border border-line rounded-lg text-ink outline-none focus:border-brand"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <button
                      type="submit"
                      disabled={savingWhitelist}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90 disabled:opacity-50"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {savingWhitelist ? 'Salvo...' : 'Aggiungi'}
                    </button>
                  </div>
                  {whitelistError && (
                    <div className="md:col-span-12 text-xs text-danger font-medium">
                      {whitelistError}
                    </div>
                  )}
                </form>
              ) : (
                <div className="p-3 rounded-xl bg-canvas border border-line text-xs text-ink-muted">
                  Solo l’account proprietario (<span className="font-mono text-ink">{BOOTSTRAPPED_ADMIN_EMAIL}</span>) può aggiungere o rimuovere persone dalla lista ristretta Admin & Back-End.
                </div>
              )}

              <div className="divide-y divide-line/60 border border-line rounded-xl overflow-hidden bg-surface">
                {/* Super-Admin permanent row */}
                <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-canvas/50">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-brand/12 text-brand flex items-center justify-center shrink-0">
                      <Shield className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-ink truncate">
                        Proprietario / Super-Admin
                      </div>
                      <div className="text-xs font-mono text-ink-muted truncate">
                        {BOOTSTRAPPED_ADMIN_EMAIL}
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-brand/12 text-brand">
                    Permanente
                  </span>
                </div>

                {adminWhitelist.length === 0 ? (
                  <div className="px-4 py-4 text-xs text-ink-muted">
                    Nessun altro Admin inserito in lista. Aggiungi sopra le email Google delle poche persone fidate a cui vuoi concedere i privilegi Admin & Back-End.
                  </div>
                ) : (
                  adminWhitelist.map((entry) => (
                    <div
                      key={entry.id}
                      className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-accent/12 text-accent flex items-center justify-center shrink-0">
                          <Mail className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-ink truncate">
                            {entry.label || 'Admin & Back-End'}
                          </div>
                          <div className="text-xs font-mono text-ink-muted truncate">
                            {entry.email}
                          </div>
                        </div>
                      </div>
                      {isSuperAdmin && (
                        <button
                          type="button"
                          onClick={() => handleRemoveWhitelistEmail(entry)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-danger border border-danger/30 rounded-lg hover:bg-danger/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Rimuovi
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Pending Approval Requests Highlight Box */}
          {members.filter((m) => !m.isActive).length > 0 && (
            <div className="bg-surface border border-warn/45 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 bg-warn/10 border-b border-warn/25 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-warn" />
                  <h2 className="text-sm font-bold text-ink">
                    Richieste di accesso in attesa di approvazione ({members.filter((m) => !m.isActive).length})
                  </h2>
                </div>
                <span className="text-xs text-ink-muted">
                  Questi account sono bloccati finché non premi Approva
                </span>
              </div>

              <div className="divide-y divide-line/60">
                {members
                  .filter((m) => !m.isActive)
                  .map((m) => {
                    const priv = privateRecords[m.uid];
                    return (
                      <div key={m.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                        <div className="space-y-0.5">
                          <div className="text-sm font-semibold text-ink">{m.displayName}</div>
                          <div className="text-xs text-warn font-medium">
                            In attesa di approvazione · Accesso bloccato
                          </div>
                          {priv?.email && (
                            <div className="text-xs font-mono text-ink-muted">{priv.email}</div>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await updateDoc(doc(db, 'members', m.id), {
                                  isActive: true,
                                  roleLabel: m.roleLabel === 'In attesa di approvazione' ? 'Volontario' : m.roleLabel,
                                  updatedAt: serverTimestamp(),
                                });
                                onNotify(`Accesso approvato per ${m.displayName}.`);
                              } catch (err) {
                                handleFirestoreError(err, OperationType.UPDATE, `members/${m.id}`);
                              }
                            }}
                            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#059669] rounded-lg hover:opacity-90"
                          >
                            Approva accesso
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await deleteDoc(doc(db, 'members', m.id));
                                onNotify(`Richiesta di ${m.displayName} rimossa.`);
                              } catch (err) {
                                handleFirestoreError(err, OperationType.DELETE, `members/${m.id}`);
                              }
                            }}
                            className="px-3 py-1.5 text-xs font-medium text-danger border border-danger/30 rounded-lg hover:bg-danger/10"
                          >
                            Rifiuta / Rimuovi
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          <div className="bg-surface border border-line rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-line flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-brand" />
                <h2 className="text-sm font-semibold text-ink">
                  Utenti Approvati, Ruoli Admin & Tesseramento ({members.filter((m) => m.isActive).length})
                </h2>
              </div>
              <span className="text-xs text-ink-muted">
                Super-Admin: <span className="font-mono">{BOOTSTRAPPED_ADMIN_EMAIL}</span>
              </span>
            </div>

            <div className="divide-y divide-line/60">
              {members
                .filter((m) => m.isActive)
                .map((m) => {
                  const isRecordAdmin = adminsList.some((a) => a.uid === m.uid);
                  const isSelf = m.uid === userUid;
                  const priv = privateRecords[m.uid];
                  const memberEmailLower = (priv?.email || '').trim().toLowerCase();
                  const isWhitelisted =
                    Boolean(memberEmailLower) &&
                    adminWhitelist.some((w) => w.email === memberEmailLower);
                  const isMemberSuperAdmin =
                    memberEmailLower === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() ||
                    (isSelf && isSuperAdmin);

                  return (
                    <div key={m.id} className="p-4 flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="text-sm font-semibold text-ink">
                          {m.displayName}{' '}
                          {isSelf && <span className="text-xs font-normal text-accent">(Tu)</span>}
                        </div>
                        <div className="text-xs text-ink-muted">
                          {m.roleLabel} · Approvato ·{' '}
                          {isMemberSuperAdmin
                            ? 'Super-Admin Proprietario'
                            : isWhitelisted
                            ? 'Admin & Back-End (in lista autorizzata)'
                            : isRecordAdmin
                            ? 'Amministratore Back-End'
                            : 'Volontario Collettivo'}
                        </div>
                        {priv && (
                          <div className="text-xs font-mono text-ink-muted flex items-center gap-1.5 pt-1">
                            <Lock className="w-3 h-3 text-accent shrink-0" />
                            <span>
                              {priv.email || '—'} · Tel: {priv.phone || '—'} · Tessera:{' '}
                              {priv.cardNumber || 'non inserita'}
                              {priv.cardExpiry ? ` (scad. ${priv.cardExpiry})` : ''}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {!isSelf && !isMemberSuperAdmin && (
                          <button
                            type="button"
                            onClick={() => handleToggleMemberActive(m)}
                            className="px-3 py-1.5 text-xs font-medium text-ink border border-line rounded-lg hover:bg-canvas"
                          >
                            Sospendi accesso
                          </button>
                        )}
                        {isSuperAdmin && !isSelf && !isMemberSuperAdmin && !isWhitelisted && (
                          <button
                            type="button"
                            onClick={() => handleToggleAdmin(m, isRecordAdmin)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                              isRecordAdmin
                                ? 'text-danger border-danger/30 hover:bg-danger/10'
                                : 'text-brand border-brand/30 hover:bg-brand/5'
                            }`}
                          >
                            {isRecordAdmin ? 'Revoca Admin' : 'Promuovi Admin'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {tab === 'backend' && (
        <div className="space-y-6">
          {/* Firestore Collections Overview */}
          <div className="bg-surface border border-line rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-brand" />
                <h2 className="text-sm font-semibold text-ink">
                  Stato Raccolte Database (Workspace: {WORKSPACE_ID})
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {confirmWipe ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={wiping}
                      onClick={async () => {
                        setWiping(true);
                        try {
                          const colsToClear = [
                            'assemblies',
                            'tasks',
                            'polls',
                            'events',
                            'inventoryItems',
                            'equipment',
                            'cashEntries',
                            'reimbursements',
                            'shoppingItems',
                            'gasCatalog',
                            'gasOrders',
                            'courses',
                            'wikiPages',
                            'externalContacts',
                            'apsMembers',
                            'apsPayments',
                            'apsCommunications',
                            'apsInvoices',
                            'apsAccessLogs',
                            'apsEventRegistrations',
                            'apsPrivateMessages',
                            'apsDocuments',
                            'apsDeadlines',
                          ];
                          for (const colName of colsToClear) {
                            const snap = await getDocs(
                              query(collection(db, colName), where('workspaceId', '==', WORKSPACE_ID), limit(200))
                            );
                            await Promise.all(snap.docs.map((d) => deleteDoc(doc(db, colName, d.id))));
                          }
                          setConfirmWipe(false);
                          onNotify('Tutti i dati operativi sono stati azzerati (il calendario collegato è stato mantenuto).');
                        } catch (err) {
                          handleFirestoreError(err, OperationType.DELETE, 'workspace-reset');
                        } finally {
                          setWiping(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-danger rounded-lg hover:opacity-90"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {wiping ? 'Azzeramento...' : 'Conferma svuotamento totale'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmWipe(false)}
                      className="px-2.5 py-2 text-xs text-ink-muted hover:text-ink"
                    >
                      Annulla
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmWipe(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-danger bg-danger/8 border border-danger/30 rounded-lg hover:bg-danger/15"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Svuota tutti i dati (Spazio vuoto)
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {collectionStats.map((st) => (
                <div key={st.label} className="p-3 rounded-lg border border-line bg-canvas">
                  <div className="text-xs text-ink-muted">{st.label}</div>
                  <div className="text-xl font-semibold font-mono tabular-nums text-ink mt-1">
                    {st.count}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Admin Unlock Controls (Terminal State Override) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-surface border border-line rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-ink">
                Sblocco Verbali Approvati
              </h3>
              <p className="text-xs text-ink-muted">
                I verbali approvati sono bloccati per i volontari: come Admin puoi riaprirli per correzioni.
              </p>
              <div className="divide-y divide-line/60">
                {assemblies.filter((a) => a.status === 'approvato').length === 0 ? (
                  <p className="py-2 text-xs text-ink-muted">Nessun verbale bloccato in stato approvato.</p>
                ) : (
                  assemblies
                    .filter((a) => a.status === 'approvato')
                    .map((asm) => (
                      <div key={asm.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="text-xs font-medium text-ink truncate">
                          {asm.date} · {asm.title}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleUnlockAssembly(asm)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-accent border border-accent/30 rounded-md hover:bg-accent/5 whitespace-nowrap"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          Riapri
                        </button>
                      </div>
                    ))
                )}
              </div>
            </div>

            <div className="bg-surface border border-line rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-ink">
                Sblocco Sondaggi Chiusi
              </h3>
              <p className="text-xs text-ink-muted">
                Riapri un sondaggio asincrono chiuso se serve estendere il tempo di voto.
              </p>
              <div className="divide-y divide-line/60">
                {polls.filter((p) => p.status === 'chiuso').length === 0 ? (
                  <p className="py-2 text-xs text-ink-muted">Nessun sondaggio chiuso.</p>
                ) : (
                  polls
                    .filter((p) => p.status === 'chiuso')
                    .map((poll) => (
                      <div key={poll.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="text-xs font-medium text-ink truncate">{poll.title}</div>
                        <button
                          type="button"
                          onClick={() => handleReopenPoll(poll)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-accent border border-accent/30 rounded-md hover:bg-accent/5 whitespace-nowrap"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          Riapri
                        </button>
                      </div>
                    ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
