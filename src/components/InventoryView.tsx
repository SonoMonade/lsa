import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  AlertTriangle,
  Package,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  ShoppingCart,
  Wrench,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { EquipmentItem, InventoryItem } from '../types';
import { daysUntil, makeSafeId, WORKSPACE_ID } from '../types';

interface Props {
  userUid: string;
  userName: string;
  inventory: InventoryItem[];
  equipment: EquipmentItem[];
  onNotify: (msg: string) => void;
}

type InvTab = 'consumo' | 'spesa' | 'attrezzature';

export const InventoryView: React.FC<Props> = ({
  userUid,
  userName,
  inventory,
  equipment,
  onNotify,
}) => {
  const [tab, setTab] = useState<InvTab>('consumo');
  const [qrLookup, setQrLookup] = useState('');
  const [qrPrintItem, setQrPrintItem] = useState<{ name: string; code: string; location: string } | null>(null);
  const [showAddInv, setShowAddInv] = useState(false);
  const [showAddEq, setShowAddEq] = useState(false);

  // Add consumable state
  const [invName, setInvName] = useState('');
  const [invCat, setInvCat] = useState<InventoryItem['category']>('birra_vino');
  const [invLocation, setInvLocation] = useState('Frigo Bar 1');
  const [invQty, setInvQty] = useState('24');
  const [invDischargeUnit, setInvDischargeUnit] = useState('bottiglie');
  const [invPurchaseUnit, setInvPurchaseUnit] = useState('casse');
  const [invUnitsPerPack, setInvUnitsPerPack] = useState('24');
  const [invMin, setInvMin] = useState('12');
  const [invExpiry, setInvExpiry] = useState('');
  const [invSupplier, setInvSupplier] = useState('');

  // Add equipment state
  const [eqName, setEqName] = useState('');
  const [eqCat, setEqCat] = useState<EquipmentItem['category']>('audio_video');
  const [eqLocation, setEqLocation] = useState('Armadio Tecnico');

  // Equipment checkout / fault inline modal
  const [loanModalEq, setLoanModalEq] = useState<EquipmentItem | null>(null);
  const [borrowerName, setBorrowerName] = useState('');
  const [expectedReturnDate, setExpectedReturnDate] = useState('');
  const [faultModalEq, setFaultModalEq] = useState<EquipmentItem | null>(null);
  const [faultText, setFaultText] = useState('');

  const filteredInventory = useMemo(() => {
    const q = qrLookup.trim().toLowerCase();
    if (!q) return inventory;
    return inventory.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.qrCode.toLowerCase().includes(q) ||
        i.location.toLowerCase().includes(q)
    );
  }, [inventory, qrLookup]);

  const shoppingList = useMemo(
    () => inventory.filter((i) => i.quantity <= i.minThreshold),
    [inventory]
  );

  const expiringSoon = useMemo(
    () =>
      inventory.filter((i) => {
        const d = daysUntil(i.expiryDate);
        return d !== null && d <= 7;
      }),
    [inventory]
  );

  const adjustQuantity = async (item: InventoryItem, delta: number, label: string) => {
    const prevQty = item.quantity;
    const nextQty = Math.max(0, prevQty + delta);
    if (nextQty === prevQty) return;
    try {
      await updateDoc(doc(db, 'inventoryItems', item.id), {
        quantity: nextQty,
        updatedAt: serverTimestamp(),
      });
      const logId = makeSafeId('log');
      await setDoc(doc(db, 'auditLogs', logId), {
        entityType: 'inventory',
        entityId: item.id,
        entityName: item.name.slice(0, 140),
        action: label.slice(0, 80),
        deltaSummary: `${prevQty} → ${nextQty} ${item.dischargeUnit} (${delta > 0 ? `+${delta}` : delta})`.slice(0, 200),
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

  const adjustEmpties = async (item: InventoryItem, delta: number) => {
    const nextVal = Math.max(0, item.emptyReturnables + delta);
    try {
      await updateDoc(doc(db, 'inventoryItems', item.id), {
        emptyReturnables: nextVal,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `inventoryItems/${item.id}`);
    }
  };

  const handleAddConsumable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invName.trim()) return;
    const id = makeSafeId('inv');
    const qrCode = `LSA-${invName
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6)}-${Math.floor(100 + Math.random() * 899)}`;
    try {
      await setDoc(doc(db, 'inventoryItems', id), {
        name: invName.trim().slice(0, 120),
        category: invCat,
        location: invLocation.trim().slice(0, 80) || 'Dispensa',
        quantity: Math.max(0, Number(invQty) || 0),
        dischargeUnit: invDischargeUnit.trim().slice(0, 30) || 'pezzi',
        purchaseUnit: invPurchaseUnit.trim().slice(0, 30) || 'confezioni',
        unitsPerPack: Math.max(1, Number(invUnitsPerPack) || 1),
        minThreshold: Math.max(0, Number(invMin) || 0),
        expiryDate: invExpiry,
        emptyReturnables: 0,
        supplier: invSupplier.trim().slice(0, 100),
        qrCode,
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setInvName('');
      setInvExpiry('');
      setInvSupplier('');
      setShowAddInv(false);
      onNotify(`Prodotto aggiunto con codice QR ${qrCode}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `inventoryItems/${id}`);
    }
  };

  const handleAddEquipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eqName.trim()) return;
    const id = makeSafeId('eq');
    const qrCode = `LSA-EQ-${Math.floor(1000 + Math.random() * 8999)}`;
    try {
      await setDoc(doc(db, 'equipment', id), {
        name: eqName.trim().slice(0, 120),
        category: eqCat,
        status: 'disponibile',
        borrowerName: '',
        expectedReturnDate: '',
        faultNote: '',
        location: eqLocation.trim().slice(0, 80) || 'Magazzino',
        qrCode,
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setEqName('');
      setShowAddEq(false);
      onNotify(`Bene strumentale registrato (${qrCode}).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `equipment/${id}`);
    }
  };

  const handleCheckoutEquipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loanModalEq || !borrowerName.trim()) return;
    try {
      await updateDoc(doc(db, 'equipment', loanModalEq.id), {
        status: 'in_prestito',
        borrowerName: borrowerName.trim().slice(0, 80),
        expectedReturnDate,
        updatedAt: serverTimestamp(),
      });
      setLoanModalEq(null);
      setBorrowerName('');
      setExpectedReturnDate('');
      onNotify('Prestito registrato nel registro check-out.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `equipment/${loanModalEq.id}`);
    }
  };

  const handleCheckinEquipment = async (eq: EquipmentItem) => {
    try {
      await updateDoc(doc(db, 'equipment', eq.id), {
        status: 'disponibile',
        borrowerName: '',
        expectedReturnDate: '',
        faultNote: '',
        updatedAt: serverTimestamp(),
      });
      onNotify(`${eq.name} rientrato e disponibile.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `equipment/${eq.id}`);
    }
  };

  const handleReportFault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!faultModalEq || !faultText.trim()) return;
    const taskId = makeSafeId('task');
    try {
      await updateDoc(doc(db, 'equipment', faultModalEq.id), {
        status: 'manutenzione',
        faultNote: faultText.trim().slice(0, 300),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'tasks', taskId), {
        title: `Riparazione: ${faultModalEq.name} — ${faultText.trim()}`.slice(0, 160),
        circle: 'manutenzione',
        assigneeName: '',
        dueDate: '',
        status: 'da_fare',
        sourceAssemblyId: '',
        sourceEquipmentId: faultModalEq.id,
        comments: [],
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setFaultModalEq(null);
      setFaultText('');
      onNotify('Guasto segnalato e task automatico creato per Manutenzione Casale.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `equipment/${faultModalEq.id}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            Magazzino, Inventario & Attrezzature
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Scarico rapido QR, conversione casse/fusti, scadenze FIFO, vuoti a rendere e prestiti ciclofficina/audio.
          </p>
        </div>

        <div className="w-full sm:w-auto flex items-center gap-1 p-1 bg-line/45 rounded-lg overflow-x-auto no-scrollbar">
          {(
            [
              ['consumo', `Magazzino Consumo (${inventory.length})`],
              ['spesa', `Da Riordinare (${shoppingList.length})`],
              ['attrezzature', `Beni & Prestiti (${equipment.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === id
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* FIFO expiry alert */}
      {expiringSoon.length > 0 && tab === 'consumo' && (
        <div className="p-4 rounded-xl bg-warn/10 border border-warn/30 text-xs text-warn flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Avviso Scadenze FIFO (entro 7 giorni): </span>
            {expiringSoon
              .map((i) => `${i.name} (scade ${i.expiryDate}, rimasti ${i.quantity} ${i.dischargeUnit})`)
              .join(' · ')}
          </div>
        </div>
      )}

      {tab === 'consumo' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-1 max-w-md bg-surface border border-line rounded-lg px-3 py-2">
              <QrCode className="w-4 h-4 text-ink-muted shrink-0" />
              <input
                type="text"
                value={qrLookup}
                onChange={(e) => setQrLookup(e.target.value)}
                placeholder="Scansiona codice QR o cerca prodotto / scaffale..."
                className="w-full text-sm bg-transparent outline-none text-ink"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowAddInv((v) => !v)}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Nuovo prodotto
            </button>
          </div>

          {showAddInv && (
            <form
              onSubmit={handleAddConsumable}
              className="bg-surface border border-line rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
            >
              <input
                type="text"
                required
                value={invName}
                onChange={(e) => setInvName(e.target.value)}
                placeholder="Nome prodotto (es. Birra Pils 33cl)"
                className="sm:col-span-2 px-3 py-2 text-sm border border-line rounded-lg"
              />
              <select
                value={invCat}
                onChange={(e) => setInvCat(e.target.value as InventoryItem['category'])}
                className="px-3 py-2 text-sm border border-line rounded-lg bg-surface"
              >
                <option value="birra_vino">Birra & Vino</option>
                <option value="bevande">Bibite & Analcolici</option>
                <option value="cucina_fresco">Cucina Fresco</option>
                <option value="dispensa">Dispensa Secca</option>
                <option value="pulizia">Pulizia & Materiali</option>
              </select>
              <input
                type="text"
                value={invLocation}
                onChange={(e) => setInvLocation(e.target.value)}
                placeholder="Posizione (es. Frigo Bar 1)"
                className="px-3 py-2 text-sm border border-line rounded-lg"
              />
              <input
                type="number"
                min={0}
                value={invQty}
                onChange={(e) => setInvQty(e.target.value)}
                placeholder="Quantità attuale"
                className="px-3 py-2 text-sm font-mono border border-line rounded-lg"
              />
              <input
                type="text"
                value={invDischargeUnit}
                onChange={(e) => setInvDischargeUnit(e.target.value)}
                placeholder="Unità scarico (es. bottiglie)"
                className="px-3 py-2 text-sm border border-line rounded-lg"
              />
              <input
                type="text"
                value={invPurchaseUnit}
                onChange={(e) => setInvPurchaseUnit(e.target.value)}
                placeholder="Unità acquisto (es. casse)"
                className="px-3 py-2 text-sm border border-line rounded-lg"
              />
              <input
                type="number"
                min={1}
                value={invUnitsPerPack}
                onChange={(e) => setInvUnitsPerPack(e.target.value)}
                placeholder="Unità per cassa/fusto"
                title="Fattore di conversione (es. 24 bottiglie per cassa)"
                className="px-3 py-2 text-sm font-mono border border-line rounded-lg"
              />
              <input
                type="number"
                min={0}
                value={invMin}
                onChange={(e) => setInvMin(e.target.value)}
                placeholder="Soglia minima riordino"
                className="px-3 py-2 text-sm font-mono border border-line rounded-lg"
              />
              <input
                type="date"
                value={invExpiry}
                onChange={(e) => setInvExpiry(e.target.value)}
                title="Data scadenza FIFO"
                className="px-3 py-2 text-sm font-mono border border-line rounded-lg"
              />
              <input
                type="text"
                value={invSupplier}
                onChange={(e) => setInvSupplier(e.target.value)}
                placeholder="Fornitore abituale"
                className="sm:col-span-2 px-3 py-2 text-sm border border-line rounded-lg"
              />
              <div className="sm:col-span-2 lg:col-span-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddInv(false)}
                  className="px-3 py-1.5 text-xs text-ink-muted"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90"
                >
                  Salva prodotto e genera QR
                </button>
              </div>
            </form>
          )}

          {/* High-density Inventory Table */}
          <div className="bg-surface border border-line rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-line text-xs text-ink-muted">
                  <th className="py-3 px-4 font-medium">Prodotto & Posizione</th>
                  <th className="py-3 px-4 font-medium text-right">Giacenza</th>
                  <th className="py-3 px-4 font-medium">Carico / Scarico Rapido</th>
                  <th className="py-3 px-4 font-medium">Vuoti a Rendere</th>
                  <th className="py-3 px-4 font-medium">Scadenza / Stato</th>
                  <th className="py-3 px-4 font-medium text-right">Etichetta QR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60 text-sm">
                {filteredInventory.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 px-4 text-center text-ink-muted">
                      Nessun prodotto in magazzino. Aggiungi il primo articolo bar o cucina.
                    </td>
                  </tr>
                ) : (
                  filteredInventory.map((item) => {
                    const isLow = item.quantity <= item.minThreshold;
                    const days = daysUntil(item.expiryDate);
                    const isExpiring = days !== null && days <= 7;
                    return (
                      <tr key={item.id} className="hover:bg-canvas">
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-ink">{item.name}</div>
                          <div className="text-xs text-ink-muted mt-0.5 font-mono">
                            {item.location} · {item.qrCode}
                            {item.supplier ? ` · ${item.supplier}` : ''}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                          <div
                            className={`text-base font-semibold ${
                              isLow ? 'text-danger' : 'text-ink'
                            }`}
                          >
                            {item.quantity}
                          </div>
                          <div className="text-xs text-ink-muted">
                            {item.dischargeUnit} (min {item.minThreshold})
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => adjustQuantity(item, -1, 'Scarico rapido -1')}
                              className="px-2.5 py-1.5 text-xs font-mono font-semibold border border-line bg-surface hover:bg-danger/10 hover:text-danger rounded-md"
                            >
                              -1
                            </button>
                            <button
                              type="button"
                              onClick={() => adjustQuantity(item, 1, 'Carico rapido +1')}
                              className="px-2.5 py-1.5 text-xs font-mono font-semibold border border-line bg-surface hover:bg-accent/10 hover:text-accent rounded-md"
                            >
                              +1
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                adjustQuantity(
                                  item,
                                  item.unitsPerPack,
                                  `Carico +1 ${item.purchaseUnit}`
                                )
                              }
                              className="px-2.5 py-1.5 text-xs font-medium text-accent bg-accent/10 hover:bg-accent/15 rounded-md whitespace-nowrap"
                              title={`Conversione automatica: +${item.unitsPerPack} ${item.dischargeUnit}`}
                            >
                              +1 {item.purchaseUnit} (+{item.unitsPerPack})
                            </button>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2 font-mono tabular-nums text-xs">
                            <span className="text-ink font-medium">
                              {item.emptyReturnables} vuoti
                            </span>
                            <button
                              type="button"
                              onClick={() => adjustEmpties(item, 1)}
                              className="px-2 py-1 border border-line rounded hover:bg-surface"
                            >
                              +1
                            </button>
                            {item.emptyReturnables > 0 && (
                              <button
                                type="button"
                                onClick={() => adjustEmpties(item, -1)}
                                className="px-2 py-1 border border-line rounded text-accent hover:bg-surface"
                                title="Segna reso al fornitore"
                              >
                                Reso
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          {isLow && (
                            <div className="font-medium text-danger">Sottoscorta</div>
                          )}
                          {item.expiryDate ? (
                            <div
                              className={`font-mono tabular-nums ${
                                isExpiring ? 'text-warn font-medium' : 'text-ink-muted'
                              }`}
                            >
                              Scad. {item.expiryDate}
                            </div>
                          ) : (
                            <span className="text-ink-muted">Nessuna scadenza</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setQrPrintItem({
                                name: item.name,
                                code: item.qrCode,
                                location: item.location,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-ink border border-line rounded-md hover:bg-surface whitespace-nowrap"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            Stampa QR
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'spesa' && (
        <div className="bg-surface border border-line rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShoppingCart className="w-4 h-4 text-brand" />
              <h2 className="text-base font-semibold text-ink">
                Lista della Spesa Automatica (Prodotti Sottoscorta)
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                const txt = shoppingList
                  .map(
                    (i) =>
                      `- ${i.name} (${i.supplier || 'Fornitore vario'}): rimasti ${i.quantity} ${i.dischargeUnit}, ordinare almeno 1 ${i.purchaseUnit} (vuoti da rendere: ${i.emptyReturnables})`
                  )
                  .join('\n');
                navigator.clipboard?.writeText(txt);
                onNotify('Lista della spesa copiata negli appunti.');
              }}
              className="px-3 py-1.5 text-xs font-medium text-brand border border-brand/30 rounded-lg hover:bg-brand/5"
            >
              Copia lista ordini
            </button>
          </div>

          {shoppingList.length === 0 ? (
            <p className="text-sm text-ink-muted">
              Tutte le scorte sono sopra la soglia minima configurata.
            </p>
          ) : (
            <div className="divide-y divide-line/60">
              {shoppingList.map((item) => (
                <div key={item.id} className="py-3.5 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-ink">{item.name}</div>
                    <div className="text-xs text-ink-muted mt-0.5 font-mono tabular-nums">
                      Giacenza: {item.quantity} / soglia {item.minThreshold} {item.dischargeUnit} ·
                      Fornitore: {item.supplier || 'Da definire'} · Vuoti da rendere: {item.emptyReturnables}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      adjustQuantity(
                        item,
                        item.unitsPerPack,
                        `Riordino ricevuto +1 ${item.purchaseUnit}`
                      )
                    }
                    className="px-3 py-1.5 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90 whitespace-nowrap"
                  >
                    Carica +1 {item.purchaseUnit} (+{item.unitsPerPack})
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'attrezzature' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-ink-muted">
              Registro prestiti (Ciclofficina, Audio/Video, Orto, Gazebo, Chiavi) e segnalazione guasti collegata a Manutenzione.
            </p>
            <button
              type="button"
              onClick={() => setShowAddEq((v) => !v)}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90 whitespace-nowrap"
            >
              <Package className="w-3.5 h-3.5" />
              Nuovo bene
            </button>
          </div>

          {showAddEq && (
            <form
              onSubmit={handleAddEquipment}
              className="bg-surface border border-line rounded-xl p-4 flex flex-wrap gap-3"
            >
              <input
                type="text"
                required
                value={eqName}
                onChange={(e) => setEqName(e.target.value)}
                placeholder="Nome attrezzatura (es. Trapano Bosch, Gazebo 3x3, Chiave Cancello)"
                className="flex-1 min-w-[220px] px-3 py-2 text-sm border border-line rounded-lg"
              />
              <select
                value={eqCat}
                onChange={(e) => setEqCat(e.target.value as EquipmentItem['category'])}
                className="px-3 py-2 text-sm border border-line rounded-lg bg-surface"
              >
                <option value="audio_video">Audio / Video</option>
                <option value="ciclofficina">Ciclofficina</option>
                <option value="orto">Orto</option>
                <option value="arredi_gazebo">Arredi & Gazebo</option>
                <option value="chiavi">Chiavi Casale</option>
              </select>
              <input
                type="text"
                value={eqLocation}
                onChange={(e) => setEqLocation(e.target.value)}
                placeholder="Collocazione"
                className="w-44 px-3 py-2 text-sm border border-line rounded-lg"
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90"
              >
                Registra
              </button>
            </form>
          )}

          <div className="bg-surface border border-line rounded-xl divide-y divide-line/60">
            {equipment.length === 0 ? (
              <div className="p-8 text-sm text-ink-muted">
                Nessun bene strumentale registrato. Aggiungi attrezzi, impianti audio, gazebo o mazzi di chiavi.
              </div>
            ) : (
              equipment.map((eq) => (
                <div
                  key={eq.id}
                  className="p-4 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-ink">{eq.name}</div>
                    <div className="text-xs text-ink-muted">
                      {eq.location} · <span className="font-mono">{eq.qrCode}</span> ·{' '}
                      <span
                        className={
                          eq.status === 'disponibile'
                            ? 'text-accent font-medium'
                            : eq.status === 'in_prestito'
                            ? 'text-warn font-medium'
                            : 'text-danger font-medium'
                        }
                      >
                        {eq.status === 'disponibile' && 'Disponibile'}
                        {eq.status === 'in_prestito' &&
                          `In prestito a ${eq.borrowerName}${eq.expectedReturnDate ? ` (rientro ${eq.expectedReturnDate})` : ''}`}
                        {eq.status === 'manutenzione' && `In manutenzione: ${eq.faultNote || 'guasto segnalato'}`}
                        {eq.status === 'smarrito' && 'Smarrito'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {eq.status === 'disponibile' && (
                      <button
                        type="button"
                        onClick={() => {
                          setLoanModalEq(eq);
                          setBorrowerName(userName);
                        }}
                        className="px-3 py-1.5 text-xs font-medium text-ink border border-line rounded-lg hover:bg-canvas"
                      >
                        Check-out (Prestito)
                      </button>
                    )}
                    {eq.status !== 'disponibile' && (
                      <button
                        type="button"
                        onClick={() => handleCheckinEquipment(eq)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-accent border border-accent/30 rounded-lg hover:bg-accent/5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Check-in / Ripristina
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setFaultModalEq(eq)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-danger border border-danger/30 rounded-lg hover:bg-danger/10"
                    >
                      <Wrench className="w-3.5 h-3.5" />
                      Segnala guasto
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Printable QR Label Modal */}
      {qrPrintItem && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4"
          onClick={() => setQrPrintItem(null)}
        >
          <div
            className="bg-surface border border-line rounded-xl p-6 w-full max-w-xs text-center space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center no-print">
              <span className="text-xs font-medium text-ink-muted">Etichetta Scaffale / Frigo</span>
              <button type="button" onClick={() => setQrPrintItem(null)} className="text-ink-muted">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 border border-line rounded-lg inline-block bg-white">
              <QRCodeSVG value={qrPrintItem.code} size={160} level="M" />
            </div>
            <div>
              <div className="text-base font-semibold text-ink">{qrPrintItem.name}</div>
              <div className="text-xs font-mono text-ink-muted mt-0.5">
                {qrPrintItem.code} · {qrPrintItem.location}
              </div>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print w-full flex items-center justify-center gap-2 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90"
            >
              <Printer className="w-3.5 h-3.5" />
              Stampa etichetta QR
            </button>
          </div>
        </div>
      )}

      {/* Loan Check-out Modal */}
      {loanModalEq && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4"
          onClick={() => setLoanModalEq(null)}
        >
          <form
            onSubmit={handleCheckoutEquipment}
            onClick={(e) => e.stopPropagation()}
            className="bg-surface border border-line rounded-xl p-6 w-full max-w-md space-y-4"
          >
            <h3 className="text-base font-semibold text-ink">
              Check-out Prestito: {loanModalEq.name}
            </h3>
            <div className="space-y-3">
              <input
                type="text"
                required
                value={borrowerName}
                onChange={(e) => setBorrowerName(e.target.value)}
                placeholder="Chi prende in prestito il bene..."
                className="w-full px-3 py-2 text-sm border border-line rounded-lg"
              />
              <div>
                <label className="block text-xs text-ink-muted mb-1">Data prevista rientro</label>
                <input
                  type="date"
                  value={expectedReturnDate}
                  onChange={(e) => setExpectedReturnDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-line rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLoanModalEq(null)}
                className="px-3 py-1.5 text-xs text-ink-muted"
              >
                Annulla
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90"
              >
                Registra uscita
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Fault Report Modal */}
      {faultModalEq && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4"
          onClick={() => setFaultModalEq(null)}
        >
          <form
            onSubmit={handleReportFault}
            onClick={(e) => e.stopPropagation()}
            className="bg-surface border border-line rounded-xl p-6 w-full max-w-md space-y-4"
          >
            <h3 className="text-base font-semibold text-ink">
              Segnala Guasto: {faultModalEq.name}
            </h3>
            <p className="text-xs text-ink-muted">
              Lo stato passerà a "In manutenzione" e verrà creato automaticamente un compito per il gruppo Manutenzione Casale.
            </p>
            <textarea
              required
              rows={3}
              value={faultText}
              onChange={(e) => setFaultText(e.target.value)}
              placeholder="Descrivi il problema (es. Freno banco ciclofficina rotto, cavo XLR danneggiato)..."
              className="w-full px-3 py-2 text-sm border border-line rounded-lg"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFaultModalEq(null)}
                className="px-3 py-1.5 text-xs text-ink-muted"
              >
                Annulla
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-danger rounded-lg"
              >
                Invia segnalazione
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
