import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import type {
  Assembly,
  CasaleEvent,
  CashEntry,
  EquipmentItem,
  InventoryItem,
  NavSection,
  TaskItem,
  WikiPage,
} from '../types';
import { formatEuro, getSpaceName } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
  onNavigate: (section: NavSection) => void;
  assemblies: Assembly[];
  tasks: TaskItem[];
  events: CasaleEvent[];
  inventory: InventoryItem[];
  equipment: EquipmentItem[];
  wikiPages: WikiPage[];
  cashEntries: CashEntry[];
}

interface SearchResult {
  id: string;
  section: NavSection;
  kind: string;
  title: string;
  meta: string;
}

export const UniversalSearchModal: React.FC<Props> = ({
  open,
  onClose,
  onNavigate,
  assemblies,
  tasks,
  events,
  inventory,
  equipment,
  wikiPages,
  cashEntries,
}) => {
  const [queryText, setQueryText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQueryText('');
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  const results = useMemo<SearchResult[]>(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return [];
    const out: SearchResult[] = [];

    for (const a of assemblies) {
      const hay = `${a.title} ${a.date} ${a.odgItems.map((o) => o.title).join(' ')} ${a.blocks.map((b) => b.content).join(' ')}`.toLowerCase();
      if (hay.includes(q)) {
        out.push({
          id: `asm-${a.id}`,
          section: 'governance',
          kind: 'Verbale',
          title: a.title,
          meta: `${a.date} · ${a.blocks.length} blocchi`,
        });
      }
    }

    for (const t of tasks) {
      if (`${t.title} ${t.assigneeName} ${t.circle}`.toLowerCase().includes(q)) {
        out.push({
          id: `tsk-${t.id}`,
          section: 'governance',
          kind: 'Compito',
          title: t.title,
          meta: `${t.assigneeName || 'Non assegnato'} · ${t.status.replace('_', ' ')}`,
        });
      }
    }

    for (const ev of events) {
      if (`${ev.title} ${getSpaceName(ev.spaceId)} ${ev.notes}`.toLowerCase().includes(q)) {
        out.push({
          id: `ev-${ev.id}`,
          section: 'spaces',
          kind: 'Evento',
          title: ev.title,
          meta: `${ev.date} ${ev.startTime} · ${getSpaceName(ev.spaceId)}`,
        });
      }
    }

    for (const item of inventory) {
      if (`${item.name} ${item.qrCode} ${item.location} ${item.supplier}`.toLowerCase().includes(q)) {
        out.push({
          id: `inv-${item.id}`,
          section: 'inventory',
          kind: 'Magazzino',
          title: item.name,
          meta: `${item.quantity} ${item.dischargeUnit} · ${item.location} · ${item.qrCode}`,
        });
      }
    }

    for (const eq of equipment) {
      if (`${eq.name} ${eq.qrCode} ${eq.borrowerName} ${eq.faultNote}`.toLowerCase().includes(q)) {
        out.push({
          id: `eq-${eq.id}`,
          section: 'inventory',
          kind: 'Attrezzatura',
          title: eq.name,
          meta: `${eq.status} · ${eq.location}`,
        });
      }
    }

    for (const w of wikiPages) {
      if (`${w.title} ${w.content} ${w.fileName}`.toLowerCase().includes(q)) {
        out.push({
          id: `wk-${w.id}`,
          section: 'wiki',
          kind: w.category === 'manuale_casale' ? 'Manuale' : 'Archivio',
          title: w.title,
          meta: `v${w.version} · ${w.fileName || w.category}`,
        });
      }
    }

    for (const c of cashEntries) {
      if (`${c.description} ${c.fund} ${c.createdByName}`.toLowerCase().includes(q)) {
        out.push({
          id: `cash-${c.id}`,
          section: 'economy',
          kind: 'Prima Nota',
          title: c.description,
          meta: `${c.date} · ${formatEuro(c.amount)}`,
        });
      }
    }

    return out.slice(0, 18);
  }, [queryText, assemblies, tasks, events, inventory, equipment, wikiPages, cashEntries]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/40 flex items-start justify-center pt-20 px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-surface border border-line rounded-xl shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-line">
          <Search className="w-4 h-4 text-ink-muted shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Cerca nei verbali, compiti, magazzino, QR, manuali, cassa..."
            className="w-full text-sm text-ink placeholder-[#6B7684] bg-transparent outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi ricerca"
            className="p-1.5 text-ink-muted hover:text-ink rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto divide-y divide-line/60">
          {!queryText.trim() ? (
            <div className="p-6 text-sm text-ink-muted">
              Digita una parola chiave (es. <span className="font-medium text-ink">spina</span>,{' '}
              <span className="font-medium text-ink">birra</span>,{' '}
              <span className="font-medium text-ink">proiettore</span>,{' '}
              <span className="font-medium text-ink">fusti</span>) per cercare in tutto il gestionale del Casale.
            </div>
          ) : results.length === 0 ? (
            <div className="p-6 text-sm text-ink-muted">
              Nessun risultato trovato per “{queryText}”.
            </div>
          ) : (
            results.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  onNavigate(r.section);
                  onClose();
                }}
                className="w-full text-left px-4 py-3 hover:bg-canvas transition-colors flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-ink truncate">{r.title}</div>
                  <div className="text-xs text-ink-muted mt-0.5 truncate">
                    {r.kind} · {r.meta}
                  </div>
                </div>
                <span className="text-xs font-medium text-brand whitespace-nowrap shrink-0">
                  Apri
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
