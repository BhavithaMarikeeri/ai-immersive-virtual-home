import { create } from 'zustand';
import type { ProjectRecord, UserPublic } from '@aih/shared';
import { api, clearTokens, setTokens } from '@/lib/api';

const GUEST_KEY = 'aih-guest';
const GUEST_PROJECTS_KEY = 'aih-guest-projects';

interface AuthState {
  user: UserPublic | null;
  guest: boolean;
  ready: boolean;
  hydrate: () => Promise<void>;
  login: (email: string, password: string) => Promise<UserPublic>;
  register: (name: string, email: string, password: string) => Promise<UserPublic>;
  logout: () => Promise<void>;
  continueAsGuest: () => void;
  updatePrefs: (prefs: Partial<UserPublic['prefs']>, name?: string) => Promise<void>;
}

async function migrateGuestProjects() {
  const raw = localStorage.getItem(GUEST_PROJECTS_KEY);
  if (!raw) return;
  try {
    const list = JSON.parse(raw) as ProjectRecord[];
    if (!Array.isArray(list) || list.length === 0) return;
    for (const p of list) {
      await api('/api/v1/projects', {
        method: 'POST',
        body: JSON.stringify({ name: p.name, tags: p.tags ?? [], plan: p.plan }),
      });
    }
    localStorage.removeItem(GUEST_PROJECTS_KEY);
  } catch {
    /* keep local projects if migration fails */
  }
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  guest: localStorage.getItem(GUEST_KEY) === '1',
  ready: false,
  hydrate: async () => {
    const hasAccess = Boolean(sessionStorage.getItem('aih-access'));
    const hasRefresh = Boolean(sessionStorage.getItem('aih-refresh'));
    if (!hasAccess && !hasRefresh) {
      set({ user: null, guest: localStorage.getItem(GUEST_KEY) === '1', ready: true });
      return;
    }
    try {
      const res = await api<{ user: UserPublic }>('/api/v1/auth/me');
      set({ user: res.user, guest: false, ready: true });
    } catch {
      clearTokens();
      set({ user: null, guest: localStorage.getItem(GUEST_KEY) === '1', ready: true });
    }
  },
  login: async (email, password) => {
    const res = await api<{ user: UserPublic; accessToken: string; refreshToken: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setTokens(res.accessToken, res.refreshToken);
    localStorage.removeItem(GUEST_KEY);
    set({ user: res.user, guest: false, ready: true });
    await migrateGuestProjects();
    return res.user;
  },
  register: async (name, email, password) => {
    const res = await api<{ user: UserPublic; accessToken: string; refreshToken: string }>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    });
    setTokens(res.accessToken, res.refreshToken);
    localStorage.removeItem(GUEST_KEY);
    set({ user: res.user, guest: false, ready: true });
    await migrateGuestProjects();
    return res.user;
  },
  logout: async () => {
    try {
      await api('/api/v1/auth/logout', { method: 'POST' });
    } catch {
      /* clear locally regardless */
    }
    clearTokens();
    localStorage.removeItem(GUEST_KEY);
    set({ user: null, guest: false });
  },
  continueAsGuest: () => {
    localStorage.setItem(GUEST_KEY, '1');
    set({ user: null, guest: true, ready: true });
  },
  updatePrefs: async (prefs, name) => {
    const res = await api<{ user: UserPublic }>('/api/v1/auth/me', {
      method: 'PATCH',
      body: JSON.stringify({ prefs, name }),
    });
    set({ user: res.user });
  },
}));
