import type {
  Assembly,
  CasaleEvent,
  CashEntry,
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
import { getFundLabel, getSpaceName, hoursUntilEvent } from '../types';

function downloadBlob(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function formatIcsDateTime(dateStr: string, timeStr: string): string {
  const cleanDate = dateStr.replace(/-/g, '');
  const cleanTime = timeStr.replace(/:/g, '').padEnd(6, '0').slice(0, 6);
  return `${cleanDate}T${cleanTime}`;
}

function escapeIcsText(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

export function exportEventsToIcs(events: CasaleEvent[], fileName: string, calendarTitle: string) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//LSA 100celle//Gestionale Operativo//IT',
    `X-WR-CALNAME:${escapeIcsText(calendarTitle)}`,
  ];

  for (const ev of events) {
    const dtStart = formatIcsDateTime(ev.date, ev.startTime);
    const dtEnd = formatIcsDateTime(ev.date, ev.endTime);
    const shiftSummary = ev.shifts
      .map((s) => `${s.role} (${s.startTime}-${s.endTime}): ${s.volunteerName || 'SCOPERTO'}`)
      .join('\\n');
    const desc = [ev.notes, shiftSummary ? `Turni:\\n${shiftSummary}` : ''].filter(Boolean).join('\\n\\n');
    lines.push(
      'BEGIN:VEVENT',
      `UID:${ev.id}@lsa100celle.org`,
      `DTSTART:${dtStart}`,
      `DTEND:${dtEnd}`,
      `SUMMARY:${escapeIcsText(ev.title)}`,
      `LOCATION:${escapeIcsText(`LSA 100celle - ${getSpaceName(ev.spaceId)}`)}`,
      `DESCRIPTION:${escapeIcsText(desc)}`,
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  downloadBlob(lines.join('\r\n'), fileName, 'text/calendar;charset=utf-8');
}

export interface FullWorkspaceSnapshot {
  exportedAt: string;
  workspace: string;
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
}

export function exportFullJsonBackup(snapshot: FullWorkspaceSnapshot) {
  const dateStamp = new Date().toISOString().slice(0, 10);
  downloadBlob(
    JSON.stringify(snapshot, null, 2),
    `lsa-100celle-backup-${dateStamp}.json`,
    'application/json;charset=utf-8'
  );
}

function csvEscape(val: unknown): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportCashCsv(entries: CashEntry[]) {
  const header = ['Data', 'Cassa', 'Tipo', 'Importo EUR', 'Elettronico EUR', 'Fondo Cassa EUR', 'Descrizione', 'Registrato da'];
  const rows = entries.map((e) => [
    e.date,
    getFundLabel(e.fund),
    e.entryType,
    e.amount.toFixed(2),
    e.electronicAmount.toFixed(2),
    e.floatAmount.toFixed(2),
    e.description,
    e.createdByName,
  ]);
  const csv = [header, ...rows].map((r) => r.map(csvEscape).join(',')).join('\n');
  downloadBlob(csv, `lsa-100celle-prima-nota-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8');
}

export function exportInventoryCsv(items: InventoryItem[]) {
  const header = ['Codice QR', 'Prodotto', 'Categoria', 'Posizione', 'Quantita', 'Unita Scarico', 'Soglia Minima', 'Scadenza', 'Vuoti a Rendere', 'Fornitore'];
  const rows = items.map((i) => [
    i.qrCode,
    i.name,
    i.category,
    i.location,
    i.quantity,
    i.dischargeUnit,
    i.minThreshold,
    i.expiryDate || '-',
    i.emptyReturnables,
    i.supplier || '-',
  ]);
  const csv = [header, ...rows].map((r) => r.map(csvEscape).join(',')).join('\n');
  downloadBlob(csv, `lsa-100celle-magazzino-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8');
}

export function exportWikiAndMinutesMarkdown(wikiPages: WikiPage[], assemblies: Assembly[]) {
  const parts: string[] = [
    '# LSA 100celle — Archivio Sovrano (Manuali e Verbali)',
    `Esportato il ${new Date().toLocaleDateString('it-IT')}`,
    '',
    '---',
    '## Manuali del Casale e Documenti',
    '',
  ];

  for (const w of wikiPages) {
    parts.push(`### ${w.title} (v${w.version})`, `Categoria: ${w.category} · Aggiornato da: ${w.updatedByName}`, '', w.content, '', '---', '');
  }

  parts.push('## Verbali Assemblee', '');
  for (const a of assemblies) {
    parts.push(`### ${a.title} (${a.date})`, `Stato: ${a.status}`, '');
    if (a.odgItems.length > 0) {
      parts.push('**Ordine del Giorno:**');
      a.odgItems.forEach((o) => parts.push(`- [${o.done ? 'x' : ' '}] ${o.title} (${o.minutes} min)`));
      parts.push('');
    }
    a.blocks.forEach((b) => {
      const prefix = b.type === 'decisione' ? '[DECISIONE] ' : b.type === 'impegno' ? '[IMPEGNO] ' : b.type === 'intestazione' ? '#### ' : '';
      parts.push(`${prefix}${b.content}`);
    });
    parts.push('', '---', '');
  }

  downloadBlob(parts.join('\n'), `lsa-100celle-documenti-${new Date().toISOString().slice(0, 10)}.md`, 'text/markdown;charset=utf-8');
}

export function buildTelegramDigest(
  events: CasaleEvent[],
  inventory: InventoryItem[],
  assemblies: Assembly[]
): string {
  const urgentShifts: string[] = [];
  for (const ev of events) {
    const hrs = hoursUntilEvent(ev.date, ev.startTime);
    const uncovered = ev.shifts.filter((s) => !s.volunteerName);
    if (uncovered.length > 0 && (hrs === null || (hrs > -2 && hrs <= 72))) {
      urgentShifts.push(`- ${ev.title} (${ev.date} ${ev.startTime}): mancano ${uncovered.length} turni (${uncovered.map((u) => u.role).join(', ')})`);
    }
  }

  const lowStock = inventory
    .filter((i) => i.quantity <= i.minThreshold)
    .map((i) => `- ${i.name}: rimasti ${i.quantity} ${i.dischargeUnit} (soglia ${i.minThreshold})`);

  const latestAssembly = assemblies[0];

  const lines = [
    'LSA 100celle — Aggiornamento Operativo',
    '',
    'TURNI SCOPERTI PROSSIMI EVENTI:',
    ...(urgentShifts.length > 0 ? urgentShifts : ['- Tutti i turni imminenti sono coperti.']),
    '',
    'MAGAZZINO SOTTOSCORTA:',
    ...(lowStock.length > 0 ? lowStock : ['- Nessun prodotto sotto soglia minima.']),
    '',
    'ULTIMO VERBALE:',
    latestAssembly
      ? `- ${latestAssembly.title} (${latestAssembly.date}) — stato: ${latestAssembly.status}`
      : '- Nessun verbale registrato.',
  ];

  return lines.join('\n');
}
