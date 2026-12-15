import React, { useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  CheckCircle2,
  Cloud,
  CloudUpload,
  Download,
  LogIn,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserRound,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { CloudSnapshot } from '../types';
import { makeSafeId, WORKSPACE_ID } from '../types';

interface Props {
  open: boolean;
  isGuest: boolean;
  userUid: string;
  userName: string;
  guestName: string;
  appName: string;
  cloudSnapshots: CloudSnapshot[];
  buildSnapshotPayload: () => { json: string; summary: string; itemCount: number };
  onUpdateGuestName: (name: string) => void;
  onUpgradeToGoogleCloud: () => Promise<void>;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const CloudSaveModal: React.FC<Props> = ({
  open,
  isGuest,
  userUid,
  userName,
  guestName,
  appName,
  cloudSnapshots,
  buildSnapshotPayload,
  onUpdateGuestName,
  onUpgradeToGoogleCloud,
  onClose,
  onNotify,
}) => {
  const [label, setLabel] = useState(
    `Salvataggio ${new Date().toLocaleDateString('it-IT')} ${new Date().toLocaleTimeString('it-IT', {
      hour: '2-digit',
      minute: '2-digit',
    })}`
  );
  const [saving, setSaving] = useState(false);
  const [upgrading, setUpgrading] = useState(false);
  const [draftGuestName, setDraftGuestName] = useState(guestName);
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;

  if (!open) return null;

  const sortedSnapshots = [...cloudSnapshots].sort((a, b) => {
    const tA = a.createdAt?.toMillis?.() ?? 0;
    const tB = b.createdAt?.toMillis?.() ?? 0;
    return tB - tA;
  });

  const handleSaveCloudSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGuest) return;
    setSaving(true);
    try {
      const { json, summary, itemCount } = buildSnapshotPayload();
      const safeJson = json.length > 195000 ? json.slice(0, 195000) : json;
      const id = makeSafeId('snap');
      await setDoc(doc(db, 'cloudSnapshots', id), {
        label: (label.trim() || `Backup Cloud ${new Date().toLocaleDateString('it-IT')}`).slice(0, 120),
        createdByName: userName.slice(0, 80),
        ownerUid: userUid,
        summary: summary.slice(0, 240),
        itemCount,
        payloadJson: safeJson,
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
      });
      setLabel(
        `Salvataggio ${new Date().toLocaleDateString('it-IT')} ${new Date().toLocaleTimeString('it-IT', {
          hour: '2-digit',
          minute: '2-digit',
        })}`
      );
      onNotify('Snapshot salvato online nel Cloud Firebase.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'cloudSnapshots');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadJson = (jsonText: string, fileLabel: string) => {
    const safeSlug = fileLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'backup';
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeSlug}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('File JSON scaricato sul dispositivo.');
  };

  const handleDeleteSnapshot = async (snapId: string) => {
    try {
      await deleteDoc(doc(db, 'cloudSnapshots', snapId));
      onNotify('Snapshot rimosso dal Cloud.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `cloudSnapshots/${snapId}`);
    }
  };

  const handleUpgrade = async () => {
    setUpgrading(true);
    try {
      await onUpgradeToGoogleCloud();
    } finally {
      setUpgrading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#14191F]/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[90vh] bg-surface border-t sm:border border-line rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle for mobile ergonomics */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1">
          <div className="w-10 h-1 rounded-full bg-line" />
        </div>

        <div className="px-4 sm:px-5 py-3.5 border-b border-line flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-accent/12 text-accent flex items-center justify-center shrink-0">
              <Cloud className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-ink truncate">
                Salvataggio Online (Cloud)
              </h2>
              <p className="text-xs text-ink-muted truncate">{appName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi"
            className="p-2 rounded-lg text-ink-muted hover:text-ink hover:bg-canvas"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 pb-safe">
          {/* Connection Status Bar */}
          <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-canvas border border-line text-xs">
            <div className="flex items-center gap-2 min-w-0">
              {isOnline ? (
                <Wifi className="w-4 h-4 text-accent shrink-0" />
              ) : (
                <WifiOff className="w-4 h-4 text-warn shrink-0" />
              )}
              <span className="font-medium text-ink truncate">
                {isGuest
                  ? 'Modalità Ospite · Anteprima locale'
                  : isOnline
                    ? 'Sincronizzazione Cloud attiva in tempo reale'
                    : 'Offline · Le modifiche si sincronizzeranno al ritorno della rete'}
              </span>
            </div>
            {!isGuest && <CheckCircle2 className="w-4 h-4 text-accent shrink-0" />}
          </div>

          {isGuest ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-brand/6 border border-brand/20 space-y-2">
                <div className="text-sm font-semibold text-brand flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  Attiva il Salvataggio Online nel Cloud
                </div>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Al momento stai esplorando {appName} come <strong>Ospite</strong> con dati dimostrativi sul telefono. Accedi con il tuo account Google per salvare online su Firebase Cloud, sincronizzare tra smartphone e PC e collaborare in tempo reale con il collettivo.
                </p>
                <button
                  type="button"
                  disabled={upgrading}
                  onClick={handleUpgrade}
                  className="w-full mt-2 py-3 px-4 rounded-xl bg-brand text-brand-ink text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-90 transition-opacity"
                >
                  <LogIn className="w-4 h-4" />
                  {upgrading ? 'Accesso in corso...' : 'Accedi con Google e Salva Online'}
                </button>
              </div>

              {/* Guest nickname editor */}
              <div className="p-4 rounded-xl bg-canvas border border-line space-y-2.5">
                <div className="text-xs font-semibold text-ink flex items-center gap-1.5">
                  <UserRound className="w-3.5 h-3.5 text-accent" />
                  Nome mostrato in Modalità Ospite
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={draftGuestName}
                    onChange={(e) => setDraftGuestName(e.target.value)}
                    placeholder="Es. Marco (Ospite)"
                    className="flex-1 min-w-0 px-3 py-2 text-sm bg-surface border border-line rounded-lg text-ink"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateGuestName(draftGuestName);
                      onNotify('Nome ospite aggiornato.');
                    }}
                    className="px-3.5 py-2 text-xs font-semibold bg-accent text-white rounded-lg shrink-0"
                  >
                    Aggiorna
                  </button>
                </div>
              </div>

              {/* Local download fallback */}
              <button
                type="button"
                onClick={() => {
                  const { json } = buildSnapshotPayload();
                  handleDownloadJson(json, `${appName}-ospite`);
                }}
                className="w-full py-2.5 px-4 rounded-xl border border-line bg-surface text-xs font-semibold text-ink hover:border-accent flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4 text-accent" />
                Scarica copia JSON sul telefono
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Create Named Online Cloud Snapshot */}
              <form
                onSubmit={handleSaveCloudSnapshot}
                className="p-4 rounded-xl bg-canvas border border-line space-y-3"
              >
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-ink flex items-center gap-1.5">
                    <CloudUpload className="w-4 h-4 text-brand" />
                    Crea punto di salvataggio online nel Cloud
                  </div>
                  <p className="text-xs text-ink-muted">
                    Ogni modifica è già sincronizzata in automatico. Qui puoi creare uno snapshot datato nel Cloud (es. prima o dopo l’assemblea) recuperabile da qualsiasi dispositivo.
                  </p>
                </div>

                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  maxLength={120}
                  placeholder="Nome salvataggio (es. Fine Assemblea Mercoledì)"
                  className="w-full px-3 py-2.5 text-sm bg-surface border border-line rounded-lg text-ink"
                />

                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="submit"
                    disabled={saving}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-brand text-brand-ink text-xs font-semibold flex items-center justify-center gap-2 hover:opacity-90 transition-opacity"
                  >
                    {saving ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <CloudUpload className="w-4 h-4" />
                    )}
                    {saving ? 'Salvataggio online...' : 'Salva Snapshot Online ora'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const { json } = buildSnapshotPayload();
                      handleDownloadJson(json, label);
                    }}
                    className="py-2.5 px-3.5 rounded-xl border border-line bg-surface text-xs font-semibold text-ink hover:border-accent flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-4 h-4 text-accent" />
                    Scarica JSON
                  </button>
                </div>
              </form>

              {/* Saved Cloud Snapshots List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-ink">
                    Salvataggi Online nel Cloud ({sortedSnapshots.length})
                  </h3>
                </div>

                {sortedSnapshots.length === 0 ? (
                  <div className="p-4 rounded-xl border border-dashed border-line text-center text-xs text-ink-muted">
                    Nessuno snapshot manuale ancora salvato. Premi &ldquo;Salva Snapshot Online ora&rdquo; per archiviare la prima fotografia nel Cloud.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {sortedSnapshots.map((snap) => {
                      const dateText = snap.createdAt?.toDate
                        ? snap.createdAt.toDate().toLocaleString('it-IT', {
                            day: '2-digit',
                            month: '2-digit',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'Appena salvato';
                      return (
                        <div
                          key={snap.id}
                          className="p-3 rounded-xl bg-surface border border-line flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="text-xs font-semibold text-ink truncate">
                              {snap.label}
                            </div>
                            <div className="text-[11px] text-ink-muted">
                              {dateText} · {snap.createdByName} · {snap.itemCount} elementi
                            </div>
                            {snap.summary && (
                              <div className="text-[11px] text-accent truncate">{snap.summary}</div>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleDownloadJson(snap.payloadJson, snap.label)}
                              title="Scarica JSON"
                              aria-label="Scarica JSON"
                              className="p-2 rounded-lg text-accent hover:bg-accent/10"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSnapshot(snap.id)}
                              title="Elimina snapshot"
                              aria-label="Elimina snapshot"
                              className="p-2 rounded-lg text-ink-muted hover:text-danger hover:bg-danger/10"
                            >
                              <Trash2 className="w-4 h-4" />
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
        </div>
      </div>
    </div>
  );
};
