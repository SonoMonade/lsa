import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { BookOpen, Copy, Database, Download, FileText, History, Plus, RotateCcw, Send } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  Assembly,
  AuditLogItem,
  CasaleEvent,
  CashEntry,
  CircleId,
  CourseItem,
  EquipmentItem,
  GasOrder,
  GasProduct,
  InventoryItem,
  Member,
  ReimbursementItem,
  TaskItem,
  WikiPage,
} from '../types';
import { CIRCLES, getCircleLabel, makeSafeId, WORKSPACE_ID } from '../types';
import {
  buildTelegramDigest,
  exportCashCsv,
  exportFullJsonBackup,
  exportInventoryCsv,
  exportWikiAndMinutesMarkdown,
} from '../utils/exportAndIcs';

interface WikiProps {
  userUid: string;
  userName: string;
  activeCircle: CircleId | 'all';
  wikiPages: WikiPage[];
  events: CasaleEvent[];
  inventory: InventoryItem[];
  assemblies: Assembly[];
  onNotify: (msg: string) => void;
}

export const WikiView: React.FC<WikiProps> = ({
  userUid,
  userName,
  activeCircle,
  wikiPages,
  events,
  inventory,
  assemblies,
  onNotify,
}) => {
  const [catFilter, setCatFilter] = useState<'all' | WikiPage['category']>('all');
  const [selectedId, setSelectedId] = useState('');
  const [showNewForm, setShowNewForm] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  // Create form
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<WikiPage['category']>('manuale_casale');
  const [circle, setCircle] = useState<CircleId>('manutenzione');
  const [content, setContent] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileUrl, setFileUrl] = useState('');

  // Edit draft
  const [editContent, setEditContent] = useState('');
  const [editFileName, setEditFileName] = useState('');

  const filtered = useMemo(() => {
    return wikiPages
      .filter((w) => (activeCircle === 'all' ? true : w.circle === activeCircle))
      .filter((w) => (catFilter === 'all' ? true : w.category === catFilter));
  }, [wikiPages, activeCircle, catFilter]);

  const activePage = useMemo(() => {
    if (selectedId) {
      const found = filtered.find((w) => w.id === selectedId);
      if (found) return found;
    }
    return filtered[0] ?? null;
  }, [filtered, selectedId]);

  const telegramDigest = useMemo(
    () => buildTelegramDigest(events, inventory, assemblies),
    [events, inventory, assemblies]
  );

  const handleCreatePage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const id = makeSafeId('wiki');
    try {
      await setDoc(doc(db, 'wikiPages', id), {
        title: title.trim().slice(0, 140),
        category,
        circle,
        content: content.trim().slice(0, 12000),
        version: 1,
        fileName: fileName.trim().slice(0, 140),
        fileType: category === 'archivio_file' ? 'Documento' : 'Guida Operativa',
        fileUrl: fileUrl.trim().slice(0, 500),
        updatedByName: userName.slice(0, 80),
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSelectedId(id);
      setTitle('');
      setContent('');
      setFileName('');
      setFileUrl('');
      setShowNewForm(false);
      onNotify('Pagina creata nel Manuale / Archivio con versione v1.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `wikiPages/${id}`);
    }
  };

  const handleSaveNewVersion = async () => {
    if (!activePage) return;
    const nextVersion = activePage.version + 1;
    try {
      await updateDoc(doc(db, 'wikiPages', activePage.id), {
        content: editContent.slice(0, 12000),
        fileName: editFileName.trim().slice(0, 140),
        version: nextVersion,
        updatedByName: userName.slice(0, 80),
        updatedAt: serverTimestamp(),
      });
      setIsEditing(false);
      onNotify(`Salvata nuova versione v${nextVersion}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `wikiPages/${activePage.id}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            Manuale del Casale, Archivio & Comunicazione
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Guide passo-passo per nuovi arrivati, archivio file versionato e ponte notifiche Telegram.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-line/45 rounded-lg">
            {(
              [
                ['all', 'Tutto'],
                ['manuale_casale', 'Manuale Casale'],
                ['archivio_file', 'Archivio File'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setCatFilter(id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  catFilter === id
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowNewForm((v) => !v)}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Nuova guida / file
          </button>
        </div>
      </div>

      {showNewForm && (
        <form
          onSubmit={handleCreatePage}
          className="bg-surface border border-line rounded-xl p-5 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Titolo guida o documento..."
              className="sm:col-span-2 px-3 py-2 text-sm border border-line rounded-lg"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as WikiPage['category'])}
              className="px-3 py-2 text-xs border border-line rounded-lg bg-surface"
            >
              <option value="manuale_casale">Manuale del Casale (Onboarding)</option>
              <option value="archivio_file">Archivio File Sovrano</option>
              <option value="verbali_storici">Verbale Storico</option>
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={circle}
              onChange={(e) => setCircle(e.target.value as CircleId)}
              className="px-3 py-2 text-xs border border-line rounded-lg bg-surface"
            >
              {CIRCLES.map((c) => (
                <option key={c.id} value={c.id}>
                  {getCircleLabel(c.id)}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              placeholder="Nome file versionato (es. locandina_festa.pdf)"
              className="px-3 py-2 text-xs font-mono border border-line rounded-lg"
            />
            <input
              type="url"
              value={fileUrl}
              onChange={(e) => setFileUrl(e.target.value)}
              placeholder="Link file o Nextcloud (opzionale)"
              className="px-3 py-2 text-xs border border-line rounded-lg"
            />
          </div>
          <textarea
            rows={5}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Scrivi i passaggi operativi chiari (es. Come accendere la spina, norme igieniche cucina, raccolta differenziata)..."
            className="w-full px-3 py-2 text-sm border border-line rounded-lg"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewForm(false)}
              className="px-3 py-1.5 text-xs text-ink-muted"
            >
              Annulla
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90"
            >
              Salva v1
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 bg-surface border border-line rounded-xl divide-y divide-line/60 h-fit">
          {filtered.length === 0 ? (
            <div className="p-6 text-sm text-ink-muted">
              Nessun documento presente. Crea il primo manuale operativo del Casale.
            </div>
          ) : (
            filtered.map((page) => (
              <button
                key={page.id}
                type="button"
                onClick={() => {
                  setSelectedId(page.id);
                  setIsEditing(false);
                }}
                className={`w-full text-left p-4 transition-colors ${
                  activePage?.id === page.id ? 'bg-brand/6' : 'hover:bg-canvas'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-medium text-ink">
                  {page.category === 'manuale_casale' ? (
                    <BookOpen className="w-3.5 h-3.5 text-brand shrink-0" />
                  ) : (
                    <FileText className="w-3.5 h-3.5 text-accent shrink-0" />
                  )}
                  <span className="truncate">{page.title}</span>
                </div>
                <div className="text-xs text-ink-muted mt-1 font-mono tabular-nums">
                  v{page.version} · {getCircleLabel(page.circle)}
                  {page.fileName ? ` · ${page.fileName}` : ''}
                </div>
              </button>
            ))
          )}
        </div>

        <div className="lg:col-span-8 space-y-6">
          {activePage ? (
            <div className="bg-surface border border-line rounded-xl p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
                <div>
                  <div className="text-xs text-ink-muted font-mono tabular-nums">
                    Versione v{activePage.version} · {getCircleLabel(activePage.circle)} ·
                    Aggiornato da {activePage.updatedByName}
                  </div>
                  <h2 className="text-xl font-semibold text-ink mt-1">
                    {activePage.title}
                  </h2>
                  {activePage.fileName && (
                    <div className="text-xs font-mono text-accent mt-1">
                      File tracciato: {activePage.fileName} (v{activePage.version})
                    </div>
                  )}
                </div>

                {!isEditing ? (
                  <button
                    type="button"
                    onClick={() => {
                      setEditContent(activePage.content);
                      setEditFileName(activePage.fileName);
                      setIsEditing(true);
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-ink border border-line rounded-lg hover:bg-canvas"
                  >
                    Aggiorna (crea v{activePage.version + 1})
                  </button>
                ) : (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setIsEditing(false)}
                      className="px-3 py-1.5 text-xs text-ink-muted"
                    >
                      Annulla
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveNewVersion}
                      className="px-3.5 py-1.5 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90"
                    >
                      Salva v{activePage.version + 1}
                    </button>
                  </div>
                )}
              </div>

              {isEditing ? (
                <div className="space-y-3">
                  <input
                    type="text"
                    value={editFileName}
                    onChange={(e) => setEditFileName(e.target.value)}
                    placeholder="Nome file"
                    className="w-full px-3 py-2 text-xs font-mono border border-line rounded-lg"
                  />
                  <textarea
                    rows={10}
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-line rounded-lg leading-relaxed"
                  />
                </div>
              ) : (
                <div className="text-sm text-ink leading-relaxed whitespace-pre-wrap">
                  {activePage.content || 'Nessun testo inserito.'}
                </div>
              )}

              {activePage.fileUrl && (
                <div className="pt-3 border-t border-line/60">
                  <a
                    href={activePage.fileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-medium text-accent hover:underline"
                  >
                    Apri allegato esterno →
                  </a>
                </div>
              )}
            </div>
          ) : (
            <div className="bg-surface border border-line rounded-xl p-8 text-sm text-ink-muted">
              Seleziona una guida dal Manuale del Casale.
            </div>
          )}

          {/* Telegram Notification Bridge / Digest */}
          <div className="bg-surface border border-line rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Send className="w-4 h-4 text-accent" />
                <h3 className="text-sm font-semibold text-ink">
                  Ponte Notifiche (Messaggio Pronto per Gruppi Telegram)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(telegramDigest);
                  onNotify('Bollettino operativo copiato e pronto da incollare su Telegram.');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90"
              >
                <Copy className="w-3.5 h-3.5" />
                Copia per Telegram
              </button>
            </div>
            <pre className="p-4 rounded-lg bg-canvas border border-line text-xs font-mono text-ink whitespace-pre-wrap leading-relaxed">
              {telegramDigest}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};

interface SovereigntyProps {
  auditLogs: AuditLogItem[];
  members: Member[];
  assemblies: Assembly[];
  tasks: TaskItem[];
  events: CasaleEvent[];
  inventory: InventoryItem[];
  equipment: EquipmentItem[];
  cashEntries: CashEntry[];
  reimbursements: ReimbursementItem[];
  gasCatalog: GasProduct[];
  gasOrders: GasOrder[];
  courses: CourseItem[];
  wikiPages: WikiPage[];
  onNotify: (msg: string) => void;
}

export const SovereigntyView: React.FC<SovereigntyProps> = ({
  auditLogs,
  members,
  assemblies,
  tasks,
  events,
  inventory,
  equipment,
  cashEntries,
  reimbursements,
  gasCatalog,
  gasOrders,
  courses,
  wikiPages,
  onNotify,
}) => {
  const handleUndoLog = async (log: AuditLogItem) => {
    if (!log.hasUndo || log.undone) return;
    try {
      if (log.entityType === 'inventory') {
        await updateDoc(doc(db, 'inventoryItems', log.entityId), {
          quantity: log.prevNumericValue,
          updatedAt: serverTimestamp(),
        });
      }
      await updateDoc(doc(db, 'auditLogs', log.id), {
        undone: true,
      });
      onNotify(`Modifica su "${log.entityName}" annullata: ripristinato a ${log.prevNumericValue}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `auditLogs/${log.id}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-line pb-4">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">
          Sovranità Dati, Backup & Tracciabilità Gentile
        </h1>
        <p className="text-sm text-ink-muted mt-1">
          Zero lock-in: esporta l’intero database in JSON, CSV e Markdown in 1 clic, e correggi eventuali errori materiali con Annulla.
        </p>
      </div>

      {/* Zero Lock-in Export Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-surface border border-line rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div>
            <Database className="w-5 h-5 text-brand" />
            <h2 className="text-sm font-semibold text-ink mt-3">Backup Completo JSON</h2>
            <p className="text-xs text-ink-muted mt-1">
              Istantanea integrale di tutte le 12 raccolte operative del Casale.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              exportFullJsonBackup({
                exportedAt: new Date().toISOString(),
                workspace: WORKSPACE_ID,
                members,
                assemblies,
                tasks,
                events,
                inventory,
                equipment,
                cashEntries,
                reimbursements,
                gasCatalog,
                gasOrders,
                courses,
                wikiPages,
              });
              onNotify('Backup completo JSON scaricato.');
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90"
          >
            <Download className="w-3.5 h-3.5" />
            Scarica JSON
          </button>
        </div>

        <div className="bg-surface border border-line rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div>
            <FileText className="w-5 h-5 text-accent" />
            <h2 className="text-sm font-semibold text-ink mt-3">Prima Nota CSV</h2>
            <p className="text-xs text-ink-muted mt-1">
              Foglio contabile apribile con LibreOffice Calc o Excel ({cashEntries.length} righe).
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              exportCashCsv(cashEntries);
              onNotify('Prima Nota esportata in CSV.');
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-ink border border-line rounded-lg hover:bg-canvas"
          >
            <Download className="w-3.5 h-3.5" />
            Scarica CSV Cassa
          </button>
        </div>

        <div className="bg-surface border border-line rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div>
            <FileText className="w-5 h-5 text-accent" />
            <h2 className="text-sm font-semibold text-ink mt-3">Magazzino CSV</h2>
            <p className="text-xs text-ink-muted mt-1">
              Elenco completo scorte, codici QR, scadenze e vuoti ({inventory.length} prodotti).
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              exportInventoryCsv(inventory);
              onNotify('Magazzino esportato in CSV.');
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-ink border border-line rounded-lg hover:bg-canvas"
          >
            <Download className="w-3.5 h-3.5" />
            Scarica CSV Magazzino
          </button>
        </div>

        <div className="bg-surface border border-line rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div>
            <BookOpen className="w-5 h-5 text-brand" />
            <h2 className="text-sm font-semibold text-ink mt-3">Manuali & Verbali (.md)</h2>
            <p className="text-xs text-ink-muted mt-1">
              Documenti in puro Markdown leggibile per sempre senza software proprietari.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              exportWikiAndMinutesMarkdown(wikiPages, assemblies);
              onNotify('Archivio Markdown scaricato.');
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-ink border border-line rounded-lg hover:bg-canvas"
          >
            <Download className="w-3.5 h-3.5" />
            Scarica Markdown
          </button>
        </div>
      </div>

      {/* Gentle Traceability Audit Log with 1-Click Undo */}
      <div className="bg-surface border border-line rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-line flex items-center gap-2">
          <History className="w-4 h-4 text-brand" />
          <h2 className="text-sm font-semibold text-ink">
            Log di Modifica (Tracciabilità Gentile)
          </h2>
        </div>

        <div className="divide-y divide-line/60">
          {auditLogs.length === 0 ? (
            <div className="p-6 text-sm text-ink-muted">
              Nessuna operazione recente registrata. Ogni scarico magazzino e movimento di cassa apparirà qui con possibilità di annullamento rapido.
            </div>
          ) : (
            auditLogs.map((log) => (
              <div key={log.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium text-ink">
                    {log.entityName} — <span className="text-ink-muted font-normal">{log.action}</span>
                  </div>
                  <div className="text-xs text-ink-muted font-mono tabular-nums mt-0.5">
                    {log.deltaSummary} · {log.actorName}
                    {log.undone ? ' · Annullato' : ''}
                  </div>
                </div>

                {log.hasUndo && !log.undone && (
                  <button
                    type="button"
                    onClick={() => handleUndoLog(log)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-warn border border-warn/30 bg-warn/10 rounded-lg hover:bg-warn/15 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Annulla (ripristina {log.prevNumericValue})
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
