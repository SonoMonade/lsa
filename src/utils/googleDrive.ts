// Google Drive API v3 client helper for LSA 100celle

export interface GoogleDriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  size?: string;
  webViewLink?: string;
  iconLink?: string;
}

export class GoogleDriveApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'GoogleDriveApiError';
    this.status = status;
  }
}

export function formatDriveMimeLabel(mimeType: string): string {
  if (mimeType === 'application/vnd.google-apps.folder') return 'Cartella';
  if (mimeType === 'application/vnd.google-apps.document') return 'Google Doc';
  if (mimeType === 'application/vnd.google-apps.spreadsheet') return 'Google Foglio';
  if (mimeType === 'application/vnd.google-apps.presentation') return 'Presentazione';
  if (mimeType === 'application/pdf') return 'PDF';
  if (mimeType.startsWith('image/')) return 'Immagine';
  if (mimeType === 'application/json') return 'JSON';
  if (mimeType.startsWith('text/')) return 'Testo';
  return 'File';
}

export function formatDriveSize(sizeStr?: string): string {
  if (!sizeStr) return '';
  const bytes = Number(sizeStr);
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function listGoogleDriveFiles(
  accessToken: string,
  searchQuery = '',
  pageSize = 30
): Promise<GoogleDriveFile[]> {
  const escaped = searchQuery.trim().replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const qParts = ['trashed = false'];
  if (escaped) {
    qParts.push(`name contains '${escaped}'`);
  }

  const params = new URLSearchParams({
    q: qParts.join(' and '),
    pageSize: String(pageSize),
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,mimeType,modifiedTime,size,webViewLink,iconLink)',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  });

  if (res.status === 401) {
    throw new GoogleDriveApiError(
      'Sessione Google Drive scaduta. Ricollega il tuo account Google per continuare.',
      401
    );
  }

  if (res.status === 403) {
    throw new GoogleDriveApiError(
      'Permessi Google Drive mancanti. Ricollega il tuo account Google accettando l’accesso a Drive.',
      403
    );
  }

  if (!res.ok) {
    throw new GoogleDriveApiError(
      `Impossibile leggere i file da Google Drive (${res.status}).`,
      res.status
    );
  }

  const data = (await res.json()) as { files?: GoogleDriveFile[] };
  return Array.isArray(data.files) ? data.files : [];
}

export async function uploadTextFileToGoogleDrive(
  accessToken: string,
  fileName: string,
  content: string,
  mimeType = 'text/plain'
): Promise<GoogleDriveFile> {
  const boundary = 'lsa100celle_drive_boundary_v1';
  const metadata = JSON.stringify({
    name: fileName.trim() || 'documento-lsa100celle.txt',
    mimeType,
  });

  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    metadata,
    `--${boundary}`,
    `Content-Type: ${mimeType}; charset=UTF-8`,
    '',
    content,
    `--${boundary}--`,
  ].join('\r\n');

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );

  if (res.status === 401) {
    throw new GoogleDriveApiError(
      'Sessione Google Drive scaduta. Ricollega il tuo account Google e riprova.',
      401
    );
  }

  if (!res.ok) {
    throw new GoogleDriveApiError(
      `Errore durante il caricamento su Google Drive (${res.status}).`,
      res.status
    );
  }

  return (await res.json()) as GoogleDriveFile;
}

export async function uploadBinaryFileToGoogleDrive(
  accessToken: string,
  file: File
): Promise<GoogleDriveFile> {
  const form = new FormData();
  const metadataBlob = new Blob(
    [
      JSON.stringify({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
      }),
    ],
    { type: 'application/json' }
  );
  form.append('metadata', metadataBlob);
  form.append('file', file);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: form,
    }
  );

  if (res.status === 401) {
    throw new GoogleDriveApiError(
      'Sessione Google Drive scaduta. Ricollega il tuo account Google e riprova.',
      401
    );
  }

  if (!res.ok) {
    throw new GoogleDriveApiError(
      `Errore durante il caricamento del file su Google Drive (${res.status}).`,
      res.status
    );
  }

  return (await res.json()) as GoogleDriveFile;
}

export async function moveDriveFileToTrash(
  accessToken: string,
  fileId: string
): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ trashed: true }),
    }
  );

  if (res.status === 401) {
    throw new GoogleDriveApiError(
      'Sessione Google Drive scaduta. Ricollega il tuo account Google e riprova.',
      401
    );
  }

  if (!res.ok) {
    throw new GoogleDriveApiError(
      `Errore durante lo spostamento nel cestino di Google Drive (${res.status}).`,
      res.status
    );
  }
}
