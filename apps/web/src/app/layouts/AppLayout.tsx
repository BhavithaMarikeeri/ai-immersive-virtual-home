import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Compass,
  Globe,
  HelpCircle,
  LogOut,
  Menu,
  Moon,
  Settings,
  Shield,
  Sparkles,
  Sun,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Badge, Button } from '@/components/ui';
import { AiChatDrawer } from '@/features/ai/AiChatDrawer';
import { playClick } from '@/lib/sound';
import { useAuthStore } from '@/store/authStore';
import { useUiStore } from '@/store/uiStore';

const NAV_KEYS = [
  { to: '/dashboard', key: 'nav.app' },
  { to: '/editor', key: 'nav.plan2d' },
  { to: '/viewer', key: 'nav.house3d' },
  { to: '/walkthrough', key: 'nav.walk' },
  { to: '/analysis', key: 'nav.analyse' },
  { to: '/compare', key: 'nav.compare' },
  { to: '/catalog', key: 'nav.catalog' },
  { to: '/gallery', key: 'nav.gallery' },
  { to: '/reports', key: 'nav.reports' },
] as const;

export function AppLayout({ minimal = false }: { minimal?: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const guest = useAuthStore((s) => s.guest);
  const logout = useAuthStore((s) => s.logout);
  const theme = useUiStore((s) => s.theme);
  const toggleTheme = useUiStore((s) => s.toggleTheme);
  const lang = useUiStore((s) => s.lang);
  const toggleLang = useUiStore((s) => s.toggleLang);
  const sound = useUiStore((s) => s.sound);
  const toggleSound = useUiStore((s) => s.toggleSound);
  const offlineAi = useUiStore((s) => s.offlineAi);
  const setShortcutsOpen = useUiStore((s) => s.setShortcutsOpen);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-ink text-foam">
      <div className="grain" aria-hidden="true" />
      <header className="sticky top-0 z-30 glass border-x-0 border-t-0 px-4 lg:px-8 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link to="/" onClick={playClick} className="flex items-center gap-2.5 font-display font-bold tracking-tight text-base">
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#E8B86D] to-[#2EE6D6] flex items-center justify-center text-[#070B14] shadow-glow">
              <Compass className="w-4 h-4" />
            </span>
            <span>{t('brand')}</span>
          </Link>
          {offlineAi && (
            <Badge tone="gold" className="hidden sm:inline-flex">
              <Sparkles className="w-3 h-3" />
              {t('common.offline')}
            </Badge>
          )}
        </div>

        {!minimal && (
          <nav aria-label="Primary" className="hidden xl:flex items-center gap-1">
            {NAV_KEYS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={playClick}
                className={({ isActive }) =>
                  `px-3 py-1.5 rounded-xl text-xs font-medium transition ${
                    isActive ? 'bg-[#E8B86D]/15 text-[#E8B86D] border border-[#E8B86D]/30' : 'text-mute hover:text-foam hover:bg-white/5'
                  }`
                }
              >
                {t(item.key)}
              </NavLink>
            ))}
          </nav>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              playClick();
              toggleLang();
            }}
            aria-label="Toggle language"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-line px-2.5 py-1.5 text-xs text-foam hover:border-gold/50 transition"
          >
            <Globe className="w-3.5 h-3.5 text-teal" />
            {lang === 'en' ? 'ಕನ್ನಡ' : 'EN'}
          </button>

          <button
            type="button"
            onClick={() => {
              playClick();
              toggleTheme();
            }}
            aria-label={t('common.theme')}
            className="rounded-xl border border-line p-2 text-mute hover:text-foam hover:border-gold/50 transition"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={toggleSound}
            aria-label="Toggle sound"
            className="hidden sm:inline-flex rounded-xl border border-line p-2 text-mute hover:text-foam hover:border-gold/50 transition"
          >
            {sound ? <Volume2 className="w-4 h-4 text-teal" /> : <VolumeX className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setShortcutsOpen(true)}
            aria-label="Keyboard shortcuts"
            className="hidden md:inline-flex rounded-xl border border-line p-2 text-mute hover:text-foam hover:border-gold/50 transition"
          >
            <HelpCircle className="w-4 h-4" />
          </button>

          {user ? (
            <div className="flex items-center gap-1.5">
              {user.role === 'admin' && (
                <Link to="/admin" className="hidden md:inline-flex rounded-xl border border-line p-2 text-gold hover:bg-white/5" title="Admin">
                  <Shield className="w-4 h-4" />
                </Link>
              )}
              <Link to="/settings" className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-line px-2.5 py-1.5 text-xs hover:border-gold/50">
                <User className="w-3.5 h-3.5 text-gold" />
                <span className="max-w-[90px] truncate">{user.name}</span>
              </Link>
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  navigate('/');
                }}
                aria-label="Log out"
                className="rounded-xl border border-line p-2 text-mute hover:text-[#ff8b7a] transition"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : guest ? (
            <div className="flex items-center gap-2">
              <Badge tone="teal">Guest</Badge>
              <Button size="sm" variant="primary" onClick={() => navigate('/auth')}>
                {t('nav.login')}
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link to="/about" className="hidden sm:inline-block text-xs text-mute hover:text-foam px-2">
                {t('nav.about')}
              </Link>
              <Button size="sm" variant="primary" onClick={() => navigate('/auth')}>
                {t('nav.login')}
              </Button>
            </div>
          )}

          {!minimal && (
            <button
              type="button"
              className="xl:hidden rounded-xl border border-line p-2 text-foam"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Toggle navigation menu"
            >
              {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          )}
        </div>
      </header>

      {mobileOpen && !minimal && (
        <div className="xl:hidden glass border-x-0 border-t-0 px-4 py-3 flex flex-wrap gap-2">
          {NAV_KEYS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `px-3 py-1.5 rounded-xl text-xs font-medium ${isActive ? 'bg-[#E8B86D]/15 text-[#E8B86D]' : 'text-mute bg-white/5'}`
              }
            >
              {t(item.key)}
            </NavLink>
          ))}
          <Link to="/settings" onClick={() => setMobileOpen(false)} className="px-3 py-1.5 rounded-xl text-xs text-mute bg-white/5 inline-flex items-center gap-1">
            <Settings className="w-3.5 h-3.5" /> Settings
          </Link>
        </div>
      )}

      <main className="flex-1 flex flex-col">
        <Outlet />
      </main>
      {!minimal && <AiChatDrawer />}
    </div>
  );
}
