import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  Calculator,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Pencil,
  Plus,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  Tag,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  CashEntry,
  CourseItem,
  FundId,
  GasOrder,
  GasProduct,
  Member,
  ReimbursementItem,
  ShoppingContributor,
  ShoppingItem,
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
  members: Member[];
  cashEntries: CashEntry[];
  reimbursements: ReimbursementItem[];
  shoppingItems: ShoppingItem[];
  gasCatalog: GasProduct[];
  gasOrders: GasOrder[];
  courses: CourseItem[];
  onNotify: (msg: string) => void;
}

type EcoTab = 'primanota' | 'spesa' | 'rimborsi' | 'chiusura' | 'gas' | 'corsi';

const DENOMINATIONS = [50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1];

interface ColorOption {
  hex: string;
  label: string;
  swatchClass: string;
  badgeClass: string;
  borderClass: string;
  dotClass: string;
}

const COLOR_OPTIONS: ColorOption[] = [
  {
    hex: '#7B1E2B',
    label: 'Bordeaux',
    swatchClass: 'bg-[#7B1E2B]',
    badgeClass: 'bg-[#7B1E2B]/12 text-[#7B1E2B] border-[#7B1E2B]/30',
    borderClass: 'border-l-4 border-l-[#7B1E2B]',
    dotClass: 'bg-[#7B1E2B]',
  },
  {
    hex: '#DC2626',
    label: 'Rosso',
    swatchClass: 'bg-[#DC2626]',
    badgeClass: 'bg-[#DC2626]/12 text-[#B91C1C] border-[#DC2626]/30',
    borderClass: 'border-l-4 border-l-[#DC2626]',
    dotClass: 'bg-[#DC2626]',
  },
  {
    hex: '#D97706',
    label: 'Ambra',
    swatchClass: 'bg-[#D97706]',
    badgeClass: 'bg-[#D97706]/14 text-[#B45309] border-[#D97706]/35',
    borderClass: 'border-l-4 border-l-[#D97706]',
    dotClass: 'bg-[#D97706]',
  },
  {
    hex: '#059669',
    label: 'Verde',
    swatchClass: 'bg-[#059669]',
    badgeClass: 'bg-[#059669]/12 text-[#047857] border-[#059669]/30',
    borderClass: 'border-l-4 border-l-[#059669]',
    dotClass: 'bg-[#059669]',
  },
  {
    hex: '#0D9488',
    label: 'Ottanio',
    swatchClass: 'bg-[#0D9488]',
    badgeClass: 'bg-[#0D9488]/12 text-[#0F766E] border-[#0D9488]/30',
    borderClass: 'border-l-4 border-l-[#0D9488]',
    dotClass: 'bg-[#0D9488]',
  },
  {
    hex: '#0284C7',
    label: 'Azzurro',
    swatchClass: 'bg-[#0284C7]',
    badgeClass: 'bg-[#0284C7]/12 text-[#0369A1] border-[#0284C7]/30',
    borderClass: 'border-l-4 border-l-[#0284C7]',
    dotClass: 'bg-[#0284C7]',
  },
  {
    hex: '#2563EB',
    label: 'Blu',
    swatchClass: 'bg-[#2563EB]',
    badgeClass: 'bg-[#2563EB]/12 text-[#1D4ED8] border-[#2563EB]/30',
    borderClass: 'border-l-4 border-l-[#2563EB]',
    dotClass: 'bg-[#2563EB]',
  },
  {
    hex: '#7C3AED',
    label: 'Viola',
    swatchClass: 'bg-[#7C3AED]',
    badgeClass: 'bg-[#7C3AED]/12 text-[#6D28D9] border-[#7C3AED]/30',
    borderClass: 'border-l-4 border-l-[#7C3AED]',
    dotClass: 'bg-[#7C3AED]',
  },
  {
    hex: '#DB2777',
    label: 'Rosa',
    swatchClass: 'bg-[#DB2777]',
    badgeClass: 'bg-[#DB2777]/12 text-[#BE185D] border-[#DB2777]/30',
    borderClass: 'border-l-4 border-l-[#DB2777]',
    dotClass: 'bg-[#DB2777]',
  },
  {
    hex: '#475569',
    label: 'Ardesia',
    swatchClass: 'bg-[#475569]',
    badgeClass: 'bg-[#475569]/12 text-[#334155] border-[#475569]/30',
    borderClass: 'border-l-4 border-l-[#475569]',
    dotClass: 'bg-[#475569]',
  },
];

const QUICK_TAG_SUGGESTIONS = [
  'Bar & Bevande',
  'Cucina & Spesa',
  'Utenze & Bollette',
  'Manutenzione',
  'Eventi',
  'Pulizia',
  'Attrezzature',
  'Mutualismo',
];

function getColorMeta(hex?: string): ColorOption | null {
  if (!hex) return null;
  const upper = hex.toUpperCase();
  return COLOR_OPTIONS.find((c) => c.hex.toUpperCase() === upper) || COLOR_OPTIONS[0];
}

const TagBadge: React.FC<{ label?: string; color?: string }> = ({ label, color }) => {
  const cleanLabel = label?.trim() || '';
  const meta = getColorMeta(color);
  if (!cleanLabel && !meta) return null;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-medium rounded-md border ${
        meta ? meta.badgeClass : 'bg-canvas text-ink-muted border-line'
      }`}
    >
      {meta && <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`} />}
      <span>{cleanLabel || meta?.label}</span>
    </span>
  );
};

