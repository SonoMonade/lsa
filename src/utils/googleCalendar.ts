// Shared Google Calendar integration for LSA 100celle
// Resolved from https://bit.ly/49ZwJii

export const SHARED_GOOGLE_CALENDAR_ID =
  '0dc4de1e3b32dc9729747e40e49b4f650cbfdb08642704a056770b585fd97a3c@group.calendar.google.com';

export const SHARED_GOOGLE_CALENDAR_SHORT_URL = 'https://bit.ly/49ZwJii';
export const SHARED_GOOGLE_CALENDAR_TZ = 'Europe/Rome';

export const SHARED_GOOGLE_CALENDAR_EMBED_URL = `https://calendar.google.com/calendar/embed?src=${encodeURIComponent(
  SHARED_GOOGLE_CALENDAR_ID
)}&ctz=${encodeURIComponent(SHARED_GOOGLE_CALENDAR_TZ)}&showTitle=0&showPrint=0&showCalendars=0`;

export const SHARED_GOOGLE_CALENDAR_AGENDA_EMBED_URL = `https://calendar.google.com/calendar/embed?src=${encodeURIComponent(
  SHARED_GOOGLE_CALENDAR_ID
)}&ctz=${encodeURIComponent(SHARED_GOOGLE_CALENDAR_TZ)}&mode=AGENDA&showTitle=0&showPrint=0&showCalendars=0`;

export interface GoogleCalendarEvent {
  id: string;
  summary: string;
  description: string;
  location: string;
  htmlLink: string;
  date: string; // YYYY-MM-DD in Europe/Rome
  startTime: string; // HH:mm or 'Tutto il giorno'
  endTime: string; // HH:mm or ''
  isAllDay: boolean;
  startIso: string;
  endIso: string;
  status: string;
}

export class GoogleCalendarApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'GoogleCalendarApiError';
    this.status = status;
  }
}

interface RawGoogleCalendarEvent {
  id?: string;
  summary?: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  status?: string;
  start?: {
    dateTime?: string;
    date?: string;
    timeZone?: string;
  };
  end?: {
    dateTime?: string;
    date?: string;
    timeZone?: string;
  };
}

function formatRomeDateParts(isoDateTime: string): { date: string; time: string } {
  const dt = new Date(isoDateTime);
  if (Number.isNaN(dt.getTime())) {
    return {
      date: isoDateTime.slice(0, 10),
      time: isoDateTime.slice(11, 16) || '00:00',
    };
  }
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: SHARED_GOOGLE_CALENDAR_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(dt);

  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${hour}:${get('minute')}`,
  };
}

function normalizeGoogleEvent(raw: RawGoogleCalendarEvent): GoogleCalendarEvent | null {
  if (!raw.id || raw.status === 'cancelled') return null;

  const isAllDay = Boolean(raw.start?.date && !raw.start?.dateTime);
  let date = '';
  let startTime = 'Tutto il giorno';
  let endTime = '';
  let startIso = '';
  let endIso = '';

  if (isAllDay && raw.start?.date) {
    date = raw.start.date;
    startIso = raw.start.date;
    endIso = raw.end?.date || raw.start.date;
  } else if (raw.start?.dateTime) {
    const startParts = formatRomeDateParts(raw.start.dateTime);
    date = startParts.date;
    startTime = startParts.time;
    startIso = raw.start.dateTime;
    if (raw.end?.dateTime) {
      const endParts = formatRomeDateParts(raw.end.dateTime);
      endTime = endParts.time;
      endIso = raw.end.dateTime;
    }
  } else {
    return null;
  }

  return {
    id: raw.id,
    summary: raw.summary?.trim() || '(Senza titolo)',
    description: raw.description?.trim() || '',
    location: raw.location?.trim() || '',
    htmlLink: raw.htmlLink || SHARED_GOOGLE_CALENDAR_SHORT_URL,
    date,
    startTime,
    endTime,
    isAllDay,
    startIso,
    endIso,
    status: raw.status || 'confirmed',
  };
}

export async function fetchSharedGoogleCalendarEvents(
  accessToken: string,
  options?: { daysBack?: number; daysAhead?: number; maxResults?: number }
): Promise<GoogleCalendarEvent[]> {
  const daysBack = options?.daysBack ?? 30;
  const daysAhead = options?.daysAhead ?? 180;
  const maxResults = options?.maxResults ?? 150;

  const now = new Date();
  const timeMin = new Date(now.getTime() - daysBack * 24 * 60 * 60 * 1000).toISOString();
  const timeMax = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000).toISOString();

  const params = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    timeZone: SHARED_GOOGLE_CALENDAR_TZ,
    timeMin,
    timeMax,
    maxResults: String(maxResults),
  });

  const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
    SHARED_GOOGLE_CALENDAR_ID
  )}/events?${params.toString()}`;

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  });

  if (res.status === 401) {
    throw new GoogleCalendarApiError(
      'Sessione Google Calendar scaduta. Ricollega il tuo account Google per aggiornare gli eventi.',
      401
    );
  }

  if (res.status === 403 || res.status === 404) {
    throw new GoogleCalendarApiError(
      'Il tuo account Google non risulta abilitato a questo calendario condiviso. Apri il link del calendario per aggiungerlo al tuo Google Calendar oppure verifica i permessi con il direttivo.',
      res.status
    );
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new GoogleCalendarApiError(
      `Impossibile caricare gli eventi da Google Calendar (${res.status}). ${errText.slice(0, 120)}`,
      res.status
    );
  }

  const data = (await res.json()) as { items?: RawGoogleCalendarEvent[] };
  const items = Array.isArray(data.items) ? data.items : [];

  return items
    .map(normalizeGoogleEvent)
    .filter((ev): ev is GoogleCalendarEvent => ev !== null);
}

