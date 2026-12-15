import React, { useMemo, useRef, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Copy,
  Mail,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Ticket,
  Trash2,
  Upload,
  UserCheck,
  Wallet,
  XCircle,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  ApsAccessLog,
  ApsConfig,
  ApsEventRegistration,
  ApsMember,
  CasaleEvent,
  WorkspaceSettings,
} from '../types';
import { DEFAULT_APS_CONFIG, formatEuro, getSpaceName, makeSafeId, WORKSPACE_ID } from '../types';
import { getMemberEffectiveState, nextRuntsMemberNumber } from '../utils/apsDocuments';
import { parseMembersCsv, type ParsedCsvMemberRow } from '../utils/apsExtendedDocuments';

interface Props {
  userUid: string;
  userName: string;
  settings: WorkspaceSettings;
  apsMembers: ApsMember[];
  events: CasaleEvent[];
  accessLogs: ApsAccessLog[];
  eventRegistrations: ApsEventRegistration[];
  onOpenEventRegPortal: (eventId: string) => void;
  onNotify: (msg: string) => void;
}

export function ApsAccessAndEventsPanel({
  userUid,
  userName,
  settings,
  apsMembers,
  events,
  accessLogs,
  eventRegistrations,
  onOpenEventRegPortal,
  onNotify,
}: Props) {
  const cfg: ApsConfig = { ...DEFAULT_APS_CONFIG, ...(settings.apsConfig || {}) };
  const today = new Date().toISOString().slice(0, 10);

  const [subTab, setSubTab] = useState<'accessi' | 'eventi' | 'csv'>('accessi');

  // --- QR Entrance Control State ---
  const [selectedEventId, setSelectedEventId] = useState(events[0]?.id || 'ingresso-generale');
  const [scanInput, setScanInput] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [lastCheck, setLastCheck] = useState<{
    result: ApsAccessLog['result'];
    memberName: string;
    memberNumber: number;
    detail: string;
  } | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // --- Online Event Registration State ---
  const [manageEventId, setManageEventId] = useState(events[0]?.id || '');
  const [manualName, setManualName] = useState('');
  const [manualEmail, setManualEmail] = useState('');
  const [manualFee, setManualFee] = useState('0');

  // --- CSV Member Import State ---
  const [csvRaw, setCsvRaw] = useState('');
  const [csvPreview, setCsvPreview] = useState<ParsedCsvMemberRow[]>([]);
  const [importingCsv, setImportingCsv] = useState(false);

  const activeEventForGate = events.find((e) => e.id === selectedEventId) || null;
  const activeEventForReg = events.find((e) => e.id === manageEventId) || events[0] || null;

  const sortedAccessLogs = useMemo(
    () => [...accessLogs].sort((a, b) => (b.checkedDate || '').localeCompare(a.checkedDate || '')),
    [accessLogs]
  );

  const regsForActiveEvent = useMemo(() => {
    if (!activeEventForReg) return [];
    return eventRegistrations.filter((r) => r.eventId === activeEventForReg.id);
  }, [eventRegistrations, activeEventForReg]);

  const eventCollectedTotal = useMemo(
    () =>
      regsForActiveEvent
        .filter((r) => r.paymentStatus === 'pagato')
        .reduce((s, r) => s + r.feeAmount, 0),
    [regsForActiveEvent]
  );

  const eventPendingSyncTotal = useMemo(
    () =>
      regsForActiveEvent
        .filter((r) => r.paymentStatus === 'pagato' && !r.syncedToCash)
        .reduce((s, r) => s + r.feeAmount, 0),
    [regsForActiveEvent]
  );

  const verifyCodeAndLog = async (rawCode: string) => {
    const clean = rawCode.trim();
    if (!clean) return;
    const lower = clean.toLowerCase();

    // Parse QR format "APS:...|SOCIO:12|ID:socio-xxx" or match by memberNumber, id, fiscalCode, fullName
    const idMatch = clean.match(/ID:([a-zA-Z0-9_-]+)/);
    const numMatch = clean.match(/SOCIO:(\d+)/);
    const extractedId = idMatch?.[1] || '';
    const extractedNum = numMatch ? Number(numMatch[1]) : Number(clean);

    const matched = apsMembers.find(
      (m) =>
        (extractedId && m.id === extractedId) ||
        (Number.isFinite(extractedNum) && extractedNum > 0 && m.memberNumber === extractedNum) ||
        (m.fiscalCode && m.fiscalCode.toLowerCase() === lower) ||
        m.fullName.toLowerCase() === lower ||
        m.fullName.toLowerCase().includes(lower)
    );

    let result: ApsAccessLog['result'] = 'non_trovato';
    let memberName = 'Sconosciuto / Non trovato';
    let memberNumber = 0;
    let memberId = '';
    let detail = 'Nessuna corrispondenza nel Libro Soci RUNTS.';

    if (matched) {
      const eff = getMemberEffectiveState(matched);
      memberName = matched.fullName;
      memberNumber = matched.memberNumber || 0;
      memberId = matched.id;
      if (eff === 'attivo' || eff === 'in_scadenza') {
        result = 'consentito';
        detail = `Tessera #${matched.memberNumber} in regola · Scadenza ${matched.cardExpiry || '—'}${eff === 'in_scadenza' ? ' (in scadenza)' : ''}`;
      } else {
        result = 'scaduto';
        detail = `Stato tessera: ${eff.toUpperCase()} · Scadenza ${matched.cardExpiry || 'non attiva'}`;
      }
    }

    setLastCheck({ result, memberName, memberNumber, detail });
    setScanInput('');

    const logId = makeSafeId('acc');
    try {
      await setDoc(doc(db, 'apsAccessLogs', logId), {
        eventId: activeEventForGate?.id || '',
        eventTitle: activeEventForGate?.title || 'Ingresso Casale / Generale',
        memberId,
        memberNumber,
        memberName: memberName.slice(0, 100),
        scannedCode: clean.slice(0, 160),
        result,
        checkedDate: new Date().toISOString().slice(0, 19).replace('T', ' '),
        checkedByName: userName.slice(0, 80),
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `apsAccessLogs/${logId}`);
    }
  };

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
  };

  const startCameraScanner = async () => {
    if (cameraActive) {
      stopCamera();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      onNotify('Fotocamera non disponibile in questo browser: usa il campo di scansione rapida.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 100);

      // Use native BarcodeDetector if available (Chrome/Android/Edge)
      const BarcodeDetectorCtor = (window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => {
          detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
        };
      }).BarcodeDetector;

      if (BarcodeDetectorCtor) {
        const detector = new BarcodeDetectorCtor({ formats: ['qr_code'] });
        const tick = async () => {
          if (!streamRef.current || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes.length > 0 && codes[0].rawValue) {
              stopCamera();
              await verifyCodeAndLog(codes[0].rawValue);
              return;
            }
          } catch {
            // frame not ready yet
          }
          if (streamRef.current) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      } else {
        onNotify('Fotocamera attiva. Se il browser non decodifica QR automaticamente, digita numero tessera o nome.');
      }
    } catch {
      onNotify('Permesso fotocamera negato: usa il lettore manuale o USB qui sotto.');
    }
  };

  // --- Event Online Registration Management ---
  const handleToggleEventReg = async (ev: CasaleEvent, enabled: boolean, fee: number) => {
    try {
      await updateDoc(doc(db, 'events', ev.id), {
        registrationEnabled: enabled,
        registrationFee: Math.max(0, fee),
        updatedAt: serverTimestamp(),
      });
      onNotify(
        enabled
          ? `Iscrizione online attivata per "${ev.title}" (${formatEuro(fee)}).`
          : `Iscrizione online disattivata per "${ev.title}".`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${ev.id}`);
    }
  };

  const handleAddManualReg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEventForReg || !manualName.trim()) return;
    const fee = Math.max(0, Number(manualFee) || 0);
    const id = makeSafeId('ereg');
    try {
      await setDoc(doc(db, 'apsEventRegistrations', id), {
        eventId: activeEventForReg.id,
        eventTitle: activeEventForReg.title.slice(0, 140),
        eventDate: activeEventForReg.date,
        attendeeName: manualName.trim().slice(0, 100),
        attendeeEmail: manualEmail.trim().slice(0, 120),
        attendeePhone: '',
        memberId: '',
        ownerUid: '',
        feeAmount: fee,
        paymentStatus: fee > 0 ? 'pagato' : 'gratuito',
        paymentMethod: fee > 0 ? 'contanti' : 'nessuno',
        checkedIn: false,
        syncedToCash: false,
        notes: 'Iscrizione manuale dal banco',
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setManualName('');
      setManualEmail('');
      onNotify('Partecipante aggiunto all’evento.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `apsEventRegistrations/${id}`);
    }
  };

  const handleUpdateReg = async (reg: ApsEventRegistration, patch: Partial<ApsEventRegistration>) => {
    try {
      await updateDoc(doc(db, 'apsEventRegistrations', reg.id), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `apsEventRegistrations/${reg.id}`);
    }
  };

  const handleSyncEventIncomeToCash = async () => {
    if (!activeEventForReg || eventPendingSyncTotal <= 0) return;
    const toSync = regsForActiveEvent.filter((r) => r.paymentStatus === 'pagato' && !r.syncedToCash);
    const cashId = makeSafeId('cash');
    try {
      await setDoc(doc(db, 'cashEntries', cashId), {
        fund: 'eventi',
        entryType: 'entrata',
        amount: eventPendingSyncTotal,
        electronicAmount: toSync
          .filter((r) => r.paymentMethod !== 'contanti')
          .reduce((s, r) => s + r.feeAmount, 0),
        floatAmount: 0,
        description: `Incasso iscrizioni evento: ${activeEventForReg.title} (${toSync.length} partecipanti)`.slice(
          0,
          200
        ),
        date: today,
        reimbursedFromId: '',
        createdByName: userName.slice(0, 80),
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await Promise.all(
        toSync.map((r) =>
          updateDoc(doc(db, 'apsEventRegistrations', r.id), {
            syncedToCash: true,
            updatedAt: serverTimestamp(),
          })
        )
      );
      onNotify(`Incasso di ${formatEuro(eventPendingSyncTotal)} registrato in Prima Nota (Fondo Eventi).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `cashEntries/${cashId}`);
    }
  };

  const eventPublicUrl = activeEventForReg
    ? `${typeof window !== 'undefined' ? window.location.origin : ''}/?evento=${activeEventForReg.id}`
    : '';

  const eventReminderMailto = useMemo(() => {
    if (!activeEventForReg) return '#';
    const emails = regsForActiveEvent.map((r) => r.attendeeEmail).filter(Boolean);
    const subject = `Promemoria evento: ${activeEventForReg.title} (${activeEventForReg.date})`;
    const body = [
      `Ciao!`,
      '',
      `Ti ricordiamo che sei iscritto/a all'evento "${activeEventForReg.title}" presso ${cfg.legalName}:`,
      `Data: ${activeEventForReg.date} · Orario: ${activeEventForReg.startTime} - ${activeEventForReg.endTime}`,
      `Spazio: ${getSpaceName(activeEventForReg.spaceId)}`,
      '',
      `Ti aspettiamo al Casale!`,
    ].join('\n');
    return `mailto:?bcc=${encodeURIComponent(emails.join(','))}&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }, [activeEventForReg, regsForActiveEvent, cfg.legalName]);

  // --- CSV Import Handlers ---
  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      setCsvRaw(text);
      setCsvPreview(parseMembersCsv(text, cfg.defaultAnnualFee || 10));
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleBulkImportCsv = async () => {
    if (csvPreview.length === 0) return;
    setImportingCsv(true);
    let nextNum = nextRuntsMemberNumber(apsMembers);
    let count = 0;
    try {
      for (const row of csvPreview.slice(0, 100)) {
        const id = makeSafeId('socio');
        await setDoc(doc(db, 'apsMembers', id), {
          memberNumber: nextNum++,
          fullName: row.fullName,
          fiscalCode: row.fiscalCode,
          birthDate: row.birthDate,
          birthPlace: row.birthPlace,
          address: row.address,
          email: row.email,
          phone: row.phone,
          category: row.category,
          status: 'attivo',
          applicationDate: today,
          admissionDate: today,
          cardExpiry: row.cardExpiry,
          annualFee: row.annualFee,
          privacyAccepted: true,
          renewals: [],
          lastReminderSentAt: '',
          notes: 'Importato da CSV anagrafiche',
          ownerUid: '',
          workspaceId: WORKSPACE_ID,
          createdBy: userUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        count++;
      }
      setCsvRaw('');
      setCsvPreview([]);
      onNotify(`${count} soci importati con successo nel Libro Soci RUNTS.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'apsMembers/csv-import');
    } finally {
      setImportingCsv(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-1.5 p-1 bg-canvas border border-line rounded-lg w-fit">
        {(
          [
            ['accessi', 'Controllo Accessi QR Ingresso'],
            ['eventi', `Iscrizioni Eventi Online & Incassi (${eventRegistrations.length})`],
            ['csv', 'Importazione CSV Soci'],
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

      {/* TAB 1: CONTROLLO ACCESSI QR ALL'INGRESSO EVENTI */}
      {subTab === 'accessi' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 bg-surface border border-line rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-ink">
                  Varco Ingresso · Verifica Tessera QR Soci
                </h3>
                <p className="text-xs text-ink-muted">
                  Inquadra la tessera digitale QR del socio o inserisci numero tessera / nome / CF.
                </p>
              </div>
              <button
                type="button"
                onClick={startCameraScanner}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg ${
                  cameraActive
                    ? 'bg-danger text-white'
                    : 'bg-accent text-white hover:opacity-90'
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                {cameraActive ? 'Chiudi Camera' : 'Scansiona QR'}
              </button>
            </div>

            <label className="space-y-1 block">
              <span className="text-xs text-ink-muted">Evento / Serata al varco</span>
              <select
                value={selectedEventId}
                onChange={(e) => setSelectedEventId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
              >
                <option value="ingresso-generale">Ingresso Generale Casale</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.date} · {ev.title}
                  </option>
                ))}
              </select>
            </label>

            {cameraActive && (
              <div className="rounded-xl overflow-hidden border border-line bg-black aspect-video relative">
                <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
                <div className="absolute bottom-2 inset-x-2 text-center text-[11px] bg-black/70 text-white py-1 rounded">
                  Inquadra il QR Code della tessera socio
                </div>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                verifyCodeAndLog(scanInput);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                placeholder="Scansiona QR, oppure digita n. tessera, CF o nome..."
                className="flex-1 px-3 py-2 text-xs bg-canvas border border-line rounded-lg focus:outline-none focus:border-accent"
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90 shrink-0"
              >
                Verifica
              </button>
            </form>

            {lastCheck && (
              <div
                className={`p-4 rounded-xl border flex items-start gap-3 ${
                  lastCheck.result === 'consentito'
                    ? 'bg-accent/10 border-accent text-ink'
                    : lastCheck.result === 'scaduto'
                      ? 'bg-warn/10 border-warn text-ink'
                      : 'bg-danger/10 border-danger text-ink'
                }`}
              >
                {lastCheck.result === 'consentito' ? (
                  <ShieldCheck className="w-6 h-6 text-accent shrink-0" />
                ) : lastCheck.result === 'scaduto' ? (
                  <AlertTriangle className="w-6 h-6 text-warn shrink-0" />
                ) : (
                  <ShieldAlert className="w-6 h-6 text-danger shrink-0" />
                )}
                <div className="space-y-0.5">
                  <div className="text-sm font-bold">
                    {lastCheck.result === 'consentito'
                      ? 'ACCESSO CONSENTITO — SOCIO IN REGOLA'
                      : lastCheck.result === 'scaduto'
                        ? 'ATTENZIONE — TESSERA SCADUTA / NON ATTIVA'
                        : 'ACCESSO NEGATO — SOCIO NON TROVATO'}
                  </div>
                  <div className="text-xs font-semibold">{lastCheck.memberName}</div>
                  <div className="text-xs text-ink-muted">{lastCheck.detail}</div>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-6 bg-surface border border-line rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-ink">
                Registro Ingressi Recenti ({sortedAccessLogs.length})
              </h3>
              <span className="text-xs text-accent font-semibold tabular-nums">
                {sortedAccessLogs.filter((l) => l.result === 'consentito').length} consentiti
              </span>
            </div>
            <div className="divide-y divide-line max-h-96 overflow-y-auto">
              {sortedAccessLogs.length === 0 ? (
                <div className="py-8 text-center text-xs text-ink-muted">
                  Nessuna verifica registrata. Scansiona o cerca un socio per iniziare il controllo accessi.
                </div>
              ) : (
                sortedAccessLogs.slice(0, 40).map((log) => (
                  <div key={log.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-ink truncate">
                        {log.memberName}
                        {log.memberNumber > 0 ? ` (#${log.memberNumber})` : ''}
                      </div>
                      <div className="text-[11px] text-ink-muted truncate">
                        {log.eventTitle} · {log.checkedDate}
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-semibold shrink-0 ${
                        log.result === 'consentito'
                          ? 'text-accent'
                          : log.result === 'scaduto'
                            ? 'text-warn'
                            : 'text-danger'
                      }`}
                    >
                      {log.result === 'consentito' ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5" />
                      )}
                      {log.result}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ISCRIZIONI EVENTI ONLINE, GESTIONE INCASSO EVENTO & PROMEMORIA MAIL */}
      {subTab === 'eventi' && (
        <div className="space-y-4">
          {events.length === 0 ? (
            <div className="bg-surface border border-line rounded-xl p-8 text-center text-xs text-ink-muted">
              Crea prima un evento nella sezione “Spazi, Calendario & Turni” per attivare le iscrizioni online e la gestione incassi.
            </div>
          ) : (
            activeEventForReg && (
              <>
                <div className="bg-surface border border-line rounded-xl p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  <div className="lg:col-span-8 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="space-y-1 block">
                        <span className="text-xs font-medium text-ink-muted">Seleziona Evento</span>
                        <select
                          value={activeEventForReg.id}
                          onChange={(e) => setManageEventId(e.target.value)}
                          className="w-full px-3 py-2 text-xs bg-canvas border border-line rounded-lg font-medium"
                        >
                          {events.map((ev) => (
                            <option key={ev.id} value={ev.id}>
                              {ev.date} · {ev.title}
                            </option>
                          ))}
                        </select>
                      </label>

                      <div className="flex items-end gap-2">
                        <label className="space-y-1 flex-1">
                          <span className="text-xs font-medium text-ink-muted">Quota ingresso / contributo (€)</span>
                          <input
                            type="number"
                            step="1"
                            min="0"
                            defaultValue={activeEventForReg.registrationFee ?? 0}
                            key={activeEventForReg.id}
                            onBlur={(e) =>
                              handleToggleEventReg(
                                activeEventForReg,
                                activeEventForReg.registrationEnabled ?? true,
                                Number(e.target.value) || 0
                              )
                            }
                            className="w-full px-3 py-2 text-xs font-mono bg-canvas border border-line rounded-lg"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            handleToggleEventReg(
                              activeEventForReg,
                              !(activeEventForReg.registrationEnabled ?? false),
                              activeEventForReg.registrationFee ?? 0
                            )
                          }
                          className={`px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap ${
                            activeEventForReg.registrationEnabled
                              ? 'bg-accent text-white'
                              : 'bg-brand text-brand-ink'
                          }`}
                        >
                          {activeEventForReg.registrationEnabled
                            ? 'Iscrizioni Online ATTIVE'
                            : 'Attiva Iscrizioni Online'}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="p-3 rounded-lg bg-canvas border border-line">
                        <div className="text-[11px] text-ink-muted">Iscritti evento</div>
                        <div className="text-lg font-bold font-mono tabular-nums text-ink">
                          {regsForActiveEvent.length}
                        </div>
                      </div>
                      <div className="p-3 rounded-lg bg-canvas border border-line">
                        <div className="text-[11px] text-ink-muted">Incasso confermato</div>
                        <div className="text-lg font-bold font-mono tabular-nums text-accent">
                          {formatEuro(eventCollectedTotal)}
                        </div>
                      </div>
                      <div className="p-3 rounded-lg bg-canvas border border-line">
                        <div className="text-[11px] text-ink-muted">Da versare in Prima Nota</div>
                        <div className="text-lg font-bold font-mono tabular-nums text-brand">
                          {formatEuro(eventPendingSyncTotal)}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenEventRegPortal(activeEventForReg.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90"
                      >
                        <Ticket className="w-3.5 h-3.5" />
                        Apri pagina iscrizione evento
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(eventPublicUrl);
                            onNotify('Link iscrizione evento copiato.');
                          } catch {
                            onNotify(eventPublicUrl);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink border border-line rounded-lg bg-canvas"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Copia link
                      </button>
                      <a
                        href={eventReminderMailto}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-accent border border-line rounded-lg bg-canvas hover:border-accent"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        Promemoria via mail ({regsForActiveEvent.filter((r) => r.attendeeEmail).length})
                      </a>
                      {eventPendingSyncTotal > 0 && (
                        <button
                          type="button"
                          onClick={handleSyncEventIncomeToCash}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-accent rounded-lg hover:opacity-90"
                        >
                          <Wallet className="w-3.5 h-3.5" />
                          Registra incasso in Prima Nota ({formatEuro(eventPendingSyncTotal)})
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="lg:col-span-4 flex flex-col items-center justify-center p-4 bg-canvas border border-line rounded-xl space-y-2">
                    <div className="p-2.5 bg-white rounded-lg border border-line">
                      <QRCodeSVG value={eventPublicUrl} size={116} />
                    </div>
                    <div className="text-[11px] font-medium text-ink text-center flex items-center gap-1">
                      <QrCode className="w-3.5 h-3.5 text-accent" />
                      QR Iscrizione Evento Online
                    </div>
                  </div>
                </div>

                {/* Quick manual attendee add + Participants Table */}
                <form
                  onSubmit={handleAddManualReg}
                  className="bg-surface border border-line rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-2.5"
                >
                  <input
                    type="text"
                    required
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    placeholder="Aggiungi partecipante (Nome e Cognome)"
                    className="px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
                  />
                  <input
                    type="email"
                    value={manualEmail}
                    onChange={(e) => setManualEmail(e.target.value)}
                    placeholder="Email (per promemoria)"
                    className="px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
                  />
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={manualFee}
                    onChange={(e) => setManualFee(e.target.value)}
                    placeholder="Quota €"
                    className="px-3 py-2 text-xs font-mono bg-canvas border border-line rounded-lg"
                  />
                  <button
                    type="submit"
                    className="px-3 py-2 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90"
                  >
                    + Registra iscritto
                  </button>
                </form>

                <div className="bg-surface border border-line rounded-xl overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-line bg-canvas text-ink-muted">
                        <th className="py-2.5 px-3 font-medium">Partecipante</th>
                        <th className="py-2.5 px-3 font-medium">Contatto</th>
                        <th className="py-2.5 px-3 font-medium text-right">Quota</th>
                        <th className="py-2.5 px-3 font-medium">Incasso</th>
                        <th className="py-2.5 px-3 font-medium">Check-in</th>
                        <th className="py-2.5 px-3 font-medium text-right">Azioni</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {regsForActiveEvent.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-ink-muted">
                            Nessun iscritto ancora per questo evento. Condividi il link o QR qui sopra.
                          </td>
                        </tr>
                      ) : (
                        regsForActiveEvent.map((reg) => (
                          <tr key={reg.id} className="hover:bg-canvas/50">
                            <td className="py-2.5 px-3 font-medium text-ink">{reg.attendeeName}</td>
                            <td className="py-2.5 px-3 text-ink-muted">
                              {reg.attendeeEmail || reg.attendeePhone || '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                              {formatEuro(reg.feeAmount)}
                            </td>
                            <td className="py-2.5 px-3">
                              <select
                                value={reg.paymentStatus}
                                onChange={(e) =>
                                  handleUpdateReg(reg, {
                                    paymentStatus: e.target.value as ApsEventRegistration['paymentStatus'],
                                  })
                                }
                                className="px-2 py-1 text-[11px] bg-canvas border border-line rounded"
                              >
                                <option value="gratuito">Gratuito</option>
                                <option value="da_pagare">Da pagare</option>
                                <option value="pagato">Pagato</option>
                              </select>
                              {reg.syncedToCash && (
                                <span className="ml-1.5 text-[10px] text-accent">In Cassa</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3">
                              <button
                                type="button"
                                onClick={() => handleUpdateReg(reg, { checkedIn: !reg.checkedIn })}
                                className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border ${
                                  reg.checkedIn
                                    ? 'bg-accent/12 border-accent text-accent font-semibold'
                                    : 'border-line text-ink-muted'
                                }`}
                              >
                                <UserCheck className="w-3 h-3" />
                                {reg.checkedIn ? 'Presente' : 'Segna ingresso'}
                              </button>
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <button
                                type="button"
                                onClick={async () => {
                                  await deleteDoc(doc(db, 'apsEventRegistrations', reg.id));
                                  onNotify('Iscrizione rimossa.');
                                }}
                                className="p-1 text-ink-muted hover:text-danger"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )
          )}
        </div>
      )}

      {/* TAB 3: IMPORTAZIONE CSV ANAGRAFICHE SOCI */}
      {subTab === 'csv' && (
        <div className="bg-surface border border-line rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-ink">
                Importazione massiva soci da file CSV
              </h3>
              <p className="text-xs text-ink-muted">
                Colonne supportate (separatore ; o ,):{' '}
                <code className="font-mono text-ink">
                  nome;codice_fiscale;data_nascita;luogo_nascita;indirizzo;email;telefono;categoria;quota;scadenza
                </code>
              </p>
            </div>
            <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-accent border border-line rounded-lg bg-canvas hover:border-accent cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Carica file .CSV
              <input type="file" accept=".csv,text/csv" onChange={handleCsvFileUpload} className="hidden" />
            </label>
          </div>

          <textarea
            rows={5}
            value={csvRaw}
            onChange={(e) => {
              setCsvRaw(e.target.value);
              setCsvPreview(parseMembersCsv(e.target.value, cfg.defaultAnnualFee || 10));
            }}
            placeholder={`nome;codice_fiscale;email;telefono;categoria;quota;scadenza\nMario Rossi;RSSMRA85A01H501Z;mario@esempio.it;3331234567;ordinario;10;2026-12-31\nLaura Bianchi;BNCLRA90C52H501K;laura@esempio.it;3397654321;volontario;10;2026-12-31`}
            className="w-full px-3 py-2 text-xs font-mono bg-canvas border border-line rounded-lg focus:outline-none focus:border-accent"
          />

          {csvPreview.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-accent">
                  Anteprima pronta: {csvPreview.length} anagrafiche riconosciute (max 100 per lotto)
                </span>
                <button
                  type="button"
                  disabled={importingCsv}
                  onClick={handleBulkImportCsv}
                  className="px-4 py-2 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90 disabled:opacity-60"
                >
                  {importingCsv
                    ? 'Importazione in corso...'
                    : `Importa ${Math.min(100, csvPreview.length)} soci nel Libro Soci RUNTS`}
                </button>
              </div>
              <div className="border border-line rounded-lg overflow-x-auto max-h-56 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-canvas text-ink-muted border-b border-line">
                    <tr>
                      <th className="py-1.5 px-2.5">Nome</th>
                      <th className="py-1.5 px-2.5">CF</th>
                      <th className="py-1.5 px-2.5">Email / Tel</th>
                      <th className="py-1.5 px-2.5">Categoria</th>
                      <th className="py-1.5 px-2.5">Scadenza</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {csvPreview.slice(0, 20).map((row, idx) => (
                      <tr key={idx}>
                        <td className="py-1.5 px-2.5 font-medium">{row.fullName}</td>
                        <td className="py-1.5 px-2.5 font-mono">{row.fiscalCode || '—'}</td>
                        <td className="py-1.5 px-2.5 text-ink-muted">
                          {row.email || row.phone || '—'}
                        </td>
                        <td className="py-1.5 px-2.5">{row.category}</td>
                        <td className="py-1.5 px-2.5 font-mono">{row.cardExpiry}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
