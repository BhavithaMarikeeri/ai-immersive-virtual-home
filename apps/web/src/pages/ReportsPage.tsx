import { GlassCard } from '@/components/ui';
import { usePlanStore } from '@/store/planStore';

export function ReportsPage() {
  const plan = usePlanStore((s) => s.plan);
  return (
    <div className="max-w-4xl mx-auto p-6 space-y-4">
      <h1 className="font-display text-3xl font-bold text-foam">Reports & Exports · {plan.name}</h1>
      <GlassCard>
        <p className="text-sm text-mute">English & Kannada PDF package, DXF, SVG, GLB, OBJ, JSON, and CSV BOM export hub.</p>
      </GlassCard>
    </div>
  );
}
