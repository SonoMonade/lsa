import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  Bell,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Download,
  ExternalLink,
  FilePlus2,
  FileText,
  FolderUp,
  MessageSquare,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  ApsConfig,
  ApsDeadline,
  ApsDocumentItem,
  ApsMember,
  ApsPayment,
  ApsPrivateMessage,
  WorkspaceSettings,
} from '../types';
import { DEFAULT_APS_CONFIG, daysUntil, makeSafeId, WORKSPACE_ID } from '../types';
import {
  BUILTIN_APS_TEMPLATES,
  downloadApsDocumentHtml,
  exportMemberGdprJson,
  renderTemplatePlaceholders,
  requestBrowserNotifications,
  sendLocalPushNotification,
} from '../utils/apsExtendedDocuments';

interface PanelProps {
  userUid: string;
  userName: string;
  settings: WorkspaceSettings;
  apsMembers: ApsMember[];
  apsPayments: ApsPayment[];
  apsDocuments: ApsDocumentItem[];
  apsDeadlines: ApsDeadline[];
  apsMessages: ApsPrivateMessage[];
  onNotify: (msg: string) => void;
}

export function ApsDocsAgendaChatPanel({
  userUid,
  userName,
  settings,
  apsMembers,
  apsPayments,
  apsDocuments,
  apsDeadlines,
  apsMessages,
  onNotify,
}: PanelProps) {
  const cfg: ApsConfig = { ...DEFAULT_APS_CONFIG, ...(settings.apsConfig || {}) };
  const currentYear = new Date().getFullYear();

  const [subTab, setSubTab] = useState<'modelli' | 'doc_soci_gdpr' | 'agenda' | 'chat'>('modelli');

  // --- Modelli & Documenti ---
  const [docType, setDocType] = useState<'modello' | 'documento'>('documento');
  const [docCat, setDocCat] = useState<ApsDocumentItem['category']>('verbale_assemblea');
  const [docTitle, setDocTitle] = useState('');
  const [docContent, setDocContent] = useState('');
  const [editingDocId, setEditingDocId] = useState<string | null>(null);

  // --- Caricamento Documenti Soci ---
  const [memberDocMemberId, setMemberDocMemberId] = useState(apsMembers[0]?.id || '');
  const [memberDocCat, setMemberDocCat] = useState<ApsDocumentItem['category']>('documento_identita');
  const [memberDocTitle, setMemberDocTitle] = useState('');
  const [memberDocUrl, setMemberDocUrl] = useState('');
  const [memberDocFileName, setMemberDocFileName] = useState('');

  // --- Agenda & Scadenzario RUNTS ---
  const [dlTitle, setDlTitle] = useState('');
  const [dlCat, setDlCat] = useState<ApsDeadline['category']>('runts');
  const [dlDate, setDlDate] = useState(`${currentYear}-06-30`);
  const [dlDays, setDlDays] = useState('15');
  const [dlAssigned, setDlAssigned] = useState(cfg.presidentName || userName);
  const [dlNotes, setDlNotes] = useState('');
  const [notifStatus, setNotifStatus] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );

  // --- Chat Privata Direttivo ---
  const [selectedThreadUid, setSelectedThreadUid] = useState<string>('');
  const [replyText, setReplyText] = useState('');
  const [replyAttach, setReplyAttach] = useState('');

  const templatesAndDocs = useMemo(
    () => apsDocuments.filter((d) => d.docType === 'modello' || d.docType === 'documento'),
    [apsDocuments]
  );

  const memberDocs = useMemo(
    () => apsDocuments.filter((d) => d.docType === 'documento_socio'),
    [apsDocuments]
  );

  const sortedDeadlines = useMemo(
    () =>
      [...apsDeadlines].sort((a, b) => {
        if (a.status !== b.status) return a.status === 'da_fare' ? -1 : 1;
        return (a.dueDate || '').localeCompare(b.dueDate || '');
      }),
    [apsDeadlines]
  );

  const threads = useMemo(() => {
    const map = new Map<
      string,
      { ownerUid: string; ownerName: string; messages: ApsPrivateMessage[]; unread: number }
    >();
    const sorted = [...apsMessages].sort(
      (a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0)
    );
    for (const msg of sorted) {
      const entry = map.get(msg.threadOwnerUid) || {
        ownerUid: msg.threadOwnerUid,
        ownerName: msg.threadOwnerName,
        messages: [],
        unread: 0,
      };
      entry.messages.push(msg);
      if (msg.senderRole === 'socio' && !msg.readByAdmin) entry.unread++;
      map.set(msg.threadOwnerUid, entry);
    }
    return Array.from(map.values());
  }, [apsMessages]);

  const activeThread =
    threads.find((t) => t.ownerUid === selectedThreadUid) || threads[0] || null;

  // --- Handlers: Modelli & Documenti ---
  const loadBuiltinTemplate = (tpl: (typeof BUILTIN_APS_TEMPLATES)[number]) => {
    setEditingDocId(null);
    setDocType('documento');
    setDocCat(tpl.category);
    setDocTitle(tpl.title.replace('Fac-simile ', ''));
    setDocContent(renderTemplatePlaceholders(tpl.content, cfg));
    onNotify('Modello caricato nell’editor con i dati dell’associazione.');
  };

  const handleSaveDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docTitle.trim()) return;
    const id = editingDocId || makeSafeId('doc');
    try {
      if (editingDocId) {
        await updateDoc(doc(db, 'apsDocuments', editingDocId), {
          docType,
          category: docCat,
          title: docTitle.trim().slice(0, 140),
          content: docContent.slice(0, 20000),
          updatedByName: userName.slice(0, 80),
          updatedAt: serverTimestamp(),
        });
        onNotify('Documento aggiornato.');
      } else {
        await setDoc(doc(db, 'apsDocuments', id), {
          docType,
          category: docCat,
          title: docTitle.trim().slice(0, 140),
          content: docContent.slice(0, 20000),
          fileName: '',
          fileUrl: '',
          memberId: '',
          memberName: '',
          memberOwnerUid: '',
          updatedByName: userName.slice(0, 80),
          workspaceId: WORKSPACE_ID,
          createdBy: userUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        onNotify(docType === 'modello' ? 'Nuovo modello salvato.' : 'Documento archiviato.');
      }
      setEditingDocId(null);
      setDocTitle('');
      setDocContent('');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `apsDocuments/${id}`);
    }
  };

  // --- Handlers: Caricamento Documenti Soci ---
  const handleFilePickForMember = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 40000) {
      onNotify(
        'File > 40 KB: carica il documento su Google Drive/Nextcloud e incolla il link nel campo URL.'
      );
      setMemberDocFileName(file.name.slice(0, 140));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setMemberDocUrl(String(reader.result || '').slice(0, 60000));
      setMemberDocFileName(file.name.slice(0, 140));
      if (!memberDocTitle.trim()) setMemberDocTitle(file.name.slice(0, 140));
    };
    reader.readAsDataURL(file);
  };

  const handleSaveMemberDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = apsMembers.find((m) => m.id === memberDocMemberId);
    if (!target || !memberDocTitle.trim()) {
      onNotify('Seleziona un socio e inserisci il titolo del documento.');
      return;
    }
    const id = makeSafeId('mdoc');
    try {
      await setDoc(doc(db, 'apsDocuments', id), {
        docType: 'documento_socio',
        category: memberDocCat,
        title: memberDocTitle.trim().slice(0, 140),
        content: '',
        fileName: (memberDocFileName || memberDocTitle).slice(0, 140),
        fileUrl: memberDocUrl.trim().slice(0, 60000),
        memberId: target.id,
        memberName: target.fullName.slice(0, 100),
        memberOwnerUid: target.ownerUid || '',
        updatedByName: userName.slice(0, 80),
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setMemberDocTitle('');
      setMemberDocUrl('');
      setMemberDocFileName('');
      onNotify(`Documento collegato al fascicolo di ${target.fullName}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `apsDocuments/${id}`);
    }
  };

  // --- Handlers: Agenda & Scadenzario RUNTS ---
  const handleAddDeadline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dlTitle.trim() || !dlDate) return;
    const id = makeSafeId('dl');
    try {
      await setDoc(doc(db, 'apsDeadlines', id), {
        title: dlTitle.trim().slice(0, 140),
        category: dlCat,
        dueDate: dlDate,
        reminderDays: Math.max(0, Math.min(180, Math.round(Number(dlDays) || 15))),
        status: 'da_fare',
        assignedTo: dlAssigned.trim().slice(0, 80),
        notes: dlNotes.trim().slice(0, 400),
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setDlTitle('');
      setDlNotes('');
      onNotify('Scadenza aggiunta all’Agenda RUNTS.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `apsDeadlines/${id}`);
    }
  };

  const handleSeedRuntsDeadlines = async () => {
    const presets: {
      title: string;
      category: ApsDeadline['category'];
      dueDate: string;
      notes: string;
    }[] = [
      {
        title: `Convocazione Assemblea Approvazione Bilancio ETS ${currentYear - 1}`,
        category: 'assemblea',
        dueDate: `${currentYear}-04-30`,
        notes: 'Approvazione Rendiconto per Cassa (Modello D) entro 120 giorni dalla chiusura esercizio.',
      },
      {
        title: `Deposito Bilancio ETS e Aggiornamento RUNTS ${currentYear}`,
        category: 'runts',
        dueDate: `${currentYear}-06-30`,
        notes: 'Invio telematico Modello D, numero soci e volontari sul portale ministeriale RUNTS.',
      },
      {
        title: `Rinnovo Polizza Assicurativa Obbligatoria Volontari (Art. 18 CTS)`,
        category: 'assicurazione',
        dueDate: `${currentYear}-12-15`,
        notes: 'Verifica copertura infortuni, malattie e RCT per tutti i volontari nel registro.',
      },
      {
        title: `Campagna Rinnovo Tessere Associative ${currentYear + 1}`,
        category: 'tesseramento',
        dueDate: `${currentYear}-12-31`,
        notes: 'Invio promemoria email/SMS e apertura iscrizioni anno successivo.',
      },
    ];
    try {
      for (const p of presets) {
        const id = makeSafeId('dl');
        await setDoc(doc(db, 'apsDeadlines', id), {
          title: p.title,
          category: p.category,
          dueDate: p.dueDate,
          reminderDays: 20,
          status: 'da_fare',
          assignedTo: cfg.presidentName || userName,
          notes: p.notes,
          workspaceId: WORKSPACE_ID,
          createdBy: userUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      onNotify('Scadenze annuali RUNTS standard caricate in Agenda.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'apsDeadlines/seed');
    }
  };

  const handleEnablePush = async () => {
    const res = await requestBrowserNotifications();
    setNotifStatus(res);
    if (res === 'granted') {
      sendLocalPushNotification(
        `${settings.appName} · Notifiche Push Attive`,
        'Riceverai avvisi per scadenze RUNTS, nuovi messaggi e rinnovi tessere.'
      );
      onNotify('Notifiche push PWA attivate su questo dispositivo.');
    } else if (res === 'denied') {
      onNotify('Notifiche bloccate dal browser: abilita i permessi dalle impostazioni del sito.');
    } else {
      onNotify('Questo browser non supporta le notifiche Web Push.');
    }
  };

  // --- Handlers: Chat Privata Direttivo ---
  const handleSendAdminReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !replyText.trim()) return;
    const id = makeSafeId('msg');
    try {
      await setDoc(doc(db, 'apsPrivateMessages', id), {
        threadOwnerUid: activeThread.ownerUid,
        threadOwnerName: activeThread.ownerName,
        senderUid: userUid,
        senderName: userName.slice(0, 100),
        senderRole: 'direttivo',
        text: replyText.trim().slice(0, 2000),
        attachmentUrl: replyAttach.trim().slice(0, 500),
        readByAdmin: true,
        readByMember: false,
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
      });
      // Mark member messages in thread as read by admin
      await Promise.all(
        activeThread.messages
          .filter((m) => !m.readByAdmin)
          .map((m) => updateDoc(doc(db, 'apsPrivateMessages', m.id), { readByAdmin: true }))
      );
      setReplyText('');
      setReplyAttach('');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `apsPrivateMessages/${id}`);
    }
  };

  const totalUnreadChat = threads.reduce((s, t) => s + t.unread, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-1.5 p-1 bg-canvas border border-line rounded-lg w-fit">
        {(
          [
            ['modelli', `Modelli & Documenti PDF (${templatesAndDocs.length})`],
            ['doc_soci_gdpr', `Documenti Soci & GDPR (${memberDocs.length})`],
            ['agenda', `Agenda & Scadenzario RUNTS (${apsDeadlines.filter((d) => d.status === 'da_fare').length})`],
            ['chat', `Chat Privata Soci${totalUnreadChat > 0 ? ` (${totalUnreadChat})` : ''}`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              subTab === id ? 'bg-surface text-brand shadow-xs' : 'text-ink-muted hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: MODELLI FAC-SIMILE & DOCUMENTI PDF */}
      {subTab === 'modelli' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-surface border border-line rounded-xl p-4 space-y-2.5">
              <div className="text-xs font-semibold text-ink">
                Libreria Fac-Simile APS Pronti (1 clic)
              </div>
              <div className="space-y-1.5">
                {BUILTIN_APS_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => loadBuiltinTemplate(tpl)}
                    className="w-full text-left p-2.5 rounded-lg bg-canvas border border-line hover:border-accent transition-colors flex items-center justify-between gap-2"
                  >
                    <span className="text-xs font-medium text-ink">{tpl.title}</span>
                    <FilePlus2 className="w-4 h-4 text-accent shrink-0" />
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-surface border border-line rounded-xl p-4 space-y-2.5">
              <div className="text-xs font-semibold text-ink">
                Modelli Personalizzati & Documenti Archiviati ({templatesAndDocs.length})
              </div>
              {templatesAndDocs.length === 0 ? (
                <p className="text-xs text-ink-muted py-4 text-center">
                  Nessun documento salvato. Carica un fac-simile o crea un modello nell’editor accanto.
                </p>
              ) : (
                <div className="divide-y divide-line max-h-80 overflow-y-auto">
                  {templatesAndDocs.map((d) => (
                    <div key={d.id} className="py-2.5 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingDocId(d.id);
                          setDocType(d.docType === 'modello' ? 'modello' : 'documento');
                          setDocCat(d.category);
                          setDocTitle(d.title);
                          setDocContent(d.content);
                        }}
                        className="text-left min-w-0 flex-1"
                      >
                        <div className="text-xs font-semibold text-ink truncate">{d.title}</div>
                        <div className="text-[11px] text-ink-muted">
                          {d.docType === 'modello' ? 'Modello riusabile' : 'Documento archiviato'} ·{' '}
                          {d.updatedByName}
                        </div>
                      </button>
                      <div className="inline-flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => downloadApsDocumentHtml(d.title, d.content, cfg)}
                          title="Stampa / Salva PDF"
                          className="p-1.5 text-accent border border-line rounded hover:border-accent"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteDoc(doc(db, 'apsDocuments', d.id));
                            onNotify('Documento rimosso.');
                          }}
                          className="p-1.5 text-ink-muted hover:text-danger"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <form
            onSubmit={handleSaveDoc}
            className="lg:col-span-7 bg-surface border border-line rounded-xl p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">
                {editingDocId ? 'Modifica documento / modello' : 'Editor Documenti & Modelli Associativi'}
              </h3>
              <span className="text-[11px] font-mono text-ink-muted">
                Segnaposto: {'{{ente}} {{cf}} {{runts}} {{presidente}} {{data}} {{quota}}'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value as 'modello' | 'documento')}
                className="px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
              >
                <option value="documento">Documento pronto (Archivio)</option>
                <option value="modello">Modello fac-simile riusabile</option>
              </select>
              <select
                value={docCat}
                onChange={(e) => setDocCat(e.target.value as ApsDocumentItem['category'])}
                className="px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
              >
                <option value="verbale_assemblea">Verbale Assemblea</option>
                <option value="verbale_direttivo">Verbale Direttivo</option>
                <option value="convocazione">Convocazione</option>
                <option value="ammissione">Modulo Ammissione</option>
                <option value="privacy_gdpr">Informativa GDPR</option>
                <option value="altro">Altro documento</option>
              </select>
              <input
                type="text"
                required
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder="Titolo documento *"
                className="px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
              />
            </div>

            <textarea
              rows={13}
              value={docContent}
              onChange={(e) => setDocContent(e.target.value)}
              placeholder="Scrivi il documento o clicca un fac-simile a sinistra..."
              className="w-full px-3 py-2.5 text-xs font-mono leading-relaxed bg-canvas border border-line rounded-lg focus:outline-none focus:border-accent"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line">
              <button
                type="button"
                disabled={!docTitle.trim()}
                onClick={() => downloadApsDocumentHtml(docTitle, docContent, cfg)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-accent border border-line rounded-lg bg-canvas hover:border-accent disabled:opacity-50"
              >
                <FileText className="w-3.5 h-3.5" />
                Genera PDF / Stampa Intestata
              </button>
              <div className="flex items-center gap-2">
                {editingDocId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingDocId(null);
                      setDocTitle('');
                      setDocContent('');
                    }}
                    className="px-3 py-2 text-xs text-ink-muted"
                  >
                    Annulla modifica
                  </button>
                )}
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90"
                >
                  {editingDocId ? 'Aggiorna' : 'Salva in Archivio'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* TAB 2: CARICAMENTO DOCUMENTI SOCI & REGISTRO GDPR PRIVACY */}
      {subTab === 'doc_soci_gdpr' && (
        <div className="space-y-5">
          <form
            onSubmit={handleSaveMemberDoc}
            className="bg-surface border border-line rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FolderUp className="w-4 h-4 text-accent" />
                <h3 className="text-sm font-semibold text-ink">
                  Caricamento Documenti Soci (Fascicolo Riservato)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  const gdprTpl = BUILTIN_APS_TEMPLATES.find((t) => t.id === 'tpl-gdpr')!;
                  downloadApsDocumentHtml(gdprTpl.title, gdprTpl.content, cfg);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Stampa Informativa GDPR Art. 13
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <select
                value={memberDocMemberId}
                onChange={(e) => setMemberDocMemberId(e.target.value)}
                className="px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
              >
                <option value="">Seleziona socio...</option>
                {apsMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.memberNumber > 0 ? `#${m.memberNumber} ` : ''}
                    {m.fullName}
                  </option>
                ))}
              </select>

              <select
                value={memberDocCat}
                onChange={(e) => setMemberDocCat(e.target.value as ApsDocumentItem['category'])}
                className="px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
              >
                <option value="documento_identita">Documento di identità</option>
                <option value="ammissione">Modulo ammissione firmato</option>
                <option value="certificato">Certificato medico / corso</option>
                <option value="privacy_gdpr">Consenso Privacy GDPR</option>
                <option value="altro">Altro allegato</option>
              </select>

              <input
                type="text"
                required
                value={memberDocTitle}
                onChange={(e) => setMemberDocTitle(e.target.value)}
                placeholder="Titolo allegato (es. CI fronte/retro)"
                className="px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
              />

              <label className="px-3 py-2 text-xs bg-canvas border border-line rounded-lg text-accent font-medium cursor-pointer text-center hover:border-accent">
                {memberDocFileName ? `File: ${memberDocFileName}` : 'Carica file (max 40 KB)'}
                <input type="file" onChange={handleFilePickForMember} className="hidden" />
              </label>

              <input
                type="url"
                value={memberDocUrl.startsWith('data:') ? '' : memberDocUrl}
                onChange={(e) => setMemberDocUrl(e.target.value)}
                placeholder="Oppure incolla link Google Drive / Nextcloud del documento"
                className="sm:col-span-3 px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
              />

              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90"
              >
                Allega al socio
              </button>
            </div>
          </form>

          {/* Uploaded Member Documents List */}
          {memberDocs.length > 0 && (
            <div className="bg-surface border border-line rounded-xl p-4 space-y-2">
              <div className="text-xs font-semibold text-ink">
                Documenti allegati ai soci ({memberDocs.length})
              </div>
              <div className="divide-y divide-line">
                {memberDocs.map((d) => (
                  <div key={d.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-semibold text-ink">{d.memberName}</span>
                      <span className="mx-1.5 text-ink-muted">·</span>
                      <span className="text-ink">{d.title}</span>
                      <span className="ml-2 text-[11px] text-ink-muted">({d.category})</span>
                    </div>
                    <div className="inline-flex items-center gap-2">
                      {d.fileUrl && (
                        <a
                          href={d.fileUrl}
                          download={d.fileUrl.startsWith('data:') ? d.fileName || 'documento' : undefined}
                          target={d.fileUrl.startsWith('data:') ? undefined : '_blank'}
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-accent font-medium hover:underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Apri / Scarica
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteDoc(doc(db, 'apsDocuments', d.id));
                          onNotify('Documento socio rimosso.');
                        }}
                        className="p-1 text-ink-muted hover:text-danger"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* GDPR Privacy Compliance Registry */}
          <div className="bg-surface border border-line rounded-xl overflow-x-auto">
            <div className="px-4 py-3 border-b border-line flex items-center justify-between">
              <span className="text-xs font-semibold text-ink">
                Registro Consensi GDPR & Portabilità Dati (Reg. UE 2016/679)
              </span>
              <span className="text-xs text-accent font-semibold">
                {apsMembers.filter((m) => m.privacyAccepted).length}/{apsMembers.length} consensi registrati
              </span>
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-line bg-canvas text-ink-muted">
                  <th className="py-2 px-3">Socio</th>
                  <th className="py-2 px-3">Consenso GDPR</th>
                  <th className="py-2 px-3">Data acquisizione</th>
                  <th className="py-2 px-3 text-right">Portabilità Art. 20</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {apsMembers.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2 px-3 font-medium text-ink">
                      {m.memberNumber > 0 ? `#${m.memberNumber} ` : ''}
                      {m.fullName}
                    </td>
                    <td className="py-2 px-3">
                      <span
                        className={`text-xs font-semibold ${
                          m.privacyAccepted ? 'text-accent' : 'text-danger'
                        }`}
                      >
                        {m.privacyAccepted ? 'Accettato' : 'Mancante'}
                      </span>
                    </td>
                    <td className="py-2 px-3 font-mono text-ink-muted">{m.applicationDate || '—'}</td>
                    <td className="py-2 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          exportMemberGdprJson(m, apsPayments);
                          onNotify(`Pacchetto portabilità GDPR esportato per ${m.fullName}.`);
                        }}
                        className="inline-flex items-center gap-1 text-accent font-medium hover:underline"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Esporta JSON GDPR
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: AGENDA & SCADENZARIO RUNTS + NOTIFICHE PUSH PWA */}
      {subTab === 'agenda' && (
        <div className="space-y-4">
          <div className="bg-surface border border-line rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-brand/12 text-brand flex items-center justify-center">
                <BellRing className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-semibold text-ink">
                  App Mobile & Notifiche Push Scadenze
                </div>
                <div className="text-xs text-ink-muted">
                  Stato notifiche su questo dispositivo:{' '}
                  <strong className="text-ink">
                    {notifStatus === 'granted'
                      ? 'Attive'
                      : notifStatus === 'denied'
                        ? 'Bloccate dal browser'
                        : 'Non ancora attivate'}
                  </strong>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleEnablePush}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90"
              >
                <Bell className="w-3.5 h-3.5" />
                {notifStatus === 'granted' ? 'Invia notifica di test' : 'Attiva Notifiche Push'}
              </button>
              <button
                type="button"
                onClick={handleSeedRuntsDeadlines}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-accent border border-line rounded-lg bg-canvas hover:border-accent"
              >
                <CalendarClock className="w-3.5 h-3.5" />
                Carica scadenze RUNTS {currentYear}
              </button>
            </div>
          </div>

          <form
            onSubmit={handleAddDeadline}
            className="bg-surface border border-line rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5"
          >
            <input
              type="text"
              required
              value={dlTitle}
              onChange={(e) => setDlTitle(e.target.value)}
              placeholder="Nuova scadenza / appuntamento *"
              className="lg:col-span-2 px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
            />
            <select
              value={dlCat}
              onChange={(e) => setDlCat(e.target.value as ApsDeadline['category'])}
              className="px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
            >
              <option value="runts">Adempimento RUNTS</option>
              <option value="fiscale">Fiscale / L.398/91</option>
              <option value="tesseramento">Tesseramento</option>
              <option value="assicurazione">Assicurazione Volontari</option>
              <option value="assemblea">Assemblea Soci</option>
              <option value="altro">Agenda generale</option>
            </select>
            <input
              type="date"
              required
              value={dlDate}
              onChange={(e) => setDlDate(e.target.value)}
              className="px-3 py-2 text-xs font-mono bg-canvas border border-line rounded-lg"
            />
            <input
              type="text"
              value={dlAssigned}
              onChange={(e) => setDlAssigned(e.target.value)}
              placeholder="Referente"
              className="px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90"
            >
              <Plus className="w-3.5 h-3.5" />
              Aggiungi
            </button>
          </form>

          <div className="bg-surface border border-line rounded-xl divide-y divide-line">
            {sortedDeadlines.length === 0 ? (
              <div className="py-8 text-center text-xs text-ink-muted">
                Agenda vuota. Clicca “Carica scadenze RUNTS {currentYear}” per inserire gli adempimenti obbligatori ETS.
              </div>
            ) : (
              sortedDeadlines.map((d) => {
                const rem = daysUntil(d.dueDate);
                return (
                  <div key={d.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await updateDoc(doc(db, 'apsDeadlines', d.id), {
                            status: d.status === 'completata' ? 'da_fare' : 'completata',
                            updatedAt: serverTimestamp(),
                          });
                        }}
                        className={`mt-0.5 ${
                          d.status === 'completata' ? 'text-accent' : 'text-ink-muted hover:text-accent'
                        }`}
                      >
                        <CheckCircle2 className="w-4 h-4" />
                      </button>
                      <div className="min-w-0">
                        <div
                          className={`text-xs font-semibold ${
                            d.status === 'completata' ? 'line-through text-ink-muted' : 'text-ink'
                          }`}
                        >
                          {d.title}
                        </div>
                        <div className="text-[11px] text-ink-muted">
                          {d.category.toUpperCase()} · Scadenza: <span className="font-mono">{d.dueDate}</span>
                          {d.assignedTo ? ` · Referente: ${d.assignedTo}` : ''}
                        </div>
                        {d.notes && <div className="text-[11px] text-ink-muted mt-0.5">{d.notes}</div>}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {d.status === 'da_fare' && rem !== null && (
                        <span
                          className={`text-xs font-mono font-semibold ${
                            rem < 0 ? 'text-danger' : rem <= 15 ? 'text-warn' : 'text-accent'
                          }`}
                        >
                          {rem < 0 ? `Scaduto da ${Math.abs(rem)}g` : `Tra ${rem} giorni`}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteDoc(doc(db, 'apsDeadlines', d.id));
                          onNotify('Scadenza eliminata.');
                        }}
                        className="p-1 text-ink-muted hover:text-danger"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 4: CHAT PRIVATA SOCI <-> DIRETTIVO */}
      {subTab === 'chat' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 bg-surface border border-line rounded-xl p-3 space-y-2">
            <div className="text-xs font-semibold text-ink px-1">
              Conversazioni private con i soci ({threads.length})
            </div>
            {threads.length === 0 ? (
              <div className="py-8 text-center text-xs text-ink-muted">
                Nessun messaggio privato ancora. I soci possono scrivere al Direttivo dalla propria area personale APS.
              </div>
            ) : (
              <div className="space-y-1">
                {threads.map((t) => (
                  <button
                    key={t.ownerUid}
                    type="button"
                    onClick={() => setSelectedThreadUid(t.ownerUid)}
                    className={`w-full text-left p-2.5 rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                      activeThread?.ownerUid === t.ownerUid
                        ? 'bg-brand/10 border-brand text-brand'
                        : 'bg-canvas border-line text-ink hover:border-accent'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{t.ownerName}</div>
                      <div className="text-[11px] text-ink-muted truncate">
                        {t.messages[t.messages.length - 1]?.text}
                      </div>
                    </div>
                    {t.unread > 0 && (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold bg-brand text-brand-ink rounded">
                        {t.unread}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-8 bg-surface border border-line rounded-xl p-4 flex flex-col justify-between min-h-[360px]">
            {!activeThread ? (
              <div className="flex-1 flex flex-col items-center justify-center text-xs text-ink-muted gap-2">
                <MessageSquare className="w-6 h-6 text-accent" />
                Seleziona una conversazione a sinistra per rispondere al socio.
              </div>
            ) : (
              <>
                <div className="border-b border-line pb-2.5 mb-3 flex items-center justify-between">
                  <div>
                    <div className="text-sm font-semibold text-ink">{activeThread.ownerName}</div>
                    <div className="text-[11px] text-ink-muted">
                      Canale privato criptato in Firestore (visibile solo al socio e al Direttivo)
                    </div>
                  </div>
                </div>

                <div className="flex-1 space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  {activeThread.messages.map((m) => (
                    <div
                      key={m.id}
                      className={`p-3 rounded-xl max-w-[85%] text-xs space-y-1 ${
                        m.senderRole === 'direttivo'
                          ? 'ml-auto bg-brand/12 border border-brand/25 text-ink'
                          : 'bg-canvas border border-line text-ink'
                      }`}
                    >
                      <div className="text-[10px] font-semibold text-ink-muted">
                        {m.senderName} ({m.senderRole})
                      </div>
                      <div className="whitespace-pre-wrap">{m.text}</div>
                      {m.attachmentUrl && (
                        <a
                          href={m.attachmentUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-accent underline"
                        >
                          <ExternalLink className="w-3 h-3" /> Allegato
                        </a>
                      )}
                    </div>
                  ))}
                </div>

                <form onSubmit={handleSendAdminReply} className="pt-3 mt-3 border-t border-line space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Scrivi una risposta privata al socio..."
                      className="flex-1 px-3 py-2 text-xs bg-canvas border border-line rounded-lg focus:outline-none focus:border-accent"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Invia
                    </button>
                  </div>
                  <input
                    type="url"
                    value={replyAttach}
                    onChange={(e) => setReplyAttach(e.target.value)}
                    placeholder="Link allegato facoltativo (PDF / Drive)"
                    className="w-full px-3 py-1.5 text-[11px] bg-canvas border border-line rounded-lg"
                  />
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// Reusable Private Chat + Document Upload widget for non-admin Members in their Personal APS Portal
export function MemberPrivateChatAndDocsBox({
  userUid,
  userName,
  myMember,
  myMessages,
  myDocuments,
  onNotify,
}: {
  userUid: string;
  userName: string;
  myMember: ApsMember | null;
  myMessages: ApsPrivateMessage[];
  myDocuments: ApsDocumentItem[];
  onNotify: (msg: string) => void;
}) {
  const [text, setText] = useState('');
  const [docTitle, setDocTitle] = useState('');
  const [docUrl, setDocUrl] = useState('');

  const sortedMsgs = useMemo(
    () =>
      [...myMessages].sort(
        (a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0)
      ),
    [myMessages]
  );

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    const id = makeSafeId('msg');
    try {
      await setDoc(doc(db, 'apsPrivateMessages', id), {
        threadOwnerUid: userUid,
        threadOwnerName: (myMember?.fullName || userName).slice(0, 100),
        senderUid: userUid,
        senderName: (myMember?.fullName || userName).slice(0, 100),
        senderRole: 'socio',
        text: text.trim().slice(0, 2000),
        attachmentUrl: '',
        readByAdmin: false,
        readByMember: true,
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
      });
      setText('');
      onNotify('Messaggio privato inviato al Direttivo.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `apsPrivateMessages/${id}`);
    }
  };

  const handleUploadMyDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docTitle.trim()) return;
    const id = makeSafeId('mdoc');
    try {
      await setDoc(doc(db, 'apsDocuments', id), {
        docType: 'documento_socio',
        category: 'documento_identita',
        title: docTitle.trim().slice(0, 140),
        content: '',
        fileName: docTitle.trim().slice(0, 140),
        fileUrl: docUrl.trim().slice(0, 60000),
        memberId: myMember?.id || '',
        memberName: (myMember?.fullName || userName).slice(0, 100),
        memberOwnerUid: userUid,
        updatedByName: userName.slice(0, 80),
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setDocTitle('');
      setDocUrl('');
      onNotify('Documento caricato nel tuo fascicolo personale.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `apsDocuments/${id}`);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div className="bg-surface border border-line rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <MessageSquare className="w-4 h-4 text-accent" />
            Chat Privata con il Direttivo
          </div>
          <button
            type="button"
            onClick={async () => {
              const res = await requestBrowserNotifications();
              onNotify(
                res === 'granted'
                  ? 'Notifiche push attivate per gli avvisi soci.'
                  : 'Permesso notifiche non concesso.'
              );
            }}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline"
          >
            <Bell className="w-3.5 h-3.5" />
            Notifiche Push
          </button>
        </div>

        <div className="space-y-2 max-h-56 overflow-y-auto">
          {sortedMsgs.length === 0 ? (
            <p className="text-xs text-ink-muted py-4 text-center">
              Hai domande su tessera, ricevute o GDPR? Scrivi qui in privato al Direttivo.
            </p>
          ) : (
            sortedMsgs.map((m) => (
              <div
                key={m.id}
                className={`p-2.5 rounded-lg text-xs ${
                  m.senderRole === 'socio'
                    ? 'ml-auto bg-brand/10 border border-brand/25 max-w-[85%]'
                    : 'bg-canvas border border-line max-w-[85%]'
                }`}
              >
                <div className="text-[10px] text-ink-muted font-semibold">{m.senderName}</div>
                <div>{m.text}</div>
              </div>
            ))
          )}
        </div>

        <form onSubmit={handleSend} className="flex gap-2">
          <input
            type="text"
            required
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Scrivi un messaggio privato al Direttivo..."
            className="flex-1 px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
          />
          <button
            type="submit"
            className="px-3 py-2 text-xs font-semibold text-brand-ink bg-brand rounded-lg"
          >
            Invia
          </button>
        </form>
      </div>

      <div className="bg-surface border border-line rounded-xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-ink">
          <FolderUp className="w-4 h-4 text-accent" />
          I tuoi Documenti Personali ({myDocuments.length})
        </div>
        <form onSubmit={handleUploadMyDoc} className="space-y-2">
          <input
            type="text"
            required
            value={docTitle}
            onChange={(e) => setDocTitle(e.target.value)}
            placeholder="Nome documento (es. Certificato medico, Documento ID)"
            className="w-full px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
          />
          <div className="flex gap-2">
            <input
              type="url"
              value={docUrl}
              onChange={(e) => setDocUrl(e.target.value)}
              placeholder="Link Drive / file del documento"
              className="flex-1 px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
            />
            <button
              type="submit"
              className="px-3 py-2 text-xs font-semibold text-accent border border-line rounded-lg hover:border-accent"
            >
              Salva
            </button>
          </div>
        </form>
        {myDocuments.length > 0 && (
          <div className="divide-y divide-line text-xs">
            {myDocuments.map((d) => (
              <div key={d.id} className="py-2 flex items-center justify-between">
                <span className="font-medium text-ink">{d.title}</span>
                {d.fileUrl && (
                  <a
                    href={d.fileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-accent hover:underline"
                  >
                    Apri
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