const TagColorEditor: React.FC<{
  tagLabel: string;
  tagColor: string;
  onLabelChange: (v: string) => void;
  onColorChange: (v: string) => void;
  compact?: boolean;
}> = ({ tagLabel, tagColor, onLabelChange, onColorChange, compact = false }) => {
  return (
    <div className={`space-y-2 ${compact ? '' : 'p-3 rounded-lg bg-canvas/70 border border-line/80'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[160px]">
          <Tag className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            maxLength={40}
            value={tagLabel}
            onChange={(e) => onLabelChange(e.target.value)}
            placeholder="Etichetta personalizzata (es. Bar, Spesa, Utenze...)"
            className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-surface border border-line rounded-lg text-ink"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Colore etichetta">
          {COLOR_OPTIONS.map((c) => {
            const active = tagColor.toUpperCase() === c.hex.toUpperCase();
            return (
              <button
                key={c.hex}
                type="button"
                title={c.label}
                aria-label={`Colore ${c.label}`}
                onClick={() => onColorChange(active ? '' : c.hex)}
                className={`w-5 h-5 rounded-full transition-transform ${c.swatchClass} ${
                  active ? 'ring-2 ring-offset-2 ring-ink scale-110' : 'opacity-80 hover:opacity-100 hover:scale-105'
                }`}
              />
            );
          })}
          {tagColor && (
            <button
              type="button"
              onClick={() => onColorChange('')}
              className="text-[11px] text-ink-muted hover:text-ink px-1.5 py-0.5 rounded border border-line bg-surface"
            >
              Nessuno
            </button>
          )}
        </div>
      </div>

      {!compact && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] uppercase tracking-wider text-ink-muted font-semibold mr-1">
            Rapide:
          </span>
          {QUICK_TAG_SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onLabelChange(s)}
              className={`px-2 py-0.5 text-[11px] rounded-md border transition-colors ${
                tagLabel === s
                  ? 'border-brand bg-brand/10 text-brand font-medium'
                  : 'border-line bg-surface text-ink-muted hover:text-ink'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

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
  members,
  cashEntries,
  reimbursements,
  shoppingItems,
  gasCatalog,
  gasOrders,
  courses,
  onNotify,
}) => {
  const [tab, setTab] = useState<EcoTab>('primanota');
  const [fundFilter, setFundFilter] = useState<FundId | 'all'>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');

  // --- Prima Nota create + edit state ---
  const [entryFund, setEntryFund] = useState<FundId>('taverna');
  const [entryType, setEntryType] = useState<'entrata' | 'uscita'>('uscita');
  const [entryAmount, setEntryAmount] = useState('');
  const [entryDesc, setEntryDesc] = useState('');
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [entryTagLabel, setEntryTagLabel] = useState('');
  const [entryTagColor, setEntryTagColor] = useState('');

  const [editingCashId, setEditingCashId] = useState<string | null>(null);
  const [editCashDraft, setEditCashDraft] = useState<{
    fund: FundId;
    entryType: 'entrata' | 'uscita' | 'chiusura_serata';
    amount: string;
    electronicAmount: string;
    floatAmount: string;
    description: string;
    date: string;
    tagLabel: string;
    tagColor: string;
  } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // --- Prossime cose da comprare & Chi mette cosa ---
  const [shopName, setShopName] = useState('');
  const [shopQty, setShopQty] = useState('');
  const [shopCost, setShopCost] = useState('');
  const [shopFund, setShopFund] = useState<FundId>('taverna');
  const [shopBuyer, setShopBuyer] = useState('');
  const [shopNotes, setShopNotes] = useState('');
  const [shopTagLabel, setShopTagLabel] = useState('');
  const [shopTagColor, setShopTagColor] = useState('');
  const [shopInitialContributors, setShopInitialContributors] = useState<ShoppingContributor[]>([]);
  const [newInitContribName, setNewInitContribName] = useState('');
  const [newInitContribAmount, setNewInitContribAmount] = useState('');

  const [editingShopId, setEditingShopId] = useState<string | null>(null);
  const [editShopDraft, setEditShopDraft] = useState<{
    name: string;
    quantityNote: string;
    estimatedCost: string;
    fund: FundId;
    buyerName: string;
    notes: string;
    status: 'da_comprare' | 'acquistato';
    tagLabel: string;
    tagColor: string;
  } | null>(null);
  const [addingContribItemId, setAddingContribItemId] = useState<string | null>(null);
  const [contribNameDraft, setContribNameDraft] = useState('');
  const [contribAmountDraft, setContribAmountDraft] = useState('');

  // --- Guided Evening Cash Closing ---
  const [closeFund, setCloseFund] = useState<FundId>('taverna');
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [electronicCash, setElectronicCash] = useState('0');
  const [floatCash, setFloatCash] = useState('0');
  const [closeNote, setCloseNote] = useState('');
  const [closeTagLabel, setCloseTagLabel] = useState('');
  const [closeTagColor, setCloseTagColor] = useState('');

  // --- Reimbursements create + edit state ---
  const [reimbTitle, setReimbTitle] = useState('');
  const [reimbAmount, setReimbAmount] = useState('');
  const [reimbFund, setReimbFund] = useState<FundId>('taverna');
  const [reimbNote, setReimbNote] = useState('');
  const [reimbPreview, setReimbPreview] = useState('');
  const [reimbTagLabel, setReimbTagLabel] = useState('');
  const [reimbTagColor, setReimbTagColor] = useState('');

  const [editingReimbId, setEditingReimbId] = useState<string | null>(null);
  const [editReimbDraft, setEditReimbDraft] = useState<{
    title: string;
    amount: string;
    fund: FundId;
    date: string;
    receiptNote: string;
    status: 'da_rimborsare' | 'rimborsata';
    tagLabel: string;
    tagColor: string;
  } | null>(null);

  // --- GAS catalog create + edit & order forms ---
  const [gasProducer, setGasProducer] = useState('');
  const [gasProdName, setGasProdName] = useState('');
  const [gasUnit, setGasUnit] = useState('kg');
  const [gasPrice, setGasPrice] = useState('');
  const [gasDelivery, setGasDelivery] = useState(() => new Date().toISOString().slice(0, 10));
  const [gasTagLabel, setGasTagLabel] = useState('');
  const [gasTagColor, setGasTagColor] = useState('');
  const [orderQtyMap, setOrderQtyMap] = useState<Record<string, string>>({});

  const [editingGasId, setEditingGasId] = useState<string | null>(null);
  const [editGasDraft, setEditGasDraft] = useState<{
    producer: string;
    productName: string;
    unit: string;
    price: string;
    deliveryDate: string;
    tagLabel: string;
    tagColor: string;
  } | null>(null);

  // --- Courses form create + edit & attendance roster ---
  const [courseTitle, setCourseTitle] = useState('');
  const [courseTeacher, setCourseTeacher] = useState('');
  const [courseSchedule, setCourseSchedule] = useState('');
  const [courseSpace, setCourseSpace] = useState<SpaceId>('sala_corsi');
  const [courseFee, setCourseFee] = useState('');
  const [courseTagLabel, setCourseTagLabel] = useState('');
  const [courseTagColor, setCourseTagColor] = useState('');
  const [expandedCourseId, setExpandedCourseId] = useState<string | null>(null);
  const [newParticipantName, setNewParticipantName] = useState('');
  const [newParticipantContact, setNewParticipantContact] = useState('');
  const [newSessionDate, setNewSessionDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newSessionTopic, setNewSessionTopic] = useState('');

  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [editCourseDraft, setEditCourseDraft] = useState<{
    title: string;
    teacherName: string;
    schedule: string;
    spaceId: SpaceId;
    suggestedFee: string;
    status: 'attivo' | 'pausa' | 'concluso';
    tagLabel: string;
    tagColor: string;
  } | null>(null);

  // Suggested member names for "Chi compra / Chi mette"
  const memberNameOptions = useMemo(() => {
    const set = new Set<string>();
    if (userName) set.add(userName);
    members.forEach((m) => {
      if (m.displayName) set.add(m.displayName);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [members, userName]);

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

  // Distinct labels used in cash entries for quick filtering
  const availableCashTags = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of cashEntries) {
      const lbl = c.tagLabel?.trim();
      if (lbl) {
        if (!map.has(lbl)) map.set(lbl, c.tagColor || '');
      }
    }
    return Array.from(map.entries());
  }, [cashEntries]);

  const visibleEntries = useMemo(
    () =>
      cashEntries
        .filter((e) => (fundFilter === 'all' ? true : e.fund === fundFilter))
        .filter((e) => (tagFilter === 'all' ? true : (e.tagLabel?.trim() || '') === tagFilter))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [cashEntries, fundFilter, tagFilter]
  );

  // Shopping summary ("Prossime cose da comprare & Chi mette cosa")
  const shoppingStats = useMemo(() => {
    const pending = shoppingItems.filter((s) => s.status === 'da_comprare');
    const bought = shoppingItems.filter((s) => s.status === 'acquistato');
    const totalEstimated = pending.reduce((sum, s) => sum + (s.estimatedCost || 0), 0);
    const totalPledged = pending.reduce(
      (sum, s) => sum + (s.contributors || []).reduce((cs, c) => cs + (c.amount || 0), 0),
      0
    );
    const byPersonMap = new Map<string, { name: string; total: number; paid: number; itemsCount: number }>();
    for (const item of pending) {
      for (const c of item.contributors || []) {
        const key = c.name.trim().toLowerCase();
        if (!key) continue;
        const curr = byPersonMap.get(key) || { name: c.name.trim(), total: 0, paid: 0, itemsCount: 0 };
        curr.total += c.amount || 0;
        if (c.paid) curr.paid += c.amount || 0;
        curr.itemsCount += 1;
        byPersonMap.set(key, curr);
      }
    }
    return {
      pending,
      bought,
      totalEstimated,
      totalPledged,
      remaining: Math.max(0, totalEstimated - totalPledged),
      byPerson: Array.from(byPersonMap.values()).sort((a, b) => b.total - a.total),
    };
  }, [shoppingItems]);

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

  // --- Handlers: Prima Nota ---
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
        tagLabel: entryTagLabel.trim().slice(0, 40),
        tagColor: entryTagColor,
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
      setEntryTagLabel('');
      setEntryTagColor('');
      onNotify('Movimento registrato in Prima Nota.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `cashEntries/${id}`);
    }
  };

  const startEditCash = (c: CashEntry) => {
    setEditingCashId(c.id);
    setEditCashDraft({
      fund: c.fund,
      entryType: c.entryType,
      amount: String(c.amount),
      electronicAmount: String(c.electronicAmount || 0),
      floatAmount: String(c.floatAmount || 0),
      description: c.description,
      date: c.date,
      tagLabel: c.tagLabel || '',
      tagColor: c.tagColor || '',
    });
  };

  const handleSaveCashEdit = async (entryId: string) => {
    if (!editCashDraft) return;
    const parsedAmount = Number(editCashDraft.amount);
    if (Number.isNaN(parsedAmount) || !editCashDraft.description.trim()) return;
    try {
      await updateDoc(doc(db, 'cashEntries', entryId), {
        fund: editCashDraft.fund,
        entryType: editCashDraft.entryType,
        amount: editCashDraft.entryType === 'chiusura_serata' ? parsedAmount : Math.abs(parsedAmount),
        electronicAmount: Math.max(0, Number(editCashDraft.electronicAmount) || 0),
        floatAmount: Math.max(0, Number(editCashDraft.floatAmount) || 0),
        description: editCashDraft.description.trim().slice(0, 200),
        date: editCashDraft.date || new Date().toISOString().slice(0, 10),
        tagLabel: editCashDraft.tagLabel.trim().slice(0, 40),
        tagColor: editCashDraft.tagColor,
        updatedAt: serverTimestamp(),
      });
      setEditingCashId(null);
      setEditCashDraft(null);
      onNotify('Movimento aggiornato.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `cashEntries/${entryId}`);
    }
  };

  const handleDeleteCashEntry = async (entryId: string) => {
    try {
      await deleteDoc(doc(db, 'cashEntries', entryId));
      setConfirmDeleteId(null);
      if (editingCashId === entryId) {
        setEditingCashId(null);
        setEditCashDraft(null);
      }
      onNotify('Movimento eliminato dalla Prima Nota.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `cashEntries/${entryId}`);
    }
  };

  // --- Handlers: Prossime cose da comprare & Chi mette cosa ---
  const handleAddInitialContributor = () => {
    const name = newInitContribName.trim().slice(0, 60);
    if (!name) return;
    const amount = Math.max(0, Number(newInitContribAmount) || 0);
    setShopInitialContributors((prev) => [
      ...prev,
      { id: makeSafeId('cnt'), name, amount, paid: false },
    ]);
    setNewInitContribName('');
    setNewInitContribAmount('');
  };

  const handleAddShoppingItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shopName.trim()) return;
    const id = makeSafeId('shop');
    const est = Math.max(0, Number(shopCost) || 0);
    try {
      await setDoc(doc(db, 'shoppingItems', id), {
        name: shopName.trim().slice(0, 140),
        quantityNote: shopQty.trim().slice(0, 60),
        estimatedCost: est,
        fund: shopFund,
        tagLabel: shopTagLabel.trim().slice(0, 40),
        tagColor: shopTagColor,
        buyerName: shopBuyer.trim().slice(0, 80),
        contributors: shopInitialContributors,
        notes: shopNotes.trim().slice(0, 300),
        status: 'da_comprare',
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setShopName('');
      setShopQty('');
      setShopCost('');
      setShopBuyer('');
      setShopNotes('');
      setShopTagLabel('');
      setShopTagColor('');
      setShopInitialContributors([]);
      onNotify('Voce aggiunta alle prossime cose da comprare.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `shoppingItems/${id}`);
    }
  };

  const startEditShop = (item: ShoppingItem) => {
    setEditingShopId(item.id);
    setEditShopDraft({
      name: item.name,
      quantityNote: item.quantityNote,
      estimatedCost: String(item.estimatedCost || 0),
      fund: item.fund,
      buyerName: item.buyerName,
      notes: item.notes,
      status: item.status,
      tagLabel: item.tagLabel || '',
      tagColor: item.tagColor || '',
    });
  };

  const handleSaveShopEdit = async (itemId: string) => {
    if (!editShopDraft || !editShopDraft.name.trim()) return;
    try {
      await updateDoc(doc(db, 'shoppingItems', itemId), {
        name: editShopDraft.name.trim().slice(0, 140),
        quantityNote: editShopDraft.quantityNote.trim().slice(0, 60),
        estimatedCost: Math.max(0, Number(editShopDraft.estimatedCost) || 0),
        fund: editShopDraft.fund,
        buyerName: editShopDraft.buyerName.trim().slice(0, 80),
        notes: editShopDraft.notes.trim().slice(0, 300),
        status: editShopDraft.status,
        tagLabel: editShopDraft.tagLabel.trim().slice(0, 40),
        tagColor: editShopDraft.tagColor,
        updatedAt: serverTimestamp(),
      });
      setEditingShopId(null);
      setEditShopDraft(null);
      onNotify('Voce spesa aggiornata.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `shoppingItems/${itemId}`);
    }
  };

  const handleAddContributorToItem = async (item: ShoppingItem, nameRaw: string, amountRaw: string) => {
    const cleanName = nameRaw.trim().slice(0, 60);
    if (!cleanName) return;
    const amount = Math.max(0, Number(amountRaw) || 0);
    const nextContributors: ShoppingContributor[] = [
      ...(item.contributors || []),
      { id: makeSafeId('cnt'), name: cleanName, amount, paid: false },
    ];
    try {
      await updateDoc(doc(db, 'shoppingItems', item.id), {
        contributors: nextContributors,
        updatedAt: serverTimestamp(),
      });
      setContribNameDraft('');
      setContribAmountDraft('');
      setAddingContribItemId(null);
      onNotify(`${cleanName} aggiunto a "${item.name}".`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `shoppingItems/${item.id}`);
    }
  };

  const handleToggleContributorPaid = async (item: ShoppingItem, contribId: string) => {
    const nextContributors = (item.contributors || []).map((c) =>
      c.id === contribId ? { ...c, paid: !c.paid } : c
    );
    try {
      await updateDoc(doc(db, 'shoppingItems', item.id), {
        contributors: nextContributors,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `shoppingItems/${item.id}`);
    }
  };

  const handleRemoveContributor = async (item: ShoppingItem, contribId: string) => {
    const nextContributors = (item.contributors || []).filter((c) => c.id !== contribId);
    try {
      await updateDoc(doc(db, 'shoppingItems', item.id), {
        contributors: nextContributors,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `shoppingItems/${item.id}`);
    }
  };

  const handleConvertShopToCash = async (item: ShoppingItem) => {
    const amount = item.estimatedCost > 0 ? item.estimatedCost : 0;
    try {
      await updateDoc(doc(db, 'shoppingItems', item.id), {
        status: 'acquistato',
        buyerName: item.buyerName || userName,
        updatedAt: serverTimestamp(),
      });
      if (amount > 0) {
        const cashId = makeSafeId('cash');
        await setDoc(doc(db, 'cashEntries', cashId), {
          fund: item.fund,
          entryType: 'uscita',
          amount,
          electronicAmount: 0,
          floatAmount: 0,
          description: `Acquisto: ${item.name}${item.quantityNote ? ` (${item.quantityNote})` : ''}`.slice(0, 200),
          date: new Date().toISOString().slice(0, 10),
          reimbursedFromId: '',
          tagLabel: (item.tagLabel || '').slice(0, 40),
          tagColor: item.tagColor || '',
          createdByName: userName.slice(0, 80),
          workspaceId: WORKSPACE_ID,
          createdBy: userUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        onNotify(`"${item.name}" segnato acquistato e registrato in Prima Nota (${formatEuro(amount)}).`);
      } else {
        onNotify(`"${item.name}" segnato come acquistato.`);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `shoppingItems/${item.id}`);
    }
  };

  const handleDeleteShoppingItem = async (itemId: string) => {
    try {
      await deleteDoc(doc(db, 'shoppingItems', itemId));
      setConfirmDeleteId(null);
      onNotify('Voce rimossa dalla lista spesa.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `shoppingItems/${itemId}`);
    }
  };

  // --- Handlers: Chiusura Serata ---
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
        description: closeNote.trim().slice(0, 200) || `Chiusura serata ${getFundLabel(closeFund)}`,
        date: today,
        reimbursedFromId: '',
        tagLabel: closeTagLabel.trim().slice(0, 40),
        tagColor: closeTagColor,
        createdByName: userName.slice(0, 80),
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setCounts({});
      setElectronicCash('0');
      setFloatCash('0');
      setCloseNote('');
      setCloseTagLabel('');
      setCloseTagColor('');
      onNotify(`Chiusura serata registrata: netto ${formatEuro(netEveningRevenue)}.`);
      setTab('primanota');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `cashEntries/${id}`);
    }
  };

  // --- Handlers: Rimborsi ---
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
        tagLabel: reimbTagLabel.trim().slice(0, 40),
        tagColor: reimbTagColor,
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setReimbTitle('');
      setReimbAmount('');
      setReimbNote('');
      setReimbPreview('');
      setReimbTagLabel('');
      setReimbTagColor('');
      onNotify('Richiesta di rimborso inserita in coda.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `reimbursements/${id}`);
    }
  };

  const startEditReimb = (r: ReimbursementItem) => {
    setEditingReimbId(r.id);
    setEditReimbDraft({
      title: r.title,
      amount: String(r.amount),
      fund: r.fund,
      date: r.date,
      receiptNote: r.receiptNote,
      status: r.status,
      tagLabel: r.tagLabel || '',
      tagColor: r.tagColor || '',
    });
  };

  const handleSaveReimbEdit = async (reimbId: string) => {
    if (!editReimbDraft || !editReimbDraft.title.trim()) return;
    const amount = Math.abs(Number(editReimbDraft.amount));
    if (!amount) return;
    try {
      await updateDoc(doc(db, 'reimbursements', reimbId), {
        title: editReimbDraft.title.trim().slice(0, 140),
        amount,
        fund: editReimbDraft.fund,
        date: editReimbDraft.date || new Date().toISOString().slice(0, 10),
        receiptNote: editReimbDraft.receiptNote.trim().slice(0, 240),
        status: editReimbDraft.status,
        tagLabel: editReimbDraft.tagLabel.trim().slice(0, 40),
        tagColor: editReimbDraft.tagColor,
        updatedAt: serverTimestamp(),
      });
      setEditingReimbId(null);
      setEditReimbDraft(null);
      onNotify('Rimborso aggiornato.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `reimbursements/${reimbId}`);
    }
  };

  const handleDeleteReimbursement = async (reimbId: string) => {
    try {
      await deleteDoc(doc(db, 'reimbursements', reimbId));
      setConfirmDeleteId(null);
      onNotify('Rimborso eliminato.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `reimbursements/${reimbId}`);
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
        tagLabel: (r.tagLabel || 'Rimborso').slice(0, 40),
        tagColor: r.tagColor || '#D97706',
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

  // --- Handlers: GAS ---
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
        tagLabel: gasTagLabel.trim().slice(0, 40),
        tagColor: gasTagColor,
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setGasProdName('');
      setGasPrice('');
      setGasTagLabel('');
      setGasTagColor('');
      onNotify('Prodotto aggiunto al listino GAS.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `gasCatalog/${id}`);
    }
  };

  const handleSaveGasEdit = async (productId: string) => {
    if (!editGasDraft || !editGasDraft.productName.trim() || !editGasDraft.producer.trim()) return;
    const price = Math.max(0, Number(editGasDraft.price) || 0);
    try {
      await updateDoc(doc(db, 'gasCatalog', productId), {
        producer: editGasDraft.producer.trim().slice(0, 100),
        productName: editGasDraft.productName.trim().slice(0, 120),
        unit: editGasDraft.unit.trim().slice(0, 30) || 'pz',
        price,
        deliveryDate: editGasDraft.deliveryDate || new Date().toISOString().slice(0, 10),
        tagLabel: editGasDraft.tagLabel.trim().slice(0, 40),
        tagColor: editGasDraft.tagColor,
        updatedAt: serverTimestamp(),
      });
      setEditingGasId(null);
      setEditGasDraft(null);
      onNotify('Prodotto GAS aggiornato.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `gasCatalog/${productId}`);
    }
  };

  const handleDeleteGasProduct = async (productId: string) => {
    try {
      await deleteDoc(doc(db, 'gasCatalog', productId));
      setConfirmDeleteId(null);
      onNotify('Prodotto GAS eliminato.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `gasCatalog/${productId}`);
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

  // --- Handlers: Courses ---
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
        tagLabel: courseTagLabel.trim().slice(0, 40),
        tagColor: courseTagColor,
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setCourseTitle('');
      setCourseTeacher('');
      setCourseSchedule('');
      setCourseFee('');
      setCourseTagLabel('');
      setCourseTagColor('');
      onNotify('Corso aggiunto al registro sottoscrizioni.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `courses/${id}`);
    }
  };

  const handleSaveCourseEdit = async (courseId: string) => {
    if (!editCourseDraft || !editCourseDraft.title.trim()) return;
    try {
      await updateDoc(doc(db, 'courses', courseId), {
        title: editCourseDraft.title.trim().slice(0, 120),
        teacherName: editCourseDraft.teacherName.trim().slice(0, 80) || userName,
        schedule: editCourseDraft.schedule.trim().slice(0, 80) || 'Da definire',
        spaceId: editCourseDraft.spaceId,
        suggestedFee: Math.max(0, Number(editCourseDraft.suggestedFee) || 0),
        status: editCourseDraft.status,
        tagLabel: editCourseDraft.tagLabel.trim().slice(0, 40),
        tagColor: editCourseDraft.tagColor,
        updatedAt: serverTimestamp(),
      });
      setEditingCourseId(null);
      setEditCourseDraft(null);
      onNotify('Corso aggiornato.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `courses/${courseId}`);
    }
  };

  const handleDeleteCourse = async (courseId: string) => {
    try {
      await deleteDoc(doc(db, 'courses', courseId));
      setConfirmDeleteId(null);
      onNotify('Corso eliminato.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `courses/${courseId}`);
    }
  };

  return (
    <div className="space-y-6">
      <datalist id="collective-members-list">
        {memberNameOptions.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>

      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            Casse, Spese, Da Comprare & GAS
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Tutte le spese e le voci sono modificabili con etichette e colori, più la lista condivisa delle prossime cose da comprare e chi mette cosa.
          </p>
        </div>

        <div className="w-full sm:w-auto flex items-center gap-1 p-1 bg-line/45 rounded-lg overflow-x-auto no-scrollbar">
          {(
            [
              ['primanota', `Prima Nota (${cashEntries.length})`],
              ['spesa', `Da Comprare (${shoppingStats.pending.length})`],
              ['rimborsi', `Rimborsi (${reimbursements.filter((r) => r.status === 'da_rimborsare').length})`],
              ['chiusura', 'Chiusura Serata'],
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

      {/* TAB 1: PRIMA NOTA (Tutte le spese e movimenti modificabili con etichette e colori) */}
      {tab === 'primanota' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddCashEntry}
            className="bg-surface border border-line rounded-xl p-4 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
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
                <option value="uscita">Uscita / Spesa (-)</option>
                <option value="entrata">Entrata (+)</option>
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
                placeholder="Causale spesa o entrata..."
                className="px-3 py-2 text-sm border border-line rounded-lg"
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90 whitespace-nowrap"
              >
                Registra movimento
              </button>
            </div>

            <TagColorEditor
              tagLabel={entryTagLabel}
              tagColor={entryTagColor}
              onLabelChange={setEntryTagLabel}
              onColorChange={setEntryTagColor}
            />
          </form>

          {/* Tag Filter Strip */}
          {availableCashTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-ink-muted mr-1">Filtra per etichetta:</span>
              <button
                type="button"
                onClick={() => setTagFilter('all')}
                className={`px-2.5 py-1 text-xs rounded-md border ${
                  tagFilter === 'all'
                    ? 'bg-brand text-brand-ink border-brand font-medium'
                    : 'bg-surface border-line text-ink-muted hover:text-ink'
                }`}
              >
                Tutte
              </button>
              {availableCashTags.map(([lbl, col]) => {
                const meta = getColorMeta(col);
                const active = tagFilter === lbl;
                return (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => setTagFilter(active ? 'all' : lbl)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md border ${
                      active
                        ? 'ring-2 ring-brand border-brand bg-surface text-ink font-semibold'
                        : meta
                          ? meta.badgeClass
                          : 'bg-surface border-line text-ink-muted hover:text-ink'
                    }`}
                  >
                    {meta && <span className={`w-2 h-2 rounded-full ${meta.dotClass}`} />}
                    {lbl}
                  </button>
                );
              })}
            </div>
          )}

          <div className="bg-surface border border-line rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-line flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink-muted">
                Movimenti Prima Nota ({visibleEntries.length})
                {fundFilter !== 'all' ? ` · Cassa: ${getFundLabel(fundFilter)}` : ''}
                {tagFilter !== 'all' ? ` · Etichetta: ${tagFilter}` : ''}
              </span>
              <div className="flex items-center gap-3">
                {(fundFilter !== 'all' || tagFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setFundFilter('all');
                      setTagFilter('all');
                    }}
                    className="text-xs text-ink-muted hover:text-ink underline"
                  >
                    Mostra tutti
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => exportCashCsv(visibleEntries)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline"
                >
                  <Download className="w-3.5 h-3.5" />
                  Esporta CSV
                </button>
              </div>
            </div>

            {visibleEntries.length === 0 ? (
              <div className="py-10 px-4 text-center text-sm text-ink-muted">
                Nessun movimento registrato. Inserisci la prima spesa o entrata qui sopra.
              </div>
            ) : (
              <div className="divide-y divide-line/60">
                {visibleEntries.map((c) => {
                  const isOut = c.entryType === 'uscita';
                  const colorMeta = getColorMeta(c.tagColor);
                  const isEditing = editingCashId === c.id && editCashDraft;
                  return (
                    <div
                      key={c.id}
                      className={`p-4 transition-colors hover:bg-canvas/60 ${colorMeta ? colorMeta.borderClass : ''}`}
                    >
                      {isEditing ? (
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                            <select
                              value={editCashDraft.fund}
                              onChange={(e) =>
                                setEditCashDraft({ ...editCashDraft, fund: e.target.value as FundId })
                              }
                              className="px-2.5 py-1.5 text-xs border border-line rounded-lg bg-surface"
                            >
                              {FUNDS.map((f) => (
                                <option key={f.id} value={f.id}>
                                  {getFundLabel(f.id)}
                                </option>
                              ))}
                            </select>
                            <select
                              value={editCashDraft.entryType}
                              onChange={(e) =>
                                setEditCashDraft({
                                  ...editCashDraft,
                                  entryType: e.target.value as 'entrata' | 'uscita' | 'chiusura_serata',
                                })
                              }
                              className="px-2.5 py-1.5 text-xs border border-line rounded-lg bg-surface"
                            >
                              <option value="uscita">Uscita (-)</option>
                              <option value="entrata">Entrata (+)</option>
                              <option value="chiusura_serata">Chiusura Serata</option>
                            </select>
                            <input
                              type="number"
                              step="0.01"
                              value={editCashDraft.amount}
                              onChange={(e) =>
                                setEditCashDraft({ ...editCashDraft, amount: e.target.value })
                              }
                              placeholder="Importo €"
                              className="px-2.5 py-1.5 text-xs font-mono border border-line rounded-lg bg-surface"
                            />
                            <input
                              type="date"
                              value={editCashDraft.date}
                              onChange={(e) =>
                                setEditCashDraft({ ...editCashDraft, date: e.target.value })
                              }
                              className="px-2.5 py-1.5 text-xs font-mono border border-line rounded-lg bg-surface"
                            />
                            <input
                              type="text"
                              value={editCashDraft.description}
                              onChange={(e) =>
                                setEditCashDraft({ ...editCashDraft, description: e.target.value })
                              }
                              placeholder="Descrizione..."
                              className="px-2.5 py-1.5 text-xs border border-line rounded-lg bg-surface"
                            />
                          </div>

                          {editCashDraft.entryType === 'chiusura_serata' && (
                            <div className="grid grid-cols-2 gap-2.5 max-w-md">
                              <input
                                type="number"
                                step="0.01"
                                value={editCashDraft.electronicAmount}
                                onChange={(e) =>
                                  setEditCashDraft({ ...editCashDraft, electronicAmount: e.target.value })
                                }
                                placeholder="POS/Elettronico €"
                                className="px-2.5 py-1.5 text-xs font-mono border border-line rounded-lg bg-surface"
                              />
                              <input
                                type="number"
                                step="0.01"
                                value={editCashDraft.floatAmount}
                                onChange={(e) =>
                                  setEditCashDraft({ ...editCashDraft, floatAmount: e.target.value })
                                }
                                placeholder="Fondo cassa €"
                                className="px-2.5 py-1.5 text-xs font-mono border border-line rounded-lg bg-surface"
                              />
                            </div>
                          )}

                          <TagColorEditor
                            tagLabel={editCashDraft.tagLabel}
                            tagColor={editCashDraft.tagColor}
                            onLabelChange={(v) => setEditCashDraft({ ...editCashDraft, tagLabel: v })}
                            onColorChange={(v) => setEditCashDraft({ ...editCashDraft, tagColor: v })}
                          />

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleSaveCashEdit(c.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Salva modifiche
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCashId(null);
                                setEditCashDraft(null);
                              }}
                              className="px-3 py-1.5 text-xs text-ink-muted border border-line rounded-lg hover:text-ink"
                            >
                              Annulla
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-medium text-ink">{c.description}</span>
                              <TagBadge label={c.tagLabel} color={c.tagColor} />
                            </div>
                            <div className="text-xs text-ink-muted font-mono tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span>{c.date}</span>
                              <span>·</span>
                              <span className="font-sans text-ink">{getFundLabel(c.fund)}</span>
                              <span>·</span>
                              <span className="font-sans">{c.createdByName}</span>
                              {c.entryType === 'chiusura_serata' && (
                                <>
                                  <span>·</span>
                                  <span>
                                    POS {formatEuro(c.electronicAmount)} / Fondo {formatEuro(c.floatAmount)}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0">
                            <span
                              className={`text-base font-mono tabular-nums font-semibold ${
                                isOut ? 'text-danger' : 'text-accent'
                              }`}
                            >
                              {isOut ? '-' : '+'}
                              {formatEuro(Math.abs(c.amount))}
                            </span>

                            <button
                              type="button"
                              onClick={() => startEditCash(c)}
                              title="Modifica spesa, etichetta o colore"
                              aria-label="Modifica movimento"
                              className="p-1.5 rounded-lg border border-line text-ink-muted hover:text-ink hover:border-brand bg-surface"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>

                            {confirmDeleteId === `cash:${c.id}` ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCashEntry(c.id)}
                                  className="px-2 py-1 text-[11px] font-semibold text-white bg-danger rounded-md"
                                >
                                  Elimina
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-1.5 py-1 text-[11px] text-ink-muted"
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(`cash:${c.id}`)}
                                title="Elimina movimento"
                                aria-label="Elimina movimento"
                                className="p-1.5 rounded-lg border border-line text-ink-muted hover:text-danger hover:border-danger/40 bg-surface"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: PROSSIME COSE DA COMPRARE & CHI METTE COSA */}
      {tab === 'spesa' && (
        <div className="space-y-5">
          {/* Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-surface border border-line rounded-xl p-4">
              <div className="text-xs text-ink-muted">Prossimi acquisti stimati ({shoppingStats.pending.length})</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-ink mt-1">
                {formatEuro(shoppingStats.totalEstimated)}
              </div>
            </div>
            <div className="bg-surface border border-line rounded-xl p-4">
              <div className="text-xs text-ink-muted">Totale coperto / messo dai partecipanti</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-accent mt-1">
                {formatEuro(shoppingStats.totalPledged)}
              </div>
            </div>
            <div className="bg-surface border border-line rounded-xl p-4">
              <div className="text-xs text-ink-muted">Ancora da coprire</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-brand mt-1">
                {formatEuro(shoppingStats.remaining)}
              </div>
            </div>
          </div>

          {/* Chi mette quanto — Riepilogo rapido per persona */}
          {shoppingStats.byPerson.length > 0 && (
            <div className="bg-surface border border-line rounded-xl p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                <Users className="w-4 h-4 text-accent" />
                Riepilogo “Chi mette quanto” (acquisti in corso)
              </div>
              <div className="flex flex-wrap gap-2">
                {shoppingStats.byPerson.map((p) => (
                  <div
                    key={p.name}
                    className="px-3 py-1.5 rounded-lg bg-canvas border border-line text-xs flex items-center gap-2"
                  >
                    <span className="font-semibold text-ink">{p.name}</span>
                    <span className="font-mono tabular-nums text-brand font-semibold">
                      {formatEuro(p.total)}
                    </span>
                    <span className="text-[11px] text-ink-muted">
                      ({p.itemsCount} {p.itemsCount === 1 ? 'voce' : 'voci'}
                      {p.paid > 0 ? ` · già messi ${formatEuro(p.paid)}` : ''})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Create new shopping item form */}
          <form
            onSubmit={handleAddShoppingItem}
            className="bg-surface border border-line rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center gap-2">
              <ShoppingCart className="w-4 h-4 text-brand" />
              <h2 className="text-sm font-semibold text-ink">
                Aggiungi cosa da comprare & Chi mette cosa
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <input
                type="text"
                required
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder="Cosa comprare? (es. Detersivi, Cavi, Birra...)"
                className="lg:col-span-2 px-3 py-2 text-sm border border-line rounded-lg"
              />
              <input
                type="text"
                value={shopQty}
                onChange={(e) => setShopQty(e.target.value)}
                placeholder="Quantità (es. 2 casse, 5 kg)"
                className="px-3 py-2 text-sm border border-line rounded-lg"
              />
              <input
                type="number"
                step="0.01"
                min={0}
                value={shopCost}
                onChange={(e) => setShopCost(e.target.value)}
                placeholder="Costo stimato €"
                className="px-3 py-2 text-sm font-mono tabular-nums border border-line rounded-lg"
              />
              <select
                value={shopFund}
                onChange={(e) => setShopFund(e.target.value as FundId)}
                className="px-3 py-2 text-xs border border-line rounded-lg bg-surface"
              >
                {FUNDS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {getFundLabel(f.id)}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex gap-2">
                <input
                  type="text"
                  list="collective-members-list"
                  value={shopBuyer}
                  onChange={(e) => setShopBuyer(e.target.value)}
                  placeholder="Chi va a comprare / referente acquisto"
                  className="flex-1 px-3 py-2 text-xs border border-line rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => setShopBuyer(userName)}
                  className="px-3 py-2 text-xs font-medium text-accent border border-line rounded-lg hover:border-accent whitespace-nowrap"
                >
                  Compro io
                </button>
              </div>
              <input
                type="text"
                value={shopNotes}
                onChange={(e) => setShopNotes(e.target.value)}
                placeholder="Note / Negozio / Urgenza..."
                className="px-3 py-2 text-xs border border-line rounded-lg"
              />
            </div>

            {/* Initial "Chi mette cosa" contributors */}
            <div className="p-3 rounded-lg bg-canvas/70 border border-line/80 space-y-2.5">
              <div className="text-xs font-semibold text-ink flex items-center gap-1.5">
                <UserPlus className="w-3.5 h-3.5 text-brand" />
                Chi mette i soldi / anticipa (opzionale — modificabile anche dopo)
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  list="collective-members-list"
                  value={newInitContribName}
                  onChange={(e) => setNewInitContribName(e.target.value)}
                  placeholder="Nome persona..."
                  className="flex-1 min-w-[140px] px-2.5 py-1.5 text-xs bg-surface border border-line rounded-lg"
                />
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={newInitContribAmount}
                  onChange={(e) => setNewInitContribAmount(e.target.value)}
                  placeholder="Quota €"
                  className="w-28 px-2.5 py-1.5 text-xs font-mono bg-surface border border-line rounded-lg"
                />
                <button
                  type="button"
                  onClick={handleAddInitialContributor}
                  className="px-3 py-1.5 text-xs font-medium text-ink bg-surface border border-line rounded-lg hover:border-brand"
                >
                  + Aggiungi
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const amt = Math.max(0, Number(newInitContribAmount || shopCost) || 0);
                    setShopInitialContributors((prev) => [
                      ...prev,
                      { id: makeSafeId('cnt'), name: userName, amount: amt, paid: false },
                    ]);
                    setNewInitContribAmount('');
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-accent bg-surface border border-line rounded-lg hover:border-accent"
                >
                  + Metto io
                </button>
              </div>
              {shopInitialContributors.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {shopInitialContributors.map((c) => (
                    <span
                      key={c.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md bg-surface border border-line"
                    >
                      <span className="font-medium text-ink">{c.name}</span>
                      {c.amount > 0 && (
                        <span className="font-mono text-brand font-semibold">
                          {formatEuro(c.amount)}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setShopInitialContributors((prev) => prev.filter((x) => x.id !== c.id))
                        }
                        className="text-ink-muted hover:text-danger"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <TagColorEditor
              tagLabel={shopTagLabel}
              tagColor={shopTagColor}
              onLabelChange={setShopTagLabel}
              onColorChange={setShopTagColor}
            />

            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90"
              >
                <Plus className="w-3.5 h-3.5" />
                Aggiungi alla lista acquisti
              </button>
            </div>
          </form>

          {/* Pending Shopping Items List */}
          <div className="bg-surface border border-line rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-line flex items-center justify-between">
              <h3 className="text-sm font-semibold text-ink">
                Prossime cose da comprare ({shoppingStats.pending.length})
              </h3>
            </div>

            {shoppingStats.pending.length === 0 ? (
              <div className="p-8 text-center text-sm text-ink-muted">
                Nessuna cosa da comprare in lista. Aggiungi qui sopra i prossimi acquisti e chi contribuisce.
              </div>
            ) : (
              <div className="divide-y divide-line/60">
                {shoppingStats.pending.map((item) => {
                  const colorMeta = getColorMeta(item.tagColor);
                  const isEditing = editingShopId === item.id && editShopDraft;
                  const pledged = (item.contributors || []).reduce((s, c) => s + (c.amount || 0), 0);
                  return (
                    <div
                      key={item.id}
                      className={`p-4 space-y-3 ${colorMeta ? colorMeta.borderClass : ''}`}
                    >
                      {isEditing ? (
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                            <input
                              type="text"
                              value={editShopDraft.name}
                              onChange={(e) => setEditShopDraft({ ...editShopDraft, name: e.target.value })}
                              placeholder="Cosa comprare"
                              className="lg:col-span-2 px-2.5 py-1.5 text-xs border border-line rounded-lg bg-surface"
                            />
                            <input
                              type="text"
                              value={editShopDraft.quantityNote}
                              onChange={(e) =>
                                setEditShopDraft({ ...editShopDraft, quantityNote: e.target.value })
                              }
                              placeholder="Quantità"
                              className="px-2.5 py-1.5 text-xs border border-line rounded-lg bg-surface"
                            />
                            <input
                              type="number"
                              step="0.01"
                              min={0}
                              value={editShopDraft.estimatedCost}
                              onChange={(e) =>
                                setEditShopDraft({ ...editShopDraft, estimatedCost: e.target.value })
                              }
                              placeholder="Costo €"
                              className="px-2.5 py-1.5 text-xs font-mono border border-line rounded-lg bg-surface"
                            />
                            <select
                              value={editShopDraft.fund}
                              onChange={(e) =>
                                setEditShopDraft({ ...editShopDraft, fund: e.target.value as FundId })
                              }
                              className="px-2.5 py-1.5 text-xs border border-line rounded-lg bg-surface"
                            >
                              {FUNDS.map((f) => (
                                <option key={f.id} value={f.id}>
                                  {getFundLabel(f.id)}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <input
                              type="text"
                              list="collective-members-list"
                              value={editShopDraft.buyerName}
                              onChange={(e) =>
                                setEditShopDraft({ ...editShopDraft, buyerName: e.target.value })
                              }
                              placeholder="Chi compra"
                              className="px-2.5 py-1.5 text-xs border border-line rounded-lg bg-surface"
                            />
                            <input
                              type="text"
                              value={editShopDraft.notes}
                              onChange={(e) => setEditShopDraft({ ...editShopDraft, notes: e.target.value })}
                              placeholder="Note / Negozio"
                              className="px-2.5 py-1.5 text-xs border border-line rounded-lg bg-surface"
                            />
                          </div>
                          <TagColorEditor
                            tagLabel={editShopDraft.tagLabel}
                            tagColor={editShopDraft.tagColor}
                            onLabelChange={(v) => setEditShopDraft({ ...editShopDraft, tagLabel: v })}
                            onColorChange={(v) => setEditShopDraft({ ...editShopDraft, tagColor: v })}
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleSaveShopEdit(item.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-brand-ink bg-brand rounded-lg"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Salva modifiche
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingShopId(null);
                                setEditShopDraft(null);
                              }}
                              className="px-3 py-1.5 text-xs text-ink-muted border border-line rounded-lg"
                            >
                              Annulla
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="space-y-1 min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-ink">{item.name}</span>
                                {item.quantityNote && (
                                  <span className="text-xs px-2 py-0.5 rounded bg-canvas border border-line text-ink-muted">
                                    {item.quantityNote}
                                  </span>
                                )}
                                <TagBadge label={item.tagLabel} color={item.tagColor} />
                              </div>
                              <div className="text-xs text-ink-muted flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span>{getFundLabel(item.fund)}</span>
                                <span>·</span>
                                <span>
                                  Chi compra:{' '}
                                  <strong className="text-ink">
                                    {item.buyerName || 'Ancora nessuno'}
                                  </strong>
                                </span>
                                {!item.buyerName && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        await updateDoc(doc(db, 'shoppingItems', item.id), {
                                          buyerName: userName.slice(0, 80),
                                          updatedAt: serverTimestamp(),
                                        });
                                        onNotify(`Ti sei preso in carico l'acquisto di "${item.name}".`);
                                      } catch (err) {
                                        handleFirestoreError(err, OperationType.UPDATE, `shoppingItems/${item.id}`);
                                      }
                                    }}
                                    className="text-accent font-medium hover:underline"
                                  >
                                    (Compro io)
                                  </button>
                                )}
                                {item.notes && (
                                  <>
                                    <span>·</span>
                                    <span>{item.notes}</span>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <div className="text-right mr-1">
                                <div className="text-base font-mono tabular-nums font-semibold text-ink">
                                  {item.estimatedCost > 0 ? formatEuro(item.estimatedCost) : 'Da stimare'}
                                </div>
                                {item.estimatedCost > 0 && (
                                  <div className="text-[11px] font-mono text-ink-muted">
                                    Coperti {formatEuro(pledged)}
                                  </div>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() => handleConvertShopToCash(item)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-[#059669] rounded-lg hover:opacity-90 whitespace-nowrap"
                                title="Segna come acquistato (se ha un costo, registra automaticamente l'uscita in Prima Nota)"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Acquistato
                              </button>

                              <button
                                type="button"
                                onClick={() => startEditShop(item)}
                                title="Modifica voce, etichetta o colore"
                                className="p-1.5 rounded-lg border border-line text-ink-muted hover:text-ink hover:border-brand bg-surface"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>

                              {confirmDeleteId === `shop:${item.id}` ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteShoppingItem(item.id)}
                                    className="px-2 py-1 text-[11px] font-semibold text-white bg-danger rounded-md"
                                  >
                                    Elimina
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-1.5 py-1 text-[11px] text-ink-muted"
                                  >
                                    No
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(`shop:${item.id}`)}
                                  title="Elimina voce"
                                  className="p-1.5 rounded-lg border border-line text-ink-muted hover:text-danger hover:border-danger/40 bg-surface"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Chi mette cosa / Contributors strip */}
                          <div className="pt-2 border-t border-line/50 space-y-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[11px] font-semibold text-ink-muted mr-1">
                                Chi mette:
                              </span>
                              {(item.contributors || []).length === 0 ? (
                                <span className="text-xs text-ink-muted italic">
                                  Nessuno ancora assegnato
                                </span>
                              ) : (
                                (item.contributors || []).map((c) => (
                                  <span
                                    key={c.id}
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border ${
                                      c.paid
                                        ? 'bg-[#059669]/12 border-[#059669]/35 text-[#047857]'
                                        : 'bg-canvas border-line text-ink'
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => handleToggleContributorPaid(item, c.id)}
                                      title="Clicca per segnare già messo / da mettere"
                                      className="inline-flex items-center gap-1 font-medium"
                                    >
                                      <Check
                                        className={`w-3 h-3 ${c.paid ? 'opacity-100' : 'opacity-30'}`}
                                      />
                                      <span>{c.name}</span>
                                      {c.amount > 0 && (
                                        <span className="font-mono font-semibold">
                                          {formatEuro(c.amount)}
                                        </span>
                                      )}
                                      <span className="text-[10px] opacity-80">
                                        {c.paid ? '(messo)' : '(promesso)'}
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveContributor(item, c.id)}
                                      aria-label={`Rimuovi ${c.name}`}
                                      className="text-ink-muted hover:text-danger ml-0.5"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </span>
                                ))
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  if (addingContribItemId === item.id) {
                                    setAddingContribItemId(null);
                                  } else {
                                    setAddingContribItemId(item.id);
                                    setContribNameDraft(userName);
                                    const rem = Math.max(0, (item.estimatedCost || 0) - pledged);
                                    setContribAmountDraft(rem > 0 ? String(rem) : '');
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-accent border border-accent/35 rounded-lg hover:bg-accent/10"
                              >
                                <UserPlus className="w-3 h-3" />
                                + Chi mette
                              </button>
                            </div>

                            {addingContribItemId === item.id && (
                              <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-lg bg-canvas border border-line">
                                <input
                                  type="text"
                                  list="collective-members-list"
                                  value={contribNameDraft}
                                  onChange={(e) => setContribNameDraft(e.target.value)}
                                  placeholder="Nome persona..."
                                  className="flex-1 min-w-[130px] px-2.5 py-1.5 text-xs bg-surface border border-line rounded-md"
                                />
                                <input
                                  type="number"
                                  step="0.01"
                                  min={0}
                                  value={contribAmountDraft}
                                  onChange={(e) => setContribAmountDraft(e.target.value)}
                                  placeholder="Quota €"
                                  className="w-24 px-2.5 py-1.5 text-xs font-mono bg-surface border border-line rounded-md"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleAddContributorToItem(item, contribNameDraft, contribAmountDraft)
                                  }
                                  className="px-3 py-1.5 text-xs font-semibold text-brand-ink bg-brand rounded-md"
                                >
                                  Salva
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setAddingContribItemId(null)}
                                  className="px-2 py-1.5 text-xs text-ink-muted"
                                >
                                  Chiudi
                                </button>
                              </div>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Already Bought Archive */}
          {shoppingStats.bought.length > 0 && (
            <div className="bg-surface border border-line rounded-xl overflow-hidden">
              <div className="px-5 py-3 border-b border-line text-xs font-semibold text-ink-muted">
                Acquistati di recente ({shoppingStats.bought.length})
              </div>
              <div className="divide-y divide-line/60">
                {shoppingStats.bought.map((item) => (
                  <div
                    key={item.id}
                    className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
                      <span className="font-medium text-ink line-through opacity-75">{item.name}</span>
                      {item.quantityNote && <span className="text-ink-muted">({item.quantityNote})</span>}
                      <TagBadge label={item.tagLabel} color={item.tagColor} />
                      {item.buyerName && (
                        <span className="text-ink-muted">· Comprato da {item.buyerName}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {item.estimatedCost > 0 && (
                        <span className="font-mono text-ink-muted">{formatEuro(item.estimatedCost)}</span>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await updateDoc(doc(db, 'shoppingItems', item.id), {
                            status: 'da_comprare',
                            updatedAt: serverTimestamp(),
                          });
                        }}
                        className="px-2 py-1 text-[11px] border border-line rounded-md text-ink-muted hover:text-ink"
                      >
                        Rimetti da comprare
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteShoppingItem(item.id)}
                        className="p-1 text-ink-muted hover:text-danger"
                        title="Elimina"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: RIMBORSI (Modificabili + Etichette & Colori) */}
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
              placeholder="Cosa hai comprato? (es. Ghiaccio, detersivi, materiali)"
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

            <TagColorEditor
              tagLabel={reimbTagLabel}
              tagColor={reimbTagColor}
              onLabelChange={setReimbTagLabel}
              onColorChange={setReimbTagColor}
              compact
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
              reimbursements.map((r) => {
                const colorMeta = getColorMeta(r.tagColor);
                const isEditing = editingReimbId === r.id && editReimbDraft;
                return (
                  <div key={r.id} className={`p-4 ${colorMeta ? colorMeta.borderClass : ''}`}>
                    {isEditing ? (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            type="text"
                            value={editReimbDraft.title}
                            onChange={(e) =>
                              setEditReimbDraft({ ...editReimbDraft, title: e.target.value })
                            }
                            placeholder="Titolo spesa"
                            className="px-2.5 py-1.5 text-xs border border-line rounded-lg bg-surface"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="number"
                              step="0.01"
                              value={editReimbDraft.amount}
                              onChange={(e) =>
                                setEditReimbDraft({ ...editReimbDraft, amount: e.target.value })
                              }
                              placeholder="Importo €"
                              className="px-2.5 py-1.5 text-xs font-mono border border-line rounded-lg bg-surface"
                            />
                            <input
                              type="date"
                              value={editReimbDraft.date}
                              onChange={(e) =>
                                setEditReimbDraft({ ...editReimbDraft, date: e.target.value })
                              }
                              className="px-2.5 py-1.5 text-xs font-mono border border-line rounded-lg bg-surface"
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <select
                            value={editReimbDraft.fund}
                            onChange={(e) =>
                              setEditReimbDraft({ ...editReimbDraft, fund: e.target.value as FundId })
                            }
                            className="px-2.5 py-1.5 text-xs border border-line rounded-lg bg-surface"
                          >
                            {FUNDS.map((f) => (
                              <option key={f.id} value={f.id}>
                                {getFundLabel(f.id)}
                              </option>
                            ))}
                          </select>
                          <select
                            value={editReimbDraft.status}
                            onChange={(e) =>
                              setEditReimbDraft({
                                ...editReimbDraft,
                                status: e.target.value as 'da_rimborsare' | 'rimborsata',
                              })
                            }
                            className="px-2.5 py-1.5 text-xs border border-line rounded-lg bg-surface"
                          >
                            <option value="da_rimborsare">Da rimborsare</option>
                            <option value="rimborsata">Rimborsata</option>
                          </select>
                          <input
                            type="text"
                            value={editReimbDraft.receiptNote}
                            onChange={(e) =>
                              setEditReimbDraft({ ...editReimbDraft, receiptNote: e.target.value })
                            }
                            placeholder="Note rimborso"
                            className="px-2.5 py-1.5 text-xs border border-line rounded-lg bg-surface"
                          />
                        </div>
                        <TagColorEditor
                          tagLabel={editReimbDraft.tagLabel}
                          tagColor={editReimbDraft.tagColor}
                          onLabelChange={(v) => setEditReimbDraft({ ...editReimbDraft, tagLabel: v })}
                          onColorChange={(v) => setEditReimbDraft({ ...editReimbDraft, tagColor: v })}
                          compact
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleSaveReimbEdit(r.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-brand-ink bg-brand rounded-lg"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Salva modifiche
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingReimbId(null);
                              setEditReimbDraft(null);
                            }}
                            className="px-3 py-1.5 text-xs text-ink-muted border border-line rounded-lg"
                          >
                            Annulla
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="flex items-start gap-3">
                          {r.receiptPreviewUrl && (
                            <img
                              src={r.receiptPreviewUrl}
                              alt={`Scontrino ${r.title}`}
                              className="w-12 h-12 rounded-md border border-line object-cover shrink-0"
                            />
                          )}
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-medium text-ink">{r.title}</span>
                              <TagBadge label={r.tagLabel} color={r.tagColor} />
                            </div>
                            <div className="text-xs text-ink-muted font-mono tabular-nums">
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

                        <div className="flex items-center gap-2">
                          <span className="text-base font-semibold font-mono tabular-nums text-ink mr-1">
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
                          <button
                            type="button"
                            onClick={() => startEditReimb(r)}
                            title="Modifica rimborso, etichetta o colore"
                            className="p-1.5 rounded-lg border border-line text-ink-muted hover:text-ink hover:border-brand bg-surface"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {confirmDeleteId === `reimb:${r.id}` ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDeleteReimbursement(r.id)}
                                className="px-2 py-1 text-[11px] font-semibold text-white bg-danger rounded-md"
                              >
                                Elimina
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-1.5 py-1 text-[11px] text-ink-muted"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(`reimb:${r.id}`)}
                              title="Elimina rimborso"
                              className="p-1.5 rounded-lg border border-line text-ink-muted hover:text-danger hover:border-danger/40 bg-surface"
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

      {/* TAB 4: CHIUSURA SERATA */}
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
                placeholder="Es. Chiusura serata..."
                className="w-full px-3 py-2 text-sm border border-line rounded-lg"
              />
            </div>
          </div>

          <TagColorEditor
            tagLabel={closeTagLabel}
            tagColor={closeTagColor}
            onLabelChange={setCloseTagLabel}
            onColorChange={setCloseTagColor}
          />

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

      {/* TAB 5: MERCATO & GAS (Modificabili + Etichette & Colori) */}
      {tab === 'gas' && (
        <div className="space-y-6">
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
                    Nessun prodotto nel listino GAS. Aggiungi un produttore qui sotto.
                  </p>
                ) : (
                  gasCatalog.map((p) => {
                    const colorMeta = getColorMeta(p.tagColor);
                    const isEditing = editingGasId === p.id && editGasDraft;
                    return (
                      <div
                        key={p.id}
                        className={`py-3 pl-2 ${colorMeta ? colorMeta.borderClass : ''}`}
                      >
                        {isEditing ? (
                          <div className="space-y-2.5">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <input
                                type="text"
                                value={editGasDraft.producer}
                                onChange={(e) =>
                                  setEditGasDraft({ ...editGasDraft, producer: e.target.value })
                                }
                                placeholder="Produttore"
                                className="px-2.5 py-1.5 text-xs border border-line rounded-lg bg-surface"
                              />
                              <input
                                type="text"
                                value={editGasDraft.productName}
                                onChange={(e) =>
                                  setEditGasDraft({ ...editGasDraft, productName: e.target.value })
                                }
                                placeholder="Prodotto"
                                className="px-2.5 py-1.5 text-xs border border-line rounded-lg bg-surface"
                              />
                              <div className="flex gap-2">
                                <input
                                  type="number"
                                  step="0.01"
                                  value={editGasDraft.price}
                                  onChange={(e) =>
                                    setEditGasDraft({ ...editGasDraft, price: e.target.value })
                                  }
                                  placeholder="Prezzo €"
                                  className="w-24 px-2.5 py-1.5 text-xs font-mono border border-line rounded-lg bg-surface"
                                />
                                <input
                                  type="text"
                                  value={editGasDraft.unit}
                                  onChange={(e) =>
                                    setEditGasDraft({ ...editGasDraft, unit: e.target.value })
                                  }
                                  placeholder="Unità"
                                  className="flex-1 px-2.5 py-1.5 text-xs border border-line rounded-lg bg-surface"
                                />
                              </div>
                              <input
                                type="date"
                                value={editGasDraft.deliveryDate}
                                onChange={(e) =>
                                  setEditGasDraft({ ...editGasDraft, deliveryDate: e.target.value })
                                }
                                className="px-2.5 py-1.5 text-xs font-mono border border-line rounded-lg bg-surface"
                              />
                            </div>
                            <TagColorEditor
                              tagLabel={editGasDraft.tagLabel}
                              tagColor={editGasDraft.tagColor}
                              onLabelChange={(v) => setEditGasDraft({ ...editGasDraft, tagLabel: v })}
                              onColorChange={(v) => setEditGasDraft({ ...editGasDraft, tagColor: v })}
                              compact
                            />
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleSaveGasEdit(p.id)}
                                className="px-3 py-1.5 text-xs font-semibold text-brand-ink bg-brand rounded-lg"
                              >
                                Salva
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingGasId(null);
                                  setEditGasDraft(null);
                                }}
                                className="px-3 py-1.5 text-xs text-ink-muted border border-line rounded-lg"
                              >
                                Annulla
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-medium text-ink">{p.productName}</span>
                                <TagBadge label={p.tagLabel} color={p.tagColor} />
                              </div>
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
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingGasId(p.id);
                                  setEditGasDraft({
                                    producer: p.producer,
                                    productName: p.productName,
                                    unit: p.unit,
                                    price: String(p.price),
                                    deliveryDate: p.deliveryDate,
                                    tagLabel: p.tagLabel || '',
                                    tagColor: p.tagColor || '',
                                  });
                                }}
                                title="Modifica prodotto GAS"
                                className="p-1.5 rounded-lg border border-line text-ink-muted hover:text-ink"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteGasProduct(p.id)}
                                title="Elimina prodotto GAS"
                                className="p-1.5 rounded-lg border border-line text-ink-muted hover:text-danger"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Add GAS product inline */}
              <form
                onSubmit={handleAddGasProduct}
                className="pt-4 border-t border-line space-y-2.5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    value={gasProducer}
                    onChange={(e) => setGasProducer(e.target.value)}
                    placeholder="Produttore..."
                    className="px-3 py-2 text-xs border border-line rounded-lg"
                  />
                  <input
                    type="text"
                    required
                    value={gasProdName}
                    onChange={(e) => setGasProdName(e.target.value)}
                    placeholder="Prodotto..."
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
                      placeholder="Unità (kg/pz)"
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
                </div>
                <TagColorEditor
                  tagLabel={gasTagLabel}
                  tagColor={gasTagColor}
                  onLabelChange={setGasTagLabel}
                  onColorChange={setGasTagColor}
                  compact
                />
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

      {/* TAB 6: CORSI (Modificabili + Etichette & Colori) */}
      {tab === 'corsi' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddCourse}
            className="bg-surface border border-line rounded-xl p-4 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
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
                placeholder="Giorno e orario"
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
            </div>
            <TagColorEditor
              tagLabel={courseTagLabel}
              tagColor={courseTagColor}
              onLabelChange={setCourseTagLabel}
              onColorChange={setCourseTagColor}
              compact
            />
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
                const colorMeta = getColorMeta(c.tagColor);
                const isEditing = editingCourseId === c.id && editCourseDraft;
                return (
                  <div key={c.id} className={`p-4 space-y-3 ${colorMeta ? colorMeta.borderClass : ''}`}>
                    {isEditing ? (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                          <input
                            type="text"
                            value={editCourseDraft.title}
                            onChange={(e) =>
                              setEditCourseDraft({ ...editCourseDraft, title: e.target.value })
                            }
                            placeholder="Titolo corso"
                            className="px-2.5 py-1.5 text-xs border border-line rounded-lg bg-surface"
                          />
                          <input
                            type="text"
                            value={editCourseDraft.teacherName}
                            onChange={(e) =>
                              setEditCourseDraft({ ...editCourseDraft, teacherName: e.target.value })
                            }
                            placeholder="Referente"
                            className="px-2.5 py-1.5 text-xs border border-line rounded-lg bg-surface"
                          />
                          <input
                            type="text"
                            value={editCourseDraft.schedule}
                            onChange={(e) =>
                              setEditCourseDraft({ ...editCourseDraft, schedule: e.target.value })
                            }
                            placeholder="Orario"
                            className="px-2.5 py-1.5 text-xs border border-line rounded-lg bg-surface"
                          />
                          <select
                            value={editCourseDraft.spaceId}
                            onChange={(e) =>
                              setEditCourseDraft({
                                ...editCourseDraft,
                                spaceId: e.target.value as SpaceId,
                              })
                            }
                            className="px-2.5 py-1.5 text-xs border border-line rounded-lg bg-surface"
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
                              value={editCourseDraft.suggestedFee}
                              onChange={(e) =>
                                setEditCourseDraft({ ...editCourseDraft, suggestedFee: e.target.value })
                              }
                              placeholder="Quota €"
                              className="w-20 px-2.5 py-1.5 text-xs font-mono border border-line rounded-lg bg-surface"
                            />
                            <select
                              value={editCourseDraft.status}
                              onChange={(e) =>
                                setEditCourseDraft({
                                  ...editCourseDraft,
                                  status: e.target.value as 'attivo' | 'pausa' | 'concluso',
                                })
                              }
                              className="flex-1 px-2 py-1.5 text-xs border border-line rounded-lg bg-surface"
                            >
                              <option value="attivo">Attivo</option>
                              <option value="pausa">Pausa</option>
                              <option value="concluso">Concluso</option>
                            </select>
                          </div>
                        </div>
                        <TagColorEditor
                          tagLabel={editCourseDraft.tagLabel}
                          tagColor={editCourseDraft.tagColor}
                          onLabelChange={(v) => setEditCourseDraft({ ...editCourseDraft, tagLabel: v })}
                          onColorChange={(v) => setEditCourseDraft({ ...editCourseDraft, tagColor: v })}
                          compact
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleSaveCourseEdit(c.id)}
                            className="px-3 py-1.5 text-xs font-semibold text-brand-ink bg-brand rounded-lg"
                          >
                            Salva modifiche
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCourseId(null);
                              setEditCourseDraft(null);
                            }}
                            className="px-3 py-1.5 text-xs text-ink-muted border border-line rounded-lg"
                          >
                            Annulla
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-ink">{c.title}</span>
                            <TagBadge label={c.tagLabel} color={c.tagColor} />
                          </div>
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
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCourseId(c.id);
                              setEditCourseDraft({
                                title: c.title,
                                teacherName: c.teacherName,
                                schedule: c.schedule,
                                spaceId: c.spaceId,
                                suggestedFee: String(c.suggestedFee),
                                status: c.status,
                                tagLabel: c.tagLabel || '',
                                tagColor: c.tagColor || '',
                              });
                            }}
                            title="Modifica corso, etichetta o colore"
                            className="p-1.5 rounded-lg border border-line text-ink-muted hover:text-ink"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCourse(c.id)}
                            title="Elimina corso"
                            className="p-1.5 rounded-lg border border-line text-ink-muted hover:text-danger"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}

                    {isExpanded && (
                      <div className="pt-3 border-t border-line grid grid-cols-1 lg:grid-cols-2 gap-4">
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
