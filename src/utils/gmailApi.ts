// Client-side Gmail API integration for LSA 100celle (default mailbox: info@lsacentocelle.it)
// Access token is always passed from in-memory cache in src/firebase.ts (never stored in storage)

export const CASALE_MAILBOX_EMAIL = 'info@lsacentocelle.it';

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  messageIdHeader: string;
  from: string;
  to: string;
  subject: string;
  date: string;
  snippet: string;
  bodyText: string;
  isUnread: boolean;
  labelIds: string[];
}

export class GmailApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'GmailApiError';
    this.status = status;
  }
}

interface RawGmailHeader {
  name?: string;
  value?: string;
}

interface RawGmailPart {
  mimeType?: string;
  body?: { data?: string };
  parts?: RawGmailPart[];
}

interface RawGmailMessage {
  id?: string;
  threadId?: string;
  labelIds?: string[];
  snippet?: string;
  payload?: {
    mimeType?: string;
    headers?: RawGmailHeader[];
    body?: { data?: string };
    parts?: RawGmailPart[];
  };
}

function decodeBase64Url(input?: string): string {
  if (!input) return '';
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
    const binary = atob(normalized + pad);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

function encodeBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function extractPlainBody(payload?: RawGmailMessage['payload']): string {
  if (!payload) return '';
  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return decodeBase64Url(payload.body.data).trim();
  }
  const stack: RawGmailPart[] = [...(payload.parts || [])];
  let htmlFallback = '';
  while (stack.length > 0) {
    const part = stack.shift();
    if (!part) continue;
    if (part.mimeType === 'text/plain' && part.body?.data) {
      const text = decodeBase64Url(part.body.data).trim();
      if (text) return text;
    }
    if (part.mimeType === 'text/html' && part.body?.data && !htmlFallback) {
      htmlFallback = decodeBase64Url(part.body.data)
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }
    if (part.parts?.length) {
      stack.push(...part.parts);
    }
  }
  if (payload.body?.data && !htmlFallback) {
    return decodeBase64Url(payload.body.data)
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return htmlFallback;
}

function getHeader(headers: RawGmailHeader[] | undefined, name: string): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  return headers.find((h) => h.name?.toLowerCase() === target)?.value || '';
}

function formatMailDate(rawDate: string): string {
  if (!rawDate) return '';
  const dt = new Date(rawDate);
  if (Number.isNaN(dt.getTime())) return rawDate.slice(0, 22);
  return new Intl.DateTimeFormat('it-IT', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(dt);
}

export async function fetchGmailProfileEmail(accessToken: string): Promise<string> {
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  });
  if (res.status === 401) {
    throw new GmailApiError('Sessione Gmail scaduta. Ricollega Google per leggere la posta.', 401);
  }
  if (res.status === 403) {
    throw new GmailApiError(
      'Permesso Gmail mancante. Clicca "Collega Gmail" concedendo il permesso di lettura e invio email.',
      403
    );
  }
  if (!res.ok) {
    throw new GmailApiError(`Impossibile leggere il profilo Gmail (${res.status}).`, res.status);
  }
  const data = (await res.json()) as { emailAddress?: string };
  return (data.emailAddress || '').trim();
}

