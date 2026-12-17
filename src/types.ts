import type { Timestamp } from 'firebase/firestore';

export const WORKSPACE_ID = 'lsa-100celle' as const;

export type CircleId =
  | 'taverna'
  | 'ciclofficina'
  | 'mercato_gas'
  | 'orto'
  | 'corsi'
  | 'comunicazione'
  | 'manutenzione'
  | 'assemblea';

export type SpaceId =
  | 'taverna'
  | 'sala_corsi'
  | 'cortile_mercato'
  | 'ciclofficina'
  | 'orto'
  | 'sala_riunioni';

export type FundId = 'taverna' | 'eventi' | 'fondo_casale' | 'cassa_mutualismo';

export const CIRCLES: { id: CircleId; label: string; short: string; desc: string }[] = [
  { id: 'assemblea', label: 'Assemblea Generale', short: 'Assemblea', desc: 'Coordinamento orizzontale del Casale' },
  { id: 'taverna', label: 'Taverna & Biosteria', short: 'Taverna', desc: 'Cucina popolare, bar e approvvigionamento' },
  { id: 'ciclofficina', label: 'Ciclofficina Popolare', short: 'Ciclofficina', desc: 'Riparazioni, attrezzi e mobilità attiva' },
  { id: 'mercato_gas', label: 'Mercato & GAS', short: 'Mercato/GAS', desc: 'Produttori locali e gruppi d’acquisto' },
  { id: 'orto', label: 'Orto Urbano', short: 'Orto', desc: 'Coltivazione condivisa e compostaggio' },
  { id: 'corsi', label: 'Corsi & Laboratori', short: 'Corsi', desc: 'Attività formative, sport e arte' },
  { id: 'comunicazione', label: 'Comunicazione', short: 'Comunicazione', desc: 'Grafiche, locandine e canali esterni' },
  { id: 'manutenzione', label: 'Manutenzione Casale', short: 'Manutenzione', desc: 'Impianti, chiavi, riparazioni strutturali' },
];

export const CASALE_SPACES: {
  id: SpaceId;
  name: string;
  capacity: number;
  equipment: string[];
  floorArea: string;
}[] = [
  {
    id: 'taverna',
    name: 'Taverna / Biosteria',
    capacity: 65,
    equipment: ['Impianto spina 3 vie', 'Cucina industriale', 'Impianto audio 2 casse', 'Frigo bibite'],
    floorArea: 'Piano Terra · Ala Sud',
  },
  {
    id: 'cortile_mercato',
    name: 'Cortile / Mercato',
    capacity: 180,
    equipment: ['4 Gazebo 3x3m', '12 Tavoli pieghevoli', 'Quadro elettrico 6kW', 'Illuminazione pergola'],
    floorArea: 'Esterno · Pergolato Centrale',
  },
  {
    id: 'ciclofficina',
    name: 'Ciclofficina',
    capacity: 18,
    equipment: ['3 Cavalletti ParkTool', 'Compressore aria', 'Pannello chiavi completo', 'Centraruote'],
    floorArea: 'Piano Terra · Rimessa Est',
  },
  {
    id: 'sala_corsi',
    name: 'Sala Corsi',
    capacity: 35,
    equipment: ['Proiettore HD + telo', 'Tappetini yoga/teatro', 'Specchio parete', 'Cassa Bluetooth'],
    floorArea: 'Primo Piano · Ala Nord',
  },
  {
    id: 'sala_riunioni',
    name: 'Sala Riunioni',
    capacity: 22,
    equipment: ['Tavolo assemblea', 'Lavagna fogli mobili', 'Wi-Fi fibra', 'Archivio cartaceo'],
    floorArea: 'Primo Piano · Torretta',
  },
  {
    id: 'orto',
    name: 'Orto & Giardino',
    capacity: 40,
    equipment: ['Rete irrigazione goccia', 'Capanno attrezzi', 'Compostiera 3 vasche', 'Semenzaio'],
    floorArea: 'Esterno · Terreno Ovest',
  },
];

