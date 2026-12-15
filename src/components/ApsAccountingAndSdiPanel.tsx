import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  Building2,
  Calculator,
  CheckCircle2,
  Download,
  FileCode2,
  FileText,
  Landmark,
  Mail,
  Plus,
  Save,
  Trash2,
  Wallet,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  ApsConfig,
  ApsEventRegistration,
  ApsInvoice,
  ApsPayment,
  CashEntry,
  CourseItem,
  WorkspaceSettings,
} from '../types';
import { DEFAULT_APS_CONFIG, formatEuro, makeSafeId, WORKSPACE_ID } from '../types';
import {
  buildInvoiceEmailUrl,
  computeCustomPeriodReport,
  computeRegime398Summary,
  downloadFatturaSdiXml,
  downloadInvoiceHtml,
  downloadPeriodReportHtml,
  exportRegistro398Csv,
  nextInvoiceNumber,
  regimeLabel,
} from '../utils/apsExtendedDocuments';

interface Props {
  userUid: string;
  settings: WorkspaceSettings;
  invoices: ApsInvoice[];
  apsPayments: ApsPayment[];
  cashEntries: CashEntry[];
  eventRegistrations: ApsEventRegistration[];
  courses: CourseItem[];
  onNotify: (msg: string) => void;
}

export function ApsAccountingAndSdiPanel({
  userUid,
  settings,
  invoices,
  apsPayments,
  cashEntries,
  eventRegistrations,
  courses,
  onNotify,
}: Props) {
  const cfg: ApsConfig = { ...DEFAULT_APS_CONFIG, ...(settings.apsConfig || {}) };
  const today = new Date().toISOString().slice(0, 10);
  const currentYear = new Date().getFullYear();

  const [subTab, setSubTab] = useState<'sdi' | 'regime398' | 'bilancio'>('sdi');

  // --- SDI Invoice Form ---
  const [showNewInv, setShowNewInv] = useState(false);
  const [invFormat, setInvFormat] = useState<'FPR12' | 'FPA12'>('FPR12');
  const [invDocType, setInvDocType] = useState<'TD01' | 'TD04' | 'TD06'>('TD01');
  const [invDate, setInvDate] = useState(today);
  const [invRecipient, setInvRecipient] = useState('');
  const [invTaxId, setInvTaxId] = useState('');
  const [invSdi, setInvSdi] = useState('0000000');
  const [invPec, setInvPec] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invAddr, setInvAddr] = useState('');
  const [invDesc, setInvDesc] = useState('');
  const [invNet, setInvNet] = useState('');
  const [invVatRate, setInvVatRate] = useState('22');
  const [invRegime, setInvRegime] = useState<ApsInvoice['regime']>(
    cfg.regime398Enabled ? 'L398_91' : 'esente_art10'
  );
  const [invPayMethod, setInvPayMethod] = useState<ApsInvoice['paymentMethod']>('bonifico');
  const [invNotes, setInvNotes] = useState('');
  const [savingInv, setSavingInv] = useState(false);

  // --- L. 398/91 Year ---
  const [year398, setYear398] = useState(currentYear);

  // --- Custom Period Preventivo vs Consuntivo ---
  const [fromDate, setFromDate] = useState(`${currentYear}-01-01`);
  const [toDate, setToDate] = useState(`${currentYear}-12-31`);
  const [budgetDraft, setBudgetDraft] = useState<Record<string, number>>(
    cfg.budgetTargets || DEFAULT_APS_CONFIG.budgetTargets || {}
  );
  const [bankInitDraft, setBankInitDraft] = useState(String(cfg.bankInitialBalance ?? 0));
  const [cashInitDraft, setCashInitDraft] = useState(String(cfg.cashInitialBalance ?? 0));
  const [bankNameDraft, setBankNameDraft] = useState(cfg.bankAccountName || 'Conto Corrente APS');
  const [savingBudget, setSavingBudget] = useState(false);

  const sortedInvoices = useMemo(
    () => [...invoices].sort((a, b) => (b.issueDate || '').localeCompare(a.issueDate || '')),
    [invoices]
  );

  const summary398 = useMemo(
    () => computeRegime398Summary(year398, invoices, cashEntries),
    [year398, invoices, cashEntries]
  );

  const periodReport = useMemo(
    () =>
      computeCustomPeriodReport(
        fromDate,
        toDate,
        cashEntries,
        apsPayments,
        invoices,
        eventRegistrations,
        courses,
        {
          ...cfg,
          budgetTargets: budgetDraft,
          bankInitialBalance: Number(bankInitDraft) || 0,
          cashInitialBalance: Number(cashInitDraft) || 0,
          bankAccountName: bankNameDraft,
        }
      ),
    [
      fromDate,
      toDate,
      cashEntries,
      apsPayments,
      invoices,
      eventRegistrations,
      courses,
      cfg,
      budgetDraft,
      bankInitDraft,
      cashInitDraft,
      bankNameDraft,
    ]
  );

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const net = Math.max(0, Number(invNet) || 0);
    if (!invRecipient.trim() || !invDesc.trim() || net <= 0) {
      onNotify('Compila destinatario, descrizione e imponibile maggiore di zero.');
      return;
    }
    const rate =
      invRegime === 'esente_art10' || invRegime === 'fuori_campo'
        ? 0
        : Math.max(0, Math.min(30, Number(invVatRate) || 0));
    const vat = Math.round(net * (rate / 100) * 100) / 100;
    const total = Math.round((net + vat) * 100) / 100;
    const issueYear = Number(invDate.slice(0, 4)) || currentYear;
    const invNum = nextInvoiceNumber(invoices, issueYear);
    const id = makeSafeId('inv');

    setSavingInv(true);
    try {
      await setDoc(doc(db, 'apsInvoices', id), {
        invoiceNumber: invNum,
        documentType: invDocType,
        format: invFormat,
        issueDate: invDate,
        recipientName: invRecipient.trim().slice(0, 120),
        recipientTaxId: invTaxId.trim().toUpperCase().slice(0, 30),
        recipientSdiCode: (invSdi.trim().toUpperCase() || (invFormat === 'FPA12' ? '000000' : '0000000')).slice(0, 10),
        recipientPec: invPec.trim().slice(0, 120),
        recipientEmail: invEmail.trim().slice(0, 120),
        recipientAddress: invAddr.trim().slice(0, 160),
        description: invDesc.trim().slice(0, 300),
        netAmount: net,
        vatRate: rate,
        vatAmount: vat,
        totalAmount: total,
        regime: invRegime,
        paymentMethod: invPayMethod,
        status: 'emessa',
        sentViaEmailAt: '',
        notes: invNotes.trim().slice(0, 300),
        workspaceId: WORKSPACE_ID,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setShowNewInv(false);
      setInvRecipient('');
      setInvTaxId('');
      setInvDesc('');
      setInvNet('');
      setInvNotes('');
      onNotify(`Fattura elettronica ${invNum} emessa e pronta per XML SDI.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `apsInvoices/${id}`);
    } finally {
      setSavingInv(false);
    }
  };

  const handleInvoiceStatus = async (inv: ApsInvoice, status: ApsInvoice['status']) => {
    try {
      await updateDoc(doc(db, 'apsInvoices', inv.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      onNotify(`Fattura ${inv.invoiceNumber} aggiornata a "${status}".`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `apsInvoices/${inv.id}`);
    }
  };

  const handleMarkInvoiceEmailed = async (inv: ApsInvoice) => {
    try {
      await updateDoc(doc(db, 'apsInvoices', inv.id), {
        sentViaEmailAt: today,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `apsInvoices/${inv.id}`);
    }
  };

  const handleDeleteInvoice = async (inv: ApsInvoice) => {
    try {
      await deleteDoc(doc(db, 'apsInvoices', inv.id));
      onNotify(`Fattura ${inv.invoiceNumber} eliminata.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `apsInvoices/${inv.id}`);
    }
  };

  const handleSaveBudgetAndAccounts = async () => {
    setSavingBudget(true);
    try {
      const nextApsConfig: ApsConfig = {
        ...cfg,
        budgetTargets: budgetDraft,
        bankAccountName: bankNameDraft.trim() || 'Conto Corrente APS',
        bankInitialBalance: Number(bankInitDraft) || 0,
        cashInitialBalance: Number(cashInitDraft) || 0,
      };
      await setDoc(doc(db, 'settings', 'workspace'), {
        ...settings,
        apsConfig: nextApsConfig,
        workspaceId: WORKSPACE_ID,
        updatedBy: userUid,
        updatedAt: serverTimestamp(),
      });
      onNotify('Preventivo e saldi Cassa/Banca salvati.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/workspace');
    } finally {
      setSavingBudget(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 p-1 bg-canvas border border-line rounded-lg">
          {(
            [
              ['sdi', `Fatturazione Elettronica SDI (${invoices.length})`],
              ['regime398', 'Contabilità L. 398/91 & Corrispettivi'],
              ['bilancio', 'Bilancio Preventivo/Consuntivo & Cassa/Banca'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                subTab === id ? 'bg-surface text-brand shadow-xs' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {subTab === 'sdi' && (
          <button
            type="button"
            onClick={() => setShowNewInv((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90"
          >
            <Plus className="w-3.5 h-3.5" />
            Nuova Fattura SDI (PA / Privati)
          </button>
        )}
      </div>

      {/* TAB 1: FATTURAZIONE ELETTRONICA SDI */}
      {subTab === 'sdi' && (
        <div className="space-y-4">
          {showNewInv && (
            <form
              onSubmit={handleCreateInvoice}
              className="bg-surface border border-line rounded-xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-line pb-3">
                <h3 className="text-sm font-semibold text-ink">
                  Emetti Fattura Elettronica FatturaPA v1.2 (SDI)
                </h3>
                <span className="text-xs font-mono text-ink-muted">
                  Progressivo: {nextInvoiceNumber(invoices, Number(invDate.slice(0, 4)) || currentYear)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="space-y-1 block">
                  <span className="text-xs text-ink-muted">Destinatario tipo</span>
                  <select
                    value={invFormat}
                    onChange={(e) => {
                      const fmt = e.target.value as 'FPR12' | 'FPA12';
                      setInvFormat(fmt);
                      setInvSdi(fmt === 'FPA12' ? '' : '0000000');
                    }}
                    className="w-full px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
                  >
                    <option value="FPR12">Privato / Azienda (FPR12)</option>
                    <option value="FPA12">Pubblica Amministrazione (FPA12)</option>
                  </select>
                </label>

                <label className="space-y-1 block">
                  <span className="text-xs text-ink-muted">Tipo documento</span>
                  <select
                    value={invDocType}
                    onChange={(e) => setInvDocType(e.target.value as ApsInvoice['documentType'])}
                    className="w-full px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
                  >
                    <option value="TD01">TD01 · Fattura</option>
                    <option value="TD04">TD04 · Nota di Credito</option>
                    <option value="TD06">TD06 · Parcella</option>
                  </select>
                </label>

                <label className="space-y-1 block">
                  <span className="text-xs text-ink-muted">Data emissione</span>
                  <input
                    type="date"
                    required
                    value={invDate}
                    onChange={(e) => setInvDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono bg-canvas border border-line rounded-lg"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="text-xs text-ink-muted">Regime fiscale</span>
                  <select
                    value={invRegime}
                    onChange={(e) => {
                      const reg = e.target.value as ApsInvoice['regime'];
                      setInvRegime(reg);
                      if (reg === 'esente_art10' || reg === 'fuori_campo') setInvVatRate('0');
                      else if (invVatRate === '0') setInvVatRate('22');
                    }}
                    className="w-full px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
                  >
                    <option value="L398_91">Regime L. 398/91 (IVA 50%)</option>
                    <option value="esente_art10">Esente IVA Art. 10</option>
                    <option value="fuori_campo">Fuori campo IVA Art. 4</option>
                    <option value="ordinario">Regime Ordinario</option>
                  </select>
                </label>

                <label className="space-y-1 block sm:col-span-2">
                  <span className="text-xs text-ink-muted">Ragione sociale / Ente PA / Nome *</span>
                  <input
                    type="text"
                    required
                    value={invRecipient}
                    onChange={(e) => setInvRecipient(e.target.value)}
                    placeholder="Es. Municipio V Roma Capitale / Sponsor Locale SRL"
                    className="w-full px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="text-xs text-ink-muted">P.IVA / Codice Fiscale</span>
                  <input
                    type="text"
                    value={invTaxId}
                    onChange={(e) => setInvTaxId(e.target.value.toUpperCase())}
                    placeholder="IT01234567890"
                    className="w-full px-3 py-2 text-xs font-mono uppercase bg-canvas border border-line rounded-lg"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="text-xs text-ink-muted">
                    {invFormat === 'FPA12' ? 'Codice Univoco PA (6 car.)' : 'Codice SDI (7 car.)'}
                  </span>
                  <input
                    type="text"
                    value={invSdi}
                    onChange={(e) => setInvSdi(e.target.value.toUpperCase())}
                    placeholder={invFormat === 'FPA12' ? 'UF1234' : '0000000'}
                    maxLength={7}
                    className="w-full px-3 py-2 text-xs font-mono uppercase bg-canvas border border-line rounded-lg"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="text-xs text-ink-muted">PEC destinatario</span>
                  <input
                    type="email"
                    value={invPec}
                    onChange={(e) => setInvPec(e.target.value)}
                    placeholder="ente@pec.it"
                    className="w-full px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="text-xs text-ink-muted">Email copia di cortesia</span>
                  <input
                    type="email"
                    value={invEmail}
                    onChange={(e) => setInvEmail(e.target.value)}
                    placeholder="amministrazione@ente.it"
                    className="w-full px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
                  />
                </label>

                <label className="space-y-1 block sm:col-span-2">
                  <span className="text-xs text-ink-muted">Indirizzo destinatario</span>
                  <input
                    type="text"
                    value={invAddr}
                    onChange={(e) => setInvAddr(e.target.value)}
                    placeholder="Via..., CAP, Comune"
                    className="w-full px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
                  />
                </label>

                <label className="space-y-1 block sm:col-span-2">
                  <span className="text-xs text-ink-muted">Descrizione prestazione / convenzione / sponsorizzazione *</span>
                  <input
                    type="text"
                    required
                    value={invDesc}
                    onChange={(e) => setInvDesc(e.target.value)}
                    placeholder="Es. Convenzione attività culturale estiva / Sponsorizzazione"
                    className="w-full px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="text-xs text-ink-muted">Imponibile (€) *</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={invNet}
                    onChange={(e) => setInvNet(e.target.value)}
                    placeholder="500.00"
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-canvas border border-line rounded-lg"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="text-xs text-ink-muted">Aliquota IVA (%)</span>
                  <select
                    value={invVatRate}
                    disabled={invRegime === 'esente_art10' || invRegime === 'fuori_campo'}
                    onChange={(e) => setInvVatRate(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono bg-canvas border border-line rounded-lg disabled:opacity-50"
                  >
                    <option value="0">0%</option>
                    <option value="4">4%</option>
                    <option value="5">5%</option>
                    <option value="10">10%</option>
                    <option value="22">22%</option>
                  </select>
                </label>

                <label className="space-y-1 block">
                  <span className="text-xs text-ink-muted">Modalità incasso</span>
                  <select
                    value={invPayMethod}
                    onChange={(e) => setInvPayMethod(e.target.value as ApsInvoice['paymentMethod'])}
                    className="w-full px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
                  >
                    <option value="bonifico">Bonifico (MP05)</option>
                    <option value="pos">POS / Carta (MP08)</option>
                    <option value="carta_online">Carta Online (MP08)</option>
                    <option value="contanti">Contanti (MP01)</option>
                  </select>
                </label>

                <label className="space-y-1 block sm:col-span-3">
                  <span className="text-xs text-ink-muted">Note in fattura (CIG/CUP per PA, riferimenti)</span>
                  <input
                    type="text"
                    value={invNotes}
                    onChange={(e) => setInvNotes(e.target.value)}
                    placeholder="Es. Esente bollo APS Art. 82 c. 5 D.Lgs. 117/2017 · CIG..."
                    className="w-full px-3 py-2 text-xs bg-canvas border border-line rounded-lg"
                  />
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
                <button
                  type="button"
                  onClick={() => setShowNewInv(false)}
                  className="px-3 py-1.5 text-xs text-ink-muted hover:text-ink"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={savingInv}
                  className="px-4 py-2 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90"
                >
                  {savingInv ? 'Salvataggio...' : 'Emetti Fattura SDI'}
                </button>
              </div>
            </form>
          )}

          {/* Invoices Table */}
          <div className="bg-surface border border-line rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-line bg-canvas text-ink-muted">
                  <th className="py-2.5 px-3 font-medium">Numero / Data</th>
                  <th className="py-2.5 px-3 font-medium">Destinatario / SDI</th>
                  <th className="py-2.5 px-3 font-medium">Descrizione & Regime</th>
                  <th className="py-2.5 px-3 font-medium text-right">Totale</th>
                  <th className="py-2.5 px-3 font-medium">Stato SDI</th>
                  <th className="py-2.5 px-3 font-medium text-right">Azioni XML / Mail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {sortedInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-ink-muted">
                      Nessuna fattura elettronica emessa. Clicca su “Nuova Fattura SDI” per generare il file XML FatturaPA v1.2 pronto per PA o privati.
                    </td>
                  </tr>
                ) : (
                  sortedInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-canvas/60">
                      <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                        <div className="font-semibold text-ink">{inv.invoiceNumber}</div>
                        <div className="text-[11px] text-ink-muted">
                          {inv.issueDate} · {inv.format}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-ink">{inv.recipientName}</div>
                        <div className="text-[11px] font-mono text-ink-muted">
                          SDI: {inv.recipientSdiCode || '0000000'}
                          {inv.recipientTaxId ? ` · ${inv.recipientTaxId}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="text-ink line-clamp-1">{inv.description}</div>
                        <div className="text-[11px] text-ink-muted">{regimeLabel(inv.regime)}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-ink">{formatEuro(inv.totalAmount)}</div>
                        <div className="text-[11px] text-ink-muted">
                          Imp. {formatEuro(inv.netAmount)} + IVA {inv.vatRate}%
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <select
                          value={inv.status}
                          onChange={(e) =>
                            handleInvoiceStatus(inv, e.target.value as ApsInvoice['status'])
                          }
                          className="px-2 py-1 text-[11px] bg-canvas border border-line rounded-md font-medium"
                        >
                          <option value="bozza">Bozza</option>
                          <option value="emessa">Emessa</option>
                          <option value="inviata_sdi">Inviata a SDI</option>
                          <option value="pagata">Incassata</option>
                        </select>
                        {inv.sentViaEmailAt && (
                          <div className="text-[10px] text-accent mt-0.5">
                            Mail: {inv.sentViaEmailAt}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              downloadFatturaSdiXml(inv, cfg);
                              onNotify(`XML FatturaPA ${inv.invoiceNumber} scaricato per invio SDI.`);
                            }}
                            title="Scarica XML FatturaPA v1.2 SDI"
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-accent border border-line rounded hover:border-accent"
                          >
                            <FileCode2 className="w-3.5 h-3.5" />
                            XML SDI
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadInvoiceHtml(inv, cfg)}
                            title="Stampa / Salva PDF"
                            className="p-1.5 text-ink-muted hover:text-ink border border-line rounded"
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </button>
                          <a
                            href={buildInvoiceEmailUrl(inv, cfg)}
                            onClick={() => handleMarkInvoiceEmailed(inv)}
                            title="Invia fattura via email"
                            className="p-1.5 text-ink-muted hover:text-brand border border-line rounded inline-flex"
                          >
                            <Mail className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => handleDeleteInvoice(inv)}
                            title="Elimina fattura"
                            className="p-1.5 text-ink-muted hover:text-danger"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: CONTABILITÀ L. 398/91 & REGISTRO CORRISPETTIVI */}
      {subTab === 'regime398' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-surface border border-line rounded-xl p-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-accent/12 text-accent flex items-center justify-center">
                <Calculator className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-semibold text-ink">
                  Contabilità Agevolata L. 398/1991 · Registro Corrispettivi (D.M. 11/02/1997)
                </div>
                <div className="text-xs text-ink-muted">
                  Detrazione IVA forfettaria al 50% · Coefficiente redditività IRES 3% · Plafond 400.000 €/anno
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={year398}
                onChange={(e) => setYear398(Number(e.target.value))}
                className="px-3 py-1.5 text-xs font-mono bg-canvas border border-line rounded-lg"
              >
                {[currentYear - 2, currentYear - 1, currentYear, currentYear + 1].map((y) => (
                  <option key={y} value={y}>
                    Anno {y}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => exportRegistro398Csv(summary398, invoices)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-accent border border-line rounded-lg hover:border-accent"
              >
                <Download className="w-3.5 h-3.5" />
                Esporta Registro CSV
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-surface border border-line rounded-xl p-4">
              <div className="text-xs text-ink-muted">Proventi Commerciali {year398}</div>
              <div className="text-xl font-bold font-mono tabular-nums text-ink mt-1">
                {formatEuro(summary398.totalCommercialRevenue)}
              </div>
              <div className="text-[11px] text-ink-muted mt-1">
                Fatture {formatEuro(summary398.commercialInvoicesNet)} + Bar/Eventi{' '}
                {formatEuro(summary398.commercialCashBar)}
              </div>
            </div>

            <div className="bg-surface border border-line rounded-xl p-4">
              <div className="text-xs text-ink-muted">IVA da Versare (Forfait 50%)</div>
              <div className="text-xl font-bold font-mono tabular-nums text-brand mt-1">
                {formatEuro(summary398.ivaDueForfait50)}
              </div>
              <div className="text-[11px] text-ink-muted mt-1">
                Su {formatEuro(summary398.ivaCollected)} IVA incassata in fattura
              </div>
            </div>

            <div className="bg-surface border border-line rounded-xl p-4">
              <div className="text-xs text-ink-muted">Imponibile IRES (3%)</div>
              <div className="text-xl font-bold font-mono tabular-nums text-accent mt-1">
                {formatEuro(summary398.taxableIncome3Percent)}
              </div>
              <div className="text-[11px] text-ink-muted mt-1">
                Stima imposta IRES 24%: {formatEuro(summary398.estimatedIres24)}
              </div>
            </div>

            <div className="bg-surface border border-line rounded-xl p-4">
              <div className="text-xs text-ink-muted">Soglia Plafond L. 398/91</div>
              <div className="text-xl font-bold font-mono tabular-nums text-ink mt-1">
                {summary398.plafondPercent}%
              </div>
              <div className="w-full h-1.5 bg-canvas rounded-full overflow-hidden mt-2">
                <div
                  className="h-full bg-accent"
                  style={{ width: `${Math.min(100, summary398.plafondPercent)}%` }}
                />
              </div>
              <div className="text-[11px] text-ink-muted mt-1">
                Limite annuo: {formatEuro(summary398.plafondLimit)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: BILANCIO PREVENTIVO / CONSUNTIVO SU INTERVALLO DATE + CASSA / BANCA */}
      {subTab === 'bilancio' && (
        <div className="space-y-4">
          {/* Cassa & Banca Overview */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-surface border border-line rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <Wallet className="w-4 h-4 text-brand" />
                  Cassa Contanti Casale
                </div>
                <span className="text-lg font-bold font-mono tabular-nums text-ink">
                  {formatEuro(periodReport.cashBalanceEstimate)}
                </span>
              </div>
              <label className="flex items-center justify-between gap-3 text-xs text-ink-muted">
                <span>Fondo iniziale periodo (€)</span>
                <input
                  type="number"
                  step="0.01"
                  value={cashInitDraft}
                  onChange={(e) => setCashInitDraft(e.target.value)}
                  className="w-32 px-2.5 py-1 text-right font-mono bg-canvas border border-line rounded-md text-ink"
                />
              </label>
            </div>

            <div className="bg-surface border border-line rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <Landmark className="w-4 h-4 text-accent" />
                  {bankNameDraft || 'Conto Corrente / POS'}
                </div>
                <span className="text-lg font-bold font-mono tabular-nums text-ink">
                  {formatEuro(periodReport.bankBalanceEstimate)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={bankNameDraft}
                  onChange={(e) => setBankNameDraft(e.target.value)}
                  placeholder="Nome conto banca"
                  className="px-2.5 py-1 text-xs bg-canvas border border-line rounded-md"
                />
                <input
                  type="number"
                  step="0.01"
                  value={bankInitDraft}
                  onChange={(e) => setBankInitDraft(e.target.value)}
                  placeholder="Saldo iniziale €"
                  className="px-2.5 py-1 text-xs text-right font-mono bg-canvas border border-line rounded-md"
                />
              </div>
            </div>
          </div>

          {/* Period Selector + Actions */}
          <div className="bg-surface border border-line rounded-xl p-4 flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <label className="space-y-1 block">
                <span className="text-[11px] font-medium text-ink-muted">Dal</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="px-3 py-1.5 text-xs font-mono bg-canvas border border-line rounded-lg"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-[11px] font-medium text-ink-muted">Al</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="px-3 py-1.5 text-xs font-mono bg-canvas border border-line rounded-lg"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSaveBudgetAndAccounts}
                disabled={savingBudget}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-accent border border-line rounded-lg hover:border-accent"
              >
                <Save className="w-3.5 h-3.5" />
                {savingBudget ? 'Salvataggio...' : 'Salva Preventivo & Saldi'}
              </button>
              <button
                type="button"
                onClick={() => downloadPeriodReportHtml(periodReport, cfg)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-brand-ink bg-brand rounded-lg hover:opacity-90"
              >
                <Download className="w-3.5 h-3.5" />
                Relazione Bilancio PDF/Stampa
              </button>
            </div>
          </div>

          {/* Preventivo vs Consuntivo Table */}
          <div className="bg-surface border border-line rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-line bg-canvas text-ink-muted">
                  <th className="py-2.5 px-3 font-medium">Voce di Bilancio (Intervallo personalizzato)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Preventivo (€ editabile)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Consuntivo Automatico</th>
                  <th className="py-2.5 px-3 font-medium text-right">Scostamento</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {periodReport.rows.map((r) => (
                  <tr key={r.key} className="hover:bg-canvas/50">
                    <td className="py-2.5 px-3 font-medium text-ink">{r.label}</td>
                    <td className="py-2 px-3 text-right">
                      <input
                        type="number"
                        step="10"
                        value={budgetDraft[r.key] ?? 0}
                        onChange={(e) =>
                          setBudgetDraft((prev) => ({
                            ...prev,
                            [r.key]: Number(e.target.value) || 0,
                          }))
                        }
                        className="w-28 px-2 py-1 text-right font-mono tabular-nums bg-canvas border border-line rounded"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-ink">
                      {formatEuro(r.actual)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                        r.type === 'entrata'
                          ? r.variance >= 0
                            ? 'text-accent'
                            : 'text-warn'
                          : r.variance <= 0
                            ? 'text-accent'
                            : 'text-danger'
                      }`}
                    >
                      {r.variance >= 0 ? '+' : ''}
                      {formatEuro(r.variance)}
                    </td>
                  </tr>
                ))}
                <tr className="bg-canvas font-semibold">
                  <td className="py-3 px-3 text-ink">
                    <span className="inline-flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-brand" />
                      Avanzo / Disavanzo Netto del Periodo
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">
                    {formatEuro(periodReport.netBudget)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-brand">
                    {formatEuro(periodReport.netActual)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">
                    <span className="inline-flex items-center gap-1 text-accent">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {periodReport.netActual - periodReport.netBudget >= 0 ? '+' : ''}
                      {formatEuro(periodReport.netActual - periodReport.netBudget)}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
