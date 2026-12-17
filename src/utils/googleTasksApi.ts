// Client-side Google Tasks REST API v1 integration for LSA 100celle
// Access token is always passed from the in-memory cache in src/firebase.ts (never stored in storage)

export interface GoogleTaskList {
  id: string;
  title: string;
  updated: string;
}

export interface GoogleTaskItem {
  id: string;
  taskListId: string;
  taskListTitle: string;
  title: string;
  notes: string;
  due: string; // RFC 3339 timestamp from API
  dueDate: string; // YYYY-MM-DD local display string
  status: 'needsAction' | 'completed';
  completed: string;
  updated: string;
}

export class GoogleTasksApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'GoogleTasksApiError';
    this.status = status;
  }
}

interface RawTaskList {
  id?: string;
  title?: string;
  updated?: string;
}

interface RawTask {
  id?: string;
  title?: string;
  notes?: string;
  due?: string;
  status?: 'needsAction' | 'completed';
  completed?: string;
  updated?: string;
  deleted?: boolean;
  hidden?: boolean;
}

const TASKS_API_BASE = 'https://tasks.googleapis.com/tasks/v1';

function toDueDateString(rfc3339?: string): string {
  if (!rfc3339) return '';
  const match = rfc3339.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

function toRfc3339Due(dueDate?: string): string | undefined {
  const clean = (dueDate || '').trim();
  if (!clean || !/^\d{4}-\d{2}-\d{2}$/.test(clean)) return undefined;
  return `${clean}T00:00:00.000Z`;
}

function throwTasksApiError(status: number, actionLabel: string): never {
  if (status === 401) {
    throw new GoogleTasksApiError(
      'Sessione Google scaduta. Ricollega il tuo account Google per usare Google Tasks.',
      401
    );
  }
  if (status === 403) {
    throw new GoogleTasksApiError(
      'Permesso Google Tasks non ancora autorizzato. Clicca "Collega Google Tasks" concedendo l’accesso alle attività.',
      403
    );
  }
  throw new GoogleTasksApiError(
    `Impossibile ${actionLabel} su Google Tasks (errore ${status}).`,
    status
  );
}

export async function fetchGoogleTaskLists(accessToken: string): Promise<GoogleTaskList[]> {
  const res = await fetch(`${TASKS_API_BASE}/users/@me/lists?maxResults=30`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throwTasksApiError(res.status, 'leggere gli elenchi');
  }
  const data = (await res.json()) as { items?: RawTaskList[] };
  return (data.items || [])
    .filter((l): l is RawTaskList & { id: string } => Boolean(l.id))
    .map((l) => ({
      id: l.id,
      title: (l.title || 'Le mie attività').trim(),
      updated: l.updated || '',
    }));
}

export async function fetchGoogleTasks(
  accessToken: string,
  options?: {
    taskListId?: string;
    includeCompleted?: boolean;
    maxResults?: number;
  }
): Promise<{ lists: GoogleTaskList[]; activeListId: string; tasks: GoogleTaskItem[] }> {
  const lists = await fetchGoogleTaskLists(accessToken);
  if (lists.length === 0) {
    return { lists: [], activeListId: '@default', tasks: [] };
  }

  const chosenList =
    (options?.taskListId && lists.find((l) => l.id === options.taskListId)) || lists[0];

  const params = new URLSearchParams({
    showCompleted: options?.includeCompleted ? 'true' : 'false',
    showHidden: 'false',
    showDeleted: 'false',
    maxResults: String(options?.maxResults ?? 50),
  });

  const res = await fetch(
    `${TASKS_API_BASE}/lists/${encodeURIComponent(chosenList.id)}/tasks?${params.toString()}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    }
  );
  if (!res.ok) {
    throwTasksApiError(res.status, 'caricare le attività');
  }

  const data = (await res.json()) as { items?: RawTask[] };
  const tasks: GoogleTaskItem[] = (data.items || [])
    .filter((t): t is RawTask & { id: string } => Boolean(t.id) && !t.deleted)
    .map((t) => ({
      id: t.id,
      taskListId: chosenList.id,
      taskListTitle: chosenList.title,
      title: (t.title || '(Senza titolo)').trim(),
      notes: (t.notes || '').trim(),
      due: t.due || '',
      dueDate: toDueDateString(t.due),
      status: t.status === 'completed' ? 'completed' : 'needsAction',
      completed: t.completed || '',
      updated: t.updated || '',
    }));

  return {
    lists,
    activeListId: chosenList.id,
    tasks,
  };
}

export async function createGoogleTask(
  accessToken: string,
  taskListId: string,
  input: { title: string; notes?: string; dueDate?: string }
): Promise<GoogleTaskItem> {
  const body: Record<string, string> = {
    title: input.title.trim().slice(0, 200),
  };
  if (input.notes?.trim()) {
    body.notes = input.notes.trim().slice(0, 1000);
  }
  const dueIso = toRfc3339Due(input.dueDate);
  if (dueIso) {
    body.due = dueIso;
  }

  const res = await fetch(
    `${TASKS_API_BASE}/lists/${encodeURIComponent(taskListId || '@default')}/tasks`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
    }
  );
  if (!res.ok) {
    throwTasksApiError(res.status, 'creare la nuova attività');
  }
  const t = (await res.json()) as RawTask;
  return {
    id: t.id || '',
    taskListId: taskListId || '@default',
    taskListTitle: '',
    title: (t.title || body.title).trim(),
    notes: (t.notes || '').trim(),
    due: t.due || '',
    dueDate: toDueDateString(t.due),
    status: t.status === 'completed' ? 'completed' : 'needsAction',
    completed: t.completed || '',
    updated: t.updated || '',
  };
}

export async function updateGoogleTask(
  accessToken: string,
  taskListId: string,
  taskId: string,
  patch: {
    title?: string;
    notes?: string;
    dueDate?: string | null;
    status?: 'needsAction' | 'completed';
  }
): Promise<GoogleTaskItem> {
  const body: Record<string, string | null> = {};
  if (patch.title !== undefined) body.title = patch.title.trim().slice(0, 200);
  if (patch.notes !== undefined) body.notes = patch.notes.trim().slice(0, 1000);
  if (patch.dueDate !== undefined) {
    body.due = patch.dueDate ? toRfc3339Due(patch.dueDate) ?? null : null;
  }
  if (patch.status !== undefined) {
    body.status = patch.status;
    body.completed = patch.status === 'completed' ? new Date().toISOString() : null;
  }

  const res = await fetch(
    `${TASKS_API_BASE}/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
    }
  );
  if (!res.ok) {
    throwTasksApiError(res.status, 'aggiornare l’attività');
  }
  const t = (await res.json()) as RawTask;
  return {
    id: t.id || taskId,
    taskListId,
    taskListTitle: '',
    title: (t.title || '').trim(),
    notes: (t.notes || '').trim(),
    due: t.due || '',
    dueDate: toDueDateString(t.due),
    status: t.status === 'completed' ? 'completed' : 'needsAction',
    completed: t.completed || '',
    updated: t.updated || '',
  };
}

export async function deleteGoogleTask(
  accessToken: string,
  taskListId: string,
  taskId: string
): Promise<void> {
  const res = await fetch(
    `${TASKS_API_BASE}/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );
  if (!res.ok && res.status !== 204) {
    throwTasksApiError(res.status, 'eliminare l’attività');
  }
}
