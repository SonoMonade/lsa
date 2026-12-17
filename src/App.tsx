import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  BadgeCheck,
  Bike,
  BookOpen,
  Calendar,
  Cloud,
  Database,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Pencil,
  QrCode,
  Search,
  Shield,
  Sprout,
  Tablet,
  UserRound,
  Users,
  UtensilsCrossed,
  Wallet,
  X,
} from 'lucide-react';
import {
  auth,
  clearGoogleAccessToken,
  completeRedirectSignIn,
  db,
  getGoogleAccessToken,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
  subscribeGoogleAccessToken,
} from './firebase';
import {
  fetchSharedGoogleCalendarEvents,
  GoogleCalendarApiError,
  SHARED_GOOGLE_CALENDAR_ID,
  type GoogleCalendarEvent,
} from './utils/googleCalendar';
import {
  CASALE_MAILBOX_EMAIL,
  fetchGmailMessages,
  GmailApiError,
  type GmailMessageSummary,
} from './utils/gmailApi';
import {
  fetchGoogleTasks,
  GoogleTasksApiError,
  type GoogleTaskItem,
  type GoogleTaskList,
} from './utils/googleTasksApi';
import type {
  ApsAccessLog,
  ApsCommunication,
  ApsDeadline,
  ApsDocumentItem,
  ApsEventRegistration,
  ApsInvoice,
  ApsMember,
  ApsPayment,
  ApsPrivateMessage,
  Assembly,
  AuditLogItem,
  CasaleEvent,
  CashEntry,
  CircleId,
  CloudSnapshot,
  CourseItem,
  EquipmentItem,
  ExternalContact,
  GasOrder,
  GasProduct,
  InventoryItem,
  Member,
  NavSection,
  PersonalPagePrefs,
  PollItem,
  ReimbursementItem,
  ShoppingItem,
  TaskItem,
  WikiPage,
  WorkspaceSettings,
} from './types';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  CIRCLES,
  DEFAULT_APS_CONFIG,
  DEFAULT_NAV_LABELS,
  DEFAULT_PERSONAL_PREFS,
  DEFAULT_SETTINGS,
  getCircleShort,
  getNavLabel,
  syncActiveSettings,
  WORKSPACE_ID,
} from './types';
import { OverviewView } from './components/OverviewView';
import { PersonalPageView } from './components/PersonalPageView';
import { GovernanceView } from './components/GovernanceView';
import { SpacesView } from './components/SpacesView';
import { ApsSuiteView } from './components/ApsSuiteView';
import { PublicEnrollmentView } from './components/PublicEnrollmentView';
import { PublicEventRegView } from './components/PublicEventRegView';
import { InventoryView } from './components/InventoryView';
import { EconomyView } from './components/EconomyView';
import { SovereigntyView, WikiView } from './components/WikiAndSovereigntyView';
import { AdminView } from './components/AdminView';
import { KioskModeView } from './components/KioskModeView';
import { UniversalSearchModal } from './components/UniversalSearchModal';
import { CloudSaveModal } from './components/CloudSaveModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import {
  getEmptyWorkspaceData,
  GUEST_UID,
  loadGuestModeFlag,
  loadGuestName,
  loadSessionUnlocked,
  saveGuestModeFlag,
  saveGuestName,
  saveSessionUnlocked,
} from './utils/guestWorkspace';

