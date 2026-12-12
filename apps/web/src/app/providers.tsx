import { useEffect, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';
import { ErrorBoundary, CommandPalette, KeyboardShortcutsModal, OnboardingTour } from '@/components/ui';
import { trackEvent } from '@/lib/analytics';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { useUiStore } from '@/store/uiStore';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false },
  },
});

export function AppProviders({ children }: { children: ReactNode }) {
  const initDom = useUiStore((s) => s.initDom);
  const setOfflineAi = useUiStore((s) => s.setOfflineAi);
  const setShortcutsOpen = useUiStore((s) => s.setShortcutsOpen);
  const setCommandOpen = useUiStore((s) => s.setCommandOpen);
  const hydrate = useAuthStore((s) => s.hydrate);
  const location = useLocation();

  useEffect(() => {
    trackEvent('page_view', { path: location.pathname });
  }, [location.pathname]);

  useEffect(() => {
    initDom();
    void hydrate();
    void api<{ ok: boolean; ai?: string }>('/api/health')
      .then((h) => setOfflineAi(h.ai !== 'groq'))
      .catch(() => setOfflineAi(true));
  }, [initDom, hydrate, setOfflineAi]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen(!useUiStore.getState().commandOpen);
        return;
      }
      if (!typing && e.key === '?') {
        e.preventDefault();
        setShortcutsOpen(!useUiStore.getState().shortcutsOpen);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setCommandOpen, setShortcutsOpen]);

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        {children}
        <CommandPalette />
        <KeyboardShortcutsModal />
        <OnboardingTour />
        <Toaster
          position="bottom-right"
          toastOptions={{
            style: {
              background: '#101826',
              color: '#E8EEF9',
              border: '1px solid rgba(255,255,255,0.14)',
              backdropFilter: 'blur(12px)',
            },
          }}
        />
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
