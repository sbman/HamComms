/** An error response from the API, in the standard format (TR-3.5). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

// Phase 3 sets this cookie; state-changing requests echo it in a header (TR-5.13).
const CSRF_COOKIE = 'hamcomms_csrf';
const CSRF_HEADER = 'x-csrf-token';

function readCookie(name: string): string | undefined {
  return document.cookie
    .split('; ')
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** JSON, or FormData for a file upload. */
  body?: unknown;
  signal?: AbortSignal;
}

/**
 * Calls the HamComms API on the same origin with the session cookie, and turns
 * error responses into ApiError.
 */
export async function api<T>(path: string, { method = 'GET', body, signal }: RequestOptions = {}) {
  const headers: Record<string, string> = { accept: 'application/json' };
  const isForm = body instanceof FormData;
  // The browser sets the multipart content type, with its boundary, for FormData.
  if (body !== undefined && !isForm) headers['content-type'] = 'application/json';
  if (method !== 'GET') {
    const csrf = readCookie(CSRF_COOKIE);
    if (csrf) headers[CSRF_HEADER] = csrf;
  }

  const res = await fetch(path, {
    method,
    headers,
    credentials: 'same-origin',
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    signal,
  });

  if (!res.ok) {
    const payload = (await res.json().catch(() => null)) as {
      error?: { code: string; message: string; fields?: Record<string, string> };
    } | null;
    const error = payload?.error;
    throw new ApiError(
      res.status,
      error?.code ?? 'HTTP_ERROR',
      error?.message ?? `Request failed (${res.status}).`,
      error?.fields,
    );
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export interface Health {
  status: 'ok' | 'degraded';
  app: string;
  database: 'ok' | 'unavailable';
}

export const fetchHealth = (signal?: AbortSignal) => api<Health>('/api/health', { signal });
