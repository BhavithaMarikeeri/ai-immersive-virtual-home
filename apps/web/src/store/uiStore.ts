import { create } from 'zustand';
import i18n from '@/i18n';
import { setSound, soundEnabled } from '@/lib/sound';
import type { Lang, ThemeMode, UnitSystem } from '@aih/shared';

type GraphicsLevel = 'low' | 'medium' | 'high';

interface UiState {
  theme: ThemeMode;
  lang: Lang;
  units: UnitSystem;
  graphics: GraphicsLevel;
  reducedMotion: boolean;
  sound: boolean;
  offlineAi: boolean;
  shortcutsOpen: boolean;
  commandOpen: boolean;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setLang: (lang: Lang) => void;
  toggleLang: () => void;
  setUnits: (units: UnitSystem) => void;
  setGraphics: (graphics: GraphicsLevel) => void;
  setReducedMotion: (v: boolean) => void;
  toggleSound: () => void;
  setOfflineAi: (v: boolean) => void;
  setShortcutsOpen: (v: boolean) => void;
  setCommandOpen: (v: boolean) => void;
  initDom: () => void;
}

const initialTheme = (localStorage.getItem('aih-theme') as ThemeMode) || 'dark';
const initialLang = (localStorage.getItem('aih-lang') as Lang) || 'en';
const initialUnits = (localStorage.getItem('aih-units') as UnitSystem) || 'metric';
const initialGraphics = (localStorage.getItem('aih-graphics') as GraphicsLevel) || 'high';
const prefersReduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const initialReduced = localStorage.getItem('aih-reduced') ? localStorage.getItem('aih-reduced') === '1' : prefersReduced;

function applyThemeDom(theme: ThemeMode) {
  const root = document.documentElement;
  root.classList.remove('dark', 'light');
  root.classList.add(theme);
}

function applyLangDom(lang: Lang) {
  document.documentElement.lang = lang;
  document.body.classList.toggle('kn', lang === 'kn');
}

export const useUiStore = create<UiState>((set, get) => ({
  theme: initialTheme,
  lang: initialLang,
  units: initialUnits,
  graphics: initialGraphics,
  reducedMotion: initialReduced,
  sound: soundEnabled(),
  offlineAi: true,
  shortcutsOpen: false,
  commandOpen: false,
  setTheme: (theme) => {
    localStorage.setItem('aih-theme', theme);
    applyThemeDom(theme);
    set({ theme });
  },
  toggleTheme: () => get().setTheme(get().theme === 'dark' ? 'light' : 'dark'),
  setLang: (lang) => {
    localStorage.setItem('aih-lang', lang);
    void i18n.changeLanguage(lang);
    applyLangDom(lang);
    set({ lang });
  },
  toggleLang: () => get().setLang(get().lang === 'en' ? 'kn' : 'en'),
  setUnits: (units) => {
    localStorage.setItem('aih-units', units);
    set({ units });
  },
  setGraphics: (graphics) => {
    localStorage.setItem('aih-graphics', graphics);
    set({ graphics });
  },
  setReducedMotion: (reducedMotion) => {
    localStorage.setItem('aih-reduced', reducedMotion ? '1' : '0');
    set({ reducedMotion });
  },
  toggleSound: () => {
    const next = !get().sound;
    setSound(next);
    set({ sound: next });
  },
  setOfflineAi: (offlineAi) => set({ offlineAi }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
  setCommandOpen: (commandOpen) => set({ commandOpen }),
  initDom: () => {
    applyThemeDom(get().theme);
    applyLangDom(get().lang);
  },
}));
