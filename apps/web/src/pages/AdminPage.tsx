import { GlassCard } from '@/components/ui';

export function AdminPage() {
  return (
    <div className="max-w-5xl mx-auto p-6 space-y-4">
      <h1 className="font-display text-3xl font-bold text-foam">Admin Studio Console</h1>
      <GlassCard>
        <p className="text-sm text-mute">Platform metrics, user directory, catalog management, and cost rate controls.</p>
      </GlassCard>
    </div>
  );
}