const BASE_NAV_ITEMS: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'personal', label: 'La Mia Pagina', icon: UserRound },
  { id: 'overview', label: 'Quadro Operativo', icon: LayoutDashboard },
  { id: 'governance', label: 'Governance & Assemblee', icon: Users },
  { id: 'spaces', label: 'Spazi, Calendario & Turni', icon: Calendar },
  { id: 'aps', label: 'APS, Soci & RUNTS', icon: BadgeCheck },
  { id: 'inventory', label: 'Magazzino QR & Prestiti', icon: Package },
  { id: 'economy', label: 'Cassa, Rimborsi & GAS', icon: Wallet },
  { id: 'wiki', label: 'Manuale Casale & Archivio', icon: BookOpen },
  { id: 'sovereignty', label: 'Backup & Log Modifiche', icon: Database },
];

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [sessionUnlocked, setSessionUnlocked] = useState<boolean>(() => loadSessionUnlocked());
  const [guestMode, setGuestMode] = useState<boolean>(() => loadGuestModeFlag());
  const [guestName, setGuestName] = useState<string>(() => loadGuestName());
  const [guestNameInput, setGuestNameInput] = useState<string>('');
  const [memberReady, setMemberReady] = useState(false);
  const [memberApproved, setMemberApproved] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authError, setAuthError] = useState('');

  const [settings, setSettings] = useState<WorkspaceSettings>(DEFAULT_SETTINGS);
  const [section, setSection] = useState<NavSection>('overview');
  const [adminInitialTab, setAdminInitialTab] = useState<'theme' | 'labels' | 'users' | 'backend'>('theme');
  const [activeCircle, setActiveCircle] = useState<CircleId | 'all'>('all');
  const [kioskMode, setKioskMode] = useState(false);
  const [enrollmentMode, setEnrollmentMode] = useState(() =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('iscrizione') === '1'
  );
  const [eventRegId, setEventRegId] = useState<string | null>(() =>
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('evento') : null
  );
  const [searchOpen, setSearchOpen] = useState(false);
  const [cloudModalOpen, setCloudModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState('');

  // Collective Firestore state
  const [members, setMembers] = useState<Member[]>([]);
  const [contacts, setContacts] = useState<ExternalContact[]>([]);
  const [assemblies, setAssemblies] = useState<Assembly[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [polls, setPolls] = useState<PollItem[]>([]);
  const [events, setEvents] = useState<CasaleEvent[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [equipment, setEquipment] = useState<EquipmentItem[]>([]);
  const [cashEntries, setCashEntries] = useState<CashEntry[]>([]);
  const [reimbursements, setReimbursements] = useState<ReimbursementItem[]>([]);
  const [shoppingItems, setShoppingItems] = useState<ShoppingItem[]>([]);
  const [gasCatalog, setGasCatalog] = useState<GasProduct[]>([]);
  const [gasOrders, setGasOrders] = useState<GasOrder[]>([]);
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [wikiPages, setWikiPages] = useState<WikiPage[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [apsMembers, setApsMembers] = useState<ApsMember[]>([]);
  const [apsPayments, setApsPayments] = useState<ApsPayment[]>([]);
  const [apsCommunications, setApsCommunications] = useState<ApsCommunication[]>([]);
  const [apsInvoices, setApsInvoices] = useState<ApsInvoice[]>([]);
  const [apsAccessLogs, setApsAccessLogs] = useState<ApsAccessLog[]>([]);
  const [apsEventRegistrations, setApsEventRegistrations] = useState<ApsEventRegistration[]>([]);
  const [apsPrivateMessages, setApsPrivateMessages] = useState<ApsPrivateMessage[]>([]);
  const [apsDocuments, setApsDocuments] = useState<ApsDocumentItem[]>([]);
  const [apsDeadlines, setApsDeadlines] = useState<ApsDeadline[]>([]);
  const [cloudSnapshots, setCloudSnapshots] = useState<CloudSnapshot[]>([]);

  // Shared Google Calendar live state (OAuth token kept strictly in memory via firebase.ts; synced events cached in Firestore calendarSync/shared)
  const [googleAccessToken, setGoogleAccessToken] = useState<string | null>(() => getGoogleAccessToken());
  const [googleEvents, setGoogleEvents] = useState<GoogleCalendarEvent[]>([]);
  const [googleCalLinkedOnce, setGoogleCalLinkedOnce] = useState(false);
  const [googleCalLoading, setGoogleCalLoading] = useState(false);
  const [googleCalError, setGoogleCalError] = useState<string | null>(null);

  // Personal Page customization preferences (strictly private per user in memberPersonal/{uid})
  const [personalPrefs, setPersonalPrefs] = useState<PersonalPagePrefs>({
    ...DEFAULT_PERSONAL_PREFS,
    ownerId: '',
  });
  const [landingAppliedForUid, setLandingAppliedForUid] = useState<string | null>(null);

  // Live Gmail state for info@lsacentocelle.it (OAuth token strictly in memory; zero emails stored in Firestore)
  const [gmailMessages, setGmailMessages] = useState<GmailMessageSummary[]>([]);
  const [gmailConnectedEmail, setGmailConnectedEmail] = useState('');
  const [gmailLoading, setGmailLoading] = useState(false);
  const [gmailError, setGmailError] = useState<string | null>(null);
  const [gmailFilterMode, setGmailFilterMode] = useState<'casale' | 'unread' | 'inbox'>('casale');

  // Live Google Tasks state (OAuth token strictly in memory; zero tasks cached in storage)
  const [googleTaskLists, setGoogleTaskLists] = useState<GoogleTaskList[]>([]);
  const [googleTasks, setGoogleTasks] = useState<GoogleTaskItem[]>([]);
  const [selectedGoogleTaskListId, setSelectedGoogleTaskListId] = useState<string>('');
  const [googleTasksIncludeCompleted, setGoogleTasksIncludeCompleted] = useState(false);
  const [googleTasksLoading, setGoogleTasksLoading] = useState(false);
  const [googleTasksError, setGoogleTasksError] = useState<string | null>(null);

  const closeEnrollmentMode = () => {
    setEnrollmentMode(false);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('iscrizione')) {
        url.searchParams.delete('iscrizione');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
    }
  };

  const closeEventRegMode = () => {
    setEventRegId(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('evento')) {
        url.searchParams.delete('evento');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
    }
  };

  const applyThemeTokens = (next: WorkspaceSettings) => {
    syncActiveSettings(next);
    const root = document.documentElement.style;
    root.setProperty('--brand-primary', next.primaryColor || DEFAULT_SETTINGS.primaryColor);
    root.setProperty('--brand-primary-text', next.primaryTextColor || DEFAULT_SETTINGS.primaryTextColor);
    root.setProperty('--brand-secondary', next.secondaryColor || DEFAULT_SETTINGS.secondaryColor);
    root.setProperty('--brand-hero-bg', next.heroBgColor || DEFAULT_SETTINGS.heroBgColor);
    root.setProperty('--brand-bg', next.backgroundColor || DEFAULT_SETTINGS.backgroundColor);
    root.setProperty('--brand-surface', next.surfaceColor || DEFAULT_SETTINGS.surfaceColor);
    root.setProperty('--brand-sidebar', next.sidebarColor || DEFAULT_SETTINGS.sidebarColor);
    root.setProperty('--brand-text', next.textPrimaryColor || DEFAULT_SETTINGS.textPrimaryColor);
    root.setProperty('--brand-text-muted', next.textMutedColor || DEFAULT_SETTINGS.textMutedColor);
    root.setProperty('--brand-border', next.borderColor || DEFAULT_SETTINGS.borderColor);
    root.setProperty('--brand-danger', next.dangerColor || DEFAULT_SETTINGS.dangerColor);
    root.setProperty('--brand-warning', next.warningColor || DEFAULT_SETTINGS.warningColor);
    document.title = `${next.appName || DEFAULT_SETTINGS.appName} — Gestionale Operativo`;
  };

  useEffect(() => {
    applyThemeTokens(settings);
  }, [settings]);

  const notify = (msg: string) => {
    setToast(msg);
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // Scroll cleanly to top whenever switching main section
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [section]);

  // Ctrl+K / Cmd+K global shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Notify gently when a Guest attempts a cloud write
  useEffect(() => {
    const onGuestWrite = () => {
      setToast("Modalità Ospite: tocca 'Salva Online' per accedere con Google e salvare nel Cloud.");
    };
    window.addEventListener('lsa-guest-write-blocked', onGuestWrite);
    return () => window.removeEventListener('lsa-guest-write-blocked', onGuestWrite);
  }, []);

  // Subscribe to in-memory Google OAuth access token changes
  useEffect(() => {
    return subscribeGoogleAccessToken((nextToken) => {
      setGoogleAccessToken(nextToken);
    });
  }, []);

  // Auth listener, automatic collective membership & admin verification
  useEffect(() => {
    completeRedirectSignIn();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      setMemberReady(false);
      setMemberApproved(false);
      setIsAdmin(false);
      if (!nextUser) {
        clearGoogleAccessToken();
        setGoogleEvents([]);
        setGoogleCalError(null);
        setGmailMessages([]);
        setGmailConnectedEmail('');
        setGmailError(null);
        setGoogleTaskLists([]);
        setGoogleTasks([]);
        setSelectedGoogleTaskListId('');
        setGoogleTasksError(null);
        setPersonalPrefs({ ...DEFAULT_PERSONAL_PREFS, ownerId: '' });
        setLandingAppliedForUid(null);
        return;
      }

      // Signed in with Google -> exit Guest Mode automatically
      setGuestMode(false);
      saveGuestModeFlag(false);

      try {
        const lowerEmail = (nextUser.email || '').trim().toLowerCase();
        let userIsAdmin = lowerEmail === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
        if (!userIsAdmin) {
          const adminSnap = await getDoc(doc(db, 'admins', nextUser.uid));
          userIsAdmin = adminSnap.exists();
        }
        if (!userIsAdmin && lowerEmail) {
          try {
            const whitelistSnap = await getDoc(doc(db, 'adminWhitelist', lowerEmail));
            userIsAdmin = whitelistSnap.exists();
          } catch {
            // Non-blocking if email is not in whitelist
          }
        }
        setIsAdmin(userIsAdmin);

        const ref = doc(db, 'members', nextUser.uid);
        const snap = await getDoc(ref);
        if (!snap.exists()) {
          await setDoc(ref, {
            uid: nextUser.uid,
            displayName: (nextUser.displayName || nextUser.email?.split('@')[0] || 'Volontario').slice(0, 80),
            circle: 'assemblea',
            roleLabel: userIsAdmin ? 'Amministratore' : 'In attesa di approvazione',
            skills: [],
            isActive: userIsAdmin,
            workspaceId: WORKSPACE_ID,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setMemberApproved(userIsAdmin);
        } else {
          const data = snap.data() as Partial<Member>;
          setMemberApproved(userIsAdmin || Boolean(data.isActive));
        }

        // Save user's Google email in isolated PII doc so Admins can verify who requested access
        try {
          const privRef = doc(db, 'memberPrivate', nextUser.uid);
          const privSnap = await getDoc(privRef);
          if (!privSnap.exists()) {
            await setDoc(privRef, {
              ownerId: nextUser.uid,
              email: (nextUser.email || '').slice(0, 120),
              phone: '',
              cardNumber: '',
              cardExpiry: '',
              emergencyNote: '',
              updatedAt: serverTimestamp(),
            });
          }
        } catch {
          // Non-blocking: private record can also be created later from profile/admin
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `members/${nextUser.uid}`);
      } finally {
        setMemberReady(true);
      }
    });
    return unsub;
  }, []);

  // Load events from the shared Google Calendar whenever an in-memory access token is active
  // and persist the non-secret event snapshot to Firestore so it stays visible without reconnecting every time
  const refreshGoogleCalendar = async (tokenOverride?: string | null) => {
    const activeToken = tokenOverride ?? googleAccessToken;
    if (!activeToken) return;
    setGoogleCalLoading(true);
    setGoogleCalError(null);
    try {
      const items = await fetchSharedGoogleCalendarEvents(activeToken);
      setGoogleEvents(items);
      setGoogleCalLinkedOnce(true);
      if (auth.currentUser && (memberApproved || isAdmin)) {
        try {
          const compactEvents = items.slice(0, 150).map((ev) => ({
            id: ev.id,
            summary: ev.summary.slice(0, 160),
            description: ev.description.slice(0, 400),
            location: ev.location.slice(0, 140),
            htmlLink: ev.htmlLink.slice(0, 300),
            date: ev.date,
            startTime: ev.startTime,
            endTime: ev.endTime,
            isAllDay: ev.isAllDay,
            startIso: ev.startIso,
            endIso: ev.endIso,
            status: ev.status,
          }));
          await setDoc(doc(db, 'calendarSync', 'shared'), {
            calendarId: SHARED_GOOGLE_CALENDAR_ID,
            events: compactEvents,
            syncedByName: (
              auth.currentUser.displayName ||
              auth.currentUser.email?.split('@')[0] ||
              'Volontario'
            ).slice(0, 80),
            workspaceId: WORKSPACE_ID,
            updatedBy: auth.currentUser.uid,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Non-blocking: live events are already rendered in memory
        }
      }
    } catch (err) {
      if (err instanceof GoogleCalendarApiError && err.status === 401) {
        clearGoogleAccessToken();
        setGoogleCalError(err.message);
      } else {
        setGoogleCalError(
          err instanceof Error ? err.message : 'Errore nel caricamento di Google Calendar.'
        );
      }
    } finally {
      setGoogleCalLoading(false);
    }
  };

  useEffect(() => {
    if (!googleAccessToken) return;
    void refreshGoogleCalendar(googleAccessToken);
  }, [googleAccessToken, memberApproved, isAdmin]);

  // Load live Gmail messages for info@lsacentocelle.it whenever an in-memory Google token is active
  const refreshGmail = async (
    tokenOverride?: string | null,
    filterOverride?: 'casale' | 'unread' | 'inbox',
    searchQuery?: string
  ) => {
    const activeToken = tokenOverride ?? googleAccessToken;
    if (!activeToken) return;
    const activeFilter = filterOverride ?? gmailFilterMode;
    setGmailLoading(true);
    setGmailError(null);
    try {
      const { connectedEmail, messages } = await fetchGmailMessages(activeToken, {
        filterMode: activeFilter,
        mailboxAddress: personalPrefs.mailboxAddress || CASALE_MAILBOX_EMAIL,
        searchQuery,
        maxResults: 18,
      });
      if (connectedEmail) setGmailConnectedEmail(connectedEmail);
      setGmailMessages(messages);
    } catch (err) {
      if (err instanceof GmailApiError && err.status === 401) {
        clearGoogleAccessToken();
        setGmailMessages([]);
        setGmailConnectedEmail('');
        setGmailError(err.message);
      } else {
        setGmailError(
          err instanceof Error
            ? err.message
            : `Impossibile caricare le email di ${CASALE_MAILBOX_EMAIL}.`
        );
      }
    } finally {
      setGmailLoading(false);
    }
  };

  useEffect(() => {
    if (!googleAccessToken) {
      setGmailMessages([]);
      setGmailConnectedEmail('');
      return;
    }
    void refreshGmail(googleAccessToken, gmailFilterMode);
  }, [googleAccessToken, gmailFilterMode]);

  // Load live Google Tasks whenever an in-memory Google access token is active
  const refreshGoogleTasks = async (
    tokenOverride?: string | null,
    listIdOverride?: string,
    includeCompletedOverride?: boolean
  ) => {
    const activeToken = tokenOverride ?? googleAccessToken;
    if (!activeToken) return;
    setGoogleTasksLoading(true);
    setGoogleTasksError(null);
    try {
      const result = await fetchGoogleTasks(activeToken, {
        taskListId: listIdOverride ?? (selectedGoogleTaskListId || undefined),
        includeCompleted: includeCompletedOverride ?? googleTasksIncludeCompleted,
        maxResults: 50,
      });
      setGoogleTaskLists(result.lists);
      if (result.activeListId && result.activeListId !== selectedGoogleTaskListId) {
        setSelectedGoogleTaskListId(result.activeListId);
      }
      setGoogleTasks(result.tasks);
    } catch (err) {
      if (err instanceof GoogleTasksApiError && err.status === 401) {
        clearGoogleAccessToken();
        setGoogleTaskLists([]);
        setGoogleTasks([]);
        setGoogleTasksError(err.message);
      } else {
        setGoogleTasksError(
          err instanceof Error
            ? err.message
            : 'Impossibile caricare gli elenchi di Google Tasks.'
        );
      }
    } finally {
      setGoogleTasksLoading(false);
    }
  };

  useEffect(() => {
    if (!googleAccessToken) {
      setGoogleTaskLists([]);
      setGoogleTasks([]);
      return;
    }
    void refreshGoogleTasks(
      googleAccessToken,
      selectedGoogleTaskListId || undefined,
      googleTasksIncludeCompleted
    );
  }, [googleAccessToken, selectedGoogleTaskListId, googleTasksIncludeCompleted]);

  // Guest Mode starts completely empty (no pre-inserted data)
  useEffect(() => {
    if (user || !guestMode) return;
    const empty = getEmptyWorkspaceData();
    setMembers(empty.members);
    setContacts(empty.contacts);
    setAssemblies(empty.assemblies);
    setTasks(empty.tasks);
    setPolls(empty.polls);
    setEvents(empty.events);
    setInventory(empty.inventory);
    setEquipment(empty.equipment);
    setCashEntries(empty.cashEntries);
    setReimbursements(empty.reimbursements);
    setShoppingItems(empty.shoppingItems);
    setGasCatalog(empty.gasCatalog);
    setGasOrders(empty.gasOrders);
    setCourses(empty.courses);
    setWikiPages(empty.wikiPages);
    setAuditLogs([]);
    setApsMembers(empty.apsMembers);
    setApsPayments(empty.apsPayments);
    setApsCommunications([]);
    setApsInvoices([]);
    setApsAccessLogs([]);
    setApsEventRegistrations([]);
    setApsPrivateMessages([]);
    setApsDocuments([]);
    setApsDeadlines(empty.apsDeadlines);
    setCloudSnapshots([]);
  }, [user, guestMode]);

  // Real-time workspace branding/theme settings listener
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !uid) return;
    const unsub = onSnapshot(
      doc(db, 'settings', 'workspace'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as WorkspaceSettings;
          setSettings({
            ...DEFAULT_SETTINGS,
            ...data,
            circleLabels: data.circleLabels || {},
            spaceLabels: data.spaceLabels || {},
            fundLabels: data.fundLabels || {},
            navLabels: data.navLabels || {},
            apsConfig: {
              ...DEFAULT_APS_CONFIG,
              ...(data.apsConfig || {}),
            },
          });
        } else {
          setSettings(DEFAULT_SETTINGS);
        }
      },
      (error) => handleFirestoreError(error, OperationType.GET, 'settings/workspace')
    );
    return unsub;
  }, [authReady, uid]);

  // Real-time approval watcher on current user's member document (auto-unlocks as soon as Admin approves)
  useEffect(() => {
    if (!authReady || !uid || !memberReady) return;
    if (isAdmin) {
      setMemberApproved(true);
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'members', uid),
      (snap) => {
        if (snap.exists()) {
          setMemberApproved(Boolean((snap.data() as Partial<Member>).isActive));
        } else {
          setMemberApproved(false);
        }
      },
      (error) => handleFirestoreError(error, OperationType.GET, `members/${uid}`)
    );
    return unsub;
  }, [authReady, uid, memberReady, isAdmin]);

  // Real-time private Personal Page preferences listener (memberPersonal/{uid})
  useEffect(() => {
    if (!authReady || !uid || !memberReady || (!memberApproved && !isAdmin)) {
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'memberPersonal', uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<PersonalPagePrefs>;
          const merged: PersonalPagePrefs = {
            ...DEFAULT_PERSONAL_PREFS,
            ...data,
            ownerId: uid,
            pinnedShortcuts: Array.isArray(data.pinnedShortcuts)
              ? data.pinnedShortcuts
              : DEFAULT_PERSONAL_PREFS.pinnedShortcuts,
          };
          setPersonalPrefs(merged);
          if (landingAppliedForUid !== uid) {
            setLandingAppliedForUid(uid);
            if (merged.defaultLanding === 'personal') {
              setSection('personal');
            }
          }
        } else {
          setPersonalPrefs({ ...DEFAULT_PERSONAL_PREFS, ownerId: uid });
          if (landingAppliedForUid !== uid) {
            setLandingAppliedForUid(uid);
          }
        }
      },
      () => {
        // Non-blocking: default personal prefs remain active
      }
    );
    return unsub;
  }, [authReady, uid, memberReady, memberApproved, isAdmin, landingAppliedForUid]);

  // One-time silent cleanup of any legacy fictitious seed-* demo documents when Admin opens the app
  useEffect(() => {
    if (!authReady || !uid || !memberReady || !isAdmin) return;
    const PURGE_FLAG = 'lsa_legacy_seed_purged_v1';
    try {
      if (localStorage.getItem(PURGE_FLAG) === '1') return;
    } catch {
      // ignore storage restrictions
    }
    const legacySeedDocs: [string, string][] = [
      ['assemblies', 'seed-assemblea-1'],
      ['events', 'seed-evento-biosteria'],
      ['events', 'seed-evento-mercato'],
      ['inventoryItems', 'seed-inv-birra'],
      ['inventoryItems', 'seed-inv-mozzarella'],
      ['equipment', 'seed-eq-audio'],
      ['cashEntries', 'seed-cash-1'],
      ['gasCatalog', 'seed-gas-olio'],
      ['wikiPages', 'seed-wiki-apertura'],
      ['wikiPages', 'seed-wiki-spina'],
    ];
    void (async () => {
      try {
        await Promise.all(
          legacySeedDocs.map(async ([colName, docId]) => {
            try {
              await deleteDoc(doc(db, colName, docId));
            } catch {
              // Ignore if document does not exist
            }
          })
        );
        try {
          localStorage.setItem(PURGE_FLAG, '1');
        } catch {
          // ignore
        }
      } catch {
        // ignore non-critical cleanup errors
      }
    })();
  }, [authReady, uid, memberReady, isAdmin]);

  // Real-time collective listeners (only attached once Admin or approved collective member)
  useEffect(() => {
    if (!authReady || !uid || !memberReady || !memberApproved) {
      if (!guestMode) {
        setMembers([]);
        setContacts([]);
        setAssemblies([]);
        setTasks([]);
        setPolls([]);
        setEvents([]);
        setInventory([]);
        setEquipment([]);
        setCashEntries([]);
        setReimbursements([]);
        setShoppingItems([]);
        setGasCatalog([]);
        setGasOrders([]);
        setCourses([]);
        setWikiPages([]);
        setAuditLogs([]);
      }
      return;
    }

    const sub = <T,>(colName: string, setter: React.Dispatch<React.SetStateAction<T[]>>, maxDocs = 60) => {
      const q = query(
        collection(db, colName),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(maxDocs)
      );
      return onSnapshot(
        q,
        (snap) => {
          setter(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) } as T)));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, colName)
      );
    };

    const unsubs = [
      sub<Member>('members', setMembers, 80),
      sub<ExternalContact>('externalContacts', setContacts, 60),
      sub<Assembly>('assemblies', setAssemblies, 40),
      sub<TaskItem>('tasks', setTasks, 80),
      sub<PollItem>('polls', setPolls, 30),
      sub<CasaleEvent>('events', setEvents, 80),
      sub<InventoryItem>('inventoryItems', setInventory, 100),
      sub<EquipmentItem>('equipment', setEquipment, 80),
      sub<CashEntry>('cashEntries', setCashEntries, 100),
      sub<ReimbursementItem>('reimbursements', setReimbursements, 60),
      sub<ShoppingItem>('shoppingItems', setShoppingItems, 100),
      sub<GasProduct>('gasCatalog', setGasCatalog, 80),
      sub<GasOrder>('gasOrders', setGasOrders, 100),
      sub<CourseItem>('courses', setCourses, 40),
      sub<WikiPage>('wikiPages', setWikiPages, 60),
      sub<AuditLogItem>('auditLogs', setAuditLogs, 40),
      onSnapshot(
        doc(db, 'calendarSync', 'shared'),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data() as { events?: GoogleCalendarEvent[] };
            setGoogleCalLinkedOnce(true);
            if (!getGoogleAccessToken() && Array.isArray(data.events)) {
              setGoogleEvents(data.events);
            }
          }
        },
        () => {
          // Non-blocking: live token fetch works even if cache doc doesn't exist yet
        }
      ),
    ];

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, uid, memberReady, memberApproved, guestMode]);

  // PII-isolated APS / RUNTS listeners (admins see all workspace records; approved members see only their own)
  useEffect(() => {
    if (!authReady || !uid || !memberReady || !memberApproved) {
      if (!guestMode) {
        setApsMembers([]);
        setApsPayments([]);
        setApsCommunications([]);
        setApsInvoices([]);
        setApsAccessLogs([]);
        setApsEventRegistrations([]);
        setApsPrivateMessages([]);
        setApsDocuments([]);
        setApsDeadlines([]);
        setCloudSnapshots([]);
      }
      return;
    }

    const unsubs: (() => void)[] = [];

    const membersQuery = isAdmin
      ? query(collection(db, 'apsMembers'), where('workspaceId', '==', WORKSPACE_ID), limit(150))
      : query(
          collection(db, 'apsMembers'),
          where('workspaceId', '==', WORKSPACE_ID),
          where('ownerUid', '==', uid),
          limit(10)
        );

    unsubs.push(
      onSnapshot(
        membersQuery,
        (snap) => {
          setApsMembers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ApsMember, 'id'>) })));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'apsMembers')
      )
    );

    const paymentsQuery = isAdmin
      ? query(collection(db, 'apsPayments'), where('workspaceId', '==', WORKSPACE_ID), limit(150))
      : query(
          collection(db, 'apsPayments'),
          where('workspaceId', '==', WORKSPACE_ID),
          where('memberOwnerUid', '==', uid),
          limit(30)
        );

    unsubs.push(
      onSnapshot(
        paymentsQuery,
        (snap) => {
          setApsPayments(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ApsPayment, 'id'>) })));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'apsPayments')
      )
    );

    const eventRegsQuery = isAdmin
      ? query(collection(db, 'apsEventRegistrations'), where('workspaceId', '==', WORKSPACE_ID), limit(150))
      : query(
          collection(db, 'apsEventRegistrations'),
          where('workspaceId', '==', WORKSPACE_ID),
          where('ownerUid', '==', uid),
          limit(30)
        );

    unsubs.push(
      onSnapshot(
        eventRegsQuery,
        (snap) => {
          setApsEventRegistrations(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ApsEventRegistration, 'id'>) }))
          );
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'apsEventRegistrations')
      )
    );

    const privateMsgsQuery = isAdmin
      ? query(collection(db, 'apsPrivateMessages'), where('workspaceId', '==', WORKSPACE_ID), limit(150))
      : query(
          collection(db, 'apsPrivateMessages'),
          where('workspaceId', '==', WORKSPACE_ID),
          where('threadOwnerUid', '==', uid),
          limit(60)
        );

    unsubs.push(
      onSnapshot(
        privateMsgsQuery,
        (snap) => {
          setApsPrivateMessages(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ApsPrivateMessage, 'id'>) }))
          );
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'apsPrivateMessages')
      )
    );

    const docsQuery = isAdmin
      ? query(collection(db, 'apsDocuments'), where('workspaceId', '==', WORKSPACE_ID), limit(120))
      : query(
          collection(db, 'apsDocuments'),
          where('workspaceId', '==', WORKSPACE_ID),
          where('docType', '==', 'documento_socio'),
          where('memberOwnerUid', '==', uid),
          limit(30)
        );

    unsubs.push(
      onSnapshot(
        docsQuery,
        (snap) => {
          setApsDocuments(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ApsDocumentItem, 'id'>) }))
          );
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'apsDocuments')
      )
    );

    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'apsCommunications'), where('workspaceId', '==', WORKSPACE_ID), limit(60)),
          (snap) => {
            setApsCommunications(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ApsCommunication, 'id'>) }))
            );
          },
          (error) => handleFirestoreError(error, OperationType.LIST, 'apsCommunications')
        ),
        onSnapshot(
          query(collection(db, 'apsInvoices'), where('workspaceId', '==', WORKSPACE_ID), limit(100)),
          (snap) => {
            setApsInvoices(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ApsInvoice, 'id'>) }))
            );
          },
          (error) => handleFirestoreError(error, OperationType.LIST, 'apsInvoices')
        ),
        onSnapshot(
          query(collection(db, 'apsAccessLogs'), where('workspaceId', '==', WORKSPACE_ID), limit(120)),
          (snap) => {
            setApsAccessLogs(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ApsAccessLog, 'id'>) }))
            );
          },
          (error) => handleFirestoreError(error, OperationType.LIST, 'apsAccessLogs')
        ),
        onSnapshot(
          query(collection(db, 'apsDeadlines'), where('workspaceId', '==', WORKSPACE_ID), limit(80)),
          (snap) => {
            setApsDeadlines(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ApsDeadline, 'id'>) }))
            );
          },
          (error) => handleFirestoreError(error, OperationType.LIST, 'apsDeadlines')
        )
      );
    } else {
      setApsCommunications([]);
      setApsInvoices([]);
      setApsAccessLogs([]);
      setApsDeadlines([]);
    }

    const snapshotsQuery = isAdmin
      ? query(collection(db, 'cloudSnapshots'), where('workspaceId', '==', WORKSPACE_ID), limit(30))
      : query(
          collection(db, 'cloudSnapshots'),
          where('workspaceId', '==', WORKSPACE_ID),
          where('ownerUid', '==', uid),
          limit(20)
        );

    unsubs.push(
      onSnapshot(
        snapshotsQuery,
        (snap) => {
          setCloudSnapshots(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CloudSnapshot, 'id'>) }))
          );
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'cloudSnapshots')
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, uid, memberReady, memberApproved, isAdmin, guestMode]);

  const handleLogin = async (forceAccountSwitch = false) => {
    setAuthError('');
    try {
      if (forceAccountSwitch && auth.currentUser) {
        await signOutUser();
      }
      const res = await signInWithGoogle();
      if (res?.user) {
        setSessionUnlocked(true);
        saveSessionUnlocked(true);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Accesso non riuscito.');
    }
  };

  const handleConnectGoogleCalendar = async () => {
    setAuthError('');
    setGoogleCalError(null);
    try {
      const res = await signInWithGoogle();
      if (res?.user) {
        setSessionUnlocked(true);
        saveSessionUnlocked(true);
        const token = getGoogleAccessToken();
        if (token) {
          notify('Google Calendar collegato e sincronizzato.');
        } else {
          setGoogleCalError('Accesso completato, ma manca il consenso al calendario Google. Riprova concedendo il permesso.');
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Collegamento a Google Calendar annullato o bloccato.';
      setGoogleCalError(msg);
      notify('Collegamento Google Calendar non completato.');
    }
  };

  const handleConnectGmail = async (loginHint: string = CASALE_MAILBOX_EMAIL) => {
    setAuthError('');
    setGmailError(null);
    try {
      const res = await signInWithGoogle(loginHint);
      if (res?.user) {
        setSessionUnlocked(true);
        saveSessionUnlocked(true);
        const token = getGoogleAccessToken();
        if (token) {
          notify(`Casella Gmail (${loginHint || res.user.email}) collegata.`);
          void refreshGmail(token, gmailFilterMode);
        } else {
          setGmailError(
            'Accesso completato, ma manca il permesso Gmail. Riprova spuntando l’accesso alla posta.'
          );
        }
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : `Collegamento a ${CASALE_MAILBOX_EMAIL} non completato.`;
      setGmailError(msg);
      notify('Collegamento Gmail non completato.');
    }
  };

  const handleConnectGoogleTasks = async () => {
    setAuthError('');
    setGoogleTasksError(null);
    try {
      const res = await signInWithGoogle();
      if (res?.user) {
        setSessionUnlocked(true);
        saveSessionUnlocked(true);
        const token = getGoogleAccessToken();
        if (token) {
          notify('Google Tasks collegato e sincronizzato.');
          void refreshGoogleTasks(token, selectedGoogleTaskListId || undefined, googleTasksIncludeCompleted);
        } else {
          setGoogleTasksError(
            'Accesso completato, ma manca il permesso Google Tasks. Riprova concedendo l’accesso alle attività.'
          );
        }
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Collegamento a Google Tasks non completato.';
      setGoogleTasksError(msg);
      notify('Collegamento Google Tasks non completato.');
    }
  };

  const handleSavePersonalPrefs = async (
    next: Omit<PersonalPagePrefs, 'ownerId' | 'updatedAt'>
  ) => {
    const cleanPayload: PersonalPagePrefs = {
      ...DEFAULT_PERSONAL_PREFS,
      ...next,
      ownerId: user?.uid || GUEST_UID,
    };
    setPersonalPrefs(cleanPayload);
    if (!user) {
      notify('Preferenze salvate nella sessione locale.');
      return;
    }
    try {
      await setDoc(doc(db, 'memberPersonal', user.uid), {
        ownerId: user.uid,
        customTitle:
          cleanPayload.customTitle.trim().slice(0, 80) || DEFAULT_PERSONAL_PREFS.customTitle,
        customSubtitle: cleanPayload.customSubtitle.trim().slice(0, 140),
        accentTheme: cleanPayload.accentTheme,
        defaultLanding: cleanPayload.defaultLanding,
        mailboxAddress:
          cleanPayload.mailboxAddress.trim().slice(0, 120) || CASALE_MAILBOX_EMAIL,
        showMailWidget: cleanPayload.showMailWidget,
        showCalendarWidget: cleanPayload.showCalendarWidget,
        showTasksWidget: cleanPayload.showTasksWidget,
        showShiftsWidget: cleanPayload.showShiftsWidget,
        showShoppingWidget: cleanPayload.showShoppingWidget,
        showNotesWidget: cleanPayload.showNotesWidget,
        personalNotes: cleanPayload.personalNotes.slice(0, 4000),
        pinnedShortcuts: cleanPayload.pinnedShortcuts.slice(0, 10),
        updatedAt: serverTimestamp(),
      });
      notify('La Mia Pagina personalizzata e salvata.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `memberPersonal/${user.uid}`);
    }
  };

  const handleContinueExistingAccount = () => {
    setSessionUnlocked(true);
    saveSessionUnlocked(true);
  };

  const handleEnterAsGuest = async () => {
    if (auth.currentUser) {
      await signOutUser();
    }
    const clean = guestNameInput.trim().slice(0, 60) || 'Ospite';
    setGuestName(clean);
    saveGuestName(clean);
    setGuestMode(true);
    saveGuestModeFlag(true);
    setSessionUnlocked(true);
    saveSessionUnlocked(true);
    notify(`Accesso come ${clean} (spazio vuoto).`);
  };

  const handleExitSession = async () => {
    if (user) {
      await signOutUser();
    }
    setGuestMode(false);
    saveGuestModeFlag(false);
    setSessionUnlocked(false);
    saveSessionUnlocked(false);
    setMobileMenuOpen(false);
  };

  const buildSnapshotPayload = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      workspaceId: WORKSPACE_ID,
      appName: settings.appName,
      counts: {
        assemblies: assemblies.length,
        tasks: tasks.length,
        events: events.length,
        inventory: inventory.length,
        equipment: equipment.length,
        cashEntries: cashEntries.length,
        courses: courses.length,
        wikiPages: wikiPages.length,
      },
      assemblies,
      tasks,
      polls,
      events,
      inventory,
      equipment,
      cashEntries,
      reimbursements,
      gasCatalog,
      gasOrders,
      courses,
      wikiPages,
    };
    const itemCount =
      assemblies.length +
      tasks.length +
      polls.length +
      events.length +
      inventory.length +
      equipment.length +
      cashEntries.length +
      courses.length +
      wikiPages.length;
    const summary = `${assemblies.length} assemblee · ${events.length} eventi · ${tasks.length} compiti · ${inventory.length} magazzino`;
    return {
      json: JSON.stringify(payload, null, 2),
      summary,
      itemCount,
    };
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
        <div className="text-sm text-ink-muted">Avvio gestionale {settings.appName}...</div>
      </div>
    );
  }

  // Dedicated 24/7 APS Online Enrollment Portal (via ?iscrizione=1 link or QR code)
  if (enrollmentMode) {
    const existingSelfMember = user
      ? apsMembers.find((m) => m.ownerUid === user.uid) || null
      : null;
    return (
      <>
        <PublicEnrollmentView
          user={user}
          isAdmin={isAdmin}
          settings={settings}
          existingMember={existingSelfMember}
          onSignIn={() => handleLogin(false)}
          onClose={closeEnrollmentMode}
          onNotify={notify}
        />
        <OfflineIndicator />
        {toast && (
          <div className="fixed bottom-4 right-4 z-50 px-4 py-2.5 rounded-lg bg-[#14191F] text-white text-xs font-medium shadow-lg">
            {toast}
          </div>
        )}
      </>
    );
  }

  // Dedicated Online Event Registration Portal (via ?evento=<eventId> link or QR code)
  if (eventRegId) {
    const targetEvent = events.find((e) => e.id === eventRegId) || null;
    const mySelfMember = user ? apsMembers.find((m) => m.ownerUid === user.uid) || null : null;
    const existingReg = user
      ? apsEventRegistrations.find((r) => r.eventId === eventRegId && r.ownerUid === user.uid) || null
      : null;
    return (
      <>
        <PublicEventRegView
          user={user}
          event={targetEvent}
          settings={settings}
          myMember={mySelfMember}
          existingRegistration={existingReg}
          onSignIn={() => handleLogin(false)}
          onClose={closeEventRegMode}
          onNotify={notify}
        />
        <OfflineIndicator />
        {toast && (
          <div className="fixed bottom-4 right-4 z-50 px-4 py-2.5 rounded-lg bg-[#14191F] text-white text-xs font-medium shadow-lg">
            {toast}
          </div>
        )}
      </>
    );
  }

  // Always show Personal Access Gate on each new session (never auto-enters straight as Gloria)
  if (!sessionUnlocked || (!user && !guestMode)) {
    const cachedAccountName = user?.displayName || user?.email?.split('@')[0] || '';
    return (
      <div className="min-h-dvh bg-surface grid grid-cols-1 lg:grid-cols-12">
        {/* Access & Guest Card FIRST on smartphone so CTAs are immediately visible above the fold */}
        <div className="order-1 lg:order-2 lg:col-span-5 flex items-center justify-center p-5 sm:p-10 bg-surface">
          <div className="w-full max-w-sm space-y-5">
            <div className="flex items-center gap-3 lg:hidden pb-2 border-b border-line">
              <div className="w-9 h-9 rounded-xl bg-brand text-brand-ink flex items-center justify-center shrink-0">
                <Landmark className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="font-display text-lg font-bold text-ink truncate">
                  {settings.appName}
                </div>
                <div className="text-[11px] text-ink-muted truncate">
                  Accesso Personale · Salvataggio Online
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="hidden lg:flex w-10 h-10 rounded-xl bg-accent/12 text-accent items-center justify-center mb-3">
                <Shield className="w-5 h-5" />
              </div>
              <h2 className="text-xl sm:text-2xl font-semibold text-ink">
                Accesso Personale
              </h2>
              <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
                Scegli il tuo account Google personale per accedere con salvataggio online nel Cloud, oppure entra come ospite in uno spazio vuoto.
              </p>
            </div>

            {authError && (
              <div className="p-3 text-xs text-danger bg-danger/10 border border-danger/30 rounded-lg">
                {authError}
              </div>
            )}

            {user ? (
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => handleLogin(true)}
                  className="w-full py-3.5 px-4 text-sm font-semibold text-[#1F1F1F] bg-white hover:bg-[#F8FAFC] border border-[#DADCE0] rounded-xl transition-colors flex items-center justify-center gap-2.5 shadow-xs"
                >
                  <svg viewBox="0 0 48 48" className="w-5 h-5 shrink-0" aria-hidden="true">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                  </svg>
                  Accedi con Google (Cloud & Calendario)
                </button>
                <button
                  type="button"
                  onClick={handleContinueExistingAccount}
                  className="w-full py-2.5 px-4 text-xs font-semibold text-ink bg-canvas border border-line hover:border-accent rounded-xl transition-colors truncate"
                >
                  Continua come {cachedAccountName} ({user.email})
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => handleLogin(false)}
                className="w-full py-3.5 px-4 text-sm font-semibold text-[#1F1F1F] bg-white hover:bg-[#F8FAFC] border border-[#DADCE0] rounded-xl transition-colors flex items-center justify-center gap-2.5 shadow-xs"
              >
                <svg viewBox="0 0 48 48" className="w-5 h-5 shrink-0" aria-hidden="true">
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                </svg>
                Accedi con Google (Cloud & Calendario)
              </button>
            )}

            {/* Instant Clean Guest Entry Box */}
            <div className="p-3.5 rounded-xl bg-canvas border border-line space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink flex items-center gap-1.5">
                  <UserRound className="w-3.5 h-3.5 text-accent" />
                  Accesso Ospite
                </span>
                <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-accent/12 text-accent">
                  Senza dati precompilati
                </span>
              </div>
              <input
                type="text"
                value={guestNameInput}
                onChange={(e) => setGuestNameInput(e.target.value)}
                placeholder="Inserisci il tuo nome (opzionale)"
                maxLength={60}
                className="w-full px-3 py-2 text-sm bg-surface border border-line rounded-lg text-ink"
              />
              <button
                type="button"
                onClick={handleEnterAsGuest}
                className="w-full py-2.5 px-4 text-xs sm:text-sm font-semibold text-ink bg-surface border border-line hover:border-accent rounded-xl transition-colors flex items-center justify-center gap-2"
              >
                <UserRound className="w-4 h-4 text-accent" />
                Entra come Ospite
              </button>
            </div>

            <button
              type="button"
              onClick={() => setEnrollmentMode(true)}
              className="w-full py-2.5 px-4 text-xs font-semibold text-accent border border-line hover:border-accent bg-canvas rounded-xl transition-colors flex items-center justify-center gap-2"
            >
              <QrCode className="w-4 h-4" />
              Iscrizione Online Soci APS h24
            </button>

            <div className="pt-3 border-t border-line text-[11px] text-ink-muted space-y-1">
              <div>Ogni volontario accede con il proprio account personale Google.</div>
              <div>Nessun dato dimostrativo preinserito: pronto per i tuoi dati reali.</div>
            </div>
          </div>
        </div>

        {/* Hero Pictogram Column SECOND on mobile, LEFT on desktop */}
        <div className="order-2 lg:order-1 lg:col-span-7 bg-hero text-white p-6 sm:p-12 flex flex-col justify-between">
          <div className="hidden lg:flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white text-hero flex items-center justify-center">
              <Landmark className="w-5 h-5" />
            </div>
            <span className="font-display text-xl font-bold tracking-tight">
              {settings.appName}
            </span>
          </div>

          <div className="my-6 lg:my-12 space-y-6 max-w-xl">
            <div className="space-y-2.5">
              <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight text-balance">
                La spina dorsale operativa del Casale autogestito
              </h1>
              <p className="text-xs sm:text-base text-white/85 leading-relaxed">
                Assemblee con verbali attivi, calendario visivo e prenotazione sale, turni volontari, APS & RUNTS, magazzino QR, cassa trasparente e GAS sempre a portata di telefono.
              </p>
            </div>

            {/* Clean Pictogram Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
              {[
                { icon: Users, label: 'Assemblee' },
                { icon: Calendar, label: 'Calendario & Turni' },
                { icon: UtensilsCrossed, label: 'Magazzino QR' },
                { icon: Wallet, label: 'Cassa & APS' },
              ].map(({ icon: Icon, label }) => (
                <div
                  key={label}
                  className="p-3 rounded-xl bg-white/10 border border-white/15 flex flex-col gap-1.5"
                >
                  <Icon className="w-5 h-5 text-white" />
                  <span className="text-xs font-medium text-white/95">{label}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-white/75 pt-2">
            <span className="inline-flex items-center gap-1.5">
              <Bike className="w-3.5 h-3.5" /> Ciclofficina
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1.5">
              <Sprout className="w-3.5 h-3.5" /> Orto & Mercato
            </span>
            <span>·</span>
            <span>Salvataggio Cloud</span>
          </div>
        </div>
      </div>
    );
  }

  const isGuest = !user && guestMode;
  const activeUserUid = user?.uid ?? GUEST_UID;
  const userName = user
    ? user.displayName || user.email?.split('@')[0] || 'Volontario'
    : guestName;
  const userEmail = user?.email || 'Modalità Ospite';
  const effectiveReady = isGuest || memberReady;
  const pendingAccessCount = isAdmin ? members.filter((m) => !m.isActive).length : 0;

  // Wait cleanly while verifying account approval before showing the workspace
  if (!isGuest && user && !memberReady) {
    return (
      <div className="min-h-dvh bg-canvas flex items-center justify-center p-6">
        <div className="text-sm text-ink-muted">Verifica autorizzazione account in corso...</div>
      </div>
    );
  }

  // Approval Gate: Block new non-admin Google accounts until an Admin approves them
  if (!isGuest && user && memberReady && !memberApproved && !isAdmin) {
    return (
      <div className="min-h-dvh bg-canvas flex items-center justify-center p-5">
        <div className="w-full max-w-md bg-surface border border-line rounded-2xl p-6 sm:p-8 space-y-5 shadow-sm text-center">
          <div className="w-14 h-14 rounded-2xl bg-warn/14 text-warn flex items-center justify-center mx-auto">
            <Shield className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-ink">
              Accesso in attesa di approvazione
            </h1>
            <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
              Ciao <strong className="text-ink">{userName}</strong>, la tua richiesta con{' '}
              <span className="font-mono text-ink">{userEmail}</span> è stata inviata agli amministratori di{' '}
              <strong>{settings.appName}</strong>.
            </p>
            <p className="text-xs text-ink-muted leading-relaxed">
              Per tutelare i dati del Casale, i nuovi account vengono attivati manualmente da un Admin in{' '}
              <strong>Admin & Back-End → Utenti, Admin & Tessere</strong>. Appena verrai approvato, questa pagina si sbloccherà in automatico.
            </p>
          </div>

          <div className="space-y-2.5 pt-2">
            <button
              type="button"
              onClick={() => setEnrollmentMode(true)}
              className="w-full py-2.5 px-4 text-xs font-semibold text-accent bg-accent/10 border border-accent/25 hover:bg-accent/15 rounded-xl flex items-center justify-center gap-2"
            >
              <QrCode className="w-4 h-4" />
              Iscrizione Online Soci APS h24
            </button>
            <button
              type="button"
              onClick={handleExitSession}
              className="w-full py-2.5 px-4 text-xs font-semibold text-ink bg-canvas border border-line hover:border-brand rounded-xl flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              Esci o cambia account Google
            </button>
          </div>
        </div>
      </div>
    );
  }

  const navItems = (
    isAdmin
      ? [...BASE_NAV_ITEMS, { id: 'admin' as NavSection, label: DEFAULT_NAV_LABELS.admin, icon: Shield }]
      : BASE_NAV_ITEMS
  ).map((item) => ({
    ...item,
    label: getNavLabel(item.id),
  }));

  if (kioskMode) {
    return (
      <>
        <KioskModeView
          userUid={activeUserUid}
          userName={userName}
          appName={settings.appName}
          inventory={inventory}
          equipment={equipment}
          onExit={() => setKioskMode(false)}
          onNotify={notify}
        />
        <OfflineIndicator />
        {toast && (
          <div className="fixed bottom-4 right-4 z-50 px-4 py-2.5 rounded-lg bg-white text-[#14191F] text-xs font-medium shadow-lg">
            {toast}
          </div>
        )}
      </>
    );
  }

  const currentNavLabel = navItems.find((n) => n.id === section)?.label ?? 'Quadro Operativo';

  return (
    <div className="min-h-dvh bg-canvas text-ink flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 border-r border-line bg-sidebar sticky top-0 h-screen">
        <div className="px-5 py-4 border-b border-line flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-brand text-brand-ink flex items-center justify-center shrink-0">
            <Landmark className="w-4 h-4" />
          </div>
          <button
            type="button"
            onClick={() => setSection('overview')}
            className="font-display text-base font-bold tracking-tight text-ink truncate"
          >
            {settings.appName}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-brand/10 text-brand'
                    : 'text-ink-muted hover:bg-canvas hover:text-ink'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-brand' : 'text-accent'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}

          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setAdminInitialTab('labels');
                setSection('admin');
              }}
              className="w-full flex items-center gap-2 px-3 py-1.5 mt-1 text-[11px] font-medium text-accent hover:bg-accent/8 rounded-md transition-colors whitespace-nowrap"
            >
              <Pencil className="w-3 h-3 shrink-0" />
              Modifica voci del menu
            </button>
          )}

          {/* Horizontal GdL / Cerchi Filter */}
          <div className="pt-5 mt-4 border-t border-line px-2 space-y-2">
            <div className="text-xs font-semibold text-ink-muted px-1">
              Gruppi di Lavoro (GdL)
            </div>
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => setActiveCircle('all')}
                className={`w-full text-left px-2.5 py-1.5 text-xs rounded-md transition-colors ${
                  activeCircle === 'all'
                    ? 'bg-accent text-white font-medium'
                    : 'text-ink-muted hover:bg-canvas'
                }`}
              >
                Tutti i gruppi
              </button>
              {CIRCLES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveCircle(c.id)}
                  className={`w-full text-left px-2.5 py-1.5 text-xs rounded-md transition-colors truncate ${
                    activeCircle === c.id
                      ? 'bg-accent text-white font-medium'
                      : 'text-ink-muted hover:bg-canvas'
                  }`}
                >
                  {getCircleShort(c.id)}
                </button>
              ))}
            </div>
          </div>
        </nav>

        <div className="p-3 border-t border-line space-y-2">
          <button
            type="button"
            onClick={() => setCloudModalOpen(true)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-accent bg-accent/10 border border-accent/25 hover:bg-accent/15 rounded-lg transition-colors whitespace-nowrap"
          >
            <Cloud className="w-3.5 h-3.5 shrink-0" />
            {isGuest ? 'Salva Online (Cloud)' : `Cloud Online (${cloudSnapshots.length})`}
          </button>

          <button
            type="button"
            onClick={() => setKioskMode(true)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-brand-ink bg-brand hover:opacity-90 rounded-lg transition-opacity whitespace-nowrap"
          >
            <Tablet className="w-3.5 h-3.5 shrink-0" />
            Modalità Chiosco / Serata
          </button>

          <PWAInstallButton />

          <div className="pt-2 border-t border-line/70 flex items-center justify-between gap-2 px-1">
            <div className="min-w-0">
              <div className="text-xs font-medium text-ink truncate">{userName}</div>
              <div className="text-[11px] text-ink-muted truncate">
                {isAdmin ? 'Admin · ' : isGuest ? 'Ospite · ' : ''}
                {userEmail}
              </div>
            </div>
            <button
              type="button"
              onClick={handleExitSession}
              title="Esci"
              aria-label="Esci"
              className="p-1.5 text-ink-muted hover:text-brand rounded-md shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Full Slide-Over Drawer (All Sections + GdL Filter + Cloud Save) */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#14191F]/45 backdrop-blur-[1px] lg:hidden flex"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-[82vw] max-w-xs bg-sidebar h-full p-4 flex flex-col justify-between overflow-y-auto pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-line">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-brand text-brand-ink flex items-center justify-center shrink-0">
                    <Landmark className="w-4 h-4" />
                  </div>
                  <span className="font-display text-base font-bold text-ink truncate">
                    {settings.appName}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Chiudi menu"
                  className="p-1.5 rounded-lg text-ink-muted hover:text-ink"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav className="space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSection(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-xl ${
                        section === item.id
                          ? 'bg-brand/10 text-brand'
                          : 'text-ink-muted hover:bg-canvas'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </nav>

              {/* Mobile GdL / Cerchi Filter */}
              <div className="pt-3 border-t border-line space-y-2">
                <div className="text-xs font-semibold text-ink-muted px-1">
                  Filtra Gruppo di Lavoro (GdL)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveCircle('all');
                      setMobileMenuOpen(false);
                    }}
                    className={`px-2.5 py-1.5 text-xs rounded-lg ${
                      activeCircle === 'all'
                        ? 'bg-accent text-white font-medium'
                        : 'bg-canvas text-ink-muted border border-line'
                    }`}
                  >
                    Tutti
                  </button>
                  {CIRCLES.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setActiveCircle(c.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`px-2.5 py-1.5 text-xs rounded-lg ${
                        activeCircle === c.id
                          ? 'bg-accent text-white font-medium'
                          : 'bg-canvas text-ink-muted border border-line'
                      }`}
                    >
                      {getCircleShort(c.id)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-4 mt-4 border-t border-line">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setCloudModalOpen(true);
                }}
                className="w-full py-2.5 px-3 text-xs font-semibold text-accent bg-accent/10 border border-accent/25 rounded-xl flex items-center justify-center gap-2"
              >
                <Cloud className="w-4 h-4" />
                {isGuest ? 'Accedi e Salva Online' : 'Salvataggio Online Cloud'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setKioskMode(true);
                }}
                className="w-full py-2.5 px-3 text-xs font-medium text-brand-ink bg-brand rounded-xl"
              >
                Modalità Chiosco / Serata
              </button>
              <PWAInstallButton />
              <button
                type="button"
                onClick={handleExitSession}
                className="w-full py-2 text-xs font-medium text-brand"
              >
                {isGuest ? `Esci da Ospite (${userName})` : `Esci (${userName})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Workspace Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-sidebar/95 backdrop-blur-md border-b border-line px-3 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-2 pt-safe">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Apri menu"
              className="lg:hidden p-2 -ml-1 text-ink-muted hover:text-ink rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs sm:text-sm text-ink-muted truncate">
              <span className="font-semibold text-brand">{settings.appName}</span>
              <span className="mx-1.5 hidden sm:inline">/</span>
              <span className="text-ink hidden sm:inline">{currentNavLabel}</span>
              <span className="text-ink font-medium sm:hidden ml-1.5">· {currentNavLabel}</span>
              {activeCircle !== 'all' && (
                <>
                  <span className="mx-1.5">/</span>
                  <span className="text-accent font-medium">{getCircleShort(activeCircle)}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setCloudModalOpen(true)}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                isGuest
                  ? 'bg-brand text-brand-ink border-brand'
                  : 'bg-accent/10 text-accent border-accent/25 hover:bg-accent/15'
              }`}
            >
              <Cloud className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden xs:inline sm:inline">
                {isGuest ? 'Salva Online' : 'Cloud'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Cerca ovunque"
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs text-ink-muted bg-canvas border border-line rounded-lg hover:border-accent transition-colors whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5 text-accent" />
              <span className="hidden sm:inline">Cerca ovunque</span>
              <kbd className="hidden md:inline font-mono text-[11px] text-ink-muted/80 ml-1">
                Ctrl+K
              </kbd>
            </button>

            <button
              type="button"
              onClick={handleExitSession}
              title="Esci o cambia account"
              aria-label="Esci o cambia account"
              className="p-2 text-ink-muted hover:text-brand bg-canvas border border-line rounded-lg transition-colors shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* Slim Guest Mode Banner */}
        {isGuest && (
          <div className="bg-accent/10 border-b border-accent/20 px-3 sm:px-6 py-2 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0 text-ink">
              <UserRound className="w-3.5 h-3.5 text-accent shrink-0" />
              <span className="truncate">
                <strong>Ospite ({userName})</strong> · Spazio locale senza dati
              </span>
            </div>
            <button
              type="button"
              onClick={() => setCloudModalOpen(true)}
              className="px-2.5 py-1 rounded-md bg-brand text-brand-ink text-[11px] font-semibold shrink-0"
            >
              Salva Online
            </button>
          </div>
        )}

        <main className="flex-1 p-3 sm:p-6 lg:p-8 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
          {!effectiveReady ? (
            <div className="bg-surface border border-line rounded-xl p-8 text-sm text-ink-muted">
              Caricamento spazio operativo...
            </div>
          ) : (
            <>
              {section === 'personal' && (
                <PersonalPageView
                  userUid={activeUserUid}
                  userName={userName}
                  userEmail={userEmail}
                  isAdmin={isAdmin}
                  isGuest={isGuest}
                  prefs={personalPrefs}
                  events={events}
                  googleEvents={googleEvents}
                  googleCalConnected={Boolean(googleAccessToken) || googleCalLinkedOnce}
                  googleCalLoading={googleCalLoading}
                  tasks={tasks}
                  shoppingItems={shoppingItems}
                  googleAccessToken={googleAccessToken}
                  gmailMessages={gmailMessages}
                  gmailConnectedEmail={gmailConnectedEmail}
                  gmailLoading={gmailLoading}
                  gmailError={gmailError}
                  gmailFilterMode={gmailFilterMode}
                  googleTaskLists={googleTaskLists}
                  googleTasks={googleTasks}
                  selectedGoogleTaskListId={selectedGoogleTaskListId}
                  googleTasksIncludeCompleted={googleTasksIncludeCompleted}
                  googleTasksLoading={googleTasksLoading}
                  googleTasksError={googleTasksError}
                  onChangeGmailFilter={(mode) => setGmailFilterMode(mode)}
                  onRefreshGmail={(searchQuery) => {
                    if (googleAccessToken) {
                      void refreshGmail(googleAccessToken, gmailFilterMode, searchQuery);
                    } else {
                      void handleConnectGmail(CASALE_MAILBOX_EMAIL);
                    }
                  }}
                  onConnectGmail={(hint) => {
                    void handleConnectGmail(hint || CASALE_MAILBOX_EMAIL);
                  }}
                  onSelectGoogleTaskList={(listId) => setSelectedGoogleTaskListId(listId)}
                  onToggleGoogleTasksCompleted={(next) => setGoogleTasksIncludeCompleted(next)}
                  onRefreshGoogleTasks={() => {
                    if (googleAccessToken) {
                      void refreshGoogleTasks(
                        googleAccessToken,
                        selectedGoogleTaskListId || undefined,
                        googleTasksIncludeCompleted
                      );
                    } else {
                      void handleConnectGoogleTasks();
                    }
                  }}
                  onConnectGoogleTasks={() => {
                    void handleConnectGoogleTasks();
                  }}
                  onConnectGoogleCalendar={handleConnectGoogleCalendar}
                  onRefreshGoogleCalendar={() => {
                    if (googleAccessToken) {
                      void refreshGoogleCalendar();
                    } else {
                      void handleConnectGoogleCalendar();
                    }
                  }}
                  onSavePrefs={handleSavePersonalPrefs}
                  onNavigate={setSection}
                  onNotify={notify}
                />
              )}

              {section === 'overview' && (
                <OverviewView
                  userUid={activeUserUid}
                  userName={userName}
                  isAdmin={isAdmin}
                  isGuest={isGuest}
                  settings={settings}
                  events={events}
                  googleEvents={googleEvents}
                  googleCalConnected={Boolean(googleAccessToken) || googleCalLinkedOnce}
                  googleCalLoading={googleCalLoading}
                  googleCalError={googleCalError}
                  gmailMessages={gmailMessages}
                  gmailConnected={Boolean(googleAccessToken)}
                  gmailConnectedEmail={gmailConnectedEmail}
                  gmailLoading={gmailLoading}
                  googleTasks={googleTasks}
                  googleTasksConnected={Boolean(googleAccessToken)}
                  googleTasksLoading={googleTasksLoading}
                  googleTasksError={googleTasksError}
                  inventory={inventory}
                  tasks={tasks}
                  cashEntries={cashEntries}
                  shoppingPendingCount={shoppingItems.filter((s) => s.status === 'da_comprare').length}
                  assemblies={assemblies}
                  wikiPages={wikiPages}
                  apsPrivateMessages={apsPrivateMessages}
                  apsMembers={apsMembers}
                  pendingAccessCount={pendingAccessCount}
                  onNavigate={setSection}
                  onConnectGoogleCalendar={handleConnectGoogleCalendar}
                  onRefreshGoogleCalendar={() => {
                    if (googleAccessToken) {
                      void refreshGoogleCalendar();
                    } else {
                      void handleConnectGoogleCalendar();
                    }
                  }}
                  onConnectGmail={(hint) => {
                    void handleConnectGmail(hint || CASALE_MAILBOX_EMAIL);
                  }}
                  onRefreshGmail={() => {
                    if (googleAccessToken) {
                      void refreshGmail(googleAccessToken, gmailFilterMode);
                    } else {
                      void handleConnectGmail(CASALE_MAILBOX_EMAIL);
                    }
                  }}
                  onConnectGoogleTasks={() => {
                    void handleConnectGoogleTasks();
                  }}
                  onRefreshGoogleTasks={() => {
                    if (googleAccessToken) {
                      void refreshGoogleTasks(
                        googleAccessToken,
                        selectedGoogleTaskListId || undefined,
                        googleTasksIncludeCompleted
                      );
                    } else {
                      void handleConnectGoogleTasks();
                    }
                  }}
                  onOpenCloudSave={() => setCloudModalOpen(true)}
                  onOpenKiosk={() => setKioskMode(true)}
                  onNotify={notify}
                />
              )}

              {section === 'governance' && (
                <GovernanceView
                  userUid={activeUserUid}
                  userName={userName}
                  userEmail={userEmail}
                  isAdmin={isAdmin}
                  activeCircle={activeCircle}
                  assemblies={assemblies}
                  tasks={tasks}
                  polls={polls}
                  members={members}
                  contacts={contacts}
                  onNotify={notify}
                />
              )}

              {section === 'spaces' && (
                <SpacesView
                  userUid={activeUserUid}
                  userName={userName}
                  isAdmin={isAdmin}
                  activeCircle={activeCircle}
                  events={events}
                  googleAccessToken={googleAccessToken}
                  googleEvents={googleEvents}
                  googleCalLoading={googleCalLoading}
                  googleCalError={googleCalError}
                  onConnectGoogleCalendar={handleConnectGoogleCalendar}
                  onRefreshGoogleCalendar={() => {
                    if (googleAccessToken) {
                      void refreshGoogleCalendar();
                    } else {
                      void handleConnectGoogleCalendar();
                    }
                  }}
                  onNotify={notify}
                />
              )}

              {section === 'aps' && (
                <ApsSuiteView
                  userUid={activeUserUid}
                  userName={userName}
                  userEmail={userEmail}
                  isAdmin={isAdmin}
                  settings={settings}
                  apsMembers={apsMembers}
                  apsPayments={apsPayments}
                  apsCommunications={apsCommunications}
                  apsInvoices={apsInvoices}
                  apsAccessLogs={apsAccessLogs}
                  apsEventRegistrations={apsEventRegistrations}
                  apsPrivateMessages={apsPrivateMessages}
                  apsDocuments={apsDocuments}
                  apsDeadlines={apsDeadlines}
                  events={events}
                  cashEntries={cashEntries}
                  courses={courses}
                  onOpenPublicEnrollment={() => setEnrollmentMode(true)}
                  onOpenEventRegPortal={(evId) => setEventRegId(evId)}
                  onNotify={notify}
                />
              )}

              {section === 'inventory' && (
                <InventoryView
                  userUid={activeUserUid}
                  userName={userName}
                  inventory={inventory}
                  equipment={equipment}
                  onNotify={notify}
                />
              )}

              {section === 'economy' && (
                <EconomyView
                  userUid={activeUserUid}
                  userName={userName}
                  members={members}
                  cashEntries={cashEntries}
                  reimbursements={reimbursements}
                  shoppingItems={shoppingItems}
                  gasCatalog={gasCatalog}
                  gasOrders={gasOrders}
                  courses={courses}
                  onNotify={notify}
                />
              )}

              {section === 'wiki' && (
                <WikiView
                  userUid={activeUserUid}
                  userName={userName}
                  activeCircle={activeCircle}
                  wikiPages={wikiPages}
                  events={events}
                  inventory={inventory}
                  assemblies={assemblies}
                  googleAccessToken={googleAccessToken}
                  onConnectGoogleWorkspace={handleConnectGoogleCalendar}
                  onNotify={notify}
                />
              )}

              {section === 'sovereignty' && (
                <SovereigntyView
                  auditLogs={auditLogs}
                  members={members}
                  assemblies={assemblies}
                  tasks={tasks}
                  events={events}
                  inventory={inventory}
                  equipment={equipment}
                  cashEntries={cashEntries}
                  reimbursements={reimbursements}
                  gasCatalog={gasCatalog}
                  gasOrders={gasOrders}
                  courses={courses}
                  wikiPages={wikiPages}
                  googleAccessToken={googleAccessToken}
                  onConnectGoogleWorkspace={handleConnectGoogleCalendar}
                  onNotify={notify}
                />
              )}

              {section === 'admin' && isAdmin && (
                <AdminView
                  userUid={activeUserUid}
                  userName={userName}
                  userEmail={userEmail}
                  initialTab={adminInitialTab}
                  settings={settings}
                  members={members}
                  assemblies={assemblies}
                  polls={polls}
                  tasks={tasks}
                  events={events}
                  inventory={inventory}
                  equipment={equipment}
                  cashEntries={cashEntries}
                  reimbursements={reimbursements}
                  gasCatalog={gasCatalog}
                  gasOrders={gasOrders}
                  courses={courses}
                  wikiPages={wikiPages}
                  onPreviewSettings={(next) => {
                    setSettings(next);
                  }}
                  onNotify={notify}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Smartphone Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Navigazione mobile"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-sidebar/95 backdrop-blur-md border-t border-line pb-safe"
      >
        <div className="grid grid-cols-5 h-14 max-w-lg mx-auto">
          {[
            { id: 'personal' as NavSection, label: 'Mia Pagina', icon: UserRound },
            { id: 'overview' as NavSection, label: 'Home', icon: LayoutDashboard },
            { id: 'spaces' as NavSection, label: 'Calendario', icon: Calendar },
            { id: 'aps' as NavSection, label: 'APS', icon: BadgeCheck },
          ].map(({ id, label, icon: Icon }) => {
            const active = section === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSection(id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                  active ? 'text-brand' : 'text-ink-muted'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'text-brand' : 'text-ink-muted'}`} />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-ink-muted"
          >
            <Menu className="w-5 h-5 text-ink-muted" />
            <span>Altro</span>
          </button>
        </div>
      </nav>

      <UniversalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={setSection}
        assemblies={assemblies}
        tasks={tasks}
        events={events}
        inventory={inventory}
        equipment={equipment}
        wikiPages={wikiPages}
        cashEntries={cashEntries}
      />

      <CloudSaveModal
        open={cloudModalOpen}
        isGuest={isGuest}
        userUid={activeUserUid}
        userName={userName}
        guestName={guestName}
        appName={settings.appName}
        cloudSnapshots={cloudSnapshots}
        buildSnapshotPayload={buildSnapshotPayload}
        onUpdateGuestName={(next) => {
          const clean = next.trim().slice(0, 60) || 'Ospite Casale';
          setGuestName(clean);
          saveGuestName(clean);
        }}
        onUpgradeToGoogleCloud={async () => {
          await handleLogin();
          setCloudModalOpen(false);
          notify('Accesso Google completato: Salvataggio Online nel Cloud attivo.');
        }}
        onClose={() => setCloudModalOpen(false)}
        onNotify={notify}
      />

      <OfflineIndicator />

      {toast && (
        <div className="fixed bottom-20 lg:bottom-4 left-3 right-3 sm:left-auto sm:right-4 z-50 px-4 py-2.5 rounded-xl bg-[#14191F] text-white text-xs font-medium shadow-lg text-center sm:text-left">
          {toast}
        </div>
      )}
    </div>
  );
}
