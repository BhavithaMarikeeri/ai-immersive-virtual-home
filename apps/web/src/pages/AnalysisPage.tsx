import { useMemo, useState } from 'react';
import { analysePlan, applyCommand, evaluateVastu } from '@aih/shared';
import toast from 'react-hot-toast';
import { AlertCircle, CheckCircle2, Cpu, IndianRupee, ShieldCheck, Sun } from 'lucide-react';
import { Badge, Button, GlassCard } from '@/components/ui';
import { CostPanel } from '@/features/cost/CostPanel';
import { SunPanel } from '@/features/sun/SunPanel';
import { usePlanStore } from '@/store/planStore';

export function AnalysisPage() {
  const plan = usePlanStore((s) => s.plan);
  const setPlan = usePlanStore((s) => s.setPlan);
  const [tab, setTab] = useState<'sun' | 'cost' | 'ai'>('sun');
  const [vastu, setVastu] = useState(plan.vastu);

  const report = useMemo(() => analysePlan(plan, { vastu }), [plan, vastu]);
  const vastuReport = useMemo(() => (vastu ? evaluateVastu(plan) : null), [plan, vastu]);

  const narrowDoors = useMemo(() => plan.openings.filter((o) => o.kind === 'door' && o.width < 0.8), [plan.openings]);
  const turningChecks = useMemo(
    () =>
      plan.rooms.filter((r) => {
        const xs = r.polygon.map((p) => p.x);
        const ys = r.polygon.map((p) => p.y);
        return Math.max(...xs) - Math.min(...xs) >= 1.5 && Math.max(...ys) - Math.min(...ys) >= 1.5;
      }).length,
    [plan.rooms],
  );

  return (
    <div className="max-w-7xl w-full mx-auto p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-foam">Simulation & Cost Intelligence · {plan.name}</h1>
          <p className="text-sm text-mute">Real-time SunCalc solar angles, Karnataka INR BOM, and spatial accessibility.</p>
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

          {/* Accessibility & Barrier-Free Compliance Audit */}
          <div className="grid lg:grid-cols-12 gap-5">
            <GlassCard className="lg:col-span-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold text-teal flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5" /> Accessibility Audit
                </h2>
                <Badge tone={report.accessibility >= 75 ? 'ok' : 'gold'}>{report.accessibility}/100</Badge>
              </div>
              <div className="space-y-2 text-xs">
                <div className="glass rounded-xl p-3 flex items-center justify-between">
                  <span>Door widths ≥ 80 cm</span>
                  {narrowDoors.length === 0 ? (
                    <span className="text-[#8ddeb6] inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Pass</span>
                  ) : (
                    <span className="text-[#ff8b7a] inline-flex items-center gap-1"><AlertCircle className="w-3.5 h-3.5" /> {narrowDoors.length} narrow</span>
                  )}
                </div>
                <div className="glass rounded-xl p-3 flex items-center justify-between">
                  <span>150 cm Wheelchair Turning Clearances</span>
                  <span className="text-gold">{turningChecks} / {plan.rooms.length} rooms</span>
                </div>
                <div className="glass rounded-xl p-3 flex items-center justify-between">
                  <span>Step-free / Multi-floor Transition</span>
                  <span className="text-mute">{plan.floors.length > 1 ? 'Stair ramp hint active' : 'Single-level step-free'}</span>
                </div>
              </div>
              {narrowDoors.length > 0 && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setPlan(applyCommand(plan, { type: 'widen-doors', minWidth: 0.9 }));
                    toast.success('Widened doors to 90cm');
                  }}
                >
                  Widen All Doors to 90cm
                </Button>
              )}
            </GlassCard>

            <GlassCard className="lg:col-span-7 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold text-foam">Design, Privacy & Vastu Suggestions</h2>
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                  <input type="checkbox" checked={vastu} onChange={(e) => setVastu(e.target.checked)} className="accent-[#E8B86D]" />
                  <span>Include Vastu</span>
                  {report.vastuScore !== null && <Badge tone="gold">{report.vastuScore}/100</Badge>}
                </label>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                {report.suggestions.map((s) => (
                  <GlassCard key={s.id} padding="sm" className="flex flex-col justify-between gap-2">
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
              {vastuReport && (
                <div className="pt-2 border-t border-line space-y-2">
                  <p className="text-xs font-semibold text-gold">Vastu zones · {vastuReport.score}/100 · facing {vastuReport.orientation}</p>
                  <div className="grid sm:grid-cols-2 gap-2">
                    {vastuReport.rules.map((rule) => (
                      <div key={rule.key} className="glass rounded-xl p-3">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-foam">{rule.title}</p>
                          <Badge tone={rule.status === 'conflict' ? 'danger' : rule.status === 'aligned' ? 'ok' : 'gold'}>
                            {rule.detectedZone === 'none' ? 'missing' : rule.detectedZone}
                          </Badge>
                        </div>
                        <p className="text-xs text-mute mt-1">{rule.explanation}</p>
                        {rule.status === 'conflict' && <p className="text-xs text-gold mt-1">{rule.alternative}</p>}
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-mute">{vastuReport.disclaimer}</p>
                </div>
              )}
              {report.issues.length > 0 && (
                <div className="pt-2 border-t border-line space-y-1">
                  <p className="text-xs font-semibold text-[#ff8b7a]">Detected Warnings</p>
                  {report.issues.map((issue) => (
                    <p key={issue} className="text-xs text-mute">• {issue}</p>
                  ))}
                </div>
              )}
            </GlassCard>
          </div>
        </div>
      )}
    </div>
  );
}