export async function fetchGmailMessages(
  accessToken: string,
  options?: {
    filterMode?: 'casale' | 'unread' | 'inbox';
    mailboxAddress?: string;
    searchQuery?: string;
    maxResults?: number;
  }
): Promise<{ connectedEmail: string; messages: GmailMessageSummary[] }> {
  const connectedEmail = await fetchGmailProfileEmail(accessToken);
  const targetMailbox = (options?.mailboxAddress || CASALE_MAILBOX_EMAIL).trim().toLowerCase();
  const mode = options?.filterMode ?? 'casale';
  const maxResults = options?.maxResults ?? 15;

  const queryParts: string[] = [];
  if (mode === 'casale') {
    if (connectedEmail.toLowerCase() === targetMailbox) {
      queryParts.push('in:inbox');
    } else {
      queryParts.push(`(to:${targetMailbox} OR from:${targetMailbox} OR deliveredto:${targetMailbox})`);
    }
  } else if (mode === 'unread') {
    queryParts.push('is:unread in:inbox');
  } else {
    queryParts.push('in:inbox');
  }

  if (options?.searchQuery?.trim()) {
    queryParts.push(options.searchQuery.trim());
  }

  const params = new URLSearchParams({
    maxResults: String(maxResults),
    q: queryParts.join(' '),
  });

  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    }
  );

  if (listRes.status === 401) {
    throw new GmailApiError('Sessione Gmail scaduta. Ricollega Google per aggiornare le email.', 401);
  }
  if (listRes.status === 403) {
    throw new GmailApiError(
      'Accesso a Gmail non ancora autorizzato. Clicca "Collega Gmail" per attivare la lettura della posta.',
      403
    );
  }
  if (!listRes.ok) {
    throw new GmailApiError(`Errore nel caricamento delle email (${listRes.status}).`, listRes.status);
  }

  const listData = (await listRes.json()) as { messages?: { id: string }[] };
  const ids = (listData.messages || []).slice(0, maxResults);

  const details = await Promise.all(
    ids.map(async ({ id }) => {
      const detailRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=full`,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: 'application/json',
          },
        }
      );
      if (!detailRes.ok) return null;
      const raw = (await detailRes.json()) as RawGmailMessage;
      const headers = raw.payload?.headers;
      const labelIds = raw.labelIds || [];
      return {
        id: raw.id || id,
        threadId: raw.threadId || '',
        messageIdHeader: getHeader(headers, 'Message-ID'),
        from: getHeader(headers, 'From') || 'Mittente sconosciuto',
        to: getHeader(headers, 'To'),
        subject: getHeader(headers, 'Subject') || '(Senza oggetto)',
        date: formatMailDate(getHeader(headers, 'Date')),
        snippet: (raw.snippet || '').trim(),
        bodyText: extractPlainBody(raw.payload) || (raw.snippet || '').trim(),
        isUnread: labelIds.includes('UNREAD'),
        labelIds,
      } satisfies GmailMessageSummary;
    })
  );

  return {
    connectedEmail,
    messages: details.filter((m): m is GmailMessageSummary => m !== null),
  };
}

export interface SendGmailInput {
  to: string;
  subject: string;
  body: string;
  replyTo?: string;
  threadId?: string;
  inReplyToMessageId?: string;
}

export async function sendGmailMessage(
  accessToken: string,
  input: SendGmailInput
): Promise<void> {
  const cleanTo = input.to.trim().replace(/[\r\n]/g, '');
  const cleanSubject = input.subject.trim().replace(/[\r\n]/g, '');
  const cleanReplyTo = (input.replyTo || CASALE_MAILBOX_EMAIL).trim().replace(/[\r\n]/g, '');

  const encodedSubject = `=?UTF-8?B?${btoa(
    unescape(encodeURIComponent(cleanSubject || 'Messaggio da LSA 100celle'))
  )}?=`;

  const headerLines = [
    `To: ${cleanTo}`,
    `Reply-To: ${cleanReplyTo}`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
  ];

  if (input.inReplyToMessageId) {
    headerLines.push(`In-Reply-To: ${input.inReplyToMessageId}`);
    headerLines.push(`References: ${input.inReplyToMessageId}`);
  }

  const rawMessage = `${headerLines.join('\r\n')}\r\n\r\n${input.body.trim()}`;
  const payload: { raw: string; threadId?: string } = {
    raw: encodeBase64Url(rawMessage),
  };
  if (input.threadId) {
    payload.threadId = input.threadId;
  }

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (res.status === 401) {
    throw new GmailApiError('Sessione Gmail scaduta. Ricollega Google e riprova a inviare.', 401);
  }
  if (res.status === 403) {
    throw new GmailApiError(
      'Permesso di invio Gmail non attivo. Ricollega il tuo account Google concedendo il permesso email.',
      403
    );
  }
  if (!res.ok) {
    throw new GmailApiError(`Errore durante l’invio della mail (${res.status}).`, res.status);
  }
}
