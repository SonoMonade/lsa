import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { QRCodeSVG } from 'qrcode.react';
import {
  BadgeCheck,
  BarChart3,
  BellRing,
  Check,
  ClipboardCheck,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  FolderOpen,
  Mail,
  Megaphone,
  MessageSquare,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Save,
  ScanLine,
  Search,
  Settings,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  ApsAccessLog,
  ApsCommunication,
  ApsConfig,
  ApsDeadline,
  ApsDocumentItem,
  ApsEventRegistration,
  ApsInvoice,
  ApsMember,
  ApsPayment,
  ApsPrivateMessage,
  CasaleEvent,
  CashEntry,
  CourseItem,
  WorkspaceSettings,
} from '../types';
import {
  DEFAULT_APS_CONFIG,
  daysUntil,
  formatEuro,
  makeSafeId,
  WORKSPACE_ID,
} from '../types';
import {
  buildMailtoUrl,
  buildSmsUrl,
  buildWhatsAppUrl,
  computeModelloDEts,
  downloadLibroSociHtml,
  downloadReceiptHtml,
  downloadRendicontoEtsHtml,
  exportLibroSociCsv,
  exportRendicontoEtsCsv,
  getMemberEffectiveState,
  nextReceiptNumber,
  nextRuntsMemberNumber,
  paymentMethodLabel,
} from '../utils/apsDocuments';
import { buildReceiptEmailUrl } from '../utils/apsExtendedDocuments';
import { ApsAccountingAndSdiPanel } from './ApsAccountingAndSdiPanel';
import { ApsAccessAndEventsPanel } from './ApsAccessAndEventsPanel';
import { ApsDocsAgendaChatPanel, MemberPrivateChatAndDocsBox } from './ApsDocsAgendaChatPanel';

interface Props {
  userUid: string;
  userName: string;
  userEmail: string;
  isAdmin: boolean;
  settings: WorkspaceSettings;
  apsMembers: ApsMember[];
  apsPayments: ApsPayment[];
  apsCommunications: ApsCommunication[];
  apsInvoices: ApsInvoice[];
  apsAccessLogs: ApsAccessLog[];
  apsEventRegistrations: ApsEventRegistration[];
  apsPrivateMessages: ApsPrivateMessage[];
  apsDocuments: ApsDocumentItem[];
  apsDeadlines: ApsDeadline[];
  events: CasaleEvent[];
  cashEntries: CashEntry[];
  courses: CourseItem[];
  onOpenPublicEnrollment: () => void;
  onOpenEventRegPortal: (eventId: string) => void;
  onNotify: (msg: string) => void;
}

type ApsTab =
  | 'libro'
  | 'tessere'
  | 'pagamenti'
  | 'iscrizioni'
  | 'rendiconto'
  | 'comunicazioni'
  | 'fatture_sdi'
  | 'accessi_eventi'
  | 'modelli_chat';

const COMM_TEMPLATES: {
  id: string;
  label: string;
  subject: string;
  body: string;
}[] = [
  {
    id: 'assemblea',
    label: 'Convocazione Assemblea',
    subject: 'Convocazione Assemblea Ordinaria dei Soci',
    body: 'Care socie e cari soci,\n\nsiete convocati all’Assemblea Ordinaria dell’Associazione presso il Casale per discutere l’Ordine del Giorno condiviso, il calendario attività e l’approvazione del rendiconto ETS.\n\nVi aspettiamo!',
  },
  {
    id: 'rinnovo',
    label: 'Promemoria Rinnovo Tessera',
    subject: 'Promemoria rinnovo tessera associativa annuale',
    body: 'Ciao,\n\nla tua tessera associativa è in scadenza o scaduta. Puoi rinnovare la quota annuale direttamente al Casale oppure tramite il link online dedicato e ricevere subito la ricevuta digitale.\n\nGrazie per il tuo sostegno!',
  },
  {
    id: 'evento',
    label: 'Avviso Evento al Casale',
    subject: 'Prossimo appuntamento e serata al Casale',
    body: 'Ciao,\n\nti segnaliamo i prossimi appuntamenti aperti al Casale (Taverna, Mercato, Ciclofficina e laboratori). Passa a trovarci o candidati per un turno volontario!\n\nA presto!',
  },
  {
    id: 'newsletter',
    label: 'Newsletter Mensile',
    subject: 'Aggiornamenti mensili dal Casale',
    body: 'Ciao a tutte e tutti,\n\necco il riepilogo delle attività del mese, i nuovi corsi e gli ordini GAS aperti. Grazie per far parte attiva della nostra APS!',
  },
];

function oneYearFrom(dateIso?: string): string {
  const base = dateIso && !Number.isNaN(new Date(`${dateIso}T12:00:00`).getTime())
    ? new Date(`${dateIso}T12:00:00`)
    : new Date();
  const today = new Date();
  const ref = base > today ? base : today;
  ref.setFullYear(ref.getFullYear() + 1);
  return ref.toISOString().slice(0, 10);
}

