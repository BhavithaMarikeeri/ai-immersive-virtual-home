import { create } from 'zustand';
import type { ProjectRecord, UserPublic } from '@aih/shared';
import { ApiError, api, clearTokens, getRefreshToken, hasStoredTokens, setSessionExpiredHandler, setTokens } from '@/lib/api';

const GUEST_KEY = 'aih-guest';
const GUEST_PROJECTS_KEY = 'aih-guest-projects';

interface AuthState {
  user: UserPublic | null;
  guest: boolean;
  ready: boolean;
  sessionMessage: string | null;
  clearSessionMessage: () => void;
  hydrate: () => Promise<void>;
  login: (email: string, password: string) => Promise<UserPublic>;
  register: (name: string, email: string, password: string) => Promise<UserPublic>;
  logout: () => Promise<void>;
  continueAsGuest: () => void;
  updatePrefs: (prefs: Partial<UserPublic['prefs']>, name?: string) => Promise<void>;
}

async function migrateGuestProjects(): Promise<number> {
  const raw = localStorage.getItem(GUEST_PROJECTS_KEY);
  if (!raw) return 0;
  try {
    const list = JSON.parse(raw) as ProjectRecord[];
    if (!Array.isArray(list) || list.length === 0) return 0;
    const results = await Promise.allSettled(
      list.map((p) =>
        api('/api/v1/projects', {
          method: 'POST',
          body: JSON.stringify({ name: p.name, tags: p.tags ?? [], plan: p.plan }),
        }),
      ),
    );
    const failed = list.filter((_, idx) => results[idx]?.status === 'rejected');
    if (failed.length === 0) {
      localStorage.removeItem(GUEST_PROJECTS_KEY);
    } else {
      localStorage.setItem(GUEST_PROJECTS_KEY, JSON.stringify(failed));
    }
    return list.length - failed.length;
  } catch {
    return 0;
  }
}

export const useAuthStore = create<AuthState>((set) => {
  setSessionExpiredHandler(() => {
    clearTokens();
    set((s) => (s.user ? { user: null, sessionMessage: 'Your session expired. Please sign in again.' } : s));
  });

  return {
    user: null,
    guest: localStorage.getItem(GUEST_KEY) === '1',
    ready: false,
    sessionMessage: null,
    clearSessionMessage: () => set({ sessionMessage: null }),
    hydrate: async () => {
      const hasTokens = hasStoredTokens();
      const guestPref = localStorage.getItem(GUEST_KEY) === '1';
      if (!hasTokens && guestPref) {
        set({ user: null, guest: true, ready: true });
        return;
      }
      try {
        const res = await api<{ user: UserPublic }>('/api/v1/auth/me', { silentAuth: true, timeoutMs: 6_000 });
        set({ user: res.user, guest: false, ready: true, sessionMessage: null });
      } catch (err) {
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          clearTokens();
        }
        set({ user: null, guest: guestPref, ready: true });
      }
    },
    login: async (email, password) => {
      const res = await api<{ user: UserPublic; accessToken: string; refreshToken: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password }),
      });
      setTokens(res.accessToken, res.refreshToken);
      localStorage.removeItem(GUEST_KEY);
      set({ user: res.user, guest: false, ready: true, sessionMessage: null });
      await migrateGuestProjects();
      return res.user;
    },
    register: async (name, email, password) => {
      const res = await api<{ user: UserPublic; accessToken: string; refreshToken: string }>('/api/v1/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), email: email.trim(), password }),
      });
      setTokens(res.accessToken, res.refreshToken);
      localStorage.removeItem(GUEST_KEY);
      set({ user: res.user, guest: false, ready: true, sessionMessage: null });
      await migrateGuestProjects();
      return res.user;
    },
    logout: async () => {
      const refreshToken = getRefreshToken();
      try {
        await api('/api/v1/auth/logout', {
          method: 'POST',
          silentAuth: true,
          body: JSON.stringify(refreshToken ? { refreshToken } : {}),
        });
      } catch {
        /* clear locally regardless */
      }
      clearTokens();
      localStorage.removeItem(GUEST_KEY);
      set({ user: null, guest: false, sessionMessage: null });
    },
    continueAsGuest: () => {
      localStorage.setItem(GUEST_KEY, '1');
      set({ user: null, guest: true, ready: true, sessionMessage: null });
    },
    updatePrefs: async (prefs, name) => {
      const res = await api<{ user: UserPublic }>('/api/v1/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ prefs, name }),
      });
      set({ user: res.user });
    },
  };
});
