import { useState } from 'react';
import toast from 'react-hot-toast';
import { Save } from 'lucide-react';
import { Button, GlassCard, Input, Select } from '@/components/ui';
import { useAuthStore } from '@/store/authStore';
import { useUiStore } from '@/store/uiStore';
import type { Lang, ThemeMode, UnitSystem } from '@aih/shared';

export function SettingsPage() {
  const user = useAuthStore((s) => s.user);
  const updatePrefs = useAuthStore((s) => s.updatePrefs);
  const [name, setName] = useState(user?.name ?? 'Guest Designer');
  const [saving, setSaving] = useState(false);

  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);
  const lang = useUiStore((s) => s.lang);
  const setLang = useUiStore((s) => s.setLang);
  const units = useUiStore((s) => s.units);
  const setUnits = useUiStore((s) => s.setUnits);
  const graphics = useUiStore((s) => s.graphics);
  const setGraphics = useUiStore((s) => s.setGraphics);
  const reducedMotion = useUiStore((s) => s.reducedMotion);
  const setReducedMotion = useUiStore((s) => s.setReducedMotion);
  const sound = useUiStore((s) => s.sound);
  const toggleSound = useUiStore((s) => s.toggleSound);

  async function saveProfile() {
    setSaving(true);
    try {
      if (user) {
        await updatePrefs({ lang, theme, units, reducedMotion, graphics }, name);
      }
      toast.success('Preferences saved');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-3xl w-full mx-auto p-6 space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-foam">Studio Settings</h1>
        <p className="text-sm text-mute">Customize language, theme, measurement units, and 3D graphics budget.</p>
      </div>

      <GlassCard className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-gold">Profile</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <Input label="Display name" value={name} onChange={(e) => setName(e.target.value)} disabled={!user} />
          <Input label="Email" value={user?.email ?? 'guest@local'} disabled />
        </div>
      </GlassCard>

      <GlassCard className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-teal">Workspace Preferences</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <Select label="Language" value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
            <option value="en">English</option>
            <option value="kn">ಕನ್ನಡ (Kannada)</option>
          </Select>
          <Select label="Theme" value={theme} onChange={(e) => setTheme(e.target.value as ThemeMode)}>
            <option value="dark">Dark Architectural</option>
            <option value="light">Light Studio</option>
          </Select>
          <Select label="Units" value={units} onChange={(e) => setUnits(e.target.value as UnitSystem)}>
            <option value="metric">Metric (m / sq m)</option>
            <option value="imperial">Imperial (ft / sq ft)</option>
          </Select>
          <Select label="3D Graphics Quality" value={graphics} onChange={(e) => setGraphics(e.target.value as 'low' | 'medium' | 'high')}>
            <option value="low">Low (battery saver)</option>
            <option value="medium">Medium (balanced)</option>
            <option value="high">High (bloom & shadows)</option>
          </Select>
        </div>

        <div className="flex flex-wrap gap-6 pt-2">
          <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={reducedMotion} onChange={(e) => setReducedMotion(e.target.checked)} className="accent-[#E8B86D]" />
            <span>Reduce motion</span>
          </label>
          <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={sound} onChange={toggleSound} className="accent-[#2EE6D6]" />
            <span>UI & footstep audio</span>
          </label>
        </div>

        <div className="pt-2">
          <Button variant="primary" onClick={saveProfile} loading={saving} icon={<Save className="w-4 h-4" />}>
            Save preferences
          </Button>
        </div>
      </GlassCard>
    </div>
  );
}