export const ApsSuiteView: React.FC<Props> = ({
  userUid,
  userName,
  userEmail,
  isAdmin,
  settings,
  apsMembers,
  apsPayments,
  apsCommunications,
  apsInvoices,
  apsAccessLogs,
  apsEventRegistrations,
  apsPrivateMessages,
  apsDocuments,
  apsDeadlines,
  events,
  cashEntries,
  courses,
  onOpenPublicEnrollment,
  onOpenEventRegPortal,
  onNotify,
}) => {
  const apsConfig: ApsConfig = { ...DEFAULT_APS_CONFIG, ...(settings.apsConfig || {}) };
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const currentYear = new Date().getFullYear();

  const [tab, setTab] = useState<ApsTab>('libro');
  const [searchQuery, setSearchQuery] = useState('');
  const [stateFilter, setStateFilter] = useState<string>('all');

  // Add Member Form
  const [showAddMember, setShowAddMember] = useState(false);
  const [mFullName, setMFullName] = useState('');
  const [mFiscalCode, setMFiscalCode] = useState('');
  const [mBirthDate, setMBirthDate] = useState('');
  const [mBirthPlace, setMBirthPlace] = useState('');
  const [mAddress, setMAddress] = useState('');
  const [mEmail, setMEmail] = useState('');
  const [mPhone, setMPhone] = useState('');
  const [mCategory, setMCategory] = useState<ApsMember['category']>('ordinario');
  const [mFee, setMFee] = useState(String(apsConfig.defaultAnnualFee || 10));
  const [mPayMethod, setMPayMethod] = useState<ApsPayment['method']>('contanti');
  const [mRecordPayment, setMRecordPayment] = useState(true);
  const [mNotes, setMNotes] = useState('');

  // Inline Edit Member
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [editMember, setEditMember] = useState<Partial<ApsMember>>({});
  const [confirmDeleteMemberId, setConfirmDeleteMemberId] = useState<string | null>(null);

  // Digital QR Card Modal
  const [qrCardMember, setQrCardMember] = useState<ApsMember | null>(null);

  // New Payment Form
  const [showNewPayment, setShowNewPayment] = useState(false);
  const [payMemberId, setPayMemberId] = useState('');
  const [payAmount, setPayAmount] = useState(String(apsConfig.defaultAnnualFee || 10));
  const [payMethod, setPayMethod] = useState<ApsPayment['method']>('carta_online');
  const [payDate, setPayDate] = useState(todayIso);
  const [payCausal, setPayCausal] = useState(`Quota associativa annuale ${currentYear}`);
  const [payStatus, setPayStatus] = useState<ApsPayment['status']>('pagato');
  const [payRef, setPayRef] = useState('');
  const [payEtsSection, setPayEtsSection] =
    useState<ApsPayment['etsSection']>('A_interesse_generale');

  // APS Config Editor (Fiscal Code, RUNTS, IBAN, Online Payment URL, L.398/91, SDI)
  const [showApsConfig, setShowApsConfig] = useState(false);
  const [cfgDraft, setCfgDraft] = useState<ApsConfig>(apsConfig);
  const [savingCfg, setSavingCfg] = useState(false);

  // ETS Modello D Year
  const [etsYear, setEtsYear] = useState<number>(currentYear);

  // Communications composer
  const [commChannel, setCommChannel] = useState<ApsCommunication['channel']>('email');
  const [commAudience, setCommAudience] =
    useState<ApsCommunication['audience']>('tutti_attivi');
  const [commSubject, setCommSubject] = useState(COMM_TEMPLATES[0].subject);
  const [commBody, setCommBody] = useState(COMM_TEMPLATES[0].body);
  const [commAttachmentUrl, setCommAttachmentUrl] = useState('');
  const [selectedMailingListId, setSelectedMailingListId] = useState('');
  const [newListName, setNewListName] = useState('');
  const [newListMemberIds, setNewListMemberIds] = useState<string[]>([]);
  const [showMailingListBuilder, setShowMailingListBuilder] = useState(false);

  // Derived Member Stats
  const memberStats = useMemo(() => {
    let attivi = 0;
    let inScadenza = 0;
    let scaduti = 0;
    let inAttesa = 0;
    for (const m of apsMembers) {
      const st = getMemberEffectiveState(m);
      if (st === 'attivo') attivi++;
      else if (st === 'in_scadenza') inScadenza++;
      else if (st === 'scaduto') scaduti++;
      else if (st === 'in_attesa') inAttesa++;
    }
    return { attivi, inScadenza, scaduti, inAttesa, total: apsMembers.length };
  }, [apsMembers]);

  const sortedMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...apsMembers]
      .filter((m) => {
        const eff = getMemberEffectiveState(m);
        if (stateFilter !== 'all' && eff !== stateFilter) return false;
        if (!q) return true;
        return (
          m.fullName.toLowerCase().includes(q) ||
          m.fiscalCode.toLowerCase().includes(q) ||
          m.email.toLowerCase().includes(q) ||
          String(m.memberNumber).includes(q)
        );
      })
      .sort((a, b) => {
        if (a.status === 'in_attesa' && b.status !== 'in_attesa') return -1;
        if (b.status === 'in_attesa' && a.status !== 'in_attesa') return 1;
        return (b.memberNumber || 0) - (a.memberNumber || 0);
      });
  }, [apsMembers, searchQuery, stateFilter]);

  const pendingOnlineMembers = useMemo(
    () => apsMembers.filter((m) => m.status === 'in_attesa'),
    [apsMembers]
  );

  const renewalQueue = useMemo(
    () =>
      apsMembers.filter((m) => {
        const st = getMemberEffectiveState(m);
        return st === 'in_scadenza' || st === 'scaduto';
      }),
    [apsMembers]
  );

  const sortedPayments = useMemo(
    () => [...apsPayments].sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || '')),
    [apsPayments]
  );

  const etsSummary = useMemo(
    () => computeModelloDEts(etsYear, cashEntries, apsPayments, courses),
    [etsYear, cashEntries, apsPayments, courses]
  );

  const mailingLists = apsConfig.mailingLists || [];

  const commRecipients = useMemo(() => {
    if (commAudience === 'lista_personalizzata' && selectedMailingListId) {
      const list = mailingLists.find((l) => l.id === selectedMailingListId);
      if (list) {
        const set = new Set(list.memberIds);
        return apsMembers.filter((m) => set.has(m.id));
      }
    }
    return apsMembers.filter((m) => {
      const st = getMemberEffectiveState(m);
      if (commAudience === 'tutti_attivi') return st === 'attivo' || st === 'in_scadenza';
      if (commAudience === 'in_scadenza') return st === 'in_scadenza';
      if (commAudience === 'scaduti') return st === 'scaduto';
      if (commAudience === 'volontari')
        return m.category === 'volontario' && (st === 'attivo' || st === 'in_scadenza');
      return true;
    });
  }, [apsMembers, commAudience, mailingLists, selectedMailingListId]);

  const handleCreateMailingList = async () => {
    if (!newListName.trim() || newListMemberIds.length === 0) {
      onNotify('Inserisci un nome lista e seleziona almeno un socio.');
      return;
    }
    const nextList = {
      id: makeSafeId('ml'),
      name: newListName.trim().slice(0, 60),
      memberIds: newListMemberIds,
    };
    try {
      await setDoc(doc(db, 'settings', 'workspace'), {
        ...settings,
        apsConfig: {
          ...apsConfig,
          mailingLists: [...mailingLists, nextList],
        },
        workspaceId: WORKSPACE_ID,
        updatedBy: userUid,
        updatedAt: serverTimestamp(),
      });
      setNewListName('');
      setNewListMemberIds([]);
      setShowMailingListBuilder(false);
      setCommAudience('lista_personalizzata');
      setSelectedMailingListId(nextList.id);
      onNotify(`Mailing list "${nextList.name}" creata (${nextList.memberIds.length} soci).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/workspace');
    }
  };

  const enrollmentUrl = useMemo(() => {
    if (typeof window === 'undefined') return '?iscrizione=1';
    return `${window.location.origin}${window.location.pathname}?iscrizione=1`;
  }, []);

  // --- ACTIONS ---
  const handleSaveApsConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCfg(true);
    try {
      const payload = {
        ...settings,
        apsConfig: {
          ...apsConfig,
          legalName: cfgDraft.legalName.trim().slice(0, 80) || DEFAULT_APS_CONFIG.legalName,
          fiscalCode: cfgDraft.fiscalCode.trim().toUpperCase().slice(0, 20),
          runtsNumber: cfgDraft.runtsNumber.trim().slice(0, 40),
          legalAddress: cfgDraft.legalAddress.trim().slice(0, 120),
          defaultAnnualFee: Math.max(0, Number(cfgDraft.defaultAnnualFee) || 0),
          iban: cfgDraft.iban.trim().toUpperCase().slice(0, 40),
          onlinePaymentUrl: cfgDraft.onlinePaymentUrl.trim().slice(0, 240),
          presidentName: cfgDraft.presidentName.trim().slice(0, 80),
          regime398Enabled: !!cfgDraft.regime398Enabled,
          sdiCode: cfgDraft.sdiCode.trim().toUpperCase().slice(0, 12) || '0000000',
          vatNumber: (cfgDraft.vatNumber || '').trim().toUpperCase().slice(0, 20),
          pecEmail: (cfgDraft.pecEmail || '').trim().slice(0, 120),
          gdprController: (cfgDraft.gdprController || '').trim().slice(0, 80),
        },
        workspaceId: WORKSPACE_ID,
        updatedBy: userUid,
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'settings', 'workspace'), payload);
      setShowApsConfig(false);
      onNotify('Dati fiscali APS, RUNTS e link pagamenti online salvati.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/workspace');
    } finally {
      setSavingCfg(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mFullName.trim()) return;
    const id = makeSafeId('socio');
    const progNum = nextRuntsMemberNumber(apsMembers);
    const fee = Math.max(0, Number(mFee) || apsConfig.defaultAnnualFee || 10);
    const expiry = oneYearFrom(todayIso);
    const receiptNum = nextReceiptNumber(apsPayments, currentYear);

    const renewals = mRecordPayment && fee > 0
      ? [{ year: currentYear, date: todayIso, amount: fee, receiptNumber: receiptNum, method: mPayMethod }]
      : [];

    try {
      await setDoc(doc(db, 'apsMembers', id), {
        memberNumber: progNum,
        fullName: mFullName.trim().slice(0, 100),
        fiscalCode: mFiscalCode.trim().toUpperCase().slice(0, 20),
        birthDate: mBirthDate,
        birthPlace: mBirthPlace.trim().slice(0, 80),
        address: mAddress.trim().slice(0, 160),
        email: mEmail.trim().slice(0, 120),
        phone: mPhone.trim().slice(0, 30),
        category: mCategory,
        status: 'attivo',
        applicationDate: todayIso,
        admissionDate: todayIso,
        cardExpiry: expiry,
        annualFee: fee,
        privacyAccepted: true,
        renewals,
        lastReminderSentAt: '',
        notes: mNotes.trim().slice(0, 300),
        ownerUid: '',
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (mRecordPayment && fee > 0) {
        const payId = makeSafeId('pay');
        await setDoc(doc(db, 'apsPayments', payId), {
          receiptNumber: receiptNum,
          memberId: id,
          memberOwnerUid: '',
          memberName: mFullName.trim().slice(0, 100),
          memberFiscalCode: mFiscalCode.trim().toUpperCase().slice(0, 20),
          amount: fee,
          method: mPayMethod,
          paymentDate: todayIso,
          year: currentYear,
          causal: `Iscrizione e quota associativa annuale ${currentYear}`,
          status: 'pagato',
          externalRef: '',
          etsSection: 'A_interesse_generale',
          workspaceId: WORKSPACE_ID,
          createdBy: userUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      setMFullName('');
      setMFiscalCode('');
      setMBirthDate('');
      setMBirthPlace('');
      setMAddress('');
      setMEmail('');
      setMPhone('');
      setMNotes('');
      setShowAddMember(false);
      onNotify(
        `Socio #${progNum} iscritto nel Libro Soci RUNTS${mRecordPayment && fee > 0 ? ` con ricevuta ${receiptNum}` : ''}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `apsMembers/${id}`);
    }
  };

  const handleApproveOnlineMember = async (member: ApsMember) => {
    const progNum = member.memberNumber > 0 ? member.memberNumber : nextRuntsMemberNumber(apsMembers);
    const expiry = member.cardExpiry || oneYearFrom(todayIso);
    try {
      await updateDoc(doc(db, 'apsMembers', member.id), {
        memberNumber: progNum,
        status: 'attivo',
        admissionDate: todayIso,
        cardExpiry: expiry,
        updatedAt: serverTimestamp(),
      });
      onNotify(`${member.fullName} ammesso al Libro Soci RUNTS con N. ${progNum}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `apsMembers/${member.id}`);
    }
  };

  const handleRenewMember = async (
    member: ApsMember,
    method: ApsPayment['method'] = 'contanti'
  ) => {
    const fee = member.annualFee > 0 ? member.annualFee : apsConfig.defaultAnnualFee || 10;
    const nextExpiry = oneYearFrom(member.cardExpiry);
    const receiptNum = nextReceiptNumber(apsPayments, currentYear);
    const progNum = member.memberNumber > 0 ? member.memberNumber : nextRuntsMemberNumber(apsMembers);
    const nextRenewals = [
      ...(member.renewals || []),
      { year: currentYear, date: todayIso, amount: fee, receiptNumber: receiptNum, method },
    ].slice(-30);

    try {
      await updateDoc(doc(db, 'apsMembers', member.id), {
        memberNumber: progNum,
        status: 'attivo',
        admissionDate: member.admissionDate || todayIso,
        cardExpiry: nextExpiry,
        renewals: nextRenewals,
        updatedAt: serverTimestamp(),
      });

      if (fee > 0) {
        const payId = makeSafeId('pay');
        await setDoc(doc(db, 'apsPayments', payId), {
          receiptNumber: receiptNum,
          memberId: member.id,
          memberOwnerUid: member.ownerUid || '',
          memberName: member.fullName.slice(0, 100),
          memberFiscalCode: (member.fiscalCode || '').slice(0, 20),
          amount: fee,
          method,
          paymentDate: todayIso,
          year: currentYear,
          causal: `Rinnovo quota associativa annuale ${currentYear}`,
          status: 'pagato',
          externalRef: '',
          etsSection: 'A_interesse_generale',
          workspaceId: WORKSPACE_ID,
          createdBy: userUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      onNotify(`Tessera di ${member.fullName} rinnovata fino al ${nextExpiry} · Ricevuta ${receiptNum}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `apsMembers/${member.id}`);
    }
  };

  const handleMarkReminderSent = async (member: ApsMember) => {
    try {
      await updateDoc(doc(db, 'apsMembers', member.id), {
        lastReminderSentAt: todayIso,
        updatedAt: serverTimestamp(),
      });
      onNotify(`Promemoria registrato per ${member.fullName}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `apsMembers/${member.id}`);
    }
  };

  const startEditMember = (m: ApsMember) => {
    setEditingMemberId(m.id);
    setEditMember({ ...m });
  };

  const handleSaveMemberEdit = async (m: ApsMember) => {
    try {
      await updateDoc(doc(db, 'apsMembers', m.id), {
        memberNumber: Math.max(0, Math.round(Number(editMember.memberNumber) || 0)),
        fullName: (editMember.fullName || m.fullName).trim().slice(0, 100),
        fiscalCode: (editMember.fiscalCode ?? m.fiscalCode).trim().toUpperCase().slice(0, 20),
        birthDate: editMember.birthDate ?? m.birthDate,
        birthPlace: (editMember.birthPlace ?? m.birthPlace).trim().slice(0, 80),
        address: (editMember.address ?? m.address).trim().slice(0, 160),
        email: (editMember.email ?? m.email).trim().slice(0, 120),
        phone: (editMember.phone ?? m.phone).trim().slice(0, 30),
        category: editMember.category ?? m.category,
        status: editMember.status ?? m.status,
        admissionDate: editMember.admissionDate ?? m.admissionDate,
        cardExpiry: editMember.cardExpiry ?? m.cardExpiry,
        annualFee: Math.max(0, Number(editMember.annualFee ?? m.annualFee) || 0),
        notes: (editMember.notes ?? m.notes).trim().slice(0, 300),
        updatedAt: serverTimestamp(),
      });
      setEditingMemberId(null);
      onNotify('Scheda socio aggiornata nel Libro Soci.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `apsMembers/${m.id}`);
    }
  };

  const handleAddPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetMember = apsMembers.find((m) => m.id === payMemberId);
    const amount = Number(payAmount);
    if (!targetMember || !amount || amount <= 0) return;

    const id = makeSafeId('pay');
    const payYear = Number((payDate || todayIso).slice(0, 4)) || currentYear;
    const receiptNum = nextReceiptNumber(apsPayments, payYear);

    try {
      await setDoc(doc(db, 'apsPayments', id), {
        receiptNumber: receiptNum,
        memberId: targetMember.id,
        memberOwnerUid: targetMember.ownerUid || '',
        memberName: targetMember.fullName.slice(0, 100),
        memberFiscalCode: (targetMember.fiscalCode || '').slice(0, 20),
        amount,
        method: payMethod,
        paymentDate: payDate || todayIso,
        year: payYear,
        causal: payCausal.trim().slice(0, 160) || `Quota associativa ${payYear}`,
        status: payStatus,
        externalRef: payRef.trim().slice(0, 100),
        etsSection: payEtsSection,
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setPayRef('');
      setShowNewPayment(false);
      onNotify(`Pagamento registrato · Ricevuta automatica ${receiptNum} pronta.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `apsPayments/${id}`);
    }
  };

  const handleUpdatePaymentStatus = async (payment: ApsPayment, nextStatus: ApsPayment['status']) => {
    try {
      await updateDoc(doc(db, 'apsPayments', payment.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      onNotify(`Stato pagamento ${payment.receiptNumber} aggiornato a "${nextStatus}".`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `apsPayments/${payment.id}`);
    }
  };

  const handleLogCommunication = async (channel: ApsCommunication['channel']) => {
    const id = makeSafeId('comm');
    const activeList = mailingLists.find((l) => l.id === selectedMailingListId);
    try {
      await setDoc(doc(db, 'apsCommunications', id), {
        subject: commSubject.trim().slice(0, 140) || 'Comunicazione soci',
        channel,
        audience: commAudience,
        body: commBody.trim().slice(0, 3000) || '-',
        recipientsCount: commRecipients.length,
        attachmentUrl: commAttachmentUrl.trim().slice(0, 500),
        mailingListName:
          commAudience === 'lista_personalizzata' && activeList ? activeList.name.slice(0, 80) : '',
        sentByName: userName.slice(0, 80),
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
      });
      onNotify(`Comunicazione (${channel.toUpperCase()}) registrata per ${commRecipients.length} soci.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `apsCommunications/${id}`);
    }
  };

  const stateBadgeStyle = (st: string) => {
    if (st === 'attivo') return 'text-accent bg-accent/10 border-accent/25';
    if (st === 'in_scadenza') return 'text-warn bg-warn/10 border-warn/25';
    if (st === 'scaduto' || st === 'decaduto') return 'text-danger bg-danger/10 border-danger/25';
    if (st === 'in_attesa') return 'text-brand bg-brand/10 border-brand/25';
    return 'text-ink-muted bg-canvas border-line';
  };

  // --- NON-ADMIN PERSONAL MEMBER PORTAL (Strict PII isolation) ---
  if (!isAdmin) {
    const myCard = apsMembers.find((m) => m.ownerUid === userUid) ?? null;
    const myPayments = sortedPayments.filter((p) => p.memberOwnerUid === userUid);
    const myState = myCard ? getMemberEffectiveState(myCard) : null;

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink">
              La Mia Tessera APS & Ricevute
            </h1>
            <p className="text-sm text-ink-muted mt-1">
              Tessera digitale con QR code, stato rinnovo e ricevute ufficiali di {apsConfig.legalName}.
            </p>
          </div>
          {!myCard && (
            <button
              type="button"
              onClick={onOpenPublicEnrollment}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90"
            >
              <ClipboardCheck className="w-4 h-4" />
              Compila iscrizione socio APS
            </button>
          )}
        </div>

        {!myCard ? (
          <div className="bg-surface border border-line rounded-xl p-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-brand/10 text-brand mx-auto flex items-center justify-center">
              <BadgeCheck className="w-6 h-6" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h2 className="text-base font-semibold text-ink">
                Non risulti ancora associato al Libro Soci online
              </h2>
              <p className="text-xs text-ink-muted leading-relaxed">
                Puoi compilare la domanda di iscrizione h24 da questo modulo: una volta approvata dal Consiglio Direttivo riceverai la tua tessera digitale con QR code.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenPublicEnrollment}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90"
            >
              Apri modulo iscrizione online
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Digital QR Membership Card */}
            <div className="lg:col-span-5 bg-surface border border-line rounded-xl overflow-hidden">
              <div className="bg-hero text-white p-5 flex items-center justify-between">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-white/80">
                    Tessera Associativa Digitale APS
                  </div>
                  <div className="text-lg font-bold mt-0.5">{apsConfig.legalName}</div>
                </div>
                <span className="font-mono text-sm font-semibold px-2.5 py-1 rounded bg-white/15">
                  N. {myCard.memberNumber || 'In attesa'}
                </span>
              </div>
              <div className="p-5 flex flex-col sm:flex-row items-center gap-5">
                <div className="p-3 bg-white border border-line rounded-lg shrink-0">
                  <QRCodeSVG
                    value={`APS:${WORKSPACE_ID}:SOCIO:${myCard.memberNumber || myCard.id}:${myCard.cardExpiry}`}
                    size={120}
                    level="M"
                  />
                </div>
                <div className="space-y-2 text-sm w-full">
                  <div className="font-semibold text-ink text-base">{myCard.fullName}</div>
                  <div className="text-xs text-ink-muted font-mono">
                    CF: {myCard.fiscalCode || '—'}
                  </div>
                  <div className="text-xs text-ink-muted">
                    Categoria: <strong className="text-ink capitalize">{myCard.category}</strong>
                  </div>
                  <div className="text-xs text-ink-muted font-mono">
                    Scadenza tessera: <strong className="text-ink">{myCard.cardExpiry || '—'}</strong>
                  </div>
                  {myState && (
                    <span
                      className={`inline-block px-2 py-0.5 text-[11px] font-medium border rounded ${stateBadgeStyle(
                        myState
                      )}`}
                    >
                      Stato: {myState.replace('_', ' ')}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Personal Receipts */}
            <div className="lg:col-span-7 bg-surface border border-line rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-ink">
                  Le Mie Quote & Ricevute ({myPayments.length})
                </h2>
                {apsConfig.onlinePaymentUrl && (
                  <a
                    href={apsConfig.onlinePaymentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Paga / Rinnova online
                  </a>
                )}
              </div>

              {myPayments.length === 0 ? (
                <p className="text-xs text-ink-muted py-4">
                  Nessuna ricevuta ancora emessa per il tuo profilo.
                </p>
              ) : (
                <div className="divide-y divide-line/60">
                  {myPayments.map((p) => (
                    <div key={p.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-medium text-ink">
                          {p.receiptNumber} · {p.causal}
                        </div>
                        <div className="text-xs text-ink-muted font-mono">
                          {p.paymentDate} · {paymentMethodLabel(p.method)} · {p.status}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono font-semibold text-sm text-ink">
                          {formatEuro(p.amount)}
                        </span>
                        <button
                          type="button"
                          onClick={() => downloadReceiptHtml(p, apsConfig)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-brand border border-brand/30 rounded-md hover:bg-brand/5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Ricevuta
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        <MemberPrivateChatAndDocsBox
          userUid={userUid}
          userName={userName}
          myMember={myCard}
          myMessages={apsPrivateMessages}
          myDocuments={apsDocuments}
          onNotify={onNotify}
        />
      </div>
    );
  }

  // --- ADMIN COMPLETE 6-MODULE APS & RUNTS CONTROL CENTER ---
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand/10 text-brand flex items-center justify-center shrink-0">
            <BadgeCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink">
              Gestione APS, Libro Soci & Rendiconto ETS
            </h1>
            <p className="text-sm text-ink-muted mt-0.5">
              {apsConfig.legalName}
              {apsConfig.fiscalCode ? ` · CF ${apsConfig.fiscalCode}` : ''}
              {apsConfig.runtsNumber ? ` · RUNTS ${apsConfig.runtsNumber}` : ' · Conforme D.Lgs. 117/2017 (RUNTS)'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setCfgDraft(apsConfig);
              setShowApsConfig((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink bg-surface border border-line rounded-lg hover:bg-canvas whitespace-nowrap"
          >
            <Settings className="w-3.5 h-3.5 text-accent" />
            Dati APS, IBAN & SDI
          </button>
          <button
            type="button"
            onClick={onOpenPublicEnrollment}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90 whitespace-nowrap"
          >
            <QrCode className="w-3.5 h-3.5" />
            Apri modulo iscrizione h24
          </button>
        </div>
      </div>

      {/* Collapsible APS Fiscal & Payment Settings Panel */}
      {showApsConfig && (
        <form
          onSubmit={handleSaveApsConfig}
          className="bg-surface border border-brand/35 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">
              Configurazione Ente APS / RUNTS, Pagamenti Online & Regime Fiscale
            </h2>
            <button
              type="button"
              onClick={() => setShowApsConfig(false)}
              className="text-xs text-ink-muted hover:text-ink"
            >
              Chiudi
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] text-ink-muted mb-1">Denominazione APS</label>
              <input
                type="text"
                required
                value={cfgDraft.legalName}
                onChange={(e) => setCfgDraft({ ...cfgDraft, legalName: e.target.value })}
                className="w-full px-3 py-1.5 text-sm bg-surface text-ink border border-line rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-ink-muted mb-1">Codice Fiscale Ente</label>
              <input
                type="text"
                value={cfgDraft.fiscalCode}
                onChange={(e) => setCfgDraft({ ...cfgDraft, fiscalCode: e.target.value })}
                placeholder="Es. 97000000580"
                className="w-full px-3 py-1.5 text-sm font-mono bg-surface text-ink border border-line rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-ink-muted mb-1">Numero Repertorio RUNTS</label>
              <input
                type="text"
                value={cfgDraft.runtsNumber}
                onChange={(e) => setCfgDraft({ ...cfgDraft, runtsNumber: e.target.value })}
                placeholder="Es. Rep. 12345"
                className="w-full px-3 py-1.5 text-sm font-mono bg-surface text-ink border border-line rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-ink-muted mb-1">Quota Associativa (€)</label>
              <input
                type="number"
                min={0}
                step="0.5"
                value={cfgDraft.defaultAnnualFee}
                onChange={(e) =>
                  setCfgDraft({ ...cfgDraft, defaultAnnualFee: Number(e.target.value) || 0 })
                }
                className="w-full px-3 py-1.5 text-sm font-mono bg-surface text-ink border border-line rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-ink-muted mb-1">Sede Legale</label>
              <input
                type="text"
                value={cfgDraft.legalAddress}
                onChange={(e) => setCfgDraft({ ...cfgDraft, legalAddress: e.target.value })}
                className="w-full px-3 py-1.5 text-sm bg-surface text-ink border border-line rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-ink-muted mb-1">Legale Rappresentante</label>
              <input
                type="text"
                value={cfgDraft.presidentName}
                onChange={(e) => setCfgDraft({ ...cfgDraft, presidentName: e.target.value })}
                placeholder="Nome Presidente"
                className="w-full px-3 py-1.5 text-sm bg-surface text-ink border border-line rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-ink-muted mb-1">Codice Destinatario SDI</label>
              <input
                type="text"
                value={cfgDraft.sdiCode}
                onChange={(e) => setCfgDraft({ ...cfgDraft, sdiCode: e.target.value })}
                placeholder="0000000"
                className="w-full px-3 py-1.5 text-sm font-mono bg-surface text-ink border border-line rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-ink-muted mb-1">IBAN Associazione (per bonifici quote)</label>
              <input
                type="text"
                value={cfgDraft.iban}
                onChange={(e) => setCfgDraft({ ...cfgDraft, iban: e.target.value })}
                placeholder="IT00 X000 0000 0000 0000 0000 000"
                className="w-full px-3 py-1.5 text-sm font-mono bg-surface text-ink border border-line rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-ink-muted mb-1">
                Link Pagamento Online (Stripe / Satispay / PayPal / SumUp)
              </label>
              <input
                type="url"
                value={cfgDraft.onlinePaymentUrl}
                onChange={(e) => setCfgDraft({ ...cfgDraft, onlinePaymentUrl: e.target.value })}
                placeholder="https://buy.stripe.com/... oppure link Satispay"
                className="w-full px-3 py-1.5 text-sm bg-surface text-ink border border-line rounded-lg"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-line">
            <label className="inline-flex items-center gap-2 text-xs text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={cfgDraft.regime398Enabled}
                onChange={(e) => setCfgDraft({ ...cfgDraft, regime398Enabled: e.target.checked })}
                className="w-4 h-4 accent-brand rounded"
              />
              Monitora plafond fiscale Regime L. 398/91 (400.000 €/anno) e secondarietà ETS
            </label>
            <button
              type="submit"
              disabled={savingCfg}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90"
            >
              <Save className="w-3.5 h-3.5" />
              {savingCfg ? 'Salvataggio...' : 'Salva dati APS'}
            </button>
          </div>
        </form>
      )}

      {/* 9-Card Interactive APS & Operational Module Strip (Swipeable on Smartphone, Grid on Tablet/Desktop) */}
      <div className="flex overflow-x-auto no-scrollbar gap-2 pb-1 sm:grid sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9 sm:gap-2.5 sm:pb-0">
        {(
          [
            {
              id: 'libro' as ApsTab,
              icon: Users,
              title: 'Libro soci RUNTS',
              meta: `${memberStats.total} soci`,
            },
            {
              id: 'tessere' as ApsTab,
              icon: BellRing,
              title: 'Tessere & Rinnovi',
              meta: `${memberStats.inScadenza + memberStats.scaduti} avvisi`,
            },
            {
              id: 'pagamenti' as ApsTab,
              icon: CreditCard,
              title: 'Quote & Ricevute',
              meta: `${apsPayments.length} ricevute`,
            },
            {
              id: 'iscrizioni' as ApsTab,
              icon: ClipboardCheck,
              title: 'Iscrizioni h24 QR',
              meta: `${pendingOnlineMembers.length} in attesa`,
            },
            {
              id: 'rendiconto' as ApsTab,
              icon: BarChart3,
              title: 'Rendiconto ETS',
              meta: `Mod. D ${etsYear}`,
            },
            {
              id: 'fatture_sdi' as ApsTab,
              icon: FileCode2,
              title: 'Fatture SDI & 398',
              meta: `${apsInvoices.length} fatture`,
            },
            {
              id: 'accessi_eventi' as ApsTab,
              icon: ScanLine,
              title: 'Accessi QR & Eventi',
              meta: `${apsEventRegistrations.length} iscritti`,
            },
            {
              id: 'comunicazioni' as ApsTab,
              icon: Megaphone,
              title: 'Email, SMS & Liste',
              meta: `${apsCommunications.length} invii`,
            },
            {
              id: 'modelli_chat' as ApsTab,
              icon: FolderOpen,
              title: 'Modelli, GDPR & Chat',
              meta: `${apsDeadlines.filter((d) => d.status === 'da_fare').length} scad.`,
            },
          ] as const
        ).map(({ id, icon: Icon, title, meta }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`min-w-[132px] sm:min-w-0 shrink-0 text-left p-3 rounded-xl border transition-colors flex flex-col justify-between gap-2 ${
                active
                  ? 'bg-brand text-brand-ink border-brand'
                  : 'bg-surface text-ink border-line hover:border-accent'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-brand-ink' : 'text-accent'}`} />
                <span
                  className={`text-[10px] font-mono tabular-nums truncate ${
                    active ? 'text-brand-ink/90' : 'text-ink-muted'
                  }`}
                >
                  {meta}
                </span>
              </div>
              <div className="text-[11px] font-semibold leading-snug">{title}</div>
            </button>
          );
        })}
      </div>

      {/* TAB 1: LIBRO SOCI DIGITALE CONFORME RUNTS */}
      {tab === 'libro' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cerca socio per nome, CF, email o N. RUNTS..."
                  className="w-full pl-8 pr-3 py-2 text-xs bg-surface text-ink border border-line rounded-lg outline-none focus:border-brand"
                />
              </div>
              <select
                value={stateFilter}
                onChange={(e) => setStateFilter(e.target.value)}
                className="px-3 py-2 text-xs bg-surface text-ink border border-line rounded-lg"
              >
                <option value="all">Tutti gli stati ({memberStats.total})</option>
                <option value="attivo">Attivi ({memberStats.attivi})</option>
                <option value="in_scadenza">In scadenza ≤ 30gg ({memberStats.inScadenza})</option>
                <option value="scaduto">Scaduti ({memberStats.scaduti})</option>
                <option value="in_attesa">Domande online ({memberStats.inAttesa})</option>
                <option value="receduto">Receduti / Decaduti</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => exportLibroSociCsv(apsMembers, apsConfig)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink bg-surface border border-line rounded-lg hover:bg-canvas whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-accent" />
                CSV RUNTS
              </button>
              <button
                type="button"
                onClick={() => downloadLibroSociHtml(apsMembers, apsConfig)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink bg-surface border border-line rounded-lg hover:bg-canvas whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5 text-accent" />
                Stampa Libro Soci
              </button>
              <button
                type="button"
                onClick={() => setShowAddMember((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Nuovo socio
              </button>
            </div>
          </div>

          {showAddMember && (
            <form
              onSubmit={handleAddMember}
              className="bg-surface border border-brand/35 rounded-xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-ink">
                  Iscrizione diretta a Libro Soci RUNTS (N. progressivo #{nextRuntsMemberNumber(apsMembers)})
                </h2>
                <button
                  type="button"
                  onClick={() => setShowAddMember(false)}
                  className="text-xs text-ink-muted hover:text-ink"
                >
                  Chiudi
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <input
                  type="text"
                  required
                  value={mFullName}
                  onChange={(e) => setMFullName(e.target.value)}
                  placeholder="Nome e Cognome *"
                  className="px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg"
                />
                <input
                  type="text"
                  value={mFiscalCode}
                  onChange={(e) => setMFiscalCode(e.target.value)}
                  placeholder="Codice Fiscale"
                  className="px-3 py-2 text-sm font-mono uppercase bg-surface text-ink border border-line rounded-lg"
                />
                <input
                  type="date"
                  value={mBirthDate}
                  onChange={(e) => setMBirthDate(e.target.value)}
                  title="Data di nascita"
                  className="px-3 py-2 text-sm font-mono bg-surface text-ink border border-line rounded-lg"
                />
                <input
                  type="text"
                  value={mBirthPlace}
                  onChange={(e) => setMBirthPlace(e.target.value)}
                  placeholder="Luogo di nascita"
                  className="px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg"
                />
                <input
                  type="text"
                  value={mAddress}
                  onChange={(e) => setMAddress(e.target.value)}
                  placeholder="Indirizzo di residenza"
                  className="sm:col-span-2 px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg"
                />
                <input
                  type="email"
                  value={mEmail}
                  onChange={(e) => setMEmail(e.target.value)}
                  placeholder="Email socio"
                  className="px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg"
                />
                <input
                  type="tel"
                  value={mPhone}
                  onChange={(e) => setMPhone(e.target.value)}
                  placeholder="Cellulare (per SMS/WhatsApp)"
                  className="px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg"
                />
                <select
                  value={mCategory}
                  onChange={(e) => setMCategory(e.target.value as ApsMember['category'])}
                  className="px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg"
                >
                  <option value="ordinario">Socio Ordinario</option>
                  <option value="volontario">Socio Volontario (Registro Volontari)</option>
                  <option value="fondatore">Socio Fondatore</option>
                  <option value="sostenitore">Socio Sostenitore</option>
                </select>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={mFee}
                  onChange={(e) => setMFee(e.target.value)}
                  placeholder="Quota €"
                  className="px-3 py-2 text-sm font-mono bg-surface text-ink border border-line rounded-lg"
                />
                <select
                  value={mPayMethod}
                  onChange={(e) => setMPayMethod(e.target.value as ApsPayment['method'])}
                  className="px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg"
                >
                  <option value="contanti">Contanti al Casale</option>
                  <option value="carta_online">Carta / Online</option>
                  <option value="satispay">Satispay</option>
                  <option value="bonifico">Bonifico</option>
                  <option value="pos">POS</option>
                </select>
                <input
                  type="text"
                  value={mNotes}
                  onChange={(e) => setMNotes(e.target.value)}
                  placeholder="Note delibera o tessera..."
                  className="px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mRecordPayment}
                    onChange={(e) => setMRecordPayment(e.target.checked)}
                    className="w-4 h-4 accent-brand rounded"
                  />
                  Emetti subito ricevuta automatica e registra la quota nel Rendiconto ETS
                </label>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90"
                >
                  Iscrivi a Libro Soci
                </button>
              </div>
            </form>
          )}

          {/* Libro Soci Table / Cards */}
          <div className="bg-surface border border-line rounded-xl divide-y divide-line/60">
            {sortedMembers.length === 0 ? (
              <div className="p-8 text-center text-sm text-ink-muted">
                Nessun socio trovato. Aggiungi il primo socio oppure condividi il QR Code di iscrizione online h24.
              </div>
            ) : (
              sortedMembers.map((m) => {
                const effState = getMemberEffectiveState(m);
                const isEditing = editingMemberId === m.id;
                const dLeft = daysUntil(m.cardExpiry);

                return (
                  <div key={m.id} className="p-4 space-y-3">
                    {isEditing ? (
                      <div className="p-4 rounded-xl bg-canvas border border-brand/30 space-y-3">
                        <div className="text-xs font-semibold text-brand">
                          Modifica anagrafica Libro Soci RUNTS
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                          <input
                            type="number"
                            value={editMember.memberNumber ?? 0}
                            onChange={(e) =>
                              setEditMember({ ...editMember, memberNumber: Number(e.target.value) })
                            }
                            placeholder="N. RUNTS"
                            className="px-2.5 py-1.5 text-xs font-mono bg-surface text-ink border border-line rounded-md"
                          />
                          <input
                            type="text"
                            value={editMember.fullName ?? ''}
                            onChange={(e) =>
                              setEditMember({ ...editMember, fullName: e.target.value })
                            }
                            placeholder="Nome e Cognome"
                            className="px-2.5 py-1.5 text-xs bg-surface text-ink border border-line rounded-md"
                          />
                          <input
                            type="text"
                            value={editMember.fiscalCode ?? ''}
                            onChange={(e) =>
                              setEditMember({ ...editMember, fiscalCode: e.target.value })
                            }
                            placeholder="Codice Fiscale"
                            className="px-2.5 py-1.5 text-xs font-mono bg-surface text-ink border border-line rounded-md"
                          />
                          <select
                            value={editMember.status ?? m.status}
                            onChange={(e) =>
                              setEditMember({
                                ...editMember,
                                status: e.target.value as ApsMember['status'],
                              })
                            }
                            className="px-2.5 py-1.5 text-xs bg-surface text-ink border border-line rounded-md"
                          >
                            <option value="attivo">Attivo</option>
                            <option value="in_attesa">In attesa</option>
                            <option value="scaduto">Scaduto</option>
                            <option value="receduto">Receduto</option>
                            <option value="decaduto">Decaduto</option>
                          </select>
                          <input
                            type="email"
                            value={editMember.email ?? ''}
                            onChange={(e) =>
                              setEditMember({ ...editMember, email: e.target.value })
                            }
                            placeholder="Email"
                            className="px-2.5 py-1.5 text-xs bg-surface text-ink border border-line rounded-md"
                          />
                          <input
                            type="tel"
                            value={editMember.phone ?? ''}
                            onChange={(e) =>
                              setEditMember({ ...editMember, phone: e.target.value })
                            }
                            placeholder="Telefono"
                            className="px-2.5 py-1.5 text-xs bg-surface text-ink border border-line rounded-md"
                          />
                          <input
                            type="date"
                            value={editMember.admissionDate ?? ''}
                            onChange={(e) =>
                              setEditMember({ ...editMember, admissionDate: e.target.value })
                            }
                            title="Data delibera ammissione"
                            className="px-2.5 py-1.5 text-xs font-mono bg-surface text-ink border border-line rounded-md"
                          />
                          <input
                            type="date"
                            value={editMember.cardExpiry ?? ''}
                            onChange={(e) =>
                              setEditMember({ ...editMember, cardExpiry: e.target.value })
                            }
                            title="Scadenza tessera"
                            className="px-2.5 py-1.5 text-xs font-mono bg-surface text-ink border border-line rounded-md"
                          />
                          <input
                            type="text"
                            value={editMember.address ?? ''}
                            onChange={(e) =>
                              setEditMember({ ...editMember, address: e.target.value })
                            }
                            placeholder="Indirizzo"
                            className="sm:col-span-2 px-2.5 py-1.5 text-xs bg-surface text-ink border border-line rounded-md"
                          />
                          <select
                            value={editMember.category ?? m.category}
                            onChange={(e) =>
                              setEditMember({
                                ...editMember,
                                category: e.target.value as ApsMember['category'],
                              })
                            }
                            className="px-2.5 py-1.5 text-xs bg-surface text-ink border border-line rounded-md"
                          >
                            <option value="ordinario">Ordinario</option>
                            <option value="volontario">Volontario</option>
                            <option value="fondatore">Fondatore</option>
                            <option value="sostenitore">Sostenitore</option>
                          </select>
                          <input
                            type="number"
                            value={editMember.annualFee ?? 0}
                            onChange={(e) =>
                              setEditMember({ ...editMember, annualFee: Number(e.target.value) })
                            }
                            placeholder="Quota €"
                            className="px-2.5 py-1.5 text-xs font-mono bg-surface text-ink border border-line rounded-md"
                          />
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingMemberId(null)}
                            className="px-3 py-1.5 text-xs text-ink-muted"
                          >
                            Annulla
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveMemberEdit(m)}
                            className="px-3.5 py-1.5 text-xs font-medium text-brand-ink bg-brand rounded-md"
                          >
                            Salva scheda
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-accent">
                              #{m.memberNumber > 0 ? String(m.memberNumber).padStart(3, '0') : 'NEW'}
                            </span>
                            <span className="text-sm font-semibold text-ink">{m.fullName}</span>
                            <span
                              className={`px-2 py-0.5 text-[11px] font-medium border rounded ${stateBadgeStyle(
                                effState
                              )}`}
                            >
                              {effState.replace('_', ' ')}
                            </span>
                            <span className="text-xs text-ink-muted capitalize">{m.category}</span>
                          </div>
                          <div className="text-xs text-ink-muted font-mono tabular-nums flex flex-wrap gap-x-3 gap-y-0.5">
                            <span>CF: {m.fiscalCode || '—'}</span>
                            <span>{m.email || 'no email'}</span>
                            <span>{m.phone || 'no tel'}</span>
                            <span>Amm.: {m.admissionDate || 'in attesa'}</span>
                            <span>
                              Scad.: {m.cardExpiry || '—'}
                              {dLeft !== null && effState === 'in_scadenza' ? ` (${dLeft}gg)` : ''}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {m.status === 'in_attesa' ? (
                            <button
                              type="button"
                              onClick={() => handleApproveOnlineMember(m)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              Approva RUNTS
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleRenewMember(m)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-accent border border-accent/30 rounded-lg hover:bg-accent/5"
                              title="Rinnova +1 anno ed emetti ricevuta"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              Rinnova
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setQrCardMember(m)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-ink border border-line rounded-lg hover:bg-canvas"
                            title="Apri Tessera Digitale QR"
                          >
                            <QrCode className="w-3.5 h-3.5 text-brand" />
                            Tessera
                          </button>
                          <button
                            type="button"
                            onClick={() => startEditMember(m)}
                            aria-label="Modifica socio"
                            className="p-1.5 text-ink-muted hover:text-ink rounded"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {confirmDeleteMemberId === m.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await deleteDoc(doc(db, 'apsMembers', m.id));
                                    setConfirmDeleteMemberId(null);
                                    onNotify('Socio rimosso.');
                                  } catch (err) {
                                    handleFirestoreError(err, OperationType.DELETE, `apsMembers/${m.id}`);
                                  }
                                }}
                                className="px-2 py-1 text-xs font-medium text-white bg-danger rounded"
                              >
                                Elimina
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteMemberId(null)}
                                className="p-1 text-ink-muted"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteMemberId(m.id)}
                              aria-label="Elimina socio"
                              className="p-1.5 text-ink-muted hover:text-danger rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 2: TESSERAMENTO, QR CODE & PROMEMORIA AUTOMATICI RINNOVI */}
      {tab === 'tessere' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-surface border border-line rounded-xl p-4">
              <div className="text-xs text-ink-muted">Tessere Attive</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-accent mt-1">
                {memberStats.attivi}
              </div>
            </div>
            <div className="bg-surface border border-line rounded-xl p-4">
              <div className="text-xs text-ink-muted">In Scadenza (≤ 30 gg)</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-warn mt-1">
                {memberStats.inScadenza}
              </div>
            </div>
            <div className="bg-surface border border-line rounded-xl p-4">
              <div className="text-xs text-ink-muted">Tessere Scadute</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-danger mt-1">
                {memberStats.scaduti}
              </div>
            </div>
            <div className="bg-surface border border-line rounded-xl p-4">
              <div className="text-xs text-ink-muted">Domande Online in Attesa</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-brand mt-1">
                {memberStats.inAttesa}
              </div>
            </div>
          </div>

          <div className="bg-surface border border-line rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-line flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-ink">
                  Coda Promemoria Automatici Rinnovi ({renewalQueue.length})
                </h2>
                <p className="text-xs text-ink-muted">
                  Soci in scadenza entro 30 giorni o già scaduti: invia promemoria Email/SMS in 1 clic o rinnova subito.
                </p>
              </div>
              {renewalQueue.length > 0 && (
                <a
                  href={buildMailtoUrl(
                    renewalQueue.map((m) => m.email),
                    `Promemoria rinnovo tessera ${apsConfig.legalName}`,
                    COMM_TEMPLATES[1].body +
                      (apsConfig.onlinePaymentUrl
                        ? `\n\nLink pagamento online: ${apsConfig.onlinePaymentUrl}`
                        : '')
                  )}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90 whitespace-nowrap"
                >
                  <Mail className="w-3.5 h-3.5" />
                  Invia promemoria a tutti ({renewalQueue.filter((m) => m.email).length})
                </a>
              )}
            </div>

            {renewalQueue.length === 0 ? (
              <div className="p-8 text-sm text-ink-muted">
                Tutte le tessere attive sono in regola: nessun rinnovo in scadenza nei prossimi 30 giorni.
              </div>
            ) : (
              <div className="divide-y divide-line/60">
                {renewalQueue.map((m) => {
                  const eff = getMemberEffectiveState(m);
                  const reminderMsg = `Ciao ${m.fullName.split(' ')[0]}, la tua tessera ${apsConfig.legalName} (scad. ${m.cardExpiry}) è ${eff === 'scaduto' ? 'scaduta' : 'in scadenza'}. Quota annuale: ${formatEuro(m.annualFee || apsConfig.defaultAnnualFee)}.${apsConfig.onlinePaymentUrl ? ` Rinnova online: ${apsConfig.onlinePaymentUrl}` : ''}`;
                  return (
                    <div
                      key={m.id}
                      className="p-4 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div>
                        <div className="text-sm font-semibold text-ink">
                          #{m.memberNumber} · {m.fullName}
                        </div>
                        <div className="text-xs text-ink-muted font-mono mt-0.5">
                          Scadenza: <strong className={eff === 'scaduto' ? 'text-danger' : 'text-warn'}>{m.cardExpiry}</strong> · Quota {formatEuro(m.annualFee || apsConfig.defaultAnnualFee)}
                          {m.lastReminderSentAt ? ` · Ultimo avviso: ${m.lastReminderSentAt}` : ''}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {m.email && (
                          <a
                            href={buildMailtoUrl(
                              [m.email],
                              `Rinnovo tessera ${apsConfig.legalName}`,
                              reminderMsg
                            )}
                            onClick={() => handleMarkReminderSent(m)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-ink bg-surface border border-line rounded-lg hover:bg-canvas"
                          >
                            <Mail className="w-3.5 h-3.5 text-accent" />
                            Email
                          </a>
                        )}
                        {m.phone && (
                          <>
                            <a
                              href={buildSmsUrl(m.phone, reminderMsg)}
                              onClick={() => handleMarkReminderSent(m)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-ink bg-surface border border-line rounded-lg hover:bg-canvas"
                            >
                              <MessageSquare className="w-3.5 h-3.5 text-accent" />
                              SMS
                            </a>
                            <a
                              href={buildWhatsAppUrl(m.phone, reminderMsg)}
                              target="_blank"
                              rel="noreferrer"
                              onClick={() => handleMarkReminderSent(m)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-ink bg-surface border border-line rounded-lg hover:bg-canvas"
                            >
                              WhatsApp
                            </a>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRenewMember(m)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Rinnova + Ricevuta
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: QUOTE, PAGAMENTI ONLINE TRACCIATI & RICEVUTE AUTOMATICHE */}
      {tab === 'pagamenti' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-ink">
                Registro Quote, Pagamenti Online & Ricevute Automatiche
              </h2>
              <p className="text-xs text-ink-muted">
                Ogni pagamento genera una ricevuta progressiva conforme D.Lgs. 117/2017 pronta da consegnare o inviare al socio.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (!payMemberId && apsMembers[0]) setPayMemberId(apsMembers[0].id);
                setShowNewPayment((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Registra pagamento / quota
            </button>
          </div>

          {showNewPayment && (
            <form
              onSubmit={handleAddPayment}
              className="bg-surface border border-brand/35 rounded-xl p-5 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <select
                  required
                  value={payMemberId}
                  onChange={(e) => setPayMemberId(e.target.value)}
                  className="px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg"
                >
                  <option value="">Seleziona socio...</option>
                  {apsMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      #{m.memberNumber || 'NEW'} {m.fullName}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  required
                  min={0.5}
                  step="0.5"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  placeholder="Importo €"
                  className="px-3 py-2 text-sm font-mono bg-surface text-ink border border-line rounded-lg"
                />
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as ApsPayment['method'])}
                  className="px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg"
                >
                  <option value="carta_online">Carta / Pagamento Online</option>
                  <option value="satispay">Satispay</option>
                  <option value="bonifico">Bonifico Bancario</option>
                  <option value="pos">POS al Casale</option>
                  <option value="contanti">Contanti</option>
                </select>
                <input
                  type="date"
                  required
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="px-3 py-2 text-sm font-mono bg-surface text-ink border border-line rounded-lg"
                />
                <input
                  type="text"
                  required
                  value={payCausal}
                  onChange={(e) => setPayCausal(e.target.value)}
                  placeholder="Causale ricevuta..."
                  className="sm:col-span-2 px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg"
                />
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="Rif. transazione / CRO online"
                  className="px-3 py-2 text-sm font-mono bg-surface text-ink border border-line rounded-lg"
                />
                <select
                  value={payEtsSection}
                  onChange={(e) => setPayEtsSection(e.target.value as ApsPayment['etsSection'])}
                  className="px-3 py-2 text-xs bg-surface text-ink border border-line rounded-lg"
                >
                  <option value="A_interesse_generale">Mod. D · Area A (Interesse gen.)</option>
                  <option value="B_attivita_diverse">Mod. D · Area B (Attività diverse)</option>
                  <option value="C_raccolta_fondi">Mod. D · Area C (Raccolta fondi)</option>
                </select>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <select
                  value={payStatus}
                  onChange={(e) => setPayStatus(e.target.value as ApsPayment['status'])}
                  className="px-3 py-1.5 text-xs bg-surface text-ink border border-line rounded-lg"
                >
                  <option value="pagato">Stato: Pagato (emetti ricevuta)</option>
                  <option value="in_attesa">Stato: In attesa verifica</option>
                </select>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNewPayment(false)}
                    className="px-3 py-1.5 text-xs text-ink-muted"
                  >
                    Annulla
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 text-xs font-medium text-brand-ink bg-brand rounded-lg"
                  >
                    Salva e genera ricevuta
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="bg-surface border border-line rounded-xl divide-y divide-line/60">
            {sortedPayments.length === 0 ? (
              <div className="p-8 text-sm text-ink-muted">
                Nessun pagamento registrato. Registra una quota o rinnova una tessera per generare subito la prima ricevuta.
              </div>
            ) : (
              sortedPayments.map((p) => (
                <div
                  key={p.id}
                  className="p-4 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-brand">
                        {p.receiptNumber}
                      </span>
                      <span className="text-sm font-semibold text-ink">{p.memberName}</span>
                      <span
                        className={`px-2 py-0.5 text-[11px] font-medium border rounded ${
                          p.status === 'pagato'
                            ? 'text-accent bg-accent/10 border-accent/25'
                            : p.status === 'in_attesa'
                            ? 'text-warn bg-warn/10 border-warn/25'
                            : 'text-danger bg-danger/10 border-danger/25'
                        }`}
                      >
                        {p.status}
                      </span>
                    </div>
                    <div className="text-xs text-ink-muted">
                      {p.causal} ·{' '}
                      <span className="font-mono">
                        {p.paymentDate} · {paymentMethodLabel(p.method)}
                        {p.externalRef ? ` · Rif ${p.externalRef}` : ''}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className="font-mono font-semibold text-sm text-ink mr-1">
                      {formatEuro(p.amount)}
                    </span>
                    <select
                      value={p.status}
                      onChange={(e) =>
                        handleUpdatePaymentStatus(p, e.target.value as ApsPayment['status'])
                      }
                      className="px-2 py-1 text-xs bg-canvas text-ink border border-line rounded-md"
                    >
                      <option value="pagato">Pagato</option>
                      <option value="in_attesa">In attesa</option>
                      <option value="rimborsato">Rimborsato</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => downloadReceiptHtml(p, apsConfig)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-brand border border-brand/30 rounded-lg hover:bg-brand/5 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Ricevuta
                    </button>
                    <a
                      href={buildReceiptEmailUrl(
                        p,
                        apsMembers.find((m) => m.id === p.memberId)?.email || '',
                        apsConfig
                      )}
                      title="Invia ricevuta via mail al socio"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-accent border border-line rounded-lg hover:border-accent whitespace-nowrap"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      Mail
                    </a>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await deleteDoc(doc(db, 'apsPayments', p.id));
                          onNotify('Pagamento eliminato.');
                        } catch (err) {
                          handleFirestoreError(err, OperationType.DELETE, `apsPayments/${p.id}`);
                        }
                      }}
                      aria-label="Elimina pagamento"
                      className="p-1.5 text-ink-muted hover:text-danger"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: ISCRIZIONI ONLINE H24 VIA LINK O QR CODE */}
      {tab === 'iscrizioni' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* QR Code Poster & Shareable Link */}
          <div className="lg:col-span-5 bg-surface border border-line rounded-xl p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-ink">
                QR Code & Link Iscrizioni Online h24
              </h2>
              <p className="text-xs text-ink-muted leading-relaxed">
                Esponi questo QR all’ingresso del Casale, in Taverna o sui social: chi lo inquadra compila la domanda da smartphone e i dati arrivano direttamente qui pronti per l’ammissione.
              </p>
            </div>

            <div className="flex flex-col items-center p-5 rounded-xl bg-canvas border border-line space-y-3">
              <div className="p-4 bg-white rounded-xl border border-line">
                <QRCodeSVG value={enrollmentUrl} size={184} level="M" />
              </div>
              <div className="text-center">
                <div className="text-sm font-semibold text-ink">{apsConfig.legalName}</div>
                <div className="text-xs text-ink-muted">
                  Inquadra per diventare socio/a · Quota {formatEuro(apsConfig.defaultAnnualFee)}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-[11px] font-medium text-ink-muted">
                Link diretto iscrizione h24
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={enrollmentUrl}
                  className="flex-1 min-w-0 px-3 py-2 text-xs font-mono bg-canvas text-ink border border-line rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(enrollmentUrl);
                    onNotify('Link iscrizione online copiato negli appunti.');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink bg-surface border border-line rounded-lg hover:bg-canvas whitespace-nowrap"
                >
                  <Copy className="w-3.5 h-3.5 text-accent" />
                  Copia
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenPublicEnrollment}
              className="w-full py-2.5 px-4 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90"
            >
              Apri e testa il modulo iscrizione smartphone
            </button>
          </div>

          {/* Pending Online Applications Queue */}
          <div className="lg:col-span-7 bg-surface border border-line rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-line flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-ink">
                  Domande Online in Attesa di Delibera ({pendingOnlineMembers.length})
                </h2>
                <p className="text-xs text-ink-muted">
                  Approva con 1 clic per assegnare il numero progressivo RUNTS e attivare la tessera QR.
                </p>
              </div>
            </div>

            {pendingOnlineMembers.length === 0 ? (
              <div className="p-8 text-sm text-ink-muted">
                Nessuna domanda in attesa. Condividi il link o il QR code a sinistra per raccogliere nuove iscrizioni h24.
              </div>
            ) : (
              <div className="divide-y divide-line/60">
                {pendingOnlineMembers.map((m) => (
                  <div
                    key={m.id}
                    className="p-4 flex flex-wrap items-start justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="text-sm font-semibold text-ink">{m.fullName}</div>
                      <div className="text-xs text-ink-muted font-mono">
                        CF: {m.fiscalCode || '—'} · Domanda del {m.applicationDate}
                      </div>
                      <div className="text-xs text-ink-muted">
                        {m.email} · {m.phone || '—'} · {m.address || '—'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleApproveOnlineMember(m)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Approva & Assegna N. RUNTS
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: CONTABILITÀ & RENDICONTO ETS (MODELLO D RUNTS + L.398/91 & SDI) */}
      {tab === 'rendiconto' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h2 className="text-base font-semibold text-ink">
                Rendiconto per Cassa ETS — Modello D (D.M. 5 marzo 2020)
              </h2>
              <select
                value={etsYear}
                onChange={(e) => setEtsYear(Number(e.target.value))}
                className="px-3 py-1.5 text-xs font-mono font-semibold bg-surface text-ink border border-line rounded-lg"
              >
                {[currentYear - 1, currentYear, currentYear + 1].map((y) => (
                  <option key={y} value={y}>
                    Anno {y}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => exportRendicontoEtsCsv(etsSummary, apsConfig)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink bg-surface border border-line rounded-lg hover:bg-canvas"
              >
                <Download className="w-3.5 h-3.5 text-accent" />
                Esporta Mod. D (.csv)
              </button>
              <button
                type="button"
                onClick={() => downloadRendicontoEtsHtml(etsSummary, apsConfig)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90"
              >
                <FileText className="w-3.5 h-3.5" />
                Scarica Modello D RUNTS
              </button>
            </div>
          </div>

          {/* Automatic Modello D Table */}
          <div className="bg-surface border border-line rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line bg-canvas text-xs text-ink-muted">
                  <th className="text-left px-5 py-3 font-semibold">Sezione Modello D RUNTS</th>
                  <th className="text-right px-4 py-3 font-semibold">Entrate</th>
                  <th className="text-right px-4 py-3 font-semibold">Uscite</th>
                  <th className="text-right px-5 py-3 font-semibold">Avanzo / Disavanzo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                <tr>
                  <td className="px-5 py-3.5">
                    <div className="font-semibold text-ink">A) Attività di interesse generale</div>
                    <div className="text-xs text-ink-muted">
                      Quote soci ({formatEuro(etsSummary.quoteSociTotal)}), contributi corsi (
                      {formatEuro(etsSummary.coursesTotal)}), cassa mutualismo
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums text-accent">
                    {formatEuro(etsSummary.areaAIn)}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums text-danger">
                    {formatEuro(etsSummary.areaAOut)}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono tabular-nums font-semibold text-ink">
                    {formatEuro(etsSummary.areaAIn - etsSummary.areaAOut)}
                  </td>
                </tr>
                <tr>
                  <td className="px-5 py-3.5">
                    <div className="font-semibold text-ink">
                      B) Attività diverse (art. 6 D.Lgs. 117/2017)
                    </div>
                    <div className="text-xs text-ink-muted">
                      Taverna / Biosteria e attività secondarie strumentali
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums text-accent">
                    {formatEuro(etsSummary.areaBIn)}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums text-danger">
                    {formatEuro(etsSummary.areaBOut)}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono tabular-nums font-semibold text-ink">
                    {formatEuro(etsSummary.areaBIn - etsSummary.areaBOut)}
                  </td>
                </tr>
                <tr>
                  <td className="px-5 py-3.5">
                    <div className="font-semibold text-ink">C) Attività di raccolta fondi</div>
                    <div className="text-xs text-ink-muted">Eventi benefit e sottoscrizioni</div>
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums text-accent">
                    {formatEuro(etsSummary.areaCIn)}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums text-danger">
                    {formatEuro(etsSummary.areaCOut)}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono tabular-nums font-semibold text-ink">
                    {formatEuro(etsSummary.areaCIn - etsSummary.areaCOut)}
                  </td>
                </tr>
                <tr>
                  <td className="px-5 py-3.5">
                    <div className="font-semibold text-ink">
                      D) Attività finanziarie e patrimoniali
                    </div>
                    <div className="text-xs text-ink-muted">Interessi bancari e rendite</div>
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums text-ink-muted">
                    € 0,00
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums text-ink-muted">
                    € 0,00
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono tabular-nums text-ink-muted">
                    € 0,00
                  </td>
                </tr>
                <tr>
                  <td className="px-5 py-3.5">
                    <div className="font-semibold text-ink">E) Attività di supporto generale</div>
                    <div className="text-xs text-ink-muted">
                      Fondo Casale, utenze, manutenzioni e spese generali
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums text-accent">
                    {formatEuro(etsSummary.areaEIn)}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums text-danger">
                    {formatEuro(etsSummary.areaEOut)}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono tabular-nums font-semibold text-ink">
                    {formatEuro(etsSummary.areaEIn - etsSummary.areaEOut)}
                  </td>
                </tr>
                <tr className="bg-canvas font-semibold">
                  <td className="px-5 py-4 text-ink">
                    TOTALE COMPLESSIVO DI CASSA ({etsYear})
                  </td>
                  <td className="px-4 py-4 text-right font-mono tabular-nums text-accent">
                    {formatEuro(etsSummary.totalIn)}
                  </td>
                  <td className="px-4 py-4 text-right font-mono tabular-nums text-danger">
                    {formatEuro(etsSummary.totalOut)}
                  </td>
                  <td className="px-5 py-4 text-right font-mono tabular-nums text-ink">
                    {formatEuro(etsSummary.netBalance)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* L. 398/91 & Secondarietà ETS Compliance Box */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-surface border border-line rounded-xl p-4 space-y-1">
              <div className="text-xs text-ink-muted">Secondarietà Attività Diverse (D.M. 107/2021)</div>
              <div
                className={`text-xl font-semibold font-mono tabular-nums ${
                  etsSummary.commercialRatioPct <= 30 ? 'text-accent' : 'text-warn'
                }`}
              >
                {etsSummary.commercialRatioPct}% / 30%
              </div>
              <div className="text-[11px] text-ink-muted">
                Rapporto ricavi Area B su entrate complessive dell’anno.
              </div>
            </div>
            <div className="bg-surface border border-line rounded-xl p-4 space-y-1">
              <div className="text-xs text-ink-muted">Regime Fiscale L. 398/91 (Plafond 400k €)</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-accent">
                {etsSummary.withinL398Plafond ? 'Conforme' : 'Attenzione'}
              </div>
              <div className="text-[11px] text-ink-muted">
                Area B: {formatEuro(etsSummary.areaBIn)} · {apsConfig.regime398Enabled ? 'Monitoraggio attivo' : 'Non attivo'}
              </div>
            </div>
            <div className="bg-surface border border-line rounded-xl p-4 space-y-1">
              <div className="text-xs text-ink-muted">Fatturazione Elettronica SDI</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-ink">
                {apsConfig.sdiCode || '0000000'}
              </div>
              <div className="text-[11px] text-ink-muted">
                CF Ente: {apsConfig.fiscalCode || 'imposta in Dati APS'}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: COMUNICAZIONI SOCI (EMAIL, SMS, WHATSAPP IN 1 CLIC) */}
      {tab === 'comunicazioni' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-surface border border-line rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-ink">
                Componi Comunicazione ai Soci (Email / SMS / WhatsApp)
              </h2>
              <span className="text-xs font-mono text-accent">
                {commRecipients.length} destinatari selezionati
              </span>
            </div>

            {/* Quick Professional Templates */}
            <div className="flex flex-wrap gap-1.5">
              {COMM_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    setCommSubject(tpl.subject);
                    setCommBody(tpl.body);
                  }}
                  className="px-2.5 py-1 text-xs bg-canvas text-ink border border-line rounded-md hover:border-brand"
                >
                  {tpl.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] text-ink-muted">Destinatari / Mailing list</label>
                  <button
                    type="button"
                    onClick={() => setShowMailingListBuilder((v) => !v)}
                    className="text-[11px] font-medium text-accent hover:underline"
                  >
                    + Nuova mailing list
                  </button>
                </div>
                <select
                  value={commAudience}
                  onChange={(e) =>
                    setCommAudience(e.target.value as ApsCommunication['audience'])
                  }
                  className="w-full px-3 py-2 text-xs bg-surface text-ink border border-line rounded-lg"
                >
                  <option value="tutti_attivi">Tutti i soci attivi ({memberStats.attivi + memberStats.inScadenza})</option>
                  <option value="in_scadenza">Solo tessere in scadenza ≤ 30gg ({memberStats.inScadenza})</option>
                  <option value="scaduti">Solo tessere scadute ({memberStats.scaduti})</option>
                  <option value="volontari">Solo soci volontari</option>
                  {mailingLists.length > 0 && (
                    <option value="lista_personalizzata">Mailing list personalizzata ({mailingLists.length})</option>
                  )}
                </select>
                {commAudience === 'lista_personalizzata' && mailingLists.length > 0 && (
                  <select
                    value={selectedMailingListId}
                    onChange={(e) => setSelectedMailingListId(e.target.value)}
                    className="w-full mt-2 px-3 py-1.5 text-xs bg-canvas text-ink border border-line rounded-lg"
                  >
                    <option value="">Seleziona mailing list...</option>
                    {mailingLists.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name} ({l.memberIds.length} soci)
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div>
                <label className="block text-[11px] text-ink-muted mb-1">Canale</label>
                <select
                  value={commChannel}
                  onChange={(e) =>
                    setCommChannel(e.target.value as ApsCommunication['channel'])
                  }
                  className="w-full px-3 py-2 text-xs bg-surface text-ink border border-line rounded-lg"
                >
                  <option value="email">Email (BCC privacy protetta)</option>
                  <option value="sms">SMS da telefono</option>
                  <option value="whatsapp">WhatsApp</option>
                </select>
              </div>
            </div>

            {showMailingListBuilder && (
              <div className="p-3.5 rounded-lg bg-canvas border border-line space-y-2.5">
                <div className="text-xs font-semibold text-ink">Crea Mailing List Personalizzata</div>
                <input
                  type="text"
                  value={newListName}
                  onChange={(e) => setNewListName(e.target.value)}
                  placeholder="Nome lista (es. Gruppo Ciclofficina, Direttivo, Corsisti)"
                  className="w-full px-3 py-1.5 text-xs bg-surface border border-line rounded-lg"
                />
                <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                  {apsMembers.map((m) => {
                    const checked = newListMemberIds.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          setNewListMemberIds((prev) =>
                            checked ? prev.filter((id) => id !== m.id) : [...prev, m.id]
                          )
                        }
                        className={`px-2 py-1 text-[11px] rounded border ${
                          checked
                            ? 'bg-accent text-white border-accent'
                            : 'bg-surface text-ink-muted border-line'
                        }`}
                      >
                        {m.fullName}
                      </button>
                    );
                  })}
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowMailingListBuilder(false)}
                    className="px-2.5 py-1 text-xs text-ink-muted"
                  >
                    Chiudi
                  </button>
                  <button
                    type="button"
                    onClick={handleCreateMailingList}
                    className="px-3 py-1 text-xs font-semibold text-brand-ink bg-brand rounded-md"
                  >
                    Salva lista ({newListMemberIds.length})
                  </button>
                </div>
              </div>
            )}

            <input
              type="text"
              value={commSubject}
              onChange={(e) => setCommSubject(e.target.value)}
              placeholder="Oggetto comunicazione..."
              className="w-full px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg"
            />
            <textarea
              rows={6}
              value={commBody}
              onChange={(e) => setCommBody(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-surface text-ink border border-line rounded-lg leading-relaxed"
            />
            <input
              type="url"
              value={commAttachmentUrl}
              onChange={(e) => setCommAttachmentUrl(e.target.value)}
              placeholder="Link allegato comunicato (PDF, locandina, verbale su Drive/Nextcloud) — facoltativo"
              className="w-full px-3 py-2 text-xs bg-canvas text-ink border border-line rounded-lg"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line">
              <button
                type="button"
                onClick={() => {
                  const list = commRecipients
                    .map((r) => (commChannel === 'email' ? r.email : r.phone))
                    .filter(Boolean)
                    .join(', ');
                  navigator.clipboard?.writeText(list);
                  onNotify('Lista destinatari copiata negli appunti.');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink bg-surface border border-line rounded-lg hover:bg-canvas"
              >
                <Copy className="w-3.5 h-3.5 text-accent" />
                Copia destinatari
              </button>

              <div className="flex flex-wrap gap-2">
                {commChannel === 'email' && (
                  <a
                    href={buildMailtoUrl(
                      commRecipients.map((r) => r.email),
                      commSubject,
                      commAttachmentUrl.trim()
                        ? `${commBody}\n\nAllegato / documento collegato: ${commAttachmentUrl.trim()}`
                        : commBody
                    )}
                    onClick={() => handleLogCommunication('email')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    Invia Email BCC ({commRecipients.filter((r) => r.email).length})
                  </a>
                )}
                {commChannel !== 'email' && (
                  <button
                    type="button"
                    onClick={() => handleLogCommunication(commChannel)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Registra campagna {commChannel.toUpperCase()}
                  </button>
                )}
              </div>
            </div>

            {commChannel !== 'email' && commRecipients.length > 0 && (
              <div className="pt-3 border-t border-line space-y-2">
                <div className="text-xs font-medium text-ink-muted">
                  Invio rapido 1-tap per ogni socio con cellulare:
                </div>
                <div className="flex flex-wrap gap-2">
                  {commRecipients
                    .filter((r) => r.phone)
                    .map((r) => (
                      <a
                        key={r.id}
                        href={
                          commChannel === 'sms'
                            ? buildSmsUrl(r.phone, `${commSubject}\n\n${commBody}`)
                            : buildWhatsAppUrl(r.phone, `*${commSubject}*\n\n${commBody}`)
                        }
                        target={commChannel === 'whatsapp' ? '_blank' : undefined}
                        rel={commChannel === 'whatsapp' ? 'noreferrer' : undefined}
                        className="px-2.5 py-1 text-xs bg-canvas text-ink border border-line rounded-md hover:border-accent"
                      >
                        {r.fullName} ({r.phone})
                      </a>
                    ))}
                </div>
              </div>
            )}
          </div>

          {/* Communication Log */}
          <div className="lg:col-span-5 bg-surface border border-line rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-ink">
              Storico Comunicazioni Inviate ({apsCommunications.length})
            </h2>
            {apsCommunications.length === 0 ? (
              <p className="text-xs text-ink-muted py-4">
                Nessuna comunicazione ancora registrata.
              </p>
            ) : (
              <div className="divide-y divide-line/60">
                {apsCommunications.map((c) => (
                  <div key={c.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink truncate">{c.subject}</span>
                      <span className="text-[11px] font-mono uppercase text-accent shrink-0">
                        {c.channel} · {c.recipientsCount}
                      </span>
                    </div>
                    <div className="text-[11px] text-ink-muted">
                      Target: {c.audience.replace('_', ' ')} · da {c.sentByName}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* NEW TAB 7: FATTURAZIONE ELETTRONICA SDI, L.398/91 & BILANCIO PREVENTIVO/CONSUNTIVO */}
      {tab === 'fatture_sdi' && (
        <ApsAccountingAndSdiPanel
          userUid={userUid}
          settings={settings}
          invoices={apsInvoices}
          apsPayments={apsPayments}
          cashEntries={cashEntries}
          eventRegistrations={apsEventRegistrations}
          courses={courses}
          onNotify={onNotify}
        />
      )}

      {/* NEW TAB 8: CONTROLLO ACCESSI QR, ISCRIZIONI EVENTI ONLINE & IMPORT CSV SOCI */}
      {tab === 'accessi_eventi' && (
        <ApsAccessAndEventsPanel
          userUid={userUid}
          userName={userName}
          settings={settings}
          apsMembers={apsMembers}
          events={events}
          accessLogs={apsAccessLogs}
          eventRegistrations={apsEventRegistrations}
          onOpenEventRegPortal={onOpenEventRegPortal}
          onNotify={onNotify}
        />
      )}

      {/* NEW TAB 9: MODELLI FAC-SIMILE, DOCUMENTI SOCI, GDPR, AGENDA RUNTS & CHAT PRIVATA */}
      {tab === 'modelli_chat' && (
        <ApsDocsAgendaChatPanel
          userUid={userUid}
          userName={userName}
          settings={settings}
          apsMembers={apsMembers}
          apsPayments={apsPayments}
          apsDocuments={apsDocuments}
          apsDeadlines={apsDeadlines}
          apsMessages={apsPrivateMessages}
          onNotify={onNotify}
        />
      )}

      {/* DIGITAL QR MEMBERSHIP CARD MODAL */}
      {qrCardMember && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4"
          onClick={() => setQrCardMember(null)}
        >
          <div
            className="w-full max-w-md bg-surface border border-line rounded-2xl overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-hero text-white p-5 flex items-center justify-between">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-white/80">
                  Tessera Digitale Associativa APS
                </div>
                <div className="text-lg font-bold">{apsConfig.legalName}</div>
              </div>
              <button
                type="button"
                onClick={() => setQrCardMember(null)}
                className="p-1 text-white/80 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 flex flex-col items-center text-center space-y-4">
              <div className="p-4 bg-white border border-line rounded-xl">
                <QRCodeSVG
                  value={`APS:${WORKSPACE_ID}:SOCIO:${qrCardMember.memberNumber || qrCardMember.id}:${qrCardMember.cardExpiry}`}
                  size={170}
                  level="M"
                />
              </div>
              <div className="space-y-1">
                <div className="text-lg font-semibold text-ink">{qrCardMember.fullName}</div>
                <div className="text-xs font-mono text-ink-muted">
                  Socio N. {qrCardMember.memberNumber || 'In attesa'} · CF {qrCardMember.fiscalCode || '—'}
                </div>
                <div className="text-xs text-ink-muted">
                  Categoria: <strong className="text-ink capitalize">{qrCardMember.category}</strong> ·
                  Scadenza: <strong className="font-mono text-ink">{qrCardMember.cardExpiry || '—'}</strong>
                </div>
              </div>
              <div className="flex items-center gap-2 pt-2 w-full">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex-1 py-2 px-3 text-xs font-medium text-ink bg-canvas border border-line rounded-lg hover:border-brand"
                >
                  Stampa tessera
                </button>
                <button
                  type="button"
                  onClick={() => setQrCardMember(null)}
                  className="flex-1 py-2 px-3 text-xs font-medium text-brand-ink bg-brand rounded-lg"
                >
                  Chiudi
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
