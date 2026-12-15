import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Landmark,
  MapPin,
  ShieldCheck,
  Ticket,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { ApsEventRegistration, ApsMember, CasaleEvent, WorkspaceSettings } from '../types';
import { DEFAULT_APS_CONFIG, formatEuro, getSpaceName, makeSafeId, WORKSPACE_ID } from '../types';

interface Props {
  user: User | null;
  event: CasaleEvent | null;
  settings: WorkspaceSettings;
  myMember: ApsMember | null;
  existingRegistration: ApsEventRegistration | null;
  onSignIn: () => Promise<void>;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export function PublicEventRegView({
  user,
  event,
  settings,
  myMember,
  existingRegistration,
  onSignIn,
  onClose,
  onNotify,
}: Props) {
  const cfg = settings.apsConfig || DEFAULT_APS_CONFIG;
  const [name, setName] = useState(myMember?.fullName || user?.displayName || '');
  const [email, setEmail] = useState(myMember?.email || user?.email || '');
  const [phone, setPhone] = useState(myMember?.phone || '');
  const [method, setMethod] = useState<ApsEventRegistration['paymentMethod']>('carta_online');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [createdRegId, setCreatedRegId] = useState<string | null>(null);

  const fee = event?.registrationFee ?? 0;

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !event || name.trim().length < 2) return;
    setSubmitting(true);
    const id = makeSafeId('ereg');
    try {
      await setDoc(doc(db, 'apsEventRegistrations', id), {
        eventId: event.id,
        eventTitle: event.title.slice(0, 140),
        eventDate: event.date,
        attendeeName: name.trim().slice(0, 100),
        attendeeEmail: email.trim().slice(0, 120),
        attendeePhone: phone.trim().slice(0, 30),
        memberId: myMember?.id || '',
        ownerUid: user.uid,
        feeAmount: fee,
        paymentStatus: fee > 0 ? 'da_pagare' : 'gratuito',
        paymentMethod: fee > 0 ? method : 'nessuno',
        checkedIn: false,
        syncedToCash: false,
        notes: notes.trim().slice(0, 300),
        workspaceId: WORKSPACE_ID,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setCreatedRegId(id);
      onNotify(`Iscrizione confermata per "${event.title}".`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `apsEventRegistrations/${id}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <header className="sticky top-0 z-20 bg-surface/95 border-b border-line px-4 sm:px-8 h-14 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-brand text-brand-ink flex items-center justify-center shrink-0">
            <Landmark className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-sm font-bold text-ink truncate">
              {cfg.legalName || settings.appName}
            </div>
            <div className="text-[11px] text-ink-muted truncate">Iscrizione Evento Online</div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink-muted hover:text-ink border border-line rounded-lg bg-canvas"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Torna al gestionale
        </button>
      </header>

      <main className="flex-1 w-full max-w-xl mx-auto px-4 py-8 space-y-6">
        {!event ? (
          <div className="bg-surface border border-line rounded-2xl p-8 text-center space-y-3">
            <Ticket className="w-8 h-8 text-accent mx-auto" />
            <h2 className="text-lg font-semibold text-ink">Evento non trovato o accesso richiesto</h2>
            <p className="text-xs text-ink-muted">
              Accedi con Google per visualizzare i dettagli dell’evento e confermare la tua partecipazione.
            </p>
            {!user && (
              <button
                type="button"
                onClick={onSignIn}
                className="px-4 py-2.5 text-xs font-semibold text-brand-ink bg-brand rounded-lg"
              >
                Accedi con Google
              </button>
            )}
          </div>
        ) : (
          <>
            <section className="rounded-2xl bg-hero text-white p-6 space-y-3">
              <div className="inline-flex items-center gap-1.5 text-xs text-white/80">
                <Ticket className="w-3.5 h-3.5" />
                Iscrizione Online · {cfg.legalName}
              </div>
              <h1 className="text-2xl font-semibold tracking-tight">{event.title}</h1>
              <div className="flex flex-wrap gap-4 text-xs text-white/90 pt-1">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" /> {event.date}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" /> {event.startTime} – {event.endTime}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5" /> {getSpaceName(event.spaceId)}
                </span>
              </div>
              <div className="pt-2 text-sm font-semibold">
                Contributo ingresso: {fee > 0 ? formatEuro(fee) : 'Ingresso gratuito'}
              </div>
            </section>

            {!user ? (
              <div className="bg-surface border border-line rounded-2xl p-6 space-y-4">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="w-5 h-5 text-accent shrink-0 mt-0.5" />
                  <p className="text-xs text-ink-muted leading-relaxed">
                    Accedi con Google per prenotare il tuo posto e ricevere il pass QR d’ingresso.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="w-full py-3 text-sm font-semibold text-brand-ink bg-brand rounded-xl"
                >
                  Accedi con Google e iscriviti
                </button>
              </div>
            ) : existingRegistration || createdRegId ? (
              <div className="bg-surface border border-line rounded-2xl p-6 space-y-4 text-center">
                <CheckCircle2 className="w-8 h-8 text-accent mx-auto" />
                <h2 className="text-lg font-semibold text-ink">Sei iscritto/a all’evento!</h2>
                <p className="text-xs text-ink-muted">
                  Mostra questo codice QR all’ingresso di {getSpaceName(event.spaceId)}.
                </p>
                <div className="inline-block p-3 bg-white rounded-xl border border-line">
                  <QRCodeSVG
                    value={`EVENT:${event.id}|REG:${existingRegistration?.id || createdRegId}`}
                    size={132}
                  />
                </div>
                <div>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 text-xs font-semibold text-brand-ink bg-brand rounded-lg"
                  >
                    Torna al gestionale
                  </button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleRegister}
                className="bg-surface border border-line rounded-2xl p-6 space-y-4"
              >
                <h2 className="text-base font-semibold text-ink">Conferma la tua partecipazione</h2>
                <label className="space-y-1 block">
                  <span className="text-xs font-medium text-ink">Nome e Cognome *</span>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-canvas border border-line rounded-lg"
                  />
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1 block">
                    <span className="text-xs font-medium text-ink">Email (per promemoria)</span>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-canvas border border-line rounded-lg"
                    />
                  </label>
                  <label className="space-y-1 block">
                    <span className="text-xs font-medium text-ink">Telefono</span>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-canvas border border-line rounded-lg"
                    />
                  </label>
                </div>
                {fee > 0 && (
                  <label className="space-y-1 block">
                    <span className="text-xs font-medium text-ink">Modalità contributo ({formatEuro(fee)})</span>
                    <select
                      value={method}
                      onChange={(e) => setMethod(e.target.value as ApsEventRegistration['paymentMethod'])}
                      className="w-full px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
                    >
                      <option value="carta_online">Pagamento online</option>
                      <option value="satispay">Satispay</option>
                      <option value="bonifico">Bonifico</option>
                      <option value="contanti">Al banco all’ingresso</option>
                    </select>
                  </label>
                )}
                <label className="space-y-1 block">
                  <span className="text-xs font-medium text-ink">Note (allergie, esigenze)</span>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-canvas border border-line rounded-lg"
                  />
                </label>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 text-sm font-semibold text-brand-ink bg-brand rounded-xl hover:opacity-90"
                >
                  {submitting ? 'Registrazione...' : 'Conferma Iscrizione Evento'}
                </button>
              </form>
            )}
          </>
        )}
      </main>
    </div>
  );
}
