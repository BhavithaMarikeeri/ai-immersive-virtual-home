import { analysePlan, estimateCost, formatLakhCrore } from '@aih/shared';
import { GlassCard } from '@/components/ui';
import { usePlanStore } from '@/store/planStore';

export function AnalysisPage() {
  const plan = usePlanStore((s) => s.plan);
  const report = analysePlan(plan);
  const cost = estimateCost(plan);
  return (
    <div className="max-w-5xl mx-auto p-6 space-y-6">
      <h1 className="font-display text-3xl font-bold text-foam">Design & Sunlight Analysis</h1>
      <div className="grid sm:grid-cols-3 gap-4">
        <GlassCard>
          <p className="text-xs text-mute">Space Efficiency</p>
          <p className="text-2xl font-bold text-gold">{report.spaceEfficiency}%</p>
        </GlassCard>
        <GlassCard>
          <p className="text-xs text-mute">Accessibility</p>
          <p className="text-2xl font-bold text-teal">{report.accessibility}/100</p>
        </GlassCard>
        <GlassCard>
          <p className="text-xs text-mute">Estimated Total</p>
          <p className="text-2xl font-bold text-foam">{formatLakhCrore(cost.total)}</p>
        </GlassCard>
      </div>
    </div>
  );
}
