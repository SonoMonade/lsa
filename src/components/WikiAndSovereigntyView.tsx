import React, { useEffect, useMemo, useRef, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  BookOpen,
  CloudUpload,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  History,
  Link2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import { clearGoogleAccessToken, db, handleFirestoreError, OperationType } from '../firebase';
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
import {
  formatDriveMimeLabel,
  formatDriveSize,
  GoogleDriveApiError,
  listGoogleDriveFiles,
  moveDriveFileToTrash,
  uploadBinaryFileToGoogleDrive,
  uploadTextFileToGoogleDrive,
  type GoogleDriveFile,
} from '../utils/googleDrive';

interface WikiProps {
  userUid: string;
  userName: string;
  activeCircle: CircleId | 'all';
  wikiPages: WikiPage[];
  events: CasaleEvent[];
  inventory: InventoryItem[];
  assemblies: Assembly[];
  googleAccessToken: string | null;
  onConnectGoogleWorkspace: () => void;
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
  googleAccessToken,
  onConnectGoogleWorkspace,
  onNotify,
}) => {
  const [catFilter, setCatFilter] = useState<'all' | WikiPage['category'] | 'google_drive'>('all');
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

  // Google Drive state (with mandatory confirmation dialogs for uploads & deletions)
  const [driveFiles, setDriveFiles] = useState<GoogleDriveFile[]>([]);
  const [driveSearch, setDriveSearch] = useState('');
  const [driveLoading, setDriveLoading] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [driveBusy, setDriveBusy] = useState(false);
  const [pendingUploadFile, setPendingUploadFile] = useState<File | null>(null);
  const [pendingTrashFile, setPendingTrashFile] = useState<GoogleDriveFile | null>(null);
  const driveFileInputRef = useRef<HTMLInputElement | null>(null);

  const loadDriveFiles = async (searchText = driveSearch) => {
    if (!googleAccessToken) return;
    setDriveLoading(true);
    setDriveError(null);
    try {
      const files = await listGoogleDriveFiles(googleAccessToken, searchText);
      setDriveFiles(files);
    } catch (err) {
      if (err instanceof GoogleDriveApiError && err.status === 401) {
        clearGoogleAccessToken();
      }
      setDriveError(err instanceof Error ? err.message : 'Impossibile leggere Google Drive.');
    } finally {
      setDriveLoading(false);
    }
  };

  useEffect(() => {
    if (catFilter === 'google_drive' && googleAccessToken) {
      void loadDriveFiles();
    }
  }, [catFilter, googleAccessToken]);

  const handleConfirmUploadToDrive = async () => {
    if (!pendingUploadFile || !googleAccessToken) return;
    setDriveBusy(true);
    try {
      const uploaded = await uploadBinaryFileToGoogleDrive(googleAccessToken, pendingUploadFile);
      setPendingUploadFile(null);
      onNotify(`File "${uploaded.name}" caricato su Google Drive.`);
      void loadDriveFiles();
    } catch (err) {
      if (err instanceof GoogleDriveApiError && err.status === 401) {
        clearGoogleAccessToken();
      }
      setDriveError(err instanceof Error ? err.message : 'Caricamento su Google Drive non riuscito.');
    } finally {
      setDriveBusy(false);
    }
  };

  const handleConfirmTrashDriveFile = async () => {
    if (!pendingTrashFile || !googleAccessToken) return;
    setDriveBusy(true);
    try {
      await moveDriveFileToTrash(googleAccessToken, pendingTrashFile.id);
      const removedName = pendingTrashFile.name;
      setPendingTrashFile(null);
      onNotify(`File "${removedName}" spostato nel cestino di Google Drive.`);
      void loadDriveFiles();
    } catch (err) {
      if (err instanceof GoogleDriveApiError && err.status === 401) {
        clearGoogleAccessToken();
      }
      setDriveError(err instanceof Error ? err.message : 'Errore spostamento nel cestino di Google Drive.');
    } finally {
      setDriveBusy(false);
    }
  };

  const filtered = useMemo(() => {
    return wikiPages
      .filter((w) => (activeCircle === 'all' ? true : w.circle === activeCircle))
      .filter((w) => (catFilter === 'all' || catFilter === 'google_drive' ? true : w.category === catFilter));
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

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-line/45 rounded-lg">
            {(
              [
                ['all', 'Tutto'],
                ['manuale_casale', 'Manuale Casale'],
                ['archivio_file', 'Archivio File'],
                ['google_drive', 'Google Drive'],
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

      {catFilter === 'google_drive' && (
        <section className="bg-surface border border-line rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-ink flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-[#0F9D58]" />
                Archivio Google Drive
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Sfoglia, cerca, carica file su Google Drive o collegali direttamente alle guide del Manuale del Casale.
              </p>
            </div>

            {googleAccessToken && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={driveFileInputRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const selected = e.target.files?.[0] || null;
                    if (selected) {
                      setPendingUploadFile(selected);
                    }
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => void loadDriveFiles()}
                  disabled={driveLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink bg-canvas border border-line rounded-lg hover:border-accent disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${driveLoading ? 'animate-spin' : ''}`} />
                  Aggiorna
                </button>
                <button
                  type="button"
                  onClick={() => driveFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F9D58] rounded-lg hover:opacity-90"
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  Carica su Drive
                </button>
              </div>
            )}
          </div>

          {!googleAccessToken ? (
            <div className="p-6 rounded-xl bg-canvas border border-line text-center space-y-3">
              <p className="text-sm font-semibold text-ink">
                Collega Google Drive per gestire i documenti dell’associazione
              </p>
              <p className="text-xs text-ink-muted max-w-md mx-auto">
                Con il tuo permesso potrai cercare i file sul tuo Google Drive, caricare nuovi allegati e salvarne i collegamenti nel Manuale del Casale.
              </p>
              <button
                type="button"
                onClick={onConnectGoogleWorkspace}
                className="inline-flex items-center justify-center gap-2.5 px-5 py-2.5 rounded-xl bg-white border border-[#DADCE0] hover:bg-[#F8FAFC] text-[#1F1F1F] text-sm font-semibold shadow-xs"
              >
                <svg viewBox="0 0 48 48" className="w-5 h-5 shrink-0" aria-hidden="true">
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                </svg>
                Collega Google Drive
              </button>
            </div>
          ) : (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void loadDriveFiles(driveSearch);
                }}
                className="flex flex-wrap items-center gap-2"
              >
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={driveSearch}
                    onChange={(e) => setDriveSearch(e.target.value)}
                    placeholder="Cerca file per nome su Google Drive..."
                    className="w-full pl-9 pr-3 py-2 text-xs bg-canvas border border-line rounded-lg text-ink"
                  />
                </div>
                <button
                  type="submit"
                  className="px-3.5 py-2 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90"
                >
                  Cerca
                </button>
              </form>

              {driveError && (
                <div className="p-3.5 rounded-xl bg-warn/10 border border-warn/30 text-xs text-ink flex flex-wrap items-center justify-between gap-2">
                  <span>{driveError}</span>
                  <button
                    type="button"
                    onClick={onConnectGoogleWorkspace}
                    className="px-3 py-1.5 rounded-lg bg-brand text-brand-ink font-semibold"
                  >
                    Ricollega Google
                  </button>
                </div>
              )}

              {driveLoading && driveFiles.length === 0 ? (
                <div className="space-y-2">
                  <div className="h-14 rounded-xl bg-canvas animate-pulse" />
                  <div className="h-14 rounded-xl bg-canvas animate-pulse" />
                  <div className="h-14 rounded-xl bg-canvas animate-pulse" />
                </div>
              ) : driveFiles.length === 0 ? (
                <div className="p-6 rounded-xl bg-canvas border border-dashed border-line text-center text-sm text-ink-muted">
                  Nessun file trovato su Google Drive con questi criteri.
                </div>
              ) : (
                <div className="divide-y divide-line/60 border border-line rounded-xl overflow-hidden">
                  {driveFiles.map((file) => (
                    <div
                      key={file.id}
                      className="p-3.5 bg-surface hover:bg-canvas/60 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="text-sm font-semibold text-ink truncate">{file.name}</div>
                        <div className="text-[11px] text-ink-muted font-mono tabular-nums">
                          {formatDriveMimeLabel(file.mimeType)}
                          {file.size ? ` · ${formatDriveSize(file.size)}` : ''}
                          {file.modifiedTime ? ` · ${file.modifiedTime.slice(0, 10)}` : ''}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setTitle(file.name);
                            setCategory('archivio_file');
                            setFileName(file.name);
                            setFileUrl(file.webViewLink || '');
                            setShowNewForm(true);
                            setCatFilter('archivio_file');
                            onNotify('File Drive pronto da collegare nell’Archivio del Casale.');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-accent bg-accent/10 border border-accent/25 rounded-lg hover:bg-accent/15"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          Collega al Manuale
                        </button>
                        {file.webViewLink && (
                          <a
                            href={file.webViewLink}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-ink bg-canvas border border-line rounded-lg hover:border-brand"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Apri
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => setPendingTrashFile(file)}
                          aria-label={`Sposta nel cestino ${file.name}`}
                          className="p-1.5 text-ink-muted hover:text-danger rounded-lg"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* MANDATORY CONFIRMATION DIALOG: Upload File to Google Drive */}
      {pendingUploadFile && (
        <div className="fixed inset-0 z-50 bg-[#14191F]/55 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-surface border border-line rounded-2xl p-5 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-ink">
              Conferma caricamento su Google Drive
            </h3>
            <p className="text-xs text-ink-muted leading-relaxed">
              Vuoi caricare questo file nel tuo Google Drive?
            </p>
            <div className="p-3.5 rounded-xl bg-canvas border border-line text-xs space-y-1">
              <div className="font-semibold text-ink truncate">{pendingUploadFile.name}</div>
              <div className="font-mono text-ink-muted">
                {formatDriveSize(String(pendingUploadFile.size)) || `${pendingUploadFile.size} B`}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={driveBusy}
                onClick={() => setPendingUploadFile(null)}
                className="px-4 py-2 text-xs font-medium text-ink-muted hover:text-ink"
              >
                Annulla
              </button>
              <button
                type="button"
                disabled={driveBusy}
                onClick={() => void handleConfirmUploadToDrive()}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0F9D58] rounded-lg hover:opacity-90 disabled:opacity-50"
              >
                {driveBusy ? 'Caricamento...' : 'Conferma caricamento'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MANDATORY CONFIRMATION DIALOG: Move Drive File to Trash */}
      {pendingTrashFile && (
        <div className="fixed inset-0 z-50 bg-[#14191F]/55 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-surface border border-danger/35 rounded-2xl p-5 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-danger">
              Conferma spostamento nel cestino di Google Drive
            </h3>
            <p className="text-xs text-ink-muted leading-relaxed">
              Vuoi spostare questo file nel cestino del tuo Google Drive?
            </p>
            <div className="p-3.5 rounded-xl bg-canvas border border-line text-xs space-y-1">
              <div className="font-semibold text-ink truncate">{pendingTrashFile.name}</div>
              <div className="font-mono text-ink-muted">
                {formatDriveMimeLabel(pendingTrashFile.mimeType)}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={driveBusy}
                onClick={() => setPendingTrashFile(null)}
                className="px-4 py-2 text-xs font-medium text-ink-muted hover:text-ink"
              >
                Annulla
              </button>
              <button
                type="button"
                disabled={driveBusy}
                onClick={() => void handleConfirmTrashDriveFile()}
                className="px-4 py-2 text-xs font-semibold text-white bg-danger rounded-lg hover:opacity-90 disabled:opacity-50"
              >
                {driveBusy ? 'Spostamento...' : 'Conferma cestino'}
              </button>
            </div>
          </div>
        </div>
      )}

      {catFilter !== 'google_drive' && (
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
      )}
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
  googleAccessToken: string | null;
  onConnectGoogleWorkspace: () => void;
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
  googleAccessToken,
  onConnectGoogleWorkspace,
  onNotify,
}) => {
  const [confirmDriveBackup, setConfirmDriveBackup] = useState(false);
  const [driveBackupBusy, setDriveBackupBusy] = useState(false);
  const backupFileName = `lsa-100celle-backup-${new Date().toISOString().slice(0, 10)}.json`;

  const handleConfirmDriveBackup = async () => {
    if (!googleAccessToken) return;
    setDriveBackupBusy(true);
    try {
      const payload = JSON.stringify(
        {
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
        },
        null,
        2
      );
      const uploaded = await uploadTextFileToGoogleDrive(
        googleAccessToken,
        backupFileName,
        payload,
        'application/json'
      );
      setConfirmDriveBackup(false);
      onNotify(`Backup "${uploaded.name}" salvato su Google Drive.`);
    } catch (err) {
      if (err instanceof GoogleDriveApiError && err.status === 401) {
        clearGoogleAccessToken();
      }
      onNotify(err instanceof Error ? err.message : 'Errore durante il salvataggio su Google Drive.');
    } finally {
      setDriveBackupBusy(false);
    }
  };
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
          <div className="space-y-2">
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
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90"
            >
              <Download className="w-3.5 h-3.5" />
              Scarica JSON
            </button>
            <button
              type="button"
              onClick={() => {
                if (!googleAccessToken) {
                  onConnectGoogleWorkspace();
                  return;
                }
                setConfirmDriveBackup(true);
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F9D58] bg-[#0F9D58]/10 border border-[#0F9D58]/30 rounded-lg hover:bg-[#0F9D58]/15"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              Salva su Google Drive
            </button>
          </div>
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

      {/* MANDATORY CONFIRMATION DIALOG: Upload JSON Backup to Google Drive */}
      {confirmDriveBackup && (
        <div className="fixed inset-0 z-50 bg-[#14191F]/55 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-surface border border-line rounded-2xl p-5 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-ink">
              Conferma salvataggio backup su Google Drive
            </h3>
            <p className="text-xs text-ink-muted leading-relaxed">
              Verrà creato un nuovo file di backup JSON completo nel tuo Google Drive:
            </p>
            <div className="p-3 rounded-xl bg-canvas border border-line text-xs font-mono text-ink">
              {backupFileName}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={driveBackupBusy}
                onClick={() => setConfirmDriveBackup(false)}
                className="px-4 py-2 text-xs font-medium text-ink-muted hover:text-ink"
              >
                Annulla
              </button>
              <button
                type="button"
                disabled={driveBackupBusy}
                onClick={() => void handleConfirmDriveBackup()}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0F9D58] rounded-lg hover:opacity-90 disabled:opacity-50"
              >
                {driveBackupBusy ? 'Caricamento...' : 'Conferma e carica su Drive'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
