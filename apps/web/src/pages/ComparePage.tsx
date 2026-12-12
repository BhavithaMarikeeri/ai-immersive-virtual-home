import { GlassCard } from '@/components/ui';

export function ComparePage() {
  return (
    <div className="max-w-5xl mx-auto p-6 space-y-4">
      <h1 className="font-display text-3xl font-bold text-foam">What-If Scenario Compare</h1>
      <GlassCard>
        <p className="text-sm text-mute">Branch A/B/C scenarios and compare cost, daylight, and accessibility.</p>
      </GlassCard>
    </div>
  );
}