export const FUNDS: { id: FundId; label: string; desc: string }[] = [
  { id: 'taverna', label: 'Cassa Taverna', desc: 'Bar, cucina e fornitori bevande' },
  { id: 'eventi', label: 'Cassa Eventi', desc: 'Benefit, concerti, rassegne' },
  { id: 'fondo_casale', label: 'Fondo Casale', desc: 'Utenze, bollette, manutenzioni' },
  { id: 'cassa_mutualismo', label: 'Cassa Mutualismo', desc: 'Sostegno solidale e spese comuni' },
];

export interface ApsConfig {
  legalName: string;
  fiscalCode: string;
  runtsNumber: string;
  legalAddress: string;
  defaultAnnualFee: number;
  iban: string;
  onlinePaymentUrl: string;
  presidentName: string;
  regime398Enabled: boolean;
  sdiCode: string;
  vatNumber?: string;
  pecEmail?: string;
  gdprController?: string;
  bankAccountName?: string;
  bankInitialBalance?: number;
  cashInitialBalance?: number;
  budgetTargets?: Record<string, number>;
  mailingLists?: { id: string; name: string; memberIds: string[] }[];
}

export const DEFAULT_APS_CONFIG: ApsConfig = {
  legalName: 'LSA 100celle APS',
  fiscalCode: '',
  runtsNumber: '',
  legalAddress: 'Roma — Centocelle',
  defaultAnnualFee: 10,
  iban: '',
  onlinePaymentUrl: '',
  presidentName: '',
  regime398Enabled: true,
  sdiCode: '0000000',
  vatNumber: '',
  pecEmail: '',
  gdprController: '',
  bankAccountName: 'Conto Corrente APS',
  bankInitialBalance: 0,
  cashInitialBalance: 0,
  budgetTargets: {
    A_in: 0,
    A_out: 0,
    B_in: 0,
    B_out: 0,
    C_in: 0,
    C_out: 0,
  },
  mailingLists: [],
};

export interface WorkspaceSettings {
  appName: string;
  appSubtitle: string;
  primaryColor: string;
  primaryTextColor: string;
  secondaryColor: string;
  heroBgColor: string;
  backgroundColor: string;
  surfaceColor: string;
  sidebarColor: string;
  textPrimaryColor: string;
  textMutedColor: string;
  borderColor: string;
  dangerColor: string;
  warningColor: string;
  circleLabels: Partial<Record<CircleId, string>>;
  spaceLabels: Partial<Record<SpaceId, string>>;
  fundLabels: Partial<Record<FundId, string>>;
  navLabels: Partial<Record<NavSection, string>>;
  apsConfig: ApsConfig;
  workspaceId: typeof WORKSPACE_ID;
  updatedBy?: string;
  updatedAt?: Timestamp;
}

export interface AdminRecord {
  id: string;
  uid: string;
  displayName: string;
  addedBy: string;
  createdAt?: Timestamp;
}

export interface AdminWhitelistEntry {
  id: string; // normalized lowercase email
  email: string;
  label: string;
  addedBy: string;
  createdAt?: Timestamp;
}

export type PersonalAccentTheme =
  | 'brand'
  | 'teal'
  | 'blue'
  | 'emerald'
  | 'amber'
  | 'violet'
  | 'rose';

export interface PersonalPagePrefs {
  ownerId: string;
  customTitle: string;
  customSubtitle: string;
  accentTheme: PersonalAccentTheme;
  defaultLanding: 'overview' | 'personal';
  mailboxAddress: string;
  showMailWidget: boolean;
  showCalendarWidget: boolean;
  showTasksWidget: boolean;
  showShiftsWidget: boolean;
  showShoppingWidget: boolean;
  showNotesWidget: boolean;
  personalNotes: string;
  pinnedShortcuts: NavSection[];
  updatedAt?: Timestamp;
}

export const DEFAULT_PERSONAL_PREFS: Omit<PersonalPagePrefs, 'ownerId' | 'updatedAt'> = {
  customTitle: 'La Mia Pagina',
  customSubtitle: 'Mail info@lsacentocelle.it, appuntamenti, attività e appunti personali',
  accentTheme: 'brand',
  defaultLanding: 'overview',
  mailboxAddress: 'info@lsacentocelle.it',
  showMailWidget: true,
  showCalendarWidget: true,
  showTasksWidget: true,
  showShiftsWidget: true,
  showShoppingWidget: true,
  showNotesWidget: true,
  personalNotes: '',
  pinnedShortcuts: ['spaces', 'economy', 'governance', 'inventory'],
};

