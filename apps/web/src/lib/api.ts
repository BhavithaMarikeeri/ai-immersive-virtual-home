const base = import.meta.env.VITE_API_URL ?? '';

const ACCESS_KEY = 'aih-access';
const REFRESH_KEY = 'aih-refresh';

function readStored(key: string): string {
  try {
    return localStorage.getItem(key) ?? sessionStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

let access = readStored(ACCESS_KEY);
let refresh = readStored(REFRESH_KEY);
let refreshInFlight: Promise<boolean> | null = null;
let onSessionExpired: (() => void) | null = null;

export function setSessionExpiredHandler(fn: (() => void) | null) {
  onSessionExpired = fn;
}

export function hasStoredTokens(): boolean {
  return Boolean(access || refresh || readStored(ACCESS_KEY) || readStored(REFRESH_KEY));
}

export function getAccessToken(): string {
  return access || readStored(ACCESS_KEY);
}

export function getRefreshToken(): string {
  return refresh || readStored(REFRESH_KEY);
}

export function setTokens(nextAccess: string, nextRefresh?: string) {
  access = nextAccess;
  try {
    localStorage.setItem(ACCESS_KEY, nextAccess);
    sessionStorage.setItem(ACCESS_KEY, nextAccess);
    if (nextRefresh) {
      refresh = nextRefresh;
      localStorage.setItem(REFRESH_KEY, nextRefresh);
      sessionStorage.setItem(REFRESH_KEY, nextRefresh);
    }
  } catch {
    /* ignore storage quota issues */
  }
}

export function clearTokens() {
  access = '';
  refresh = '';
  try {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
    sessionStorage.removeItem(ACCESS_KEY);
    sessionStorage.removeItem(REFRESH_KEY);
  } catch {
    /* ignore */
  }
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message);
  }
}

export interface ApiOptions extends RequestInit {
  /** Request timeout in milliseconds (default 15000ms). */
  timeoutMs?: number;
  /** Suppress automatic session-expired handler (e.g. during background hydrate). */
  silentAuth?: boolean;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const callerSignal = init.signal;
  if (callerSignal) {
    if (callerSignal.aborted) controller.abort();
    else callerSignal.addEventListener('abort', () => controller.abort(), { once: true });
  }
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError('Request timed out. Please check your connection and try again.', 408, 'TIMEOUT');
    }
    throw new ApiError('Unable to reach server. Make sure the API is running.', 0, 'NETWORK');
  } finally {
    window.clearTimeout(timer);
  }
}

async function refreshSessionSingleFlight(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;
  const currentRefresh = getRefreshToken();
  refreshInFlight = (async () => {
    try {
      const res = await fetchWithTimeout(
        `${base}/api/v1/auth/refresh`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
          body: JSON.stringify(currentRefresh ? { refreshToken: currentRefresh } : {}),
        },
        10_000,
      );
      if (!res.ok) {
        clearTokens();
        return false;
      }
      const body = (await res.json()) as { accessToken: string; refreshToken: string };
      if (!body.accessToken) {
        clearTokens();
        return false;
      }
      setTokens(body.accessToken, body.refreshToken);
      return true;
    } catch {
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

export async function api<T>(path: string, init: ApiOptions = {}, retry = true): Promise<T> {
  const { timeoutMs = 15_000, silentAuth = false, ...rest } = init;
  const headers = new Headers(rest.headers);
  headers.set('X-Requested-With', 'XMLHttpRequest');
  const token = getAccessToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (rest.body && !(rest.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let res: Response;
  try {
    res = await fetchWithTimeout(`${base}${path}`, { ...rest, headers, credentials: 'include' }, timeoutMs);
  } catch (err) {
    const method = (rest.method ?? 'GET').toUpperCase();
    const isIdempotent = method === 'GET' || method === 'HEAD';
    if (isIdempotent && retry && err instanceof ApiError && err.code === 'NETWORK') {
      return api<T>(path, init, false);
    }
    throw err;
  }

  const isAuthEndpoint = path.startsWith('/api/v1/auth/login') || path.startsWith('/api/v1/auth/register') || path.startsWith('/api/v1/auth/refresh');
  if (res.status === 401 && retry && !isAuthEndpoint) {
    const refreshed = await refreshSessionSingleFlight();
    if (refreshed) {
      return api<T>(path, init, false);
    }
    if (!silentAuth && onSessionExpired) {
      onSessionExpired();
    }
  }

  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string; code?: string } } | null;
    throw new ApiError(body?.error?.message ?? res.statusText ?? 'Request failed', res.status, body?.error?.code);
  }
  if (res.headers.get('content-type')?.includes('application/pdf')) return (await res.blob()) as T;
  return (await res.json()) as T;
}

export async function apiHealth(): Promise<boolean> {
  try {
    const res = await fetchWithTimeout(`${base}/api/health`, { method: 'GET' }, 4_000);
    return res.ok;
  } catch {
    return false;
  }
}
