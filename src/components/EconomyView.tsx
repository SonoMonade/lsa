import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Calculator, Camera, Check, Copy, Download, Plus, Receipt, ShoppingBag } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  CashEntry,
  CourseItem,
  FundId,
  GasOrder,
  GasProduct,
  ReimbursementItem,
  SpaceId,
} from '../types';
import {
  CASALE_SPACES,
  formatEuro,
  FUNDS,
  getFundLabel,
  getSpaceName,
  makeSafeId,
  WORKSPACE_ID,
} from '../types';
import { exportCashCsv } from '../utils/exportAndIcs';

interface Props {
  userUid: string;
  userName: string;
  cashEntries: CashEntry[];
  reimbursements: ReimbursementItem[];
  gasCatalog: GasProduct[];
  gasOrders: GasOrder[];
  courses: CourseItem[];
  onNotify: (msg: string) => void;
}

type EcoTab = 'primanota' | 'chiusura' | 'rimborsi' | 'gas' | 'corsi';

const DENOMINATIONS = [50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1];

async function compressReceiptImage(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDim = 420;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve('');
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.55);
        resolve(dataUrl.length <= 44000 ? dataUrl : '');
      };
      img.onerror = () => resolve('');
      img.src = String(reader.result || '');
    };
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
}

export const EconomyView: React.FC<Props> = ({
  userUid,
  userName,
  cashEntries,
  reimbursements,
  gasCatalog,
  gasOrders,
  courses,
  onNotify,
}) => {
  const [tab, setTab] = useState<EcoTab>('primanota');
  const [fundFilter, setFundFilter] = useState<FundId | 'all'>('all');

  // Prima Nota manual entry
  const [entryFund, setEntryFund] = useState<FundId>('taverna');
  const [entryType, setEntryType] = useState<'entrata' | 'uscita'>('entrata');
  const [entryAmount, setEntryAmount] = useState('');
  const [entryDesc, setEntryDesc] = useState('');
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Guided Evening Cash Closing
  const [closeFund, setCloseFund] = useState<FundId>('taverna');
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [electronicCash, setElectronicCash] = useState('0');
  const [floatCash, setFloatCash] = useState('150');
  const [closeNote, setCloseNote] = useState('Chiusura serata Taverna');

  // Reimbursement form
  const [reimbTitle, setReimbTitle] = useState('');
  const [reimbAmount, setReimbAmount] = useState('');
  const [reimbFund, setReimbFund] = useState<FundId>('taverna');
  const [reimbNote, setReimbNote] = useState('');
  const [reimbPreview, setReimbPreview] = useState('');

  // GAS catalog & order forms
  const [gasProducer, setGasProducer] = useState('');
  const [gasProdName, setGasProdName] = useState('');
  const [gasUnit, setGasUnit] = useState('kg');
  const [gasPrice, setGasPrice] = useState('');
  const [gasDelivery, setGasDelivery] = useState(() => new Date().toISOString().slice(0, 10));
  const [orderQtyMap, setOrderQtyMap] = useState<Record<string, string>>({});

  // Courses form & attendance roster
  const [courseTitle, setCourseTitle] = useState('');
  const [courseTeacher, setCourseTeacher] = useState('');
  const [courseSchedule, setCourseSchedule] = useState('');
  const [courseSpace, setCourseSpace] = useState<SpaceId>('sala_corsi');
  const [courseFee, setCourseFee] = useState('20');
  const [expandedCourseId, setExpandedCourseId] = useState<string | null>(null);
  const [newParticipantName, setNewParticipantName] = useState('');
  const [newParticipantContact, setNewParticipantContact] = useState('');
  const [newSessionDate, setNewSessionDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newSessionTopic, setNewSessionTopic] = useState('');

  // Balances per fund
  const fundBalances = useMemo(() => {
    const totals: Record<FundId, number> = {
      taverna: 0,
      eventi: 0,
      fondo_casale: 0,
      cassa_mutualismo: 0,
    };
    for (const c of cashEntries) {
      if (c.entryType === 'uscita') {
        totals[c.fund] -= Math.abs(c.amount);
      } else {
        totals[c.fund] += c.amount;
      }
    }
    return totals;
  }, [cashEntries]);

  const visibleEntries = useMemo(
    () =>
      cashEntries
        .filter((e) => (fundFilter === 'all' ? true : e.fund === fundFilter))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [cashEntries, fundFilter]
  );

  // Evening Closing Calculator
  const countedCashTotal = useMemo(
    () =>
      DENOMINATIONS.reduce(
        (sum, denom) => sum + denom * (Number(counts[String(denom)]) || 0),
        0
      ),
    [counts]
  );
  const netEveningRevenue =
    countedCashTotal + (Number(electronicCash) || 0) - (Number(floatCash) || 0);

  // GAS Aggregation per Producer
  const gasAggregatedByProducer = useMemo(() => {
    const grouped: Record<
      string,
      { producer: string; items: Record<string, { name: string; unit: string; totalQty: number; totalEur: number }>; grandTotal: number }
    > = {};
    for (const ord of gasOrders) {
      if (!grouped[ord.producer]) {
        grouped[ord.producer] = { producer: ord.producer, items: {}, grandTotal: 0 };
      }
      const key = `${ord.productName}__${ord.unit}`;
      if (!grouped[ord.producer].items[key]) {
        grouped[ord.producer].items[key] = {
          name: ord.productName,
          unit: ord.unit,
          totalQty: 0,
          totalEur: 0,
        };
      }
      grouped[ord.producer].items[key].totalQty += ord.quantity;
      grouped[ord.producer].items[key].totalEur += ord.totalPrice;
      grouped[ord.producer].grandTotal += ord.totalPrice;
    }
    return Object.values(grouped);
  }, [gasOrders]);

  const handleAddCashEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Math.abs(Number(entryAmount));
    if (!num || !entryDesc.trim()) return;
    const id = makeSafeId('cash');
    try {
      await setDoc(doc(db, 'cashEntries', id), {
        fund: entryFund,
        entryType,
        amount: num,
        electronicAmount: 0,
        floatAmount: 0,
        description: entryDesc.trim().slice(0, 200),
        date: entryDate,
        reimbursedFromId: '',
        createdByName: userName.slice(0, 80),
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'auditLogs', makeSafeId('log')), {
        entityType: 'cash',
        entityId: id,
        entityName: entryDesc.trim().slice(0, 140),
        action: entryType === 'entrata' ? 'Prima nota entrata' : 'Prima nota uscita',
        deltaSummary: `${entryType === 'entrata' ? '+' : '-'}${formatEuro(num)} su ${getFundLabel(entryFund)}`,
        prevNumericValue: 0,
        hasUndo: false,
        undone: false,
        actorName: userName.slice(0, 80),
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
      });
      setEntryAmount('');
      setEntryDesc('');
      onNotify('Movimento registrato in Prima Nota.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `cashEntries/${id}`);
    }
  };

  const handleSaveEveningClosing = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = makeSafeId('close');
    const today = new Date().toISOString().slice(0, 10);
    try {
      await setDoc(doc(db, 'cashEntries', id), {
        fund: closeFund,
        entryType: 'chiusura_serata',
        amount: Number(netEveningRevenue.toFixed(2)),
        electronicAmount: Math.max(0, Number(electronicCash) || 0),
        floatAmount: Math.max(0, Number(floatCash) || 0),
        description: closeNote.trim().slice(0, 200) || 'Chiusura serata',
        date: today,
        reimbursedFromId: '',
        createdByName: userName.slice(0, 80),
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setCounts({});
      setElectronicCash('0');
      onNotify(`Chiusura serata registrata: netto ${formatEuro(netEveningRevenue)}.`);
      setTab('primanota');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `cashEntries/${id}`);
    }
  };

  const handleCreateReimbursement = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Math.abs(Number(reimbAmount));
    if (!reimbTitle.trim() || !num) return;
    const id = makeSafeId('reimb');
    try {
      await setDoc(doc(db, 'reimbursements', id), {
        title: reimbTitle.trim().slice(0, 140),
        amount: num,
        fund: reimbFund,
        requesterUid: userUid,
        requesterName: userName.slice(0, 80),
        date: new Date().toISOString().slice(0, 10),
        receiptNote: reimbNote.trim().slice(0, 240),
        receiptPreviewUrl: reimbPreview,
        status: 'da_rimborsare',
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setReimbTitle('');
      setReimbAmount('');
      setReimbNote('');
      setReimbPreview('');
      onNotify('Richiesta di rimborso inserita in coda.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `reimbursements/${id}`);
    }
  };

  const handleSettleReimbursement = async (r: ReimbursementItem) => {
    try {
      await updateDoc(doc(db, 'reimbursements', r.id), {
        status: 'rimborsata',
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'cashEntries', makeSafeId('cash')), {
        fund: r.fund,
        entryType: 'uscita',
        amount: r.amount,
        electronicAmount: 0,
        floatAmount: 0,
        description: `Rimborso spese a ${r.requesterName}: ${r.title}`.slice(0, 200),
        date: new Date().toISOString().slice(0, 10),
        reimbursedFromId: r.id,
        createdByName: userName.slice(0, 80),
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      onNotify(`Rimborso di ${formatEuro(r.amount)} saldato e registrato in Prima Nota.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `reimbursements/${r.id}`);
    }
  };

  const handleAddGasProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const price = Number(gasPrice);
    if (!gasProducer.trim() || !gasProdName.trim() || Number.isNaN(price)) return;
    const id = makeSafeId('gas');
    try {
      await setDoc(doc(db, 'gasCatalog', id), {
        producer: gasProducer.trim().slice(0, 100),
        productName: gasProdName.trim().slice(0, 120),
        unit: gasUnit.trim().slice(0, 30) || 'pz',
        price: Math.max(0, price),
        available: true,
        deliveryDate: gasDelivery,
        windowOpen: true,
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setGasProdName('');
      setGasPrice('');
      onNotify('Prodotto aggiunto al listino GAS.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `gasCatalog/${id}`);
    }
  };

  const handlePlaceGasOrder = async (prod: GasProduct) => {
    const qty = Math.max(1, Number(orderQtyMap[prod.id] || '1'));
    const id = makeSafeId('ord');
    try {
      await setDoc(doc(db, 'gasOrders', id), {
        productId: prod.id,
        producer: prod.producer,
        productName: prod.productName,
        unit: prod.unit,
        unitPrice: prod.price,
        quantity: qty,
        totalPrice: Number((qty * prod.price).toFixed(2)),
        buyerUid: userUid,
        buyerName: userName.slice(0, 80),
        deliveryDate: prod.deliveryDate,
        pickedUp: false,
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      onNotify(`Ordine GAS registrato: ${qty} ${prod.unit} di ${prod.productName}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `gasOrders/${id}`);
    }
  };

  const handleAddCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseTitle.trim()) return;
    const id = makeSafeId('crs');
    try {
      await setDoc(doc(db, 'courses', id), {
        title: courseTitle.trim().slice(0, 120),
        teacherName: courseTeacher.trim().slice(0, 80) || userName,
        schedule: courseSchedule.trim().slice(0, 80) || 'Da definire',
        spaceId: courseSpace,
        suggestedFee: Math.max(0, Number(courseFee) || 0),
        participantsCount: 0,
        collectedTotal: 0,
        status: 'attivo',
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setCourseTitle('');
      setCourseTeacher('');
      setCourseSchedule('');
      onNotify('Corso aggiunto al registro sottoscrizioni.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `courses/${id}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            Economia Autogestita, Cassa & GAS
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Prima nota per progetto, chiusura serata guidata, rimborsi con scontrino, ordini GAS aggregati e corsi.
          </p>
        </div>

        <div className="w-full sm:w-auto flex items-center gap-1 p-1 bg-line/45 rounded-lg overflow-x-auto no-scrollbar">
          {(
            [
              ['primanota', 'Prima Nota'],
              ['chiusura', 'Chiusura Serata'],
              ['rimborsi', `Rimborsi (${reimbursements.filter((r) => r.status === 'da_rimborsare').length})`],
              ['gas', 'Mercato & GAS'],
              ['corsi', `Corsi (${courses.length})`],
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

      {/* 4 Fund Balances Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {FUNDS.map((f) => (
          <div
            key={f.id}
            onClick={() => {
              setTab('primanota');
              setFundFilter(fundFilter === f.id ? 'all' : f.id);
            }}
            className={`cursor-pointer bg-surface border rounded-xl p-4 transition-colors ${
              fundFilter === f.id ? 'border-brand ring-1 ring-brand/15' : 'border-line hover:border-ink-muted/50'
            }`}
          >
            <div className="text-xs text-ink-muted">{getFundLabel(f.id)}</div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-ink mt-1">
              {formatEuro(fundBalances[f.id])}
            </div>
            <div className="text-xs text-ink-muted mt-1">{f.desc}</div>
          </div>
        ))}
      </div>

      {tab === 'primanota' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddCashEntry}
            className="bg-surface border border-line rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3"
          >
            <select
              value={entryFund}
              onChange={(e) => setEntryFund(e.target.value as FundId)}
              className="px-3 py-2 text-xs border border-line rounded-lg bg-surface"
            >
              {FUNDS.map((f) => (
                <option key={f.id} value={f.id}>
                  {getFundLabel(f.id)}
                </option>
              ))}
            </select>
            <select
              value={entryType}
              onChange={(e) => setEntryType(e.target.value as 'entrata' | 'uscita')}
              className="px-3 py-2 text-xs border border-line rounded-lg bg-surface"
            >
              <option value="entrata">Entrata (+)</option>
              <option value="uscita">Uscita (-)</option>
            </select>
            <input
              type="number"
              step="0.01"
              required
              value={entryAmount}
              onChange={(e) => setEntryAmount(e.target.value)}
              placeholder="Importo €"
              className="px-3 py-2 text-sm font-mono tabular-nums border border-line rounded-lg"
            />
            <input
              type="date"
              required
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
              className="px-3 py-2 text-xs font-mono border border-line rounded-lg"
            />
            <input
              type="text"
              required
              value={entryDesc}
              onChange={(e) => setEntryDesc(e.target.value)}
              placeholder="Causale movimento..."
              className="px-3 py-2 text-sm border border-line rounded-lg"
            />
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90 whitespace-nowrap"
            >
              Registra movimento
            </button>
          </form>

          <div className="bg-surface border border-line rounded-xl overflow-x-auto">
            <div className="px-4 py-3 border-b border-line flex items-center justify-between">
              <span className="text-xs font-medium text-ink-muted">
                Movimenti Prima Nota ({visibleEntries.length})
                {fundFilter !== 'all' ? ` · Filtro: ${getFundLabel(fundFilter)}` : ''}
              </span>
              <button
                type="button"
                onClick={() => exportCashCsv(visibleEntries)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline"
              >
                <Download className="w-3.5 h-3.5" />
                Esporta CSV
              </button>
            </div>
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-line text-xs text-ink-muted">
                  <th className="py-2.5 px-4 font-medium">Data</th>
                  <th className="py-2.5 px-4 font-medium">Cassa</th>
                  <th className="py-2.5 px-4 font-medium">Descrizione</th>
                  <th className="py-2.5 px-4 font-medium">Registrato da</th>
                  <th className="py-2.5 px-4 font-medium text-right">Importo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60 text-sm">
                {visibleEntries.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 px-4 text-center text-ink-muted">
                      Nessun movimento registrato.
                    </td>
                  </tr>
                ) : (
                  visibleEntries.map((c) => {
                    const isOut = c.entryType === 'uscita';
                    return (
                      <tr key={c.id} className="hover:bg-canvas">
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-ink-muted">
                          {c.date}
                        </td>
                        <td className="py-3 px-4 text-xs text-ink">
                          {getFundLabel(c.fund)}
                        </td>
                        <td className="py-3 px-4 text-ink">
                          <div>{c.description}</div>
                          {c.entryType === 'chiusura_serata' && (
                            <div className="text-xs text-ink-muted font-mono tabular-nums">
                              POS/Elettronico {formatEuro(c.electronicAmount)} · Fondo cassa {formatEuro(c.floatAmount)}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-ink-muted">{c.createdByName}</td>
                        <td
                          className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                            isOut ? 'text-danger' : 'text-accent'
                          }`}
                        >
                          {isOut ? '-' : '+'}
                          {formatEuro(Math.abs(c.amount))}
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

      {tab === 'chiusura' && (
        <form
          onSubmit={handleSaveEveningClosing}
          className="bg-surface border border-line rounded-xl p-6 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
            <div className="flex items-center gap-2">
              <Calculator className="w-5 h-5 text-brand" />
              <div>
                <h2 className="text-base font-semibold text-ink">
                  Chiusura Cassa Guidata (Fine Serata)
                </h2>
                <p className="text-xs text-ink-muted">
                  Conta i contanti per taglio, inserisci POS/Satispay e sottrai il fondo cassa iniziale.
                </p>
              </div>
            </div>
            <select
              value={closeFund}
              onChange={(e) => setCloseFund(e.target.value as FundId)}
              className="px-3 py-2 text-xs font-medium border border-line rounded-lg bg-canvas"
            >
              {FUNDS.map((f) => (
                <option key={f.id} value={f.id}>
                  {getFundLabel(f.id)}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {DENOMINATIONS.map((d) => {
              const qty = counts[String(d)] || 0;
              return (
                <div key={d} className="p-3 rounded-lg border border-line bg-canvas/70">
                  <div className="flex items-center justify-between text-xs text-ink-muted font-mono">
                    <span>Taglio {formatEuro(d)}</span>
                    <span>{formatEuro(d * qty)}</span>
                  </div>
                  <input
                    type="number"
                    min={0}
                    value={qty === 0 ? '' : qty}
                    onChange={(e) =>
                      setCounts((prev) => ({
                        ...prev,
                        [String(d)]: Math.max(0, parseInt(e.target.value, 10) || 0),
                      }))
                    }
                    placeholder="0"
                    className="mt-2 w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-surface border border-line rounded-md"
                  />
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-line">
            <div>
              <label className="block text-xs text-ink-muted mb-1">Incassi elettronici (POS / Satispay) €</label>
              <input
                type="number"
                step="0.01"
                min={0}
                value={electronicCash}
                onChange={(e) => setElectronicCash(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-line rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-ink-muted mb-1">Fondo cassa iniziale da scalare €</label>
              <input
                type="number"
                step="0.01"
                min={0}
                value={floatCash}
                onChange={(e) => setFloatCash(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-line rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-ink-muted mb-1">Note serata</label>
              <input
                type="text"
                value={closeNote}
                onChange={(e) => setCloseNote(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-line rounded-lg"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-canvas border border-line">
            <div className="space-y-1 text-xs text-ink-muted font-mono tabular-nums">
              <div>Contanti contati: {formatEuro(countedCashTotal)}</div>
              <div>Incasso netto serata (contanti + elettronico - fondo):</div>
              <div className="text-2xl font-semibold text-accent">
                {formatEuro(netEveningRevenue)}
              </div>
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 text-sm font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90"
            >
              Registra Chiusura in Prima Nota
            </button>
          </div>
        </form>
      )}

      {tab === 'rimborsi' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateReimbursement}
            className="lg:col-span-5 bg-surface border border-line rounded-xl p-5 space-y-4 h-fit"
          >
            <div className="flex items-center gap-2">
              <Receipt className="w-4 h-4 text-brand" />
              <h2 className="text-sm font-semibold text-ink">
                Richiedi Rimborso Spese Anticipate
              </h2>
            </div>
            <input
              type="text"
              required
              value={reimbTitle}
              onChange={(e) => setReimbTitle(e.target.value)}
              placeholder="Cosa hai comprato? (es. Ghiaccio, detersivi, viti ciclofficina)"
              className="w-full px-3 py-2 text-sm border border-line rounded-lg"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                step="0.01"
                required
                value={reimbAmount}
                onChange={(e) => setReimbAmount(e.target.value)}
                placeholder="Importo €"
                className="px-3 py-2 text-sm font-mono tabular-nums border border-line rounded-lg"
              />
              <select
                value={reimbFund}
                onChange={(e) => setReimbFund(e.target.value as FundId)}
                className="px-3 py-2 text-xs border border-line rounded-lg bg-surface"
              >
                {FUNDS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {getFundLabel(f.id)}
                  </option>
                ))}
              </select>
            </div>
            <input
              type="text"
              value={reimbNote}
              onChange={(e) => setReimbNote(e.target.value)}
              placeholder="Note / IBAN o modalità rimborso"
              className="w-full px-3 py-2 text-xs border border-line rounded-lg"
            />
            <div>
              <label className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-ink-muted border border-dashed border-line rounded-lg cursor-pointer hover:bg-canvas">
                <Camera className="w-4 h-4 text-accent" />
                <span>{reimbPreview ? 'Scontrino allegato (clicca per cambiare)' : 'Scatta o allega foto scontrino'}</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const compressed = await compressReceiptImage(file);
                      setReimbPreview(compressed);
                    }
                  }}
                />
              </label>
              {reimbPreview && (
                <img
                  src={reimbPreview}
                  alt="Anteprima scontrino"
                  className="mt-2 h-28 rounded-lg border border-line object-cover"
                />
              )}
            </div>
            <button
              type="submit"
              className="w-full py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90"
            >
              Invia in coda "Da rimborsare"
            </button>
          </form>

          <div className="lg:col-span-7 bg-surface border border-line rounded-xl divide-y divide-line/60">
            <div className="px-5 py-4 font-semibold text-sm text-ink">
              Coda Rimborsi Spese ({reimbursements.length})
            </div>
            {reimbursements.length === 0 ? (
              <div className="p-6 text-sm text-ink-muted">
                Nessun rimborso in sospeso.
              </div>
            ) : (
              reimbursements.map((r) => (
                <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    {r.receiptPreviewUrl && (
                      <img
                        src={r.receiptPreviewUrl}
                        alt={`Scontrino ${r.title}`}
                        className="w-12 h-12 rounded-md border border-line object-cover shrink-0"
                      />
                    )}
                    <div>
                      <div className="text-sm font-medium text-ink">{r.title}</div>
                      <div className="text-xs text-ink-muted mt-0.5 font-mono tabular-nums">
                        {r.requesterName} · {r.date} · {getFundLabel(r.fund)} ·{' '}
                        <span
                          className={
                            r.status === 'rimborsata'
                              ? 'text-accent font-medium'
                              : 'text-warn font-medium'
                          }
                        >
                          {r.status === 'rimborsata' ? 'Rimborsata' : 'Da rimborsare'}
                        </span>
                      </div>
                      {r.receiptNote && <div className="text-xs text-ink-muted">{r.receiptNote}</div>}
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-base font-semibold font-mono tabular-nums text-ink">
                      {formatEuro(r.amount)}
                    </span>
                    {r.status === 'da_rimborsare' && (
                      <button
                        type="button"
                        onClick={() => handleSettleReimbursement(r)}
                        className="px-3 py-1.5 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90 whitespace-nowrap"
                      >
                        Segna rimborsata
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'gas' && (
        <div className="space-y-6">
          {/* Producer Catalog + Ordering */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-surface border border-line rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-brand" />
                <h2 className="text-sm font-semibold text-ink">
                  Listino Produttori Locali (Finestra Ordini GAS)
                </h2>
              </div>

              <div className="divide-y divide-line/60">
                {gasCatalog.length === 0 ? (
                  <p className="py-4 text-xs text-ink-muted">
                    Nessun prodotto nel listino GAS. Aggiungi un produttore qui accanto.
                  </p>
                ) : (
                  gasCatalog.map((p) => (
                    <div key={p.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-medium text-ink">{p.productName}</div>
                        <div className="text-xs text-ink-muted font-mono tabular-nums">
                          {p.producer} · {formatEuro(p.price)} / {p.unit} · Consegna {p.deliveryDate}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          value={orderQtyMap[p.id] || '1'}
                          onChange={(e) =>
                            setOrderQtyMap((prev) => ({ ...prev, [p.id]: e.target.value }))
                          }
                          className="w-16 px-2 py-1.5 text-xs font-mono tabular-nums border border-line rounded-md"
                        />
                        <button
                          type="button"
                          onClick={() => handlePlaceGasOrder(p)}
                          className="px-3 py-1.5 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90 whitespace-nowrap"
                        >
                          Ordina
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Add GAS product inline */}
              <form
                onSubmit={handleAddGasProduct}
                className="pt-4 border-t border-line grid grid-cols-1 sm:grid-cols-2 gap-2.5"
              >
                <input
                  type="text"
                  required
                  value={gasProducer}
                  onChange={(e) => setGasProducer(e.target.value)}
                  placeholder="Produttore (es. Azienda Agricola Sabina)"
                  className="px-3 py-2 text-xs border border-line rounded-lg"
                />
                <input
                  type="text"
                  required
                  value={gasProdName}
                  onChange={(e) => setGasProdName(e.target.value)}
                  placeholder="Prodotto (es. Cassetta Ortaggi Misti)"
                  className="px-3 py-2 text-xs border border-line rounded-lg"
                />
                <div className="flex gap-2">
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={gasPrice}
                    onChange={(e) => setGasPrice(e.target.value)}
                    placeholder="Prezzo €"
                    className="w-28 px-3 py-2 text-xs font-mono border border-line rounded-lg"
                  />
                  <input
                    type="text"
                    value={gasUnit}
                    onChange={(e) => setGasUnit(e.target.value)}
                    placeholder="Unità (kg/cassetta)"
                    className="flex-1 px-3 py-2 text-xs border border-line rounded-lg"
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    type="date"
                    value={gasDelivery}
                    onChange={(e) => setGasDelivery(e.target.value)}
                    className="flex-1 px-3 py-2 text-xs font-mono border border-line rounded-lg"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 text-xs font-medium text-white bg-[#11161C] rounded-lg whitespace-nowrap"
                  >
                    + Listino
                  </button>
                </div>
              </form>
            </div>

            {/* Automatic Aggregation per Producer */}
            <div className="lg:col-span-5 bg-surface border border-line rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-ink">
                  Riepilogo Aggregato per Produttore
                </h2>
                {gasAggregatedByProducer.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const summary = gasAggregatedByProducer
                        .map((g) => {
                          const lines = Object.values(g.items).map(
                            (it) => `  - ${it.name}: ${it.totalQty} ${it.unit} (${formatEuro(it.totalEur)})`
                          );
                          return `PRODUTTORE: ${g.producer} — Totale ${formatEuro(g.grandTotal)}\n${lines.join('\n')}`;
                        })
                        .join('\n\n');
                      navigator.clipboard?.writeText(summary);
                      onNotify('Ordine cumulativo produttori copiato negli appunti.');
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copia riepilogo
                  </button>
                )}
              </div>

              {gasAggregatedByProducer.length === 0 ? (
                <p className="text-xs text-ink-muted">
                  Appena i partecipanti effettuano ordini, qui comparirà la somma automatica da inviare a ciascun produttore.
                </p>
              ) : (
                <div className="space-y-4">
                  {gasAggregatedByProducer.map((group) => (
                    <div key={group.producer} className="p-3.5 rounded-lg border border-line bg-canvas/70 space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold text-ink">
                        <span>{group.producer}</span>
                        <span className="font-mono tabular-nums text-brand">
                          {formatEuro(group.grandTotal)}
                        </span>
                      </div>
                      {Object.values(group.items).map((it) => (
                        <div key={it.name} className="flex items-center justify-between text-xs text-ink-muted">
                          <span>{it.name}</span>
                          <span className="font-mono tabular-nums">
                            {it.totalQty} {it.unit} · {formatEuro(it.totalEur)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Smistamento Consegna ("Chi ritira cosa") */}
          <div className="bg-surface border border-line rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-line text-sm font-semibold text-ink">
              Lista di Smistamento Giorno Consegna (“Chi ritira cosa”)
            </div>
            <div className="divide-y divide-line/60">
              {gasOrders.length === 0 ? (
                <div className="p-6 text-xs text-ink-muted">Nessun ordine individuale da smistare.</div>
              ) : (
                gasOrders.map((ord) => (
                  <div key={ord.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                    <div>
                      <span className="font-medium text-ink">{ord.buyerName}</span> ·{' '}
                      <span className="text-ink-muted">
                        {ord.quantity} {ord.unit} di {ord.productName} ({ord.producer})
                      </span>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="font-mono tabular-nums text-xs font-medium text-ink">
                        {formatEuro(ord.totalPrice)}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await updateDoc(doc(db, 'gasOrders', ord.id), {
                              pickedUp: !ord.pickedUp,
                              updatedAt: serverTimestamp(),
                            });
                          } catch (err) {
                            handleFirestoreError(err, OperationType.UPDATE, `gasOrders/${ord.id}`);
                          }
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border ${
                          ord.pickedUp
                            ? 'text-accent border-accent/30 bg-accent/10'
                            : 'text-ink-muted border-line hover:bg-canvas'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        {ord.pickedUp ? 'Ritirato' : 'Segna ritirato'}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'corsi' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddCourse}
            className="bg-surface border border-line rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3"
          >
            <input
              type="text"
              required
              value={courseTitle}
              onChange={(e) => setCourseTitle(e.target.value)}
              placeholder="Titolo corso o laboratorio..."
              className="lg:col-span-2 px-3 py-2 text-sm border border-line rounded-lg"
            />
            <input
              type="text"
              value={courseTeacher}
              onChange={(e) => setCourseTeacher(e.target.value)}
              placeholder="Insegnante / referente"
              className="px-3 py-2 text-sm border border-line rounded-lg"
            />
            <input
              type="text"
              value={courseSchedule}
              onChange={(e) => setCourseSchedule(e.target.value)}
              placeholder="Es. Martedì 18:30"
              className="px-3 py-2 text-sm border border-line rounded-lg"
            />
            <select
              value={courseSpace}
              onChange={(e) => setCourseSpace(e.target.value as SpaceId)}
              className="px-3 py-2 text-xs border border-line rounded-lg bg-surface"
            >
              {CASALE_SPACES.map((s) => (
                <option key={s.id} value={s.id}>
                  {getSpaceName(s.id)}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <input
                type="number"
                min={0}
                value={courseFee}
                onChange={(e) => setCourseFee(e.target.value)}
                placeholder="Quota €"
                className="w-20 px-2.5 py-2 text-xs font-mono border border-line rounded-lg"
              />
              <button
                type="submit"
                className="flex-1 flex items-center justify-center gap-1 px-3 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90"
              >
                <Plus className="w-3.5 h-3.5" />
                Corso
              </button>
            </div>
          </form>

          <div className="bg-surface border border-line rounded-xl divide-y divide-line/60">
            {courses.length === 0 ? (
              <div className="p-8 text-sm text-ink-muted">
                Nessun corso attivo. Registra i corsi del Casale per monitorare presenze e quote di sostegno.
              </div>
            ) : (
              courses.map((c) => {
                const enrolled = c.enrolledMembers || [];
                const sessions = c.attendanceSessions || [];
                const isExpanded = expandedCourseId === c.id;
                return (
                  <div key={c.id} className="p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-semibold text-ink">{c.title}</div>
                        <div className="text-xs text-ink-muted mt-0.5">
                          {c.teacherName} · {c.schedule} · {getSpaceName(c.spaceId)} · Quota suggerita{' '}
                          <span className="font-mono">{formatEuro(c.suggestedFee)}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
                        <span className="text-ink font-medium mr-1">
                          {Math.max(c.participantsCount, enrolled.length)} iscritti · Raccolti{' '}
                          {formatEuro(c.collectedTotal)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setExpandedCourseId(isExpanded ? null : c.id)}
                          className="px-3 py-1.5 font-sans font-medium text-accent border border-line rounded-lg hover:border-accent"
                        >
                          {isExpanded
                            ? 'Chiudi registro'
                            : `Iscritti (${enrolled.length}) & Presenze (${sessions.length})`}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await updateDoc(doc(db, 'courses', c.id), {
                                participantsCount: c.participantsCount + 1,
                                collectedTotal: c.collectedTotal + c.suggestedFee,
                                updatedAt: serverTimestamp(),
                              });
                              onNotify(`Registrata 1 sottoscrizione a ${c.title}.`);
                            } catch (err) {
                              handleFirestoreError(err, OperationType.UPDATE, `courses/${c.id}`);
                            }
                          }}
                          className="px-3 py-1.5 font-sans font-medium text-brand border border-brand/30 rounded-lg hover:bg-brand/5"
                        >
                          +1 Quota
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="pt-3 border-t border-line grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {/* Iscrizioni partecipanti */}
                        <div className="p-3.5 rounded-lg bg-canvas border border-line space-y-2.5">
                          <div className="text-xs font-semibold text-ink">
                            Elenco Partecipanti Iscritti ({enrolled.length})
                          </div>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={newParticipantName}
                              onChange={(e) => setNewParticipantName(e.target.value)}
                              placeholder="Nome iscritto..."
                              className="flex-1 px-2.5 py-1.5 text-xs bg-surface border border-line rounded-md"
                            />
                            <input
                              type="text"
                              value={newParticipantContact}
                              onChange={(e) => setNewParticipantContact(e.target.value)}
                              placeholder="Email / Tel"
                              className="w-36 px-2.5 py-1.5 text-xs bg-surface border border-line rounded-md"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                if (!newParticipantName.trim()) return;
                                const nextEnrolled = [
                                  ...enrolled,
                                  {
                                    id: makeSafeId('part'),
                                    name: newParticipantName.trim().slice(0, 80),
                                    contact: newParticipantContact.trim().slice(0, 80),
                                    paid: false,
                                  },
                                ];
                                try {
                                  await updateDoc(doc(db, 'courses', c.id), {
                                    enrolledMembers: nextEnrolled,
                                    participantsCount: Math.max(c.participantsCount, nextEnrolled.length),
                                    updatedAt: serverTimestamp(),
                                  });
                                  setNewParticipantName('');
                                  setNewParticipantContact('');
                                  onNotify('Partecipante iscritto al corso.');
                                } catch (err) {
                                  handleFirestoreError(err, OperationType.UPDATE, `courses/${c.id}`);
                                }
                              }}
                              className="px-2.5 py-1.5 text-xs font-semibold text-brand-ink bg-brand rounded-md"
                            >
                              + Iscrivi
                            </button>
                          </div>

                          <div className="divide-y divide-line/60 max-h-48 overflow-y-auto">
                            {enrolled.length === 0 ? (
                              <div className="text-xs text-ink-muted py-2">
                                Nessun partecipante nominativo inserito.
                              </div>
                            ) : (
                              enrolled.map((p) => (
                                <div
                                  key={p.id}
                                  className="py-1.5 flex items-center justify-between gap-2 text-xs"
                                >
                                  <div>
                                    <span className="font-medium text-ink">{p.name}</span>
                                    {p.contact && (
                                      <span className="text-ink-muted ml-1.5">({p.contact})</span>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const nextEnrolled = enrolled.map((x) =>
                                        x.id === p.id ? { ...x, paid: !x.paid } : x
                                      );
                                      const delta = !p.paid ? c.suggestedFee : -c.suggestedFee;
                                      await updateDoc(doc(db, 'courses', c.id), {
                                        enrolledMembers: nextEnrolled,
                                        collectedTotal: Math.max(0, c.collectedTotal + delta),
                                        updatedAt: serverTimestamp(),
                                      });
                                    }}
                                    className={`px-2 py-0.5 text-[11px] rounded border ${
                                      p.paid
                                        ? 'bg-accent/12 border-accent text-accent font-semibold'
                                        : 'border-line text-ink-muted'
                                    }`}
                                  >
                                    {p.paid ? 'Quota pagata' : 'Segna pagata'}
                                  </button>
                                </div>
                              ))
                            )}
                          </div>
                        </div>

                        {/* Rilevazione presenze per lezione */}
                        <div className="p-3.5 rounded-lg bg-canvas border border-line space-y-2.5">
                          <div className="text-xs font-semibold text-ink">
                            Rilevazione Presenze Lezioni ({sessions.length})
                          </div>
                          <div className="flex gap-2">
                            <input
                              type="date"
                              value={newSessionDate}
                              onChange={(e) => setNewSessionDate(e.target.value)}
                              className="px-2.5 py-1.5 text-xs font-mono bg-surface border border-line rounded-md"
                            />
                            <input
                              type="text"
                              value={newSessionTopic}
                              onChange={(e) => setNewSessionTopic(e.target.value)}
                              placeholder="Argomento lezione..."
                              className="flex-1 px-2.5 py-1.5 text-xs bg-surface border border-line rounded-md"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                const nextSessions = [
                                  {
                                    id: makeSafeId('ses'),
                                    date: newSessionDate || new Date().toISOString().slice(0, 10),
                                    topic: newSessionTopic.trim().slice(0, 80) || 'Lezione',
                                    presentIds: [],
                                  },
                                  ...sessions,
                                ];
                                await updateDoc(doc(db, 'courses', c.id), {
                                  attendanceSessions: nextSessions,
                                  updatedAt: serverTimestamp(),
                                });
                                setNewSessionTopic('');
                                onNotify('Foglio presenze creato.');
                              }}
                              className="px-2.5 py-1.5 text-xs font-semibold text-white bg-accent rounded-md"
                            >
                              + Lezione
                            </button>
                          </div>

                          <div className="space-y-2 max-h-48 overflow-y-auto">
                            {sessions.length === 0 ? (
                              <div className="text-xs text-ink-muted py-2">
                                Crea una data di lezione per rilevare le presenze dei partecipanti.
                              </div>
                            ) : (
                              sessions.map((ses) => (
                                <div
                                  key={ses.id}
                                  className="p-2.5 rounded-md bg-surface border border-line space-y-1.5"
                                >
                                  <div className="flex items-center justify-between text-xs">
                                    <span className="font-semibold text-ink">
                                      <span className="font-mono text-accent mr-1.5">{ses.date}</span>
                                      {ses.topic}
                                    </span>
                                    <span className="font-mono text-[11px] text-ink-muted">
                                      {ses.presentIds.length}/{enrolled.length} presenti
                                    </span>
                                  </div>
                                  {enrolled.length > 0 && (
                                    <div className="flex flex-wrap gap-1.5">
                                      {enrolled.map((p) => {
                                        const present = ses.presentIds.includes(p.id);
                                        return (
                                          <button
                                            key={p.id}
                                            type="button"
                                            onClick={async () => {
                                              const nextSessions = sessions.map((s) =>
                                                s.id !== ses.id
                                                  ? s
                                                  : {
                                                      ...s,
                                                      presentIds: present
                                                        ? s.presentIds.filter((x) => x !== p.id)
                                                        : [...s.presentIds, p.id],
                                                    }
                                              );
                                              await updateDoc(doc(db, 'courses', c.id), {
                                                attendanceSessions: nextSessions,
                                                updatedAt: serverTimestamp(),
                                              });
                                            }}
                                            className={`px-2 py-0.5 text-[11px] rounded border ${
                                              present
                                                ? 'bg-accent text-white border-accent'
                                                : 'bg-canvas text-ink-muted border-line'
                                            }`}
                                          >
                                            {present ? '✓ ' : ''}
                                            {p.name}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              ))
                            )}
                          </div>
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
    </div>
  );
};
