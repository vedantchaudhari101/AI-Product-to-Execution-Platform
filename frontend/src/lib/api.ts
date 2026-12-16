import { useAuthStore } from '@/stores/auth';
import type { User } from '@/api/types';

const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '/api';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: { path: string; message: string }[];
  constructor(status: number, code: string, message: string, details?: { path: string; message: string }[]) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type Options = { method?: string; body?: unknown; query?: Record<string, string | number | boolean | undefined | null>; org?: boolean };

let refreshing: Promise<boolean> | null = null;

/** Single-flight refresh: concurrent 401s share one /auth/refresh call (avoids rotation races). */
export function refreshSession(): Promise<boolean> {
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const res = await fetch(`${BASE}/auth/refresh`, { method: 'POST', credentials: 'include' });
        if (!res.ok) return false;
        const json = (await res.json()) as { data: { accessToken: string; user: User } };
        useAuthStore.getState().setSession(json.data);
        return true;
      } catch {
        return false;
      } finally {
        setTimeout(() => (refreshing = null), 0);
      }
    })();
  }
  return refreshing;
}

async function rawRequest(path: string, opts: Options) {
  const { accessToken, activeOrgId } = useAuthStore.getState();
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (opts.org !== false && activeOrgId) headers['X-Organization-Id'] = activeOrgId;
  const qs = opts.query
    ? '?' + new URLSearchParams(Object.entries(opts.query).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => [k, String(v)])).toString()
    : '';
  return fetch(`${BASE}${path}${qs}`, {
    method: opts.method ?? 'GET',
    headers,
    credentials: 'include',
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
}

export async function api<T>(path: string, opts: Options = {}): Promise<T> {
  let res: Response;
  try {
    res = await rawRequest(path, opts);
    if (res.status === 401 && !path.startsWith('/auth/')) {
      if (await refreshSession()) res = await rawRequest(path, opts);
      else useAuthStore.getState().clear();
    }
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Check your connection and try again.');
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    const err = json?.error ?? {};
    throw new ApiError(res.status, err.code ?? 'UNKNOWN', err.message ?? `Request failed (${res.status})`, err.details);
  }
  return json.data as T;
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');

/**
 * Uploads one file as multipart/form-data with progress events. Uses XHR because fetch has no
 * upload progress. Retries once after refreshing an expired access token.
 */
export function uploadFile<T>(path: string, file: File, onProgress?: (fraction: number) => void, signal?: AbortSignal): Promise<T> {
  const send = () =>
    new Promise<{ status: number; body: unknown }>((resolve, reject) => {
      const { accessToken, activeOrgId } = useAuthStore.getState();
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${BASE}${path}`);
      xhr.withCredentials = true;
      if (accessToken) xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
      if (activeOrgId) xhr.setRequestHeader('X-Organization-Id', activeOrgId);
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
      xhr.onload = () => {
        let body: unknown = null;
        try {
          body = JSON.parse(xhr.responseText);
        } catch {
          /* non-JSON error page */
        }
        resolve({ status: xhr.status, body });
      };
      xhr.onerror = () => reject(new ApiError(0, 'NETWORK_ERROR', 'Upload failed. Check your connection and try again.'));
      xhr.onabort = () => reject(new ApiError(0, 'ABORTED', 'Upload cancelled'));
      signal?.addEventListener('abort', () => xhr.abort());
      const form = new FormData();
      form.append('file', file);
      xhr.send(form);
    });

  return (async () => {
    let res = await send();
    if (res.status === 401 && (await refreshSession())) res = await send();
    const json = res.body as { success?: boolean; data?: T; error?: { code?: string; message?: string } } | null;
    if (res.status < 200 || res.status >= 300 || !json?.success) {
      const err = json?.error ?? {};
      throw new ApiError(res.status, err.code ?? 'UNKNOWN', err.message ?? `Upload failed (${res.status})`);
    }
    return json.data as T;
  })();
}