export const DEFAULT_SETTINGS: WorkspaceSettings = {
  appName: 'LSA 100celle',
  appSubtitle: 'Laboratorio Sociale Autogestito · Gestionale Operativo del Casale',
  primaryColor: '#7B1E2B',
  primaryTextColor: '#FFFFFF',
  secondaryColor: '#2F7F8E',
  heroBgColor: '#7B1E2B',
  backgroundColor: '#F9FAFB',
  surfaceColor: '#FFFFFF',
  sidebarColor: '#FFFFFF',
  textPrimaryColor: '#14191F',
  textMutedColor: '#525C68',
  borderColor: '#E2E6EA',
  dangerColor: '#B91C1C',
  warningColor: '#B45309',
  circleLabels: {},
  spaceLabels: {},
  fundLabels: {},
  navLabels: {},
  apsConfig: DEFAULT_APS_CONFIG,
  workspaceId: WORKSPACE_ID,
};

export const BOOTSTRAPPED_ADMIN_EMAIL = 'glr.angelini@gmail.com';

export interface Member {
  id: string;
  uid: string;
  displayName: string;
  circle: CircleId;
  roleLabel: string;
  skills: string[];
  isActive: boolean;
  workspaceId: typeof WORKSPACE_ID;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface MemberPrivate {
  ownerId: string;
  email: string;
  phone: string;
  cardNumber: string;
  cardExpiry: string;
  emergencyNote: string;
  updatedAt?: Timestamp;
}

export interface ExternalContact {
  id: string;
  name: string;
  category: 'fornitore' | 'tecnico' | 'artista' | 'insegnante';
  contactInfo: string;
  notes: string;
  workspaceId: typeof WORKSPACE_ID;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface OdgItem {
  id: string;
  title: string;
  minutes: number;
  proposer: string;
  done: boolean;
}

export interface MinuteBlock {
  id: string;
  type: 'intestazione' | 'testo' | 'decisione' | 'impegno';
  content: string;
  linkedTaskId?: string;
}

export interface Assembly {
  id: string;
  title: string;
  date: string;
  circle: CircleId;
  status: 'bozza' | 'in_corso' | 'approvato';
  odgItems: OdgItem[];
  blocks: MinuteBlock[];
  workspaceId: typeof WORKSPACE_ID;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface TaskComment {
  id: string;
  authorName: string;
  text: string;
  date: string;
}

export interface TaskItem {
  id: string;
  title: string;
  circle: CircleId;
  assigneeName: string;
  dueDate: string;
  status: 'da_fare' | 'in_corso' | 'fatto';
  sourceAssemblyId: string;
  sourceEquipmentId: string;
  comments: TaskComment[];
  workspaceId: typeof WORKSPACE_ID;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PollItem {
  id: string;
  title: string;
  description: string;
  circle: CircleId;
  pollType: 'data' | 'proposta';
  optionLabels: string[];
  status: 'aperto' | 'chiuso';
  workspaceId: typeof WORKSPACE_ID;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PollVote {
  id: string;
  voterUid: string;
  voterName: string;
  selectedIndices: number[];
  updatedAt?: Timestamp;
}

export interface ShiftSlot {
  id: string;
  role: string;
  startTime: string;
  endTime: string;
  volunteerUid: string;
  volunteerName: string;
}

export interface CasaleEvent {
  id: string;
  title: string;
  spaceId: SpaceId;
  circle: CircleId;
  date: string;
  startTime: string;
  endTime: string;
  recurrence: 'nessuna' | 'settimanale' | 'mensile';
  status: 'proposta' | 'confermato_interno' | 'pubblico';
  promoTextReady: boolean;
  promoGraphicReady: boolean;
  promoPublished: boolean;
  shifts: ShiftSlot[];
  notes: string;
  registrationEnabled?: boolean;
  registrationFee?: number;
  workspaceId: typeof WORKSPACE_ID;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface InventoryItem {
  id: string;
  name: string;
  category: 'birra_vino' | 'bevande' | 'cucina_fresco' | 'dispensa' | 'pulizia';
  location: string;
  quantity: number;
  dischargeUnit: string;
  purchaseUnit: string;
  unitsPerPack: number;
  minThreshold: number;
  expiryDate: string;
  emptyReturnables: number;
  supplier: string;
  qrCode: string;
  workspaceId: typeof WORKSPACE_ID;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface EquipmentItem {
  id: string;
  name: string;
  category: 'audio_video' | 'ciclofficina' | 'orto' | 'arredi_gazebo' | 'chiavi';
  status: 'disponibile' | 'in_prestito' | 'manutenzione' | 'smarrito';
  borrowerName: string;
  expectedReturnDate: string;
  faultNote: string;
  location: string;
  qrCode: string;
  workspaceId: typeof WORKSPACE_ID;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export const TAG_COLOR_PALETTE: { label: string; hex: string }[] = [
  { label: 'Bordeaux', hex: '#7B1E2B' },
  { label: 'Ottanio', hex: '#0D9488' },
  { label: 'Blu', hex: '#2563EB' },
  { label: 'Verde', hex: '#059669' },
  { label: 'Ambra', hex: '#D97706' },
  { label: 'Viola', hex: '#7C3AED' },
  { label: 'Rosa', hex: '#DB2777' },
  { label: 'Ardesia', hex: '#475569' },
];

export interface CashEntry {
  id: string;
  fund: FundId;
  entryType: 'entrata' | 'uscita' | 'chiusura_serata';
  amount: number;
  electronicAmount: number;
  floatAmount: number;
  description: string;
  date: string;
  reimbursedFromId: string;
  tagLabel?: string;
  tagColor?: string;
  createdByName: string;
  workspaceId: typeof WORKSPACE_ID;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ReimbursementItem {
  id: string;
  title: string;
  amount: number;
  fund: FundId;
  requesterUid: string;
  requesterName: string;
  date: string;
  receiptNote: string;
  receiptPreviewUrl: string;
  status: 'da_rimborsare' | 'rimborsata';
  tagLabel?: string;
  tagColor?: string;
  workspaceId: typeof WORKSPACE_ID;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ShoppingContributor {
  id: string;
  name: string;
  amount: number;
  paid: boolean;
}

export interface ShoppingItem {
  id: string;
  name: string;
  quantityNote: string;
  estimatedCost: number;
  fund: FundId;
  tagLabel?: string;
  tagColor?: string;
  buyerName: string;
  contributors: ShoppingContributor[];
  notes: string;
  status: 'da_comprare' | 'acquistato';
  workspaceId: typeof WORKSPACE_ID;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface GasProduct {
  id: string;
  producer: string;
  productName: string;
  unit: string;
  price: number;
  available: boolean;
  deliveryDate: string;
  windowOpen: boolean;
  tagLabel?: string;
  tagColor?: string;
  workspaceId: typeof WORKSPACE_ID;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface GasOrder {
  id: string;
  productId: string;
  producer: string;
  productName: string;
  unit: string;
  unitPrice: number;
  quantity: number;
  totalPrice: number;
  buyerUid: string;
  buyerName: string;
  deliveryDate: string;
  pickedUp: boolean;
  workspaceId: typeof WORKSPACE_ID;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CourseParticipant {
  id: string;
  name: string;
  contact: string;
  paid: boolean;
}

export interface CourseAttendanceSession {
  id: string;
  date: string;
  topic: string;
  presentIds: string[];
}

export interface CourseItem {
  id: string;
  title: string;
  teacherName: string;
  schedule: string;
  spaceId: SpaceId;
  suggestedFee: number;
  participantsCount: number;
  collectedTotal: number;
  status: 'attivo' | 'pausa' | 'concluso';
  tagLabel?: string;
  tagColor?: string;
  enrolledMembers?: CourseParticipant[];
  attendanceSessions?: CourseAttendanceSession[];
  workspaceId: typeof WORKSPACE_ID;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface WikiPage {
  id: string;
  title: string;
  category: 'manuale_casale' | 'archivio_file' | 'verbali_storici';
  circle: CircleId;
  content: string;
  version: number;
  fileName: string;
  fileType: string;
  fileUrl: string;
  updatedByName: string;
  workspaceId: typeof WORKSPACE_ID;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AuditLogItem {
  id: string;
  entityType: 'inventory' | 'cash' | 'equipment' | 'event' | 'task';
  entityId: string;
  entityName: string;
  action: string;
  deltaSummary: string;
  prevNumericValue: number;
  hasUndo: boolean;
  undone: boolean;
  actorName: string;
  workspaceId: typeof WORKSPACE_ID;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface ApsRenewalRecord {
  year: number;
  date: string;
  amount: number;
  receiptNumber: string;
  method: string;
}

export interface ApsMember {
  id: string;
  memberNumber: number;
  fullName: string;
  fiscalCode: string;
  birthDate: string;
  birthPlace: string;
  address: string;
  email: string;
  phone: string;
  category: 'ordinario' | 'fondatore' | 'volontario' | 'sostenitore';
  status: 'in_attesa' | 'attivo' | 'scaduto' | 'receduto' | 'decaduto';
  applicationDate: string;
  admissionDate: string;
  cardExpiry: string;
  annualFee: number;
  privacyAccepted: boolean;
  renewals: ApsRenewalRecord[];
  lastReminderSentAt: string;
  notes: string;
  ownerUid: string;
  workspaceId: typeof WORKSPACE_ID;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ApsPayment {
  id: string;
  receiptNumber: string;
  memberId: string;
  memberOwnerUid: string;
  memberName: string;
  memberFiscalCode: string;
  amount: number;
  method: 'carta_online' | 'bonifico' | 'satispay' | 'contanti' | 'pos';
  paymentDate: string;
  year: number;
  causal: string;
  status: 'pagato' | 'in_attesa' | 'rimborsato';
  externalRef: string;
  etsSection: 'A_interesse_generale' | 'B_attivita_diverse' | 'C_raccolta_fondi';
  workspaceId: typeof WORKSPACE_ID;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ApsCommunication {
  id: string;
  subject: string;
  channel: 'email' | 'sms' | 'whatsapp';
  audience: 'tutti_attivi' | 'in_scadenza' | 'scaduti' | 'volontari' | 'singolo' | 'lista_personalizzata';
  body: string;
  recipientsCount: number;
  attachmentUrl?: string;
  mailingListName?: string;
  sentByName: string;
  workspaceId: typeof WORKSPACE_ID;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface ApsInvoice {
  id: string;
  invoiceNumber: string;
  documentType: 'TD01' | 'TD04' | 'TD06';
  format: 'FPR12' | 'FPA12';
  issueDate: string;
  recipientName: string;
  recipientTaxId: string;
  recipientSdiCode: string;
  recipientPec: string;
  recipientEmail: string;
  recipientAddress: string;
  description: string;
  netAmount: number;
  vatRate: number;
  vatAmount: number;
  totalAmount: number;
  regime: 'L398_91' | 'esente_art10' | 'fuori_campo' | 'ordinario';
  paymentMethod: 'bonifico' | 'pos' | 'contanti' | 'carta_online';
  status: 'bozza' | 'emessa' | 'inviata_sdi' | 'pagata';
  sentViaEmailAt: string;
  notes: string;
  workspaceId: typeof WORKSPACE_ID;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ApsAccessLog {
  id: string;
  eventId: string;
  eventTitle: string;
  memberId: string;
  memberNumber: number;
  memberName: string;
  scannedCode: string;
  result: 'consentito' | 'scaduto' | 'non_trovato';
  checkedDate: string;
  checkedByName: string;
  workspaceId: typeof WORKSPACE_ID;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface ApsEventRegistration {
  id: string;
  eventId: string;
  eventTitle: string;
  eventDate: string;
  attendeeName: string;
  attendeeEmail: string;
  attendeePhone: string;
  memberId: string;
  ownerUid: string;
  feeAmount: number;
  paymentStatus: 'gratuito' | 'da_pagare' | 'pagato';
  paymentMethod: 'carta_online' | 'bonifico' | 'satispay' | 'contanti' | 'pos' | 'nessuno';
  checkedIn: boolean;
  syncedToCash: boolean;
  notes: string;
  workspaceId: typeof WORKSPACE_ID;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ApsPrivateMessage {
  id: string;
  threadOwnerUid: string;
  threadOwnerName: string;
  senderUid: string;
  senderName: string;
  senderRole: 'socio' | 'direttivo';
  text: string;
  attachmentUrl: string;
  readByAdmin: boolean;
  readByMember: boolean;
  workspaceId: typeof WORKSPACE_ID;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface ApsDocumentItem {
  id: string;
  docType: 'modello' | 'documento' | 'documento_socio';
  category:
    | 'verbale_assemblea'
    | 'verbale_direttivo'
    | 'ammissione'
    | 'convocazione'
    | 'privacy_gdpr'
    | 'documento_identita'
    | 'certificato'
    | 'altro';
  title: string;
  content: string;
  fileName: string;
  fileUrl: string;
  memberId: string;
  memberName: string;
  memberOwnerUid: string;
  updatedByName: string;
  workspaceId: typeof WORKSPACE_ID;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ApsDeadline {
  id: string;
  title: string;
  category: 'runts' | 'fiscale' | 'tesseramento' | 'assicurazione' | 'assemblea' | 'altro';
  dueDate: string;
  reminderDays: number;
  status: 'da_fare' | 'completata';
  assignedTo: string;
  notes: string;
  workspaceId: typeof WORKSPACE_ID;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CloudSnapshot {
  id: string;
  label: string;
  createdByName: string;
  ownerUid: string;
  summary: string;
  itemCount: number;
  payloadJson: string;
  workspaceId: typeof WORKSPACE_ID;
  createdBy: string;
  createdAt?: Timestamp;
}

export type NavSection =
  | 'personal'
  | 'overview'
  | 'governance'
  | 'spaces'
  | 'aps'
  | 'inventory'
  | 'economy'
  | 'wiki'
  | 'sovereignty'
  | 'admin';

export const DEFAULT_NAV_LABELS: Record<NavSection, string> = {
  personal: 'La Mia Pagina',
  overview: 'Quadro Operativo',
  governance: 'Governance & Assemblee',
  spaces: 'Spazi, Calendario & Turni',
  aps: 'APS, Soci & RUNTS',
  inventory: 'Magazzino QR & Prestiti',
  economy: 'Cassa, Rimborsi & GAS',
  wiki: 'Manuale Casale & Archivio',
  sovereignty: 'Backup & Log Modifiche',
  admin: 'Admin & Back-End',
};

let activeSettingsSnapshot: WorkspaceSettings = DEFAULT_SETTINGS;

export function syncActiveSettings(settings: WorkspaceSettings) {
  activeSettingsSnapshot = settings;
}

export function getNavLabel(id: NavSection): string {
  const custom = activeSettingsSnapshot.navLabels?.[id]?.trim();
  if (custom) return custom;
  return DEFAULT_NAV_LABELS[id] ?? id;
}

export function getCircleLabel(id: CircleId): string {
  const custom = activeSettingsSnapshot.circleLabels?.[id]?.trim();
  if (custom) return custom;
  return CIRCLES.find((c) => c.id === id)?.label ?? id;
}

export function getCircleShort(id: CircleId): string {
  const custom = activeSettingsSnapshot.circleLabels?.[id]?.trim();
  if (custom) return custom;
  return CIRCLES.find((c) => c.id === id)?.short ?? id;
}

export function getSpaceName(id: SpaceId): string {
  const custom = activeSettingsSnapshot.spaceLabels?.[id]?.trim();
  if (custom) return custom;
  return CASALE_SPACES.find((s) => s.id === id)?.name ?? id;
}

export function getFundLabel(id: FundId): string {
  const custom = activeSettingsSnapshot.fundLabels?.[id]?.trim();
  if (custom) return custom;
  return FUNDS.find((f) => f.id === id)?.label ?? id;
}

export function daysUntil(dateStr: string): number | null {
  if (!dateStr) return null;
  const target = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function hoursUntilEvent(dateStr: string, startTime: string): number | null {
  if (!dateStr || !startTime) return null;
  const target = new Date(`${dateStr}T${startTime}:00`);
  if (Number.isNaN(target.getTime())) return null;
  return (target.getTime() - Date.now()) / (1000 * 60 * 60);
}

export function formatEuro(amount: number): string {
  return new Intl.NumberFormat('it-IT', {
    style: 'currency',
    currency: 'EUR',
  }).format(amount);
}

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}-${Date.now().toString(36)}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}
