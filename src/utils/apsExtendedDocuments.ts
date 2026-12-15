import type {
  ApsConfig,
  ApsEventRegistration,
  ApsInvoice,
  ApsMember,
  ApsPayment,
  CashEntry,
  CourseItem,
} from '../types';
import { formatEuro } from '../types';

function escapeXml(val: string): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtml(val: string): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function triggerDownload(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// --- 1. Fatturazione Elettronica SDI (FatturaPA XML v1.2) ---

export function nextInvoiceNumber(invoices: ApsInvoice[], year: number): string {
  const prefix = `FT-${year}-`;
  let maxSeq = 0;
  invoices.forEach((inv) => {
    if (inv.invoiceNumber.startsWith(prefix)) {
      const seq = Number.parseInt(inv.invoiceNumber.slice(prefix.length), 10);
      if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
    }
  });
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

export function regimeLabel(regime: ApsInvoice['regime']): string {
  switch (regime) {
    case 'L398_91':
      return 'Regime forfettario L. 398/1991';
    case 'esente_art10':
      return 'Esente IVA Art. 10 DPR 633/72';
    case 'fuori_campo':
      return 'Fuori campo IVA Art. 4 DPR 633/72';
    default:
      return 'Regime ordinario';
  }
}

export function downloadFatturaSdiXml(invoice: ApsInvoice, cfg: ApsConfig) {
  const senderVat = (cfg.vatNumber || cfg.fiscalCode || '00000000000').replace(/\s+/g, '');
  const senderCf = (cfg.fiscalCode || senderVat).replace(/\s+/g, '');
  const progressiveId = invoice.invoiceNumber.replace(/[^a-zA-Z0-9]/g, '').slice(-5) || '00001';
  const sdiDest =
    invoice.recipientSdiCode.trim().toUpperCase() ||
    (invoice.format === 'FPA12' ? '000000' : '0000000');
  const regimeCode = invoice.regime === 'L398_91' ? 'RF01' : 'RF01';
  const naturaXml =
    invoice.vatRate === 0
      ? `<Natura>${invoice.regime === 'esente_art10' ? 'N4' : 'N2.2'}</Natura>`
      : '';
  const modalitaPag =
    invoice.paymentMethod === 'bonifico'
      ? 'MP05'
      : invoice.paymentMethod === 'pos' || invoice.paymentMethod === 'carta_online'
        ? 'MP08'
        : 'MP01';

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<p:FatturaElettronica versione="${invoice.format}" xmlns:ds="http://www.w3.org/2000/09/xmldsig#" xmlns:p="http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <FatturaElettronicaHeader>
    <DatiTrasmissione>
      <IdTrasmittente>
        <IdPaese>IT</IdPaese>
        <IdCodice>${escapeXml(senderVat)}</IdCodice>
      </IdTrasmittente>
      <ProgressivoInvio>${escapeXml(progressiveId)}</ProgressivoInvio>
      <FormatoTrasmissione>${invoice.format}</FormatoTrasmissione>
      <CodiceDestinatario>${escapeXml(sdiDest)}</CodiceDestinatario>
      ${invoice.recipientPec ? `<PECDestinatario>${escapeXml(invoice.recipientPec)}</PECDestinatario>` : ''}
    </DatiTrasmissione>
    <CedentePrestatore>
      <DatiAnagrafici>
        <IdFiscaleIVA>
          <IdPaese>IT</IdPaese>
          <IdCodice>${escapeXml(senderVat)}</IdCodice>
        </IdFiscaleIVA>
        <CodiceFiscale>${escapeXml(senderCf)}</CodiceFiscale>
        <Anagrafica>
          <Denominazione>${escapeXml(cfg.legalName || 'Associazione APS')}</Denominazione>
        </Anagrafica>
        <RegimeFiscale>${regimeCode}</RegimeFiscale>
      </DatiAnagrafici>
      <Sede>
        <Indirizzo>${escapeXml(cfg.legalAddress || 'Roma')}</Indirizzo>
        <CAP>00172</CAP>
        <Comune>Roma</Comune>
        <Nazione>IT</Nazione>
      </Sede>
    </CedentePrestatore>
    <CessionarioCommittente>
      <DatiAnagrafici>
        <CodiceFiscale>${escapeXml(invoice.recipientTaxId || '00000000000')}</CodiceFiscale>
        <Anagrafica>
          <Denominazione>${escapeXml(invoice.recipientName)}</Denominazione>
        </Anagrafica>
      </DatiAnagrafici>
      <Sede>
        <Indirizzo>${escapeXml(invoice.recipientAddress || 'Italia')}</Indirizzo>
        <CAP>00100</CAP>
        <Comune>Roma</Comune>
        <Nazione>IT</Nazione>
      </Sede>
    </CessionarioCommittente>
  </FatturaElettronicaHeader>
  <FatturaElettronicaBody>
    <DatiGenerali>
      <DatiGeneraliDocumento>
        <TipoDocumento>${invoice.documentType}</TipoDocumento>
        <Divisa>EUR</Divisa>
        <Data>${escapeXml(invoice.issueDate)}</Data>
        <Numero>${escapeXml(invoice.invoiceNumber)}</Numero>
        <ImportoTotaleDocumento>${invoice.totalAmount.toFixed(2)}</ImportoTotaleDocumento>
        <Causale>${escapeXml(regimeLabel(invoice.regime))}</Causale>
      </DatiGeneraliDocumento>
    </DatiGenerali>
    <DatiBeniServizi>
      <DettaglioLinee>
        <NumeroLinea>1</NumeroLinea>
        <Descrizione>${escapeXml(invoice.description)}</Descrizione>
        <Quantita>1.00</Quantita>
        <PrezzoUnitario>${invoice.netAmount.toFixed(2)}</PrezzoUnitario>
        <PrezzoTotale>${invoice.netAmount.toFixed(2)}</PrezzoTotale>
        <AliquotaIVA>${invoice.vatRate.toFixed(2)}</AliquotaIVA>
        ${naturaXml}
      </DettaglioLinee>
      <DatiRiepilogo>
        <AliquotaIVA>${invoice.vatRate.toFixed(2)}</AliquotaIVA>
        ${naturaXml}
        <ImponibileImporto>${invoice.netAmount.toFixed(2)}</ImponibileImporto>
        <Imposta>${invoice.vatAmount.toFixed(2)}</Imposta>
        <EsigibilitaIVA>${invoice.format === 'FPA12' ? 'S' : 'I'}</EsigibilitaIVA>
      </DatiRiepilogo>
    </DatiBeniServizi>
    <DatiPagamento>
      <CondizioniPagamento>TP02</CondizioniPagamento>
      <DettaglioPagamento>
        <ModalitaPagamento>${modalitaPag}</ModalitaPagamento>
        <ImportoPagamento>${invoice.totalAmount.toFixed(2)}</ImportoPagamento>
        ${cfg.iban ? `<IBAN>${escapeXml(cfg.iban.replace(/\s+/g, ''))}</IBAN>` : ''}
      </DettaglioPagamento>
    </DatiPagamento>
  </FatturaElettronicaBody>
</p:FatturaElettronica>`;

  const safeFile = `IT${senderVat.replace(/[^a-zA-Z0-9]/g, '')}_${progressiveId}.xml`;
  triggerDownload(xml, safeFile, 'application/xml;charset=utf-8');
}

export function downloadInvoiceHtml(invoice: ApsInvoice, cfg: ApsConfig) {
  const html = `<!doctype html>
<html lang="it">
<head>
  <meta charset="utf-8" />
  <title>Fattura ${escapeHtml(invoice.invoiceNumber)} - ${escapeHtml(cfg.legalName)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #14191F; margin: 32px; line-height: 1.5; }
    .box { max-width: 780px; margin: 0 auto; border: 1px solid #d1d5db; border-radius: 10px; padding: 28px; }
    .row { display: flex; justify-content: space-between; gap: 24px; border-bottom: 1px solid #e5e7eb; padding-bottom: 16px; margin-bottom: 20px; }
    table { width: 100%; border-collapse: collapse; margin: 16px 0; }
    th, td { border: 1px solid #e5e7eb; padding: 10px; font-size: 13px; text-align: left; }
    th { background: #f9fafb; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .note { margin-top: 20px; font-size: 12px; color: #525C68; background: #f9fafb; padding: 12px; border-radius: 8px; }
    @media print { .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="box">
    <div class="row">
      <div>
        <h2 style="margin:0">${escapeHtml(cfg.legalName)}</h2>
        <div style="font-size:12px;color:#525C68">
          ${escapeHtml(cfg.legalAddress)}<br/>
          C.F.: ${escapeHtml(cfg.fiscalCode || '—')} · P.IVA: ${escapeHtml(cfg.vatNumber || '—')}<br/>
          RUNTS: ${escapeHtml(cfg.runtsNumber || '—')} · SDI: ${escapeHtml(cfg.sdiCode || '0000000')}
        </div>
      </div>
      <div style="text-align:right">
        <div style="font-size:12px;color:#525C68">${invoice.format === 'FPA12' ? 'FATTURA PA (FPA12)' : 'FATTURA ELETTRONICA (FPR12)'}</div>
        <h3 style="margin:4px 0">${escapeHtml(invoice.invoiceNumber)}</h3>
        <div style="font-size:12px">Data: ${escapeHtml(invoice.issueDate)}</div>
      </div>
    </div>

    <div style="margin-bottom:20px;font-size:13px">
      <strong>Destinatario:</strong> ${escapeHtml(invoice.recipientName)}<br/>
      C.F. / P.IVA: ${escapeHtml(invoice.recipientTaxId || '—')} · Codice SDI: ${escapeHtml(invoice.recipientSdiCode || '0000000')}
      ${invoice.recipientPec ? ` · PEC: ${escapeHtml(invoice.recipientPec)}` : ''}<br/>
      Indirizzo: ${escapeHtml(invoice.recipientAddress || '—')}
    </div>

    <table>
      <thead>
        <tr>
          <th>Descrizione prestazione / servizio</th>
          <th class="num">Imponibile</th>
          <th class="num">IVA %</th>
          <th class="num">Imposta</th>
          <th class="num">Totale</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>${escapeHtml(invoice.description)}</td>
          <td class="num">${formatEuro(invoice.netAmount)}</td>
          <td class="num">${invoice.vatRate}%</td>
          <td class="num">${formatEuro(invoice.vatAmount)}</td>
          <td class="num"><strong>${formatEuro(invoice.totalAmount)}</strong></td>
        </tr>
      </tbody>
    </table>

    <div class="note">
      <strong>Regime fiscale:</strong> ${escapeHtml(regimeLabel(invoice.regime))}<br/>
      ${cfg.iban ? `<strong>Coordinate bancarie IBAN:</strong> ${escapeHtml(cfg.iban)}<br/>` : ''}
      ${invoice.notes ? `<strong>Note:</strong> ${escapeHtml(invoice.notes)}<br/>` : ''}
      Copia di cortesia priva di valenza fiscale ai sensi dell’art. 21 DPR 633/72 — documento originale trasmesso via Sistema di Interscambio (SDI).
    </div>
    <p class="no-print" style="margin-top:16px;text-align:right">
      <button onclick="window.print()" style="padding:8px 14px;cursor:pointer">Stampa / Salva PDF</button>
    </p>
  </div>
</body>
</html>`;
  triggerDownload(html, `fattura-${invoice.invoiceNumber}.html`, 'text/html;charset=utf-8');
}

export function buildInvoiceEmailUrl(invoice: ApsInvoice, cfg: ApsConfig): string {
  const to = invoice.recipientEmail || invoice.recipientPec || '';
  const subject = `Fattura ${invoice.invoiceNumber} — ${cfg.legalName}`;
  const body = [
    `Gentile ${invoice.recipientName},`,
    '',
    `trasmettiamo riepilogo della fattura n. ${invoice.invoiceNumber} del ${invoice.issueDate} (${invoice.description}) per l'importo totale di ${formatEuro(invoice.totalAmount)}.`,
    cfg.iban ? `Coordinate IBAN per il saldo: ${cfg.iban}` : '',
    '',
    `Documento emesso in formato elettronico SDI (${invoice.format}).`,
    `Cordiali saluti,`,
    cfg.legalName,
  ]
    .filter(Boolean)
    .join('\n');
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function buildReceiptEmailUrl(payment: ApsPayment, memberEmail: string, cfg: ApsConfig): string {
  const subject = `Ricevuta ${payment.receiptNumber} — ${cfg.legalName}`;
  const body = [
    `Ciao ${payment.memberName},`,
    '',
    `confermiamo la ricezione del versamento di ${formatEuro(payment.amount)} in data ${payment.paymentDate}.`,
    `Numero ricevuta: ${payment.receiptNumber}`,
    `Causale: ${payment.causal}`,
    '',
    `Puoi scaricare la ricevuta ufficiale in formato stampabile anche dalla tua area soci.`,
    `Un caro saluto,`,
    cfg.legalName,
  ].join('\n');
  return `mailto:${encodeURIComponent(memberEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

// --- 2. Contabilità L. 398/91 (Registro Corrispettivi + Forfait IVA 50% + IRES 3%) ---

export interface Regime398Summary {
  year: number;
  commercialInvoicesNet: number;
  commercialInvoicesVat: number;
  commercialCashBar: number;
  totalCommercialRevenue: number;
  plafondLimit: number;
  plafondPercent: number;
  ivaCollected: number;
  ivaDueForfait50: number;
  taxableIncome3Percent: number;
  estimatedIres24: number;
}

export function computeRegime398Summary(
  year: number,
  invoices: ApsInvoice[],
  cashEntries: CashEntry[]
): Regime398Summary {
  const prefix = `${year}-`;
  const yearInvoices = invoices.filter(
    (i) => i.issueDate.startsWith(prefix) && i.status !== 'bozza'
  );
  const commercialInvoicesNet = yearInvoices.reduce((s, i) => s + i.netAmount, 0);
  const commercialInvoicesVat = yearInvoices.reduce((s, i) => s + i.vatAmount, 0);

  // Commercial bar/events cash inflows (excluding institutional mutualismo/casale)
  const commercialCashBar = cashEntries
    .filter(
      (c) =>
        c.date.startsWith(prefix) &&
        c.entryType !== 'uscita' &&
        (c.fund === 'taverna' || c.fund === 'eventi')
    )
    .reduce((s, c) => s + Math.max(0, c.amount), 0);

  const totalCommercialRevenue = commercialInvoicesNet + commercialCashBar;
  const plafondLimit = 400000;
  const plafondPercent = Math.min(100, Math.round((totalCommercialRevenue / plafondLimit) * 1000) / 10);
  // Under L. 398/91: 50% flat VAT deduction on collected VAT; 3% profitability coefficient for IRES
  const ivaCollected = commercialInvoicesVat;
  const ivaDueForfait50 = Math.round(ivaCollected * 0.5 * 100) / 100;
  const taxableIncome3Percent = Math.round(totalCommercialRevenue * 0.03 * 100) / 100;
  const estimatedIres24 = Math.round(taxableIncome3Percent * 0.24 * 100) / 100;

  return {
    year,
    commercialInvoicesNet,
    commercialInvoicesVat,
    commercialCashBar,
    totalCommercialRevenue,
    plafondLimit,
    plafondPercent,
    ivaCollected,
    ivaDueForfait50,
    taxableIncome3Percent,
    estimatedIres24,
  };
}

export function exportRegistro398Csv(summary: Regime398Summary, invoices: ApsInvoice[]) {
  const rows = [
    ['Anno', 'Numero', 'Data', 'Destinatario', 'Regime', 'Imponibile', 'IVA', 'Totale', 'IVA_Da_Versare_50pct'],
    ...invoices
      .filter((i) => i.issueDate.startsWith(`${summary.year}-`) && i.status !== 'bozza')
      .map((i) => [
        String(summary.year),
        i.invoiceNumber,
        i.issueDate,
        i.recipientName,
        i.regime,
        i.netAmount.toFixed(2),
        i.vatAmount.toFixed(2),
        i.totalAmount.toFixed(2),
        (i.vatAmount * 0.5).toFixed(2),
      ]),
  ];
  const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n');
  triggerDownload('\uFEFF' + csv, `registro-corrispettivi-398-${summary.year}.csv`, 'text/csv;charset=utf-8');
}

// --- 3. Bilancio Preventivo & Consuntivo su qualsiasi intervallo di date ---

export interface PeriodBudgetRow {
  key: string;
  label: string;
  type: 'entrata' | 'uscita';
  budget: number;
  actual: number;
  variance: number;
}

export interface CustomPeriodReport {
  fromDate: string;
  toDate: string;
  rows: PeriodBudgetRow[];
  totalBudgetIn: number;
  totalActualIn: number;
  totalBudgetOut: number;
  totalActualOut: number;
  netActual: number;
  netBudget: number;
  cashBalanceEstimate: number;
  bankBalanceEstimate: number;
}

export function computeCustomPeriodReport(
  fromDate: string,
  toDate: string,
  cashEntries: CashEntry[],
  apsPayments: ApsPayment[],
  invoices: ApsInvoice[],
  eventRegs: ApsEventRegistration[],
  courses: CourseItem[],
  cfg: ApsConfig
): CustomPeriodReport {
  const inRange = (d: string) => d >= fromDate && d <= toDate;
  const targets = cfg.budgetTargets || {};

  const paidMembership = apsPayments
    .filter((p) => p.status === 'pagato' && inRange(p.paymentDate))
    .reduce((s, p) => s + p.amount, 0);
  const paidEvents = eventRegs
    .filter((r) => r.paymentStatus === 'pagato' && !r.syncedToCash && inRange(r.eventDate))
    .reduce((s, r) => s + r.feeAmount, 0);
  const coursesCollected = courses.reduce((s, c) => s + c.collectedTotal, 0);

  const rangeCash = cashEntries.filter((c) => inRange(c.date));
  const instCashIn = rangeCash
    .filter((c) => c.entryType !== 'uscita' && (c.fund === 'fondo_casale' || c.fund === 'cassa_mutualismo'))
    .reduce((s, c) => s + Math.max(0, c.amount), 0);
  const instCashOut = rangeCash
    .filter((c) => c.entryType === 'uscita' && (c.fund === 'fondo_casale' || c.fund === 'cassa_mutualismo'))
    .reduce((s, c) => s + Math.abs(c.amount), 0);

  const divCashIn = rangeCash
    .filter((c) => c.entryType !== 'uscita' && (c.fund === 'taverna' || c.fund === 'eventi'))
    .reduce((s, c) => s + Math.max(0, c.amount), 0);
  const divCashOut = rangeCash
    .filter((c) => c.entryType === 'uscita' && (c.fund === 'taverna' || c.fund === 'eventi'))
    .reduce((s, c) => s + Math.abs(c.amount), 0);

  const paidInvoices = invoices
    .filter((i) => (i.status === 'pagata' || i.status === 'inviata_sdi' || i.status === 'emessa') && inRange(i.issueDate))
    .reduce((s, i) => s + i.totalAmount, 0);

  const fundRaisingIn = apsPayments
    .filter((p) => p.status === 'pagato' && p.etsSection === 'C_raccolta_fondi' && inRange(p.paymentDate))
    .reduce((s, p) => s + p.amount, 0);

  const A_in = paidMembership - fundRaisingIn + instCashIn + paidEvents + coursesCollected;
  const A_out = instCashOut;
  const B_in = divCashIn + paidInvoices;
  const B_out = divCashOut;
  const C_in = fundRaisingIn;
  const C_out = 0;

  const makeRow = (
    key: string,
    label: string,
    type: 'entrata' | 'uscita',
    actual: number
  ): PeriodBudgetRow => {
    const budget = Number(targets[key] || 0);
    return {
      key,
      label,
      type,
      budget,
      actual,
      variance: actual - budget,
    };
  };

  const rows: PeriodBudgetRow[] = [
    makeRow('A_in', 'Area A · Entrate Attività di Interesse Generale (Quote, Corsi, Eventi)', 'entrata', A_in),
    makeRow('A_out', 'Area A · Uscite Attività di Interesse Generale', 'uscita', A_out),
    makeRow('B_in', 'Area B · Entrate Attività Diverse (Bar, Fatture SDI, Servizi)', 'entrata', B_in),
    makeRow('B_out', 'Area B · Uscite Attività Diverse', 'uscita', B_out),
    makeRow('C_in', 'Area C · Entrate Raccolta Fondi e Donazioni', 'entrata', C_in),
    makeRow('C_out', 'Area C · Uscite Raccolta Fondi', 'uscita', C_out),
  ];

  const totalBudgetIn = rows.filter((r) => r.type === 'entrata').reduce((s, r) => s + r.budget, 0);
  const totalActualIn = rows.filter((r) => r.type === 'entrata').reduce((s, r) => s + r.actual, 0);
  const totalBudgetOut = rows.filter((r) => r.type === 'uscita').reduce((s, r) => s + r.budget, 0);
  const totalActualOut = rows.filter((r) => r.type === 'uscita').reduce((s, r) => s + r.actual, 0);

  // Estimate Cash vs Bank liquidity
  const cashDelta = rangeCash.reduce(
    (s, c) => s + (c.entryType === 'uscita' ? -Math.abs(c.amount) : Math.max(0, c.amount - (c.electronicAmount || 0))),
    0
  );
  const electronicCashDelta = rangeCash.reduce((s, c) => s + (c.electronicAmount || 0), 0);
  const bankPayments = apsPayments
    .filter((p) => p.status === 'pagato' && p.method !== 'contanti' && inRange(p.paymentDate))
    .reduce((s, p) => s + p.amount, 0);
  const cashPayments = apsPayments
    .filter((p) => p.status === 'pagato' && p.method === 'contanti' && inRange(p.paymentDate))
    .reduce((s, p) => s + p.amount, 0);

  return {
    fromDate,
    toDate,
    rows,
    totalBudgetIn,
    totalActualIn,
    totalBudgetOut,
    totalActualOut,
    netActual: totalActualIn - totalActualOut,
    netBudget: totalBudgetIn - totalBudgetOut,
    cashBalanceEstimate: (cfg.cashInitialBalance || 0) + cashDelta + cashPayments,
    bankBalanceEstimate: (cfg.bankInitialBalance || 0) + electronicCashDelta + bankPayments + paidInvoices,
  };
}

export function downloadPeriodReportHtml(report: CustomPeriodReport, cfg: ApsConfig) {
  const rowsHtml = report.rows
    .map(
      (r) => `<tr>
      <td>${escapeHtml(r.label)}</td>
      <td class="num">${formatEuro(r.budget)}</td>
      <td class="num">${formatEuro(r.actual)}</td>
      <td class="num">${r.variance >= 0 ? '+' : ''}${formatEuro(r.variance)}</td>
    </tr>`
    )
    .join('');

  const html = `<!doctype html>
<html lang="it">
<head>
  <meta charset="utf-8" />
  <title>Bilancio Preventivo e Consuntivo ${report.fromDate} - ${report.toDate}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #14191F; margin: 32px; }
    h1 { font-size: 20px; margin: 0 0 4px; }
    table { width: 100%; border-collapse: collapse; margin-top: 18px; }
    th, td { border: 1px solid #d1d5db; padding: 9px 10px; font-size: 13px; text-align: left; }
    th { background: #f3f4f6; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .sum { font-weight: 700; background: #f9fafb; }
    @media print { .no-print { display: none; } }
  </style>
</head>
<body>
  <h1>${escapeHtml(cfg.legalName)} — Relazione Bilancio Preventivo & Consuntivo</h1>
  <div style="font-size:12px;color:#525C68">
    Periodo analizzato: <strong>${escapeHtml(report.fromDate)}</strong> → <strong>${escapeHtml(report.toDate)}</strong> ·
    C.F.: ${escapeHtml(cfg.fiscalCode || '—')} · RUNTS: ${escapeHtml(cfg.runtsNumber || '—')}
  </div>
  <table>
    <thead>
      <tr>
        <th>Voce Rendiconto ETS</th>
        <th class="num">Preventivo</th>
        <th class="num">Consuntivo</th>
        <th class="num">Scostamento</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
      <tr class="sum">
        <td>Totale Entrate</td>
        <td class="num">${formatEuro(report.totalBudgetIn)}</td>
        <td class="num">${formatEuro(report.totalActualIn)}</td>
        <td class="num">${formatEuro(report.totalActualIn - report.totalBudgetIn)}</td>
      </tr>
      <tr class="sum">
        <td>Totale Uscite</td>
        <td class="num">${formatEuro(report.totalBudgetOut)}</td>
        <td class="num">${formatEuro(report.totalActualOut)}</td>
        <td class="num">${formatEuro(report.totalActualOut - report.totalBudgetOut)}</td>
      </tr>
      <tr class="sum">
        <td>Avanzo / Disavanzo del periodo</td>
        <td class="num">${formatEuro(report.netBudget)}</td>
        <td class="num">${formatEuro(report.netActual)}</td>
        <td class="num">${formatEuro(report.netActual - report.netBudget)}</td>
      </tr>
    </tbody>
  </table>
  <p style="font-size:12px;color:#525C68;margin-top:16px">
    Disponibilità stimata Cassa Contanti: <strong>${formatEuro(report.cashBalanceEstimate)}</strong> ·
    Conto Banca / POS (${escapeHtml(cfg.bankAccountName || 'Conto Corrente')}): <strong>${formatEuro(report.bankBalanceEstimate)}</strong>
  </p>
  <p class="no-print"><button onclick="window.print()" style="padding:8px 14px;cursor:pointer">Stampa / Salva PDF</button></p>
</body>
</html>`;
  triggerDownload(html, `bilancio-preventivo-consuntivo-${report.fromDate}_${report.toDate}.html`, 'text/html;charset=utf-8');
}

// --- 4. Importazione CSV Anagrafiche Soci ---

export interface ParsedCsvMemberRow {
  fullName: string;
  fiscalCode: string;
  birthDate: string;
  birthPlace: string;
  address: string;
  email: string;
  phone: string;
  category: ApsMember['category'];
  annualFee: number;
  cardExpiry: string;
}

export function parseMembersCsv(rawCsv: string, defaultFee: number): ParsedCsvMemberRow[] {
  const lines = rawCsv
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const sep = lines[0].includes(';') ? ';' : ',';
  const splitLine = (line: string) =>
    line
      .split(sep)
      .map((cell) => cell.trim().replace(/^"|"$/g, '').replace(/""/g, '"'));

  const headers = splitLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const idx = (...aliases: string[]) =>
    headers.findIndex((h) => aliases.some((a) => h.includes(a)));

  const iName = idx('nomecognome', 'nominativo', 'fullname', 'nome');
  const iSurname = idx('cognome', 'surname');
  const iCf = idx('codicefiscale', 'fiscalcode', 'cf');
  const iBirth = idx('datanascita', 'birthdate', 'nascita');
  const iPlace = idx('luogonascita', 'birthplace', 'comune');
  const iAddr = idx('indirizzo', 'address', 'residenza');
  const iEmail = idx('email', 'mail');
  const iPhone = idx('telefono', 'cellulare', 'phone');
  const iCat = idx('categoria', 'ruolo', 'category');
  const iFee = idx('quota', 'fee');
  const iExp = idx('scadenza', 'expiry');

  const currentYear = new Date().getFullYear();
  const parsed: ParsedCsvMemberRow[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitLine(lines[i]);
    let fullName = iName >= 0 ? cols[iName] || '' : cols[0] || '';
    if (iSurname >= 0 && iSurname !== iName && cols[iSurname]) {
      fullName = `${fullName} ${cols[iSurname]}`.trim();
    }
    if (fullName.trim().length < 2) continue;

    const rawCat = (iCat >= 0 ? cols[iCat] || '' : '').toLowerCase();
    let category: ApsMember['category'] = 'ordinario';
    if (rawCat.includes('volont')) category = 'volontario';
    else if (rawCat.includes('fondat')) category = 'fondatore';
    else if (rawCat.includes('sosten')) category = 'sostenitore';

    const feeNum = iFee >= 0 ? Number(cols[iFee]?.replace(',', '.')) : NaN;
    parsed.push({
      fullName: fullName.slice(0, 100),
      fiscalCode: (iCf >= 0 ? cols[iCf] || '' : '').toUpperCase().slice(0, 20),
      birthDate: (iBirth >= 0 ? cols[iBirth] || '' : '').slice(0, 20),
      birthPlace: (iPlace >= 0 ? cols[iPlace] || '' : '').slice(0, 80),
      address: (iAddr >= 0 ? cols[iAddr] || '' : '').slice(0, 160),
      email: (iEmail >= 0 ? cols[iEmail] || '' : '').slice(0, 120),
      phone: (iPhone >= 0 ? cols[iPhone] || '' : '').slice(0, 30),
      category,
      annualFee: Number.isFinite(feeNum) && feeNum >= 0 ? feeNum : defaultFee,
      cardExpiry: (iExp >= 0 ? cols[iExp] || '' : '') || `${currentYear}-12-31`,
    });
  }
  return parsed;
}

// --- 5. Modelli Fac-Simile Associativi, Documenti PDF & GDPR ---

export interface BuiltinTemplate {
  id: string;
  title: string;
  category:
    | 'verbale_assemblea'
    | 'verbale_direttivo'
    | 'ammissione'
    | 'convocazione'
    | 'privacy_gdpr';
  content: string;
}

export const BUILTIN_APS_TEMPLATES: BuiltinTemplate[] = [
  {
    id: 'tpl-verbale-assemblea',
    title: 'Fac-simile Verbale Assemblea Ordinaria Soci (Approvazione Bilancio ETS)',
    category: 'verbale_assemblea',
    content: `VERBALE DI ASSEMBLEA ORDINARIA DEI SOCI DI {{ente}}

Il giorno {{data}}, alle ore 18:30, presso la sede sociale in {{indirizzo}}, si è riunita in seconda convocazione l'Assemblea Ordinaria dei Soci di {{ente}} (C.F. {{cf}} - RUNTS {{runts}}) per discutere e deliberare sul seguente Ordine del Giorno:
1. Approvazione del Rendiconto per Cassa ETS (Modello D) esercizio {{anno}};
2. Programma delle attività associative e bilancio preventivo;
3. Varie ed eventuali.

Assume la presidenza dell'Assemblea {{presidente}}, il quale constata la regolarità della convocazione e la validità della seduta. Viene chiamato a fungere da segretario verbalizzante: ____________________.

Dopo ampia discussione, l'Assemblea DELIBERA all'unanimità di approvare il Rendiconto ETS e autorizza il deposito telematico sul portale RUNTS entro i termini di legge (30 giugno).

Null'altro essendovi da deliberare, la seduta è tolta alle ore ______.

Il Presidente                                   Il Segretario
{{presidente}}                                  ____________________`,
  },
  {
    id: 'tpl-verbale-direttivo',
    title: 'Fac-simile Verbale Consiglio Direttivo (Ammissione Nuovi Soci)',
    category: 'verbale_direttivo',
    content: `VERBALE DEL CONSIGLIO DIRETTIVO DI {{ente}}

In data {{data}}, presso la sede di {{indirizzo}}, si è riunito il Consiglio Direttivo di {{ente}} (C.F. {{cf}}).
Ordine del Giorno:
1. Esame e delibera sulle domande di ammissione a socio pervenute;
2. Aggiornamento del Libro Soci digitale conforme al D.Lgs. 117/2017;
3. Organizzazione attività e calendario eventi.

Il Consiglio Direttivo esamina le domande pervenute e, accertati i requisiti statutari, DELIBERA l'ammissione dei nuovi associati disponendone l'iscrizione progressiva nel Libro Soci.

Letto, approvato e sottoscritto.
Il Presidente: {{presidente}}`,
  },
  {
    id: 'tpl-convocazione',
    title: 'Fac-simile Convocazione Assemblea Soci',
    category: 'convocazione',
    content: `CONVOCAZIONE ASSEMBLEA DEI SOCI — {{ente}}

Care socie e cari soci,
ai sensi dello Statuto vigente è convocata l'Assemblea Ordinaria dei Soci di {{ente}} presso {{indirizzo}} per il giorno {{data}} (prima convocazione ore 08:00, seconda convocazione ore 18:30).

Ordine del giorno:
- Verifica attività in corso e turni volontari;
- Rendiconto economico e rinnovo tesseramenti (quota {{quota}});
- Proposte e votazioni collettive.

La partecipazione di tutte e tutti è fondamentale per la vita democratica del Casale.
Il Direttivo di {{ente}}`,
  },
  {
    id: 'tpl-ammissione',
    title: 'Fac-simile Modulo Cartaceo Domanda Ammissione Socio APS',
    category: 'ammissione',
    content: `DOMANDA DI AMMISSIONE A SOCIO — {{ente}} (C.F. {{cf}})

Il/La sottoscritto/a ______________________________________, nato/a a ______________________ il ____________, C.F. ________________________, residente in ______________________________________, email __________________________, tel. ______________________,

CHIEDE di essere ammesso/a quale socio/a di {{ente}}, dichiarando di conoscere e accettare integralmente lo Statuto associativo, i regolamenti interni e di versare la quota associativa annuale di {{quota}} (IBAN: {{iban}}).

Autorizza il trattamento dei dati personali ai sensi del Reg. UE 2016/679 (GDPR) per le finalità istituzionali e la tenuta del Libro Soci RUNTS.

Luogo e data: {{indirizzo}}, {{data}}
Firma del richiedente: ______________________________`,
  },
  {
    id: 'tpl-gdpr',
    title: 'Informativa Privacy GDPR Art. 13 Reg. UE 2016/679',
    category: 'privacy_gdpr',
    content: `INFORMATIVA SUL TRATTAMENTO DEI DATI PERSONALI (ART. 13 REG. UE 2016/679 - GDPR)

Titolare del Trattamento: {{ente}}, sede legale {{indirizzo}}, C.F. {{cf}}, Referente Privacy: {{gdpr}}.

1. Finalità e base giuridica: I dati anagrafici e di contatto sono trattati esclusivamente per la gestione del rapporto associativo, la tenuta obbligatoria del Libro Soci e del Registro Volontari (D.Lgs. 117/2017 RUNTS), l'emissione delle ricevute delle quote e l'invio delle convocazioni assembleari.
2. Conservazione: I dati sono conservati in archivio protetto ad accesso riservato al Direttivo per la durata del vincolo associativo e per gli obblighi di legge fiscali/RUNTS.
3. Diritti dell'interessato: Il socio può in ogni momento richiedere accesso, rettifica, portabilità (export JSON) o cancellazione scrivendo al Direttivo o tramite la chat privata in app.

Documento aggiornato in data {{data}}.`,
  },
];

export function renderTemplatePlaceholders(content: string, cfg: ApsConfig): string {
  const today = new Date().toISOString().slice(0, 10);
  const year = String(new Date().getFullYear());
  return content
    .replace(/\{\{ente\}\}/g, cfg.legalName || 'LSA 100celle APS')
    .replace(/\{\{cf\}\}/g, cfg.fiscalCode || '—')
    .replace(/\{\{runts\}\}/g, cfg.runtsNumber || '—')
    .replace(/\{\{indirizzo\}\}/g, cfg.legalAddress || 'Roma')
    .replace(/\{\{presidente\}\}/g, cfg.presidentName || 'Il Presidente')
    .replace(/\{\{quota\}\}/g, formatEuro(cfg.defaultAnnualFee || 10))
    .replace(/\{\{iban\}\}/g, cfg.iban || '—')
    .replace(/\{\{gdpr\}\}/g, cfg.gdprController || cfg.presidentName || 'Direttivo APS')
    .replace(/\{\{data\}\}/g, today)
    .replace(/\{\{anno\}\}/g, year);
}

export function downloadApsDocumentHtml(title: string, content: string, cfg: ApsConfig) {
  const rendered = renderTemplatePlaceholders(content, cfg);
  const html = `<!doctype html>
<html lang="it">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: Georgia, "Times New Roman", serif; color: #14191F; margin: 40px auto; max-width: 740px; line-height: 1.65; padding: 0 20px; }
    header { border-bottom: 2px solid #14191F; padding-bottom: 12px; margin-bottom: 24px; font-family: -apple-system, sans-serif; }
    pre { white-space: pre-wrap; font-family: inherit; font-size: 14px; }
    @media print { .no-print { display: none; } }
  </style>
</head>
<body>
  <header>
    <strong>${escapeHtml(cfg.legalName)}</strong><br/>
    <span style="font-size:12px;color:#525C68">${escapeHtml(cfg.legalAddress)} · C.F. ${escapeHtml(cfg.fiscalCode || '—')} · RUNTS ${escapeHtml(cfg.runtsNumber || '—')}</span>
  </header>
  <h2 style="font-family:-apple-system,sans-serif">${escapeHtml(title)}</h2>
  <pre>${escapeHtml(rendered)}</pre>
  <p class="no-print" style="margin-top:24px"><button onclick="window.print()" style="padding:8px 14px;cursor:pointer">Stampa / Salva PDF</button></p>
</body>
</html>`;
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48);
  triggerDownload(html, `${slug || 'documento-aps'}.html`, 'text/html;charset=utf-8');
}

export function exportMemberGdprJson(member: ApsMember, payments: ApsPayment[]) {
  const payload = {
    exportedAt: new Date().toISOString(),
    gdprNotice: 'Portabilità dati ai sensi dell’art. 20 Reg. UE 2016/679 (GDPR)',
    anagraficaLibroSoci: {
      numeroSocio: member.memberNumber,
      nomeCompleto: member.fullName,
      codiceFiscale: member.fiscalCode,
      dataNascita: member.birthDate,
      luogoNascita: member.birthPlace,
      indirizzo: member.address,
      email: member.email,
      telefono: member.phone,
      categoria: member.category,
      stato: member.status,
      dataDomanda: member.applicationDate,
      dataAmmissione: member.admissionDate,
      scadenzaTessera: member.cardExpiry,
      consensoPrivacyAccettato: member.privacyAccepted,
      rinnovi: member.renewals,
    },
    ricevutePagamenti: payments
      .filter((p) => p.memberId === member.id)
      .map((p) => ({
        numeroRicevuta: p.receiptNumber,
        data: p.paymentDate,
        importo: p.amount,
        causale: p.causal,
        metodo: p.method,
        stato: p.status,
      })),
  };
  triggerDownload(
    JSON.stringify(payload, null, 2),
    `gdpr-portabilita-socio-${member.memberNumber || member.id}.json`,
    'application/json;charset=utf-8'
  );
}

// --- 6. Browser Push Notifications (PWA Mobile / Desktop) ---

export async function requestBrowserNotifications(): Promise<'granted' | 'denied' | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  const res = await Notification.requestPermission();
  return res === 'granted' ? 'granted' : 'denied';
}

export function sendLocalPushNotification(title: string, body: string): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;
  try {
    new Notification(title, { body });
    return true;
  } catch {
    return false;
  }
}