export interface CreateGoogleCalendarEventInput {
  title: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  location?: string;
  description?: string;
}

export async function createSharedGoogleCalendarEvent(
  accessToken: string,
  input: CreateGoogleCalendarEventInput
): Promise<GoogleCalendarEvent> {
  const startDateTime = `${input.date}T${input.startTime}:00`;
  const endDateTime = `${input.date}T${input.endTime}:00`;

  const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
    SHARED_GOOGLE_CALENDAR_ID
  )}/events`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      summary: input.title.trim(),
      location: input.location?.trim() || undefined,
      description: input.description?.trim() || undefined,
      start: {
        dateTime: startDateTime,
        timeZone: SHARED_GOOGLE_CALENDAR_TZ,
      },
      end: {
        dateTime: endDateTime,
        timeZone: SHARED_GOOGLE_CALENDAR_TZ,
      },
    }),
  });

  if (res.status === 401) {
    throw new GoogleCalendarApiError(
      'Autorizzazione Google Calendar scaduta. Ricollega il tuo account Google e riprova.',
      401
    );
  }

  if (res.status === 403 || res.status === 404) {
    throw new GoogleCalendarApiError(
      'Non hai i permessi di scrittura su questo calendario Google condiviso (solo lettura).',
      res.status
    );
  }

  if (!res.ok) {
    throw new GoogleCalendarApiError(
      `Errore durante la creazione dell’evento su Google Calendar (${res.status}).`,
      res.status
    );
  }

  const created = (await res.json()) as RawGoogleCalendarEvent;
  const normalized = normalizeGoogleEvent(created);
  if (!normalized) {
    throw new GoogleCalendarApiError('Risposta non valida da Google Calendar.', 500);
  }
  return normalized;
}

export async function deleteSharedGoogleCalendarEvent(
  accessToken: string,
  eventId: string
): Promise<void> {
  const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
    SHARED_GOOGLE_CALENDAR_ID
  )}/events/${encodeURIComponent(eventId)}`;

  const res = await fetch(url, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401) {
    throw new GoogleCalendarApiError(
      'Autorizzazione Google Calendar scaduta. Ricollega il tuo account Google e riprova.',
      401
    );
  }

  if (res.status === 403 || res.status === 404) {
    throw new GoogleCalendarApiError(
      'Non hai i permessi per eliminare questo evento dal calendario Google condiviso.',
      res.status
    );
  }

  if (!res.ok && res.status !== 204) {
    throw new GoogleCalendarApiError(
      `Errore durante l’eliminazione dell’evento da Google Calendar (${res.status}).`,
      res.status
    );
  }
}
