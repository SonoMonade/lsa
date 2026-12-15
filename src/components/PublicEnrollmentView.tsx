import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  CreditCard,
  ExternalLink,
  Landmark,
  ShieldCheck,
  Smartphone,
  UserPlus,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { ApsMember, ApsPayment, WorkspaceSettings } from '../types';
import {
  DEFAULT_APS_CONFIG,
  formatEuro,
  makeSafeId,
  WORKSPACE_ID,
} from '../types';
import { paymentMethodLabel } from '../utils/apsDocuments';

interface Props {
  user: User | null;
  isAdmin: boolean;
  settings: WorkspaceSettings;
  existingMember: ApsMember | null;
  onSignIn: () => Promise<void>;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export function PublicEnrollmentView({
  user,
  isAdmin,
  settings,
  existingMember,
  onSignIn,
  onClose,
  onNotify,
}: Props) {
  const cfg = settings.apsConfig || DEFAULT_APS_CONFIG;
  const today = new Date().toISOString().slice(0, 10);
  const currentYear = new Date().getFullYear();

  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');
  const [forceNewForm, setForceNewForm] = useState(false);

  const [fullName, setFullName] = useState(user?.displayName || '');
  const [fiscalCode, setFiscalCode] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [birthPlace, setBirthPlace] = useState('');
  const [address, setAddress] = useState('');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState('');
  const [category, setCategory] = useState<ApsMember['category']>('ordinario');
  const [method, setMethod] = useState<ApsPayment['method']>(
    cfg.onlinePaymentUrl ? 'carta_online' : 'bonifico'
  );
  const [externalRef, setExternalRef] = useState('');
  const [notes, setNotes] = useState('');
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedCard, setSubmittedCard] = useState<{
    memberId: string;
    fullName: string;
    receiptRef: string;
    amount: number;
  } | null>(null);

  const handleGoogleStart = async () => {
    setAuthError('');
    setSigningIn(true);
    try {
      await onSignIn();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Accesso Google non riuscito.');
    } finally {
      setSigningIn(false);
    }
  };

