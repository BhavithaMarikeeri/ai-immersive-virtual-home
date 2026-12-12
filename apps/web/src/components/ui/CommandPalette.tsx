import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { Modal } from './Modal';
import { useUiStore } from '@/store/uiStore';

export function CommandPalette() {
  const open = useUiStore((s) => s.commandOpen);
  const setOpen = useUiStore((s) => s.setCommandOpen);
  const toggleTheme = useUiStore((s) => s.toggleTheme);
  const toggleLang = useUiStore((s) => s.toggleLang);
  const toggleSound = useUiStore((s) => s.toggleSound);
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  const commands = useMemo(
    () => [
      { id: 'home', label: 'Go to Landing Page', run: () => navigate('/') },
      { id: 'dash', label: 'Open Projects Dashboard', run: () => navigate('/dashboard') },
      { id: 'editor', label: 'Open 2D Floor Plan Editor', run: () => navigate('/editor') },
      { id: 'viewer', label: 'Open 3D House Viewer', run: () => navigate('/viewer') },
      { id: 'walk', label: 'Enter First-Person Walkthrough', run: () => navigate('/walkthrough') },
      { id: 'analysis', label: 'Sunlight, Cost & AI Analysis', run: () => navigate('/analysis') },
      { id: 'compare', label: 'What-If Scenario Compare', run: () => navigate('/compare') },
      { id: 'catalog', label: 'Browse Furniture Catalog', run: () => navigate('/catalog') },
      { id: 'reports', label: 'Export PDF & CAD Reports', run: () => navigate('/reports') },
      { id: 'gallery', label: 'Explore Public Gallery', run: () => navigate('/gallery') },
      { id: 'settings', label: 'Settings & Preferences', run: () => navigate('/settings') },
      { id: 'theme', label: 'Toggle Light / Dark Theme', run: toggleTheme },
      { id: 'lang', label: 'Switch Language (EN / ಕನ್ನಡ)', run: toggleLang },
      { id: 'sound', label: 'Toggle Sound Effects', run: toggleSound },
    ],
    [navigate, toggleTheme, toggleLang, toggleSound],
  );

  const filtered = commands.filter((c) => c.label.toLowerCase().includes(query.toLowerCase()));

  return (
    <Modal open={open} onClose={() => setOpen(false)} title="Command Palette" maxWidth="max-w-md">
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-mute absolute left-3 top-3" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to page or action..."
            className="w-full rounded-xl border border-line bg-white/5 pl-9 pr-3 py-2 text-sm text-foam focus:border-teal focus:outline-none"
          />
        </div>
        <div className="max-h-72 overflow-y-auto space-y-1">
          {filtered.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                c.run();
                setOpen(false);
                setQuery('');
              }}
              className="w-full text-left px-3 py-2 rounded-xl text-sm text-foam hover:bg-white/10 transition flex items-center justify-between"
            >
              <span>{c.label}</span>
              <span className="text-xs text-mute">↵</span>
            </button>
          ))}
          {filtered.length === 0 && <p className="text-xs text-mute py-4 text-center">No matching commands</p>}
        </div>
      </div>
    </Modal>
  );
}
