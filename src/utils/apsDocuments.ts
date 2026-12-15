import type {
  ApsConfig,
  ApsMember,
  ApsPayment,
  CashEntry,
  CourseItem,
} from '../types';
import { daysUntil, formatEuro } from '../types';

export function escapeHtml(str: string): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function downloadBlob(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function getMemberEffectiveState(
  member: ApsMember
): 'in_attesa' | 'attivo' | 'in_scadenza' | 'scaduto' | 'receduto' | 'decaduto' {
  if (member.status === 'in_attesa' || member.status === 'receduto' || member.status === 'decaduto') {
    return member.status;
  }
  if (member.status === 'scaduto') return 'scaduto';
  const d = daysUntil(member.cardExpiry);
  if (d !== null && d < 0) return 'scaduto';
  if (d !== null && d <= 30) return 'in_scadenza';
  return 'attivo';
}

export function nextReceiptNumber(payments: ApsPayment[], year: number): string {
  const prefix = `RIC-${year}-`;
  const maxNum = payments
    .filter((p) => p.receiptNumber.startsWith(prefix))
    .reduce((max, p) => {
      const n = parseInt(p.receiptNumber.slice(prefix.length), 10);
      return Number.isNaN(n) ? max : Math.max(max, n);
    }, 0);
  return `${prefix}${String(maxNum + 1).padStart(4, '0')}`;
}

export function nextRuntsMemberNumber(members: ApsMember[]): number {
  return members.reduce((max, m) => Math.max(max, Number(m.memberNumber) || 0), 0) + 1;
}

export function paymentMethodLabel(method: ApsPayment['method']): string {
  switch (method) {
    case 'carta_online':
      return 'Carta / Pagamento Online';
    case 'bonifico':
      return 'Bonifico Bancario';
    case 'satispay':
      return 'Satispay / App';
    case 'pos':
      return 'POS / Carta al Casale';
    default:
      return 'Contanti';
  }
}

export function exportLibroSociCsv(members: ApsMember[], aps: ApsConfig) {
  const sorted = [...members].sort((a, b) => (a.memberNumber || 999999) - (b.memberNumber || 999999));
  const headers = [
    'N. Progressivo RUNTS',
    'Nome e Cognome',
    'Codice Fiscale',
    'Data Nascita',
    'Luogo Nascita',
    'Indirizzo Residenza',
    'Email',
    'Telefono',
    'Categoria Socio',
    'Stato',
    'Data Domanda',
    'Data Delibera Ammissione',
    'Scadenza Tessera',
    'Quota Annuale EUR',
    'Consenso Privacy',
    'Note',
  ];
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = sorted.map((m) => [
    m.memberNumber || '',
    m.fullName,
    m.fiscalCode,
    m.birthDate,
    m.birthPlace,
    m.address,
    m.email,
    m.phone,
    m.category,
    getMemberEffectiveState(m),
    m.applicationDate,
    m.admissionDate,
    m.cardExpiry,
    m.annualFee.toFixed(2),
    m.privacyAccepted ? 'SI' : 'NO',
    m.notes,
  ]);
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const slug = (aps.legalName || 'aps').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  downloadBlob(`\uFEFF${csv}`, `libro-soci-runts-${slug}-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8');
}

export function downloadLibroSociHtml(members: ApsMember[], aps: ApsConfig) {
  const sorted = [...members]
    .filter((m) => m.status !== 'in_attesa')
    .sort((a, b) => (a.memberNumber || 999999) - (b.memberNumber || 999999));

  const rowsHtml = sorted
    .map(
      (m) => `
      <tr>
        <td class="mono">${m.memberNumber || '—'}</td>
        <td><strong>${escapeHtml(m.fullName)}</strong><br/><span class="muted">${escapeHtml(m.fiscalCode || '—')}</span></td>
        <td>${escapeHtml(m.birthPlace)} ${escapeHtml(m.birthDate)}<br/><span class="muted">${escapeHtml(m.address)}</span></td>
        <td>${escapeHtml(m.email)}<br/><span class="muted">${escapeHtml(m.phone)}</span></td>
        <td>${escapeHtml(m.category)}</td>
        <td class="mono">${escapeHtml(m.admissionDate || '—')}</td>
        <td class="mono">${escapeHtml(m.cardExpiry || '—')}</td>
        <td>${escapeHtml(getMemberEffectiveState(m))}</td>
      </tr>`
    )
    .join('');

  const html = `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8" />
<title>Libro Soci RUNTS — ${escapeHtml(aps.legalName)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #14191F; margin: 28px; }
  h1 { margin: 0 0 4px 0; font-size: 20px; }
  .meta { font-size: 12px; color: #525C68; margin-bottom: 18px; }
  table { width: 100%; border-collapse: collapse; font-size: 11px; }
  th, td { border: 1px solid #D5DBE1; padding: 7px 8px; text-align: left; vertical-align: top; }
  th { background: #F4F6F8; font-weight: 600; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .muted { color: #525C68; font-size: 10px; }
  .footer { margin-top: 22px; font-size: 11px; color: #525C68; display: flex; justify-content: space-between; }
  @media print { body { margin: 12mm; } }
</style>
</head>
<body>
  <h1>Libro degli Associati (Art. 15 D.Lgs. 117/2017 — RUNTS)</h1>
  <div class="meta">
    <strong>${escapeHtml(aps.legalName)}</strong> · CF: ${escapeHtml(aps.fiscalCode || 'da compilare')} · RUNTS: ${escapeHtml(aps.runtsNumber || 'da compilare')} · Sede: ${escapeHtml(aps.legalAddress)}<br/>
    Aggiornato al ${new Date().toLocaleDateString('it-IT')} · Totale soci iscritti a libro: ${sorted.length}
  </div>
  <table>
    <thead>
      <tr>
        <th>N.</th>
        <th>Associato / CF</th>
        <th>Nascita e Residenza</th>
        <th>Contatti</th>
        <th>Categoria</th>
        <th>Delibera Amm.</th>
        <th>Scadenza</th>
        <th>Stato</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="footer">
    <span>Registro digitale conforme D.Lgs. 117/2017 (Codice del Terzo Settore)</span>
    <span>Presidente / Legale Rappresentante: ${escapeHtml(aps.presidentName || '______________________')}</span>
  </div>
</body>
</html>`;

  downloadBlob(
    html,
    `libro-soci-runts-${new Date().toISOString().slice(0, 10)}.html`,
    'text/html;charset=utf-8'
  );
}

export function downloadReceiptHtml(payment: ApsPayment, aps: ApsConfig) {
  const bolloNote =
    payment.amount > 77.47
      ? 'Esente da imposta di bollo ai sensi dell’art. 82, comma 5, D.Lgs. 117/2017 (Ente del Terzo Settore iscritto al RUNTS).'
      : 'Operazione fuori campo IVA ai sensi dell’art. 4 DPR 633/1972 e art. 148 TUIR / D.Lgs. 117/2017. Importo esente bollo.';

  const html = `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8" />
<title>Ricevuta ${escapeHtml(payment.receiptNumber)} — ${escapeHtml(aps.legalName)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #14191F; background: #F7F8FA; padding: 32px; }
  .card { max-width: 680px; margin: 0 auto; background: #FFFFFF; border: 1px solid #D5DBE1; border-radius: 12px; padding: 32px; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #7B1E2B; padding-bottom: 16px; margin-bottom: 20px; }
  h1 { margin: 0; font-size: 20px; color: #7B1E2B; }
  .sub { font-size: 12px; color: #525C68; margin-top: 4px; line-height: 1.5; }
  .badge { font-family: ui-monospace, monospace; font-size: 13px; font-weight: 700; padding: 6px 10px; border: 1px solid #7B1E2B; color: #7B1E2B; border-radius: 6px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 20px; font-size: 13px; }
  .label { font-size: 11px; color: #525C68; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 3px; }
  .box { background: #F9FAFB; border: 1px solid #E2E6EA; border-radius: 8px; padding: 16px; display: flex; justify-content: space-between; align-items: center; margin: 18px 0; }
  .amount { font-family: ui-monospace, monospace; font-size: 26px; font-weight: 700; color: #14191F; }
  .legal { font-size: 11px; color: #525C68; border-top: 1px solid #E2E6EA; padding-top: 14px; margin-top: 22px; line-height: 1.5; }
  @media print { body { background: #FFFFFF; padding: 0; } .card { border: none; } }
</style>
</head>
<body>
  <div class="card">
    <div class="top">
      <div>
        <h1>${escapeHtml(aps.legalName)}</h1>
        <div class="sub">
          Associazione di Promozione Sociale (APS · ETS)<br/>
          Sede: ${escapeHtml(aps.legalAddress)}<br/>
          Codice Fiscale: ${escapeHtml(aps.fiscalCode || '—')} · RUNTS: ${escapeHtml(aps.runtsNumber || '—')}
        </div>
      </div>
      <div class="badge">${escapeHtml(payment.receiptNumber)}</div>
    </div>

    <div class="grid">
      <div>
        <div class="label">Ricevuto da (Socio / Versante)</div>
        <div><strong>${escapeHtml(payment.memberName)}</strong></div>
        <div class="sub">CF: ${escapeHtml(payment.memberFiscalCode || '—')}</div>
      </div>
      <div>
        <div class="label">Data e Anno di riferimento</div>
        <div><strong>${escapeHtml(payment.paymentDate)}</strong> · Anno ${payment.year}</div>
        <div class="sub">Metodo: ${escapeHtml(paymentMethodLabel(payment.method))}${payment.externalRef ? ` · Rif: ${escapeHtml(payment.externalRef)}` : ''}</div>
      </div>
    </div>

    <div class="box">
      <div>
        <div class="label">Causale</div>
        <div style="font-size:14px; font-weight:600;">${escapeHtml(payment.causal)}</div>
      </div>
      <div class="amount">${escapeHtml(formatEuro(payment.amount))}</div>
    </div>

    <div class="legal">
      ${bolloNote}<br/>
      Documento generato digitalmente dal gestionale ${escapeHtml(aps.legalName)} · Stato: <strong>${escapeHtml(payment.status.toUpperCase())}</strong>.
      ${aps.presidentName ? `<br/>Il Legale Rappresentante: ${escapeHtml(aps.presidentName)}` : ''}
    </div>
  </div>
</body>
</html>`;

  downloadBlob(
    html,
    `ricevuta-${payment.receiptNumber.replace(/[^a-zA-Z0-9_-]/g, '-')}.html`,
    'text/html;charset=utf-8'
  );
}

export interface EtsModelloDSummary {
  year: number;
  areaAIn: number; // Quote associative + contributi istituzionali + corsi soci
  areaAOut: number; // Uscite mutualismo / attività istituzionali
  areaBIn: number; // Attività diverse (Taverna / Biosteria)
  areaBOut: number;
  areaCIn: number; // Raccolta fondi / Eventi benefit
  areaCOut: number;
  areaEIn: number; // Supporto generale (Fondo Casale)
  areaEOut: number;
  totalIn: number;
  totalOut: number;
  netBalance: number;
  quoteSociTotal: number;
  coursesTotal: number;
  commercialRatioPct: number; // Rapporto Area B su Totale Entrate (soglia secondarietà ETS 30%)
  withinL398Plafond: boolean; // Plafond L. 398/91 = 400.000 €
}

export function computeModelloDEts(
  year: number,
  cashEntries: CashEntry[],
  apsPayments: ApsPayment[],
  courses: CourseItem[]
): EtsModelloDSummary {
  const yearStr = String(year);
  const yearCash = cashEntries.filter((c) => (c.date || '').startsWith(yearStr));
  const yearPaidQuotes = apsPayments.filter((p) => p.status === 'pagato' && p.year === year);

  const quoteSociTotal = yearPaidQuotes
    .filter((p) => p.etsSection === 'A_interesse_generale')
    .reduce((sum, p) => sum + p.amount, 0);

  const paidAreaB = yearPaidQuotes
    .filter((p) => p.etsSection === 'B_attivita_diverse')
    .reduce((sum, p) => sum + p.amount, 0);

  const paidAreaC = yearPaidQuotes
    .filter((p) => p.etsSection === 'C_raccolta_fondi')
    .reduce((sum, p) => sum + p.amount, 0);

  const coursesTotal = courses.reduce((sum, c) => sum + (c.collectedTotal || 0), 0);

  let areaAIn = quoteSociTotal + coursesTotal;
  let areaAOut = 0;
  let areaBIn = paidAreaB;
  let areaBOut = 0;
  let areaCIn = paidAreaC;
  let areaCOut = 0;
  let areaEIn = 0;
  let areaEOut = 0;

  for (const entry of yearCash) {
    const val = Math.abs(entry.amount) + (entry.entryType === 'chiusura_serata' ? entry.electronicAmount : 0);
    const isOut = entry.entryType === 'uscita' || entry.amount < 0;

    if (entry.fund === 'cassa_mutualismo') {
      if (isOut) areaAOut += Math.abs(entry.amount);
      else areaAIn += val;
    } else if (entry.fund === 'taverna') {
      if (isOut) areaBOut += Math.abs(entry.amount);
      else areaBIn += val;
    } else if (entry.fund === 'eventi') {
      if (isOut) areaCOut += Math.abs(entry.amount);
      else areaCIn += val;
    } else {
      // fondo_casale -> Supporto generale (utenze, affitti, manutenzioni)
      if (isOut) areaEOut += Math.abs(entry.amount);
      else areaEIn += val;
    }
  }

  const totalIn = areaAIn + areaBIn + areaCIn + areaEIn;
  const totalOut = areaAOut + areaBOut + areaCOut + areaEOut;
  const netBalance = totalIn - totalOut;
  const commercialRatioPct = totalIn > 0 ? Number(((areaBIn / totalIn) * 100).toFixed(1)) : 0;

  return {
    year,
    areaAIn,
    areaAOut,
    areaBIn,
    areaBOut,
    areaCIn,
    areaCOut,
    areaEIn,
    areaEOut,
    totalIn,
    totalOut,
    netBalance,
    quoteSociTotal,
    coursesTotal,
    commercialRatioPct,
    withinL398Plafond: areaBIn <= 400000,
  };
}

export function exportRendicontoEtsCsv(summary: EtsModelloDSummary, aps: ApsConfig) {
  const rows = [
    ['Modello D RUNTS — Rendiconto per Cassa ETS (D.M. 5 marzo 2020)', aps.legalName, `Anno ${summary.year}`],
    ['Codice Fiscale', aps.fiscalCode || '—', `RUNTS: ${aps.runtsNumber || '—'}`],
    [],
    ['Sezione Modello D', 'Entrate (EUR)', 'Uscite (EUR)', 'Avanzo / Disavanzo (EUR)'],
    ['A) Attività di interesse generale (Quote soci, corsi, mutualismo)', summary.areaAIn.toFixed(2), summary.areaAOut.toFixed(2), (summary.areaAIn - summary.areaAOut).toFixed(2)],
    ['B) Attività diverse ex art. 6 CTS (Taverna / Biosteria)', summary.areaBIn.toFixed(2), summary.areaBOut.toFixed(2), (summary.areaBIn - summary.areaBOut).toFixed(2)],
    ['C) Attività di raccolta fondi (Eventi benefit)', summary.areaCIn.toFixed(2), summary.areaCOut.toFixed(2), (summary.areaCIn - summary.areaCOut).toFixed(2)],
    ['D) Attività finanziarie e patrimoniali', '0.00', '0.00', '0.00'],
    ['E) Attività di supporto generale (Fondo Casale / Utenze)', summary.areaEIn.toFixed(2), summary.areaEOut.toFixed(2), (summary.areaEIn - summary.areaEOut).toFixed(2)],
    ['TOTALE COMPLESSIVO DI CASSA', summary.totalIn.toFixed(2), summary.totalOut.toFixed(2), summary.netBalance.toFixed(2)],
    [],
    ['Verifica secondarietà attività diverse (Area B / Totale Entrate)', `${summary.commercialRatioPct}%`, 'Soglia CTS: <= 30% entrate complessive', ''],
    ['Verifica Regime L. 398/91 (Plafond 400.000 EUR)', summary.withinL398Plafond ? 'CONFORME' : 'SUPERATO', `Codice SDI: ${aps.sdiCode || '0000000'}`, ''],
  ];
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = rows.map((r) => r.map(esc).join(',')).join('\n');
  downloadBlob(`\uFEFF${csv}`, `rendiconto-ets-modello-D-${summary.year}.csv`, 'text/csv;charset=utf-8');
}

export function downloadRendicontoEtsHtml(summary: EtsModelloDSummary, aps: ApsConfig) {
  const html = `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8" />
<title>Rendiconto per Cassa ETS (Modello D) ${summary.year} — ${escapeHtml(aps.legalName)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #14191F; margin: 32px; }
  h1 { margin: 0 0 6px 0; font-size: 20px; color: #7B1E2B; }
  .meta { font-size: 12px; color: #525C68; margin-bottom: 20px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 20px; }
  th, td { border: 1px solid #D5DBE1; padding: 9px 10px; }
  th { background: #F4F6F8; text-align: left; }
  .num { text-align: right; font-family: ui-monospace, monospace; }
  .total { font-weight: 700; background: #F9FAFB; }
  .note { font-size: 12px; color: #525C68; background: #F9FAFB; border: 1px solid #E2E6EA; border-radius: 8px; padding: 14px; line-height: 1.6; }
</style>
</head>
<body>
  <h1>Rendiconto per Cassa — Modello D (D.M. 5 marzo 2020 · RUNTS)</h1>
  <div class="meta">
    <strong>${escapeHtml(aps.legalName)}</strong> · Anno d’esercizio <strong>${summary.year}</strong><br/>
    CF: ${escapeHtml(aps.fiscalCode || '—')} · RUNTS: ${escapeHtml(aps.runtsNumber || '—')} · Sede: ${escapeHtml(aps.legalAddress)}
  </div>
  <table>
    <thead>
      <tr>
        <th>Sezione Rendiconto ETS</th>
        <th class="num">Entrate</th>
        <th class="num">Uscite</th>
        <th class="num">Avanzo / Disavanzo</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>A) Attività di interesse generale</strong><br/><small>Quote associative (${escapeHtml(formatEuro(summary.quoteSociTotal))}), contributi corsi (${escapeHtml(formatEuro(summary.coursesTotal))}), mutualismo</small></td>
        <td class="num">${escapeHtml(formatEuro(summary.areaAIn))}</td>
        <td class="num">${escapeHtml(formatEuro(summary.areaAOut))}</td>
        <td class="num">${escapeHtml(formatEuro(summary.areaAIn - summary.areaAOut))}</td>
      </tr>
      <tr>
        <td><strong>B) Attività diverse (art. 6 D.Lgs. 117/2017)</strong><br/><small>Taverna / Biosteria e attività secondarie</small></td>
        <td class="num">${escapeHtml(formatEuro(summary.areaBIn))}</td>
        <td class="num">${escapeHtml(formatEuro(summary.areaBOut))}</td>
        <td class="num">${escapeHtml(formatEuro(summary.areaBIn - summary.areaBOut))}</td>
      </tr>
      <tr>
        <td><strong>C) Attività di raccolta fondi</strong><br/><small>Eventi benefit e campagne</small></td>
        <td class="num">${escapeHtml(formatEuro(summary.areaCIn))}</td>
        <td class="num">${escapeHtml(formatEuro(summary.areaCOut))}</td>
        <td class="num">${escapeHtml(formatEuro(summary.areaCIn - summary.areaCOut))}</td>
      </tr>
      <tr>
        <td><strong>D) Attività finanziarie e patrimoniali</strong></td>
        <td class="num">€ 0,00</td>
        <td class="num">€ 0,00</td>
        <td class="num">€ 0,00</td>
      </tr>
      <tr>
        <td><strong>E) Attività di supporto generale</strong><br/><small>Fondo Casale, utenze, manutenzioni e amministrazione</small></td>
        <td class="num">${escapeHtml(formatEuro(summary.areaEIn))}</td>
        <td class="num">${escapeHtml(formatEuro(summary.areaEOut))}</td>
        <td class="num">${escapeHtml(formatEuro(summary.areaEIn - summary.areaEOut))}</td>
      </tr>
      <tr class="total">
        <td>TOTALE COMPLESSIVO DI CASSA (${summary.year})</td>
        <td class="num">${escapeHtml(formatEuro(summary.totalIn))}</td>
        <td class="num">${escapeHtml(formatEuro(summary.totalOut))}</td>
        <td class="num">${escapeHtml(formatEuro(summary.netBalance))}</td>
      </tr>
    </tbody>
  </table>
  <div class="note">
    <strong>Prospetto Fiscale & Secondarietà ETS:</strong><br/>
    • Incidenza Attività Diverse (Area B / Totale Entrate): <strong>${summary.commercialRatioPct}%</strong> (parametro D.M. 107/2021: ≤ 30% entrate complessive).<br/>
    • Regime L. 398/91: <strong>${aps.regime398Enabled ? 'Attivo' : 'Non attivo'}</strong> · Plafond 400.000 €: <strong>${summary.withinL398Plafond ? 'Rispettato' : 'Da verificare'}</strong> · Codice Destinatario SDI: <strong>${escapeHtml(aps.sdiCode || '0000000')}</strong>.
  </div>
</body>
</html>`;

  downloadBlob(
    html,
    `rendiconto-ets-modello-D-${summary.year}.html`,
    'text/html;charset=utf-8'
  );
}

export function buildMailtoUrl(emails: string[], subject: string, body: string): string {
  const cleanEmails = emails.map((e) => e.trim()).filter(Boolean);
  const bcc = encodeURIComponent(cleanEmails.join(','));
  const sub = encodeURIComponent(subject);
  const txt = encodeURIComponent(body);
  if (cleanEmails.length <= 1) {
    return `mailto:${encodeURIComponent(cleanEmails[0] || '')}?subject=${sub}&body=${txt}`;
  }
  return `mailto:?bcc=${bcc}&subject=${sub}&body=${txt}`;
}

export function buildSmsUrl(phone: string, body: string): string {
  const clean = phone.replace(/[^0-9+]/g, '');
  return `sms:${clean}?body=${encodeURIComponent(body)}`;
}

export function buildWhatsAppUrl(phone: string, body: string): string {
  let clean = phone.replace(/[^0-9]/g, '');
  if (clean.length === 10 && clean.startsWith('3')) clean = `39${clean}`;
  return `https://wa.me/${clean}?text=${encodeURIComponent(body)}`;
}