  const copyIban = async () => {
    if (!cfg.iban) return;
    try {
      await navigator.clipboard.writeText(cfg.iban);
      onNotify('IBAN copiato negli appunti.');
    } catch {
      onNotify('Seleziona e copia l’IBAN manualmente.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const cleanName = fullName.trim();
    if (cleanName.length < 2) {
      onNotify('Inserisci nome e cognome completi.');
      return;
    }
    if (!privacyAccepted) {
      onNotify('Accetta lo Statuto APS e l’informativa privacy GDPR per inviare la domanda.');
      return;
    }

    setSubmitting(true);
    const memberId = makeSafeId('socio');
    const fee = Math.max(0, Number(cfg.defaultAnnualFee) || 0);
    const cleanCf = fiscalCode.trim().toUpperCase().slice(0, 20);
    const cleanEmail = (email.trim() || user.email || '').slice(0, 120);

    try {
      await setDoc(doc(db, 'apsMembers', memberId), {
        memberNumber: 0,
        fullName: cleanName.slice(0, 100),
        fiscalCode: cleanCf,
        birthDate: birthDate.trim().slice(0, 20),
        birthPlace: birthPlace.trim().slice(0, 80),
        address: address.trim().slice(0, 160),
        email: cleanEmail,
        phone: phone.trim().slice(0, 30),
        category,
        status: 'in_attesa',
        applicationDate: today,
        admissionDate: '',
        cardExpiry: '',
        annualFee: fee,
        privacyAccepted: true,
        renewals: [],
        lastReminderSentAt: '',
        notes: notes.trim().slice(0, 300),
        ownerUid: user.uid,
        workspaceId: WORKSPACE_ID,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      let receiptRef = '';
      if (fee > 0) {
        const paymentId = makeSafeId('pay');
        const suffix = Math.floor(1000 + Math.random() * 9000);
        receiptRef = `REQ-${currentYear}-${suffix}`;
        await setDoc(doc(db, 'apsPayments', paymentId), {
          receiptNumber: receiptRef,
          memberId,
          memberOwnerUid: user.uid,
          memberName: cleanName.slice(0, 100),
          memberFiscalCode: cleanCf,
          amount: fee,
          method,
          paymentDate: today,
          year: currentYear,
          causal: `Domanda iscrizione e quota associativa APS ${currentYear}`,
          status: 'in_attesa',
          externalRef: externalRef.trim().slice(0, 100),
          etsSection: 'A_interesse_generale',
          workspaceId: WORKSPACE_ID,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      setSubmittedCard({
        memberId,
        fullName: cleanName,
        receiptRef,
        amount: fee,
      });
      onNotify('Domanda di iscrizione inviata al Libro Soci RUNTS.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `apsMembers/${memberId}`);
      onNotify('Errore durante l’invio della domanda. Riprova.');
    } finally {
      setSubmitting(false);
    }
  };

  const showExisting = Boolean(user && existingMember && !forceNewForm && !submittedCard);

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 bg-surface/95 backdrop-blur-xs border-b border-line px-4 sm:px-8 h-14 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-brand text-brand-ink flex items-center justify-center shrink-0">
            <Landmark className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-sm font-bold text-ink truncate">
              {cfg.legalName || settings.appName}
            </div>
            <div className="text-[11px] text-ink-muted truncate">
              Iscrizioni Online APS h24 · Registro Soci RUNTS
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink-muted hover:text-ink border border-line rounded-lg bg-canvas shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Torna al gestionale
        </button>
      </header>

      <main className="flex-1 w-full max-w-2xl mx-auto px-4 py-6 sm:py-10 space-y-6">
        {/* Hero Banner (No photos — pictograms only) */}
        <section className="rounded-2xl bg-hero text-white p-6 sm:p-8 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs text-white/80 font-medium">
                <Smartphone className="w-3.5 h-3.5" />
                Modulo digitale h24 · D.Lgs. 117/2017 (ETS / APS)
              </div>
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">
                Diventa socio di {settings.appName}
              </h1>
              <p className="text-xs sm:text-sm text-white/85 leading-relaxed">
                Compila la domanda dal tuo smartphone in 2 minuti: i dati entrano subito nel gestionale del direttivo per l’approvazione nel Libro Soci RUNTS e il rilascio della tessera digitale QR.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
            <div className="p-3 rounded-xl bg-white/10 border border-white/15">
              <div className="text-[11px] text-white/75">Quota associativa {currentYear}</div>
              <div className="text-lg font-semibold tabular-nums mt-0.5">
                {formatEuro(cfg.defaultAnnualFee)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-white/10 border border-white/15">
              <div className="text-[11px] text-white/75">Codice Fiscale Ente</div>
              <div className="text-xs font-mono font-medium mt-1 truncate">
                {cfg.fiscalCode || 'In aggiornamento'}
              </div>
            </div>
            <div className="col-span-2 sm:col-span-1 p-3 rounded-xl bg-white/10 border border-white/15">
              <div className="text-[11px] text-white/75">Tessera & Ricevuta</div>
              <div className="text-xs font-medium mt-1">QR digitale + Ricevuta ETS</div>
            </div>
          </div>
        </section>

        {/* Step 1: Google Identity Gate for Verified Firestore Write */}
        {!user && (
          <section className="bg-surface border border-line rounded-2xl p-6 sm:p-8 space-y-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-accent/12 text-accent flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-semibold text-ink">
                  Passo 1 di 2 · Verifica la tua identità
                </h2>
                <p className="text-sm text-ink-muted leading-relaxed">
                  Per proteggere i tuoi dati personali (GDPR) e associarti in automatico la tessera digitale QR e le ricevute fiscali, accedi prima con il tuo account Google.
                </p>
              </div>
            </div>

            {authError && (
              <div className="p-3 text-xs text-danger bg-danger/10 border border-danger/30 rounded-lg">
                {authError}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleStart}
              disabled={signingIn}
              className="w-full py-3 px-4 text-sm font-semibold text-brand-ink bg-brand hover:opacity-90 disabled:opacity-60 rounded-xl transition-opacity flex items-center justify-center gap-2"
            >
              <UserPlus className="w-4 h-4" />
              {signingIn ? 'Connessione in corso...' : 'Accedi con Google e compila il modulo'}
            </button>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-line text-xs text-ink-muted">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-accent shrink-0" />
                <span>Dati anagrafici protetti</span>
              </div>
              <div className="flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-accent shrink-0" />
                <span>Quota online o bonifico</span>
              </div>
              <div className="flex items-center gap-2">
                <BadgeCheck className="w-4 h-4 text-accent shrink-0" />
                <span>Tessera QR immediata</span>
              </div>
            </div>
          </section>
        )}

        {/* Existing Member View */}
        {showExisting && existingMember && (
          <section className="bg-surface border border-line rounded-2xl p-6 sm:p-8 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent">
                  <CheckCircle2 className="w-4 h-4" />
                  {existingMember.status === 'attivo'
                    ? `Socio Attivo · Libro Soci #${existingMember.memberNumber}`
                    : existingMember.status === 'in_attesa'
                      ? 'Domanda ricevuta · In attesa di delibera del Direttivo'
                      : `Stato iscrizione: ${existingMember.status}`}
                </div>
                <h2 className="text-xl font-semibold text-ink">{existingMember.fullName}</h2>
                <p className="text-xs text-ink-muted">
                  Domanda del {existingMember.applicationDate}
                  {existingMember.cardExpiry ? ` · Validità tessera fino al ${existingMember.cardExpiry}` : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-xl bg-canvas border border-line">
              <div className="p-3 bg-white rounded-xl border border-line shrink-0">
                <QRCodeSVG
                  value={`APS:${cfg.legalName || settings.appName}|SOCIO:${existingMember.memberNumber || 'PENDING'}|ID:${existingMember.id}`}
                  size={120}
                />
              </div>
              <div className="space-y-2 text-xs text-ink-muted flex-1">
                <div className="font-semibold text-ink text-sm">
                  La tua Tessera Digitale APS
                </div>
                <p>
                  Mostra questo codice QR al banco bar, alle assemblee o agli eventi del Casale per la verifica immediata del tesseramento.
                </p>
                {cfg.onlinePaymentUrl && (
                  <a
                    href={cfg.onlinePaymentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline pt-1"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Apri pagina pagamento quota online
                  </a>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-line">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90"
              >
                Vai al portale soci & ricevute
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setForceNewForm(true)}
                  className="px-3 py-2 text-xs font-medium text-accent hover:underline"
                >
                  Modalità Admin: compila nuova domanda di prova
                </button>
              )}
            </div>
          </section>
        )}

        {/* Confirmation Screen after Submitting */}
        {user && submittedCard && (
          <section className="bg-surface border border-line rounded-2xl p-6 sm:p-8 space-y-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-accent/12 text-accent flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 className="text-xl font-semibold text-ink">
                  Domanda di iscrizione inviata!
                </h2>
                <p className="text-sm text-ink-muted">
                  Grazie <strong>{submittedCard.fullName}</strong>: la tua richiesta è stata registrata nel Libro Soci di {cfg.legalName || settings.appName} ed è ora in attesa di approvazione del direttivo.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-xl bg-canvas border border-line">
              <div className="p-3 bg-white rounded-xl border border-line shrink-0">
                <QRCodeSVG
                  value={`APS:${cfg.legalName || settings.appName}|SOCIO:PENDING|ID:${submittedCard.memberId}`}
                  size={120}
                />
              </div>
              <div className="space-y-2 text-xs text-ink-muted flex-1">
                <div className="font-semibold text-ink text-sm">Riepilogo pratica</div>
                <div>
                  Codice pratica: <span className="font-mono text-ink">{submittedCard.memberId}</span>
                </div>
                {submittedCard.receiptRef && (
                  <div>
                    Riferimento quota ({formatEuro(submittedCard.amount)}):{' '}
                    <span className="font-mono text-ink">{submittedCard.receiptRef}</span>
                  </div>
                )}
                <p>
                  Non appena il direttivo approverà l’iscrizione e confermerà la quota, riceverai numero progressivo RUNTS e ricevuta scaricabile.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90"
              >
                Entra nel gestionale
              </button>
              {cfg.onlinePaymentUrl && (
                <a
                  href={cfg.onlinePaymentUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-accent border border-line rounded-lg bg-canvas hover:border-accent"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Completa pagamento online
                </a>
              )}
            </div>
          </section>
        )}

        {/* Step 2: Full Mobile-Friendly RUNTS Self-Enrollment Form */}
        {user && !showExisting && !submittedCard && (
          <form
            onSubmit={handleSubmit}
            className="bg-surface border border-line rounded-2xl p-6 sm:p-8 space-y-6"
          >
            <div className="space-y-1 border-b border-line pb-4">
              <div className="text-xs font-semibold text-accent">
                Passo 2 di 2 · Accesso verificato come {user.email}
              </div>
              <h2 className="text-lg font-semibold text-ink">
                Dati anagrafici per il Libro Soci RUNTS
              </h2>
              <p className="text-xs text-ink-muted">
                Richiesti ai sensi del D.Lgs. 117/2017 (Codice del Terzo Settore) per la tenuta del registro associati.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1 block sm:col-span-2">
                <span className="text-xs font-medium text-ink">Nome e Cognome *</span>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Es. Sara Rossi"
                  className="w-full px-3 py-2 text-sm bg-canvas border border-line rounded-lg focus:outline-none focus:border-accent"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-xs font-medium text-ink">Codice Fiscale</span>
                <input
                  type="text"
                  value={fiscalCode}
                  onChange={(e) => setFiscalCode(e.target.value.toUpperCase())}
                  placeholder="RSSSRA90A41H501Z"
                  maxLength={16}
                  className="w-full px-3 py-2 text-sm font-mono uppercase bg-canvas border border-line rounded-lg focus:outline-none focus:border-accent"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-xs font-medium text-ink">Data di nascita</span>
                <input
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-canvas border border-line rounded-lg focus:outline-none focus:border-accent"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-xs font-medium text-ink">Luogo di nascita</span>
                <input
                  type="text"
                  value={birthPlace}
                  onChange={(e) => setBirthPlace(e.target.value)}
                  placeholder="Es. Roma (RM)"
                  className="w-full px-3 py-2 text-sm bg-canvas border border-line rounded-lg focus:outline-none focus:border-accent"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-xs font-medium text-ink">Categoria socio</span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ApsMember['category'])}
                  className="w-full px-3 py-2 text-sm bg-canvas border border-line rounded-lg focus:outline-none focus:border-accent"
                >
                  <option value="ordinario">Socio Ordinario</option>
                  <option value="volontario">Socio Volontario (Registro Volontari)</option>
                  <option value="sostenitore">Socio Sostenitore</option>
                </select>
              </label>

              <label className="space-y-1 block sm:col-span-2">
                <span className="text-xs font-medium text-ink">Indirizzo di residenza</span>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Via, numero civico, CAP, Città"
                  className="w-full px-3 py-2 text-sm bg-canvas border border-line rounded-lg focus:outline-none focus:border-accent"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-xs font-medium text-ink">Email (per ricevute e convocazioni)</span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nome@esempio.it"
                  className="w-full px-3 py-2 text-sm bg-canvas border border-line rounded-lg focus:outline-none focus:border-accent"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-xs font-medium text-ink">Cellulare (per SMS / promemoria)</span>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+39 333 1234567"
                  className="w-full px-3 py-2 text-sm bg-canvas border border-line rounded-lg focus:outline-none focus:border-accent"
                />
              </label>
            </div>

            {/* Quota & Online Payment Block */}
            <div className="p-4 rounded-xl bg-canvas border border-line space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-accent" />
                  <span className="text-sm font-semibold text-ink">
                    Quota associativa {currentYear}
                  </span>
                </div>
                <span className="text-base font-bold text-brand tabular-nums">
                  {formatEuro(cfg.defaultAnnualFee)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 block">
                  <span className="text-xs font-medium text-ink">Modalità di versamento</span>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value as ApsPayment['method'])}
                    className="w-full px-3 py-2 text-xs bg-surface border border-line rounded-lg focus:outline-none focus:border-accent"
                  >
                    {(['carta_online', 'satispay', 'bonifico', 'pos', 'contanti'] as const).map((m) => (
                      <option key={m} value={m}>
                        {paymentMethodLabel(m)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 block">
                  <span className="text-xs font-medium text-ink">
                    CRO / ID transazione (facoltativo)
                  </span>
                  <input
                    type="text"
                    value={externalRef}
                    onChange={(e) => setExternalRef(e.target.value)}
                    placeholder="Es. Stripe / Satispay / CRO bonifico"
                    className="w-full px-3 py-2 text-xs bg-surface border border-line rounded-lg focus:outline-none focus:border-accent"
                  />
                </label>
              </div>

              {(cfg.onlinePaymentUrl || cfg.iban) && (
                <div className="pt-2 border-t border-line flex flex-wrap items-center justify-between gap-2 text-xs">
                  {cfg.iban && (
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-ink-muted">IBAN:</span>
                      <span className="font-mono text-ink truncate">{cfg.iban}</span>
                      <button
                        type="button"
                        onClick={copyIban}
                        className="p-1 text-accent hover:bg-surface rounded"
                        title="Copia IBAN"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                  {cfg.onlinePaymentUrl && (
                    <a
                      href={cfg.onlinePaymentUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 font-semibold text-brand hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Paga online ora
                    </a>
                  )}
                </div>
              )}
            </div>

            <label className="space-y-1 block">
              <span className="text-xs font-medium text-ink">
                Note o Gruppi di Lavoro di interesse (facoltativo)
              </span>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Es. Interessato/a a Ciclofficina, Orto o Mercato GAS..."
                className="w-full px-3 py-2 text-sm bg-canvas border border-line rounded-lg focus:outline-none focus:border-accent"
              />
            </label>

            {/* GDPR & Statuto Checkbox */}
            <label className="flex items-start gap-3 p-3.5 rounded-xl bg-canvas border border-line cursor-pointer">
              <input
                type="checkbox"
                checked={privacyAccepted}
                onChange={(e) => setPrivacyAccepted(e.target.checked)}
                className="mt-0.5 accent-brand w-4 h-4 shrink-0"
              />
              <span className="text-xs text-ink-muted leading-relaxed">
                Dichiaro di condividere le finalità dello Statuto di{' '}
                <strong className="text-ink">{cfg.legalName || settings.appName}</strong> e autorizzo il trattamento dei dati personali ai sensi del Reg. UE 2016/679 (GDPR) ai soli fini della tenuta del Libro Soci RUNTS, del tesseramento e delle comunicazioni associative. *
              </span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 text-sm font-semibold text-brand-ink bg-brand hover:opacity-90 disabled:opacity-60 rounded-xl transition-opacity flex items-center justify-center gap-2"
            >
              <BadgeCheck className="w-4 h-4" />
              {submitting ? 'Invio domanda in corso...' : 'Invia domanda di iscrizione APS'}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}
