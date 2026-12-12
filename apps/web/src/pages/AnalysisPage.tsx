import { useState } from 'react';
import { analysePlan, applyCommand } from '@aih/shared';
import toast from 'react-hot-toast';
import { Cpu, IndianRupee, Sun } from 'lucide-react';
import { Badge, Button, GlassCard } from '@/components/ui';
import { CostPanel } from '@/features/cost/CostPanel';
import { SunPanel } from '@/features/sun/SunPanel';
import { usePlanStore } from '@/store/planStore';

export function AnalysisPage() {
  const plan = usePlanStore((s) => s.plan);
  const setPlan = usePlanStore((s) => s.setPlan);
  const [tab, setTab] = useState<'sun' | 'cost' | 'ai'>('sun');
  const [vastu, setVastu] = useState(plan.vastu);

  const report = analysePlan(plan, { vastu });

  return (
    <div className="max-w-7xl w-full mx-auto p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-foam">Simulation & Cost Intelligence · {plan.name}</h1>
          <p className="text-sm text-mute">Real-time SunCalc solar angles, Karnataka INR BOM, and spatial ergonomics.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant={tab === 'sun' ? 'primary' : 'glass'} onClick={() => setTab('sun')} icon={<Sun className="w-3.5 h-3.5" />}>
            Sun & Environment
          </Button>
          <Button size="sm" variant={tab === 'cost' ? 'primary' : 'glass'} onClick={() => setTab('cost')} icon={<IndianRupee className="w-3.5 h-3.5" />}>
            Cost & BOM
          </Button>
          <Button size="sm" variant={tab === 'ai' ? 'primary' : 'glass'} onClick={() => setTab('ai')} icon={<Cpu className="w-3.5 h-3.5" />}>
            AI & Accessibility
          </Button>
        </div>
      </div>

      {tab === 'sun' && <SunPanel plan={plan} onUpdatePlan={setPlan} />}
      {tab === 'cost' && <CostPanel plan={plan} onUpdatePlan={setPlan} />}
      {tab === 'ai' && (
        <div className="space-y-5">
          <div className="grid sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Space', val: `${report.spaceEfficiency}%` },
              { label: 'Circulation', val: `${report.circulation}/100` },
              { label: 'Sunlight', val: `${report.sunlight}/100` },
              { label: 'Ventilation', val: `${report.ventilation}/100` },
              { label: 'Accessibility', val: `${report.accessibility}/100` },
              { label: 'Privacy', val: `${report.privacy}/100` },
            ].map((m) => (
              <GlassCard key={m.label}>
                <p className="text-xs text-mute">{m.label}</p>
                <p className="font-display text-2xl font-bold text-gold mt-1">{m.val}</p>
              </GlassCard>
            ))}
          </div>

          <GlassCard className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-foam">Actionable Recommendations</h2>
              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <input type="checkbox" checked={vastu} onChange={(e) => setVastu(e.target.checked)} className="accent-[#E8B86D]" />
                <span>Include Vastu hints</span>
                {report.vastuScore !== null && <Badge tone="gold">{report.vastuScore}/100</Badge>}
              </label>
            </div>
            <div className="grid md:grid-cols-2 gap-3">
              {report.suggestions.map((s) => (
                <GlassCard key={s.id} padding="sm" className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-sm text-foam">{s.title}</p>
                    <p className="text-xs text-mute mt-1">{s.detail}</p>
                  </div>
                  {s.command && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setPlan(applyCommand(plan, s.command!));
                        toast.success(`Applied: ${s.title}`);
                      }}
                    >
                      Apply Fix
                    </Button>
                  )}
                </GlassCard>
              ))}
            </div>
          </GlassCard>
        </div>
      )}
    </div>
  );
}
