const base = import.meta.env.VITE_API_URL ?? '';

let access = sessionStorage.getItem('aih-access') ?? '';
let refresh = sessionStorage.getItem('aih-refresh') ?? '';

export function setTokens(nextAccess: string, nextRefresh?: string) {
  access = nextAccess;
  sessionStorage.setItem('aih-access', nextAccess);
  if (nextRefresh) {
    refresh = nextRefresh;
    sessionStorage.setItem('aih-refresh', nextRefresh);
  }
}

export function clearTokens() {
  access = '';
  refresh = '';
  sessionStorage.removeItem('aih-access');
  sessionStorage.removeItem('aih-refresh');
}

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (access) headers.set('Authorization', `Bearer ${access}`);
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const res = await fetch(`${base}${path}`, { ...init, headers, credentials: 'include' });
  if (res.status === 401 && retry && refresh) {
    const again = await fetch(`${base}/api/v1/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ refreshToken: refresh }),
    });
    if (again.ok) {
      const body = (await again.json()) as { accessToken: string; refreshToken: string };
      setTokens(body.accessToken, body.refreshToken);
      return api<T>(path, init, false);
    }
    clearTokens();
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new ApiError(body?.error?.message ?? res.statusText, res.status);
  }
  if (res.headers.get('content-type')?.includes('application/pdf')) return (await res.blob()) as T;
  return (await res.json()) as T;
}

export async function apiHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${base}/api/health`);
    return res.ok;
  } catch {
    return false;
  }
}
