import { Modal } from './Modal';
import { useUiStore } from '@/store/uiStore';

const SHORTCUTS = [
  { keys: '?', desc: 'Toggle keyboard shortcuts' },
  { keys: 'Ctrl + K', desc: 'Open command palette' },
  { keys: 'Ctrl + Z / Y', desc: 'Undo / Redo in 2D & 3D' },
  { keys: 'W A S D', desc: 'Walk through home (first-person)' },
  { keys: 'Shift / C', desc: 'Run / Crouch in walkthrough' },
  { keys: 'E / F / B', desc: 'Interact / Flashlight / Quick-build wheel' },
  { keys: 'P / Tab / M', desc: 'Photo mode / Minimap / Floor map' },
];

export function KeyboardShortcutsModal() {
  const open = useUiStore((s) => s.shortcutsOpen);
  const setOpen = useUiStore((s) => s.setShortcutsOpen);
  return (
    <Modal open={open} onClose={() => setOpen(false)} title="Keyboard Shortcuts">
      <div className="space-y-2.5">
        {SHORTCUTS.map((s) => (
          <div key={s.keys} className="flex items-center justify-between gap-4 py-1.5 border-b border-line/50 last:border-0">
            <span className="text-sm text-foam">{s.desc}</span>
            <kbd className="rounded-lg border border-line bg-white/5 px-2.5 py-1 text-xs font-mono text-gold">{s.keys}</kbd>
          </div>
        ))}
      </div>
    </Modal>
  );
}
