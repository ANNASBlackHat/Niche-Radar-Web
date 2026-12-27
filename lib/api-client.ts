export class ApiError extends Error {
  status: number;
  dbConfigured?: boolean;

  constructor(message: string, status: number, dbConfigured?: boolean) {
    super(message);
    this.status = status;
    this.dbConfigured = dbConfigured;
  }
}

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set('X-Requested-With', 'YouTubeRadar');
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...init,
    headers,
    credentials: 'include',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      typeof data.error === 'string' ? data.error : `Request failed (${res.status})`,
      res.status,
      typeof data.dbConfigured === 'boolean' ? data.dbConfigured : undefined
    );
  }
  return data as T;
}
