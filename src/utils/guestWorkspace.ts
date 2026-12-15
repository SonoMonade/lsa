import type {
  ApsDeadline,
  ApsMember,
  ApsPayment,
  Assembly,
  CasaleEvent,
  CashEntry,
  CourseItem,
  EquipmentItem,
  ExternalContact,
  GasOrder,
  GasProduct,
  InventoryItem,
  Member,
  PollItem,
  ReimbursementItem,
  TaskItem,
  WikiPage,
} from '../types';
import { WORKSPACE_ID } from '../types';

export const GUEST_UID = 'guest-ospite-local';
const GUEST_NAME_KEY = 'lsa100celle_guest_name_v1';
const GUEST_MODE_KEY = 'lsa100celle_guest_mode_v1';

export function loadGuestName(): string {
  try {
    return localStorage.getItem(GUEST_NAME_KEY) || 'Ospite Casale';
  } catch {
    return 'Ospite Casale';
  }
}

export function saveGuestName(name: string) {
  try {
    localStorage.setItem(GUEST_NAME_KEY, name.trim().slice(0, 60) || 'Ospite Casale');
  } catch {
    // Ignore storage quota errors
  }
}

export function loadGuestModeFlag(): boolean {
  try {
    return sessionStorage.getItem(GUEST_MODE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveGuestModeFlag(active: boolean) {
  try {
    if (active) sessionStorage.setItem(GUEST_MODE_KEY, '1');
    else sessionStorage.removeItem(GUEST_MODE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function offsetIsoDate(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export interface GuestWorkspaceBundle {
  members: Member[];
  contacts: ExternalContact[];
  assemblies: Assembly[];
  tasks: TaskItem[];
  polls: PollItem[];
  events: CasaleEvent[];
  inventory: InventoryItem[];
  equipment: EquipmentItem[];
  cashEntries: CashEntry[];
  reimbursements: ReimbursementItem[];
  gasCatalog: GasProduct[];
  gasOrders: GasOrder[];
  courses: CourseItem[];
  wikiPages: WikiPage[];
  apsMembers: ApsMember[];
  apsPayments: ApsPayment[];
  apsDeadlines: ApsDeadline[];
}

export function getGuestWorkspaceData(guestName: string): GuestWorkspaceBundle {
  const today = offsetIsoDate(0);
  const in1Day = offsetIsoDate(1);
  const in3Days = offsetIsoDate(3);
  const in5Days = offsetIsoDate(5);
  const nextYear = offsetIsoDate(300);
  const soonExpiry = offsetIsoDate(12);
  const year = new Date().getFullYear();

  const members: Member[] = [
    {
      id: GUEST_UID,
      uid: GUEST_UID,
      displayName: guestName || 'Ospite Casale',
      circle: 'assemblea',
      roleLabel: 'Ospite in anteprima',
      skills: ['Assemblea', 'Esplorazione'],
      isActive: true,
      workspaceId: WORKSPACE_ID,
    },
    {
      id: 'demo-m-1',
      uid: 'demo-m-1',
      displayName: 'Chiara R.',
      circle: 'taverna',
      roleLabel: 'Referente Taverna',
      skills: ['Cucina', 'Spina', 'Ordini birra'],
      isActive: true,
      workspaceId: WORKSPACE_ID,
    },
    {
      id: 'demo-m-2',
      uid: 'demo-m-2',
      displayName: 'Matteo D.',
      circle: 'ciclofficina',
      roleLabel: 'Meccanico Ciclofficina',
      skills: ['Freni', 'Centraruote', 'Saldatura'],
      isActive: true,
      workspaceId: WORKSPACE_ID,
    },
    {
      id: 'demo-m-3',
      uid: 'demo-m-3',
      displayName: 'Sara V.',
      circle: 'mercato_gas',
      roleLabel: 'Coordinamento GAS',
      skills: ['Produttori locali', 'Cassa'],
      isActive: true,
      workspaceId: WORKSPACE_ID,
    },
  ];

  const contacts: ExternalContact[] = [
    {
      id: 'demo-c-1',
      name: 'Birrificio Artigianale Agro Romano',
      category: 'fornitore',
      contactInfo: 'ordini@birrificio-demo.example · Consegna giovedì',
      notes: 'Fusti 20L con vuoto a rendere',
      workspaceId: WORKSPACE_ID,
      createdBy: GUEST_UID,
    },
    {
      id: 'demo-c-2',
      name: 'Cooperativa Orti Sabini',
      category: 'fornitore',
      contactInfo: 'mercato@ortisabini-demo.example',
      notes: 'Cassette verdure biologiche per GAS del sabato',
      workspaceId: WORKSPACE_ID,
      createdBy: GUEST_UID,
    },
  ];

  const assemblies: Assembly[] = [
    {
      id: 'demo-asm-1',
      title: 'Assemblea di Gestione del Casale',
      date: today,
      circle: 'assemblea',
      status: 'in_corso',
      odgItems: [
        { id: 'odg-1', title: 'Calendario serate e turni Taverna', minutes: 15, proposer: 'Chiara R.', done: true },
        { id: 'odg-2', title: 'Rinnovo tessere APS e festa di primavera', minutes: 20, proposer: 'Sara V.', done: false },
        { id: 'odg-3', title: 'Acquisto camere d’aria Ciclofficina', minutes: 10, proposer: 'Matteo D.', done: false },
      ],
      blocks: [
        { id: 'blk-1', type: 'intestazione', content: 'Apertura assemblea e giro presenze GdL' },
        { id: 'blk-2', type: 'testo', content: 'Confermata apertura Taverna venerdì e sabato con turno cassa doppio.' },
        { id: 'blk-3', type: 'decisione', content: 'Approvato fondo 180€ per manutenzione impianto spina e bicchieri riutilizzabili.' },
        { id: 'blk-4', type: 'impegno', content: '@Chiara verificare scorta fusti IPA prima di giovedì sera' },
      ],
      workspaceId: WORKSPACE_ID,
      createdBy: GUEST_UID,
    },
  ];

  const tasks: TaskItem[] = [
    {
      id: 'demo-task-1',
      title: 'Controllare bombola CO2 e pulizia impianto spina',
      circle: 'taverna',
      assigneeName: 'Chiara R.',
      dueDate: in1Day,
      status: 'in_corso',
      sourceAssemblyId: 'demo-asm-1',
      sourceEquipmentId: '',
      comments: [],
      workspaceId: WORKSPACE_ID,
      createdBy: GUEST_UID,
    },
    {
      id: 'demo-task-2',
      title: 'Preparare locandina Mercato Contadino + QR iscrizione',
      circle: 'comunicazione',
      assigneeName: 'Sara V.',
      dueDate: in3Days,
      status: 'da_fare',
      sourceAssemblyId: 'demo-asm-1',
      sourceEquipmentId: '',
      comments: [],
      workspaceId: WORKSPACE_ID,
      createdBy: GUEST_UID,
    },
    {
      id: 'demo-task-3',
      title: 'Revisionare compressore Ciclofficina',
      circle: 'ciclofficina',
      assigneeName: 'Matteo D.',
      dueDate: in5Days,
      status: 'da_fare',
      sourceAssemblyId: '',
      sourceEquipmentId: 'demo-eq-2',
      comments: [],
      workspaceId: WORKSPACE_ID,
      createdBy: GUEST_UID,
    },
  ];

  const polls: PollItem[] = [
    {
      id: 'demo-poll-1',
      title: 'Data prossima giornata di pulizie collettive del Cortile',
      description: 'Scegliamo la mattina migliore per sistemare gazebo, pergola e orto.',
      circle: 'manutenzione',
      pollType: 'data',
      optionLabels: ['Sabato mattina 10:00', 'Domenica mattina 10:30', 'Mercoledì pomeriggio 17:00'],
      status: 'aperto',
      workspaceId: WORKSPACE_ID,
      createdBy: GUEST_UID,
    },
  ];

  const events: CasaleEvent[] = [
    {
      id: 'demo-ev-1',
      title: 'Assemblea Generale + Cena Sociale',
      spaceId: 'taverna',
      circle: 'assemblea',
      date: today,
      startTime: '19:00',
      endTime: '23:00',
      recurrence: 'settimanale',
      status: 'pubblico',
      promoTextReady: true,
      promoGraphicReady: true,
      promoPublished: true,
      shifts: [
        { id: 'sh-1', role: 'Bar / Spina', startTime: '19:30', endTime: '22:30', volunteerUid: 'demo-m-1', volunteerName: 'Chiara R.' },
        { id: 'sh-2', role: 'Cassa & Accoglienza', startTime: '19:30', endTime: '22:30', volunteerUid: '', volunteerName: '' },
      ],
      notes: 'Ingresso libero con sottoscrizione per il Casale.',
      registrationEnabled: true,
      registrationFee: 0,
      workspaceId: WORKSPACE_ID,
      createdBy: GUEST_UID,
    },
    {
      id: 'demo-ev-2',
      title: 'Ciclofficina Popolare Aperta',
      spaceId: 'ciclofficina',
      circle: 'ciclofficina',
      date: in1Day,
      startTime: '17:00',
      endTime: '20:00',
      recurrence: 'settimanale',
      status: 'pubblico',
      promoTextReady: true,
      promoGraphicReady: true,
      promoPublished: false,
      shifts: [
        { id: 'sh-3', role: 'Meccanico di turno', startTime: '17:00', endTime: '20:00', volunteerUid: 'demo-m-2', volunteerName: 'Matteo D.' },
        { id: 'sh-4', role: 'Accoglienza & Tessere', startTime: '17:00', endTime: '19:30', volunteerUid: '', volunteerName: '' },
      ],
      notes: 'Autoriparazione guidata e recupero biciclette.',
      registrationEnabled: false,
      registrationFee: 0,
      workspaceId: WORKSPACE_ID,
      createdBy: GUEST_UID,
    },
    {
      id: 'demo-ev-3',
      title: 'Mercato Contadino & Ritiro GAS',
      spaceId: 'cortile_mercato',
      circle: 'mercato_gas',
      date: in3Days,
      startTime: '09:30',
      endTime: '14:00',
      recurrence: 'settimanale',
      status: 'pubblico',
      promoTextReady: true,
      promoGraphicReady: false,
      promoPublished: false,
      shifts: [
        { id: 'sh-5', role: 'Montaggio Gazebo', startTime: '08:30', endTime: '10:00', volunteerUid: '', volunteerName: '' },
        { id: 'sh-6', role: 'Banco GAS', startTime: '10:00', endTime: '13:30', volunteerUid: 'demo-m-3', volunteerName: 'Sara V.' },
      ],
      notes: 'Produttori locali a filiera corta nel cortile.',
      registrationEnabled: true,
      registrationFee: 5,
      workspaceId: WORKSPACE_ID,
      createdBy: GUEST_UID,
    },
  ];

  const inventory: InventoryItem[] = [
    {
      id: 'demo-inv-1',
      name: 'Birra Artigianale IPA (Fusto 20L)',
      category: 'birra_vino',
      location: 'Cella Frigo Taverna',
      quantity: 2,
      dischargeUnit: 'fusti',
      purchaseUnit: 'fusto 20L',
      unitsPerPack: 1,
      minThreshold: 2,
      expiryDate: soonExpiry,
      emptyReturnables: 3,
      supplier: 'Birrificio Agro Romano',
      qrCode: 'LSA-INV-IPA20',
      workspaceId: WORKSPACE_ID,
      createdBy: GUEST_UID,
    },
    {
      id: 'demo-inv-2',
      name: 'Acqua Frizzante Vetro 1L',
      category: 'bevande',
      location: 'Dispensa Bar',
      quantity: 24,
      dischargeUnit: 'bottiglie',
      purchaseUnit: 'cassa da 12',
      unitsPerPack: 12,
      minThreshold: 12,
      expiryDate: nextYear,
      emptyReturnables: 18,
      supplier: 'Distributore Locale',
      qrCode: 'LSA-INV-ACQ1L',
      workspaceId: WORKSPACE_ID,
      createdBy: GUEST_UID,
    },
  ];

  const equipment: EquipmentItem[] = [
    {
      id: 'demo-eq-1',
      name: 'Impianto Audio 2 Casse + Mixer',
      category: 'audio_video',
      status: 'disponibile',
      borrowerName: '',
      expectedReturnDate: '',
      faultNote: '',
      location: 'Ripostiglio Palco',
      qrCode: 'LSA-EQ-AUDIO1',
      workspaceId: WORKSPACE_ID,
      createdBy: GUEST_UID,
    },
    {
      id: 'demo-eq-2',
      name: 'Compressore Aria Ciclofficina',
      category: 'ciclofficina',
      status: 'manutenzione',
      borrowerName: '',
      expectedReturnDate: '',
      faultNote: 'Raccordo manometro da sostituire',
      location: 'Rimessa Est',
      qrCode: 'LSA-EQ-COMP1',
      workspaceId: WORKSPACE_ID,
      createdBy: GUEST_UID,
    },
  ];

  const cashEntries: CashEntry[] = [
    {
      id: 'demo-cash-1',
      fund: 'taverna',
      entryType: 'chiusura_serata',
      amount: 420,
      electronicAmount: 135,
      floatAmount: 80,
      description: 'Chiusura serata Taverna & Concerto benefit',
      date: today,
      reimbursedFromId: '',
      createdByName: 'Chiara R.',
      workspaceId: WORKSPACE_ID,
      createdBy: GUEST_UID,
    },
    {
      id: 'demo-cash-2',
      fund: 'fondo_casale',
      entryType: 'uscita',
      amount: 95,
      electronicAmount: 0,
      floatAmount: 0,
      description: 'Materiale elettrico e lampadine pergola',
      date: today,
      reimbursedFromId: '',
      createdByName: 'Matteo D.',
      workspaceId: WORKSPACE_ID,
      createdBy: GUEST_UID,
    },
  ];

  const reimbursements: ReimbursementItem[] = [
    {
      id: 'demo-reimb-1',
      title: 'Spesa ortaggi e spezie cucina popolare',
      amount: 48.5,
      fund: 'taverna',
      requesterUid: 'demo-m-1',
      requesterName: 'Chiara R.',
      date: today,
      receiptNote: 'Scontrino mercato rionale allegato in cassa',
      receiptPreviewUrl: '',
      status: 'da_rimborsare',
      workspaceId: WORKSPACE_ID,
      createdBy: GUEST_UID,
    },
  ];

  const gasCatalog: GasProduct[] = [
    {
      id: 'demo-gas-1',
      producer: 'Cooperativa Orti Sabini',
      productName: 'Cassetta Verdure Bio di Stagione (5 kg)',
      unit: 'cassetta',
      price: 14,
      available: true,
      deliveryDate: in3Days,
      windowOpen: true,
      workspaceId: WORKSPACE_ID,
      createdBy: GUEST_UID,
    },
    {
      id: 'demo-gas-2',
      producer: 'Forno Contadino Prenestino',
      productName: 'Pane Pasta Madre 1 kg',
      unit: 'pagnotta',
      price: 5.5,
      available: true,
      deliveryDate: in3Days,
      windowOpen: true,
      workspaceId: WORKSPACE_ID,
      createdBy: GUEST_UID,
    },
  ];

  const gasOrders: GasOrder[] = [
    {
      id: 'demo-gord-1',
      productId: 'demo-gas-1',
      producer: 'Cooperativa Orti Sabini',
      productName: 'Cassetta Verdure Bio di Stagione (5 kg)',
      unit: 'cassetta',
      unitPrice: 14,
      quantity: 1,
      totalPrice: 14,
      buyerUid: 'demo-m-3',
      buyerName: 'Sara V.',
      deliveryDate: in3Days,
      pickedUp: false,
      workspaceId: WORKSPACE_ID,
      createdBy: GUEST_UID,
    },
  ];

  const courses: CourseItem[] = [
    {
      id: 'demo-course-1',
      title: 'Teatro Popolare & Improvvisazione',
      teacherName: 'Elena M.',
      schedule: 'Martedì 19:00 – 21:00',
      spaceId: 'sala_corsi',
      suggestedFee: 15,
      participantsCount: 14,
      collectedTotal: 210,
      status: 'attivo',
      enrolledMembers: [
        { id: 'cp-1', name: 'Luca B.', contact: 'luca@demo.example', paid: true },
        { id: 'cp-2', name: 'Giulia T.', contact: 'giulia@demo.example', paid: true },
      ],
      attendanceSessions: [
        { id: 'cs-1', date: today, topic: 'Lezione aperta di improvvisazione', presentIds: ['cp-1', 'cp-2'] },
      ],
      workspaceId: WORKSPACE_ID,
      createdBy: GUEST_UID,
    },
  ];

  const wikiPages: WikiPage[] = [
    {
      id: 'demo-wiki-1',
      title: 'Guida Rapida: Aprire e Chiudere il Casale',
      category: 'manuale_casale',
      circle: 'manutenzione',
      content: '1. Controllare il quadro elettrico generale in Taverna.\n2. Verificare chiusura cancello pedonale e gas cucina prima di uscire.\n3. Registrare la chiusura cassa nella sezione Cassa, Rimborsi & GAS.',
      version: 2,
      fileName: '',
      fileType: '',
      fileUrl: '',
      updatedByName: 'Chiara R.',
      workspaceId: WORKSPACE_ID,
      createdBy: GUEST_UID,
    },
  ];

  const apsMembers: ApsMember[] = [
    {
      id: 'demo-aps-1',
      memberNumber: 1,
      fullName: guestName || 'Ospite Casale',
      fiscalCode: 'DEMO00A00H501X',
      birthDate: '1992-05-14',
      birthPlace: 'Roma',
      address: 'Via Centocelle 100, Roma',
      email: 'ospite@demo.example',
      phone: '',
      category: 'ordinario',
      status: 'attivo',
      applicationDate: today,
      admissionDate: today,
      cardExpiry: nextYear,
      annualFee: 10,
      privacyAccepted: true,
      renewals: [{ year, date: today, amount: 10, receiptNumber: `RIC-${year}-0001`, method: 'contanti' }],
      lastReminderSentAt: '',
      notes: 'Tessera demo in Modalità Ospite',
      ownerUid: GUEST_UID,
      workspaceId: WORKSPACE_ID,
      createdBy: GUEST_UID,
    },
  ];

  const apsPayments: ApsPayment[] = [
    {
      id: 'demo-pay-1',
      receiptNumber: `RIC-${year}-0001`,
      memberId: 'demo-aps-1',
      memberOwnerUid: GUEST_UID,
      memberName: guestName || 'Ospite Casale',
      memberFiscalCode: 'DEMO00A00H501X',
      amount: 10,
      method: 'contanti',
      paymentDate: today,
      year,
      causal: `Quota associativa annuale ${year}`,
      status: 'pagato',
      externalRef: 'DEMO',
      etsSection: 'A_interesse_generale',
      workspaceId: WORKSPACE_ID,
      createdBy: GUEST_UID,
    },
  ];

  const apsDeadlines: ApsDeadline[] = [
    {
      id: 'demo-dl-1',
      title: 'Deposito Rendiconto ETS sul portale RUNTS',
      category: 'runts',
      dueDate: offsetIsoDate(30),
      reminderDays: 15,
      status: 'da_fare',
      assignedTo: 'Direttivo APS',
      notes: 'Genera il Modello D direttamente dalla tab Rendiconto ETS.',
      workspaceId: WORKSPACE_ID,
      createdBy: GUEST_UID,
    },
  ];

  return {
    members,
    contacts,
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
    apsMembers,
    apsPayments,
    apsDeadlines,
  };
}
