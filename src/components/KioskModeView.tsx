import React, { useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { ArrowLeft, Calculator, Minus, Package, Plus, Wrench } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { EquipmentItem, InventoryItem } from '../types';
import { formatEuro, makeSafeId, WORKSPACE_ID } from '../types';

interface Props {
  appName: string;
  userUid: string;
  userName: string;
  inventory: InventoryItem[];
  equipment: EquipmentItem[];
  onExit: () => void;
  onNotify: (msg: string) => void;
}

type KioskPanel = 'stock' | 'fault' | 'cash';

export const KioskModeView: React.FC<Props> = ({
  appName,
  userUid,
  userName,
  inventory,
  equipment,
  onExit,
  onNotify,
}) => {
  const [panel, setPanel] = useState<KioskPanel>('stock');

  // Fault state
  const [selectedEqId, setSelectedEqId] = useState('');
  const [faultNote, setFaultNote] = useState('');

  // Quick cash closing state
  const [countedCash, setCountedCash] = useState('');
  const [posCash, setPosCash] = useState('0');
  const [floatCash, setFloatCash] = useState('150');

  const netEvening =
    (Number(countedCash) || 0) + (Number(posCash) || 0) - (Number(floatCash) || 0);

  const quickDischarge = async (item: InventoryItem, delta: number) => {
    const prevQty = item.quantity;
    const nextQty = Math.max(0, prevQty + delta);
    if (nextQty === prevQty) return;
    try {
      await updateDoc(doc(db, 'inventoryItems', item.id), {
        quantity: nextQty,
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'auditLogs', makeSafeId('log')), {
        entityType: 'inventory',
        entityId: item.id,
        entityName: item.name.slice(0, 140),
        action: `Chiosco serata (${delta > 0 ? `+${delta}` : delta})`,
        deltaSummary: `${prevQty} → ${nextQty} ${item.dischargeUnit}`,
        prevNumericValue: prevQty,
        hasUndo: true,
        undone: false,
        actorName: userName.slice(0, 80),
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
      });
      onNotify(`${item.name}: ${nextQty} ${item.dischargeUnit}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `inventoryItems/${item.id}`);
    }
  };

  const handleQuickFault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!faultNote.trim()) return;
    const eq = equipment.find((x) => x.id === selectedEqId);
    const taskId = makeSafeId('task');
    try {
      if (eq) {
        await updateDoc(doc(db, 'equipment', eq.id), {
          status: 'manutenzione',
          faultNote: faultNote.trim().slice(0, 300),
          updatedAt: serverTimestamp(),
        });
      }
      await setDoc(doc(db, 'tasks', taskId), {
        title: eq
          ? `Guasto serata (${eq.name}): ${faultNote.trim()}`.slice(0, 160)
          : `Guasto serata Casale: ${faultNote.trim()}`.slice(0, 160),
        circle: 'manutenzione',
        assigneeName: '',
        dueDate: '',
        status: 'da_fare',
        sourceAssemblyId: '',
        sourceEquipmentId: eq?.id || '',
        comments: [],
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setFaultNote('');
      setSelectedEqId('');
      onNotify('Guasto registrato e inviato a Manutenzione Casale.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `tasks/${taskId}`);
    }
  };

  const handleQuickCashClose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!countedCash) return;
    const id = makeSafeId('close');
    try {
      await setDoc(doc(db, 'cashEntries', id), {
        fund: 'taverna',
        entryType: 'chiusura_serata',
        amount: Number(netEvening.toFixed(2)),
        electronicAmount: Math.max(0, Number(posCash) || 0),
        floatAmount: Math.max(0, Number(floatCash) || 0),
        description: 'Chiusura rapida da Modalità Chiosco Serata',
        date: new Date().toISOString().slice(0, 10),
        reimbursedFromId: '',
        createdByName: userName.slice(0, 80),
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setCountedCash('');
      setPosCash('0');
      onNotify(`Chiusura serata salvata: ${formatEuro(netEvening)}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `cashEntries/${id}`);
    }
  };

  return (
    <div className="min-h-screen bg-[#11161C] text-[#F8F9FA] flex flex-col">
      {/* Kiosk Header */}
      <header className="px-6 py-4 border-b border-white/10 flex items-center justify-between gap-4">
        <div className="font-display text-lg font-semibold tracking-tight whitespace-nowrap">
          {appName} · Modalità Chiosco Serata
        </div>
        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#11161C] bg-white rounded-lg hover:bg-[#EEF1F4] whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          Torna al gestionale completo
        </button>
      </header>

      {/* 3 Big Touch Tabs */}
      <div className="px-6 pt-6 max-w-5xl w-full mx-auto grid grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => setPanel('stock')}
          className={`py-4 px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors ${
            panel === 'stock'
              ? 'bg-brand text-white'
              : 'bg-white/8 text-white/80 hover:bg-white/12'
          }`}
        >
          <Package className="w-5 h-5" />
          1. Scarica Prodotti
        </button>
        <button
          type="button"
          onClick={() => setPanel('fault')}
          className={`py-4 px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors ${
            panel === 'fault'
              ? 'bg-[#B91C1C] text-white'
              : 'bg-white/8 text-white/80 hover:bg-white/12'
          }`}
        >
          <Wrench className="w-5 h-5" />
          2. Segnala Guasto
        </button>
        <button
          type="button"
          onClick={() => setPanel('cash')}
          className={`py-4 px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors ${
            panel === 'cash'
              ? 'bg-accent text-white'
              : 'bg-white/8 text-white/80 hover:bg-white/12'
          }`}
        >
          <Calculator className="w-5 h-5" />
          3. Chiudi Cassa
        </button>
      </div>

      {/* Main Kiosk Body */}
      <main className="flex-1 p-6 max-w-5xl w-full mx-auto">
        {panel === 'stock' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {inventory.length === 0 ? (
              <div className="sm:col-span-2 p-8 rounded-xl bg-white/5 border border-white/10 text-sm text-white/70">
                Nessun prodotto in magazzino. Aggiungili dal gestionale principale.
              </div>
            ) : (
              inventory.map((item) => (
                <div
                  key={item.id}
                  className="p-5 rounded-xl bg-white/6 border border-white/10 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="text-base font-semibold text-white truncate">{item.name}</div>
                    <div className="text-xs text-white/65 font-mono tabular-nums mt-1">
                      Rimasti: <span className="text-white font-semibold">{item.quantity}</span>{' '}
                      {item.dischargeUnit} · {item.location}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => quickDischarge(item, -1)}
                      className="w-12 h-12 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white flex items-center justify-center font-bold"
                      aria-label={`Scarica 1 ${item.name}`}
                    >
                      <Minus className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => quickDischarge(item, 1)}
                      className="w-12 h-12 rounded-xl bg-accent hover:opacity-90 text-white flex items-center justify-center font-bold"
                      aria-label={`Carica 1 ${item.name}`}
                    >
                      <Plus className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {panel === 'fault' && (
          <form
            onSubmit={handleQuickFault}
            className="max-w-xl mx-auto p-6 rounded-xl bg-white/6 border border-white/10 space-y-4"
          >
            <h2 className="text-lg font-semibold">Segnalazione Guasto Rapida</h2>
            <p className="text-xs text-white/70">
              Crea subito un avviso per il gruppo Manutenzione Casale.
            </p>
            <select
              value={selectedEqId}
              onChange={(e) => setSelectedEqId(e.target.value)}
              className="w-full px-4 py-3 text-sm rounded-lg bg-[#1C232B] border border-white/15 text-white"
            >
              <option value="">Problema generico del Casale (o scegli attrezzatura)</option>
              {equipment.map((eq) => (
                <option key={eq.id} value={eq.id}>
                  {eq.name} ({eq.location})
                </option>
              ))}
            </select>
            <textarea
              required
              rows={4}
              value={faultNote}
              onChange={(e) => setFaultNote(e.target.value)}
              placeholder="Cosa si è rotto o non funziona?"
              className="w-full px-4 py-3 text-sm rounded-lg bg-[#1C232B] border border-white/15 text-white placeholder-white/40"
            />
            <button
              type="submit"
              className="w-full py-3.5 text-sm font-semibold bg-[#B91C1C] hover:bg-[#991B1B] text-white rounded-xl"
            >
              Invia Segnalazione Guasto
            </button>
          </form>
        )}

        {panel === 'cash' && (
          <form
            onSubmit={handleQuickCashClose}
            className="max-w-xl mx-auto p-6 rounded-xl bg-white/6 border border-white/10 space-y-5"
          >
            <h2 className="text-lg font-semibold">Chiusura Cassa Rapida (Taverna)</h2>
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-white/70 mb-1">Totale contanti in cassetto (€)</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={countedCash}
                  onChange={(e) => setCountedCash(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-4 py-3 text-lg font-mono tabular-nums rounded-lg bg-[#1C232B] border border-white/15 text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-white/70 mb-1">POS / Elettronico (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={posCash}
                    onChange={(e) => setPosCash(e.target.value)}
                    className="w-full px-4 py-3 text-base font-mono tabular-nums rounded-lg bg-[#1C232B] border border-white/15 text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-white/70 mb-1">Fondo cassa iniziale (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={floatCash}
                    onChange={(e) => setFloatCash(e.target.value)}
                    className="w-full px-4 py-3 text-base font-mono tabular-nums rounded-lg bg-[#1C232B] border border-white/15 text-white"
                  />
                </div>
              </div>
            </div>

            <div className="p-4 rounded-lg bg-white/8 flex items-center justify-between">
              <span className="text-sm text-white/80">Incasso netto serata</span>
              <span className="text-2xl font-mono tabular-nums font-bold text-[#7DD3E8]">
                {formatEuro(netEvening)}
              </span>
            </div>

            <button
              type="submit"
              className="w-full py-3.5 text-sm font-semibold bg-brand hover:opacity-90 text-white rounded-xl"
            >
              Salva Chiusura in Prima Nota
            </button>
          </form>
        )}
      </main>
    </div>
  );
};
